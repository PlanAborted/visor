// The host's side of the heavy-suite slots (host/slots.ts): the rank file heavy-suite reads, and the yield it sends.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { slotHandlers, stoppedMs } from "../host/slots.js";

test("the rank file holds each folder, its rank, its level, its thread and its swarm's lead, tab-separated, as heavy-suite reads it", async (t) => {
  const cache = mkdtempSync(join(tmpdir(), "slots-"));
  const before = process.env.XDG_CACHE_HOME;
  process.env.XDG_CACHE_HOME = cache;
  t.after(() => {
    if (before === undefined) delete process.env.XDG_CACHE_HOME;
    else process.env.XDG_CACHE_HOME = before;
    rmSync(cache, { recursive: true, force: true });
  });
  await slotHandlers.writeRanks({ entries: [{ folder: "/work/a", rank: 1, level: "urgent", thread: "thr_a", swarm: "" }, { folder: "/work/b", rank: 2, level: "later", thread: "thr_b", swarm: "thr_lead" }] }, {} as never);
  assert.equal(readFileSync(join(cache, "bb-rank.tsv"), "utf8"), "/work/a\t1\turgent\tthr_a\t\n/work/b\t2\tlater\tthr_b\tthr_lead\n");
});

test("a yield goes to a heavy-suite only: a pid another command holds gets no signal", async (t) => {
  const other = spawn("sleep", ["300"]);
  t.after(() => other.kill());
  assert.deepEqual(await slotHandlers.slotYield({ pid: other.pid! }, {} as never), { sent: false });
  assert.equal(other.exitCode, null);
  assert.equal(other.signalCode, null);
});

test("a time limit adds back what stops cost the runs in its folders since it started, and nothing else", (t) => {
  const cache = mkdtempSync(join(tmpdir(), "slots-"));
  const before = process.env.XDG_CACHE_HOME;
  process.env.XDG_CACHE_HOME = cache;
  t.after(() => {
    if (before === undefined) delete process.env.XDG_CACHE_HOME;
    else process.env.XDG_CACHE_HOME = before;
    rmSync(cache, { recursive: true, force: true });
  });
  assert.equal(stoppedMs(["/work/a"], 0), 0, "no stop yet");
  // Two stops in /work/a since 1000 s (60 s and 30 s), one before it, one in a sibling folder.
  writeFileSync(join(cache, "heavy-suite.stops"), "900\t960\t/work/a\n1000\t1060\t/work/a\n1100\t1130\t/work/a/sub\n1000\t1500\t/work/ab\n");
  assert.equal(stoppedMs(["/work/a"], 1000 * 1000), 90_000);
  assert.equal(stoppedMs(["/work/x", "/work/ab"], 1000 * 1000), 500_000);
});
