// The sidebar's groups of threads, by each task's move.
import type { Deferral, Task } from "../model/index.js";
import { allMerged, HELD, isDeferredHold, startsTask, type Move, type MoveGroup } from "./move.js";

/** How far back Done reaches: a task closed within the last seven days. Older ones stay in bb's own archive. */
export const DONE_REACH_MS = 7 * 24 * 60 * 60 * 1000;

type ListedThread = {
  id: string;
  parentThreadId: string | null;
  archivedAt?: number | null;
  originPluginId?: string | null;
  titleFallback?: string | null;
  status?: string;
};

/** The id of bb's automations plugin, which bb stamps on each thread an automation's run starts. */
export const AUTOMATIONS_PLUGIN = "automations";
/** Whether bb's automations started this thread as one of their runs. */
export const isAutomationRun = (thread: { originPluginId?: string | null }) => thread.originPluginId === AUTOMATIONS_PLUGIN;
/** A thread drawn at the list's top level: not the chief, and started by the user or by the chief. */
const topLevelOf = (thread: ListedThread, chiefId: string | null) =>
  thread.id !== chiefId && (thread.parentThreadId === null || thread.parentThreadId === chiefId);
/** A top-level thread closed at or after `closedSince`: Done draws it when it holds a task. */
export const closedInReach = (thread: ListedThread, chiefId: string | null, closedSince: number) =>
  topLevelOf(thread, chiefId) && Boolean(thread.archivedAt) && (thread.archivedAt ?? 0) >= closedSince;

/**
 * The moment a task became done, in ms: the latest moment it came to rest, as a task can outlive each signal (a step
 * after its landing or merge, a reply, a close days later). Its signals: a landing's own time; a merged pull request's
 * read that first saw it merged, as a merged pull request is never read again; a finished mechanic task's report; the
 * task's last change of phase; and its close. A step records no time it was done: the last one done shows as a change
 * of phase or as the close it brings. A task's first phase is no change: a task stored before phases gets its first
 * one at its next write, whenever that is. Null when no signal holds.
 */
export function doneAt(task: Task, thread: ListedThread): number | null {
  const reads = task.opened.map((pull) => pull.readAt);
  const merged = allMerged(task) && reads.every((at) => at !== null) ? (reads as number[]) : [];
  const signals = [
    task.land?.state === "landed" ? task.land.at : null,
    ...merged,
    task.finished?.at ?? null,
    task.phases.length > 1 ? task.phases.at(-1)!.at : null,
    thread.archivedAt ?? null,
  ].filter((at): at is number => Boolean(at));
  return signals.length > 0 ? Math.max(...signals) : null;
}

/** Newest done first; a task with no recorded moment after every task that has one. */
function newestDoneFirst<Row extends { thread: ListedThread; task: Task | undefined }>(rows: readonly Row[]): Row[] {
  const moment = (row: Row) => doneAt(row.task!, row.thread) ?? Number.NEGATIVE_INFINITY;
  return [...rows].sort((a, b) => (moment(a) === moment(b) ? 0 : moment(b) - moment(a)));
}

/**
 * Whether a deferral is outgrown: its task changed phase after the user set it aside (a new ask of theirs, a build, a
 * landing), so what the user set aside is no longer what the task does.
 */
export const deferralOutgrown = (deferral: Deferral, task: Task | null): boolean =>
  deferral.at !== null && task !== null && (task.phases.at(-1)?.at ?? 0) > deferral.at;

/** The threads set aside, and the moment the list reads them at: a thread is set aside until its date passes. */
export interface Aside {
  deferrals: Readonly<Record<string, Deferral>>;
  now: number;
}
const NONE_ASIDE: Aside = { deferrals: {}, now: 0 };

/** When a thread comes back, 0 when it is not set aside: a helper comes back with the thread that started it. */
export function asideUntil(thread: { id: string; parentThreadId: string | null }, { deferrals }: Aside): number {
  const until = (threadId: string | null) => (threadId === null ? 0 : (deferrals[threadId]?.until ?? 0));
  return Math.max(until(thread.id), until(thread.parentThreadId));
}

/** Whether the user set the task aside until their word: put off, or paused with nothing on it that asks them. */
const isPutAside = ({ task, move }: { task: Task | undefined; move: Move }): boolean => (isDeferredHold(task?.hold) && move.group !== "working") || (Boolean(task?.hold) && move.text === HELD);

/** Whether a thread is set aside at `now`. */
export const isAside = (thread: { id: string; parentThreadId: string | null }, aside: Aside): boolean => asideUntil(thread, aside) > aside.now;

/**
 * The sidebar's groups. A task is a thread with a task record, of its own or a child of the chief: it goes in On you,
 * Working, Waiting or Done by its move. A thread started with /run-task whose record has not come yet (startsTask) goes in
 * Working as a task that starts. Any other thread with no task record (a routine, a one-off session, a starting thread
 * that a card of bb's own holds, which the chief's queue takes only from a task) goes in Other threads, below the
 * tasks. Any other child is a helper, drawn under the thread that started it, or in On you when the chief's queue holds it.
 *
 * An archived thread is a closed task when it holds a task record: it goes in Done with the open tasks
 * that rest, once closed at or after `closedSince`. Done lists them by when each became done (doneAt),
 * newest first. An archived thread with no task record, an archived helper, and a task closed before
 * then are not drawn.
 *
 * An open top-level thread set aside until a date after `aside.now` goes in Deferred, soonest back first, and in no
 * other group; once its date passes it goes back to its own. A task the user deferred until their word goes there too,
 * once its session rests, and so does one they paused, after the dated ones, longest deferred first.
 *
 * A run of bb's automations shows only while it asks the user something: in On you when its task asks, in Other
 * threads while a card of bb's own waits in a run with no task, and in no group otherwise.
 */
export function sidebarGroupsOf<
  Row extends { thread: ListedThread; task: Task | undefined; move: Move },
>(rows: readonly Row[], chiefId: string | null, closedSince = 0, aside: Aside = NONE_ASIDE) {
  const topLevel = (row: Row) => topLevelOf(row.thread, chiefId);
  const asks = (row: Row) => row.move.group === "needs-you" && (!row.thread.archivedAt || (row.move.nobody !== undefined && closedInReach(row.thread, chiefId, closedSince)));
  const drawn = rows.filter((row) => !isAutomationRun(row.thread) || asks(row));
  const opened = drawn.filter((row) => !row.thread.archivedAt);
  const dated = opened
    .filter((row) => topLevel(row) && isAside(row.thread, aside))
    .sort((a, b) => asideUntil(a.thread, aside) - asideUntil(b.thread, aside));
  const held = opened
    .filter((row) => topLevel(row) && !dated.includes(row) && isPutAside(row))
    .sort((a, b) => (a.task?.hold?.at ?? 0) - (b.task?.hold?.at ?? 0));
  const deferred = [...dated, ...held];
  const open = opened.filter((row) => !deferred.includes(row));
  const isTask = (row: Row) => Boolean(row.task) || (startsTask(row.thread) && row.move.group === "working");
  const tasks = open.filter((row) => topLevel(row) && isTask(row));
  const by = (group: MoveGroup) => tasks.filter((row) => row.move.group === group);
  // A thread closed in bb before its finished work landed asks the user, and is not done.
  const closed = drawn.filter((row) => row.task && closedInReach(row.thread, chiefId, closedSince));
  return {
    tasks,
    onYou: [...by("needs-you"), ...closed.filter(asks)],
    working: by("working"),
    waiting: by("waiting"),
    done: newestDoneFirst([...by("resting"), ...closed.filter((row) => !asks(row))]),
    other: open.filter((row) => topLevel(row) && !isTask(row)),
    deferred,
    helpers: open.filter((row) => row.thread.id !== chiefId && !topLevel(row)),
  };
}
