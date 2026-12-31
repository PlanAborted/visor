// The ranks domain's read of the open tasks: a few at a time, so a busy plugin makes the read wait a few times, not once
// per task, and the reads never flood bb's own port.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { createRanks } from "../domains/ranks/index.js";
import { AT_ONCE } from "../kernel/index.js";
import { taskSchema } from "../model/index.js";
import { listing } from "./support/host.js";
import { batchedReads, MANY_OPEN } from "./support/reads.js";

test("the ranks read reads every open task, never more than its bound at once", async () => {
  const bb = {
    storage: { kv: { get: async () => undefined, set: async () => undefined } },
    realtime: { publish: () => undefined },
    log: { info: () => undefined, warn: () => undefined },
    background: { schedule: () => undefined },
    sdk: { threads: listing({ get: async ({ threadId }: { threadId: string }) => ({ id: threadId, archivedAt: null, createdAt: 1 }) }) },
  } as unknown as BbPluginApi;
  const reads = batchedReads(MANY_OPEN);
  const ranks = createRanks(bb, {
    readTask: reads.readTask,
    openThreads: async () => MANY_OPEN,
    chiefId: () => null,
    mainWaits: async () => new Map(),
    host: { call: async () => ({}) } as never,
    heavySuite: async () => "heavy-suite",
    foldersOf: async () => [],
    changed: () => undefined,
    notifyChief: async () => undefined,
  });
  const ranked = await ranks.ranks();
  assert.deepEqual(ranked.map((each) => each.threadId).sort(), [...MANY_OPEN].sort());
  assert.ok(reads.most() <= AT_ONCE, `${reads.most()} reads were in flight at once, past the bound of ${AT_ONCE}`);
});

test("the user's level is taken once it is kept, before the order is written for every task's runs", async () => {
  const kept: unknown[] = [];
  const bb = {
    storage: { kv: { get: async () => undefined, set: async (_key: string, value: unknown) => kept.push(value) } },
    realtime: { publish: () => undefined },
    log: { info: () => undefined, warn: () => undefined },
    background: { schedule: () => undefined },
    sdk: { threads: listing({ get: async ({ threadId }: { threadId: string }) => ({ id: threadId, archivedAt: null, createdAt: 1 }) }) },
  } as unknown as BbPluginApi;
  const ranks = createRanks(bb, {
    readTask: async () => taskSchema.parse({}),
    openThreads: async () => ["thr_a"],
    chiefId: () => null,
    mainWaits: async () => new Map(),
    // The write of the order never ends.
    host: { call: () => new Promise(() => {}) } as never,
    heavySuite: async () => "heavy-suite",
    foldersOf: async () => ["/a"],
    changed: () => undefined,
    notifyChief: async () => undefined,
  });
  // The write under way holds the next one: a press waits for neither.
  void ranks.republish();
  const taken = await Promise.race([ranks.handlers.priority_set({ threadId: "thr_a", level: "urgent" }).then(() => "taken"), new Promise((resolve) => setTimeout(resolve, 1000, "waits"))]);
  assert.equal(taken, "taken");
  assert.equal(kept.length, 1);
});

test("a level is taken from what its own task says: a read of another that fails does not count, and one of its own is said", async () => {
  const bb = {
    storage: { kv: { get: async () => undefined, set: async () => undefined } },
    realtime: { publish: () => undefined },
    log: { info: () => undefined, warn: () => undefined },
    background: { schedule: () => undefined },
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => {
          if (threadId === "thr_unread") throw new Error("fetch failed");
          return { id: threadId, archivedAt: threadId === "thr_closed" ? 1 : null, createdAt: 1 };
        },
      },
    },
  } as unknown as BbPluginApi;
  const ranks = createRanks(bb, {
    readTask: async () => taskSchema.parse({}),
    openThreads: async () => ["thr_a", "thr_closed", "thr_unread"],
    chiefId: () => null,
    mainWaits: async () => new Map(),
    host: { call: async () => ({}) } as never,
    heavySuite: async () => "heavy-suite",
    foldersOf: async () => [],
    changed: () => undefined,
    notifyChief: async () => undefined,
  });
  const set = (threadId: string) => ranks.handlers.priority_set({ threadId, level: "urgent" });
  await assert.doesNotReject(set("thr_a"));
  await assert.rejects(set("thr_unread"), /fetch failed/);
  await assert.rejects(set("thr_closed"), /Only an open task/);
  await assert.rejects(set("thr_unknown"), /Only an open task/);
});

test("the page's slot waits answer from the last read, and wait for the first", async () => {
  let queue: () => Promise<{ runs: unknown[] }> = async () => ({ runs: [] });
  const bb = {
    storage: { kv: { get: async () => undefined, set: async () => undefined } },
    realtime: { publish: () => undefined },
    log: { info: () => undefined, warn: () => undefined },
    background: { schedule: () => undefined },
    sdk: { threads: listing({ get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, archivedAt: null, createdAt: 1 }) }) },
  } as unknown as BbPluginApi;
  const ranks = createRanks(bb, {
    readTask: async () => taskSchema.parse({}),
    openThreads: async () => ["thr_a", "thr_b"],
    chiefId: () => null,
    mainWaits: async () => new Map(),
    host: { call: async (method: string) => (method === "slotQueue" ? queue() : {}) } as never,
    heavySuite: async () => "heavy-suite",
    foldersOf: async ({ path }) => [path],
    changed: () => undefined,
    notifyChief: async () => undefined,
  });
  const run = (state: string, thread: string, pid: number) => ({ slot: "heavy", swarm: "", state, pid, since: 1, rank: 1, folder: `/${thread}`, command: "pnpm test", thread });
  const waits = [{ threadId: "thr_b", since: 1000, holder: "thr_a" }];
  queue = async () => ({ runs: [run("holds", "thr_a", 1), run("waits", "thr_b", 2)] });
  assert.deepEqual(await ranks.handlers.slot_waits(), waits, "the first answer waits for its read, and never says that nobody waits");
  const under = new Promise<void>((asked) => (queue = () => (asked(), new Promise(() => {}))));
  void ranks.slotWaits();
  await under;
  assert.deepEqual(await ranks.handlers.slot_waits(), waits, "an answer waits for no later read");
});

test("a slot read that failed is said to the page, and its next try reads again", async () => {
  let fails = false;
  const bb = {
    storage: { kv: { get: async () => undefined, set: async () => undefined } },
    realtime: { publish: () => undefined },
    log: { info: () => undefined, warn: () => undefined },
    background: { schedule: () => undefined },
    sdk: { threads: listing({ get: async ({ threadId }: { threadId: string }) => ({ id: threadId, archivedAt: null, createdAt: 1 }) }) },
  } as unknown as BbPluginApi;
  const ranks = createRanks(bb, {
    readTask: async () => taskSchema.parse({}),
    openThreads: async () => ["thr_a"],
    chiefId: () => null,
    mainWaits: async () => new Map(),
    host: { call: async () => (fails ? Promise.reject(new Error("heavy-suite is gone")) : { runs: [] }) } as never,
    heavySuite: async () => "heavy-suite",
    foldersOf: async () => ["/a"],
    changed: () => undefined,
    notifyChief: async () => undefined,
  });
  assert.deepEqual(await ranks.handlers.slot_waits(), []);
  fails = true;
  await assert.rejects(ranks.slotWaits(), /heavy-suite is gone/);
  await assert.rejects(ranks.handlers.slot_waits(), /heavy-suite is gone/, "the last waits are not given as if they stood");
  fails = false;
  assert.deepEqual(await ranks.handlers.slot_waits(), []);
});

test("a task whose folder is gone is logged once however often the order is written, and again once its folder came back and went", async () => {
  const lines: string[] = [];
  let gone = true;
  const bb = {
    storage: { kv: { get: async () => undefined, set: async () => undefined } },
    realtime: { publish: () => undefined },
    log: { info: () => undefined, warn: (line: string) => void lines.push(line) },
    background: { schedule: () => undefined },
    sdk: { threads: listing({ get: async ({ threadId }: { threadId: string }) => ({ id: threadId, archivedAt: null, createdAt: 1 }) }) },
  } as unknown as BbPluginApi;
  const ranks = createRanks(bb, {
    readTask: async () => taskSchema.parse({}),
    openThreads: async () => ["thr_a"],
    chiefId: () => null,
    mainWaits: async () => new Map(),
    host: { call: async () => ({}) } as never,
    heavySuite: async () => "heavy-suite",
    foldersOf: async () => {
      if (gone) throw new Error("no such folder");
      return ["/a"];
    },
    changed: () => undefined,
    notifyChief: async () => undefined,
  });
  for (let write = 0; write < 5; write += 1) await ranks.republish();
  assert.deepEqual(lines, ["thr_a's folders are not read for its rank: Error: no such folder"]);
  gone = false;
  await ranks.republish();
  gone = true;
  await ranks.republish();
  assert.equal(lines.length, 2);
});
