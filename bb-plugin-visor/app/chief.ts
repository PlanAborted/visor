// What the app knows of the chief: its thread, and each task's row, which
// the queue of what waits on the user (read/queue.ts) orders.
import { titleKeysOf } from "../read/tickets";
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import {
  experimental_useSidebarThreads as useSidebarThreads,
  useRpc,
  type PluginSidebarThread,
} from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import { CHIEF_CHANGED, REVIEWS_CHANGED, SLACK_CHANGED, TASKS_CHANGED, type ChiefState, type ListedReview, type SlackTalkRow, type Task, type TaskSlotWait, type TurnWait } from "../model";
import { closedUnlanded, moveOf, threadStateOf, type Move, type ThreadState } from "../read/move";
import { openMove, openState, queueOf, saidOf, type Queued } from "../read/queue";
import { besideOf, isBeside, type Beside, type Waits } from "../read/beside";
import { heldByYou, type RowSaid } from "../read/row";
import { longNowOf } from "../read/now";
import { heldByAsk, whyFirst, whyFirstText, withBeside } from "../read/order";
import { closedInReach, DONE_REACH_MS, isAside } from "../read/sidebar";
import { createOneCache, type ChiefCache, type OneCache } from "./cache";
import { slotWaitOf, useAllTasks, useDeferrals, useMinute, useNows, usePeople, useRanks, useSlotWaits, useThreadState, useTurnWaits } from "./data";
import { useLive } from "./live";
import { outage } from "./outage";
import { useSettling } from "./settling";

let chiefCache: ChiefCache | null = null;

/** The window's one copy of the chief's state, made on the first read. */
function chiefCacheOver(rpc: ReturnType<typeof useRpc<typeof rpcContract>>): ChiefCache {
  chiefCache ??= createOneCache(() => outage.read(() => rpc.call("chief_get", null)));
  return chiefCache;
}

/** The chief's state, from the window's one copy: a probe that mounts knows the chief's thread at once once it was read. */
export function useChief(): ChiefState | null {
  const cache = chiefCacheOver(useRpc<typeof rpcContract>());
  const chief = useSyncExternalStore(cache.subscribe, cache.get);
  useEffect(() => cache.read(), [cache]);
  useLive([CHIEF_CHANGED], cache.changed);
  return chief;
}

export function useIsChief(threadId: string): boolean {
  return useChief()?.threadId === threadId;
}

/** Where a task stands as its row in the task list says it (saidOf), for the task's page and the chief's messages; null until the task is read. */
export function useRowSaid(threadId: string, task: Task | null | undefined): RowSaid | null {
  const state = useThreadState(threadId);
  const chief = useChief();
  const { people } = usePeople();
  const { threads } = useSidebarThreads(LIFECYCLES);
  const thread = threads.find((each) => each.id === threadId);
  const now = useMinute();
  const live = useNows(thread?.status === "active" && task ? [threadId] : [], now)[threadId];
  const ask = useHeldBy(threadId);
  return useMemo(() => {
    if (!task || !thread) return null;
    if (ask) return heldByYou(titleKeysOf(ask.thread.displayTitle, ask.task?.keys ?? []).rest);
    // The list reads a send-on from the chief's queue, so its row is read with none in the state.
    const move = longNowOf(openMove(task, threadId, { ...state, sent: undefined }, chief), task, live, now);
    return saidOf({ thread, task, move, people, turn: state.turn }, chief);
  }, [threadId, thread, task, state, chief, people, live, now, ask]);
}

/** The open threads and the archived ones: a closed task is an archived thread. */
export const LIFECYCLES = { experimental_lifecycles: ["active", "archived"] } as const;

export interface TaskRow {
  thread: PluginSidebarThread;
  task: Task | undefined;
  move: Move;
  /** What holds its session's next turn, for the words of its row. */
  turn: ThreadState["turn"];
  /** Whether an ask that its session's work hides stays in view (openState). */
  open: ThreadState["open"];
}

/** What the server says of who waits, beside bb's own state of each thread. */
export interface RowWaits {
  slots: ReadonlyMap<string, TaskSlotWait>;
  turns: ReadonlyMap<string, TurnWait>;
  /** The threads that came to rest a moment ago (settling.ts). */
  settling: ReadonlySet<string>;
  /** The chief's state, which says what it was handed: an ask it has stays in view while its session works. */
  chief: ChiefState | null;
}

export type QueueItem = Queued<TaskRow>;
export type WaitsEntry = Waits<TaskRow>;

export function rowOf(thread: PluginSidebarThread, task: Task | undefined, { slots, turns, settling, chief }: RowWaits): TaskRow {
  const state = openState(task, thread.id, threadStateOf(thread, thread.isArchived, slotWaitOf(slots, thread.id), turns.get(thread.id) ?? null, settling.has(thread.id)), chief);
  return {
    thread,
    task,
    move: moveOf(task, state),
    turn: state.turn,
    open: state.open,
  };
}

/** Each visible open thread as a row, and with `closed` each closed task the list has read that still asks (closedUnlanded), once the tasks are read; a failed read is said, never drawn as threads with no task. */
export function useTaskRows({ closed = false } = {}): { rows: TaskRow[] | null; failed: string | null; retry: () => void } {
  const { threads } = useSidebarThreads(LIFECYCLES);
  const { tasks, failed, retry } = useAllTasks();
  const chief = useChief();
  const chiefId = chief?.threadId ?? null;
  const { deferrals, failed: deferralsFailed, retry: retryDeferrals } = useDeferrals();
  const now = useMinute();
  const slots = useSlotWaits().waits;
  const turns = useTurnWaits();
  const settling = useSettling(threads, (id) => tasks?.[id]);
  // A thread set aside asks nothing of the user until its date.
  const rows = useMemo(
    () =>
      tasks === null || deferrals === null
        ? null
        : threads
            .filter((thread) => !thread.isHidden && (!thread.isArchived || (closed && closedInReach(thread, chiefId, now - DONE_REACH_MS) && Boolean(tasks[thread.id] && closedUnlanded(tasks[thread.id]!)))) && !isAside(thread, { deferrals, now }))
            .map((thread) => rowOf(thread, tasks[thread.id], { slots, turns, settling, chief })),
    [threads, tasks, deferrals, now, slots, turns, settling, closed, chief, chiefId],
  );
  const retryAll = useCallback(() => {
    retry();
    retryDeferrals();
  }, [retry, retryDeferrals]);
  return { rows, failed: failed ?? deferralsFailed, retry: retryAll };
}

/** What waits on the user across tasks, in the order they take it; null until the tasks and their order are read, so a page never opens on an item that is not the first. */
export function useQueue(): QueueItem[] | null {
  const chief = useChief();
  const { rows } = useTaskRows({ closed: true });
  const { ranks, failed } = useRanks();
  const ordered = ranks !== null || failed !== null;
  return useMemo(() => (rows && ordered ? queueOf(rows, chief, ranks) : null), [rows, ordered, chief, ranks]);
}

/** The ask of the user's in another task that holds this waiting one back, as the list's row names it; null when none does. */
export function useHeldBy(threadId: string): QueueItem | null {
  const queue = useQueue();
  const { rows } = useTaskRows();
  return useMemo(() => {
    const ask = queue && rows ? heldByAsk(queue, rows).get(threadId) : undefined;
    return queue?.find((item) => item.thread.id === ask) ?? null;
  }, [queue, rows, threadId]);
}

/** The reviews, the Slack conversations and the chief's own cards as last read, and what could not be read now, each as a line says it. */
interface BesideRead {
  reviews: ListedReview[];
  talks: SlackTalkRow[];
  /** The chief's thread and its own cards; null while no read of them landed. */
  chief: Pick<ChiefState, "threadId" | "asks"> | null;
  unread: string[];
}
let besideCache: OneCache<BesideRead> | null = null;

/** The window's one copy of them, made on the first read. A part that fails keeps what it last read, and is said. */
function besideCacheOver(rpc: ReturnType<typeof useRpc<typeof rpcContract>>): OneCache<BesideRead> {
  const talksOf = async () => ((await rpc.call("slack_on", {})) ? rpc.call("slack_talks", {}) : []);
  besideCache ??= createOneCache(async () => {
    const [reviews, talks, chief] = await Promise.allSettled([outage.read(() => rpc.call("reviews_list", { refresh: false })), outage.read(talksOf), outage.read(() => rpc.call("chief_get", null))]);
    const last = besideCache?.get();
    return {
      reviews: reviews.status === "fulfilled" ? reviews.value.reviews : (last?.reviews ?? []),
      talks: talks.status === "fulfilled" ? talks.value : (last?.talks ?? []),
      chief: chief.status === "fulfilled" ? chief.value : (last?.chief ?? null),
      unread: [...(chief.status === "rejected" ? ["The chief's questions are not read"] : []), ...(reviews.status === "rejected" ? ["The reviews are not read"] : []), ...(talks.status === "rejected" ? ["Slack is not read"] : [])],
    };
  });
  return besideCache;
}

/** What waits on the user beside the tasks, with what it is read from; null until the first read. */
export function useBeside(): (BesideRead & { beside: Beside[] }) | null {
  const cache = besideCacheOver(useRpc<typeof rpcContract>());
  const read = useSyncExternalStore(cache.subscribe, cache.get);
  const { people } = usePeople();
  useEffect(() => cache.read(), [cache]);
  useLive([REVIEWS_CHANGED, SLACK_CHANGED, TASKS_CHANGED, CHIEF_CHANGED], cache.changed);
  return useMemo(() => read && { ...read, beside: besideOf(read.reviews, read.talks, people, read.chief) }, [read, people]);
}

/** All that waits on the user, in the one order: the queue of the tasks, with the chief's own cards, the reviews and the Slack conversations in their places. */
export function useWaits(): WaitsEntry[] | null {
  const queue = useQueue();
  const { rows } = useTaskRows();
  const { ranks } = useRanks();
  const beside = useBeside()?.beside;
  return useMemo(() => (queue && rows && beside ? withBeside(queue, beside, rows, ranks) : null), [queue, beside, rows, ranks]);
}

/** The task that waits on this one, by its title: a wait its session tied, or a step of its that waits. Null when none does. */
export function useBlocks(threadId: string): string | null {
  const { rows } = useTaskRows();
  const waiting = (rows ?? []).find(({ thread, task }) => thread.id !== threadId && task && [...task.waits.map((wait) => wait.on), ...task.steps.filter((step) => step.state === "waiting").map((step) => step.waitsOn)].includes(threadId));
  return waiting ? titleKeysOf(waiting.thread.displayTitle, waiting.task?.keys ?? []).rest : null;
}

/** Why this task's ask is the first of those that wait, when a reason puts it there; null when it is not first, or alone. */
export function useFirstBecause(threadId: string): string | null {
  const queue = useQueue();
  const waits = useWaits();
  const { rows } = useTaskRows();
  const { ranks } = useRanks();
  if (!rows || !queue || !waits?.[0] || isBeside(waits[0])) return null;
  if (waits[0].thread.id !== threadId) return null;
  const first = whyFirst(queue, rows, ranks);
  const nameOf = (id: string) => {
    const row = rows.find((each) => each.thread.id === id);
    return row ? titleKeysOf(row.thread.displayTitle, row.task?.keys ?? []).rest : "another task";
  };
  return first ? whyFirstText(first, nameOf) : null;
}
