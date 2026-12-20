// The ranks domain's read of the open tasks: a few at a time, so a busy plugin makes the read wait a few times, not once
// per task, and the reads never flood bb's own port.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { createRanks } from "../domains/ranks/index.js";
import { AT_ONCE } from "../kernel/index.js";
import { batchedReads, MANY_OPEN } from "./support/reads.js";

test("the ranks read reads every open task, never more than its bound at once", async () => {
  const bb = {
    storage: { kv: { get: async () => undefined, set: async () => undefined } },
    realtime: { publish: () => undefined },
    log: { info: () => undefined, warn: () => undefined },
    background: { schedule: () => undefined },
    sdk: { threads: { get: async ({ threadId }: { threadId: string }) => ({ id: threadId, archivedAt: null, createdAt: 1 }) } },
  } as unknown as BbPluginApi;
  const reads = batchedReads(MANY_OPEN);
  const ranks = createRanks(bb, {
    readTask: reads.readTask,
    openThreads: async () => MANY_OPEN,
    chiefId: () => null,
    mainWaits: async () => new Map(),
    host: { call: async () => ({}) } as never,
    heavySuite: async () => "heavy-suite",
    reposOf: async () => ({ hostId: "", repos: [] }),
    changed: () => undefined,
    notifyChief: async () => undefined,
  });
  const ranked = await ranks.ranks();
  assert.deepEqual(ranked.map((each) => each.threadId).sort(), [...MANY_OPEN].sort());
  assert.ok(reads.most() <= AT_ONCE, `${reads.most()} reads were in flight at once, past the bound of ${AT_ONCE}`);
});
