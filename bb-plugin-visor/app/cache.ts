// What the window knows of the tasks, their order and the chief, read once and shared by every pane, probe and list: a pane
// or a tab's visibility probe that mounts reads its answer from the copy at once, before any read answers.
import type { ChiefState, Deferral, ListedReview, Overview, Ranked, SlackTalkRow, Task } from "../model";
import { reasonOf } from "./ui/reason.js";
import { withPartsIn } from "../read/swarm.js";

/**
 * Reads of one key, joined: a read asked while one runs joins it. A change asked while one runs reads again
 * once it ends, as that read may have started before the change. Every change asked in one turn of the event
 * loop (each pane's handler of one realtime event) reads once.
 */
function joinedReads(run: (key: string) => Promise<void>) {
  const running = new Map<string, Promise<void>>();
  const again = new Set<string>();
  const asked = new Set<string>();
  function read(key: string): void {
    if (running.has(key)) return;
    running.set(
      key,
      run(key).finally(() => {
        running.delete(key);
        if (again.delete(key)) read(key);
      }),
    );
  }
  function changed(key: string): void {
    if (asked.has(key)) return;
    asked.add(key);
    queueMicrotask(() => {
      asked.delete(key);
      if (running.has(key)) again.add(key);
      else read(key);
    });
  }
  /**
   * Ends once what an act that just ended changed is read. A read under way began before that end and can hold the state
   * from before the act, so it is asked again. `signals` ends once the act's signals had the time to start their reads:
   * each read that runs then is waited for, with the one noted after it. Not until none runs: other sessions change
   * tasks all the time, so that moment can never come.
   */
  async function landedAfter(signals: Promise<unknown>, counts: (key: string) => boolean = () => true): Promise<void> {
    for (const key of running.keys()) if (counts(key)) again.add(key);
    await signals;
    await Promise.all(
      [...running].filter(([key]) => counts(key)).map(async ([key, read]) => {
        const noted = again.has(key);
        await read;
        if (noted) await running.get(key);
      }),
    );
  }
  return { read, changed, landedAfter };
}

export interface TaskReads {
  one: (threadId: string) => Promise<Task | null>;
  all: () => Promise<Record<string, Task>>;
}

export interface TaskCache {
  /**
   * The thread's task: undefined until a read of it landed, null when it has none. The read of every task holds
   * every open task, so once it landed an open thread it lacks has none; a closed one is known only by its own read.
   */
  get: (threadId: string, closed?: boolean) => Task | null | undefined;
  /** Every task held by thread, null until the first read of every task landed. The same object until a task changes. */
  all: () => Record<string, Task> | null;
  /** Why the last read of every task failed, or null: a thread's own failure is failedOf's. */
  failed: () => string | null;
  /** Why the last read of the thread failed, or null once a read of it, or a read of every task that holds it, landed. */
  failedOf: (threadId: string) => string | null;
  subscribe: (listener: () => void) => () => void;
  /** Read the thread's task, unless a read of it runs already. */
  read: (threadId: string) => void;
  /** Read every open task, once in the window's life unless `again` (a list that mounts, a retry). */
  readAll: (again?: boolean) => void;
  /** The thread's task changed: read it again. */
  changed: (threadId: string) => void;
  /** The connection returned, and changes made meanwhile are unknown: read every open task, and each closed one held. */
  returned: () => void;
  /** Ends once what an act changed is read (joinedReads). The read of every task is no act's: a list that mounts asks it. */
  landedAfter: (signals: Promise<unknown>) => Promise<void>;
}

const ALL = "\u0000all";

export function createTaskCache(reads: TaskReads): TaskCache {
  const tasks = new Map<string, Task | null>();
  const listeners = new Set<() => void>();
  // Every read takes the next number: an answer older than the one drawn for a thread is dropped.
  let next = 0;
  const drawn = new Map<string, number>();
  let allDrawn = 0;
  let allStarted = false;
  /** Whether the next read of every task also asks again for each held thread its answer lacks. */
  let closedDue = false;
  /** Why a read failed, by what it read: a thread, or every task. */
  const failures = new Map<string, string>();
  let allCopy: Record<string, Task> | null = null;
  /** Each task as its readers draw it, until a read lands: a swarm's lead holds what its parts' own records say is in. */
  const shown = new Map<string, Task>();

  function publish(): void {
    allCopy = null;
    shown.clear();
    for (const listener of listeners) listener();
  }

  function land(threadId: string, read: number, task: Task | null): void {
    if (read < (drawn.get(threadId) ?? 0)) return;
    drawn.set(threadId, read);
    tasks.set(threadId, task);
  }

  const joined = joinedReads(async (key) => {
    const read = ++next;
    if (key === ALL) {
      // Taken as the read starts: one that runs as the connection returns may answer from before a task closed.
      const readsClosed = closedDue;
      closedDue = false;
      try {
        const result = await reads.all();
        allDrawn = read;
        failures.delete(ALL);
        // The read of every task holds only the open ones: a closed thread's failure stays until a read of it lands.
        for (const [threadId, task] of Object.entries(result)) {
          failures.delete(threadId);
          land(threadId, read, task);
        }
        if (readsClosed) {
          for (const threadId of tasks.keys()) if (!Object.hasOwn(result, threadId)) joined.changed(threadId);
        }
      } catch (cause) {
        closedDue ||= readsClosed;
        failures.set(ALL, reasonOf(cause));
      }
      publish();
      return;
    }
    try {
      const task = await reads.one(key);
      failures.delete(key);
      land(key, read, task);
    } catch (cause) {
      failures.set(key, reasonOf(cause));
      // A failed read keeps the copy drawn. It reads as no task only when nothing of the thread landed, and takes
      // no number, so any read that lands later replaces it.
      if (!tasks.has(key)) tasks.set(key, null);
    }
    publish();
  });

  function show(threadId: string, task: Task): Task {
    const drawnTask = shown.get(threadId) ?? withPartsIn(task, (id) => tasks.get(id));
    shown.set(threadId, drawnTask);
    return drawnTask;
  }

  function get(threadId: string, closed = false): Task | null | undefined {
    const held = tasks.get(threadId);
    if (held !== undefined) return held && show(threadId, held);
    return allDrawn > 0 && !closed ? null : undefined;
  }

  return {
    get,
    all() {
      if (allDrawn === 0) return null;
      if (allCopy === null) {
        allCopy = {};
        for (const [threadId, task] of tasks) if (task) allCopy[threadId] = show(threadId, task);
      }
      return allCopy;
    },
    failed: () => failures.get(ALL) ?? null,
    failedOf: (threadId) => failures.get(threadId) ?? null,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    read: (threadId) => joined.read(threadId),
    readAll(again = false) {
      if (allStarted && !again) return;
      allStarted = true;
      joined.read(ALL);
    },
    changed: (threadId) => joined.changed(threadId),
    returned() {
      closedDue = true;
      joined.changed(ALL);
    },
    landedAfter: (signals) => joined.landedAfter(signals, (key) => key !== ALL),
  };
}

/** The window's one copy of one answer of the server: every reader draws from it, and a view that mounts has it at once. */
export interface CopyCache<State> {
  /** The same object until a read lands or fails. */
  get: () => State;
  subscribe: (listener: () => void) => () => void;
  /** Read it, once in the window's life unless `again` (a retry). */
  read: (again?: boolean) => void;
  /** It may have changed on the server: read it again. */
  changed: () => void;
  /** Ends once what an act changed is read (joinedReads). */
  landedAfter: (signals: Promise<unknown>) => Promise<void>;
  /** Whether a view draws from it now. */
  isDrawn: () => boolean;
}

const COPY = "copy";

/** A read that fails keeps what was read before, and says why. */
function createCopyCache<State extends { failed: string | null }>(before: State, call: () => Promise<State>): CopyCache<State> {
  let state = before;
  let started = false;
  const listeners = new Set<() => void>();
  const joined = joinedReads(async () => {
    try {
      state = await call();
    } catch (cause) {
      state = { ...state, failed: reasonOf(cause) };
    }
    for (const listener of listeners) listener();
  });
  return {
    get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    read(again = false) {
      if (started && !again) return;
      started = true;
      joined.read(COPY);
    },
    changed: () => joined.changed(COPY),
    landedAfter: (signals) => joined.landedAfter(signals),
    isDrawn: () => listeners.size > 0,
  };
}

/** An answer as the window keeps it: null until a read landed. A read that failed says why, and leaves the last answer. */
export interface KeptState<T> {
  answer: { data: T } | null;
  failed: string | null;
}

export const createKept = <T>(call: () => Promise<T>): CopyCache<KeptState<T>> =>
  createCopyCache<KeptState<T>>({ answer: null, failed: null }, async () => ({ answer: { data: await call() }, failed: null }));

/** How many copies no view draws the window keeps, the last ones opened: our choice (2026-12-28), more pages than one goes back through. */
const KEPT_UNDRAWN = 20;

/** The window's one copy of each read, by what was asked: a view that opens again draws what the last one read. */
export function createKeptReads() {
  const copies = new Map<string, CopyCache<KeptState<unknown>>>();
  return {
    /** The copy of one ask. The key names the call and its input, so it always holds the answer of the same call. */
    of<T>(key: string, call: () => Promise<T>): CopyCache<KeptState<T>> {
      const copy = (copies.get(key) as CopyCache<KeptState<T>> | undefined) ?? createKept(call);
      // The last one asked for stands last, so the first ones undrawn are the oldest.
      copies.delete(key);
      const undrawn = [...copies].filter(([, each]) => !each.isDrawn());
      for (const [old] of undrawn.slice(0, Math.max(0, undrawn.length - KEPT_UNDRAWN))) copies.delete(old);
      copies.set(key, copy);
      return copy;
    },
    landedAfter: async (signals: Promise<unknown>): Promise<void> => void (await Promise.all([...copies.values()].map((copy) => copy.landedAfter(signals)))),
  };
}

/** The order of open tasks as the window holds it: null until a read landed; a read that failed says why. */
export interface RanksState {
  ranks: Map<string, Ranked> | null;
  failed: string | null;
}
export type RanksCache = CopyCache<RanksState>;

/**
 * The window's one copy of the order: the task list and each priority action read it from here. The server reads
 * every open task to answer, and its answers queue behind each other: a read per reader would hold the page's other
 * reads behind them.
 */
export const createRanksCache = (readRanks: () => Promise<Ranked[]>): RanksCache =>
  createCopyCache<RanksState>({ ranks: null, failed: null }, async () => ({ ranks: new Map((await readRanks()).map((each) => [each.threadId, each] as const)), failed: null }));

export interface WaitsState<Wait> {
  /** Each thread that waits, by its id: the last read that landed, empty before the first. */
  waits: ReadonlyMap<string, Wait>;
  failed: string | null;
}
export type WaitsCache<Wait> = CopyCache<WaitsState<Wait>>;

/** The window's one copy of who waits for a heavy-suite slot, or for a turn: every row and pane reads it from here. */
export const createWaitsCache = <Wait extends { threadId: string }>(readWaits: () => Promise<Wait[]>): WaitsCache<Wait> =>
  createCopyCache<WaitsState<Wait>>({ waits: new Map(), failed: null }, async () => ({ waits: new Map((await readWaits()).map((each) => [each.threadId, each] as const)), failed: null }));

/** Each thread put off, by its id: null until a read landed. */
export interface DeferralsState {
  deferrals: Record<string, Deferral> | null;
  failed: string | null;
}
export type DeferralsCache = CopyCache<DeferralsState>;

export const createDeferralsCache = (readDeferrals: () => Promise<Record<string, Deferral>>): DeferralsCache =>
  createCopyCache<DeferralsState>({ deferrals: null, failed: null }, async () => ({ deferrals: await readDeferrals(), failed: null }));

/** What the Overview reads past the tasks: null until a read landed. */
export interface OverviewState {
  overview: Overview | null;
  failed: string | null;
}
export interface OverviewCache extends CopyCache<OverviewState> {
  /** The user came to the page, or left it: what a read asked before they came says can be old, so it is not drawn. */
  came: () => void;
  left: () => void;
}

/**
 * The window's one read of it at a time. An answer waits for each account's usage, up to 30 s, and every task that changes asks
 * for a new one: three at once held the page's other reads for 16 s (2026-12-27).
 */
export function createOverviewCache(readOverview: () => Promise<Overview>): OverviewCache {
  const unread = { overview: null, failed: null, visit: null };
  /** The visit the page is on, null while the user is elsewhere: a read noted before they left starts then. */
  let visit: object | null = null;
  const cache = createCopyCache<OverviewState & { visit: object | null }>(unread, async () => {
    const asked = visit;
    return readOverview().then(
      (overview) => ({ overview, failed: null, visit: asked }),
      (cause: unknown) => ({ overview: null, failed: reasonOf(cause), visit: asked }),
    );
  });
  return {
    ...cache,
    get: () => (visit !== null && cache.get().visit === visit ? cache.get() : unread),
    came: () => void (visit = {}),
    left: () => void (visit = null),
  };
}

export interface OneCache<Value> {
  /** The value, null until a read of it landed. */
  get: () => Value | null;
  subscribe: (listener: () => void) => () => void;
  read: () => void;
  changed: () => void;
  landedAfter: (signals: Promise<unknown>) => Promise<void>;
}

export type ChiefCache = OneCache<ChiefState>;

const ONE = "one";

export function createOneCache<Value>(readOne: () => Promise<Value>): OneCache<Value> {
  let value: Value | null = null;
  const listeners = new Set<() => void>();
  const joined = joinedReads(async () => {
    try {
      value = await readOne();
    } catch {
      // A failed read keeps the copy drawn.
      return;
    }
    for (const listener of listeners) listener();
  });
  return {
    get: () => value,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    read: () => joined.read(ONE),
    changed: () => joined.changed(ONE),
    landedAfter: (signals) => joined.landedAfter(signals),
  };
}

/** The reviews, the Slack conversations and the chief's own cards as last read, and what could not be read now, each as a line says it. */
export interface BesideRead {
  reviews: ListedReview[];
  talks: SlackTalkRow[];
  /** The chief's thread and its own cards; null while no read of them landed. */
  chief: Pick<ChiefState, "threadId" | "asks"> | null;
  unread: string[];
}

/** The window's one copy of what waits beside the tasks: null until each part answered once. A part that fails keeps what it last read, and is said. */
export function createBesideCache(reads: { reviews: () => Promise<ListedReview[]>; talks: () => Promise<SlackTalkRow[]>; chief: () => Promise<ChiefState> }): OneCache<BesideRead> {
  const [reviews, talks, chief] = [createKept(reads.reviews), createKept(reads.talks), createKept(reads.chief)];
  const parts = [reviews, talks, chief];
  const listeners = new Set<() => void>();
  let value: BesideRead | null = null;
  function publish(): void {
    if (parts.some((part) => part.get().answer === null && part.get().failed === null)) return;
    value = {
      reviews: reviews.get().answer?.data ?? [],
      talks: talks.get().answer?.data ?? [],
      chief: chief.get().answer?.data ?? null,
      unread: [...(chief.get().failed === null ? [] : ["The chief's questions are not read"]), ...(reviews.get().failed === null ? [] : ["The reviews are not read"]), ...(talks.get().failed === null ? [] : ["Slack is not read"])],
    };
    for (const listener of listeners) listener();
  }
  for (const part of parts) part.subscribe(publish);
  return {
    get: () => value,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    read: () => parts.forEach((part) => part.read(true)),
    changed: () => parts.forEach((part) => part.changed()),
    // An answer to the chief's card and an act on a review show here. No act shows in Slack's part alone, and it is slow.
    landedAfter: async (signals) => void (await Promise.all([reviews, chief].map((part) => part.landedAfter(signals)))),
  };
}
