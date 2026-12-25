// Why a session's next turn waits, read from bb's own queue: a failed turn that bb tries again, a message that waits for
// a place among the sessions that may run, or a turn the laptop's sleep cut. bb's sidebar says only that a message waits.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { TurnWaitKind, type TurnWait } from "../../model/index.js";
import { isWorking } from "../../read/move.js";
import { turnOf, type TurnFacts } from "../../read/turn.js";

/** bb's mark of a queued message that tries a failed turn again (its provider-retry plugin). */
const RETRY = "retry";
/** The kind of a wait that a plugin of bb's holds a message for, with its reason. */
const HELD_BY_PLUGIN = "plugin";

type Listed = Awaited<ReturnType<BbPluginApi["sdk"]["threads"]["list"]>>[number];

export interface TurnsDeps {
  openThreads(): Promise<readonly string[]>;
  /** Whether the laptop's sleep cut the thread's turn, and the plugin resumes it later (sleep-cut.ts). */
  isCut(threadId: string): Promise<boolean>;
}

export function createTurns(bb: BbPluginApi, deps: TurnsDeps) {
  /** What a session at rest waits for before its next turn, or null when nothing holds one. */
  async function waitOf(thread: Listed): Promise<TurnWait | null> {
    if (isWorking(thread) || thread.archivedAt) return null;
    if (thread.status === "error" && (await deps.isCut(thread.id))) return { threadId: thread.id, kind: TurnWaitKind.asleep, reason: null, until: null };
    if (thread.queuedWork !== "waiting") return null;
    const queued = await bb.sdk.threads.queuedMessages.list({ threadId: thread.id });
    const first = queued.find((each) => each.payload.kind === RETRY) ?? queued[0];
    if (!first) return null;
    const { payload, waitingOn } = first;
    // A retry says itself why its turn failed; what holds any other message says why it waits.
    const reason = payload.kind === RETRY ? payload.reason : waitingOn?.kind === HELD_BY_PLUGIN ? waitingOn.reason : null;
    return { threadId: thread.id, kind: payload.kind === RETRY ? TurnWaitKind.retry : TurnWaitKind.place, reason, until: first.sendAt };
  }

  /** The threads as bb lists them, with their queue; one bb no longer lists is left out. */
  async function listed(threadIds: readonly string[]): Promise<Listed[]> {
    return threadIds.length === 0 ? [] : bb.sdk.threads.list({ threadIds: [...threadIds], includeHidden: true, limit: threadIds.length });
  }

  /**
   * What holds a session's turn, for what the plugin does by itself: the same facts the list and the page read, so it
   * never sends on a session, or tells the chief of one, that they show with a turn on its way. Null when nothing does.
   */
  async function heldTurn(threadId: string): Promise<TurnFacts | null> {
    const [thread] = await listed([threadId]);
    return thread ? turnOf({ ...thread, runtimeStatus: thread.runtime?.displayStatus }, await waitOf(thread)) : null;
  }

  return {
    turnOf: heldTurn,
    handlers: {
      turn_waits: async (): Promise<TurnWait[]> => (await Promise.all((await listed(await deps.openThreads())).map(waitOf))).filter((each) => each !== null),
    },
  };
}
