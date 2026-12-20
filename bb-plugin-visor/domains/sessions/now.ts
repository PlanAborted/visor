// What works on each thread the page looks at, kept by the host: the first read of a thread folds its recent stored
// events (read/now.ts), and each later push of new events from bb folds only those. bb tells the plugin a thread's
// latest sequence at most once a second (experimental_thread.events), so the page hears of a change within that.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { NOW_CHANGED, TurnState, warnAwake, type Now, type RpcInput } from "../../model/index.js";
import { EventType, foldEvent, nowOf, startFold, type Fold, type ThreadEvent } from "../../read/now.js";

/** bb's largest page of stored events. */
const PAGE = 100;
/**
 * How many pages a thread's first read goes back: a whole task thread of an hour and a half held 1,210 events, 978
 * of them of the types the fold reads (thr_ew5ej7ra4j, 2026-12-17), so 10 pages reach its start or its last turns.
 */
const FIRST_READ_PAGES = 10;
/** bb's status of a thread whose turn runs. */
const ACTIVE = "active";
const isTurnEvent = (event: ThreadEvent) => event.type === EventType.turnStarted || event.type === EventType.turnCompleted;
const FOLDED_TYPES = [EventType.turnStarted, EventType.turnCompleted, EventType.itemStarted, EventType.itemCompleted, EventType.backgroundCompleted] as const;

export function createNow(bb: BbPluginApi) {
  const folds = new Map<string, Fold>();
  /** One read per thread at a time: a push while one runs waits for it, then reads what came after. */
  const reading = new Map<string, Promise<Fold>>();

  async function list(threadId: string, page: { afterSeq?: number; beforeSeq?: number; order: "asc" | "desc" }): Promise<ThreadEvent[]> {
    return (await bb.sdk.threads.events.list({ threadId, limit: PAGE, types: FOLDED_TYPES, ...page })) as ThreadEvent[];
  }

  /** The thread's recent events, oldest first: the last FIRST_READ_PAGES pages of them. */
  async function firstRead(threadId: string): Promise<Fold> {
    const pages: ThreadEvent[][] = [];
    let beforeSeq: number | undefined;
    for (let read = 0; read < FIRST_READ_PAGES; read += 1) {
      const page = await list(threadId, { order: "desc", ...(beforeSeq === undefined ? {} : { beforeSeq }) });
      if (page.length > 0) pages.push(page);
      if (page.length < PAGE) break;
      beforeSeq = page.at(-1)!.seq;
    }
    const fold = startFold();
    const events = pages.flat().reverse();
    for (const event of events) foldEvent(fold, event);
    // A turn begun before the pages read leaves no turn event in them: bb's status says whether it runs.
    if (!events.some(isTurnEvent)) fold.turn = (await bb.sdk.threads.get({ threadId })).status === ACTIVE ? TurnState.running : TurnState.resting;
    return fold;
  }

  /** Fold the events after the ones folded, page by page. */
  async function readOn(threadId: string, fold: Fold): Promise<Fold> {
    for (;;) {
      const page = await list(threadId, { order: "asc", afterSeq: fold.seq });
      for (const event of page) foldEvent(fold, event);
      if (page.length < PAGE) return fold;
    }
  }

  function read(threadId: string): Promise<Fold> {
    const before = reading.get(threadId) ?? Promise.resolve(null);
    const next = before
      .catch(() => null)
      .then(async () => {
        const kept = folds.get(threadId);
        const fold = kept ? await readOn(threadId, kept) : await firstRead(threadId);
        folds.set(threadId, fold);
        return fold;
      });
    reading.set(threadId, next);
    void next.finally(() => reading.get(threadId) === next && reading.delete(threadId)).catch(() => undefined);
    return next;
  }

  /** What works on a thread: a thread the host does not keep yet is read first. */
  async function nowOfThread(threadId: string): Promise<Now> {
    return nowOf(folds.get(threadId) ?? (await read(threadId)));
  }

  // Only a thread the page asked for is kept: its new events are folded as bb pushes them. A push during its first
  // read is read after it, as the first read may have passed the event's page.
  bb.events.on("experimental_thread.events", ({ thread, sequence }) => {
    const kept = folds.get(thread.id);
    if (kept ? sequence <= kept.seq : !reading.has(thread.id)) return;
    const before = kept ? JSON.stringify(nowOf(kept)) : null;
    void read(thread.id)
      .then((fold) => {
        if (JSON.stringify(nowOf(fold)) !== before) bb.realtime.publish(NOW_CHANGED, { threadId: thread.id });
      })
      .catch((cause) => warnAwake(bb.log, `what works now is not read for ${thread.id}`, cause));
  });
  bb.events.on("thread.archived", ({ thread }) => {
    folds.delete(thread.id);
  });

  const handlers = {
    sessions_now: async ({ threadIds }: RpcInput<"sessions_now">) => Object.fromEntries(await Promise.all(threadIds.map(async (threadId) => [threadId, await nowOfThread(threadId)] as const))),
  };
  return { handlers, nowOfThread };
}
