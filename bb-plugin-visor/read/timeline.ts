// The Overview's timeline of the last 7 days, as a tape deck: each task's phases as a tape of whose move it was, on one
// time scale whose last 24 hours take most of the width; the done tasks packed in lanes per project; and the mark where
// an open task passes its project's usual time to landing (flow's median, read/flow.ts).
import type { DoneTask, Phase } from "../model/index.js";
import { partOf, timeUpTo, type FlowPart } from "./flow.js";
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

/** A task's phases as stretches up to `end` (now for an open task), two of the same move in a row as one. Held time is no one's move, so it is a gap. */
export function stretchesOf(phases: readonly Phase[], end: number): Stretch[] {
  const out: Stretch[] = [];
  for (const [index, entry] of phases.entries()) {
    if (entry.phase === "landed" || entry.held) continue;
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

/** A wait longer than this is drawn thin on an open task's tape: our choice (2027-01-01), so a night on the user keeps its full bar. */
const LONG_WAIT_HOURS = 12;
const isLongWait = ({ from, to, who }: Stretch): boolean => (who === "you" || who === "other") && to - from > LONG_WAIT_HOURS * HOUR_MS;

export interface Span {
  x0: number;
  x1: number;
  who: TapeWho;
  /** Whether it is a long wait, which an open task's tape draws as a thin line. */
  long: boolean;
}

/** A tape's stretches in pixels: one narrower than `least` joins the one it follows with no gap, so a wait broken by minutes of work is one wait. Time on hold stays a gap. */
export function spansOf(stretches: readonly Stretch[], x: (at: number) => number, least: number): Span[] {
  const out: (Stretch & { x0: number; x1: number })[] = [];
  for (const stretch of stretches) {
    const x0 = x(stretch.from);
    const x1 = x(stretch.to);
    if (x1 <= x0) continue;
    const last = out.at(-1);
    if (last && last.x1 === x0 && (x1 - x0 < least || last.who === stretch.who)) Object.assign(last, { x1, to: stretch.to });
    else out.push({ ...stretch, x0, x1 });
  }
  return out.map((each) => ({ x0: each.x0, x1: each.x1, who: each.who, long: isLongWait(each) }));
}

/** A done task's tape: its spans from its start, and its end where it landed or closed, past its last span when it ended from a hold. It is at least `least` wide. */
export function doneTapeOf({ phases, end }: Pick<DoneTask, "phases" | "end">, x: (at: number) => number, least: number): { spans: Span[]; x0: number; endX: number } {
  const spans = spansOf(stretchesOf(phases, end), x, 1);
  const x0 = spans[0]?.x0 ?? x(end);
  return { spans, x0, endX: Math.max(x0 + least, x(end)) };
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

/** When an open task passed its project's usual time to landing, its time on hold left out; null before then, and where the project has no usual time. */
export function lateFrom(stretches: readonly Stretch[], usual: number | null): number | null {
  if (usual === null || usual <= 0) return null;
  let left = usual;
  for (const { from, to } of stretches) {
    if (to - from > left) return from + left;
    left -= to - from;
  }
  return null;
}

/** The night hours shaded on the tape: 23:00 to 07:00, on the laptop's clock. */
const NIGHT_FROM = 23;
const NIGHT_HOURS = 8;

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

export function sharesOf(tapes: readonly (readonly Stretch[])[]): Record<TapeWho, number> {
  const sum: Record<TapeWho, number> = { claude: 0, you: 0, other: 0, stop: 0 };
  for (const tape of tapes) for (const stretch of tape) sum[stretch.who] += stretch.to - stretch.from;
  const all = Object.values(sum).reduce((a, b) => a + b, 0) || 1;
  return { claude: sum.claude / all, you: sum.you / all, other: sum.other / all, stop: sum.stop / all };
}

/**
 * The week's ended tasks, and whose move the time of all its tasks was. Only what falls in the last 7 days counts. A
 * task that landed in the week and was opened again is in both lists, and counts once, as open.
 */
export function weekOf(done: readonly DoneTask[], open: readonly { threadId: string; phases: readonly Phase[] }[], now: number): { ended: DoneTask[]; shares: Record<TapeWho, number> } {
  const since = now - WEEK_MS;
  const openIds = new Set(open.map((task) => task.threadId));
  const ended = done.filter((task) => !openIds.has(task.threadId));
  const tapes = [...ended.map((task) => stretchesOf(task.phases, task.end)), ...open.map((task) => stretchesOf(task.phases, now))];
  return { ended, shares: sharesOf(tapes.map((tape) => tape.filter((each) => each.to > since).map((each) => ({ ...each, from: Math.max(each.from, since) })))) };
}

/** A done task's facts, as a pointer over its tape and the list of ended tasks show them: its steps, how long it took, its time on the user, its end. */
export function factsOf(task: DoneTask, now: number): string {
  const onYou = stretchesOf(task.phases, task.end).filter((stretch) => stretch.who === "you").reduce((sum, stretch) => sum + stretch.to - stretch.from, 0);
  const ended = task.ended === "closed" ? "closed" : task.how === "main" ? "landed on main" : "merged";
  return [`${task.steps} ${task.steps === 1 ? "step" : "steps"}`, `took ${lastedFor(timeUpTo(task.phases, task.end))}`, `${lastedFor(onYou)} on you`, `${ended} ${lastedFor(now - task.end)} ago`].join(" · ");
}

/** How long a landed task took, and how much of it waited on the user, its time on hold left out; null for a task with no landing in its phases. */
export function tookSaid(phases: readonly Phase[]): string | null {
  const end = [...phases].reverse().find((each) => each.phase === "landed")?.at;
  if (end === undefined) return null;
  const onYou = stretchesOf(phases, end).filter((stretch) => stretch.who === "you").reduce((sum, stretch) => sum + stretch.to - stretch.from, 0);
  return `It took ${lastedFor(timeUpTo(phases, end))}${onYou > 0 ? `, ${lastedFor(onYou)} of them waiting on you` : ""}`;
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
