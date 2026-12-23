// A held task's queued retry: bb's provider-retry queues the retry of a turn that failed on the usage limit, and asks
// the plugin once it is due. While the task is held, whoever holds it and however, the retry waits in bb's queue
// with a time at which bb asks again, and goes once the hold ends. Each hold and release goes through the plugin's own tools, presses and events.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { makeMessageDispatchHookContext, makeQueueEntry, makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import { taskSchema, type Task } from "../model/index.js";
import plugin from "../server.js";
import { call, listedOpen, workHost } from "./support/host.js";

const TASK = "thr_task";
const CHIEF = "thr_chief";
const PUT_OFF = "Put the export off until next week";
const GO_ON = "Go on with the export now";

async function settled(done: () => boolean | Promise<boolean>): Promise<void> {
  for (let turn = 0; turn < 200 && !(await done()); turn += 1) await new Promise((resolve) => setImmediate(resolve));
}

const userRow = (text: string, createdAt: number) => ({ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text, createdAt });

/** The plugin over one resting task of the chief's, whose failed turn's retry bb may hold in its queue. */
async function setUp(t: TestContext) {
  const rows: Record<string, unknown[]> = { [TASK]: [userRow("/run-task Build the export", 1)], [CHIEF]: [userRow(PUT_OFF, 1)] };
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId, status: "idle", archivedAt: null, parentThreadId: threadId === CHIEF ? null : CHIEF }),
        update: async () => ({}),
        list: listedOpen,
        send: async () => ({}),
        stop: async () => ({}),
        timeline: async ({ threadId }: { threadId: string }) => ({ rows: rows[threadId] ?? [], timelinePage: { olderCursor: null } }),
        context: async () => ({ usage: null }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [] },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await bb.storage.kv.set(`task:${TASK}`, taskSchema.parse({ steps: [{ title: "Build it", owner: "claude" }] }));
  await bb.storage.kv.set("index", [TASK]);
  await plugin(bb);
  const thread = makeThreadResponse({ id: TASK, parentThreadId: CHIEF });
  const retry = makeQueueEntry({ threadId: TASK, payload: { kind: "retry" } } as never);
  const typed = makeQueueEntry({ id: "queued_2", threadId: TASK });
  const ask = async (queuedMessages: (typeof retry)[]) => harness.registrations.hooks["message.dispatch"]!(makeMessageDispatchHookContext({ thread, queuedMessages }));
  return {
    harness,
    rows,
    held: async () => ((await harness.callRpc("task_get", { threadId: TASK } as never)) as Task).hold,
    emit: (name: "thread.idle" | "thread.active") => harness.emitThreadEvent(name, { thread } as never),
    /** What the plugin answers bb on the due retry, on it beside a message the user queued, and on a send with no row yet. */
    onRetry: () => ask([retry]),
    onRetryAndTyped: () => ask([retry, typed]),
    onInline: () => ask([]),
  };
}
type Setup = Awaited<ReturnType<typeof setUp>>;

const PROCEED = { action: "proceed" };
/** The retry waits, and bb asks for it again by itself later: a wait with no such time could stay after its hold. */
async function waits(setup: Setup): Promise<void> {
  const decision = await setup.onRetry();
  assert.equal(decision.action, "wait");
  assert.ok(decision.action === "wait" && (decision.recheckAt ?? 0) > Date.now(), "bb never asks for the retry again");
}

const chiefHolds = ({ harness }: Setup, how: object) => call(harness, "visor_chief_hold", { task: TASK, reason: "Keep the usage limit", ...how }, { threadId: CHIEF });
const HOLDS: Record<string, (setup: Setup) => Promise<unknown>> = {
  "the chief paused": (setup) => chiefHolds(setup, {}),
  "the chief stopped": (setup) => chiefHolds(setup, { now: true }),
  "the chief deferred on the user's words": (setup) => chiefHolds(setup, { defer: true, quote: PUT_OFF }),
  "the user held from its menu": ({ harness }) => harness.callRpc("task_hold", { threadId: TASK } as never),
  "the user deferred": ({ harness }) => harness.callRpc("task_defer", { threadId: TASK } as never),
  "the user stopped in its thread": async ({ rows, emit, held }) => {
    rows[TASK]!.push({ kind: "system", systemKind: "operation", operationKind: "thread-interrupted", status: "completed", createdAt: 2 });
    await emit("thread.idle");
    await settled(async () => (await held()) !== null);
  },
};

for (const [name, take] of Object.entries(HOLDS)) {
  test(`the queued retry of a task ${name} waits, and goes once the user's word ends the hold`, async (t) => {
    const setup = await setUp(t);
    assert.deepEqual(await setup.onRetry(), PROCEED, "a task that is not held keeps its retry");
    await take(setup);
    assert.ok(await setup.held(), "the task is not held");
    await waits(setup);

    setup.rows[TASK]!.push(userRow("go on", Date.now() + 1000));
    await setup.emit("thread.active");
    await settled(async () => (await setup.held()) === null);
    assert.equal(await setup.held(), null);
    assert.equal(setup.harness.recheckCount, 0, "bb takes the retry up beside the turn the user's word started");
    assert.deepEqual(await setup.onRetry(), PROCEED);
  });
}

test("the chief's tell of the user's word ends the hold, and the retry may go", async (t) => {
  const setup = await setUp(t);
  await chiefHolds(setup, {});
  await waits(setup);
  setup.rows[CHIEF]!.push(userRow(GO_ON, Date.now() + 1000));
  await call(setup.harness, "visor_chief_tell", { task: TASK, quote: GO_ON }, { threadId: CHIEF });
  assert.equal(setup.harness.recheckCount, 0);
  assert.deepEqual(await setup.onRetry(), PROCEED);
});

test("a held task takes the user's own message, alone or beside its queued retry", async (t) => {
  const setup = await setUp(t);
  await chiefHolds(setup, {});
  assert.deepEqual(await setup.onInline(), PROCEED);
  assert.deepEqual(await setup.onRetryAndTyped(), PROCEED);
});
