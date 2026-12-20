// What the chief learns of its tasks beside the moves it can take: a landing, a merge, a close and a restart after a failed
// turn, each listed once in its next visor_chief_tasks read, and none sent to its thread, so none starts a chief turn. A task
// outside the chief adds nothing. Through the real plugin; bb is the SDK's fake host.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { makeThreadResponse } from "@get-bb/plugin-sdk/testing";

import { taskSchema, type Task } from "../model/index.js";
import plugin from "../server.js";
import { listedOpen, workHost } from "./support/host.js";

const CHIEF = "thr_chief";
const TASK = "thr_task";
const STRANGER = "thr_stranger";
const SETUP = "/code/bb-setup";
const DONE = [{ title: "Add the list", owner: "claude", state: "done", proof: "seen" }];
const BUILT = { outcome: "The page lists each price.", approach: ["A page reads the prices."], changes: [{ text: "A price list." }], tryIt: ["Open the page."], visible: false, checks: [{ command: "npm test", passed: true, saw: "9 pass" }] };
const ACCEPTED = taskSchema.parse({ steps: DONE, built: { kind: "built", version: 1, status: "waiting", body: BUILT } });
const MERGED = taskSchema.parse({ steps: DONE, opened: [{ repo: "bb-setup", url: "https://github.com/o/bb-setup/pull/1", state: "merged" }] });

/** The plugin over the chief, its task and a task outside it, each as given; what reached the chief's thread, as texts. */
async function host(t: TestContext, tasks: Record<string, Task>) {
  const toChief: string[] = [];
  const thread = (threadId: string) => ({ id: threadId, title: threadId, projectId: "proj_setup", environmentId: "env_task", parentThreadId: threadId === TASK ? CHIEF : null, status: "idle", archivedAt: null });
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        interactions: { list: async () => [] },
        get: async ({ threadId }: { threadId: string }) => thread(threadId),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
        context: async () => ({ usage: null }),
        list: listedOpen,
        update: async () => ({}),
        send: async ({ threadId, input }: { threadId: string; input: { text: string }[] }) => {
          if (threadId === CHIEF) toChief.push(input.map((each) => each.text).join("\n"));
          return {};
        },
        archive: async () => ({ archivedThreadIds: [] }),
      },
      projects: { list: async () => [{ id: "proj_setup", name: "bb-setup", sources: [{ type: "local_path", hostId: "host_1", path: SETUP }] }] },
      environments: { get: async () => ({ id: "env_task", hostId: "host_1", path: "/worktrees/task", managed: true, isWorktree: true, defaultBranch: "main" }) },
    } as never,
    settings: { projects: JSON.stringify({ [SETUP]: { landing: "main", check: "none" } }) },
    experimental_callHostRpc: ({ method }) => {
      if (method === "repoRoot") return { root: "/worktrees/task", checkout: SETUP, name: "bb-setup", branch: "task" };
      if (method === "land") return { state: "started" };
      if (method === "landWait") return { state: "landed", commits: [{ repo: "bb-setup", commit: "abc1234" }] };
      if (method === "readFiles") return { files: [] };
      if (method === "workLeft") return { branch: "task", base: "main", files: 0, commits: 0 };
      throw new Error(`no host method ${method} in this test`);
    },
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await bb.storage.kv.set("index", Object.keys(tasks));
  for (const [id, task] of Object.entries(tasks)) await bb.storage.kv.set(`task:${id}`, task);
  await plugin(bb);
  const archived = (threadId: string) => harness.emitThreadEvent("thread.archived", { thread: makeThreadResponse(thread(threadId) as never) } as never);
  const emit = (event: "thread.failed" | "thread.active", threadId: string) =>
    harness.emitThreadEvent(event, { thread: makeThreadResponse(thread(threadId) as never), ...(event === "thread.failed" ? { error: "429 rate_limit_error" } : {}) } as never);
  // What the chief's next visor_chief_tasks read lists in heard: each event's task and kind.
  const heard = async () => {
    const read = await harness.callAgentTool("visor_chief_tasks", {}, { threadId: CHIEF });
    assert.equal(typeof read, "string", JSON.stringify(read));
    return (JSON.parse(read as string) as { heard: { task: string; event: string }[] }).heard.map((each) => [each.task, each.event]);
  };
  return { harness, toChief, archived, emit, heard };
}

/** Let what the plugin started in the background run to its end. */
async function settled(): Promise<void> {
  for (let turn = 0; turn < 50; turn += 1) await new Promise((resolve) => setImmediate(resolve));
}

test("a landing and its close reach the chief's next read once, and its thread gets no message", async (t) => {
  const { harness, archived, heard, toChief } = await host(t, { [TASK]: ACCEPTED });
  await harness.callRpc("built_decide", { threadId: TASK, version: 1, decision: "approve", drifts: [], note: null });
  await settled();
  await archived(TASK);
  await settled();
  assert.deepEqual(toChief, []);
  assert.deepEqual(await heard(), [[TASK, "landed"], [TASK, "closed"]]);
  assert.deepEqual(await heard(), [], "a second read lists them again");
});

test("a merge reaches the chief's next read once, however many reads of the pull requests follow", async (t) => {
  const { harness, heard, toChief } = await host(t, { [TASK]: MERGED });
  await harness.runSchedule("pulls");
  await harness.runSchedule("pulls");
  await settled();
  assert.deepEqual(toChief, []);
  assert.deepEqual(await heard(), [[TASK, "merged"]]);
});

test("a restart after a failed turn reaches the chief's next read once, and a turn with no failure before it adds nothing", async (t) => {
  const { emit, heard, toChief } = await host(t, { [TASK]: taskSchema.parse({}) });
  await emit("thread.active", TASK);
  await settled();
  assert.deepEqual(await heard(), [], "a turn with no failure before it");
  await emit("thread.failed", TASK);
  await settled();
  await emit("thread.active", TASK);
  await settled();
  await emit("thread.active", TASK);
  await settled();
  // The empty task also wakes the chief for its own move; no message of the restart reaches it.
  assert.deepEqual(toChief.filter((text) => /restart/i.test(text)), []);
  assert.deepEqual(await heard(), [[TASK, "restarted"]]);
});

test("a task outside the chief adds nothing as it lands, merges, fails, restarts and closes", async (t) => {
  const { harness, archived, emit, heard } = await host(t, { [STRANGER]: ACCEPTED });
  await harness.callRpc("built_decide", { threadId: STRANGER, version: 1, decision: "approve", drifts: [], note: null });
  await settled();
  await emit("thread.failed", STRANGER);
  await settled();
  await emit("thread.active", STRANGER);
  await archived(STRANGER);
  await settled();
  assert.deepEqual(await heard(), []);
});

test("a merge outside the chief adds nothing", async (t) => {
  const { harness, heard } = await host(t, { [STRANGER]: MERGED });
  await harness.runSchedule("pulls");
  await settled();
  assert.deepEqual(await heard(), []);
});
