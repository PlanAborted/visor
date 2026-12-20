// Show from bb's composer: a press records once, and its end sends the show to the thread it was pressed in, after
// what the user typed there, and opens that thread again when bb shows another.
import { test } from "node:test";
import assert from "node:assert/strict";
import { backTo, runShow, type ShowDeps } from "../app/show.js";
import type { ShowResult } from "../model/index.js";

const SENT: ShowResult = { status: "sent", durationMs: 5000, frames: [] };

/** The deps of a press, recording what it did; results come in order, one per wait. */
function pressed(results: (ShowResult | null)[], { draft = "", shown = "thr_a" }: { draft?: string; shown?: string | null } = {}) {
  const did = { sent: [] as (string | null)[], opened: [] as string[], failed: [] as string[], cleared: 0, waits: 0 };
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  const deps: ShowDeps = {
    start: async () => ({ showId: "17" }),
    wait: async () => {
      await held;
      return { result: results[did.waits++] ?? null };
    },
    send: async (_threadId, _showId, note) => (did.sent.push(note), null),
    draft: { text: () => draft, clear: () => void did.cleared++ },
    shownThread: () => shown,
    openThread: (threadId) => void did.opened.push(threadId),
    failed: (error) => void did.failed.push(error),
  };
  return { deps, did, release };
}

test("the thread opened again is the one pressed in, unless bb shows it", () => {
  assert.equal(backTo("thr_a", "thr_a"), null);
  assert.equal(backTo("thr_a", "thr_b"), "thr_a");
  assert.equal(backTo("thr_a", null), "thr_a");
});

test("a sent show goes with what the user typed, which then leaves the composer, and its thread opens again", async () => {
  const { deps, did, release } = pressed([null, SENT], { draft: "  Keep the old one too. ", shown: "thr_b" });
  release();
  assert.equal(await runShow("thr_a", deps), "sent");
  assert.deepEqual(did.sent, ["Keep the old one too."]);
  assert.equal(did.cleared, 1);
  assert.deepEqual(did.opened, ["thr_a"]);
});

test("a show with nothing typed is sent with no note and leaves the composer alone", async () => {
  const { deps, did, release } = pressed([SENT]);
  release();
  await runShow("thr_a", deps);
  assert.deepEqual(did.sent, [null]);
  assert.equal(did.cleared, 0);
  assert.deepEqual(did.opened, []);
});

test("a cancelled show sends nothing and keeps the draft; a failed one says why", async () => {
  const cancelled = pressed([{ status: "cancelled" }], { draft: "typed" });
  cancelled.release();
  assert.equal(await runShow("thr_a", cancelled.deps), "cancelled");
  assert.deepEqual([cancelled.did.sent, cancelled.did.cleared, cancelled.did.failed], [[], 0, []]);

  const failed = pressed([{ status: "failed", error: "The display went away." }]);
  failed.release();
  assert.equal(await runShow("thr_a", failed.deps), "failed");
  assert.deepEqual([failed.did.sent, failed.did.failed], [[], ["The display went away."]]);
});

test("a second press while a show runs starts nothing", async () => {
  const first = pressed([SENT]);
  const running = runShow("thr_a", first.deps);
  const second = pressed([SENT]);
  second.release();
  assert.equal(await runShow("thr_b", second.deps), null);
  first.release();
  await running;
  assert.deepEqual(second.did.sent, []);
});

test("a wait that fails while the show records is tried again, and the show is still sent", async () => {
  const { deps, did, release } = pressed([SENT]);
  release();
  let failures = 1;
  const wait = deps.wait;
  deps.wait = async (threadId, showId) => (failures-- > 0 ? Promise.reject(new Error("The plugin reloaded")) : wait(threadId, showId));
  assert.equal(await runShow("thr_a", deps), "sent");
  assert.deepEqual([did.sent, did.failed], [[null], []]);
});
