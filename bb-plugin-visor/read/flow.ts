// Where a task's time goes, from start to landing: the phase a task is in, read from the task alone, and each
// project's landed tasks summed into its parts, with the waits for the machine's heavy-suite slot cut out of
// the phase they fell in.
import type { Phase, SlotWait, Task } from "../model/index.js";
import { asksOf } from "./asks.js";
import { hasLanded, moveOf, MoveFact, Nobody } from "./move.js";
import { partsLeft } from "./split.js";

/**
 * The phase a task is in: landed, landing, a stopped landing, waiting on the user (an ask of theirs open on it, or a
 * rest on their word), or else building. A hold is no phase: its time is marked on the phase it fell in (withHeld).
 */
export function phaseOf(task: Task): Phase["phase"] {
  if (hasLanded(task)) return "landed";
  if (task.land?.state === "landing") return "landing";
  if (task.land?.state === "blocked" || task.land?.state === "stopped") return "stop";
  return waitsOnUser(task) ? "user" : "building";
}

function waitsOnUser(task: Task): boolean {
  if (asksOf(task).length > 0) return true;
  const { group, fact, nobody } = moveOf(task, { working: false, pending: false });
  return fact === MoveFact.rests && group === "needs-you" && !nobody;
}

/**
 * Whether a task that builds waits on someone else, by its own record: its move at rest is a wait (a review, checks,
 * another task, a ticket, a colleague), as every surface reads it (read/move.ts, moveOf). A held task waits on a word,
 * which is no one else's work. While a part of a swarm is out the swarm is at work, whatever its lead's own step waits on.
 */
export function waitsOnOthers(task: Task): boolean {
  if (partsLeft(task).length > 0) return false;
  const { group, nobody } = moveOf(task, { working: false, pending: false });
  // A wait nobody ends asks the user, and its time is still no work of Claude's nor of theirs.
  return !task.hold && (group === "waiting" || (nobody !== undefined && nobody !== Nobody.closedPull));
}

/** The same entry from another moment, with no mark of a hold. */
const phaseFrom = ({ phase, on }: Phase, at: number): Phase => (on ? { phase, at, on } : { phase, at });

/**
 * The task with the time since its hold began marked as held, but for a landing. A record written before the mark was
 * kept has the hold's time as a phase of its own, so every read goes through here (domains/tasks/store.ts, readTask).
 */
export function withHeld(task: Task): Task {
  const { hold, phases } = task;
  if (!hold || hold.saved) return task;
  const before = phases.filter((each) => each.at < hold.at);
  const since = phases.slice(before.length).map((each): Phase => (each.phase === "landed" ? each : { ...each, held: true }));
  const under = before.at(-1);
  const starts = under && !under.held && under.phase !== "landed" && !(since[0]?.at === hold.at && since[0].held);
  if (!starts && since.every((each, index) => each.held === phases[before.length + index]!.held)) return task;
  return { ...task, phases: [...before, ...(starts ? [{ ...phaseFrom(under, hold.at), held: true as const }] : []), ...since] };
}

const samePhase = (a: Phase, b: Phase) => a.phase === b.phase && a.on === b.on;

/**
 * The phases of a task set aside until a date, its time on the user or on a stopped landing from `from` marked as held:
 * its session works on while it is aside, and that time counts. The mark ends at its next phase, or at `back`, when the
 * task came back from its deferral with none; a hold within it, and that hold's end, change no phase.
 */
export function withAside(phases: readonly Phase[], from: number, back: number | null): Phase[] {
  const before = phases.filter((each) => each.at <= from);
  const under = before.at(-1);
  if (!under || (under.phase !== "user" && under.phase !== "stop")) return [...phases];
  const since = phases.slice(before.length);
  const next = since.findIndex((each) => !samePhase(each, under));
  const aside = (next < 0 ? since : since.slice(0, next)).map((each): Phase => ({ ...each, held: true }));
  const starts: Phase[] = under.held ? [] : [{ ...phaseFrom(under, from), held: true }];
  const returns = next < 0 && back !== null ? [phaseFrom(under, back)] : [];
  return [...before, ...starts, ...aside, ...returns, ...(next < 0 ? [] : since.slice(next))];
}

/** The entry that began the phase a task is in, past any hold: a hold, and its end, change no phase. */
export function phaseUnderWay(phases: readonly Phase[]): Phase | undefined {
  const counted = phases.filter((each) => !each.held);
  return counted.filter((each, index) => index === 0 || !samePhase(each, counted[index - 1]!)).at(-1);
}

/** The time a task took up to `end`, with no time on hold nor between a landing and its reopening; 0 with no phase. */
export function timeUpTo(phases: readonly Phase[], end: number): number {
  return phases.reduce((sum, each, index) => (each.held || each.phase === "landed" ? sum : sum + Math.max(0, Math.min(phases[index + 1]?.at ?? end, end) - each.at)), 0);
}

/**
 * The task with its phase appended when the phase, or its mark of a wait on others, changed, at a time. A task saved for
 * later has not started: its first phase comes when the user takes it up, so its time to landing counts from there. A held task
 * keeps its held entry, whatever moves in it, until it lands or its hold ends.
 */
export function withPhase(given: Task, at: number): Task {
  if (given.hold?.saved) return given;
  const task = withHeld(given);
  const phase = phaseOf(task);
  const held = Boolean(task.hold) && phase !== "landed";
  const last = task.phases.at(-1);
  if (held && last?.held) return task;
  const next = phaseFrom({ phase, at, on: phase === "building" && waitsOnOthers(task) ? "others" : undefined }, at);
  if (last && !last.held && !held && samePhase(last, next)) return task;
  return { ...task, phases: [...task.phases, held ? { ...next, held: true } : next] };
}

/** How far back the measure reads: the tasks that landed in this window. */
export const FLOW_WINDOW_MS = 14 * 24 * 60 * 60_000;

export const FLOW_PARTS = ["building", "user", "others", "slot", "landing", "stops"] as const;
export type FlowPart = (typeof FLOW_PARTS)[number];

/** The part each phase's time counts toward; the landed phase ends the measure. */
const PART_OF: Record<Exclude<Phase["phase"], "landed">, FlowPart> = { building: "building", user: "user", landing: "landing", stop: "stops" };

/** The part an entry's time counts toward: a building entry marked on others is a wait on someone else. */
export const partOf = (entry: Omit<Phase, "phase"> & { phase: Exclude<Phase["phase"], "landed"> }): FlowPart => (entry.on === "others" ? "others" : PART_OF[entry.phase]);

/** One project's landed tasks over the window: how many, the time each part took in all, and the median of the time to landing, on hold left out. */
export interface ProjectFlow {
  projectId: string;
  tasks: number;
  parts: Record<FlowPart, number>;
  median: number;
}

/** The thread a slot wait's folder belongs to: a task's worktree path holds its thread id. */
const THREAD_IN_FOLDER = /\/(thr_[a-z0-9]+)(?:-\d+)?(?:\/|$)/;

const overlap = (from: number, to: number, wait: SlotWait) => Math.max(0, Math.min(to, wait.got) - Math.max(from, wait.start));

/** A median splits the values into two halves: an odd count has one middle value, an even count the mean of two. */
const HALVES = 2;
export const median = (values: readonly number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / HALVES);
  return sorted.length % HALVES === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / HALVES;
};

export function flowOf(tasks: readonly { threadId: string; projectId: string; phases: readonly Phase[] }[], waits: readonly SlotWait[], now: number): ProjectFlow[] {
  const byProject = new Map<string, { parts: Record<FlowPart, number>; totals: number[] }>();
  for (const { threadId, projectId, phases } of tasks) {
    const landed = [...phases].reverse().find((each) => each.phase === "landed");
    if (!landed || landed.at < now - FLOW_WINDOW_MS || phases[0] === landed) continue;
    const own = waits.filter((wait) => wait.folder.match(THREAD_IN_FOLDER)?.[1] === threadId);
    const flow = byProject.get(projectId) ?? { parts: { building: 0, user: 0, others: 0, slot: 0, landing: 0, stops: 0 }, totals: [] };
    const upTo = phases.indexOf(landed);
    for (const [index, entry] of phases.slice(0, upTo).entries()) {
      const { phase, at } = entry;
      if (phase === "landed" || entry.held) continue;
      const end = phases[index + 1]!.at;
      const slot = own.reduce((sum, wait) => sum + overlap(at, end, wait), 0);
      flow.parts[partOf({ ...entry, phase })] += end - at - slot;
      flow.parts.slot += slot;
    }
    flow.totals.push(timeUpTo(phases, landed.at));
    byProject.set(projectId, flow);
  }
  return [...byProject].map(([projectId, { parts, totals }]) => ({ projectId, tasks: totals.length, parts, median: median(totals) }));
}
