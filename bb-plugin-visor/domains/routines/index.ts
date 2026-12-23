// The routines domain: whether each routine of the laptop, a bb automation, did its work, read from bb's own runs every
// 30 minutes. The chief is told once of a routine that missed it, and the user is not. A run that failed while the
// laptop slept is expected and never told. rule.ts holds the rule, automations.ts what bb answers.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { awakeWithNetwork, line, NETWORK_AFTER_WAKE_MS, sleptSince, warnAwake, type HostClient } from "../../model/index.js";
import { lastLines, messageOf, refuse, SLOW_READ_CRON } from "../../kernel/index.js";
import { isAutomationRun } from "../../read/sidebar.js";
import { listRoutines, listRuns, RunStatus, type BrokenRoutine, type Routine, type Run } from "./automations.js";
import { GRACE_MS, isDue, isOverdue, isPaused, metSleep, Outcome, outcomeOf } from "./rule.js";

/** Set while a routine's miss is told: the chief hears of it once, until the routine works again. */
const TOLD_PREFIX = "routine-fault:";
const toldKey = (routineId: string) => `${TOLD_PREFIX}${routineId}`;
/** What a run's session said it did not do, by the run's thread. */
const REPORT_PREFIX = "run-failed:";
const reportKey = (threadId: string) => `${REPORT_PREFIX}${threadId}`;

const RUN_FAILED = "visor_run_failed";
/** What the session of a routine's run gets beside a task session's: the tool, and when to call it. */
const RUN_SESSION = {
  tools: [RUN_FAILED],
  instructions: `This thread is one run of a routine, which nobody watches. When the run did not do its work, or did only part of it, call ${RUN_FAILED} with why before your last message: bb marks the run succeeded whatever you write. A run with nothing to do worked: do not call it.`,
};

/** bb's state of a queued message it no longer tries to send. */
const GIVEN_UP = "failed_exhausted";
/** What bb says a queued retry waits on once a newer message overtook it: bb keeps it and never sends it. */
const OVERTAKEN = "superseded";

/** The power log is hundreds of thousands of lines: pmset took 28 s to print it on 2026-12-23, and this leaves four times that. */
const SLEEPS_READ_MS = 120_000;

export interface RoutinesDeps {
  host: HostClient;
  /** This laptop's host, whose sleep cuts the runs: bb starts every routine on it. */
  hostId(): Promise<string>;
  /** Bring the chief a fault of the setup; throws while there is no chief. */
  fault(text: string): Promise<void>;
}

const timeOf = (at: number) => new Date(at).toLocaleString("en-CA", { dateStyle: "medium", timeStyle: "short" });

export function createRoutines(bb: BbPluginApi, deps: RoutinesDeps) {
  /** The missed runs a sleep explains, or that the power log no longer reaches: the slow log is read once for each. */
  const excused = new Set<string>();

  /** A failed run's thread as bb has it now, with whether bb still has a retry of its turn to send; null when the run has none or the thread is gone. */
  async function threadOf({ status: ended, threadId }: Run) {
    if (ended !== RunStatus.failed || !threadId) return null;
    try {
      // The queue first: a retry that leaves it between the two reads then shows in the thread's status.
      const queue = await bb.sdk.threads.queue.list({ threadId });
      const { status } = await bb.sdk.threads.get({ threadId });
      return { status, retryDue: queue.some((each) => each.payload.kind === "retry" && each.state !== GIVEN_UP && each.waitingOn?.kind !== OVERTAKEN) };
    } catch (cause) {
      if (/\b404\b|not found/i.test(messageOf(cause))) return null;
      throw cause;
    }
  }

  /** The runs that missed the work since it was last done, newest first, and whether a run goes on now. */
  async function missedSince(runs: readonly Run[], reports: ReadonlyMap<string, string>): Promise<{ missed: Run[]; running: boolean }> {
    const missed: Run[] = [];
    let running = false;
    for (const run of runs) {
      const outcome = outcomeOf(run, run.threadId !== null && reports.has(run.threadId), await threadOf(run));
      if (outcome === Outcome.worked) break;
      if (outcome === Outcome.open) running = true;
      if (outcome === Outcome.missed) missed.push(run);
    }
    return { missed, running };
  }

  /** The missed runs that no sleep of the laptop explains, as far back as its power log knows. */
  async function awakeOnly(missed: readonly Run[], hostId: string, now: number): Promise<Run[]> {
    const unread = missed.filter((run) => !excused.has(run.id));
    const oldest = unread.at(-1);
    if (!oldest) return [];
    const { knownFrom, spans } = await deps.host.call("sleeps", { since: oldest.startedAt - NETWORK_AFTER_WAKE_MS }, { hostId, timeoutMs: SLEEPS_READ_MS });
    for (const run of unread) if (run.startedAt < knownFrom || metSleep(run, spans, now)) excused.add(run.id);
    return unread.filter((run) => !excused.has(run.id));
  }

  /** Tell the chief, then keep that it was told: a notice that fails is tried again at the next read. */
  async function tellOnce(routine: Routine | BrokenRoutine, what: string): Promise<void> {
    if (await bb.storage.kv.get(toldKey(routine.id))) return;
    await deps.fault(`The routine "${routine.name}" ${what}\nRead the cause in its runs first: bb automation runs ${routine.id} --project ${routine.projectId}`);
    await bb.storage.kv.set(toldKey(routine.id), true);
  }
  const forget = (routine: Routine | BrokenRoutine) => bb.storage.kv.delete(toldKey(routine.id));

  /** What the chief reads of the missed runs, newest first. */
  function missOf(missed: readonly Run[], reports: ReadonlyMap<string, string>): string {
    const last = missed[0]!;
    const said = last.threadId ? reports.get(last.threadId) : undefined;
    const why = said ?? last.error ?? last.skipReason ?? "bb gives no reason";
    const count = missed.length === 1 ? `Its run of ${timeOf(last.startedAt)} failed` : `Its last ${missed.length} runs failed, since ${timeOf(missed.at(-1)!.startedAt)}`;
    return [
      `missed its work. ${count}, and the laptop was awake.`,
      `${said ? "What its session said" : "The last error"}: ${lastLines(why)}`,
      ...(last.threadId ? [`The run's thread: ${last.threadId}`] : []),
    ].join("\n");
  }

  /** Read one routine: tell a miss once, and forget it once the routine works or the user switches it off. Answers the threads whose reports it still needs. */
  async function readRoutine(routine: Routine, reports: ReadonlyMap<string, string>, hostId: string): Promise<string[]> {
    const now = Date.now();
    const runs = await listRuns(bb, routine);
    if (isPaused(routine, runs[0])) {
      await forget(routine);
      return [];
    }
    const { missed, running } = await missedSince(runs, reports);
    // A run that goes on can hold its session's report already.
    const needed = (running ? runs : missed).flatMap((run) => run.threadId ?? []);
    if (isOverdue(routine, now)) {
      // An hour with a sleep in it gave bb no hour to start the routine.
      if (!(await sleptSince(deps.host, hostId, now - GRACE_MS))) await tellOnce(routine, `has not run: it was due on ${timeOf(routine.nextRunAt!)}, and bb did not start it.`);
      return needed;
    }
    if (missed.length === 0) {
      if (!running) await forget(routine);
    } else if (isDue(routine, missed, running, now) && !(await bb.storage.kv.get(toldKey(routine.id)))) {
      const awake = await awakeOnly(missed, hostId, now);
      if (isDue(routine, awake, running, now)) await tellOnce(routine, missOf(awake, reports));
    }
    return needed;
  }

  /** What each run's session said it did not do, by the run's thread. */
  async function reportsNow(): Promise<Map<string, string>> {
    const reports = new Map<string, string>();
    for (const key of await bb.storage.kv.list(REPORT_PREFIX)) reports.set(key.slice(REPORT_PREFIX.length), z.string().parse(await bb.storage.kv.get<unknown>(key)));
    return reports;
  }

  async function refresh(): Promise<void> {
    const hostId = await deps.hostId();
    // Nothing is judged in a DarkWake, and a minute into a full wake bb has started what came due in the sleep.
    if (!(await awakeWithNetwork(deps.host, hostId))) return;
    const reports = await reportsNow();
    const routines = await listRoutines(bb);
    const needed = new Set<string>();
    let whole = true;
    for (const routine of routines) {
      try {
        if (routine.problem === undefined) for (const threadId of await readRoutine(routine, reports, hostId)) needed.add(threadId);
        else if (routine.enabled !== false) await tellOnce(routine, `cannot run: bb reads its stored data as ${routine.problem}.`);
        else await forget(routine);
      } catch (cause) {
        whole = false;
        warnAwake(bb.log, `the routine ${routine.name} is not read`, cause);
      }
    }
    // What was kept of a routine that is gone goes, and a report goes once its run no longer counts.
    const ids = new Set(routines.map((each) => each.id));
    for (const key of await bb.storage.kv.list(TOLD_PREFIX)) if (!ids.has(key.slice(TOLD_PREFIX.length))) await bb.storage.kv.delete(key);
    if (whole) for (const threadId of reports.keys()) if (!needed.has(threadId)) await bb.storage.kv.delete(reportKey(threadId));
  }

  bb.background.schedule("routines", SLOW_READ_CRON, () => refresh().catch((cause) => warnAwake(bb.log, "the routines are not read", cause)));

  bb.agents.registerTool({
    name: RUN_FAILED,
    description:
      "Say that this run of a routine did not do its work, or did only part of it. why says in one line what was not done and what stopped it. The plugin brings it to the chief once, when no later run does the work; the user gets no notice. Call it before your last message.",
    presentation: { label: { pending: "Reporting the failed run", completed: "Reported the failed run" } },
    parameters: z.object({ why: line }),
    async execute({ why }, { threadId }) {
      if (!isAutomationRun(await bb.sdk.threads.get({ threadId }))) return refuse("This thread is no run of a routine.");
      await bb.storage.kv.set(reportKey(threadId), why);
      return "Kept. The chief hears of it when no later run does the work. End your turn with your last message.";
    },
  });

  return { refresh, runSession: RUN_SESSION };
}

export type Routines = ReturnType<typeof createRoutines>;
