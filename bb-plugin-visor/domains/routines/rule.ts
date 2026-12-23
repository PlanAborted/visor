// The rule of a routine that missed its work: which runs did it, which did not, which failed only because the laptop
// slept, and when a miss is told rather than left to the routine's next run.
import { NETWORK_AFTER_WAKE_MS, type SleepSpan } from "../../model/index.js";
import { isWorking } from "../../read/move.js";
import { ONCE, RunStatus, type Routine, type Run } from "./automations.js";

const MS_PER_MINUTE = 60_000;
const GRACE_MINUTES = 60;
/**
 * How long a routine has to make up for a miss by itself. One that runs again within it is given that time, so a
 * routine of every few minutes is told only once it failed for this long; one that runs later is told at once.
 */
export const GRACE_MS = GRACE_MINUTES * MS_PER_MINUTE;

/** What a run came to. superseded: bb left it out for a retry of an earlier run, which holds the verdict. */
export const Outcome = { worked: "worked", missed: "missed", open: "open", superseded: "superseded" } as const;
export type Outcome = (typeof Outcome)[keyof typeof Outcome];

/** The skips of a script that found nothing to do, in bb's words. */
const NOTHING_TO_DO: readonly string[] = ["empty output", "wakeAgent false"];
/** The skips of a run the user ended, by closing its thread or taking its message back, in bb's words. */
const ENDED_BY_USER = /^(interrupted: thread \S+ (was archived|was deleted|no longer exists)|cancelled: )/;
/** The skip of a run bb left out because it retries the failed one before it, in that run's thread. */
const RETRIED = /^failed run \S+ is not re-run: /;

/**
 * What a run came to. `reported` is whether its session said that it failed: bb marks a run succeeded once its turn
 * ends, whatever the session wrote. `thread` is the thread of a failed run as bb has it now, or null: bb's retry
 * runs the turn again there, so a thread at rest with no error did the work after all, and one whose retry is due
 * (`retryDue`), as at the reset of a usage limit, has not ended.
 */
export function outcomeOf(run: Run, reported: boolean, thread: { status: string; retryDue: boolean } | null): Outcome {
  if (run.status === RunStatus.running) return Outcome.open;
  if (reported) return Outcome.missed;
  if (run.status === RunStatus.succeeded) return Outcome.worked;
  if (run.status === RunStatus.skipped) {
    const reason = run.skipReason ?? "";
    if (RETRIED.test(reason)) return Outcome.superseded;
    return NOTHING_TO_DO.includes(reason) || ENDED_BY_USER.test(reason) ? Outcome.worked : Outcome.missed;
  }
  if (thread && (isWorking(thread) || thread.retryDue)) return Outcome.open;
  return thread?.status === "idle" ? Outcome.worked : Outcome.missed;
}

/** The error of a run whose routine bb switched off itself, as the thread it writes to is gone. */
const SWITCHED_OFF_BY_BB = /^Target thread \S+ /;

/** Whether the user switched the routine off. bb switches one off itself as its one run starts, or when its thread is gone. */
export function isPaused(routine: Routine, last: Run | undefined): boolean {
  if (routine.enabled || routine.trigger.triggerType === ONCE) return false;
  return !SWITCHED_OFF_BY_BB.test(last?.error ?? "");
}

/** Whether bb has not started the routine for over the grace past its time, as while an older run never ends. */
export const isOverdue = (routine: Routine, now: number): boolean => routine.enabled && routine.nextRunAt !== null && now - routine.nextRunAt > GRACE_MS;

/**
 * Whether a streak of missed runs, newest first, is told now: the next run is not near, or the misses last past the
 * grace. A run that goes on now (`running`) is the next one, and as near as can be.
 */
export function isDue(routine: Routine, missed: readonly Run[], running: boolean, now: number): boolean {
  const oldest = missed.at(-1);
  if (!oldest) return false;
  if (now - oldest.startedAt > GRACE_MS) return true;
  const next = routine.enabled ? routine.nextRunAt : null;
  return !running && (next === null || next - now > GRACE_MS);
}

/** Whether the laptop slept during a run, or its network was still coming up as the run started: its failure is expected. */
export const metSleep = (run: Run, spans: readonly SleepSpan[], now: number): boolean =>
  spans.some((span) => span.from <= (run.finishedAt ?? now) && span.to + NETWORK_AFTER_WAKE_MS >= run.startedAt);
