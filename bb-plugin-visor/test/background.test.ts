// A session that ends its turn while its own background command runs waits for that command: the plugin
// sends it nothing and wakes no chief, and Claude Code starts its next turn when the command ends. The
// rest after that turn is sent on as any other. bb is the SDK's fake host; its thread list carries the
// background commands bb counts in a thread's activity.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import { taskSchema } from "../model/index.js";
import plugin from "../server.js";
import { workHost } from "./support/host.js";
import { SLOT_READ_MS } from "../domains/ranks/index.js";

const TASK = "thr_task";
const CHIEF = "thr_chief";

async function settled(done: () => boolean | Promise<boolean>): Promise<void> {
  for (let turn = 0; turn < 200 && !(await done()); turn += 1) await new Promise((resolve) => setImmediate(resolve));
}

test("a send-on waits while the session's background command runs, and goes out at the rest after it ends", async (t) => {
  const sent: { threadId: string; text: string }[] = [];
  let commands = 1;
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId, status: "idle", parentThreadId: threadId === TASK ? CHIEF : null }),
        update: async () => ({}),
        list: async ({ threadIds = [] }: { threadIds?: string[] }) =>
          threadIds.map((id) => ({ id, activity: { activeBackgroundCommandCount: id === TASK ? commands : 0, activeBackgroundAgentCount: 0 } })),
        send: async ({ threadId, input }: { threadId: string; input: { text: string }[] }) => (sent.push({ threadId, text: input[0]?.text ?? "" }), {}),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
        context: async () => ({ usage: null }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [] },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await bb.storage.kv.set(`task:${TASK}`, taskSchema.parse({ steps: [{ title: "Run the gallery", owner: "claude" }] }));
  await bb.storage.kv.set("index", [TASK]);
  await plugin(bb);
  const rests = () => harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: TASK, parentThreadId: CHIEF }), lastAssistantText: null } as never);

  // At load and at the rest, the session's gallery run still goes: the plugin sends it nothing, and the chief hears nothing.
  await rests();
  await settled(() => sent.length > 0);
  assert.equal(sent.length, 0, sent.map((each) => each.text).join("\n"));
  assert.equal(await bb.storage.kv.get(`sent-on:${TASK}`), undefined);

  // The command ends, Claude Code runs the session's next turn, and the session rests again: the move goes out once.
  commands = 0;
  await rests();
  await settled(() => sent.length > 0);
  assert.equal(sent.length, 1);
  assert.equal(sent[0]?.threadId, TASK);
  assert.match(sent[0]?.text ?? "", /Carry out step 1: Run the gallery/);
});

for (const clear of ["", "asked"])
  test(`a background task seen running past 45 minutes on the 20-second read sends the resting session to it once, then tells the chief once 30 minutes later${clear && ", with a clear asked"}`, async (t) => {
  const sent: { threadId: string; text: string }[] = [];
  let running = [{ itemId: "item_1", taskType: "local_bash", description: "Watch for bin/check to end", stoppable: true, taskStatus: "running" }];
  // The slot read's clock runs on timers this test moves by hand.
  const start = Date.now();
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: start });
  const { bb } = workHost(t, {
    experimental_callHostRpc: async () => {
      throw new Error("no host here");
    },
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId, status: "idle", archivedAt: null, parentThreadId: threadId === TASK ? CHIEF : null }),
        update: async () => ({}),
        list: async ({ threadIds = [] }: { threadIds?: string[] }) =>
          threadIds.map((id) => ({ id, archivedAt: null, activity: { activeBackgroundCommandCount: id === TASK ? running.length : 0, activeBackgroundAgentCount: 0 } })),
        experimental_backgroundTasks: { list: async ({ threadId }: { threadId: string }) => ({ backgroundTasks: threadId === TASK ? running : [] }) },
        send: async ({ threadId, input }: { threadId: string; input: { text: string }[] }) => (sent.push({ threadId, text: input[0]?.text ?? "" }), {}),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
        context: async () => ({ usage: null }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [] },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await bb.storage.kv.set(`task:${TASK}`, taskSchema.parse({ steps: [{ title: "Run the check", owner: "claude", state: "doing" }] }));
  await bb.storage.kv.set("index", [TASK]);
  await bb.storage.kv.set(`reset:${TASK}`, clear);
  await plugin(bb);
  const seen = async () => bb.storage.kv.get<Record<string, unknown>>(`background-seen:${TASK}`);
  /** Move the clock to a minute past the start, and let one slot read run to its end. */
  const readAt = async (minutes: number) => {
    t.mock.timers.setTime(start + minutes * 60_000 - SLOT_READ_MS);
    t.mock.timers.tick(SLOT_READ_MS);
    for (let turn = 0; turn < 200; turn += 1) await new Promise((resolve) => setImmediate(resolve));
  };
  const toTask = () => sent.filter((each) => each.threadId === TASK);
  const toChief = () => sent.filter((each) => each.threadId === CHIEF);

  // The first read sees it; within the bound nothing is sent.
  await readAt(1);
  assert.notEqual(await seen(), undefined, "the first read records the task");
  await readAt(45);
  assert.deepEqual([toTask().length, toChief().length], [0, 0]);
  // Within one read past the bound, the session is sent to it once, though its own work still runs.
  await readAt(46);
  assert.equal(toTask().length, 1);
  assert.match(toTask()[0]?.text ?? "", /Your background local_bash has run 45 minutes while you rest/);
  assert.match(toTask()[0]?.text ?? "", /bb thread background-tasks stop item_1 thr_task/);
  // The chief is told once, 30 minutes after the session was sent, and the session is not sent it again.
  await readAt(75);
  assert.deepEqual([toTask().length, toChief().length], [1, 0]);
  await readAt(76);
  await readAt(80);
  assert.deepEqual([toTask().length, toChief().length], [1, 1]);
  assert.match(toChief()[0]?.text ?? "", /A background local_bash still runs after 75 minutes/);
  // Once it ends, the watch forgets it.
  running = [];
  await readAt(81);
  assert.equal(await seen(), undefined);
});
