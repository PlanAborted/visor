// The sessions' tools renamed from work_ to visor_: on a practice bb (2026-12-19), a session at rest listed visor_show at
// its next turn by itself, while a session in a turn during the plugin's reload got "Unsupported tool: work_show" and
// stopped. So on its first load with the new names the plugin restarts each task session in a turn, once.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import { restartForToolNames, RESTARTED, TOOL_NAMES, TOOL_NAMES_KEY } from "../domains/sessions/tool-names.js";
import { taskSchema, type Task } from "../model/index.js";
import type { Notice } from "../kernel/index.js";
import plugin from "../server.js";
import { workHost, listedOpen } from "./support/host.js";

interface Thread {
  status: string;
  archivedAt?: number;
  /** The status bb reads after the stop: idle unless given. */
  after?: string;
}

function setUp(threads: Record<string, Thread>, { stored = null as string | null, stopFails = [] as string[], chief = true } = {}) {
  const kv = new Map<string, unknown>(stored === null ? [] : [[TOOL_NAMES_KEY, stored]]);
  const stopped: string[] = [];
  const marked = new Set<string>();
  const noticed: { threadId: string; content: Notice }[] = [];
  const toldChief: string[] = [];
  const bb = {
    storage: { kv: { get: async (key: string) => kv.get(key) ?? null, set: async (key: string, value: unknown) => void kv.set(key, value) } },
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => {
          const thread = threads[threadId] as Thread;
          return { id: threadId, ...thread, status: stopped.includes(threadId) ? (thread.after ?? "idle") : thread.status };
        },
        stop: async ({ threadId }: { threadId: string }) => {
          if (stopFails.includes(threadId)) throw new Error("machine offline");
          stopped.push(threadId);
          return {};
        },
      },
    },
    log: { error: () => {}, warn: () => {} },
  } as unknown as BbPluginApi;
  const deps = {
    ownStop: (threadId: string) => (marked.add(threadId), () => void marked.delete(threadId)),
    notice: async (threadId: string, content: Notice) => void noticed.push({ threadId, content }),
    notifyChief: async (threadId: string) => {
      if (!chief) throw new Error("There is no chief yet to tell.");
      toldChief.push(threadId);
    },
  };
  return { run: () => restartForToolNames(bb, Object.keys(threads), deps), kv, stopped, marked, noticed, toldChief };
}

test("the first load with the new names stops each session in a turn as the plugin's own stop, and sends it on", async () => {
  const world = setUp({ thr_working: { status: "active" }, thr_resting: { status: "idle" } });
  assert.equal(await world.run(), true);
  assert.deepEqual(world.stopped, ["thr_working"], "a session at rest lists the new names at its next turn by itself");
  assert.deepEqual([...world.marked], [], "the mark ends with the restart, so a later idle runs in full");
  assert.deepEqual(world.noticed, [{ threadId: "thr_working", content: RESTARTED }]);
  assert.equal(world.kv.get(TOOL_NAMES_KEY), TOOL_NAMES);
});

test("a load after the restart restarts nothing", async () => {
  const world = setUp({ thr_working: { status: "active" } }, { stored: TOOL_NAMES });
  assert.equal(await world.run(), false);
  assert.deepEqual([world.stopped, world.noticed], [[], []]);
});

test("a thread still being set up, or archived, is left alone", async () => {
  const world = setUp({ thr_pending: { status: "pending" }, thr_starting: { status: "starting" }, thr_archived: { status: "active", archivedAt: 1 } });
  await world.run();
  assert.deepEqual([world.stopped, world.noticed], [[], []]);
});

test("a stop that fails or that bb does not confirm is told to the chief, unmarked, and the others still restart", async () => {
  const world = setUp({ thr_offline: { status: "active" }, thr_stopping: { status: "active", after: "stopping" }, thr_working: { status: "active" } }, { stopFails: ["thr_offline"] });
  assert.equal(await world.run(), true);
  assert.deepEqual(world.toldChief, ["thr_offline", "thr_stopping"]);
  assert.deepEqual([...world.marked], []);
  assert.deepEqual(world.noticed.map((sent) => sent.threadId), ["thr_working"]);
});

test("a failed restart with no chief to tell still lets the other sessions restart", async () => {
  const world = setUp({ thr_offline: { status: "active" }, thr_working: { status: "active" } }, { stopFails: ["thr_offline"], chief: false });
  await world.run();
  assert.deepEqual(world.noticed.map((sent) => sent.threadId), ["thr_working"]);
});

/** The event-loop turns bb's stop waits to confirm the thread rests: more than the idle handler takes to send a move. */
const CONFIRM_TURNS = 100;

test("the plugin's own stop at load holds no task, sends the session no move, and the session gets the notice", async (t) => {
  const TASK = "thr_task";
  const CHIEF = "thr_chief";
  const rows: unknown[] = [{ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text: "/run-task Build it", createdAt: 1 }];
  const sent: string[] = [];
  let status = "active";
  let emitIdle = async () => {};
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId, status: threadId === TASK ? status : "idle", parentThreadId: CHIEF }),
        update: async () => ({}),
        list: listedOpen,
        // bb writes the stop after the last message, the thread rests, and bb waits a moment to confirm the stop: a
        // message that starts a turn meanwhile makes it answer 409, as it did at the landing of 2026-12-19.
        stop: async () => {
          rows.push({ kind: "system", systemKind: "operation", operationKind: "thread-interrupted", status: "completed", createdAt: 2 });
          status = "idle";
          await emitIdle();
          for (let turn = 0; turn < CONFIRM_TURNS; turn += 1) await new Promise((resolve) => setImmediate(resolve));
          if (status === "active") throw new Error(`HTTP 409: Thread ${TASK} is still active; the stop did not finish`);
          return {};
        },
        // A message starts a turn.
        send: async ({ input }: { input: { text: string }[] }) => ((status = "active"), sent.push(input[0]?.text ?? ""), {}),
        timeline: async () => ({ rows, timelinePage: { olderCursor: null } }),
        context: async () => ({ usage: null }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [] },
    } as never,
  });
  emitIdle = async () => void (await harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: TASK, parentThreadId: CHIEF }) } as never));
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await bb.storage.kv.set(`task:${TASK}`, taskSchema.parse({ steps: [{ title: "Build it", owner: "claude" }] }));
  await bb.storage.kv.set("index", [TASK]);
  await plugin(bb);
  const task = () => harness.callRpc("task_get", { threadId: TASK } as never) as Promise<Task>;
  for (let turn = 0; turn < 200 && !sent.some((text) => text.includes(RESTARTED.title)); turn += 1) await new Promise((resolve) => setImmediate(resolve));
  assert.ok(sent[0]?.includes(RESTARTED.title), `the first message after the stop is the notice, not a move: ${sent[0]?.slice(0, 80)}`);
  assert.equal((await task()).hold, null);
  assert.equal(await bb.storage.kv.get(TOOL_NAMES_KEY), TOOL_NAMES);
});

test("the chief in a turn at the first load with new names is restarted too, onto the chief's new tools", async (t) => {
  const CHIEF = "thr_chief";
  const stopped: string[] = [];
  const sent: { threadId: string; text: string }[] = [];
  const { bb } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: null, title: threadId, status: threadId === CHIEF && !stopped.includes(CHIEF) ? "active" : "idle", parentThreadId: null }),
        update: async () => ({}),
        list: listedOpen,
        stop: async ({ threadId }: { threadId: string }) => (stopped.push(threadId), {}),
        send: async ({ threadId, input }: { threadId: string; input: { text: string }[] }) => (sent.push({ threadId, text: input[0]?.text ?? "" }), {}),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
        context: async () => ({ usage: null }),
      },
      projects: { list: async () => [] },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await bb.storage.kv.set(TOOL_NAMES_KEY, "visor_");
  await plugin(bb);
  for (let turn = 0; turn < 200 && !sent.some((each) => each.threadId === CHIEF && each.text.includes(RESTARTED.title)); turn += 1) await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(stopped, [CHIEF]);
  const notice = sent.find((each) => each.threadId === CHIEF && each.text.includes(RESTARTED.title))?.text ?? "";
  assert.match(notice, /visor_chief_tasks/);
  assert.equal(await bb.storage.kv.get(TOOL_NAMES_KEY), TOOL_NAMES);
});
