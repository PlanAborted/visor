// The Overview's timeline: a task's tape, the time scale, the packing of done tasks into lanes, and the late mark.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { DoneTask, Phase } from "../model/index.js";
import { DAY_MS, factsOf, lateOf, nightsOf, packed, RECENT_SHARE, sharesOf, spansOf, stretchesOf, timeScale, tookSaid, WEEK_MS } from "../read/timeline.js";

const MIN = 60_000;
const HOUR = 60 * MIN;
const NOW = new Date(2026, 11, 15, 21, 10).getTime();

test("a task's tape: building, on you, on others, landing and a stop, up to its landing or to now", () => {
  const phases: Phase[] = [
    { phase: "building", at: 0 },
    { phase: "user", at: 10 },
    { phase: "building", at: 20, on: "others" },
    { phase: "building", at: 30 },
    { phase: "landing", at: 40 },
    { phase: "stop", at: 50 },
    { phase: "landing", at: 60 },
    { phase: "landed", at: 70 },
  ];
  assert.deepEqual(stretchesOf(phases, 999), [
    { from: 0, to: 10, who: "claude" },
    { from: 10, to: 20, who: "you" },
    { from: 20, to: 30, who: "other" },
    // Building then landing are both Claude's: one stretch.
    { from: 30, to: 50, who: "claude" },
    { from: 50, to: 60, who: "stop" },
    { from: 60, to: 70, who: "claude" },
  ]);
  // A task still open runs to now.
  assert.deepEqual(stretchesOf([{ phase: "building", at: 0 }, { phase: "user", at: 10 }], 25), [{ from: 0, to: 10, who: "claude" }, { from: 10, to: 25, who: "you" }]);
  const shares = sharesOf([stretchesOf(phases, 999)]);
  assert.deepEqual([shares.claude, shares.you, shares.other, shares.stop].map((share) => Math.round(share * 70)), [40, 10, 10, 10]);
});

test("the time scale gives the last 24 hours 60% of the width, and the six days before them the rest", () => {
  const x = timeScale(1000, NOW);
  assert.equal(x(NOW), 1000);
  assert.equal(x(NOW + HOUR), 1000);
  assert.equal(x(NOW - DAY_MS), 1000 * (1 - RECENT_SHARE));
  assert.equal(x(NOW - 12 * HOUR), 700);
  assert.equal(x(NOW - WEEK_MS), 0);
  assert.equal(x(NOW - 2 * WEEK_MS), 0);
});

test("a stretch too narrow to see joins the one before it, as does one of the same move", () => {
  const x = (at: number) => at;
  assert.deepEqual(spansOf([{ from: 0, to: 10, who: "claude" }, { from: 10, to: 11, who: "you" }, { from: 11, to: 30, who: "other" }], x, 2), [
    { x0: 0, x1: 11, who: "claude" },
    { x0: 11, x1: 30, who: "other" },
  ]);
});

test("done tasks pack into the fewest lanes with no overlap", () => {
  const items = [{ x0: 0, x1: 50 }, { x0: 10, x1: 20 }, { x0: 52, x1: 60 }, { x0: 24, x1: 40 }, { x0: 55, x1: 90 }];
  const { lanes, placed } = packed(items, 3);
  assert.equal(lanes, 2);
  for (const a of placed) for (const b of placed) if (a !== b && a.lane === b.lane) assert.ok(a.x1 + 3 <= b.x0 || b.x1 + 3 <= a.x0, `${JSON.stringify(a)} overlaps ${JSON.stringify(b)}`);
});

test("an open task past its project's usual time is marked late from that point, and how many times late it is", () => {
  assert.deepEqual(lateOf(NOW - 3 * HOUR, NOW, HOUR), { from: NOW - 2 * HOUR, times: 3 });
  assert.equal(lateOf(NOW - 30 * MIN, NOW, HOUR), null);
  // A project with no landing yet has no usual time.
  assert.equal(lateOf(NOW - 30 * HOUR, NOW, null), null);
});

test("the nights are 23:00 to 07:00, and a done task's facts say its steps, its time, its time on the user and its end", () => {
  const nights = nightsOf(NOW - DAY_MS, NOW);
  assert.deepEqual(nights.map((night) => [new Date(night.from).getHours(), new Date(night.to).getHours()]), [[23, 7]]);
  const task: DoneTask = { threadId: "thr_a", title: "Single-tab mockups", projectId: "proj_cs", phases: [{ phase: "building", at: NOW - 25 * HOUR }, { phase: "user", at: NOW - 20 * HOUR }, { phase: "building", at: NOW - 13 * HOUR }, { phase: "landed", at: NOW - 3 * HOUR }], ended: "landed", end: NOW - 3 * HOUR, how: "main", steps: 12 };
  assert.equal(factsOf(task, NOW), "12 steps · took 22 h · 7 h on you · landed on main 3 h ago");
});

test("a landed task says how long it took and how much of it waited on the user, up to its last landing", () => {
  const phases: Phase[] = [{ phase: "building", at: 0 }, { phase: "user", at: 5 * HOUR }, { phase: "building", at: 12 * HOUR }, { phase: "landed", at: 22 * HOUR }];
  assert.equal(tookSaid(phases), "It took 22 h, 7 h of them waiting on you");
  assert.equal(tookSaid([phases[0]!, phases[3]!]), "It took 22 h");
  // Reopened after its landing, and landed again.
  assert.equal(tookSaid([...phases, { phase: "building", at: 23 * HOUR }, { phase: "landed", at: 30 * HOUR }]), "It took 30 h, 7 h of them waiting on you");
  assert.equal(tookSaid(phases.slice(0, 3)), null);
});
