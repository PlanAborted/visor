// A wait on a time, tied with visor_wait: the plugin wakes the session once when the time comes, late after a restart
// or a sleep of the Mac, and never while the task is held. Until then nothing asks the user or the chief for it.
// bb is the SDK's fake host, and this test moves the clock by hand.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { SLOT_READ_MS } from "../domains/ranks/index.js";
import { taskSchema, type Task } from "../model/index.js";
import { moveOf, waitsUntil } from "../read/move.js";
import { rowSaid } from "../read/row.js";
import { workflowOf } from "../read/workflow.js";
import { pageAsks } from "../read/page.js";
import { comingSaid, dateSaid } from "../read/time.js";
import { TIME_WAIT, unlinkedWaits } from "../read/waits.js";
import plugin from "../server.js";
import { listedOpen, workHost } from "./support/host.js";
import { call, refusal } from "./support/tools.js";

const TASK = "thr_waits";
const CHIEF = "thr_chief";
/** A thread bb fails to list. */
const BROKEN = "thr_unread";
const START = new Date("2026-12-26T18:00:00").getTime();
const HOUR = 3_600_000;
const AT = START + 5 * HOUR;
const AT_GIVEN = "2026-12-26T23:00";

const STEP = { title: "Read the night's run", owner: "claude", state: "waiting", note: "tonight's run", onUser: false, since: START };
const TIED = { until: "time", at: AT, holds: STEP.title, reason: "read the night's run", since: START };

async function drain(): Promise<void> {
  for (let turn = 0; turn < 200; turn += 1) await new Promise((resolve) => setImmediate(resolve));
}

/** The whole plugin over one task, loaded with the clock at `now`. */
async function setUp(t: TestContext, { task = { steps: [STEP] }, now = START }: { task?: object; now?: number } = {}) {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now });
  const sent: { threadId: string; text: string }[] = [];
  const { bb, harness } = workHost(t, {
    experimental_callHostRpc: async () => {
      throw new Error("no host here");
    },
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId, status: "idle", archivedAt: null, parentThreadId: threadId === TASK ? CHIEF : null }),
        update: async () => ({}),
        list: async (args: { threadIds?: string[] }) => {
          if (args.threadIds?.includes(BROKEN)) throw new Error("bb does not answer");
          return listedOpen(args);
        },
        send: async ({ threadId, input }: { threadId: string; input: { text: string }[] }) => (sent.push({ threadId, text: input[0]?.text ?? "" }), {}),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
        context: async () => ({ usage: null }),
        interactions: { list: async () => [] },
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [] },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await bb.storage.kv.set(`task:${TASK}`, taskSchema.parse(task));
  await bb.storage.kv.set("index", [TASK]);
  await plugin(bb);
  await drain();
  /** Move the clock to this moment, and let one read of the 20-second clock run to its end. */
  const readAt = async (at: number) => {
    t.mock.timers.setTime(at - SLOT_READ_MS);
    t.mock.timers.tick(SLOT_READ_MS);
    await drain();
  };
  return {
    bb,
    harness,
    readAt,
    task: async () => (await harness.callRpc("task_get", { threadId: TASK } as never)) as Task,
    wait: (input: object) => call(harness, "visor_wait", { until: "time", reason: "read the night's run", ...input }, { threadId: TASK } as never),
    refused: (input: object) => refusal(harness, "visor_wait", { until: "time", reason: "read the night's run", ...input }, { threadId: TASK } as never),
    /** The notices of an ended wait the session got. */
    woken: () => sent.filter((each) => each.threadId === TASK && each.text.includes("You waited until")).map((each) => each.text),
  };
}

test("a wait until a time wakes its session once when the time comes, and not before", async (t) => {
  const { wait, readAt, woken, task } = await setUp(t);
  const tied = await wait({ at: AT_GIVEN, holds: 1 });
  assert.match(tied, new RegExp(`You wait until ${dateSaid(AT)}`));
  await readAt(AT - SLOT_READ_MS);
  assert.deepEqual([woken().length, (await task()).waits.length], [0, 1]);
  await readAt(AT);
  assert.equal(woken().length, 1);
  assert.match(woken()[0] ?? "", new RegExp(`You waited until ${dateSaid(AT)}, to read the night's run: that time came\\. It held your step 1\\.`));
  assert.equal((await task()).waits.length, 0);
  await readAt(AT + HOUR);
  assert.equal(woken().length, 1);
});

test("a time that came while the plugin was not loaded wakes the session once at its start", async (t) => {
  const { woken, readAt } = await setUp(t, { task: { steps: [STEP], waits: [TIED] }, now: AT + 2 * HOUR });
  assert.equal(woken().length, 1);
  await readAt(AT + 3 * HOUR);
  assert.equal(woken().length, 1);
});

test("a time that came while the Mac slept wakes the session at the first read after it", async (t) => {
  const { woken, readAt } = await setUp(t, { task: { steps: [STEP], waits: [TIED] } });
  await readAt(AT + 9 * HOUR);
  assert.equal(woken().length, 1);
});

test("a held task is not woken at the time, and is woken once when its hold is released", async (t) => {
  const hold = { by: "user", how: "stopped", at: START, why: "Later" };
  const { woken, readAt, harness, task } = await setUp(t, { task: { steps: [STEP], waits: [TIED], hold } });
  await readAt(AT + HOUR);
  assert.deepEqual([woken().length, (await task()).waits.length], [0, 1]);
  assert.equal((await harness.runCli(["set", TASK, JSON.stringify({ ...(await task()), interview: null, hold: null })])).exitCode, 0);
  await drain();
  assert.equal(woken().length, 1);
});

test("a time is read with its zone, and with none as the Mac's local time", async (t) => {
  const { wait, task } = await setUp(t);
  await wait({ at: AT_GIVEN });
  await wait({ at: "2026-12-27T23:00Z" });
  await wait({ at: "2026-12-28T23:00:30+02:00" });
  assert.deepEqual((await task()).waits.map((each) => each.until === "time" && each.at), [AT, Date.UTC(2026, 11, 27, 23), Date.UTC(2026, 11, 28, 21, 0, 30)]);
});

test("a time that is unreadable, that passed or that is tied twice is refused, and ties nothing", async (t) => {
  const { wait, refused, task } = await setUp(t);
  for (const at of ["tonight at 23:00", "2026-12-26", "2027-02-30T23:00", "2026-12-26T24:30", "2026-12-26 23:00"]) assert.match(await refused({ at }), /is no moment the plugin can read/, at);
  assert.match(await refused({ at: "2026-12-26T18:00" }), /already passed/);
  assert.match(await refused({ at: AT_GIVEN, holds: 4 }), /no step 4/);
  assert.match(await refused({}), /names at and reason/);
  assert.match(await refused({ at: AT_GIVEN, on: "thr_other" }), /no thread/);
  assert.match(await refused({ until: "lands", on: "thr_other", at: AT_GIVEN }), /until time alone/);
  assert.equal((await task()).waits.length, 0);
  await wait({ at: AT_GIVEN, holds: 1 });
  assert.match(await refused({ at: AT_GIVEN, holds: 1 }), /already waits until/);
});

test("a wrong year shows: in the refusal of a passed time, and in the reply and the lines of one a year ahead", async (t) => {
  const { wait, refused, task } = await setUp(t);
  assert.match(await refused({ at: "2026-01-02T09:00" }), /^2 Jan 2026, 09:00 already passed: it is 26 Dec 2026, 18:00/);
  assert.match(await wait({ at: "2027-12-26T23:00", holds: 1 }), /You wait until 26 Dec 2027, 23:00/);
  assert.equal(moveOf(await task(), rest).text, "Waits until 26 Dec 2027, 23:00");
});

test("one task whose wait cannot be ended keeps no other from its wake", async (t) => {
  const { bb, readAt, woken } = await setUp(t, { task: { steps: [STEP], waits: [TIED] } });
  // The first task in the order throws as its wait ends: the thread it also waits on cannot be read.
  await bb.storage.kv.set("task:thr_broken", taskSchema.parse({ steps: [STEP], waits: [TIED, { on: BROKEN, onName: "X", until: "lands", reason: "x", since: 1 }] }));
  await bb.storage.kv.set("index:open", ["thr_broken", TASK]);
  await readAt(AT);
  assert.equal(woken().length, 1);
});

test("dropping one of two waits tied in the same moment keeps the other", async (t) => {
  const { wait, harness, task } = await setUp(t);
  await wait({ at: AT_GIVEN });
  await wait({ at: "2026-12-27T23:00" });
  assert.match(await call(harness, "visor_wait", { drop: 1 }, { threadId: TASK } as never), new RegExp(`until ${dateSaid(AT)} is dropped`));
  assert.deepEqual((await task()).waits.map((each) => each.until === "time" && each.at), [AT + 24 * HOUR]);
});

const rest = { working: false, pending: false };
const parsed = (fields: object): Task => taskSchema.parse({ steps: [STEP], ...fields });

test("a step held until a time waits off the user's list with its time, and is theirs again once the time passed", () => {
  const held = parsed({ waits: [TIED] });
  assert.deepEqual([moveOf(held, rest).group, moveOf(held, rest).text, unlinkedWaits(held).length], ["waiting", waitsUntil(AT), 0]);
  const passed = parsed({ waits: [] });
  assert.deepEqual([moveOf(passed, rest).group, moveOf(passed, rest).text, unlinkedWaits(passed).length], ["needs-you", "Waits on tonight's run", 1]);
});

test("an act held until a time sends the session on to nothing meanwhile", () => {
  const todo = { title: "Build it", owner: "claude" };
  assert.equal(moveOf(parsed({ steps: [todo] }), rest).group, "needs-you");
  const held = moveOf(parsed({ steps: [todo], waits: [{ ...TIED, holds: null }] }), rest);
  assert.deepEqual([held.group, held.text, held.action], ["waiting", waitsUntil(AT), null]);
});

test("of two times that hold one step or one act, the lines name the one that comes first", () => {
  const later = { ...TIED, at: AT + HOUR };
  assert.equal(moveOf(parsed({ waits: [later, TIED] }), rest).text, waitsUntil(AT));
  const act = parsed({ steps: [{ title: "Build it", owner: "claude" }], waits: [{ ...later, holds: null }, { ...TIED, holds: null }] });
  const move = moveOf(act, rest);
  assert.equal(move.text, waitsUntil(AT));
  assert.equal(rowSaid({ task: act, move, thread: { id: TASK } }).say, `Until ${comingSaid(AT)}`);
});

test("the step's row on the page says until when it waits", () => {
  const rows = workflowOf(parsed({ steps: [STEP], waits: [TIED] }), rest).flatMap((row) => row.rows ?? []);
  assert.equal(rows.find((row) => row.title === STEP.title)?.about, `${waitsUntil(AT)}.`);
});

test("a step linked to a thread names that thread, whatever time another wait has", () => {
  const linked = { ...STEP, waitsOn: "thr_other", waitsOnName: "SHOP-1" };
  assert.equal(moveOf(parsed({ steps: [linked], waits: [TIED] }), rest).text, "Waits on SHOP-1");
});

test("a stopped landing stays the user's beside a wait on a time, and off their list beside a wait on its fix", () => {
  const stopped = {
    steps: [{ ...STEP, state: "done", proof: "ran", note: null }],
    landing: "main",
    built: { kind: "built", version: 1, status: "approved", body: { outcome: "The api lists prices.", visible: false } },
    land: { state: "stopped", tries: 1, detail: "its land command failed", commits: [], at: 1 },
  };
  const time = { ...TIED, holds: null };
  const fix = { on: "thr_other", onName: "SHOP-1", until: "lands", reason: "land again", since: 1 };
  const read = (waits: object[]) => {
    const task = parsed({ ...stopped, waits });
    const move = moveOf(task, rest);
    return [move.group, move.text, pageAsks(task, rest).length, ...(move.group === "waiting" ? [rowSaid({ task, move, thread: { id: TASK } }).say] : [])];
  };
  assert.deepEqual(read([time]), ["needs-you", "Landing stopped", 1]);
  assert.deepEqual(read([time, fix]), ["waiting", "Waits on SHOP-1", 0, "For SHOP-1, then it merges"]);
});

test("every tool text and refusal that speaks of waits says how a wait on a time is tied", async (t) => {
  const { harness } = await setUp(t);
  const describe = (tool: string) => harness.registrations.agentTools.find((each) => each.name === tool)?.description ?? "";
  for (const tool of ["visor_step", "visor_wait", "visor_chief_tasks"]) assert.ok(describe(tool).includes(TIME_WAIT), tool);
  const promised = await refusal(harness, "visor_chief_tell", { goal: { fit: "none" }, task: TASK, steer: "Hold the report. You are told when it lands." }, { threadId: CHIEF } as never);
  assert.ok(promised.includes(TIME_WAIT), promised);
  // A step set waiting with no link, and one that no open wait holds, are told how a time holds them.
  const wait = () => call(harness, "visor_step", { number: 1, state: "waiting", note: "tonight's run", onUser: false }, { threadId: TASK } as never);
  assert.ok((await wait()).includes(TIME_WAIT));
  await call(harness, "visor_wait", { until: "time", at: AT_GIVEN, reason: "hand the report over" }, { threadId: TASK } as never);
  assert.ok((await wait()).includes(TIME_WAIT));
  await call(harness, "visor_wait", { until: "time", at: AT_GIVEN, reason: "read the run", holds: 1 }, { threadId: TASK } as never);
  assert.ok(!(await wait()).includes(TIME_WAIT));
});

test("no skill sends a session to a bb automation for a date", () => {
  const files = readdirSync("skills", { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".md"));
  assert.ok(files.length > 0);
  assert.deepEqual(files.filter((file) => readFileSync(join("skills", file), "utf8").includes("automation create")), []);
});
