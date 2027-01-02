// The Overview's timeline: a task's tape, the time scale, the packing of done tasks into lanes, the late mark, and the week's shares.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { DoneTask, Phase } from "../model/index.js";
import { DAY_MS, doneTapeOf, factsOf, lateFrom, nightsOf, packed, RECENT_SHARE, sharesOf, spansOf, stretchesOf, ticksOf, timeScale, tookSaid, WEEK_MS, weekOf, type Stretch, type TapeWho } from "../read/timeline.js";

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

test("a stretch too narrow to see joins the one before it, and time on hold between two stretches stays a gap", () => {
  const x = (at: number) => at;
  assert.deepEqual(spansOf([{ from: 0, to: 10, who: "claude" }, { from: 10, to: 11, who: "you" }, { from: 11, to: 30, who: "other" }, { from: 40, to: 41, who: "other" }], x, 2).map(({ x0, x1, who }) => [x0, x1, who]), [
    [0, 11, "claude"],
    [11, 30, "other"],
    [40, 41, "other"],
  ]);
});

test("a wait past half a day is a long one, and a night on the user or a long stretch of work is not", () => {
  const long = (who: TapeWho, hours: number) => spansOf([{ from: 0, to: hours * HOUR, who }], (at) => at, 1)[0]!.long;
  assert.deepEqual([long("you", 13), long("other", 13), long("you", 11), long("claude", 40), long("stop", 40)], [true, true, false, false, false]);
  // The half hour of work is too narrow to see, and the wait around it is one.
  const broken: Stretch[] = [{ from: 0, to: 3, who: "you" }, { from: 3, to: 3.5, who: "claude" }, { from: 3.5, to: 99, who: "you" }];
  assert.deepEqual(spansOf(broken.map((each) => ({ ...each, from: each.from * HOUR, to: each.to * HOUR })), (at) => at / HOUR, 2), [{ x0: 0, x1: 99, who: "you", long: true }]);
});

test("a done task's tape ends where it landed, also when it landed from a hold", () => {
  const phases: Phase[] = [{ phase: "building", at: 0 }, { phase: "building", at: 10 * HOUR, held: true }, { phase: "landed", at: 90 * HOUR }];
  const tape = doneTapeOf({ phases, end: 90 * HOUR }, (at) => at / HOUR, 3);
  assert.deepEqual([tape.spans.at(-1)!.x1, tape.x0, tape.endX], [10, 0, 90]);
  assert.equal(doneTapeOf({ phases: phases.slice(0, 1), end: HOUR }, (at) => at / HOUR, 3).endX, 3);
});

test("done tasks pack into the fewest lanes with no overlap", () => {
  const items = [{ x0: 0, x1: 50 }, { x0: 10, x1: 20 }, { x0: 52, x1: 60 }, { x0: 24, x1: 40 }, { x0: 55, x1: 90 }];
  const { lanes, placed } = packed(items, 3);
  assert.equal(lanes, 2);
  for (const a of placed) for (const b of placed) if (a !== b && a.lane === b.lane) assert.ok(a.x1 + 3 <= b.x0 || b.x1 + 3 <= a.x0, `${JSON.stringify(a)} overlaps ${JSON.stringify(b)}`);
});

test("an open task is late from the moment its counted time passes its project's usual time, time on hold left out", () => {
  const phases: Phase[] = [{ phase: "building", at: 0 }, { phase: "user", at: 2 * HOUR, held: true }, { phase: "building", at: 50 * HOUR }];
  assert.equal(lateFrom(stretchesOf(phases, 60 * HOUR), 5 * HOUR), 53 * HOUR);
  assert.equal(lateFrom(stretchesOf(phases, 52 * HOUR), 5 * HOUR), null);
  // A project with no landing yet has no usual time.
  assert.equal(lateFrom(stretchesOf(phases, 60 * HOUR), null), null);
});

test("the axis names each older day at its start, then the hours of the last 24, a midnight by its day", () => {
  // Now is a Tuesday at 21:10.
  const days = ["Wed", "Thu", "Fri", "Sat", "Sun", "Mon"];
  assert.deepEqual(ticksOf(NOW, 6).map((tick) => tick.label), [...days, "Tue", "06:00", "12:00", "18:00"]);
  assert.deepEqual(ticksOf(NOW, 12).map((tick) => tick.label), [...days, "Tue", "12:00"]);
});

test("the nights are 23:00 to 07:00", () => {
  assert.deepEqual(nightsOf(NOW - DAY_MS, NOW).map((night) => [new Date(night.from).getHours(), new Date(night.to).getHours()]), [[23, 7]]);
});

const ended = (threadId: string, phases: Phase[], end: number): DoneTask => ({ threadId, title: threadId, projectId: "proj_kit", phases, ended: "landed", end, how: "main", steps: 1 });

test("the week's shares count only what falls in the last 7 days, and no time on hold", () => {
  const done = ended("thr_done", [{ phase: "building", at: NOW - 42 * HOUR }, { phase: "landed", at: NOW }], NOW);
  const old = { threadId: "thr_old", phases: [{ phase: "user", at: NOW - 30 * DAY_MS }, { phase: "user", at: NOW - 3 * DAY_MS + 2 * HOUR, held: true }] satisfies Phase[] };
  const putOff = { threadId: "thr_talk", phases: [{ phase: "building", at: NOW - 30 * DAY_MS }, { phase: "building", at: NOW - 20 * DAY_MS, held: true }] satisfies Phase[] };
  // 42 h of work, and 4 days and 2 h of the wait on the user.
  assert.deepEqual(weekOf([done], [old, putOff], NOW).shares, { claude: 42 / 140, you: 98 / 140, other: 0, stop: 0 });
});

test("a task that landed in the week and was opened again counts once, as open", () => {
  const phases: Phase[] = [{ phase: "building", at: NOW - 100 * HOUR }, { phase: "landed", at: NOW - 80 * HOUR }, { phase: "user", at: NOW - 10 * HOUR }];
  const week = weekOf([ended("thr_a", phases, NOW - 80 * HOUR)], [{ threadId: "thr_a", phases }], NOW);
  assert.deepEqual(week, { ended: [], shares: { claude: 20 / 30, you: 10 / 30, other: 0, stop: 0 } });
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
