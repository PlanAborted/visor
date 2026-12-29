// The one clock of every surface (read/time.ts): 24 hours, the same words in the list and on a page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { clockedFor, clockOf, dateSaid, dayShort, whenSaid, whenShort } from "../read/time.js";

const NOW = new Date(2026, 11, 24, 22, 30).getTime();
const at = (day: number, hour: number, minute: number) => new Date(2026, 11, day, hour, minute).getTime();

test("a moment of today is its hour of 24 in a column and on a page, and one of another day is its day", () => {
  assert.deepEqual([whenShort(at(24, 21, 6), NOW), whenSaid(at(24, 21, 6), NOW), clockOf(at(24, 21, 6))], ["21:06", "at 21:06", "21:06"]);
  assert.deepEqual([whenShort(at(21, 9, 0), NOW), whenSaid(at(21, 9, 0), NOW)], ["21 Dec", "on Monday"]);
  assert.deepEqual([dayShort(at(29, 9, 0)), dateSaid(at(24, 21, 6))], ["Tue 29 Dec", "24 Dec, 21:06"]);
});

test("a clock the user watches counts each second within the hour, then the hours alone", () => {
  assert.deepEqual([8_900, 120_000, 483_000, 7_200_000].map((ms) => clockedFor(ms)), ["8 s", "2 min", "8 min 3 s", "2 h"]);
});
