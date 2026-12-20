// The Overview's Recently landed tile: the week's landings by day, where each one's time went, the usual day, the
// median time to landing, and a week with none.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { DoneTask, Phase } from "../model/index.js";
import { chipOf, landedDays, lastLandings, medianToLanding, todayWords, usualDayOf, weekShare } from "../read/landed.js";

const HOUR = 3_600_000;
const NOW = new Date(2026, 11, 15, 21, 10).getTime();
const task = (id: string, end: number, phases: Phase[], ended: DoneTask["ended"] = "landed"): DoneTask => ({ threadId: id, title: id, projectId: "proj_cs", phases, ended, end, how: "main", steps: 3 });
const simple = (id: string, end: number, took = HOUR) => task(id, end, [{ phase: "building", at: end - took }, { phase: "landed", at: end }]);

test("the week's landings fall in 7 day columns, today last, and a close is no landing", () => {
  const done = [simple("today", NOW - HOUR), simple("today2", NOW - 2 * HOUR), simple("wed", NOW - 6 * 24 * HOUR), simple("old", NOW - 8 * 24 * HOUR), task("closed", NOW - HOUR, [{ phase: "building", at: NOW - 2 * HOUR }], "closed")];
  const days = landedDays(done, NOW);
  assert.equal(days.length, 7);
  assert.deepEqual(days.map((day) => day.landings.map((each) => each.threadId)), [["wed"], [], [], [], [], [], ["today2", "today"]]);
  assert.deepEqual(days.map((day) => day.today), [false, false, false, false, false, false, true]);
  assert.equal(new Date(days[0]!.from).getDay(), 3);
  // The usual day is the week's landings over its 7 days; today against it.
  assert.equal(usualDayOf(days), 3 / 7);
  assert.equal(todayWords(2, usualDayOf(days)), "few land in a usual day");
  assert.equal(todayWords(15, 37 / 7), "2.8× the usual day");
  assert.equal(todayWords(5, 37 / 7), "usual 5 a day");
});

test("a landing's chip splits its time between Claude, the user and others, a stop counted with others", () => {
  const phases: Phase[] = [{ phase: "building", at: 0 }, { phase: "user", at: 50 }, { phase: "building", at: 75, on: "others" }, { phase: "stop", at: 90 }, { phase: "landing", at: 95 }, { phase: "landed", at: 100 }];
  assert.deepEqual(chipOf(task("a", 100, phases)), { claude: 0.55, you: 0.25, other: 0.2 });
  assert.deepEqual(weekShare([task("a", 100, phases), task("b", 100, phases, "closed")]), { claude: 0.55, you: 0.25, other: 0.2 });
});

test("the median start-to-landing time, and the last landings newest first with how long each took", () => {
  const done = [simple("a", NOW - HOUR, HOUR), simple("b", NOW - 2 * HOUR, 3 * HOUR), simple("c", NOW - 3 * HOUR, 5 * HOUR), simple("d", NOW - 4 * HOUR, 30 * HOUR)];
  assert.equal(medianToLanding(done), 4 * HOUR);
  assert.deepEqual(lastLandings(done, 3).map((each) => [each.threadId, each.took]), [["a", "1 h"], ["b", "3 h"], ["c", "5 h"]]);
});

test("a week with no landing has empty days, no median and nothing landed last", () => {
  const days = landedDays([], NOW);
  assert.deepEqual(days.map((day) => day.landings.length), [0, 0, 0, 0, 0, 0, 0]);
  assert.equal(medianToLanding([]), null);
  assert.deepEqual(lastLandings([], 3), []);
  assert.deepEqual(weekShare([]), { claude: 0, you: 0, other: 0 });
});
