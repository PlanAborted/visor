// The Usage tile's read of a provider's windows: the time passed, where the pace ends, and when it runs out.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { UsageWindow } from "../model/index.js";
import { PACE_FROM_MS, soonestOut, unreadProviders, windowLine, windowReadOf } from "../read/usage.js";

const MIN = 60_000;
const HOUR = 60 * MIN;
const NOW = 1_000 * HOUR;
const FIVE = 5 * HOUR;
const window = (usedPercent: number, resetsIn: number | null, lengthMs: number | null = FIVE): UsageWindow => ({ label: "Current session", usedPercent, resetsAt: resetsIn === null ? null : NOW + resetsIn, lengthMs, model: null });

test("a window under its pace ends near where its pace takes it, and does not run out", () => {
  // 2 h of 5 passed, 20% used: 50% at the reset.
  const read = windowReadOf(window(20, 3 * HOUR), NOW);
  assert.deepEqual([read.passed, read.paceEnd, read.runsOutAt], [0.4, 50, null]);
  assert.equal(windowLine(read, NOW), "ends near 50% · resets in 3 h");
});

test("a window over its pace says when it runs out and how long before its reset", () => {
  // 2 h of 5 passed, 72% used: 100% in 47 min more, 2 h 13 before the reset.
  const read = windowReadOf(window(72, 3 * HOUR), NOW);
  assert.equal(Math.round(read.paceEnd!), 180);
  assert.equal(Math.round((read.runsOutAt! - NOW) / MIN), 47);
  assert.equal(windowLine(read, NOW), "runs out in 47 min, 2 h before the reset");
  assert.equal(soonestOut([read, windowReadOf(window(20, 3 * HOUR), NOW)]), read.runsOutAt);
  // Spent: it ran out already.
  assert.equal(windowLine(windowReadOf(window(100, HOUR), NOW), NOW), "spent, resets in 1 h");
});

test("a window of unknown length draws no time passed and projects no pace, and a fresh window projects none yet", () => {
  const unknown = windowReadOf(window(40, 3 * HOUR, null), NOW);
  assert.deepEqual([unknown.passed, unknown.paceEnd, unknown.runsOutAt], [null, null, null]);
  assert.equal(windowLine(unknown, NOW), "resets in 3 h");
  const fresh = windowReadOf(window(9, FIVE - PACE_FROM_MS + MIN), NOW);
  assert.equal(fresh.paceEnd, null);
  assert.ok(fresh.passed !== null && fresh.passed > 0);
});

test("a provider bb cannot read is said with bb's word for why", () => {
  const usage = [
    { provider: "claude-code", status: "ok", plan: "Team", windows: [] },
    { provider: "codex", status: "expired", plan: null, windows: [] },
  ];
  assert.deepEqual(unreadProviders(usage).map((each) => [each.provider, each.status]), [["codex", "expired"]]);
});
