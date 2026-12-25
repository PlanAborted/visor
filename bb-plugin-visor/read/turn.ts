// What bb itself says of a session's turn beside "works" and "rests": it failed, it is tried again, it waits for a place
// or for its machine. moveOf (move.ts) reads it, so no surface says that Claude rests while a turn is on its way.
import { TurnWaitKind, type TurnWait } from "../model/index.js";

export const TurnHold = {
  /** The session stopped on an error, and nothing tries it again. */
  failed: "failed",
  /** bb tries the failed turn again by itself: after a limit of Claude's lifts, or after a fault of its service. */
  retries: "retries",
  /** The laptop's sleep cut the turn, and the plugin resumes it once the laptop is awake. */
  asleep: "asleep",
  /** A message waits for a place among the sessions that may run at once, or for bb to start its turn. */
  queued: "queued",
  /** A message did not reach the session. */
  undelivered: "undelivered",
  stopping: "stopping",
  /** bb makes the folder the session works in. */
  setsUp: "sets-up",
  /** The machine the session runs on does not answer. */
  host: "host",
} as const;
export type TurnHold = (typeof TurnHold)[keyof typeof TurnHold];

export interface TurnFacts {
  hold: TurnHold;
  /** Why, in the words of what holds the message; null when bb gives none. */
  reason: string | null;
  /** When it ends by itself, in ms; null when no time is known. */
  until: number | null;
  /** When the thread's status last changed, in ms; null when it is not known. */
  since: number | null;
}

/** bb's own words for a thread, as its sidebar and its thread list both give them. */
export interface TurnThread {
  status: string;
  /** status, refined by the state of the thread's machine and folder. */
  runtimeStatus?: string;
  queuedWork?: string;
  experimental_statusChangedAt?: number;
}

/**
 * Every value bb gives a thread's status, its refined status and its queue, and what each adds to "works" and "rests":
 * null where it adds nothing. A test holds these to the lists of bb's own types, so a value bb adds fails it.
 */
export const HOLD_OF_STATUS: Readonly<Record<string, TurnHold | null>> = {
  "waiting-for-host": TurnHold.host,
  provisioning: TurnHold.setsUp,
  stopping: TurnHold.stopping,
  error: TurnHold.failed,
  active: null,
  starting: null,
  pending: null,
  idle: null,
};
export const HOLD_OF_QUEUE: Readonly<Record<string, TurnHold | null>> = { none: null, waiting: TurnHold.queued, failed: TurnHold.undelivered };

const HOLD_OF_WAIT: Record<TurnWait["kind"], TurnHold> = { [TurnWaitKind.retry]: TurnHold.retries, [TurnWaitKind.place]: TurnHold.queued, [TurnWaitKind.asleep]: TurnHold.asleep };
/** The statuses of a session that runs: a message in its queue waits for the turn it already runs. */
const RUNS = new Set(["active", "starting"]);

/** What holds a thread's turn, or null when bb says no more than that it works or rests. */
export function turnOf(thread: TurnThread | undefined, wait: TurnWait | null = null): TurnFacts | null {
  if (!thread) return null;
  const machine = HOLD_OF_STATUS[thread.runtimeStatus ?? thread.status] ?? HOLD_OF_STATUS[thread.status] ?? null;
  const queue = RUNS.has(thread.status) ? null : (HOLD_OF_QUEUE[thread.queuedWork ?? "none"] ?? null);
  const since = thread.experimental_statusChangedAt || null;
  const of = (hold: TurnHold): TurnFacts => ({ hold, reason: wait?.reason ?? null, until: wait?.until ?? null, since });
  if (machine === TurnHold.failed) {
    // A failed turn with a message in its queue is tried again: the read of the queue adds when.
    if (wait) return of(HOLD_OF_WAIT[wait.kind]);
    return of(queue === TurnHold.queued ? TurnHold.retries : TurnHold.failed);
  }
  if (machine) return of(machine);
  if (!queue) return null;
  return of(queue === TurnHold.queued && wait ? HOLD_OF_WAIT[wait.kind] : queue);
}

/**
 * How long after a session came to rest, or after its command ended, what waits on it is left to settle: the plugin sends
 * the session on within that time, so no surface calls it stopped, and no notice goes out, before.
 */
export const SETTLE_MS = 2000;

/** Whether a hold ends by itself, with no word of anyone's. */
export const endsAlone = (hold: TurnHold): boolean => hold !== TurnHold.failed && hold !== TurnHold.undelivered;
/** Whether what stopped the turn is a limit of Claude's, as the words of the retry name it. */
export const isLimit = (turn: Pick<TurnFacts, "reason">): boolean => /\b(limit|limited|quota|usage)\b/i.test(turn.reason ?? "");
