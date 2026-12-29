// How long ago, and how long a span lasted, in words the panes and the task's list share: 4 min, 3 h, 2 d.

const SECOND_MS = 1000;
const MINUTE_MS = 60_000;
const HOUR_MINUTES = 60;
const DAY_HOURS = 24;
const MINUTE_SECONDS = 60;
/** Under two days a span is counted in hours. */
const HOURS_SHOWN = 48;

export function clockStep(running: boolean): number {
  return running ? SECOND_MS : MINUTE_MS;
}

/** How long before `now` a moment was, in the largest whole unit: 4 min, 3 h, 2 d. */
export function agoAt(at: number, now: number): string {
  const minutes = Math.max(0, Math.round((now - at) / MINUTE_MS));
  if (minutes < HOUR_MINUTES) return `${minutes} min`;
  const hours = Math.round(minutes / HOUR_MINUTES);
  return hours < HOURS_SHOWN ? `${hours} h` : `${Math.round(hours / DAY_HOURS)} d`;
}

export function lastedFor(ms: number): string {
  return ms < MINUTE_MS ? `${Math.max(0, Math.round(ms / SECOND_MS))} s` : agoAt(0, ms);
}

/** The same to the second within the hour, for a clock the user watches: 8 min 3 s. */
export function clockedFor(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / SECOND_MS));
  const rest = seconds % MINUTE_SECONDS;
  if (seconds < MINUTE_SECONDS) return `${seconds} s`;
  return seconds >= HOUR_MINUTES * MINUTE_SECONDS ? lastedFor(ms) : `${Math.floor(seconds / MINUTE_SECONDS)} min${rest ? ` ${rest} s` : ""}`;
}

/** The days back a weekday's name still says which day it was. */
const WEEK_DAYS = 7;
const CLOCK = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const WEEKDAY = new Intl.DateTimeFormat("en-GB", { weekday: "long" });
const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long" });
const SHORT_DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const YEAR_DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const SHORT_DAY = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" });

/** The time of a moment: "15:21". */
export const clockOf = (at: number): string => CLOCK.format(at);

/** A moment in the few characters a column holds: "15:21" today, "21 Dec" on another day. */
export const whenShort = (at: number, now: number): string => (new Date(at).toDateString() === new Date(now).toDateString() ? CLOCK : SHORT_DATE).format(at);

/** The day of a moment, short: "Tue 29 Dec". */
export const dayShort = (at: number): string => SHORT_DAY.format(at).replace(",", "");

/** When a moment was, as a line ends on it: "at 15:21" today, "on Monday" in the week before, "on 12 November" past that. */
export function whenSaid(at: number, now: number): string {
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  const then = new Date(at).setHours(0, 0, 0, 0);
  if (then === midnight) return `at ${CLOCK.format(at)}`;
  const days = Math.round((midnight - then) / (DAY_HOURS * HOUR_MINUTES * MINUTE_MS));
  return `on ${(days < WEEK_DAYS ? WEEKDAY : DATE).format(at)}`;
}

const ISO_DAY_LENGTH = "YYYY-MM-DD".length;
/** A day as a session or the chief reads it: 2026-12-26, in UTC. */
export const isoDay = (at: number): string => new Date(at).toISOString().slice(0, ISO_DAY_LENGTH);

/** A moment that is read outside this minute, whole: "24 Dec, 15:21". */
export const dateSaid = (at: number): string => `${SHORT_DATE.format(at)}, ${CLOCK.format(at)}`;

/** The same with its year: "24 Dec 2026, 15:21". */
export const yearSaid = (at: number): string => `${YEAR_DATE.format(at)}, ${CLOCK.format(at)}`;

/** A moment to come: with its year once that is another one, so a date typed with a wrong year shows. */
export const comingSaid = (at: number, now = Date.now()): string => (new Date(at).getFullYear() === new Date(now).getFullYear() ? dateSaid : yearSaid)(at);

/** The same with the hour of an earlier day, for words that name the moment by themselves: "15:21", "Monday 15:21". */
export const leftSaid = (at: number, now: number): string =>
  new Date(at).toDateString() === new Date(now).toDateString() ? clockOf(at) : `${whenSaid(at, now).replace(/^on /, "")} ${clockOf(at)}`;
