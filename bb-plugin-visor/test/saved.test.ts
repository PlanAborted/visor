// A task saved for later: one act of the chief makes it, it runs nothing, and only the user's word takes it up.
// bb is the SDK's fake host.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { taskSchema, type Task } from "../model/index.js";
import plugin from "../server.js";
import { call, refusal, workHost } from "./support/host.js";

const CHIEF = "thr_chief";
const SAVED = "thr_new1";
const OTHER = "thr_other";
const ASK = "Show the price list as a table";
const IDEA = "For later: the price list would read better as a table";
/** The longest delay a timer takes: past it, it fires at once. */
const TIMER_MAX_MS = 2 ** 31 - 1;

async function host(t: TestContext) {
  const spawned: { prompt?: string; sendAt?: number }[] = [];
  const sent: unknown[] = [];
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId === OTHER ? "New prices" : threadId, projectId: "proj_shop", parentThreadId: CHIEF, status: threadId === SAVED ? "pending" : "idle", archivedAt: null }),
        timeline: async () => ({ rows: [{ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text: IDEA, createdAt: 1 }], timelinePage: { olderCursor: null } }),
        list: async () => [],
        update: async () => ({}),
        spawn: async (args: { prompt?: string; sendAt?: number }) => (spawned.push(args), { id: `thr_new${spawned.length}` }),
        send: async (args: unknown) => (sent.push(args), {}),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [{ id: "proj_shop", name: "shop", sources: [{ type: "local_path", hostId: "host_1", path: "/code/shop", isDefault: true }] }] },
    } as never,
    settings: { projects: "{}" },
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await bb.storage.kv.set(`task:${OTHER}`, taskSchema.parse({}));
  await bb.storage.kv.set("index", [OTHER]);
  await plugin(bb);
  const task = async (id = SAVED) => (await harness.callRpc("task_get", { threadId: id } as never)) as Task;
  return { bb, harness, spawned, sent, task };
}

const START = { goal: { fit: "none" }, project: "shop", title: "Price table", summary: "The price list reads as a table.", ask: ASK, kind: "change", quote: IDEA, later: {} };

test("an idea put off in the words that give it is saved in one act: its ask waits in bb, deferred on the user's words, and nothing is sent", async (t) => {
  const { harness, spawned, sent, task } = await host(t);
  const before = Date.now();
  assert.match(await call(harness, "visor_chief_start", START, { threadId: CHIEF }), /^Saved a change task for later on thread thr_new1/);
  assert.equal(spawned.length, 1);
  const ahead = (spawned[0]!.sendAt ?? 0) - before;
  assert.ok(ahead > 0 && ahead < TIMER_MAX_MS, "bb's timer for the send date fires at once");
  assert.equal(spawned[0]!.prompt, `/run-task ${ASK}\n\nThe user's own words, when they saved it for later: "${IDEA}"`);
  const { hold } = await task();
  assert.deepEqual({ ...hold, at: 0 }, { how: "deferred", by: "chief", why: "The user saved it for later.", at: 0, resumes: "user", quote: IDEA, saved: true });
  assert.deepEqual(sent, []);
  assert.deepEqual((await task()).phases, [], "the time to landing counts the days it was saved");
});

test("a saved task keeps what it waits for first, in its record and its ask", async (t) => {
  const { harness, spawned, task } = await host(t);
  const first = "The new prices are in";
  assert.match(await call(harness, "visor_chief_start", { ...START, later: { first, on: OTHER } }, { threadId: CHIEF }), /tells you once ::task\{id="thr_other"\} lands or closes/);
  assert.deepEqual((await task()).asked?.first, { text: first, on: OTHER, onName: "New prices", metAt: null });
  assert.ok(spawned[0]!.prompt?.includes(first));
  assert.match(await refusal(harness, "visor_chief_start", { ...START, later: { first, on: "thr_gone" } }, { threadId: CHIEF }), /holds no open task/);
});

test("only the user's word saves a task, and nothing that acts now goes with it", async (t) => {
  const { harness, spawned } = await host(t);
  const refused = (change: object) => refusal(harness, "visor_chief_start", { ...START, ...change }, { threadId: CHIEF });
  assert.match(await refused({ quote: null }), /Only the user saves work for later/);
  assert.match(await refused({ quote: "Save the footer for later" }), /not in what the user wrote/);
  assert.match(await refused({ project: undefined, newRepo: { path: "/code/new" } }), /later saves no new repo/);
  assert.match(await refused({ unblocks: [OTHER] }), /later saves no fix/);
  assert.match(await refused({ slack: ["C0123ABCD:1700000000.000100"] }), /later routes no Slack/);
  assert.equal(spawned.length, 0);
});

test("a start with no later sends its ask at once and holds nothing", async (t) => {
  const { harness, spawned, task } = await host(t);
  const { later: _later, ...now } = START;
  assert.match(await call(harness, "visor_chief_start", now, { threadId: CHIEF }), /^Started a change task/);
  assert.equal(spawned[0]!.sendAt, undefined);
  assert.equal(spawned[0]!.prompt, `/run-task ${ASK}`);
  assert.equal((await task()).hold, null);
});
