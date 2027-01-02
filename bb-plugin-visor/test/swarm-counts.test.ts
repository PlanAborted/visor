// A swarm counts as one task, its lead, in the Overview's week and in each project's flow, whatever its parts did.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createFlow } from "../domains/flow/index.js";
import { createOverview } from "../domains/overview/index.js";
import { createStore } from "../domains/tasks/store.js";
import { taskSchema } from "../model/index.js";
import { workHost } from "./support/host.js";

const HOUR = 3_600_000;
const NOW = Date.now();
const part = (lead: string, name: string) => ({ lead, branch: `swarm/${lead}`, name, builds: null, repo: null, owns: [], gives: [], needs: [], wholeRuns: false });
const from = (hoursAgo: number) => ({ phase: "building", at: NOW - hoursAgo * HOUR });
const landed = (hoursAgo: number) => ({ phase: "landed", at: NOW - hoursAgo * HOUR });

/** The kept tasks: a swarm that landed with its parts, parts whose lead is gone or whose part field cannot be read, and a task of one session. */
const STORED: Record<string, object> = {
  thr_lead: taskSchema.parse({ phases: [from(10), landed(2)], swarm: { branch: "swarm/thr_lead", split: [], threads: {}, landed: [] } }),
  thr_landed: taskSchema.parse({ phases: [from(9), landed(8)], part: part("thr_lead", "prices") }),
  thr_closed: taskSchema.parse({ phases: [from(9)], part: part("thr_lead", "page") }),
  thr_works: taskSchema.parse({ phases: [from(9)], part: part("thr_lead", "till") }),
  thr_orphan: taskSchema.parse({ phases: [from(9), landed(7)], part: part("thr_gone", "receipt") }),
  thr_unread: { ...taskSchema.parse({ phases: [from(9), landed(6)] }), part: { lead: 7 } },
  thr_alone: taskSchema.parse({ phases: [from(5), landed(1)] }),
  thr_deleted: taskSchema.parse({ phases: [from(5), landed(1)] }),
};
const ARCHIVED: Record<string, number> = { thr_closed: NOW - HOUR };

/** Each thread asked of bb on its own. */
let asked: string[] = [];

async function counted(t: Parameters<typeof workHost>[0]) {
  asked = [];
  const threadOf = (threadId: string) => ({ id: threadId, title: threadId, projectId: "proj_shop", archivedAt: ARCHIVED[threadId] ?? null });
  const { bb } = workHost(t, {
    sdk: {
      threads: { list: async ({ threadIds = [] }: { threadIds?: readonly string[] }) => threadIds.filter((id) => id !== "thr_deleted").map(threadOf) },
      projects: { list: async () => [] },
    } as never,
  });
  for (const [threadId, task] of Object.entries(STORED)) await bb.storage.kv.set(`task:${threadId}`, task);
  await bb.storage.kv.set("index", Object.keys(STORED));
  const store = createStore(bb, {
    projectOf: async (threadId) => {
      asked.push(threadId);
      return null as never;
    },
    runAs: async () => undefined,
    waitFactsChanged: async () => undefined,
    keysChanged: async () => undefined,
    notifier: () => ({ mute: async () => undefined, schedule: () => undefined }) as never,
    changed: () => undefined,
  });
  return { bb, store };
}

test("the week holds a swarm once, as its lead, and none of its parts", async (t) => {
  const { bb, store } = await counted(t);
  const none = async () => [];
  const overview = createOverview(bb, {
    mains: none,
    flow: none,
    usage: async () => ({ accounts: [] }) as never,
    wholeTasks: store.wholeTasks,
    deferrals: async () => ({}),
    openThreads: async () => ["thr_works"],
  });
  const { done } = await overview.handlers.overview_get();
  assert.ok(done.ok);
  assert.deepEqual(done.value.map((task) => task.threadId), ["thr_lead", "thr_alone"]);
});

test("the flow counts a swarm once, with its lead's time from start to landing", async (t) => {
  const { bb, store } = await counted(t);
  const { projects } = await createFlow(bb, { host: {} as never, wholeTasks: store.wholeTasks }).read(NOW);
  assert.deepEqual(projects.map(({ tasks, median }) => [tasks, median]), [[2, 6 * HOUR]]);
});

test("a task whose thread bb deleted counts nowhere, and nothing asks bb for that thread", async (t) => {
  const { store } = await counted(t);
  const whole = await store.wholeTasks();
  assert.deepEqual(whole.map(({ threadId, thread }) => [threadId, thread.projectId]), [["thr_lead", "proj_shop"], ["thr_alone", "proj_shop"]]);
  assert.equal(asked.includes("thr_alone"), true);
  assert.equal(asked.includes("thr_deleted"), false);
});
