// A task's time as stretches of whose move it was, and each project's week summed from them.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { DoneTask, Phase } from "../model/index.js";
import { timeUpTo } from "../read/flow.js";
import { DAY_MS, factsOf, shareSaid, sharesOf, splitSaid, stretchesOf, tookSaid, weekOf, wholeWeek, type WeekTask } from "../read/timeline.js";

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

test("a project's week counts only what falls in the last 7 days, held time in no part, with the most time first", () => {
  const ended = (projectId: string, hours: number): WeekTask => ({ threadId: `thr_${projectId}_${hours}`, projectId, phases: [{ phase: "building", at: NOW - hours * HOUR }, { phase: "landed", at: NOW }], end: NOW });
  const old: WeekTask = { threadId: "thr_old", projectId: "proj_shop", phases: [{ phase: "user", at: NOW - 30 * DAY_MS }], end: null };
  const putOff: WeekTask = { threadId: "thr_talk", projectId: "proj_talk", phases: [{ phase: "building", at: NOW - 30 * DAY_MS }, { phase: "building", at: NOW - 20 * DAY_MS, held: true }], end: null };
  const week = weekOf([ended("proj_kit", 2), ended("proj_kit", 3), old, putOff], NOW);
  assert.deepEqual(week.map(({ projectId, done, parts }) => [projectId, done, parts.claude / HOUR, parts.you / HOUR]), [["proj_shop", 0, 0, 7 * 24], ["proj_kit", 2, 5, 0], ["proj_talk", 0, 0, 0]]);
  assert.deepEqual(wholeWeek(week), { claude: 5 * HOUR, you: 7 * DAY_MS, other: 0, stop: 0 });
});

test("a task that landed in the week and was opened again counts once, as open", () => {
  const phases: Phase[] = [{ phase: "building", at: NOW - 100 * HOUR }, { phase: "landed", at: NOW - 80 * HOUR }, { phase: "building", at: NOW - 10 * HOUR }];
  const given = { threadId: "thr_a", projectId: "proj_kit", phases };
  const [kit] = weekOf([{ ...given, end: NOW - 80 * HOUR }, { ...given, end: null }], NOW);
  assert.deepEqual([kit!.done, kit!.all / HOUR], [0, 30]);
  assert.equal(timeUpTo(phases, NOW) / HOUR, 30);
});

test("a split is said in words, with no part under a minute", () => {
  assert.equal(splitSaid({ claude: 42 * HOUR, you: 7 * MIN, other: MIN / 2, stop: 0 }), "Claude worked 42 h, waited on you 7 min");
  // Hours past two days too, so the parts compare.
  assert.equal(splitSaid({ claude: 2 * HOUR, you: 73 * HOUR, other: 0, stop: 0 }), "Claude worked 2 h, waited on you 73 h");
  assert.deepEqual([0.594, 0.003, 0].map(shareSaid), ["59%", "under 1%", "0%"]);
  assert.equal(splitSaid({ claude: 0, you: 2 * HOUR, other: 0, stop: HOUR }), "Waited on you 2 h, stood still 1 h");
});

test("a done task's facts say its steps, its time, its time on the user and its end", () => {
  const task: DoneTask = { threadId: "thr_a", title: "Single-tab mockups", projectId: "proj_cs", phases: [{ phase: "building", at: NOW - 25 * HOUR }, { phase: "user", at: NOW - 20 * HOUR }, { phase: "building", at: NOW - 13 * HOUR }, { phase: "landed", at: NOW - 3 * HOUR }], ended: "landed", end: NOW - 3 * HOUR, how: "main", steps: 12 };
  assert.equal(factsOf(task, NOW), "12 steps · took 22 h · 7 h on you · landed on main 3 h ago");
});

test("a landed task says how long it took and how much of it waited on the user, up to its last landing", () => {
  const phases: Phase[] = [{ phase: "building", at: 0 }, { phase: "user", at: 5 * HOUR }, { phase: "building", at: 12 * HOUR }, { phase: "landed", at: 22 * HOUR }];
  assert.equal(tookSaid(phases), "It took 22 h, 7 h of them waiting on you");
  assert.equal(tookSaid([phases[0]!, phases[3]!]), "It took 22 h");
  // Reopened after its landing, and landed again.
  assert.equal(tookSaid([...phases, { phase: "building", at: 23 * HOUR }, { phase: "landed", at: 30 * HOUR }]), "It took 29 h, 7 h of them waiting on you");
  assert.equal(tookSaid(phases.slice(0, 3)), null);
});

test("held time is in no stretch, no share, and not in how long a task took", () => {
  const phases: Phase[] = [{ phase: "building", at: 0 }, { phase: "user", at: 2 * HOUR }, { phase: "user", at: 3 * HOUR, held: true }, { phase: "building", at: 50 * HOUR }, { phase: "landed", at: 51 * HOUR }];
  assert.deepEqual(stretchesOf(phases, 99 * HOUR).map((each) => each.to - each.from), [2 * HOUR, HOUR, HOUR]);
  assert.equal(tookSaid(phases), "It took 4 h, 1 h of them waiting on you");
  const task: DoneTask = { threadId: "thr_a", title: "Bun counter", projectId: "proj_cs", phases, ended: "landed", end: 51 * HOUR, how: "main", steps: 1 };
  assert.equal(factsOf(task, 52 * HOUR), "1 step · took 4 h · 1 h on you · landed on main 1 h ago");
});
