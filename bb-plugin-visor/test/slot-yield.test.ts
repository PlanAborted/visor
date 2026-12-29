// An urgent light task's run takes a heavy or commit slot from a run that is not urgent: the plugin asks heavy-suite's
// holder to yield once, tells the chief, and never stops an urgent holder (domains/ranks/index.ts#yieldSlot).
import { test } from "node:test";
import assert from "node:assert/strict";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { taskSchema, type SlotRun, type Task } from "../model/index.js";
import { createRanks } from "../domains/ranks/index.js";
import { listing } from "./support/host.js";

const URGENT = "thr_urgent";
const OTHER = "thr_other";
const folderOf = (threadId: string) => `/work/${threadId}`;

function setUp({ tier = "light", otherUrgent = false, tasks: given = {} }: { tier?: string; otherUrgent?: boolean; tasks?: Record<string, Task> } = {}) {
  const yields: number[] = [];
  const told: string[] = [];
  const ranksWritten: unknown[] = [];
  let runs: SlotRun[] = [];
  const priority = { user: [{ threadId: URGENT, level: "urgent", at: 1 }, ...(otherUrgent ? [{ threadId: OTHER, level: "urgent", at: 1 }] : [])], chief: [], fits: {} };
  const bb = {
    storage: { kv: { get: async (key: string) => (key === "priority" ? priority : undefined), set: async () => undefined } },
    realtime: { publish: () => undefined },
    log: { info: () => undefined, warn: (line: string) => assert.fail(line) },
    background: { schedule: () => undefined },
    sdk: { threads: listing({ get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, archivedAt: null, createdAt: 1 }) }, folderOf) },
  } as unknown as BbPluginApi;
  const tasks: Record<string, Task> = {
    [URGENT]: taskSchema.parse({ tier: { level: tier, why: "one repo" } }),
    [OTHER]: taskSchema.parse({ tier: { level: "medium", why: "two repos" } }),
    ...given,
  };
  const ranks = createRanks(bb, {
    readTask: async (threadId) => tasks[threadId] ?? null,
    openThreads: async () => [URGENT, OTHER],
    chiefId: () => null,
    mainWaits: async () => new Map(),
    host: {
      call: async (method: string, input: { pid?: number; entries?: unknown[] }) => {
        if (method === "slotQueue") return { runs };
        if (method === "slotYield") return yields.push(input.pid!), { sent: true };
        if (method === "writeRanks") return ranksWritten.push(...(input.entries ?? [])), { written: 0 };
        throw new Error(`no ${method}`);
      },
    } as never,
    heavySuite: async () => "heavy-suite",
    foldersOf: async ({ path }) => [path],
    changed: () => undefined,
    notifyChief: async (_about, notice) => void told.push(notice.title),
  });
  const run = (slot: SlotRun["slot"], state: SlotRun["state"], pid: number, folder: string, swarm = ""): SlotRun => ({ slot, swarm, state, pid, since: 1, rank: 1, folder, command: "pnpm test", thread: "" });
  return { ranks, yields, told, ranksWritten, setRuns: (given: SlotRun[]) => void (runs = given), run };
}

test("an urgent light waiter first in line stops a holder no task or no urgent task holds, once, and the chief hears of it", async () => {
  const { ranks, yields, told, setRuns, run } = setUp();
  setRuns([run("heavy", "holds", 101, "/elsewhere"), run("heavy", "waits", 202, folderOf(URGENT)), run("commit", "holds", 303, folderOf(OTHER)), run("commit", "waits", 404, folderOf(URGENT))]);
  await ranks.slotWaits();
  await ranks.slotWaits();
  assert.deepEqual(yields, [101, 303]);
  assert.deepEqual(told.filter((title) => title.startsWith("An urgent light task")), ["An urgent light task took the heavy slot", "An urgent light task took the commit slot"]);
});

test("no yield for an urgent holder, a waiter that is not light, a waiter not first in line, or the gallery slot", async () => {
  const urgentHolder = setUp({ otherUrgent: true });
  urgentHolder.setRuns([urgentHolder.run("heavy", "holds", 101, folderOf(OTHER)), urgentHolder.run("heavy", "waits", 202, folderOf(URGENT))]);
  await urgentHolder.ranks.slotWaits();
  const medium = setUp({ tier: "medium" });
  medium.setRuns([medium.run("heavy", "holds", 101, "/elsewhere"), medium.run("heavy", "waits", 202, folderOf(URGENT))]);
  await medium.ranks.slotWaits();
  const behind = setUp();
  behind.setRuns([behind.run("heavy", "holds", 101, "/elsewhere"), behind.run("heavy", "waits", 202, "/another"), behind.run("heavy", "waits", 303, folderOf(URGENT))]);
  await behind.ranks.slotWaits();
  const gallery = setUp();
  gallery.setRuns([gallery.run("gallery", "holds", 101, "/elsewhere"), gallery.run("gallery", "waits", 202, folderOf(URGENT))]);
  await gallery.ranks.slotWaits();
  assert.deepEqual([urgentHolder.yields, medium.yields, behind.yields, gallery.yields], [[], [], [], []]);
});

test("each swarm's slot is a slot of its own: its queue is told by its lead, and no run outside it is stopped for it", async () => {
  const { ranks, yields, told, setRuns, run } = setUp();
  const long = { since: 1 };
  setRuns([
    { ...run("heavy", "holds", 101, "/elsewhere"), ...long },
    { ...run("heavy", "waits", 202, folderOf(URGENT), "thr_a"), ...long },
    { ...run("heavy", "holds", 303, folderOf(OTHER), "thr_b"), ...long },
    { ...run("heavy", "waits", 404, "/another", "thr_b"), ...long },
  ]);
  assert.deepEqual(await ranks.slotWaits(), [], "the urgent run's own set has no holder, whatever holds the others");
  assert.deepEqual(yields, []);
  assert.deepEqual(told.map((title) => title.replace(/, the longest.*/, "")), ["1 run waits for the heavy slot of the swarm `thr_b`"]);
});

test("heavy-suite reads the swarm of a lead and of its part", async () => {
  const part = { lead: OTHER, branch: "swarm/x", name: "page", repo: null, owns: ["src"], gives: [], needs: [] };
  const { ranks, ranksWritten } = setUp({ tasks: { [URGENT]: taskSchema.parse({ part }), [OTHER]: taskSchema.parse({ swarm: { branch: "swarm/x", split: [], threads: {} } }) } });
  await ranks.republish();
  assert.deepEqual((ranksWritten as { thread: string; swarm: string }[]).map((each) => [each.thread, each.swarm]).sort(), [[OTHER, OTHER], [URGENT, OTHER]]);
});

test("heavy-suite reads each task's level beside its rank", async () => {
  const { ranks, ranksWritten } = setUp();
  await ranks.republish();
  assert.deepEqual(ranksWritten, [
    { folder: folderOf(URGENT), rank: 1, level: "urgent", thread: URGENT, swarm: "" },
    { folder: folderOf(OTHER), rank: 2, level: "normal", thread: OTHER, swarm: "" },
  ]);
});
