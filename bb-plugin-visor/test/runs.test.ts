// A run of bb's automations: a thread bb's automations plugin starts. The plugin mutes it as bb creates it, and the
// sidebar draws it only while its task asks the user something, in On you.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import { taskSchema } from "../model/index.js";
import { moveOf, STARTS_TASK, threadStateOf } from "../read/move.js";
import { AUTOMATIONS_PLUGIN, sidebarGroupsOf } from "../read/sidebar.js";
import plugin from "../server.js";
import { workHost } from "./support/host.js";

const idle = { working: false, pending: false };
const ids = (list: readonly { thread: { id: string } }[]) => list.map((each) => each.thread.id);

test("a run shows in no group until it asks the user something: in On you by its task, in Other threads by bb's card", () => {
  const thread = (id: string, originPluginId: string | null, archivedAt: number | null = null) => ({ id, parentThreadId: null, originPluginId, archivedAt });
  const asking = taskSchema.parse({ kind: "mechanic", decisions: [{ id: "d1", question: "Which task?", options: [{ label: "A", effect: "a" }, { label: "B", effect: "b" }], status: "waiting", askedAt: 1 }] });
  const finished = taskSchema.parse({ kind: "mechanic", finished: { report: "Saved.", at: 1 } });
  const rows = [
    // A run at work with no task, one at rest with no task, one asking, one finished, and one closed.
    { thread: thread("thr_run_working", AUTOMATIONS_PLUGIN), task: undefined, move: moveOf(undefined, { working: true, pending: false }) },
    { thread: thread("thr_run_resting", AUTOMATIONS_PLUGIN), task: undefined, move: moveOf(undefined, idle) },
    { thread: thread("thr_run_asking", AUTOMATIONS_PLUGIN), task: asking, move: moveOf(asking, idle) },
    { thread: thread("thr_run_done", AUTOMATIONS_PLUGIN), task: finished, move: moveOf(finished, idle) },
    { thread: thread("thr_run_closed", AUTOMATIONS_PLUGIN, 5), task: finished, move: moveOf(finished, { ...idle, archived: true }) },
    // A closed run whose question still waits, and a run with no task held on a card of bb's own.
    { thread: thread("thr_run_closed_asking", AUTOMATIONS_PLUGIN, 5), task: asking, move: { ...moveOf(asking, idle), group: "needs-you" as const } },
    { thread: thread("thr_run_card", AUTOMATIONS_PLUGIN), task: undefined, move: moveOf(undefined, { working: false, pending: true }) },
    // The same threads started by the user stay where they always were.
    { thread: thread("thr_session", null), task: undefined, move: moveOf(undefined, idle) },
    { thread: thread("thr_task", "work", 5), task: finished, move: moveOf(finished, { ...idle, archived: true }) },
  ];
  const groups = sidebarGroupsOf(rows, null);
  assert.deepEqual(ids(groups.onYou), ["thr_run_asking"]);
  assert.deepEqual([ids(groups.working), ids(groups.waiting), ids(groups.done), ids(groups.other)], [[], [], ["thr_task"], ["thr_run_card", "thr_session"]]);
});

test("a thread started with /run-task shows in Working from its first moment, before its task record comes", () => {
  const facts = (titleFallback: string | null, status: string, card: boolean) => ({ titleFallback, status, hasPendingInteraction: card, activity: { backgroundCommands: 0, backgroundAgents: 0 } });
  const row = (id: string, parentThreadId: string | null, titleFallback: string | null, status: string, originPluginId: string | null = null, card = false) => {
    const thread = { id, parentThreadId, originPluginId, archivedAt: null, ...facts(titleFallback, status, card) };
    return { thread, task: undefined, move: moveOf(undefined, threadStateOf(thread, false)) };
  };
  const rows = [
    // The chief's start before its first turn, the user's /run-task in its first turn, and a /run-task whose session rested with no record.
    row("thr_chief_start", "thr_chief", "/run-task BAKE-1 fix the export", "pending"),
    row("thr_user_start", null, "/run-task\nmake the button blue", "active"),
    row("thr_turn_starts", null, "/run-task make the button blue", "starting"),
    row("thr_rested", null, "/run-task make the button blue", "idle"),
    // A one-off session, one that only names /run-task later in its first message, and an automation run started with /run-task.
    row("thr_session", null, "hello", "pending"),
    row("thr_mention", null, "why does /run-task fail?", "active"),
    row("thr_run", null, "/run-task the nightly digest", "pending", AUTOMATIONS_PLUGIN),
    // A thread bb has no first message for yet, and a starting /run-task thread that a card of bb's own holds.
    row("thr_untitled", null, null, "pending"),
    row("thr_card", null, "/run-task make the button blue", "active", null, true),
  ];
  const groups = sidebarGroupsOf(rows, "thr_chief");
  assert.deepEqual(ids(groups.working), ["thr_chief_start", "thr_user_start", "thr_turn_starts"]);
  assert.equal(groups.working[0]!.move.text, STARTS_TASK);
  assert.deepEqual([ids(groups.onYou), ids(groups.other)], [[], ["thr_rested", "thr_session", "thr_mention", "thr_untitled", "thr_card"]]);
});

async function host(t: TestContext) {
  const levels: unknown[] = [];
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        list: async ({ threadIds }: { threadIds: string[] }) => threadIds.map((id) => ({ id })),
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, projectId: "proj_1", parentThreadId: null, status: "idle", archivedAt: null }),
      },
      projects: { list: async () => [] },
      plugins: {
        callRpc: async ({ method, input }: { method: string; input: unknown }) =>
          method === "threadNotifications.list" ? { threads: {} } : (levels.push(input), {}),
        getSettings: async () => ({ ok: true, schema: {}, values: {} }),
      },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: "thr_chief" });
  await plugin(bb);
  return { harness, levels };
}

test("the plugin mutes a run as bb creates it, and leaves a thread the user starts as it is", async (t) => {
  const { harness, levels } = await host(t);
  await harness.emitThreadEvent("thread.created", { thread: makeThreadResponse({ id: "thr_run", originPluginId: AUTOMATIONS_PLUGIN }) } as never);
  await harness.emitThreadEvent("thread.created", { thread: makeThreadResponse({ id: "thr_mine" }) } as never);
  await new Promise((resolve) => setImmediate(resolve));
  // The chief is muted as the plugin starts; of the two new threads, only the run is.
  assert.deepEqual(levels.filter((each) => (each as { threadId: string }).threadId !== "thr_chief"), [{ threadId: "thr_run", level: "muted" }]);
});
