// The Overview's timeline of the last 7 days, as a tape deck: each task's phases as a tape of whose move it was, on one
// time scale whose last 24 hours take most of the width; the done tasks packed in lanes per project; and the mark where
// an open task passes its project's usual start-to-landing time (flow's median, read/flow.ts).
import type { DoneTask, Phase } from "../model/index.js";
import { partOf, type FlowPart } from "./flow.js";
import { lastedFor } from "./time.js";

const HOUR_MS = 3_600_000;
const DAY_HOURS = 24;
export const DAY_MS = DAY_HOURS * HOUR_MS;
const WEEK_DAYS = 7;
export const WEEK_MS = WEEK_DAYS * DAY_MS;
/** The last 24 hours take this share of the width: most tasks of a day start and land within it. */
export const RECENT_SHARE = 0.6;

/** Whose move a stretch of a tape was: Claude's (building, landing), the user's, someone else's, or a stopped landing. */
export type TapeWho = "claude" | "you" | "other" | "stop";
const WHO: Record<Exclude<FlowPart, "slot">, TapeWho> = { building: "claude", user: "you", others: "other", landing: "claude", stops: "stop" };

export interface Stretch {
  from: number;
  to: number;
  who: TapeWho;
}

/** A task's phases as stretches up to `end` (now for an open task), two of the same move in a row as one. */
export function stretchesOf(phases: readonly Phase[], end: number): Stretch[] {
  const out: Stretch[] = [];
  for (const [index, entry] of phases.entries()) {
    if (entry.phase === "landed") continue;
    const to = Math.min(phases[index + 1]?.at ?? end, end);
    if (to <= entry.at) continue;
    const who = WHO[partOf({ ...entry, phase: entry.phase }) as Exclude<FlowPart, "slot">];
    const last = out.at(-1);
    if (last && last.who === who && last.to === entry.at) last.to = to;
    else out.push({ from: entry.at, to, who });
  }
  return out;
}

/** Where a moment stands across a width: the last 24 hours take RECENT_SHARE of it, the six days before them the rest. */
export function timeScale(width: number, now: number): (at: number) => number {
  const recent = width * RECENT_SHARE;
  const older = width - recent;
  return (at) => {
    const age = now - at;
    if (age <= 0) return width;
    if (age <= DAY_MS) return width - (age / DAY_MS) * recent;
    return Math.max(0, older - ((age - DAY_MS) / (WEEK_MS - DAY_MS)) * older);
  };
}

export interface Span {
  x0: number;
  x1: number;
  who: TapeWho;
}

/** A tape's stretches in pixels: one narrower than `least`, or of the same move as the one before, joins that one. */
export function spansOf(stretches: readonly Stretch[], x: (at: number) => number, least: number): Span[] {
  const out: Span[] = [];
  for (const stretch of stretches) {
    const x0 = x(stretch.from);
    const x1 = x(stretch.to);
    if (x1 <= x0) continue;
    const last = out.at(-1);
    if (last && (x1 - x0 < least || last.who === stretch.who)) last.x1 = x1;
    else out.push({ x0, x1, who: stretch.who });
  }
  return out;
}

/** Each item in the first lane where it starts `gap` past the end of the lane's last item, and how many lanes it took. */
export function packed<Item extends { x0: number; x1: number }>(items: readonly Item[], gap: number): { lanes: number; placed: (Item & { lane: number })[] } {
  const ends: number[] = [];
  const placed = [...items]
    .sort((a, b) => a.x0 - b.x0)
    .map((item) => {
      let lane = ends.findIndex((end) => end + gap <= item.x0);
      if (lane < 0) lane = ends.push(0) - 1;
      ends[lane] = item.x1;
      return { ...item, lane };
    });
  return { lanes: ends.length, placed };
}

/** Where an open task passes its project's usual start-to-landing time, and how many times it is now; null before then. */
export function lateOf(start: number, now: number, usual: number | null): { from: number; times: number } | null {
  if (usual === null || usual <= 0 || now - start <= usual) return null;
  return { from: start + usual, times: (now - start) / usual };
}

/** The night hours shaded on the tape: 23:00 to 07:00, on the laptop's clock. */
const NIGHT_FROM = 23;
const NIGHT_HOURS = 8;

/** Each night between two moments, cut to them. */
export function nightsOf(from: number, to: number): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  const day = new Date(from);
  day.setHours(0, 0, 0, 0);
  for (let midnight = day.getTime() - DAY_MS; midnight < to; midnight += DAY_MS) {
    const start = new Date(midnight);
    start.setHours(NIGHT_FROM);
    const a = Math.max(start.getTime(), from);
    const b = Math.min(start.getTime() + NIGHT_HOURS * HOUR_MS, to);
    if (b > a) out.push({ from: a, to: b });
  }
  return out;
}

/** The share of all the tapes' time each move took. */
export function sharesOf(tapes: readonly (readonly Stretch[])[]): Record<TapeWho, number> {
  const sum: Record<TapeWho, number> = { claude: 0, you: 0, other: 0, stop: 0 };
  for (const tape of tapes) for (const stretch of tape) sum[stretch.who] += stretch.to - stretch.from;
  const all = Object.values(sum).reduce((a, b) => a + b, 0) || 1;
  return { claude: sum.claude / all, you: sum.you / all, other: sum.other / all, stop: sum.stop / all };
}

/** A done task's facts, as a pointer over its tape shows them: its steps, how long it took, its time on the user, its end. */
export function factsOf(task: DoneTask, now: number): string {
  const start = task.phases[0]?.at ?? task.end;
  const onYou = stretchesOf(task.phases, task.end).filter((stretch) => stretch.who === "you").reduce((sum, stretch) => sum + stretch.to - stretch.from, 0);
  const ended = task.ended === "closed" ? "closed" : task.how === "main" ? "landed on main" : "merged";
  return [`${task.steps} ${task.steps === 1 ? "step" : "steps"}`, `took ${lastedFor(task.end - start)}`, `${lastedFor(onYou)} on you`, `${ended} ${lastedFor(now - task.end)} ago`].join(" · ");
}

/** How long a landed task took, and how much of it waited on the user; null for a task with no landing in its phases. */
export function tookSaid(phases: readonly Phase[]): string | null {
  const start = phases[0]?.at;
  const end = [...phases].reverse().find((each) => each.phase === "landed")?.at;
  if (start === undefined || end === undefined) return null;
  const onYou = stretchesOf(phases, end).filter((stretch) => stretch.who === "you").reduce((sum, stretch) => sum + stretch.to - stretch.from, 0);
  return `It took ${lastedFor(end - start)}${onYou > 0 ? `, ${lastedFor(onYou)} of them waiting on you` : ""}`;
}

/** An hour on the axis as a clock writes it: two digits, 09:00. */
const CLOCK_DIGITS = 2;

/** The ticks of the axis: each day's start over the six older days, then every few hours of the last 24. */
export function ticksOf(now: number, everyHours: number): { at: number; label: string; day: boolean }[] {
  const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const ticks: { at: number; label: string; day: boolean }[] = [];
  const first = new Date(now - WEEK_MS);
  first.setHours(0, 0, 0, 0);
  for (let at = first.getTime() + DAY_MS; at < now - DAY_MS; at += DAY_MS) ticks.push({ at, label: DAYS[new Date(at).getDay()]!, day: true });
  const hour = new Date(now - DAY_MS);
  hour.setMinutes(0, 0, 0);
  for (let at = hour.getTime() + HOUR_MS; at < now - HOUR_MS; at += HOUR_MS) {
    const date = new Date(at);
    if (date.getHours() % everyHours !== 0) continue;
    ticks.push({ at, label: date.getHours() === 0 ? DAYS[date.getDay()]! : `${String(date.getHours()).padStart(CLOCK_DIGITS, "0")}:00`, day: date.getHours() === 0 });
  }
  return ticks;
}
