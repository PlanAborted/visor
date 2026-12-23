// thr_q2iq79guw2 replayed: the laptop slept mid-turn, Claude Code ended the turn with its sleep error, and bb's
// provider-retry declined it as not-retryable. The plugin resumes such a turn once, after the machine is fully awake
// (not in a DarkWake, and long enough for its network to be up), and tells the chief of a second cut.
// The data is test/replay/thr_q2iq79guw2.json: the thread and environment as bb read them on 2026-12-08, and the
// error bb gave for the failed turn of 2026-12-08 (provider/error at seq 5089 of the thread's log).
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import { taskSchema, type Task } from "../model/index.js";
import plugin from "../server.js";
import { workHost } from "./support/host.js";

interface Replay {
  thread: { id: string; environmentId: string } & Record<string, unknown>;
  environment: { id: string; hostId: string } & Record<string, unknown>;
  error: string;
}
const REPLAY = JSON.parse(readFileSync(new URL("./replay/thr_q2iq79guw2.json", import.meta.url), "utf8")) as Replay;

const TASK = REPLAY.thread.id;
const CHIEF = "thr_chief";
/** Within the minute after a full wake that the plugin leaves its network to come up. */
const NETWORK_COMING_UP_MS = 30_000;
/** Long enough for any wait the plugin takes after a full wake: the network is up within 32 s of a wake (2026-12-04..07). */
const LONG_AFTER_MS = 10 * 60_000;

/** How far the clock moves at once: a timer the plugin sets again after its async work falls due on a later step. */
const STEP_MS = 5_000;
/** The event-loop turns each step gives the plugin's async work to end. */
const STEP_TURNS = 30;

async function settled(done: () => boolean | Promise<boolean>, turns = 200): Promise<void> {
  for (let turn = 0; turn < turns && !(await done()); turn += 1) await new Promise((resolve) => setImmediate(resolve));
}

/** What the host says of the machine's last wake: when, and whether it was a full wake or a DarkWake. */
interface Machine {
  wokeAt: number;
  fullWake: boolean;
}

/**
 * The plugin over thr_q2iq79guw2's task as its sleep-cut turn left it, on a machine whose wake `machine` holds. `others`
 * are more tasks on the same machine whose turns stood as its did, and `held` is the hold each task's record holds.
 */
async function setUp(t: TestContext, machine: Machine, { others = [] as string[], held = null as Task["hold"] } = {}) {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: machine.wokeAt });
  const tasks = [TASK, ...others];
  const threadOf = (id: string) => ({ ...REPLAY.thread, id, parentThreadId: CHIEF });
  const thread = threadOf(TASK);
  const sent: { threadId: string; text: string }[] = [];
  const retried: { threadId: string }[] = [];
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) =>
          tasks.includes(threadId) ? threadOf(threadId) : { id: threadId, projectId: "proj_1", environmentId: "env_chief", title: threadId, status: "idle", parentThreadId: null },
        update: async () => ({}),
        list: async ({ threadIds = [] }: { threadIds?: string[] }) => threadIds.map((id) => ({ id, activity: { activeBackgroundCommandCount: 0, activeBackgroundAgentCount: 0 } })),
        send: async ({ threadId, input }: { threadId: string; input: { text: string }[] }) => (sent.push({ threadId, text: input[0]?.text ?? "" }), {}),
        retry: async ({ threadId }: { threadId: string }) => (retried.push({ threadId }), { requestId: "creq_resume" }),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
        context: async () => ({ usage: null }),
      },
      environments: {
        get: async ({ environmentId }: { environmentId: string }) =>
          environmentId === REPLAY.environment.id ? REPLAY.environment : { id: environmentId, hostId: "host_1", path: process.cwd(), status: "ready" },
      },
      projects: { list: async () => [] },
    } as never,
    experimental_callHostRpc: async (call) => {
      if (call.method === "lastWake") return { at: machine.wokeAt, fullWake: machine.fullWake };
      throw new Error(`no stub for ${call.method}`);
    },
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  for (const id of tasks) await bb.storage.kv.set(`task:${id}`, taskSchema.parse({ hold: held }));
  await bb.storage.kv.set("index", tasks);
  await plugin(bb);
  const dispatch = (from: { senderThreadId: string | null; originPluginId: string | null }) =>
    harness.registrations.hooks["message.dispatch"]!({ thread: makeThreadResponse(thread as never), queuedMessages: [], ...from } as never);
  return {
    retried,
    toChief: () => sent.filter((each) => each.threadId === CHIEF),
    dispatch,
    /** bb reports the turn the sleep cut, as it did for thr_q2iq79guw2. */
    cut: (id = TASK) => harness.emitThreadEvent("thread.failed", { thread: makeThreadResponse(threadOf(id) as never), error: REPLAY.error } as never),
    /** The user resumes the held task: its record holds no hold. */
    release: async () => bb.storage.kv.set(`task:${TASK}`, taskSchema.parse({ hold: null })),
    /** Time passes on the machine, and the plugin's timers that fall due run. */
    pass: async (ms: number) => {
      for (let passed = 0; passed < ms; passed += STEP_MS) {
        t.mock.timers.tick(Math.min(STEP_MS, ms - passed));
        await settled(() => false, STEP_TURNS);
      }
      await settled(() => false, STEP_TURNS);
    },
  };
}

test("a turn the sleep cut is resumed once, only after the machine is fully awake", async (t) => {
  // The machine is in a DarkWake when bb reports the cut: Power Nap's wakes sleep again within seconds.
  const machine: Machine = { wokeAt: Date.parse("2026-12-08T12:46:21Z"), fullWake: false };
  const { retried, pass, cut } = await setUp(t, machine);
  await cut();
  await pass(LONG_AFTER_MS);
  assert.deepEqual(retried, [], "the plugin resumed the turn in a DarkWake");

  // The user opens the lid: a full wake. The plugin resumes the turn once, and never again for the same cut.
  machine.wokeAt = Date.now();
  machine.fullWake = true;
  await pass(NETWORK_COMING_UP_MS);
  assert.deepEqual(retried, [], "the plugin resumed the turn before the network was up");
  await pass(LONG_AFTER_MS);
  assert.deepEqual(retried, [{ threadId: TASK }]);
  await pass(LONG_AFTER_MS);
  assert.equal(retried.length, 1, "the plugin resumed the same cut twice");
});

test("a resumed turn that the sleep cuts again reaches the chief once, and is not resumed again", async (t) => {
  const machine: Machine = { wokeAt: Date.parse("2026-12-08T12:46:21Z"), fullWake: true };
  const { retried, toChief, pass, cut } = await setUp(t, machine);
  await cut();
  await pass(LONG_AFTER_MS);
  assert.equal(retried.length, 1);

  // The resumed turn is cut too.
  await cut();
  machine.wokeAt = Date.now();
  await pass(LONG_AFTER_MS);
  await settled(() => toChief().length > 0);
  assert.equal(retried.length, 1, "the plugin resumed a second cut");
  assert.equal(toChief().length, 1, toChief().map((each) => each.text).join("\n---\n"));
});

test("while the plugin waits to resume a cut turn, the chief's steer is refused and the user's own message goes", async (t) => {
  const machine: Machine = { wokeAt: Date.parse("2026-12-08T12:46:21Z"), fullWake: false };
  const { dispatch, cut, pass } = await setUp(t, machine);
  await cut();
  await pass(0);
  assert.equal(((await dispatch({ senderThreadId: CHIEF, originPluginId: "visor" })) as { action: string }).action, "reject");
  assert.deepEqual(await dispatch({ senderThreadId: null, originPluginId: null }), { action: "proceed" });
});

test("one sleep that cuts several tasks' turns at once resumes each of them once", async (t) => {
  const machine: Machine = { wokeAt: Date.parse("2026-12-08T12:46:21Z"), fullWake: true };
  const others = ["thr_other1", "thr_other2"];
  const { retried, pass, cut } = await setUp(t, machine, { others });
  // bb reports the three cuts together, as one sleep ends every running turn at the same moment.
  await Promise.all([cut(), ...others.map((id) => cut(id))]);
  await pass(LONG_AFTER_MS);
  assert.deepEqual(retried.map((each) => each.threadId).sort(), [TASK, ...others].sort());
});

test("a held task's cut turn waits for the hold's release before the plugin resumes it", async (t) => {
  const machine: Machine = { wokeAt: Date.parse("2026-12-08T12:46:21Z"), fullWake: true };
  const hold = { how: "paused", by: "chief", why: "The laptop slept", at: machine.wokeAt, resumes: "user" } as Task["hold"];
  const { retried, pass, cut, release } = await setUp(t, machine, { held: hold });
  await cut();
  await pass(LONG_AFTER_MS);
  assert.deepEqual(retried, [], "the plugin resumed a held task");
  await release();
  await pass(LONG_AFTER_MS);
  assert.deepEqual(retried, [{ threadId: TASK }]);
});
