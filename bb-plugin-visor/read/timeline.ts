// A task's time as stretches of whose move it was, cut to the week, and the week summed per project.
import type { DoneTask, Phase } from "../model/index.js";
import { partOf, timeUpTo, type FlowPart } from "./flow.js";
import { upperFirst } from "./move.js";
import { lastedFor } from "./time.js";

const HOUR_MS = 3_600_000;
const DAY_HOURS = 24;
export const DAY_MS = DAY_HOURS * HOUR_MS;
const WEEK_DAYS = 7;
const WEEK_MS = WEEK_DAYS * DAY_MS;

/** Whose move a stretch was: Claude's (building, landing), the user's, someone else's, or a stopped landing. */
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

export const WHOSE = ["claude", "you", "other", "stop"] as const satisfies readonly TapeWho[];
const NO_TIME = (): Record<TapeWho, number> => ({ claude: 0, you: 0, other: 0, stop: 0 });
const allOf = (parts: Record<TapeWho, number>) => parts.claude + parts.you + parts.other + parts.stop;

function addTo(sum: Record<TapeWho, number>, tape: readonly Stretch[]): void {
  for (const stretch of tape) sum[stretch.who] += stretch.to - stretch.from;
}

/** Each part of a time as its share of the whole; all 0 when there is none. */
export function shareOf(parts: Record<TapeWho, number>): Record<TapeWho, number> {
  const all = allOf(parts) || 1;
  return { claude: parts.claude / all, you: parts.you / all, other: parts.other / all, stop: parts.stop / all };
}

export function sharesOf(tapes: readonly (readonly Stretch[])[]): Record<TapeWho, number> {
  const sum = NO_TIME();
  for (const tape of tapes) addTo(sum, tape);
  return shareOf(sum);
}

/** What a task adds to its project's week: its phases, up to its end, or up to now while it is open. */
export interface WeekTask {
  threadId: string;
  projectId: string;
  phases: readonly Phase[];
  /** When it ended; null while it is open. */
  end: number | null;
}

export interface ProjectTime {
  projectId: string;
  done: number;
  parts: Record<TapeWho, number>;
  all: number;
}

/**
 * Each project's time in the last 7 days by whose move it was, the most time first. Only what falls in the week counts.
 * A task that landed in the week and was opened again is given twice, and counts once, as open.
 */
export function weekOf(tasks: readonly WeekTask[], now: number): ProjectTime[] {
  const since = now - WEEK_MS;
  const projects = new Map<string, { done: number; parts: Record<TapeWho, number> }>();
  const open = new Set(tasks.filter((task) => task.end === null).map((task) => task.threadId));
  for (const { threadId, projectId, phases, end } of tasks) {
    if (end !== null && open.has(threadId)) continue;
    const project = projects.get(projectId) ?? { done: 0, parts: NO_TIME() };
    projects.set(projectId, project);
    if (end !== null) project.done += 1;
    addTo(project.parts, stretchesOf(phases, end ?? now).flatMap((each) => (each.to > since ? [{ ...each, from: Math.max(each.from, since) }] : [])));
  }
  return [...projects].map(([projectId, { done, parts }]) => ({ projectId, done, parts, all: allOf(parts) })).sort((a, b) => b.all - a.all || b.done - a.done);
}

export function wholeWeek(projects: readonly ProjectTime[]): Record<TapeWho, number> {
  const sum = NO_TIME();
  for (const { parts } of projects) for (const who of WHOSE) sum[who] += parts[who];
  return sum;
}

export const WHO_SAID: Record<TapeWho, string> = { claude: "Claude worked", you: "waited on you", other: "waited on someone else", stop: "stood still" };
const MINUTE_MS = 60_000;
const PERCENT = 100;

/** A time of the week in minutes or hours, never days: the parts of one split stand side by side. */
export const hoursSaid = (ms: number): string => (ms < HOUR_MS ? lastedFor(ms) : `${Math.round(ms / HOUR_MS)} h`);

/** A share in whole percents, one too small to round as such. */
export const shareSaid = (share: number): string => (share > 0 && Math.round(share * PERCENT) === 0 ? "under 1%" : `${Math.round(share * PERCENT)}%`);

/** A split in words, each part of a minute or more: "Claude worked 42 h, waited on you 67 h". */
export const splitSaid = (parts: Record<TapeWho, number>): string =>
  upperFirst(WHOSE.filter((who) => parts[who] >= MINUTE_MS).map((who) => `${WHO_SAID[who]} ${hoursSaid(parts[who])}`).join(", "));

/** A done task's facts, in one line: its steps, how long it took, its time on the user, its end. */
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
