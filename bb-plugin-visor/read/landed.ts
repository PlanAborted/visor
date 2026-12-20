// The Overview's Recently landed tile: the week's landings in a column per day, each a chip split by where its time
// went, the usual day and today against it, and the median time from start to landing.
import type { DoneTask } from "../model/index.js";
import { median } from "./flow.js";
import { sharesOf, stretchesOf } from "./timeline.js";
import { lastedFor } from "./time.js";

const WEEK_DAYS = 7;
/** Today reads as a busy day past half again the usual one. */
const BUSY_DAY = 1.5;

/** Where a landing's time went: Claude's (building and landing), the user's, and someone else's with the stops. */
export interface ChipShare {
  claude: number;
  you: number;
  other: number;
}

export interface LandedDay {
  /** The day's midnight, on the laptop's clock. */
  from: number;
  today: boolean;
  landings: DoneTask[];
}

/** The week's landings, a column per day from six days ago to today, each column's landings in the order they landed. */
export function landedDays(done: readonly DoneTask[], now: number): LandedDay[] {
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  const landed = done.filter((task) => task.ended === "landed").sort((a, b) => a.end - b.end);
  return Array.from({ length: WEEK_DAYS }, (_, index) => {
    const day = new Date(midnight);
    day.setDate(day.getDate() - (WEEK_DAYS - 1 - index));
    const from = day.getTime();
    const next = new Date(day);
    next.setDate(next.getDate() + 1);
    return { from, today: index === WEEK_DAYS - 1, landings: landed.filter((task) => task.end >= from && task.end < next.getTime()) };
  });
}

/** Where a landing's time went, as shares of it. */
export function chipOf(task: DoneTask): ChipShare {
  const shares = sharesOf([stretchesOf(task.phases, task.end)]);
  return { claude: shares.claude, you: shares.you, other: shares.other + shares.stop };
}

/** Where the week's landings' time went, all together. */
export function weekShare(done: readonly DoneTask[]): ChipShare {
  const shares = sharesOf(done.filter((task) => task.ended === "landed").map((task) => stretchesOf(task.phases, task.end)));
  return { claude: shares.claude, you: shares.you, other: shares.other + shares.stop };
}

/** The usual day: the week's landings over its seven days. */
export const usualDayOf = (days: readonly LandedDay[]): number => days.reduce((sum, day) => sum + day.landings.length, 0) / WEEK_DAYS;

/** Today against the usual day, in words: "2.8× the usual day", "usual 5 a day", or few when fewer than one lands a day. */
export function todayWords(today: number, usual: number): string {
  if (usual < 1) return "few land in a usual day";
  return today > usual * BUSY_DAY ? `${(today / usual).toFixed(1)}× the usual day` : `usual ${Math.round(usual)} a day`;
}

/** The median time from a task's first phase to its landing over the week; null with no landing. */
export function medianToLanding(done: readonly DoneTask[]): number | null {
  const times = done.filter((task) => task.ended === "landed" && task.phases.length > 0).map((task) => task.end - task.phases[0]!.at);
  return times.length === 0 ? null : median(times);
}

/** The last landings, newest first, with how long each took. */
export function lastLandings(done: readonly DoneTask[], count: number): (DoneTask & { took: string })[] {
  return done
    .filter((task) => task.ended === "landed")
    .sort((a, b) => b.end - a.end)
    .slice(0, count)
    .map((task) => ({ ...task, took: lastedFor(task.end - (task.phases[0]?.at ?? task.end)) }));
}
