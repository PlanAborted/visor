// A step that waits on one of its task's own tickets reaching a status: the pulls schedule's ticket read ends it,
// also on a task whose pull requests merged and moved on, and the chief sees where the ticket stands or why its read
// failed. bb is the SDK's fake host; the tracker is a stand-in whose status the test sets.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { taskSchema, type Task } from "../model/index.js";
import plugin from "../server.js";
import { call, listedOpen, workHost } from "./support/host.js";
import { until } from "./support/until.js";

const TASK = "thr_task";
const CHIEF = "thr_chief";
const KEY = "SHOP-1";
const SITE = "example.atlassian.net";
const MERGED = { repo: "api", url: "https://github.com/acme/api/pull/1", state: "merged" };
const AFTER = 2;

/** The plugin on a Jira project, holding one task that merged and moved on, whose last step runs after the landing. */
async function setUp(t: TestContext) {
  /** What the tracker answers for the ticket's status, or the error its read throws. */
  const tracker: { status: string; fails: string | null } = { status: "MERGED", fails: null };
  const sent: { threadId: string; text: string }[] = [];
  const { bb, harness } = workHost(t, {
    settings: { projects: JSON.stringify({ "/work/pro": { tracker: { kind: "jira", site: SITE } } }) },
    experimental_callHostRpc: async ({ method }) => {
      if (method === "ticketRead") {
        if (tracker.fails) throw new Error(tracker.fails);
        return { summary: "Plan code", status: tracker.status, url: null, text: "", urls: [], links: [], comments: [], attachments: [] };
      }
      if (method === "repoRoot") return { root: "/work/pro/api", checkout: "/work/pro/api", name: "api", branch: "main" };
      throw new Error(`no stand-in for ${method}`);
    },
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_api", environmentId: "env_1", title: threadId, status: "idle", archivedAt: null, parentThreadId: threadId === CHIEF ? null : CHIEF }),
        update: async () => ({}),
        list: listedOpen,
        send: async ({ threadId, input }: { threadId: string; input: { text: string }[] }) => (sent.push({ threadId, text: input.map((each) => each.text).join("\n") }), {}),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
        context: async () => ({ usage: null }),
        interactions: { list: async () => [] },
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: "/work/pro/api" }) },
      projects: { list: async () => [{ id: "proj_api", name: "api", sources: [{ type: "local_path", hostId: "host_1", path: "/work/pro/api" }] }] },
    } as never,
  });
  const task = taskSchema.parse({
    kind: "change",
    keys: [KEY],
    tickets: [{ key: KEY, status: "MERGED", readAt: 1 }],
    opened: [MERGED],
    mergeHandled: true,
    steps: [
      { title: "Build", owner: "claude", state: "done", proof: "p" },
      { title: "Check it on QA", owner: "claude", afterLanding: true },
    ],
  });
  await bb.storage.kv.set(`task:${TASK}`, task);
  await bb.storage.kv.set("index", [TASK]);
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await plugin(bb);
  const read = async () => (await bb.storage.kv.get(`task:${TASK}`)) as Task;
  return { bb, harness, tracker, sent, read };
}

type OpenWait = { task: string; step: number | null; on: string | null; until: string; ticket?: { key: string; stands: string | null; failed: string | null } };
const openWaitsOf = async (harness: Awaited<ReturnType<typeof setUp>>["harness"]) =>
  (JSON.parse(await call(harness, "visor_chief_tasks", {}, { threadId: CHIEF })) as { openWaits: OpenWait[]; staleWaits: unknown[] });

const WAIT = { key: KEY, statuses: ["Ready for QA"] };

test("a step waiting on its ticket's status stays waiting on another status, and ends with a notice once the schedule's read finds it", async (t) => {
  const { harness, tracker, sent, read } = await setUp(t);
  await until(() => sent, (each) => each.length > 0, "the load's own send-on");
  await call(harness, "visor_step", { number: AFTER, state: "waiting", note: "Jira: Ready for QA", onUser: false, waitsOnTicket: WAIT }, { threadId: TASK });
  assert.deepEqual((await read()).steps[AFTER - 1]?.waitsOnTicket, WAIT);
  // The plugin's load sent the session on to the step before it waited: only what comes after counts.
  sent.length = 0;

  const before = await openWaitsOf(harness);
  assert.deepEqual(before.staleWaits, [], "a ticket wait is linked: the chief is not woken for it");
  assert.deepEqual(
    before.openWaits.map(({ task, step, on, until, ticket }) => ({ task, step, on, until, ticket: ticket && { key: ticket.key, stands: ticket.stands, failed: ticket.failed } })),
    [{ task: TASK, step: AFTER, on: null, until: "SHOP-1 reads Ready for QA", ticket: { key: KEY, stands: "MERGED", failed: null } }],
  );

  await harness.runSchedule("pulls");
  assert.equal((await read()).steps[AFTER - 1]?.state, "waiting", "a read of another status wakes nothing");
  assert.equal(sent.length, 0, sent.map((each) => each.text).join("\n"));

  tracker.status = "Ready for QA";
  await harness.runSchedule("pulls");
  const [notice] = await until(() => sent, (each) => each.length > 0, "the notice that the wait ended");
  assert.equal(notice?.threadId, TASK);
  assert.match(notice?.text ?? "", /Step 2 waited until SHOP-1 reads Ready for QA: SHOP-1 reads Ready for QA\./);
  assert.doesNotMatch(notice?.text ?? "", /bb thread output/);
  const step = (await read()).steps[AFTER - 1];
  assert.deepEqual([step?.state, step?.waitsOnTicket, step?.note], ["todo", null, null]);
  assert.deepEqual((await openWaitsOf(harness)).openWaits, []);
});

test("a failed read of the waited-on ticket shows its reason in openWaits, and the wait holds", async (t) => {
  const { harness, tracker, read } = await setUp(t);
  await call(harness, "visor_step", { number: AFTER, state: "waiting", note: "Jira: Ready for QA", onUser: false, waitsOnTicket: WAIT }, { threadId: TASK });
  tracker.fails = "acli: not logged in";
  await harness.runSchedule("pulls");
  const [wait] = (await openWaitsOf(harness)).openWaits;
  assert.equal(wait?.ticket?.stands, "MERGED");
  assert.match(wait?.ticket?.failed ?? "", /not logged in/);
  assert.equal((await read()).steps[AFTER - 1]?.state, "waiting");
});

test("a failed move of the waited-on ticket is no failed read: openWaits shows no failure for it", async (t) => {
  const { harness, bb, read } = await setUp(t);
  await call(harness, "visor_step", { number: AFTER, state: "waiting", note: "Jira: Ready for QA", onUser: false, waitsOnTicket: WAIT }, { threadId: TASK });
  const task = await read();
  await bb.storage.kv.set(`task:${TASK}`, { ...task, tickets: task.tickets.map((each) => ({ ...each, problem: "Not moved to Done: no such status" })) });
  const [wait] = (await openWaitsOf(harness)).openWaits;
  assert.equal(wait?.ticket?.failed, null);
});

test("visor_step refuses a ticket wait on another task's ticket, on a status the ticket already reads, or beside waitsOn", async (t) => {
  const { harness } = await setUp(t);
  const tried = async (waitsOnTicket: unknown, extra: Record<string, unknown> = {}) =>
    JSON.stringify(await harness.callAgentTool("visor_step", { number: AFTER, state: "waiting", note: "Jira", onUser: false, waitsOnTicket, ...extra }, { threadId: TASK }));
  assert.match(await tried({ key: "SHOP-9", statuses: ["Done"] }), /not a ticket of this task/);
  assert.match(await tried({ key: KEY, statuses: ["merged"] }), /already reads MERGED/);
  assert.match(await tried(WAIT, { waitsOn: "thr_other" }), /waits on one thing/);
});
