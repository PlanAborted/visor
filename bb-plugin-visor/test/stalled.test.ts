// A resting session that nothing sends on goes on within two minutes, or its row says it rests (domains/sessions/stalled.ts).
// bb is the SDK's fake host, and the test moves the 20-second clock by hand.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import { taskSchema, type Task } from "../model/index.js";
import plugin from "../server.js";
import { workHost } from "./support/host.js";
import { TASK_STATES } from "./support/states.js";
import { finishedTurn } from "./support/timeline.js";
import { SLOT_READ_MS } from "../domains/ranks/index.js";

const TASK = "thr_task";
const ASK = "**Your context is cleared at the end of this turn**";
/** An accepted report on a project that lands on main, with no landing started. */
const ACCEPTED = TASK_STATES.find((each) => each.name === "on main: waits for Claude to rest")!.task;
/** A report that waits on the user, beside an answer of theirs. */
const ANSWERED = TASK_STATES.find((each) => each.name === "ask: the report, lands on main")!.task!;
const STEP = taskSchema.parse({ steps: [{ title: "Bake the rye", owner: "claude" }] });

async function resting(t: TestContext, { asked = false, rows = [] as object[] } = {}) {
  const state = { sent: [] as string[], cleared: 0, held: null as Promise<void> | null, taking: null as Promise<void> | null, status: "idle", queuedWork: "none", sendFails: false, readFails: false };
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: Date.now() });
  const at = Date.now();
  const { bb, harness } = workHost(t, {
    settings: { resetAt: 50, projects: JSON.stringify({ [process.cwd()]: { landing: "main", check: "none" } }) },
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId, status: state.status, archivedAt: null }),
        update: async () => ({}),
        list: async ({ threadIds = [], limit }: { threadIds?: string[]; limit?: number }) => {
          if (limit === 0) throw new Error("limit must be positive");
          return threadIds.map((id) => ({ id, archivedAt: null, status: state.status, queuedWork: state.queuedWork, activity: { activeBackgroundCommandCount: 0, activeBackgroundAgentCount: 0 } }));
        },
        send: async ({ input }: { input: { text: string }[] }) => {
          await state.taking;
          if (state.sendFails) throw new Error("bb did not take the message");
          return state.sent.push(input[0]?.text ?? ""), {};
        },
        timeline: async () => {
          await state.held;
          if (state.readFails) throw new Error("bb did not answer");
          return { rows, timelinePage: { olderCursor: null } };
        },
        context: async () => ({ usage: null }),
        clearContext: async () => ((state.cleared += 1), {}),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [{ id: "proj_1", name: "shop", sources: [{ type: "local_path", hostId: "host_1", path: process.cwd() }] }] },
    } as never,
  });
  await bb.storage.kv.set("index", [TASK]);
  // The task has no move until the plugin loaded: its start sends on what it finds.
  await bb.storage.kv.set(`task:${TASK}`, taskSchema.parse({}));
  await plugin(bb);
  const turns = async () => {
    for (let turn = 0; turn < 200; turn += 1) await new Promise((resolve) => setImmediate(resolve));
  };
  await turns();
  await bb.storage.kv.set(`task:${TASK}`, STEP);
  await bb.storage.kv.set(`sent-on:${TASK}`, "");
  state.sent.length = 0;
  if (asked) {
    await bb.storage.kv.set(`reset:${TASK}`, "asked");
    await bb.storage.kv.set(`reset-asked-at:${TASK}`, at);
  }
  /** Let one read of the 20-second clock run to its end. */
  const look = async () => {
    t.mock.timers.tick(SLOT_READ_MS);
    await turns();
  };
  const kept = (key: string) => bb.storage.kv.get<string>(`${key}:${TASK}`);
  return { bb, state, look, turns, kept, harness, at };
}

test("a clear whose ask never reached the session is dropped within two minutes, and the session goes on uncleared", async (t) => {
  const { state, look, kept, harness } = await resting(t, { asked: true });
  for (let looks = 0; looks < 3; looks += 1) await look();
  assert.deepEqual([state.sent, await kept("reset")], [[], "asked"]);
  await look();
  assert.equal(state.sent.length, 1);
  assert.match(state.sent[0]!, /Your context was not cleared, and the task goes on[^]*Carry out step 1: Bake the rye/);
  assert.deepEqual([state.cleared, await kept("reset")], [0, ""]);
  assert.match(JSON.stringify(harness.logEntries), /the context of thr_task is not cleared: its ask did not end in a clear/);
  // Sent once: the session that rests on it again is not sent it a second time.
  for (let looks = 0; looks < 5; looks += 1) await look();
  assert.equal(state.sent.length, 1);
});

test("a session whose timeline bb does not give is not sent on, as the user can have stopped it: its row says it rests", async (t) => {
  const { state, look, kept } = await resting(t, { asked: true });
  state.readFails = true;
  for (let looks = 0; looks < 4; looks += 1) await look();
  assert.deepEqual([state.sent, state.cleared, await kept("reset")], [[], 0, ""]);
  assert.notEqual(await kept("sent-on"), "");
});

test("a session the user stopped is held, never sent on, when the read of its stop failed at the rest", async (t) => {
  const rows: object[] = [];
  const { state, look, harness } = await resting(t, { rows });
  rows.push({ kind: "system", operationKind: "thread-interrupted", createdAt: 1 });
  state.readFails = true;
  await harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: TASK }) } as never);
  await look();
  state.readFails = false;
  for (let looks = 0; looks < 5; looks += 1) await look();
  assert.deepEqual(state.sent, []);
  assert.equal(((await harness.callRpc("task_get", { threadId: TASK } as never)) as { hold: { how: string } | null }).hold?.how, "stopped");
});

test("a report held by an answer Claude did not hear stays held, and the answer is what the session is sent on with", async (t) => {
  const { bb, state, look, at } = await resting(t);
  // The answer came after the rest, and its own notice did not reach the session.
  await bb.storage.kv.set(`task:${TASK}`, { ...ANSWERED, settling: at + 1 });
  for (let looks = 0; looks < 2; looks += 1) await look();
  assert.equal((await bb.storage.kv.get<Task>(`task:${TASK}`))?.settling, at + 1);
  assert.match(state.sent[0] ?? "", /answer/i);
});

test("a stop a hold already answered holds the task no second time once the hold is lifted", async (t) => {
  const rows: object[] = [];
  const { bb, state, look, harness, at } = await resting(t, { rows });
  rows.push({ kind: "system", operationKind: "thread-interrupted", createdAt: at });
  await harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: TASK }) } as never);
  await look();
  const task = async () => (await bb.storage.kv.get<Task>(`task:${TASK}`))!;
  assert.equal((await task()).hold?.how, "stopped");
  // The hold is lifted, and the message that follows it does not reach the session.
  await bb.storage.kv.set(`task:${TASK}`, { ...(await task()), hold: null });
  for (let looks = 0; looks < 2; looks += 1) await look();
  assert.equal((await task()).hold, null);
  assert.equal(state.sent.length, 1);
});

test("an accepted report whose landing did not start at the rest starts it at the next looks", async (t) => {
  const { bb, state, look, harness } = await resting(t);
  await bb.storage.kv.set(`task:${TASK}`, ACCEPTED);
  const land = async () => ((await harness.callRpc("task_get", { threadId: TASK } as never)) as Task).land;
  await look();
  assert.equal(await land(), null);
  await look();
  assert.notEqual(await land(), null);
  assert.deepEqual(state.sent, []);
});

test("a clear whose turn's end the plugin missed comes at the second look", async (t) => {
  const rows: object[] = [];
  const { state, look, at } = await resting(t, { asked: true, rows });
  rows.push(finishedTurn([{ kind: "conversation", role: "user", initiator: "agent", senderThreadId: "thr_work_plugin", text: ASK, createdAt: at + 1 }]));
  await look();
  assert.equal(state.cleared, 0);
  await look();
  assert.equal(state.cleared, 1);
  assert.match(state.sent[0] ?? "", /Your context was cleared[^]*Carry out step 1/);
});

test("a move no event sent goes out at the second look, once", async (t) => {
  const { state, look } = await resting(t);
  await look();
  assert.deepEqual(state.sent, []);
  for (let looks = 0; looks < 5; looks += 1) await look();
  assert.equal(state.sent.length, 1);
  assert.match(state.sent[0]!, /Carry out step 1: Bake the rye/);
});

test("a task set to the same move again is looked at twice anew before its session is sent on", async (t) => {
  const { state, look, harness } = await resting(t);
  await look();
  await harness.runCli(["set", TASK, JSON.stringify(STEP)]);
  await look();
  assert.deepEqual(state.sent, []);
  await look();
  assert.equal(state.sent.length, 1);
});

test("a rest from before the task was replaced, of which bb tells late, sends nothing and holds nothing", async (t) => {
  const rows: object[] = [];
  const { state, harness, turns, at } = await resting(t, { rows });
  rows.push({ kind: "system", operationKind: "thread-interrupted", createdAt: at - 1 });
  await harness.runCli(["set", TASK, JSON.stringify(STEP)]);
  const rested = (updatedAt: number) => harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: TASK, updatedAt }) } as never);
  await rested(at - 1);
  await turns();
  assert.deepEqual(state.sent, []);
  assert.equal(((await harness.callRpc("task_get", { threadId: TASK } as never)) as Task).hold, null);
  await rested(at + 1);
  await turns();
  assert.equal(state.sent.length, 1);
});

test("a task is replaced only once bb took the message on its way for the one before", async (t) => {
  const { state, harness, turns } = await resting(t);
  let take = () => {};
  state.taking = new Promise((resolve) => (take = resolve));
  await harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: TASK }) } as never);
  await turns();
  const order: string[] = [];
  const replaced = harness.runCli(["set", TASK, JSON.stringify(STEP)]).then(() => order.push("replaced"));
  await turns();
  order.push("taken");
  take();
  await replaced;
  assert.deepEqual([state.sent.length, order], [1, ["taken", "replaced"]]);
});

for (const [began, begin] of [
  ["a rest", ({ harness }) => harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: TASK }) } as never)],
  ["the second look", async ({ look }) => (await look(), await look())],
] as [string, (from: Awaited<ReturnType<typeof resting>>) => Promise<unknown>][]) {
  test(`a send that ${began} began for a task is not made once the task is replaced`, async (t) => {
    const from = await resting(t);
    let answer = () => {};
    from.state.held = new Promise((resolve) => (answer = resolve));
    await begin(from);
    await from.harness.runCli(["set", TASK, JSON.stringify(STEP)]);
    answer();
    await from.turns();
    await from.look();
    assert.deepEqual(from.state.sent, []);
    await from.look();
    assert.equal(from.state.sent.length, 1);
  });
}

test("a send that fails leaves the row saying that the session rests, and the log says why", async (t) => {
  const { state, look, kept, harness } = await resting(t, { asked: true });
  state.sendFails = true;
  for (let looks = 0; looks < 4; looks += 1) await look();
  assert.deepEqual(state.sent, []);
  // The kept move tells a row that goes on by itself from one that rests (read/move.ts, onceSent).
  assert.notEqual(await kept("sent-on"), "");
  assert.match(JSON.stringify(harness.logEntries), /thr_task is not sent on, and its row says it rests: Error: bb did not take the message/);
});

for (const [name, change] of Object.entries({ works: { status: "active" }, failed: { status: "error" }, "has a message on its way": { queuedWork: "waiting" } }))
  test(`a session that ${name} is not sent on`, async (t) => {
    const { state, look, kept } = await resting(t, { asked: true });
    Object.assign(state, change);
    for (let looks = 0; looks < 8; looks += 1) await look();
    assert.deepEqual([state.sent, state.cleared, await kept("reset")], [[], 0, "asked"]);
  });

test("the watches read nothing of bb while no task is open, as bb refuses a list of no threads", async (t) => {
  const { bb, look, harness } = await resting(t);
  await bb.storage.kv.set("index:open", []);
  await look();
  assert.doesNotMatch(JSON.stringify(harness.logEntries), /limit must be positive/);
});

const HOLD = { how: "paused", by: "user", why: "Later", at: 1, resumes: "user", quote: null };
const REST = { on: "user", needs: "Your word", why: "It waits for the user.", by: "session", at: 1, move: "Start step 1" };
for (const [name, change] of Object.entries({ "is held": { hold: HOLD }, "waits on the user with its reason": { rest: REST }}))
  test(`a task that ${name} is sent nothing`, async (t) => {
    const { bb, state, look } = await resting(t);
    await bb.storage.kv.set(`task:${TASK}`, taskSchema.parse({ ...STEP, ...change }));
    for (let looks = 0; looks < 8; looks += 1) await look();
    assert.deepEqual(state.sent, []);
  });
