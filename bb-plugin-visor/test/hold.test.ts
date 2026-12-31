// A held task: the user's stop press in its thread holds it as the chief's stop
// does, the plugin sends it on no more, and the user's next message resumes it.
// bb is the SDK's fake host; the thread's timeline is the rows given here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import { taskSchema, type Task } from "../model/index.js";
import plugin from "../server.js";
import { workHost, listedOpen } from "./support/host.js";
import { finishedTurn } from "./support/timeline.js";

const TASK = "thr_task";
const CHIEF = "thr_chief";
// The event-loop turns a send to bb takes in the load test: more than the chief's read of the task takes.
const SEND_TURNS = 50;

async function settled(done: () => boolean | Promise<boolean>): Promise<void> {
  for (let turn = 0; turn < 200 && !(await done()); turn += 1) await new Promise((resolve) => setImmediate(resolve));
}

test("the user's stop holds a task, the plugin sends it nothing, and their next message resumes it", async (t) => {
  const rows: unknown[] = [{ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text: "/run-task Build it", createdAt: 1 }];
  const sent: string[] = [];
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId, status: "idle", parentThreadId: CHIEF }),
        update: async () => ({}),
        list: listedOpen,
        send: async ({ input }: { input: { text: string }[] }) => (sent.push(input[0]?.text ?? ""), {}),
        timeline: async () => ({ rows, timelinePage: { olderCursor: null } }),
        context: async () => ({ usage: null }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [] },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await plugin(bb);
  const task = () => harness.callRpc("task_get", { threadId: TASK } as never) as Promise<Task>;
  await bb.storage.kv.set(`task:${TASK}`, taskSchema.parse({ steps: [{ title: "Build it", owner: "claude" }] }));
  await bb.storage.kv.set("index", [TASK]);
  const emit = (name: "thread.idle" | "thread.active") => harness.emitThreadEvent(name, { thread: makeThreadResponse({ id: TASK, parentThreadId: CHIEF }) } as never);

  // The user presses stop: bb writes the stop after their last message, and the thread rests.
  rows.push({ kind: "system", systemKind: "operation", operationKind: "thread-interrupted", status: "completed", createdAt: 2 });
  await emit("thread.idle");
  await settled(async () => (await task()).hold !== null);
  assert.deepEqual([(await task()).hold?.how, (await task()).hold?.by], ["stopped", "user"]);
  assert.deepEqual(sent, [], "the plugin sends a held task on no more");

  // A turn the user's word starts resumes it.
  rows.push({ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text: "go on", createdAt: Date.now() + 1000 });
  await emit("thread.active");
  await settled(async () => (await task()).hold === null);
  assert.equal((await task()).hold, null);
});

test("a move the plugin missed while it was not loaded goes out once it loads, and only once", async (t) => {
  const sent: string[] = [];
  const { bb } = workHost(t, {
    sdk: {
      threads: {
        // bb starts the task's turn on the message the plugin sends it.
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId, status: threadId === TASK && sent.length > 0 ? "active" : "idle", parentThreadId: CHIEF }),
        update: async () => ({}),
        list: listedOpen,
        // The send takes a while, and the plugin's other start work runs meanwhile.
        send: async ({ input }: { input: { text: string }[] }) => {
          for (let turn = 0; turn < SEND_TURNS; turn += 1) await new Promise((resolve) => setImmediate(resolve));
          return sent.push(input[0]?.text ?? ""), {};
        },
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
        context: async () => ({ usage: null }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [] },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  // The task rested before the plugin loaded: no idle event reaches it again.
  await bb.storage.kv.set(`task:${TASK}`, taskSchema.parse({ steps: [{ title: "Build it", owner: "claude" }] }));
  await bb.storage.kv.set("index", [TASK]);
  await plugin(bb);
  await settled(() => sent.length > 0);
  assert.equal(sent.length, 1);
  assert.match(sent[0] ?? "", /Carry out step 1/);
  assert.equal(await bb.storage.kv.get(`sent-on:${TASK}`), "Start step 1");
});

test("a deferred task stays deferred through a notice and another thread's message, and the user's own message brings it back", async (t) => {
  const rows: unknown[] = [{ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text: "/run-task Build it", createdAt: 1 }];
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId, status: "idle", parentThreadId: CHIEF }),
        update: async () => ({}),
        list: listedOpen,
        send: async () => ({}),
        timeline: async () => ({ rows, timelinePage: { olderCursor: null } }),
        context: async () => ({ usage: null }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [] },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await plugin(bb);
  const task = () => harness.callRpc("task_get", { threadId: TASK } as never) as Promise<Task>;
  const at = Date.now();
  const hold = { how: "deferred", by: "user", why: "Later", at, resumes: "user", quote: null };
  await bb.storage.kv.set(`task:${TASK}`, taskSchema.parse({ steps: [{ title: "Build it", owner: "claude" }], hold }));
  await bb.storage.kv.set("index", [TASK]);
  const active = () => harness.emitThreadEvent("thread.active", { thread: makeThreadResponse({ id: TASK, parentThreadId: CHIEF }) } as never);
  const settle = () => settled(() => false);

  // The plugin's notice, from its Visor plugin thread, and another session's message: neither is the user's word.
  rows.push({ kind: "conversation", role: "user", initiator: "user", senderThreadId: "thr_work_plugin", text: "**Your context was cleared**", createdAt: at + 1 });
  rows.push({ kind: "conversation", role: "user", initiator: "agent", senderThreadId: "thr_other", text: "Is this done?", createdAt: at + 2 });
  await active();
  await settle();
  assert.equal((await task()).hold?.how, "deferred");

  rows.push({ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text: "pick it up again", createdAt: at + 3 });
  await active();
  await settled(async () => (await task()).hold === null);
  assert.equal((await task()).hold, null);
});

test("the user's Defer press holds the task as theirs, visor_show reads it, a working session is asked to rest by a notice, and their word brings it back", async (t) => {
  const rows: unknown[] = [{ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text: "/run-task Build it", createdAt: 1 }];
  const sent: { text: string; mode: string; senderThreadId?: string }[] = [];
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId, status: threadId === TASK ? "active" : "idle", parentThreadId: CHIEF }),
        update: async () => ({}),
        list: listedOpen,
        send: async ({ input, mode, senderThreadId }: { input: { text: string }[]; mode: string; senderThreadId?: string }) => (sent.push({ text: input[0]?.text ?? "", mode, senderThreadId }), {}),
        timeline: async () => ({ rows, timelinePage: { olderCursor: null } }),
        context: async () => ({ usage: null }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [] },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await plugin(bb);
  await bb.storage.kv.set(`task:${TASK}`, taskSchema.parse({ steps: [{ title: "Build it", owner: "claude" }] }));
  await bb.storage.kv.set("index", [TASK]);

  const deferred = (await harness.callRpc("task_defer", { threadId: TASK } as never)) as Task;
  assert.deepEqual([deferred.hold?.how, deferred.hold?.by, deferred.hold?.resumes, deferred.hold?.quote], ["deferred", "user", "user", null]);
  const shown = JSON.parse(String(await harness.callAgentTool("visor_show", {}, { threadId: TASK }))) as { held: Task["hold"] };
  assert.deepEqual(shown.held, deferred.hold);
  // The session at work is told to rest, by a notice from another thread: never the user's word, so it ends no deferral.
  assert.equal(sent.length, 1);
  assert.equal(sent[0]?.mode, "steer-if-active");
  assert.ok(sent[0]?.senderThreadId, "the notice comes from the Visor plugin thread");
  assert.match(sent[0]?.text ?? "", /deferred this task/);

  rows.push({ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text: "pick it up again", createdAt: Date.now() + 1000 });
  await harness.emitThreadEvent("thread.active", { thread: makeThreadResponse({ id: TASK, parentThreadId: CHIEF }) } as never);
  await settled(async () => ((await harness.callRpc("task_get", { threadId: TASK } as never)) as Task).hold === null);
  assert.equal(((await harness.callRpc("task_get", { threadId: TASK } as never)) as Task).hold, null);
});

test("the user's Hold in a task's menu pauses it as the chief's hold does, its notice never resumes it, and their Resume word does", async (t) => {
  const rows: unknown[] = [{ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text: "/run-task Build it", createdAt: 1 }];
  const sent: { text: string; mode: string; senderThreadId?: string }[] = [];
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId, status: threadId === TASK ? "active" : "idle", parentThreadId: CHIEF }),
        update: async () => ({}),
        list: listedOpen,
        send: async ({ input, mode, senderThreadId }: { input: { text: string }[]; mode: string; senderThreadId?: string }) => (sent.push({ text: input[0]?.text ?? "", mode, senderThreadId }), {}),
        timeline: async () => ({ rows, timelinePage: { olderCursor: null } }),
        context: async () => ({ usage: null }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [] },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  // Under Automatic, the chief's own hold would be the chief's to resume: the user's stays theirs.
  await bb.storage.kv.set("automatic", true);
  await plugin(bb);
  await bb.storage.kv.set(`task:${TASK}`, taskSchema.parse({ steps: [{ title: "Build it", owner: "claude" }] }));
  await bb.storage.kv.set("index", [TASK]);
  const task = () => harness.callRpc("task_get", { threadId: TASK } as never) as Promise<Task>;
  const active = () => harness.emitThreadEvent("thread.active", { thread: makeThreadResponse({ id: TASK, parentThreadId: CHIEF }) } as never);

  await harness.callRpc("task_hold", { threadId: TASK } as never);
  const held = (await task()).hold;
  assert.deepEqual([held?.how, held?.by, held?.resumes], ["paused", "user", "user"]);
  assert.equal(sent.length, 1);
  assert.deepEqual([sent[0]?.mode, sent[0]?.senderThreadId], ["steer-if-active", CHIEF]);
  assert.match(sent[0]?.text ?? "", /The chief holds this task: the user held it from its menu/);
  await assert.rejects(harness.callRpc("task_hold", { threadId: TASK } as never), /held already/);

  // The pause's own message, from the chief's thread, reaches the session: it is not the user's word.
  rows.push({ kind: "conversation", role: "user", initiator: "agent", senderThreadId: CHIEF, text: sent[0]?.text, createdAt: (held?.at ?? 0) + 1 });
  await active();
  await settled(() => false);
  assert.equal((await task()).hold?.how, "paused");

  // Resume sends the user's word into the thread.
  rows.push({ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text: "Go on with the task: read where it stands with visor_show.", createdAt: (held?.at ?? 0) + 2 });
  await active();
  await settled(async () => (await task()).hold === null);
  assert.equal((await task()).hold, null);
});

test("a task held while its session works resumes at the turn's end on the user's steer, and never on a notice steered into the turn", async (t) => {
  const rows: unknown[] = [{ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text: "/run-task Build it", createdAt: 1 }];
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId, status: "idle", parentThreadId: CHIEF }),
        update: async () => ({}),
        list: listedOpen,
        send: async () => ({}),
        timeline: async () => ({ rows, timelinePage: { olderCursor: null } }),
        context: async () => ({ usage: null }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [] },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await plugin(bb);
  await bb.storage.kv.set("index", [TASK]);
  const task = () => harness.callRpc("task_get", { threadId: TASK } as never) as Promise<Task>;
  // No thread.active comes: a steer joins the turn that runs.
  const turnEnds = () => harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: TASK, parentThreadId: CHIEF }) } as never);
  const at = Date.now();
  for (const how of ["paused", "deferred"]) {
    rows.length = 1;
    await bb.storage.kv.set(`task:${TASK}`, taskSchema.parse({ steps: [{ title: "Build it", owner: "claude" }], hold: { how, by: "user", why: "Later", at, resumes: "user", quote: null } }));

    rows.push({ kind: "conversation", role: "user", initiator: "agent", senderThreadId: "thr_plugin", text: "A ticket changed", createdAt: at + 1 });
    await turnEnds();
    await settled(() => false);
    assert.equal((await task()).hold?.how, how);
    // bb folds the notice into the turn that ended, and a later turn that nobody's message started finds it there.
    rows.push(finishedTurn([rows.pop() as object]));
    await harness.emitThreadEvent("thread.active", { thread: makeThreadResponse({ id: TASK, parentThreadId: CHIEF }) } as never);
    await settled(() => false);
    assert.equal((await task()).hold?.how, how);

    rows.push({ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text: "go on with it", createdAt: at + 2 });
    await turnEnds();
    await settled(async () => (await task()).hold === null);
    assert.equal((await task()).hold, null);
  }
});
