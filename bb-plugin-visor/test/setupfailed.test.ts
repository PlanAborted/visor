// thr_6t8qyywe8t replayed: bb could not set up its workspace, so each message to it starts a setup that fails at
// once. The plugin sends such a task nothing, and tells the chief once, with bb's reason and its recovery command.
// The data is test/replay/thr_6t8qyywe8t.json: the thread and environment as bb read them on 2026-12-07.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import { taskSchema, type Task } from "../model/index.js";
import { moveOf, SETUP_REFUSAL } from "../read/move.js";
import plugin from "../server.js";
import { workHost } from "./support/host.js";

interface Replay {
  thread: { id: string; environmentId: string; runtime: { displayStatus: string; failure: string | null } } & Record<string, unknown>;
  environment: { id: string; status: string; statusMessage: string | null } & Record<string, unknown>;
  error: string;
}
const REPLAY = JSON.parse(readFileSync(new URL("./replay/thr_6t8qyywe8t.json", import.meta.url), "utf8")) as Replay;

const TASK = REPLAY.thread.id;
const CHIEF = "thr_chief";
const RECOVERY = "bb environment cleanup env_ddpvxhrvyp --recover";

async function settled(done: () => boolean | Promise<boolean>): Promise<void> {
  for (let turn = 0; turn < 200 && !(await done()); turn += 1) await new Promise((resolve) => setImmediate(resolve));
}

type State = { thread: Record<string, unknown>; environment: Record<string, unknown> };

/** The plugin over thr_6t8qyywe8t's thread and environment as state holds them, the task as it stood: its session never ran a turn, so it has no intent, and its move sends it on to find one. */
async function setUp(t: TestContext, state: State, chief = true) {
  const sent: { threadId: string; text: string }[] = [];
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) =>
          threadId === TASK ? state.thread : { id: threadId, projectId: "proj_1", environmentId: "env_chief", title: threadId, status: "idle", parentThreadId: null },
        update: async () => ({}),
        list: async ({ threadIds = [] }: { threadIds?: string[] }) => threadIds.map((id) => ({ id, activity: { activeBackgroundCommandCount: 0, activeBackgroundAgentCount: 0 } })),
        send: async ({ threadId, input }: { threadId: string; input: { text: string }[] }) => (sent.push({ threadId, text: input[0]?.text ?? "" }), {}),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
        context: async () => ({ usage: null }),
      },
      environments: { get: async ({ environmentId }: { environmentId: string }) => (environmentId === REPLAY.environment.id ? state.environment : { id: environmentId, hostId: "host_1", path: process.cwd(), status: "ready" }) },
      projects: { list: async () => [] },
    } as never,
  });
  if (chief) await bb.storage.kv.set("chief", { threadId: CHIEF });
  await bb.storage.kv.set(`task:${TASK}`, taskSchema.parse({}));
  await bb.storage.kv.set("index", [TASK]);
  await plugin(bb);
  return {
    harness,
    toTask: () => sent.filter((each) => each.threadId === TASK),
    toChief: () => sent.filter((each) => each.threadId === CHIEF),
    fails: () => harness.emitThreadEvent("thread.failed", { thread: makeThreadResponse(state.thread as never), error: REPLAY.error } as never),
  };
}

const failed = (): State => ({ thread: { ...REPLAY.thread, parentThreadId: CHIEF }, environment: { ...REPLAY.environment } });

test("a task whose workspace setup failed is sent nothing, and the chief hears of it once with bb's recovery command", async (t) => {
  const state = failed();
  // The plugin loads, and bb reports the failed setup twice, as it did on each send of 12-07.
  const { harness, toTask, toChief, fails } = await setUp(t, state);
  await fails();
  await fails();
  await settled(() => toChief().length > 0);
  assert.deepEqual(toTask(), [], "the plugin sent the task on");
  assert.equal(toChief().length, 1, toChief().map((each) => each.text).join("\n---\n"));
  assert.ok(toChief()[0]?.text.includes(RECOVERY), toChief()[0]?.text);
  const task = (await harness.callRpc("task_get", { threadId: TASK })) as Task;
  assert.equal(moveOf(task, { working: false, pending: false }).action, null, "the pane offers a send");
  // bb asks before each send: the chief's and the plugin's are refused, and the user's own message goes.
  const dispatch = (from: { senderThreadId: string | null; originPluginId: string | null }) =>
    harness.registrations.hooks["message.dispatch"]!({ thread: makeThreadResponse(state.thread as never), queuedMessages: [], ...from } as never);
  assert.deepEqual(await dispatch({ senderThreadId: CHIEF, originPluginId: null }), { action: "reject", message: SETUP_REFUSAL });
  assert.deepEqual(await dispatch({ senderThreadId: null, originPluginId: "visor" }), { action: "reject", message: SETUP_REFUSAL });
  assert.deepEqual(await dispatch({ senderThreadId: null, originPluginId: null }), { action: "proceed" });

  // Someone recovers the workspace and the session's turn ends: the plugin sends the task on again.
  state.thread = { ...state.thread, status: "idle", runtime: { displayStatus: "idle", failure: null } };
  state.environment = { ...state.environment, status: "ready", statusMessage: null };
  await harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse(state.thread as never), lastAssistantText: null } as never);
  await settled(() => toTask().length > 0);
  assert.equal(toTask().length, 1);
});

test("a setup that fails while the plugin runs reaches the chief once, as bb reports it", async (t) => {
  // bb's reads show the setup still running, so no send-on sees the failure: only bb's report of it carries it.
  const state = failed();
  const failing = state.thread;
  state.thread = { ...failing, status: "starting", runtime: { displayStatus: "starting", failure: null } };
  const { harness, toTask, toChief } = await setUp(t, state);
  await harness.emitThreadEvent("thread.failed", { thread: makeThreadResponse(failing as never), error: REPLAY.error } as never);
  await settled(() => toChief().length > 0);
  assert.deepEqual(toTask(), []);
  assert.equal(toChief().length, 1);
  assert.ok(toChief()[0]?.text.includes(RECOVERY), toChief()[0]?.text);
});

test("a setup that fails with no chief to tell holds the task, and the notice stays owed", async (t) => {
  const { harness, toTask, fails } = await setUp(t, failed(), false);
  await fails();
  await settled(async () => ((await harness.callRpc("task_get", { threadId: TASK })) as Task).setupFailed !== null);
  const task = (await harness.callRpc("task_get", { threadId: TASK })) as Task;
  assert.deepEqual(toTask(), []);
  assert.equal(task.setupFailed?.told, false, "the record says the chief was told");
  assert.equal(moveOf(task, { working: false, pending: false }).action, null, "the pane offers a send");
});
