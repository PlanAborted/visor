// What the app reads and sends: each thread's task, kept current by the
// server's signal; the thread's own state; the decision record; and the user's word to a thread.
import { partsOf, type Part } from "../read/parts";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type DependencyList } from "react";
import {
  experimental_useSidebarThreads as useSidebarThreads,
  useBbNavigate,
  useRpc,
  useSdk,
} from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import { DEFERRALS_CHANGED, NOW_CHANGED, RANKS_CHANGED, RECORDS_CHANGED, SLACK_CHANGED, SLOTS_CHANGED, TASKS_CHANGED, TURNS_CHANGED, itemKey, type DecisionRecord, type Now, type Ranked, type SlackColleague, type SlackTalkRow, type Task, type TaskSlotWait, type TurnWait } from "../model";
import { moveOf, threadStateOf, type Move, type ThreadState } from "../read/move";
import { onChiefsCard } from "../read/decided";
import { PagePart, pagePath, TASK_PAGE_PATH } from "../read/page";
import { openState, sentFor } from "../read/queue";
import { clockStep } from "../read/time";
import { createDeferralsCache, createKept, createKeptReads, createRanksCache, createTaskCache, createWaitsCache, type CopyCache, type DeferralsCache, type DeferralsState, type KeptState, type RanksCache, type TaskCache, type WaitsCache, type WaitsState } from "./cache";
import { ask, type Answer, type Input, type Method } from "./ask";
import { useLastRead, useLive } from "./live";
import { outage, type Stands } from "./outage";
import { useChief, useRowSaid } from "./chief";
import { useSwarmParts } from "./swarm";
import { useSettling } from "./settling";
import { endActsWith } from "./ui/act";
import { reasonOf } from "./ui/reason.js";

type Rpc = ReturnType<typeof useRpc<typeof rpcContract>>;

interface Result {
  landedAfter: (signals: Promise<unknown>) => Promise<void>;
}
/** The copies that show what an act changed. */
const results: Result[] = [];
let signalsArrive: () => Promise<unknown> = async () => {};

/** Holds each act until this copy read what it changed. Not for a slow read, as every act would wait for it: the order is one, and the only press that shows there, a priority, closes its menu as it ends. */
export function showsResult<Copy extends Result>(rpc: Rpc, copy: Copy): Copy {
  results.push(copy);
  signalsArrive = () => rpc.call("deferrals_all", null);
  return copy;
}

/** Reads a copy the list draws while bb's connection is out, when its signals cannot arrive. */
export function readWhileOut<Copy extends { changed: () => void }>(copy: Copy): Copy {
  outage.onOut(copy.changed);
  return copy;
}

// The signals of what an act changed come on bb's socket, and its answer by HTTP, in no fixed order. A small read there and
// back gives them the time to arrive, so the reads they start are among those the act waits for.
endActsWith(() => {
  // One that fails took its time too.
  const signals = signalsArrive().catch(() => undefined);
  return Promise.all(results.map((copy) => copy.landedAfter(signals)));
});

/** Reads a thread's task again, and ends once a read that began after now did, with what bb's signals of the same moment start. */
const readSinceOver = (cache: TaskCache) => (threadId: string): Promise<void> => {
  cache.changed(threadId);
  return cache.landedAfter(signalsArrive().catch(() => undefined));
};

let taskCache: TaskCache | null = null;

function taskCacheOver(rpc: Rpc): TaskCache {
  if (taskCache === null) {
    taskCache = showsResult(rpc, createTaskCache({ one: (threadId) => outage.readSmall((signal) => ask("task_get", { threadId }, signal)), all: () => outage.tasks((signal) => ask("tasks_all", null, signal)) }));
    const cache = taskCache;
    outage.onTasksDue((returned) => (returned ? cache.returned() : cache.readAll(true)));
  }
  return taskCache;
}

function useTaskCache(): TaskCache {
  return taskCacheOver(useRpc<typeof rpcContract>());
}

/** On the return of the connection the cache reads every copy again by itself (outage.onTasksDue). */
const readByCache = () => {};
function useTaskChanges(cache: TaskCache): void {
  useLive([TASKS_CHANGED], readByCache, (payload) => cache.changed((payload as { threadId: string }).threadId));
}

/**
 * The thread's task, from the window's copy: a pane, the task's list and a tab's visibility probe that mount draw at once
 * from what the window read before, and the thread is read again in case an event was missed.
 */
export function useTask(threadId: string): Task | null | undefined {
  const cache = useTaskCache();
  // The read of every task holds the open ones: a thread the sidebar does not list as open yet is known by its own read.
  const { threads, status } = useSidebarThreads();
  const open = status === "ready" && threads.some((each) => each.id === threadId);
  const task = useSyncExternalStore(cache.subscribe, () => cache.get(threadId, !open));
  useEffect(() => {
    cache.readAll();
    cache.read(threadId);
  }, [cache, threadId]);
  useTaskChanges(cache);
  return task;
}

/**
 * Every open task by thread, and each closed one read on its own, null until the first read answers; a read that
 * fails says why, and is never read as no task.
 */
export interface AllTasks {
  tasks: Record<string, Task> | null;
  failed: string | null;
  retry: () => void;
  /** Read a closed thread's task, unless the window holds what it has or `again` (a retry). */
  readClosed: (threadId: string, again?: boolean) => void;
  failedOf: (threadId: string) => string | null;
  /** Read a thread's task again, ended once a read that began after now did (settling.ts). */
  readSince: (threadId: string) => Promise<void>;
}

export function useAllTasks(): AllTasks {
  const cache = useTaskCache();
  const tasks = useSyncExternalStore(cache.subscribe, cache.all);
  const failed = useSyncExternalStore(cache.subscribe, cache.failed);
  // A list that mounts reads every task again: a change missed while the window was away shows.
  useEffect(() => cache.readAll(true), [cache]);
  useTaskChanges(cache);
  const retry = useCallback(() => cache.readAll(true), [cache]);
  const readClosed = useCallback((threadId: string, again = false) => {
    if (again || cache.get(threadId, true) === undefined) cache.read(threadId);
  }, [cache]);
  return useMemo(() => ({ tasks, failed, retry, readClosed, failedOf: cache.failedOf, readSince: readSinceOver(cache) }), [tasks, failed, retry, readClosed, cache]);
}

export function useStands(): { stands: Stands; retry: () => void } {
  const cache = useTaskCache();
  useTaskChanges(cache);
  const stands = useSyncExternalStore(outage.subscribe, outage.get);
  const retry = useCallback(() => {
    outage.askAgain();
    cache.readAll(true);
  }, [cache]);
  return { stands, retry };
}

let slotWaitsCache: WaitsCache<TaskSlotWait> | null = null;
let turnWaitsCache: WaitsCache<TurnWait> | null = null;

function slotWaitsCacheOver(): WaitsCache<TaskSlotWait> {
  slotWaitsCache ??= readWhileOut(createWaitsCache(() => outage.readSmall((signal) => ask("slot_waits", null, signal))));
  return slotWaitsCache;
}

/** Each task that waits for a heavy-suite slot, from the window's one copy, read again when the server's read finds other waits. */
export function useSlotWaits(): WaitsState<TaskSlotWait> & { retry: () => void } {
  const cache = slotWaitsCacheOver();
  const state = useSyncExternalStore(cache.subscribe, cache.get);
  useEffect(() => cache.read(), [cache]);
  useLive([SLOTS_CHANGED], cache.changed);
  const retry = useCallback(() => cache.read(true), [cache]);
  return useMemo(() => ({ ...state, retry }), [state, retry]);
}

function turnWaitsCacheOver(): WaitsCache<TurnWait> {
  turnWaitsCache ??= createWaitsCache(() => outage.readSmall((signal) => ask("turn_waits", null, signal)));
  return turnWaitsCache;
}

/**
 * Why each open task's next turn waits, by its thread. bb pushes that a turn failed or that a message waits, and says no
 * more: the reason and the time are read again on each such push. Until they come, the row says what bb pushed.
 */
export function useTurnWaits(): ReadonlyMap<string, TurnWait> {
  const cache = turnWaitsCacheOver();
  const { threads } = useSidebarThreads();
  const held = threads
    .filter((thread) => thread.status === FAILED || thread.queuedWork === "waiting")
    .map((thread) => `${thread.id} ${thread.status} ${thread.queuedWork}`)
    .join("|");
  const { waits } = useSyncExternalStore(cache.subscribe, cache.get);
  useEffect(() => {
    if (held) cache.changed();
  }, [cache, held]);
  useLive([TURNS_CHANGED], cache.changed);
  return waits;
}
/** bb's status of a thread whose last turn failed. */
const FAILED = "error";
/** The status of a thread bb's sidebar no longer holds: none of bb's, as it works no more. */
const CLOSED = "closed";

export const slotWaitOf = (waits: ReadonlyMap<string, TaskSlotWait>, threadId: string): ThreadState["slotWait"] => {
  const wait = waits.get(threadId);
  return wait ? { holder: wait.holder, since: wait.since } : null;
};

export function useThreadState(threadId: string): ThreadState {
  const { threads, status } = useSidebarThreads();
  const thread = threads.find((each) => each.id === threadId);
  const slotWait = slotWaitOf(useSlotWaits().waits, threadId);
  const turnWait = useTurnWaits().get(threadId) ?? null;
  const tasks = useTaskCache();
  const chief = useChief();
  const sent = sentFor({ id: threadId, parentThreadId: thread?.parentThreadId ?? null }, chief);
  // The sidebar holds the threads that are not archived: one it does not hold is.
  const gone = status === "ready" && thread === undefined;
  const settling = useSettling(thread ? [thread] : gone ? [{ id: threadId, status: CLOSED, isArchived: true }] : [], (id) => tasks.get(id, true), readSinceOver(tasks)).has(threadId);
  const { working, pending, archived, background, helpers, starting, turn: held } = threadStateOf(thread, gone && !settling, null, turnWait, settling);
  const { open } = openState(tasks.get(threadId, true), threadId, { working, pending, archived }, chief);
  // The same facts keep their value, so a push that says nothing new draws nothing.
  const heldKey = JSON.stringify(held);
  const holder = slotWait?.holder;
  const since = slotWait?.since;
  return useMemo(
    () => ({ working, pending, archived, background, helpers, starting, settling, sent, open, turn: JSON.parse(heldKey) as ThreadState["turn"], slotWait: holder !== undefined && since !== undefined ? { holder, since } : null }),
    [working, pending, archived, background, helpers, starting, settling, sent, open, heldKey, holder, since],
  );
}

/** Whether the task is closed: its thread is archived, and bb refuses any message to it (409 "Thread is archived").
 * Every control that sends to the session reads this, and hides on a closed task. No thread (null) is no closed task. */
export function useTaskClosed(threadId: string | null): boolean {
  const { archived } = useThreadState(threadId ?? "");
  return threadId !== null && archived === true;
}

export function useMove(threadId: string, task: Task | null | undefined): Move {
  const state = useThreadState(threadId);
  return useMemo(() => moveOf(task, state), [task, state]);
}

export interface Config {
  openedStatus: string;
  mergedStatus: string;
}

/** A read a pane makes once, and again when what it reads changes: under way, failed with why and a retry, or its data. */
export type Read<T> = { at: "loading" } | { at: "failed"; why: string; retry: () => void } | { at: "ready"; data: T };

/**
 * Read once, and again when a value in deps changes, as useEffect does: the lint checks deps against the call
 * (.oxlintrc.json). An answer that arrives after deps changed, or after the pane closed, is dropped.
 */
export function useRead<T>(call: (signal: AbortSignal) => Promise<T>, deps: DependencyList): Read<T> {
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- deps are the caller's, checked at each call
  return useReadAgain(call, deps)[0];
}

/** The same, with the press that reads again: what was read stays in view until the new answer lands. */
export function useReadAgain<T>(call: (signal: AbortSignal) => Promise<T>, deps: DependencyList): [Read<T>, () => void] {
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- deps are the caller's, checked at each call
  const read$ = useCallback(call, deps);
  const [attempt, setAttempt] = useState(0);
  const [read, setRead] = useState<{ at: "loading" } | { at: "failed"; why: string } | { at: "ready"; data: T }>({ at: "loading" });
  useEffect(() => {
    let live = true;
    outage.read(read$, () => live).then(
      (data) => live && setRead({ at: "ready", data }),
      (cause: unknown) => live && setRead({ at: "failed", why: reasonOf(cause) }),
    );
    return () => {
      live = false;
    };
  }, [read$, attempt]);
  const again = useCallback(() => setAttempt((count) => count + 1), []);
  const retry = useCallback(() => {
    setRead({ at: "loading" });
    again();
  }, [again]);
  return [read.at === "failed" ? { ...read, retry } : read, again];
}

let keptReads: ReturnType<typeof createKeptReads> | null = null;
function keptReadsOver(rpc: Rpc): ReturnType<typeof createKeptReads> {
  keptReads ??= showsResult(rpc, createKeptReads());
  return keptReads;
}

/**
 * One call of the server, from the window's copy: a view draws at once what an earlier one read, and each view that
 * mounts reads again, as a signal can pass while none listens. Views that mount together read once.
 */
export function useKept<M extends Method>(method: M, input: Input<M>): [KeptState<Answer<M>>, CopyCache<KeptState<Answer<M>>>] {
  const rpc = useRpc<typeof rpcContract>();
  const copy = keptReadsOver(rpc).of(`${method} ${JSON.stringify(input)}`, () => outage.read((signal) => ask(method, input, signal)));
  const state = useSyncExternalStore(copy.subscribe, copy.get);
  // A read already on its way can be older than a signal no view heard: changed() asks again after it.
  useEffect(() => copy.changed(), [copy]);
  return [state, copy];
}

/** The same as useReadAgain draws it: a read that failed says why, also over what was read before. */
export function useKeptRead<M extends Method>(method: M, input: Input<M>): [Read<Answer<M>>, () => void] {
  const [{ answer, failed }, copy] = useKept(method, input);
  const read = useMemo<Read<Answer<M>>>(() => (failed !== null ? { at: "failed", why: failed, retry: () => copy.read(true) } : answer ? { at: "ready", data: answer.data } : { at: "loading" }), [answer, failed, copy]);
  return [read, copy.changed];
}

/** The same for a page the user types in: once answered, it stays drawn, also when a later read behind it fails. */
export function useLastAnswer<M extends Method>(method: M, input: Input<M>): Read<Answer<M>> {
  const [{ answer }] = useKept(method, input);
  const [read] = useKeptRead(method, input);
  return answer ? { at: "ready", data: answer.data } : read;
}

/** What the panes say before an act that also moves a task's tickets. Read once per pane; without it, a pane says less. */
export function useConfig(threadId: string): Config | null {
  const read = useRead((signal) => ask("config", { threadId }, signal), [threadId]);
  return read.at === "ready" ? read.data : null;
}

const NOBODY: readonly SlackColleague[] = [];
/** The user's people list, which names a GitHub login: none until it is read, so a login stands for its person meanwhile. */
export function usePeople(): { people: readonly SlackColleague[]; failed: string | null } {
  const [{ answer, failed }] = useKept("people_list", {});
  return { people: answer?.data ?? NOBODY, failed };
}

/**
 * The people list as a view edits it, and how it saves a change: the list the server answers with stands at once, until
 * the window's copy, read again, holds it too.
 */
export function usePeopleList(): [Read<SlackColleague[]>, (list: Promise<SlackColleague[]>) => Promise<void>] {
  const [, copy] = useKept("people_list", {});
  const read = useLastAnswer("people_list", {});
  const [saved, setSaved] = useState<{ data: SlackColleague[] } | null>(null);
  const save = useCallback(async (list: Promise<SlackColleague[]>) => {
    const mine = { data: await list };
    setSaved(mine);
    copy.changed();
    // A read that began before the save can land after it.
    void copy.landedAfter(Promise.resolve()).then(() => setSaved((held) => (held === mine ? null : held)));
  }, [copy]);
  return [saved ? { at: "ready", data: saved.data } : read, save];
}

/** The Slack conversations as the window last read them: null until a read landed. */
export interface TalksRead {
  list: SlackTalkRow[] | null;
  failed: string | null;
  retry: () => void;
}

let talksCache: CopyCache<KeptState<SlackTalkRow[]>> | null = null;
function talksCacheOver(): CopyCache<KeptState<SlackTalkRow[]>> {
  talksCache ??= createKept(() => outage.read((signal) => ask("slack_talks", {}, signal)));
  return talksCache;
}

/** The Slack conversations, from the window's one copy, for the rail's count, the page and a task's tab. No act waits for this read, as it is slow. */
export function useTalks(): TalksRead {
  const cache = talksCacheOver();
  const { answer, failed } = useSyncExternalStore(cache.subscribe, cache.get);
  useEffect(() => cache.changed(), [cache]);
  useLive([SLACK_CHANGED, TASKS_CHANGED], cache.changed);
  return useMemo(() => ({ list: answer?.data ?? null, failed, retry: () => cache.read(true) }), [answer, failed, cache]);
}

/** When the task's report was accepted, from the decision record; null while it is not, or the records are unread. */
export function useAcceptedAt(threadId: string, task: Task | null | undefined): number | null {
  const { records } = useRecords();
  const built = task?.built;
  if (built?.status !== "approved") return null;
  const taken = (records ?? []).filter((record) => record.threadId === threadId && record.kind === "built" && record.item === itemKey("built", built.version));
  return taken.length === 0 ? null : Math.max(...taken.map((record) => record.at));
}

/** The stages of a task as its page lists them, each with its one line, read again each minute; none while the task is unread. */
export function useParts(threadId: string, task: Task | null | undefined): Part[] {
  const thread = useThreadState(threadId);
  const { people } = usePeople();
  const now = useMinute();
  const acceptedAt = useAcceptedAt(threadId, task);
  const stands = useSwarmParts(task);
  const said = useRowSaid(threadId, task);
  return task ? partsOf(task, thread, now, acceptedAt, people, stands, said) : [];
}

/** The machine a thread runs on, null until bb answers: a path its session cites is a path there. */
export function useThreadHost(threadId: string): string | null {
  const sdk = useSdk();
  const read = useRead(async (signal) => (await sdk.threads.storageLocation({ threadId, signal })).hostId, [sdk, threadId]);
  return read.at === "ready" ? read.data : null;
}

/**
 * Send the user's word into a thread. What a button stands for waits for a running turn's end; words the user typed
 * steer it. Either starts a turn where none runs.
 */
export function useSay(threadId: string, mode: "queue-if-active" | "steer-if-active" = "queue-if-active"): (message: string) => Promise<void> {
  const sdk = useSdk();
  return useCallback(
    async (message: string) => {
      await sdk.threads.send({
        threadId,
        mode,
        input: [{ type: "text", text: message, mentions: [] }],
      });
    },
    [sdk, threadId, mode],
  );
}

/** Every decision record, null until the first read answers; a read that fails says why, and is never read as no record. */
export interface RecordsRead {
  records: DecisionRecord[] | null;
  failed: string | null;
  retry: () => void;
}

/** Opens where a decision was taken: its task's page, or the chief's chat for one of its own cards. Null for a decision from before bb. */
export function useOpenDecided(): (record: DecisionRecord) => (() => void) | null {
  const navigate = useBbNavigate();
  return (record) => {
    const { threadId } = record;
    if (threadId === null) return null;
    return () => (onChiefsCard(record) ? navigate.toThread(threadId) : navigate.toPluginPanel(TASK_PAGE_PATH, { subPath: pagePath(threadId) }));
  };
}

/** Opens a thread's chat where bb keeps it: on its page for a task, whose thread view sends itself on to the page's sheet (route.ts), and in the thread view for the chief and a thread with no task. */
export function useOpenChat(): (threadId: string) => void {
  const navigate = useBbNavigate();
  const cache = useTaskCache();
  const chiefId = useChief()?.threadId;
  return useCallback(
    (threadId) => (threadId !== chiefId && cache.get(threadId) ? navigate.toPluginPanel(TASK_PAGE_PATH, { subPath: pagePath(threadId, PagePart.chat) }) : navigate.toThread(threadId)),
    [navigate, cache, chiefId],
  );
}

export function useRecords(): RecordsRead {
  const [{ answer, failed }, copy] = useKept("records_all", null);
  useLive([RECORDS_CHANGED], copy.changed);
  return useMemo(() => ({ records: answer?.data ?? null, failed, retry: () => copy.read(true) }), [answer, failed, copy]);
}

/** What works on a thread now, as the host folds it: null until the first read answers, and while `reads` is false. */
export interface NowRead {
  now: Now | null;
  failed: string | null;
}

export function useNow(threadId: string, reads: boolean): NowRead {
  const [read, setRead] = useState<NowRead>({ now: null, failed: null });
  const lastRead = useLastRead();
  const load = useCallback(() => {
    if (!reads) return;
    lastRead((signal) => ask("sessions_now", { threadIds: [threadId] }, signal)).then(
      (nows) => setRead({ now: nows[threadId] ?? null, failed: null }),
      (cause: unknown) => setRead((before) => ({ now: before.now, failed: reasonOf(cause) })),
    );
  }, [threadId, reads, lastRead]);
  useEffect(load, [load]);
  useLive([NOW_CHANGED], load, (payload) => {
    if ((payload as { threadId?: string } | null)?.threadId === threadId) load();
  });
  return reads ? read : { now: null, failed: null };
}

/**
 * What works now on each of these threads, read again when the set changes and at each `at`: the sidebar's line on a
 * long command is coarse to the minute, so it follows no push. A read that fails leaves the last one, else none.
 */
export function useNows(threadIds: readonly string[], at: number): Record<string, Now> {
  const rpc = useRpc<typeof rpcContract>();
  const [nows, setNows] = useState<Record<string, Now>>({});
  const key = threadIds.join(" ");
  useEffect(() => {
    const asked = key.split(" ").filter(Boolean);
    if (asked.length === 0) return;
    rpc.call("sessions_now", { threadIds: asked }).then(setNows, () => undefined);
  }, [rpc, key, at]);
  return nows;
}

/**
 * The tokens each of these threads used, read once per set of threads and again when the task closes. A thread is missing
 * until its read answers, and null when its use is not known or the read failed: never nothing used.
 */
export function useUses(threadIds: readonly string[], closed: boolean): Record<string, number | null> {
  const key = threadIds.join(" ");
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- closed is no input of the read: its change makes the read again
  const read = useRead((signal) => (key === "" ? Promise.resolve({}) : ask("token_uses", { threadIds: key.split(" ") }, signal)), [key, closed]);
  return useMemo(() => (read.at === "ready" ? read.data : read.at === "loading" ? {} : Object.fromEntries(key.split(" ").map((threadId) => [threadId, null]))), [read, key]);
}

/** Every deferral, null until the first read answers; a read that fails says why, and is never read as none. */
export type DeferralsRead = DeferralsState & { retry: () => void };

let deferralsCache: DeferralsCache | null = null;
function deferralsCacheOver(rpc: Rpc): DeferralsCache {
  deferralsCache ??= readWhileOut(showsResult(rpc, createDeferralsCache(() => outage.readSmall((signal) => ask("deferrals_all", null, signal)))));
  return deferralsCache;
}

/** Reads the deferrals again, and ends once a read that began after now landed or failed. */
export function deferralsReadSince(rpc: Rpc): Promise<void> {
  const cache = deferralsCacheOver(rpc);
  cache.changed();
  return cache.landedAfter(Promise.resolve());
}

/** Every deferral, from the window's one copy, read again when the server says one changed. */
export function useDeferrals(): DeferralsRead {
  const cache = deferralsCacheOver(useRpc<typeof rpcContract>());
  const state = useSyncExternalStore(cache.subscribe, cache.get);
  useEffect(() => cache.read(), [cache]);
  useLive([DEFERRALS_CHANGED], cache.changed);
  const retry = useCallback(() => cache.read(true), [cache]);
  return useMemo(() => ({ ...state, retry }), [state, retry]);
}

/** Each open task's level and place, by its thread: null until the first read answers; a read that fails says why. */
export interface RanksRead {
  ranks: Map<string, Ranked> | null;
  failed: string | null;
  retry: () => void;
}

let ranksCache: RanksCache | null = null;

function ranksCacheOver(): RanksCache {
  ranksCache ??= readWhileOut(createRanksCache(() => outage.readSmall((signal) => ask("ranks_all", null, signal))));
  return ranksCache;
}

/** The order of open tasks, from the window's one copy, read again when it changes: a level set, or a task's stage or waits. */
export function useRanks(): RanksRead {
  const cache = ranksCacheOver();
  const { ranks, failed } = useSyncExternalStore(cache.subscribe, cache.get);
  useEffect(() => cache.read(), [cache]);
  useLive([RANKS_CHANGED, TASKS_CHANGED], cache.changed);
  const retry = useCallback(() => cache.read(true), [cache]);
  return useMemo(() => ({ ranks, failed, retry }), [ranks, failed, retry]);
}

export function useClock(stepMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), stepMs);
    return () => clearInterval(timer);
  }, [stepMs]);
  return now;
}

/** The time, read again each minute: a list that sets threads aside until a date sees the date pass. */
export function useMinute(): number {
  return useClock(clockStep(false));
}
