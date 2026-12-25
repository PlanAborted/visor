// A wait on another thread: a step's waitsOn, or a wait tied with visor_wait. On a task, it ends once that task
// lands or closes, whatever its session does meanwhile; on a thread with no task, once it rests. The plugin reads
// it when the target's state changes, and once at its start for a change it missed.
// bb is the SDK's fake host.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import { taskSchema, type Task } from "../model/index.js";
import { moveOf } from "../read/move.js";
import { unlinkedWaits } from "../read/waits.js";
import plugin from "../server.js";
import { workHost, listedOpen } from "./support/host.js";
import { call } from "./support/tools.js";

const WAITER = "thr_waiter";
const OTHER = "thr_other";
const CHIEF = "thr_chief";

async function settled(done: () => boolean | Promise<boolean>): Promise<void> {
  for (let turn = 0; turn < 200 && !(await done()); turn += 1) await new Promise((resolve) => setImmediate(resolve));
}

const OPEN = { steps: [{ title: "Move tasks", owner: "claude", state: "done", proof: "ran" }] };
/** The other task landed on main, and open on a step that runs after its landing. */
const LANDED_OPEN = {
  steps: [
    { title: "Move tasks", owner: "claude", state: "done", proof: "ran" },
    { title: "Read the moved tasks back on the running bb", owner: "claude", state: "todo", afterLanding: true },
  ],
  landing: "main",
  land: { state: "landed", tries: 1, detail: null, commits: [], at: 1 },
};
const WAITING_STEP = { title: "Land on the moved tasks domain", owner: "claude", state: "waiting", note: "The tasks move lands first", onUser: false, waitsOn: OTHER };
const TASK_WAIT = { on: OTHER, onName: "BAKE-1", until: "lands", reason: "hand the Built report over", since: 1 };
/** An accepted report, and its landing that stopped on a run the chief started. */
const BUILT = { kind: "built", version: 1, status: "approved", body: { outcome: "The api lists prices.", visible: false } };
const STOPPED = { state: "stopped", tries: 1, detail: "its land command failed", commits: [], ranBy: "chief", at: 1 };

interface Setup {
  /** The other thread's task, or null for a thread with no task. */
  other?: object | null;
  /** The waiter's own record beyond its steps. */
  waiter?: object;
  /** The plugin's settings, as the user wrote them. */
  settings?: Record<string, string>;
}

async function setUp(t: TestContext, { other = OPEN, waiter = { steps: [WAITING_STEP] }, settings }: Setup = {}) {
  const sent: { threadId: string; text: string }[] = [];
  const state = { otherArchived: false, otherGone: false };
  const rows: unknown[] = [];
  const { bb, harness } = workHost(t, {
    ...(settings ? { settings } : {}),
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId, status: "idle", parentThreadId: CHIEF }),
        update: async () => ({}),
        archive: async () => ({}),
        stop: async () => ({}),
        list: async (args: { threadIds?: string[] }) =>
          (await listedOpen(args))
            .filter((thread) => !(state.otherGone && thread.id === OTHER))
            .map((thread) => (state.otherArchived && thread.id === OTHER ? { ...thread, archivedAt: 1 } : thread)),
        send: async ({ threadId, input }: { threadId: string; input: { text: string }[] }) => (sent.push({ threadId, text: input[0]?.text ?? "" }), {}),
        timeline: async () => ({ rows, timelinePage: { olderCursor: null } }),
        context: async () => ({ usage: null }),
        interactions: { list: async () => [] },
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      // The projects setting names a folder: the threads' project sits there.
      projects: { list: async () => (settings ? [{ id: "proj_1", name: "work", sources: [{ type: "local_path", hostId: "host_1", path: process.cwd(), isDefault: true }] }] : []) },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await bb.storage.kv.set(`task:${WAITER}`, taskSchema.parse(waiter));
  if (other) await bb.storage.kv.set(`task:${OTHER}`, taskSchema.parse(other));
  await bb.storage.kv.set("index", other ? [WAITER, OTHER] : [WAITER]);
  await plugin(bb);
  const waiterTask = async () => (await harness.callRpc("task_get", { threadId: WAITER } as never)) as Task;
  const step = async () => (await waiterTask()).steps[0];
  const emit = (name: "thread.idle" | "thread.archived" | "thread.deleted" | "thread.active", id = OTHER) =>
    harness.emitThreadEvent(name, { thread: makeThreadResponse({ id, parentThreadId: CHIEF }) } as never);
  const told = () => sent.filter((each) => each.threadId === WAITER && each.text.includes(OTHER));
  /** Write the other task through the store, as a tool or a landing of the plugin writes it. */
  const writeOther = async (change: object) => {
    const current = (await harness.callRpc("task_get", { threadId: OTHER } as never)) as Task;
    assert.equal((await harness.runCli(["set", OTHER, JSON.stringify({ ...current, interview: null, ...change })])).exitCode, 0);
  };
  const close = async () => {
    state.otherArchived = true;
    await emit("thread.archived");
  };
  return { bb, harness, step, waiterTask, emit, told, close, writeOther, state, rows, sent };
}

test("a step that waits on another task stays waiting while that task's session rests, and wakes once the task closes", async (t) => {
  const { step, emit, told, close } = await setUp(t);
  await emit("thread.idle");
  await settled(async () => false);
  assert.equal((await step())?.state, "waiting");
  assert.equal(told().length, 0);
  await close();
  await settled(async () => (await step())?.state === "todo");
  assert.equal((await step())?.state, "todo");
  await settled(() => told().length > 0);
  assert.match(told()[0]?.text ?? "", /is closed, without landing/);
});

test("a step that waits on a thread with no task wakes once that thread rests", async (t) => {
  const { step, emit, told } = await setUp(t, { other: null });
  await emit("thread.idle");
  await settled(async () => (await step())?.state === "todo");
  assert.equal((await step())?.state, "todo");
  await settled(() => told().length > 0);
  assert.match(told()[0]?.text ?? "", /now rests/);
});

test("a wait tied with visor_wait ends once the other task's landing is written, with no event of its thread", async (t) => {
  const { waiterTask, told, writeOther } = await setUp(t, { waiter: { steps: [], waits: [TASK_WAIT] } });
  await settled(async () => false);
  assert.equal((await waiterTask()).waits.length, 1);
  await writeOther({ landing: "main", land: { state: "landed", tries: 1, detail: null, commits: [], at: 2 } });
  await settled(async () => (await waiterTask()).waits.length === 0);
  assert.equal((await waiterTask()).waits.length, 0);
  await settled(() => told().length > 0);
  assert.match(told()[0]?.text ?? "", /landed its work on main/);
  assert.match(told()[0]?.text ?? "", /hand the Built report over/);
});

test("a wait on a landing tells the session when the task closes without landing", async (t) => {
  const { waiterTask, told, close } = await setUp(t, { waiter: { steps: [], waits: [TASK_WAIT] } });
  await close();
  await settled(async () => (await waiterTask()).waits.length === 0);
  await settled(() => told().length > 0);
  assert.match(told()[0]?.text ?? "", /is closed, without landing/);
});

test("a wait whose thread is deleted tells the session it is gone", async (t) => {
  const { waiterTask, told, emit, state } = await setUp(t, { waiter: { steps: [], waits: [TASK_WAIT] } });
  state.otherGone = true;
  await emit("thread.deleted");
  await settled(() => told().length > 0);
  assert.match(told()[0]?.text ?? "", /is gone from bb/);
  assert.equal((await waiterTask()).waits.length, 0);
});

test("a held waiter keeps its wait while held, and is told once the user's word releases it", async (t) => {
  const hold = { how: "stopped", by: "user", why: "You stopped it in its thread.", at: 1, resumes: "user" };
  const { waiterTask, told, close, emit, rows } = await setUp(t, { waiter: { steps: [], waits: [TASK_WAIT], hold } });
  await close();
  await settled(async () => false);
  assert.equal((await waiterTask()).waits.length, 1);
  assert.equal(told().length, 0);
  // The user's word reaches the waiter's thread after the hold, and its turn starts.
  rows.push({ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text: "Go on", createdAt: 2 });
  await emit("thread.active", WAITER);
  await settled(() => told().length > 0);
  assert.equal(told().length, 1);
  assert.match(told()[0]?.text ?? "", /is closed, without landing/);
  assert.equal((await waiterTask()).hold, null);
  assert.equal((await waiterTask()).waits.length, 0);
});

test("a landing written while the plugin was not loaded wakes the step at the plugin's start", async (t) => {
  const { step, told } = await setUp(t, { other: LANDED_OPEN });
  await settled(async () => (await step())?.state === "todo");
  assert.equal((await step())?.state, "todo");
  await settled(() => told().length > 0);
  assert.match(told()[0]?.text ?? "", /landed its work on main/);
});

test("visor_wait ties a wait on another task's landing, and refuses one whose thread already closed", async (t) => {
  const { harness, waiterTask, close } = await setUp(t, { other: { ...OPEN, keys: ["BAKE-1"] }, waiter: { steps: [] } });
  const wait = async (until: string) => JSON.stringify(await harness.callAgentTool("visor_wait", { on: OTHER, until, reason: "hand the Built report over" }, { threadId: WAITER }));
  assert.match(String(await wait("rests")), /carries a task/);
  assert.match(String(await wait("lands")), /until it lands/);
  assert.deepEqual((await waiterTask()).waits.map((each) => [each.on, each.onName, each.until, each.reason]), [[OTHER, "BAKE-1", "lands", "hand the Built report over"]]);
  await close();
  await settled(async () => (await waiterTask()).waits.length === 0);
  assert.match(String(await wait("closes")), /already moved: it is closed, without landing/);
});

/** The other task with two steps of Claude's, the second one the waiter's wait is on. */
const TWO_STEPS = {
  steps: [
    { title: "Move tasks", owner: "claude", state: "done", proof: "ran" },
    { title: "Expose the tasks rpc", owner: "claude", state: "doing" },
  ],
};

test("a wait on another task's step wakes once visor_step marks that step done", async (t) => {
  const { harness, waiterTask, told } = await setUp(t, { other: TWO_STEPS, waiter: { steps: [] } });
  const tied = JSON.stringify(await harness.callAgentTool("visor_wait", { on: OTHER, until: "step", step: 2, reason: "call the tasks rpc" }, { threadId: WAITER }));
  assert.match(tied, /until its step \\"Expose the tasks rpc\\" is done/);
  assert.equal((await waiterTask()).waits[0]?.step, "Expose the tasks rpc");
  const marked = JSON.stringify(await harness.callAgentTool("visor_step", { number: 2, state: "done", proof: "ran the rpc test and saw it answer" }, { threadId: OTHER }));
  assert.match(marked, /Step 2 is done/);
  await settled(() => told().length > 0);
  assert.match(told()[0]?.text ?? "", /marked its step "Expose the tasks rpc" done/);
  assert.equal((await waiterTask()).waits.length, 0);
});

/** The waiter's two steps, each waiting on another step of the other task. */
const TWO_HELD = {
  steps: [
    { title: "Read the moved tasks", owner: "claude", state: "waiting", note: "BAKE-1", onUser: false, since: 1 },
    { title: "Call the tasks rpc", owner: "claude", state: "waiting", note: "BAKE-1", onUser: false, since: 1 },
  ],
};
const HELD_ON = {
  keys: ["BAKE-1"],
  steps: [
    { title: "Move tasks", owner: "claude", state: "doing" },
    { title: "Expose the tasks rpc", owner: "claude", state: "todo" },
  ],
};

test("a step a visor_wait holds is no wait that nothing wakes while that wait is open, and is one again once it ended, though another wait on the same thread is open", async (t) => {
  const { harness, waiterTask, writeOther } = await setUp(t, { other: HELD_ON, waiter: TWO_HELD });
  const tie = async (more: object) => JSON.stringify(await harness.callAgentTool("visor_wait", { on: OTHER, until: "step", reason: "go on", ...more }, { threadId: WAITER }));
  const unlinked = async () => unlinkedWaits(await waiterTask()).map((each) => each.number);
  // A wait that names no step covers none, and the session is told how to tie it.
  assert.match(await tie({ step: 1 }), /Step 1 waits and no open wait of yours holds it.*tie a wait on that thread with holds 1/);
  assert.deepEqual(await unlinked(), [1, 2]);
  await harness.callAgentTool("visor_wait", { drop: 1 }, { threadId: WAITER });
  assert.match(await tie({ step: 1, holds: 3 }), /This task has no step 3/);
  assert.match(await tie({ step: 1, holds: 1 }), /Step 2 waits and no open wait of yours holds it/);
  assert.deepEqual(await unlinked(), [2]);
  assert.doesNotMatch(await tie({ step: 2, holds: 2 }), /no open wait of yours holds it/);
  assert.deepEqual(await unlinked(), []);
  await writeOther({ steps: [{ ...HELD_ON.steps[0], state: "done", proof: "ran" }, HELD_ON.steps[1]] });
  await settled(async () => (await waiterTask()).waits.length === 1);
  assert.deepEqual((await waiterTask()).waits.map((each) => each.holds), ["Call the tasks rpc"]);
  assert.deepEqual(await unlinked(), [1]);
});

test("two steps can wait on one landing, each held by a wait of its own, and the same step is not held twice", async (t) => {
  const { harness, waiterTask } = await setUp(t, { waiter: TWO_HELD });
  const tie = async (holds: number) => JSON.stringify(await harness.callAgentTool("visor_wait", { on: OTHER, until: "lands", reason: "go on", holds }, { threadId: WAITER }));
  await tie(1);
  await tie(2);
  assert.match(await tie(2), /already waits on/);
  assert.deepEqual((await waiterTask()).waits.map((each) => each.holds), ["Read the moved tasks", "Call the tasks rpc"]);
});

test("a wait on another task's step says so when a revision drops that step", async (t) => {
  const { waiterTask, told, writeOther } = await setUp(t, {
    other: TWO_STEPS,
    waiter: { steps: [], waits: [{ ...TASK_WAIT, until: "step", step: "Expose the tasks rpc" }] },
  });
  await settled(async () => false);
  assert.equal(told().length, 0);
  await writeOther({ steps: [TWO_STEPS.steps[0], { title: "Read the tasks from the store", owner: "claude", state: "todo" }] });
  await settled(() => told().length > 0);
  assert.match(told()[0]?.text ?? "", /dropped its step "Expose the tasks rpc" from its plan/);
  assert.equal((await waiterTask()).waits.length, 0);
});

test("a task with every step done and an open wait reads as waiting, and its resting session is sent nothing", async (t) => {
  const done = { steps: [{ title: "Build the export", owner: "claude", state: "done", proof: "ran" }], waits: [TASK_WAIT] };
  const { waiterTask, emit, sent } = await setUp(t, { waiter: done });
  const move = moveOf(await waiterTask(), { working: false, pending: false });
  assert.deepEqual([move.group, move.text, move.action, move.since], ["waiting", "Waits on BAKE-1", null, TASK_WAIT.since]);
  await emit("thread.idle", WAITER);
  await settled(async () => false);
  assert.deepEqual(sent.filter((each) => each.threadId === WAITER), []);
});

test("a held waiter whose hold any write releases, as visor_chief_tell or the session cap does, is told of a wait that ended meanwhile", async (t) => {
  const hold = { how: "paused", by: "chief", why: "The slot is busy", at: 1, resumes: "chief" };
  const { harness, waiterTask, told, close } = await setUp(t, { waiter: { steps: [WAITING_STEP], hold } });
  await close();
  await settled(async () => false);
  assert.equal(told().length, 0);
  const current = await waiterTask();
  assert.equal((await harness.runCli(["set", WAITER, JSON.stringify({ ...current, interview: null, hold: null })])).exitCode, 0);
  await settled(() => told().length > 0);
  assert.equal(told().length, 1);
  assert.equal((await waiterTask()).steps[0]?.state, "todo");
});

test("a wait on a landing ends when the landing is written, even while the target is held", async (t) => {
  const hold = { how: "paused", by: "chief", why: "The slot is busy", at: 1, resumes: "chief" };
  const { waiterTask, told, writeOther } = await setUp(t, { other: { ...OPEN, hold }, waiter: { steps: [], waits: [TASK_WAIT] } });
  await writeOther({ landing: "main", land: { state: "landed", tries: 1, detail: null, commits: [], at: 2 } });
  await settled(() => told().length > 0);
  assert.match(told()[0]?.text ?? "", /landed its work on main/);
  assert.equal((await waiterTask()).waits.length, 0);
});

test("a stopped landing tied to a fix waits off the user's list, and lands again by itself once the fix lands", async (t) => {
  const settings = { projects: JSON.stringify({ [process.cwd()]: { landing: "main" } }) };
  const { waiterTask, writeOther, told } = await setUp(t, { settings, waiter: { ...OPEN, built: BUILT, landing: "main", land: STOPPED, waits: [TASK_WAIT] } });
  assert.equal(moveOf(await waiterTask(), { working: false, pending: false }).group, "waiting");
  await writeOther({ landing: "main", land: { state: "landed", tries: 1, detail: null, commits: [], at: 2 } });
  // The plugin's own run clears who ran it last: a later stop reaches the chief again.
  await settled(async () => (await waiterTask()).land?.ranBy === null);
  const after = await waiterTask();
  assert.equal(after.waits.length, 0);
  assert.equal(after.land?.ranBy, null);
  // The landing is what the session held back: it is not sent on beside it.
  assert.equal(told().length, 0);
});

test("a stopped landing lands again once its fix lands, beside a wait on a time that is open or that ends with it", async (t) => {
  const settings = { projects: JSON.stringify({ [process.cwd()]: { landing: "main" } }) };
  for (const [at, left, notices] of [[Date.now() + 3_600_000, 1, 0], [1, 0, 1]] as const) {
    const time = { until: "time", at, holds: null, reason: "read the night's run", since: 1 };
    const { harness, waiterTask, writeOther, sent } = await setUp(t, { settings, waiter: { ...OPEN, built: BUILT, landing: "main", land: STOPPED, waits: [TASK_WAIT, time], hold: { by: "user", how: "stopped", at: 1, why: "Later" } } });
    await writeOther({ landing: "main", land: { state: "landed", tries: 1, detail: null, commits: [], at: 2 } });
    await settled(async () => false);
    assert.equal((await waiterTask()).waits.length, 2, "a held task keeps its waits");
    assert.equal((await harness.runCli(["set", WAITER, JSON.stringify({ ...(await waiterTask()), interview: null, hold: null })])).exitCode, 0);
    await settled(async () => (await waiterTask()).land?.ranBy === null);
    const after = await waiterTask();
    assert.deepEqual([after.land?.ranBy, after.waits.length], [null, left]);
    assert.equal(sent.filter((each) => each.threadId === WAITER && each.text.includes("You waited until")).length, notices);
  }
});

test("a stopped landing whose fix closes without landing is not run again, and its session is told", async (t) => {
  const settings = { projects: JSON.stringify({ [process.cwd()]: { landing: "main" } }) };
  const { waiterTask, told, close } = await setUp(t, { settings, waiter: { ...OPEN, built: BUILT, landing: "main", land: STOPPED, waits: [TASK_WAIT] } });
  await close();
  await settled(() => told().length > 0);
  const after = await waiterTask();
  assert.equal(after.waits.length, 0);
  assert.equal(after.land?.state, "stopped");
  assert.equal(after.land?.ranBy, "chief");
  assert.match(told()[0]?.text ?? "", /is closed, without landing/);
});

test("a wait the chief ties with unblocks names the new task by the chief's title, then by its own once it begins, and never by its thread id", async (t) => {
  const STUCK = "thr_stuck";
  const FIX = "thr_new1";
  const ASK = "Fix the fault the stuck task hit";
  const titles = new Map<string, string | null>([[STUCK, "SHOP-1326 Show the PR"]]);
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        list: listedOpen,
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: titles.get(threadId) ?? null, projectId: "proj_setup", parentThreadId: CHIEF, status: "idle", archivedAt: null }),
        timeline: async () => ({ rows: [{ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text: ASK, createdAt: 1 }], timelinePage: { olderCursor: null } }),
        update: async ({ threadId, title }: { threadId: string; title?: string }) => (title !== undefined && titles.set(threadId, title), {}),
        spawn: async () => ({ id: FIX }),
        send: async () => ({}),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [{ id: "proj_setup", name: "setup", sources: [{ type: "local_path", hostId: "host_1", path: "/code/setup", isDefault: true }] }] },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await bb.storage.kv.set("index", [STUCK]);
  await bb.storage.kv.set(`task:${STUCK}`, taskSchema.parse({ keys: ["SHOP-1326"], steps: [{ title: "Open the PR", owner: "claude", state: "done", proof: "ran" }] }));
  await plugin(bb);
  await call(harness, "visor_chief_start", { goal: { fit: "none" }, project: "setup", title: "Fix the fault", summary: "The work you asked for is done.", ask: ASK, kind: "change", quote: ASK, unblocks: [STUCK] }, { threadId: CHIEF });
  const stuckMove = async () => moveOf((await harness.callRpc("task_get", { threadId: STUCK } as never)) as Task, { working: false, pending: false }).text;
  // The new task has the title the chief gave it at its start, until its session names it.
  assert.equal(await stuckMove(), "Waits on Fix the fault");
  await call(harness, "visor_begin", { title: "Fill till list titles" }, { threadId: FIX });
  // The line keeps the sidebar's room for who it waits on (WHO_MAX), so a long title ends in an ellipsis.
  assert.equal(await stuckMove(), "Waits on Fill till list…");
  const onName = async () => taskSchema.parse(await bb.storage.kv.get(`task:${STUCK}`)).waits[0]?.onName;
  assert.equal(await onName(), "Fill till list titles");
  // A key the task takes later, as its card or bb visor keys gives it, names the wait in place of the title.
  assert.equal((await harness.runCli(["keys", FIX, "BAKE-9"])).exitCode, 0);
  await settled(async () => (await onName()) === "BAKE-9");
  assert.equal(await stuckMove(), "Waits on BAKE-9");
});

test("a wait stored with no name takes its target's key as the plugin loads", async (t) => {
  const { waiterTask } = await setUp(t, { other: { ...OPEN, keys: ["BAKE-1"] }, waiter: { steps: [OPEN.steps[0]], waits: [{ ...TASK_WAIT, onName: null }] } });
  await settled(async () => (await waiterTask()).waits[0]?.onName === "BAKE-1");
  assert.equal(moveOf(await waiterTask(), { working: false, pending: false }).text, "Waits on BAKE-1");
});
