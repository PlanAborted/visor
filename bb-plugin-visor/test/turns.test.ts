// What the plugin does by itself while a task's command runs in the terminal, or while its session's next turn is on its
// way: nothing. And what the app reads of why a turn waits (domains/sessions/turns.ts).
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import plugin from "../server.js";
import { taskSchema } from "../model/index.js";
import { listedOpen, workHost } from "./support/host.js";

const TASK = "thr_task";
const GO = { id: "go", question: "Run it?", options: [{ label: "Go", effect: "Runs." }, { label: "No", effect: "Not." }], status: "answered", choice: 0, askedAt: 1, answeredAt: 2, terminal: "term_1", goEnd: null, command: "sleep 9" };
const DOING = { steps: [{ title: "Build it", owner: "claude", state: "doing" }] };

async function atRest(t: TestContext, task: object, listed: object = {}, queue: object[] = []) {
  const sent: string[] = [];
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId, status: "idle", archivedAt: null, parentThreadId: null, ...listed }),
        update: async () => ({}),
        list: async (asked: { threadIds?: string[] }) => (await listedOpen(asked)).map((each) => ({ ...each, status: "idle", queuedWork: "none", ...listed })),
        send: async ({ threadId, input }: { threadId: string; input: { text: string }[] }) => (threadId === TASK && sent.push(input.map((each) => each.text).join("\n")), {}),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
        context: async () => ({ usage: null }),
        interactions: { list: async () => [] },
        queuedMessages: { list: async () => queue },
      },
      terminals: { output: async () => ({ chunks: [], nextSeq: 0, status: "running" }) },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [] },
    } as never,
  });
  await bb.storage.kv.set(`task:${TASK}`, taskSchema.parse(task));
  await bb.storage.kv.set("index", [TASK]);
  await plugin(bb);
  await harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: TASK }) } as never);
  // The rest's own work is a chain of reads: each of its turns is given its time.
  for (let turn = 0; turn < 200; turn += 1) await new Promise((resolve) => setImmediate(resolve));
  return { sent, harness };
}
const retry = { payload: { kind: "retry", reason: "Rate limited" }, sendAt: 5000, waitingOn: { kind: "time" } };
const typed = { payload: { kind: "inline" }, sendAt: null, waitingOn: { kind: "plugin", pluginId: "concurrency-limit", reason: "3 of 3 threads run" } };

test("a session at rest is sent on, and one whose command runs in the terminal is not", async (t) => {
  assert.match((await atRest(t, DOING)).sent.join("\n"), /Go on with step 1/);
  assert.deepEqual((await atRest(t, { ...DOING, decisions: [GO] })).sent, []);
  // A step whose wait the session wrote by hand while the command runs is no reason to send it on either.
  assert.deepEqual((await atRest(t, { steps: [{ ...DOING.steps[0], state: "waiting", note: "two exit codes" }], decisions: [GO] })).sent, []);
});

test("a session whose turn failed for good is not sent on: the list calls it a stop of the user's", async (t) => {
  assert.deepEqual((await atRest(t, DOING, { status: "error" })).sent, []);
});

test("a session whose failed turn bb tries again is not sent on beside it, and the app reads until when", async (t) => {
  const { sent, harness } = await atRest(t, DOING, { status: "error", queuedWork: "waiting" }, [typed, retry]);
  assert.deepEqual(sent, []);
  assert.deepEqual(await harness.callRpc("turn_waits", null), [{ threadId: TASK, kind: "retry", reason: "Rate limited", until: 5000 }]);
});

test("a message that waits for a place says why, and a session with nothing in its queue waits for no turn", async (t) => {
  const { sent, harness } = await atRest(t, DOING, { queuedWork: "waiting" }, [typed]);
  assert.deepEqual(sent, []);
  assert.deepEqual(await harness.callRpc("turn_waits", null), [{ threadId: TASK, kind: "place", reason: "3 of 3 threads run", until: null }]);
  assert.deepEqual(await (await atRest(t, DOING)).harness.callRpc("turn_waits", null), []);
});
