// The sessions domain: how each session runs, and what moves a resting one.
// - The model and the reasoning level each kind of session runs on, from the plugin's sessions setting
//   (runAs, startedAs). The chief runs as its own kind; a task runs as its kind when it answers, and as its
//   tier when it changes a repo, light until it has one. A kind the setting does not name keeps what bb gives
//   it. A model or effort the user picks for a thread in bb, or names for a task the chief starts, wins over the setting.
// - Resets: a full context is cleared, and the task's record is the session's memory.
// - Send-on: a resting session whose move decides nothing is sent on (sendOn).
// - Stalls: a resting session that nothing sends on is found on the 20-second clock, and sent on (stalled.ts).
// - Waits: a step that waits on another thread, or a wait tied with visor_wait, ends once that thread's state ends it
//   (read/waits.ts), read when that state changes: its task written, its thread resting, closed or deleted. A wait tied
//   to a time ends on the plugin's 20-second clock (settleDue).
// - The user's stop holds a task, and their next word releases it.
// - A turn the machine's sleep cut is resumed once after a full wake (sleep-cut.ts).
// - A new task starts under the chief, running /run-task with its ask (startTask), or is saved for later (saved.ts).
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { CHIEF_CHANGED, CheckingState, HoldHow, NO_WAIT, type Hold, type HostClient, type Asked, type Part, type PermissionMode, type Task, type TaskKind, swarmSchema, threadWaits, UNTIL_TIME, type Tier } from "../../model/index.js";
import { code, messageOf, type Notice, type SendRule, reachedSince, reachedWith, userReachedSince, stoppedLast, typedSince, lastTalk, type TalkLine, type Kernel } from "../../kernel/index.js";
import { alreadySent, awaitsLanding, hasLanded, isDeferredHold, isWorking, landingStopped, moveOf, sentKeyOf, SETUP_REFUSAL, UNNAMED_WAIT, TASK_COMMAND } from "../../read/move.js";
import type { TurnFacts } from "../../read/turn.js";
import { isDue, readTicketWaitEnd, readWaitEnd, ticketUntilText, untilText, waitedOn, waitOfStep, type WaitTarget } from "../../read/waits.js";
import { readSetting } from "../../read/setting.js";
import { swarmBranch } from "../../read/split.js";
import { supervisorOf } from "../../read/supervisor.js";
import { sessionKindOf } from "../../read/tier.js";
import { createBackgroundWatch } from "./background.js";
export { BACKGROUND_WAIT_MS } from "./background.js";
export { createNow } from "./now.js";
export { FolderGit, folderGitOf, freshWorktree, setupStale, whereTaskRuns, worktreeFrom, type FolderGitOf, type SetupReads, type WhereTaskRuns } from "./where.js";
import { createSleepCuts } from "./sleep-cut.js";
import { createSaved, SAVE_AHEAD_MS } from "./saved.js";
import { createStalledWatch } from "./stalled.js";
import { createTurns } from "./turns.js";
import { restartForToolNames } from "./tool-names.js";

export type SpawnEnvironment = Parameters<BbPluginApi["sdk"]["threads"]["spawn"]>[0]["environment"];

/**
 * A task to start: its bb project, its kind and tier from its first moment, where it runs, its title until its session
 * names it, its ask after /run-task, and the model or effort the user named for it, if any.
 */
export interface TaskStart {
  projectId: string;
  kind: TaskKind;
  tier: Tier | null;
  environment: SpawnEnvironment;
  /** Null when the starter has no title yet: bb then shows the thread by its first message until visor_begin. */
  title: string | null;
  ask: string;
  /** What the chief started it on, kept on the task for the user to read; absent for a task the plugin starts. */
  asked?: Asked;
  lead?: boolean;
  /** The part of a swarm the task builds; absent for any other task. */
  part?: Part | null;
  named?: SessionRun;
  /** The deferral of a task saved for later: bb keeps its ask, and nothing runs until the user's word. */
  saved?: Hold;
}

/** What a session runs on, in the words of bb's spawn and update fields. */
const runSchema = z.object({ model: z.string().min(1).optional(), reasoningLevel: z.string().min(1).optional() }).strict();
export type SessionRun = z.infer<typeof runSchema>;

export const sessionsSchema = z
  .object({ chief: runSchema, lead: runSchema, light: runSchema, medium: runSchema, heavy: runSchema, answer: runSchema })
  .partial()
  .strict();
export type Sessions = z.infer<typeof sessionsSchema>;
export type SessionKind = keyof Sessions;

/**
 * The sessions setting, read; a value that cannot be read is an error, never a silent default. A key it no longer
 * reads is dropped and handed to ignored, which tells the user.
 */
export function readSessions(text: string, ignored: (unknown: readonly string[]) => void): Sessions {
  try {
    const read = readSetting(text, sessionsSchema);
    ignored(read.unknown);
    return read.value;
  } catch (cause) {
    throw new Error(
      `The visor plugin's sessions setting cannot be read (${messageOf(cause).split("\n")[0]}). \`bb plugin config visor\` shows it, and settings/README.md says its shape.`,
    );
  }
}

/** The move the plugin last sent a task's session on with: it sends each one once. */
export const sentOnKey = (threadId: string) => `sent-on:${threadId}`;

/** The waits the plugin sent a task's session to check with sendOnce, by key: it sends each one once. */
const sentOnceKey = (threadId: string) => `sent-once:${threadId}`;

/**
 * Whether a session rests on background work of its own: a command or an agent it started that still runs.
 * Claude Code starts the session's next turn when that work ends, so a session that waits on it is neither
 * sent on nor brought to the chief. A bb terminal does not count: its API does not tell a command that runs in it
 * from one that waits on the user's input.
 */
export async function waitsOnBackground(bb: BbPluginApi, threadId: string): Promise<boolean> {
  const [thread] = await bb.sdk.threads.list({ threadIds: [threadId], includeHidden: true, limit: 1 });
  return (thread?.activity.activeBackgroundCommandCount ?? 0) + (thread?.activity.activeBackgroundAgentCount ?? 0) > 0;
}

/** Where the plugin keeps the values it last put a thread on. */
export const runKey = (threadId: string) => `run:${threadId}`;

/** Where the plugin marks a thread started on a model or effort the user named: runAs never moves it. */
const namedKey = (threadId: string) => `run-named:${threadId}`;

/** Record the values the plugin started a thread on, so a later pick in bb tells from them. */
async function recordRun(bb: BbPluginApi, threadId: string, run: SessionRun | undefined): Promise<void> {
  if (run && (run.model || run.reasoningLevel)) await bb.storage.kv.set(runKey(threadId), run);
}

export type TaskStarter = Pick<SessionsDeps, "modeOf" | "keepWords" | "updateTask" | "chiefId"> & { sessions(): Promise<Sessions> };

/** Start a task under the chief, or a swarm's part under its lead, on its kind's model and effort, and answer its thread. */
export async function startTask(bb: BbPluginApi, deps: TaskStarter, { projectId, kind, tier, environment, title, ask, asked, lead = false, part = null, named, saved }: TaskStart): Promise<string> {
  const prompt = `${TASK_COMMAND} ${ask}`;
  const run = (await deps.sessions())[sessionKindOf({ kind, tier, swarm: lead })];
  // A spawn's values set the first turn only, and later turns take the last turn's: the user's next pick in bb carries on.
  const child = await bb.sdk.threads.spawn({
    ...run,
    ...named,
    projectId,
    permissionMode: await deps.modeOf(projectId),
    parentThreadId: supervisorOf({ part }, deps.chiefId()) ?? undefined,
    // bb wakes the parent only when the child fails, is interrupted or blocks on a card; the plugin wakes it when it can act (wakeFor).
    parentNotifications: "stuck",
    environment,
    // bb shows a thread with no title by its first message: the raw /run-task ask.
    ...(title ? { title } : {}),
    prompt,
    ...(saved ? { sendAt: Date.now() + SAVE_AHEAD_MS } : {}),
  });
  // The run comes first: a write of the task puts its thread on its tier's values, unless the run says the user named others.
  if (named?.model || named?.reasoningLevel) await bb.storage.kv.set(namedKey(child.id), true);
  else await recordRun(bb, child.id, run);
  // The kind, the tier, the swarm and the part are the task's from its first moment, so they come next: a part that
  // names no lead would land on main. The session's visor_begin keeps them.
  await deps.updateTask(child.id, (held) => ({ ...held, kind, tier, asked: asked ?? null, swarm: lead ? swarmSchema.parse({ branch: swarmBranch(child.id), split: [], threads: {} }) : null, part, hold: saved ?? held.hold }));
  // The ask is the plugin's wording, though bb shows it as the user's first message.
  await deps.keepWords(child.id, prompt);
  return child.id;
}

export function sameRun(a: SessionRun, b: SessionRun): boolean {
  return a.model === b.model && a.reasoningLevel === b.reasoningLevel;
}

export function runsOn(next: { model: string; reasoningLevel: string }, run: SessionRun): boolean {
  return (!run.model || run.model === next.model) && (!run.reasoningLevel || run.reasoningLevel === next.reasoningLevel);
}

/** How many of the user's last messages a reset keeps for the next context. */
const LAST_WORDS = 3;
/**
 * How many of the last messages of the chief's talk with the user its reset keeps: a question, its answer, a
 * follow-up, its answer, and one exchange more.
 */
const LAST_TALK = 6;

export interface SessionsDeps {
  /** The host: whether the machine is fully awake, for a turn its sleep cut. */
  host: HostClient;
  settings(): Promise<{ sessions: string; resetAt: number; chiefResetTokens: number }>;
  /** Tell the user of keys a JSON setting holds that the plugin no longer reads (the settings domain). */
  ignored(name: string, unknown: readonly string[]): void;
  notice: Kernel["notice"];
  /** The thread the plugin's own notices come from (the kernel). */
  senderId: Kernel["senderId"];
  readTask(threadId: string): Promise<Task | null>;
  updateTask(threadId: string, change: (task: Task) => Task): Promise<Task>;
  /** The threads of the open tasks (the tasks domain). */
  openThreads(): Promise<string[]>;
  /** Tell the user's channels when a thread's move changed (the tasks domain). */
  notify(threadId: string): void;
  /** Drop what the context domain handed a thread, after its context was cleared. */
  forget(threadId: string): Promise<void>;
  /** The chief's thread (the chief domain), or null before it loads. */
  chiefId(): string | null;
  /** Keep the last messages of the chief's talk with the user for its next context (the chief domain). */
  keepChiefTalk(talk: TalkLine[]): Promise<void>;
  /** The notes the chief keeps, each as a line numbered from 1, the number it keeps or drops it by (the chief domain). */
  chiefNotes(): readonly string[];
  /** A thread a wait is on, as bb lists it now, and its task (the tasks domain). */
  waitTarget(threadId: string): Promise<WaitTarget>;
  /** Ask the chief for its first pass again, as after its context was cleared (the chief domain). */
  wakeChiefFresh(): Promise<void>;
  /** Wake the chief for a thread's move (the chief domain); true when it was woken. */
  wakeChief(threadId: string): Promise<boolean>;
  /** Send the chief a notice about a task (the chief domain); it throws while there is no chief to tell. */
  notifyChief(threadId: string, content: Notice): Promise<void>;
  /** Refuse a message bb is about to send when the rule says so (the kernel). */
  gateSends(rule: SendRule): void;
  /** Why a task started in a bb project now would build on old code, or null (where.ts, setupStale). */
  staleSetup(projectId: string): Promise<string | null>;
  /** Run a stopped landing again once the fix it waited on landed (the landing domain). */
  landAfterFix(threadId: string): Promise<void>;
  /** Land or close a task whose session rests (the landing domain). */
  landRested(threadId: string): void;
  /** The permission mode a bb project's threads run in (the settings domain). */
  modeOf(projectId: string): Promise<PermissionMode>;
  keepWords: Kernel["keepWords"];
}

const SENTENCE_END = /(?<=\.)\s+/;
function sentOn(message: string): Notice {
  const [first = message, ...rest] = message.split(SENTENCE_END);
  return { title: first.replace(/\.$/, ""), next: [...rest, OR_REST].join(" ") };
}
/** What a session sent on does when nothing is left for it: it says why, so no surface has to guess it. */
const OR_REST = `When nothing is left that you can do now, say whose word you wait for and why with ${code("visor_rest")}, and end your turn.`;
const clearedNotice = (message: string, carry: readonly string[]): Notice => ({
  title: "Your context was cleared to keep it small, and the task goes on",
  lines: [`Call ${code("visor_show")} first: it holds the task and your notes.`, ...(carry.length > 0 ? ["Your notes:", ...carry.map((note) => `- ${note}`)] : [])],
  next: `${message} ${OR_REST}`,
});
const unclearedNotice = (message: string): Notice => ({ title: "Your context was not cleared, and the task goes on", next: `${message} ${OR_REST}` });

/** bb's kind of a queued row that re-submits a failed turn. */
const RETRY = "retry";
const HELD_RETRY = "This task is held: its retry waits until the hold ends.";
/**
 * How long until bb asks again by itself about a held task's queued retry. A message comes with the end of each hold,
 * and bb drops the retry its turn overtakes (or keeps it as Not sent, when the provider never took its input): only a
 * release whose message never arrives leaves the retry to go. 5 minutes bounds that wait, at one read of the task per
 * ask. No release calls bb's recheck: bb would take the retry up as the message starts its turn, keep it, and run a
 * second turn after.
 */
const HELD_RETRY_RECHECK_MS = 5 * 60_000;

/** bb's runtime failure on a thread whose workspace setup failed: a message to it starts a new setup, never a turn. */
const PROVISIONING = "provisioning";
/** The environment status under which bb's status message says why the setup failed and how to recover it. */
const ENVIRONMENT_ERROR = "error";

type Thread = Awaited<ReturnType<BbPluginApi["sdk"]["threads"]["get"]>>;
type SetupThread = Pick<Thread, "id" | "environmentId" | "runtime">;

const setupFailedOn = (thread: Pick<Thread, "runtime">): boolean => thread.runtime.failure === PROVISIONING;

export function createSessions(bb: BbPluginApi, deps: SessionsDeps) {
  const { notice, readTask, updateTask } = deps;
  const cuts = createSleepCuts(bb, deps);
  const saved = createSaved(bb, deps);
  const turns = createTurns(bb, { openThreads: deps.openThreads, isCut: cuts.isCut });

  async function read(): Promise<Sessions> {
    return readSessions((await deps.settings()).sessions, (unknown) => deps.ignored("sessions", unknown));
  }
  /** Record the values the plugin started a thread on, so a later pick in bb tells from them. */
  async function startedAs(threadId: string, run: SessionRun | undefined): Promise<void> {
    return recordRun(bb, threadId, run);
  }
  /**
   * Put a thread on a kind's model and effort from its next turn, when they differ from what the plugin
   * last put it on. A thread whose next turn runs on other values than those holds a pick the user made
   * in bb, and keeps it.
   */
  async function runAs(threadId: string, kind: SessionKind): Promise<void> {
    const run = (await read())[kind];
    if (!run || !(run.model || run.reasoningLevel)) return;
    if (await bb.storage.kv.get<boolean>(namedKey(threadId))) return;
    const put = await bb.storage.kv.get<SessionRun>(runKey(threadId));
    if (put) {
      if (sameRun(put, run)) return;
      const next = await bb.sdk.threads.defaultExecutionOptions({ threadId });
      if (next && !runsOn(next, put)) return;
    }
    await bb.sdk.threads.update({ threadId, ...run });
    await bb.storage.kv.set(runKey(threadId), run);
  }

  // ── Resets: the task's record is the memory, so a full context is cleared ──

  const resetKey = (threadId: string) => `reset:${threadId}`;
  /** Set once a task's build reset was asked: a task gets one, when its plan first comes into force. */
  const buildResetKey = (threadId: string) => `build-reset:${threadId}`;

  /**
   * A change task's build starts in a fresh context: mark its reset asked, so the end of this turn clears
   * the context and sends it on from visor_show. True when asked now; false when resets are off or the task
   * had its build reset already.
   */
  async function askBuildReset(threadId: string): Promise<boolean> {
    if (await bb.storage.kv.get<boolean>(buildResetKey(threadId))) return false;
    if (!(await askReset(threadId))) return false;
    await bb.storage.kv.set(buildResetKey(threadId), true);
    return true;
  }
  /**
   * Mark a session's reset asked inside its turn, so the end of this turn clears its context. False when resets
   * are off.
   */
  async function askReset(threadId: string): Promise<boolean> {
    const { resetAt } = await deps.settings();
    if (!resetAt || resetAt <= 0) return false;
    await bb.storage.kv.set(resetKey(threadId), "asked");
    return true;
  }
  const resetAsked = async (threadId: string) => (await bb.storage.kv.get<string>(resetKey(threadId))) === "asked";
  async function dropAsk(threadId: string): Promise<void> {
    await bb.storage.kv.set(resetKey(threadId), "");
    await bb.storage.kv.delete(askedAtKey(threadId));
  }
  const askedAtKey = (threadId: string) => `reset-asked-at:${threadId}`;
  /** What the plugin's ask for notes before a reset holds: the titled ask and the older labelled one both hold it. */
  const RESET_MARK = "context is cleared at the end of this turn";

  /**
   * At a turn's end: when the context is past the threshold (for the chief, also
   * past its token ceiling), ask the session
   * for its notes; at the end of the turn that ask started, clear the context. A
   * message queued before the ask runs its turn first, and that turn's end clears nothing. Whoever
   * holds the move then sends the next message, and the session starts from
   * visor_show. The chief keeps notes of the user's words the same way; its next
   * context holds them in its instructions, and it is woken at once to read the tasks again.
   */
  async function considerReset(threadId: string, working = false): Promise<void> {
    const { resetAt, chiefResetTokens } = await deps.settings();
    if (!resetAt || resetAt <= 0) return;
    const isChief = threadId === deps.chiefId();
    if (!isChief && !(await readTask(threadId))) return;
    const asked = await resetAsked(threadId);
    // While the session works, it is only told; its context is cleared when its turn ends.
    if (working && (asked || isChief)) return;
    // A clear starts a fresh provider conversation: a command or an agent the session started would end into the
    // old one. The clear waits for it, at the end of the turn its result starts.
    if (asked && (await waitsOnBackground(bb, threadId))) return;
    if (asked) {
      // An ask sent as a message clears at the end of its own turn, never before it reached the session. A build
      // reset asks inside the turn.
      const askedAt = await bb.storage.kv.get<number>(askedAtKey(threadId));
      if (askedAt !== undefined && !(await reachedWith(bb, threadId, askedAt, RESET_MARK))) return;
      // The notes hold what the session chose to keep; the user's last words are kept as they wrote them,
      // read before the clear so they never depend on what a clear leaves in the timeline.
      // The chief keeps the last messages of its talk with the user as well, its replies with them, before
      // the clear, so the first turn of its new context holds them.
      const lastWords = isChief ? [] : (await typedSince(bb, threadId, 0)).slice(-LAST_WORDS);
      if (isChief) await deps.keepChiefTalk(await lastTalk(bb, threadId, LAST_TALK));
      // bb refuses the clear while a message queued behind the ask starts its turn: the reset stays asked,
      // and the end of that turn clears. A refusal with no turn to end would keep the session asked, and so never
      // sent on: the ask is dropped, the session goes on in its full context, and a later turn's end asks again.
      let cleared = true;
      try {
        await bb.sdk.threads.clearContext({ threadId });
      } catch (cause) {
        if (isWorking(await bb.sdk.threads.get({ threadId }))) throw cause;
        bb.log.warn(`the context of ${threadId} is not cleared, and it goes on uncleared: ${String(cause)}`);
        cleared = false;
      }
      await dropAsk(threadId);
      // The chief, cleared, waits for no one: it is woken to read the tasks again from its notes. Uncleared, it keeps
      // its context and waits for its next wake.
      if (isChief) return cleared ? deps.wakeChiefFresh() : undefined;
      // An uncleared session keeps what it knows: no reset is counted, and it is only sent on.
      if (cleared) await deps.forget(threadId);
      const task = cleared ? await updateTask(threadId, (current) => ({ ...current, resets: current.resets + 1, lastWords })) : await readTask(threadId);
      if (!task) return;
      // A session reset in the middle of its own work goes on by itself. One that had handed
      // something over waits, as before, for whoever holds the move.
      const next = moveOf(task, { working: false, pending: false });
      if (next.action) {
        await markSent(threadId, sentKeyOf(next));
        await notice(threadId, cleared ? clearedNotice(next.action.message, task.carry) : unclearedNotice(next.action.message));
      }
      return;
    }
    // A held task is asked for its notes after the user's word resumes it: asking now would send it on.
    if (!isChief && (await readTask(threadId))?.hold) return;
    const { usage } = await bb.sdk.threads.context({ threadId });
    if (!usage || usage.modelContextWindow <= 0) return;
    const share = Math.round((usage.usedTokens / usage.modelContextWindow) * 100);
    const pastCeiling = isChief && chiefResetTokens > 0 && usage.usedTokens >= chiefResetTokens;
    if (share < resetAt && !pastCeiling) return;
    await bb.storage.kv.set(askedAtKey(threadId), Date.now());
    await bb.storage.kv.set(resetKey(threadId), "asked");
    const title = `Your ${RESET_MARK}`;
    await notice(
      threadId,
      isChief
        ? {
            title,
            lines: [
              `It holds ${Math.round(usage.usedTokens / 1000)}k tokens, ${share}% of its window.`,
              `The tasks, the decision record, your notes and the last messages of your talk with the user stay. Add with ${code("visor_chief_carry_over")} the short-lived state none of them holds and you would need, each with its end.`,
              ...(deps.chiefNotes().length > 0
                ? [`Read each note you keep again, and name each number in keep or drop in that call: one that no longer holds rides into every next context.`, ...deps.chiefNotes()]
                : []),
            ],
            next: "Do nothing else, and end your turn with one line.",
          }
        : {
            title,
            lines: [
              `It is ${share}% full, and the task goes on in a fresh one.`,
              `The task's record keeps the intent, the plan, the steps with their proof and every decision. Save only what it does not hold and you would need: ${code("visor_carry_over")}, in short notes.`,
            ],
            next: working
              ? `Finish the step you are on and record it with ${code("visor_step")}. Then save the notes, start nothing new, and end your turn with one line: you are sent on again right after.`
              : "Do nothing else, and end your turn with one line.",
          },
      { mode: working ? "steer-if-active" : "queue-if-active" },
    ).catch(async (cause) => {
      await dropAsk(threadId);
      throw cause;
    });
  }
  /** What a rest settles before the chief hears of it, in this order: the user's word and stop, their answer, a clear, and the next move. True when it sent the session on. */
  async function settleRest(threadId: string, restedAt: number, of = replacedOf(threadId)): Promise<boolean> {
    // A steer starts no turn, so the user's word in the turn that ended is read here, before a stop after it holds the task.
    const resumed = await resumeOnWord(threadId, true);
    await holdOwnStop(threadId);
    // The landing read this rest while the hold stood, so it reads it again, once a stop after the steer holds the task.
    if (resumed) deps.landRested(threadId);
    await settleAnswer(threadId, restedAt);
    await endRest(threadId);
    await considerReset(threadId);
    return sendOn(threadId, { of });
  }
  /** When each thread's task was last replaced whole: a send begun before, or for a rest before, is not made. */
  const replaced = new Map<string, number>();
  /** The move each thread is sent on with, while bb takes it. */
  const handing = new Map<string, Promise<unknown>>();
  const replacedOf = (threadId: string) => replaced.get(threadId) ?? 0;
  /** When each thread last came to rest, as this load of the plugin heard it. */
  const lastRest = new Map<string, number>();
  /** The threads whose rest is being worked on. */
  const restWork = new Set<string>();
  bb.events.on("thread.idle", ({ thread }) => {
    const restedAt = Date.now();
    restWork.add(thread.id);
    void (async () => {
      // The plugin's own stop (its restart for the tools' new names) is no stop press of the user's, and the restart
      // sends the session on itself: a move sent now starts a turn before bb confirms the stop, which then fails.
      if (ownStops.delete(thread.id)) {
        await stopsAnswered(thread.id, restedAt);
        deps.notify(thread.id);
        return;
      }
      lastRest.set(thread.id, restedAt);
      // The chief is woken only when it can act, and never for a move the plugin just sent.
      // bb tells of a rest some time after it, and the thread it gives is as it was at the rest.
      if (!(await settleRest(thread.id, restedAt, Math.min(replacedOf(thread.id), thread.updatedAt)))) {
        await deps.wakeChief(thread.id).catch((cause) => bb.log.warn(`the chief is not woken for ${thread.id}: ${String(cause)}`));
      }
      await settleWaiters(thread.id);
      deps.notify(thread.id);
    })()
      .catch((cause) => bb.log.warn(`idle work not done for ${thread.id}: ${String(cause)}`))
      .finally(() => restWork.delete(thread.id));
  });
  for (const event of ["thread.archived", "thread.deleted"] as const) {
    bb.events.on(event, ({ thread }) => {
      void settleWaiters(thread.id).catch((cause) => bb.log.warn(`waits not woken for ${thread.id}: ${String(cause)}`));
    });
  }

  /** The threads the plugin stopped itself, until bb says each rests. */
  const ownStops = new Set<string>();
  const restartForNewNames = (threadIds: readonly string[]) =>
    restartForToolNames(bb, threadIds, {
      ownStop: (threadId) => (ownStops.add(threadId), () => void ownStops.delete(threadId)),
      notice: deps.notice,
      notifyChief: deps.notifyChief,
    });

  /**
   * The session rested on the user's answer: the report or drafts it held ask again, unless the answer withdrew them.
   * An answer given after this rest, a held task and one whose background work runs keep the hold until a later rest.
   */
  async function settleAnswer(threadId: string, restedAt: number): Promise<void> {
    const rested = (task: Task | null) => task !== null && task.settling !== null && task.settling <= restedAt && !task.hold;
    if (!rested(await readTask(threadId))) return;
    if (isWorking(await bb.sdk.threads.get({ threadId })) || (await waitsOnBackground(bb, threadId))) return;
    await updateTask(threadId, (latest) => (rested(latest) ? { ...latest, settling: null } : latest));
  }

  /** Until when the stops of a thread are answered: one held its task, came while a hold stood, or was the plugin's own. */
  const stopsAnsweredKey = (threadId: string) => `stops-answered:${threadId}`;
  const stopsAnswered = (threadId: string, at: number) => bb.storage.kv.set(stopsAnsweredKey(threadId), at);

  /** The user's stop press in a task's thread holds the task, as the chief's stop does: the plugin sends it on no more. */
  async function holdOwnStop(threadId: string): Promise<void> {
    const task = await readTask(threadId);
    if (!task) return;
    // The hold that stands answers every stop so far: its release is not undone by one of them.
    if (task.hold) return stopsAnswered(threadId, Date.now());
    const stoppedAt = await stoppedLast(bb, threadId);
    if (stoppedAt === null || stoppedAt <= ((await bb.storage.kv.get<number>(stopsAnsweredKey(threadId))) ?? -1)) return;
    await updateTask(threadId, (latest) =>
      latest.hold ? latest : { ...latest, hold: { how: HoldHow.stopped, by: "user", why: "You stopped it in its thread.", at: Date.now(), resumes: "user", quote: null } },
    );
    await stopsAnswered(threadId, stoppedAt);
  }

  /**
   * A held task resumes once a message reaches it that is neither the chief's own nor its lead's: the user's, or the plugin's on their press.
   * A deferred one resumes on the user's own message alone: a notice or another thread's message never ends a deferral.
   * So does a task held while its session worked, at that turn's end (`turnEnded`): a notice steered into the turn brings nothing back.
   * True when it released the hold.
   */
  async function resumeOnWord(threadId: string, turnEnded = false): Promise<boolean> {
    // The press that sends a saved task's ask from bb's own queue is the user's word, and leaves no message of theirs.
    await saved.started(threadId);
    const task = await readTask(threadId);
    if (!task?.hold) return false;
    const since = task.hold.at;
    const reached = turnEnded || isDeferredHold(task.hold) ? await userReachedSince(bb, threadId, since) : await reachedSince(bb, threadId, since, [deps.chiefId(), task.part?.lead ?? null], { startedTurn: true });
    if (!reached) return false;
    const released = task.hold;
    const after = await updateTask(threadId, (latest) => (latest.hold?.at === released.at ? { ...latest, hold: null } : latest));
    return !after.hold;
  }
  bb.events.on("thread.active", ({ thread }) => {
    void resumeOnWord(thread.id).catch((cause) => bb.log.warn(`hold not released for ${thread.id}: ${String(cause)}`));
    void endRest(thread.id).catch((cause) => bb.log.warn(`the reason of the rest not ended for ${thread.id}: ${String(cause)}`));
  });

  /**
   * A reason for a rest ends once a message reaches the session from anyone but the plugin: whoever wrote knows what it
   * waited for, and the session says anew why it rests after it. The plugin's own notices end none, its ask for notes
   * before a reset included, as they answer nothing. What it was last sent on is forgotten with it.
   */
  async function endRest(threadId: string): Promise<void> {
    const task = await readTask(threadId);
    if (!task?.rest || !(await reachedSince(bb, threadId, task.rest.at, [await deps.senderId()]))) return;
    await forgetSent(threadId, task.rest.at);
  }

  /**
   * Keep a task's record of a failed workspace setup in step with bb's thread: the failure is recorded, and told to
   * the chief once, with bb's reason; a thread no longer failed clears it. True while the setup has failed.
   * A notice that does not reach the chief leaves the record untold, so the next read tells the chief again.
   */
  async function syncSetup(thread: SetupThread, error: string | null): Promise<boolean> {
    const task = await readTask(thread.id);
    if (!task) return false;
    if (!setupFailedOn(thread)) {
      if (task.setupFailed) await updateTask(thread.id, (latest) => ({ ...latest, setupFailed: null }));
      return false;
    }
    if (task.setupFailed?.told) return true;
    const environment = thread.environmentId ? await bb.sdk.environments.get({ environmentId: thread.environmentId }) : null;
    const reason = (environment?.status === ENVIRONMENT_ERROR ? environment.statusMessage : null) || error || "bb gave no reason.";
    // The write claims the notice, so two reads at once tell the chief once.
    let claimed = false;
    await updateTask(thread.id, (latest) =>
      latest.setupFailed?.told ? latest : ((claimed = true), { ...latest, setupFailed: { reason, at: latest.setupFailed?.at ?? Date.now(), told: true } }),
    );
    if (!claimed) return true;
    try {
      await deps.notifyChief(thread.id, {
        title: "bb could not set up this task's workspace",
        lines: [`bb's full account: ${code(`bb thread log ${thread.id}`)}${thread.environmentId ? ` and ${code(`bb environment get ${thread.environmentId}`)}` : ""}.`],
        data: { intro: "bb's reason", lines: [reason] },
        next: "The plugin sends the task nothing, and bb refuses your messages to it, until a turn starts on it. Bring it to the user: recovering a workspace is their act.",
      });
    } catch (cause) {
      await updateTask(thread.id, (latest) => (latest.setupFailed ? { ...latest, setupFailed: { ...latest.setupFailed, told: false } } : latest));
      throw cause;
    }
    return true;
  }
  bb.events.on("thread.failed", ({ thread, error }) => {
    void syncSetup(thread, error)
      .then((failed) => failed && deps.notify(thread.id))
      .catch((cause) => bb.log.warn(`setup failure not recorded for ${thread.id}: ${String(cause)}`));
  });
  // A message from the chief or the plugin to a task whose setup failed would only start a new setup that fails.
  // A message with no sender thread and no plugin goes: the user's own, typed or pressed, or their words the chief
  // passes on, as it may follow a recovery. visor_chief_decide refuses such a task by itself.
  deps.gateSends(async ({ thread, senderThreadId, originPluginId }) => {
    if (!setupFailedOn(thread) || (senderThreadId === null && originPluginId === null)) return null;
    return (await readTask(thread.id)) ? SETUP_REFUSAL : null;
  });
  // A held task starts no turn from a retry in bb's queue, whoever holds it: the retry waits there until
  // the hold ends. A message beside it in the queue goes, and takes the retry with it. An inline retry has no row yet: bb queues it by its time and asks again when it is due.
  deps.gateSends(async ({ thread, queuedMessages }) => {
    if (queuedMessages.length === 0 || !queuedMessages.every((each) => each.payload.kind === RETRY)) return null;
    return (await readTask(thread.id))?.hold ? { wait: HELD_RETRY, recheckAt: Date.now() + HELD_RETRY_RECHECK_MS } : null;
  });

  /** Keep the move a session was last sent on, or null for none. Each window then reads it: that mark alone tells a row that goes on by itself from one that rests there again. */
  async function markSent(threadId: string, move: string | null): Promise<void> {
    if (((await bb.storage.kv.get<string>(sentOnKey(threadId))) || null) === move) return;
    await bb.storage.kv.set(sentOnKey(threadId), move ?? "");
    bb.realtime.publish(CHIEF_CHANGED, {});
  }

  /**
   * The task's move when a resting session is sent on with it: it only sends it on, decides nothing, and was not sent
   * yet. A turn on its way already (a retry, a message in bb's queue, a sleep the plugin resumes from) goes on by itself,
   * and a turn that failed for good is the user's, as their list says: neither gives one.
   */
  async function unsentMove(threadId: string, turn: TurnFacts | null) {
    const task = await readTask(threadId);
    const next = task && moveOf(task, { working: false, pending: false, turn });
    if (!next?.action || next.group !== "needs-you" || next.fact) return null;
    return alreadySent(await bb.storage.kv.get<string>(sentOnKey(threadId)), next) ? null : { key: sentKeyOf(next), message: next.action.message };
  }

  /**
   * Send a resting session on when its move only sends it on and decides
   * nothing: the next step, the report, a plan, the pull request draft, failing
   * checks, a review. Each move is sent once: a session that stops on the same
   * move again stopped for a reason, and the move stays with the user.
   * A session whose clear is asked waits for it, unless it goes on uncleared.
   */
  async function sendOn(threadId: string, { uncleared = false, of = replacedOf(threadId) } = {}): Promise<boolean> {
    if (deps.chiefId() === threadId) return false;
    const thread = await bb.sdk.threads.get({ threadId });
    if (thread.archivedAt || isWorking(thread)) return false;
    if (await syncSetup(thread, null)) return false;
    if (!uncleared && (await resetAsked(threadId))) return false;
    if (await waitsOnBackground(bb, threadId)) return false;
    // The task is read last: it can change while bb answers.
    const next = await unsentMove(threadId, await turns.turnOf(threadId));
    if (!next || replacedOf(threadId) !== of) return false;
    const handed = markSent(threadId, next.key).then(() => notice(threadId, uncleared ? unclearedNotice(next.message) : sentOn(next.message)));
    handing.set(threadId, handed);
    await handed.finally(() => handing.delete(threadId));
    return true;
  }

  /** An accepted task whose landing the rest starts, which no hold and no later report's check keeps back. */
  async function landingWaits(threadId: string): Promise<boolean> {
    const task = await readTask(threadId);
    return task !== null && awaitsLanding(task) && !task.hold && task.checking?.state !== CheckingState.running;
  }

  const CLEAR_ASKED = "a clear that is asked";
  const LANDING_WAITS = "a landing that waits to start";
  const stalled = createStalledWatch(bb, {
    openThreads: deps.openThreads,
    chiefId: deps.chiefId,
    stalledOn: async (threadId) => {
      if (await resetAsked(threadId)) return CLEAR_ASKED;
      return (await unsentMove(threadId, null))?.key ?? ((await landingWaits(threadId)) ? LANDING_WAITS : null);
    },
    atRestWork: (threadId) => restWork.has(threadId) || ownStops.has(threadId),
    retry: async (threadId) => {
      // An answer given after a rest is not heard at that rest: a rest the plugin did not hear settles none.
      if (!(await settleRest(threadId, lastRest.get(threadId) ?? 0)) && (await landingWaits(threadId))) deps.landRested(threadId);
    },
    goOnUncleared,
  });
  async function goOnUncleared(threadId: string): Promise<void> {
    const uncleared = await resetAsked(threadId);
    if (uncleared) {
      await dropAsk(threadId);
      bb.log.warn(`the context of ${threadId} is not cleared: its ask did not end in a clear, and is dropped`);
    }
    try {
      // A stop that cannot be read throws, and sends nothing: the user can have stopped the session.
      await holdOwnStop(threadId);
      await sendOn(threadId, { uncleared });
    } catch (cause) {
      // Marked as sent, its row says it rests, so the user sees that it stopped.
      const next = await unsentMove(threadId, null);
      if (next) await markSent(threadId, next.key);
      bb.log.warn(`${threadId} is not sent on, and its row says it rests: ${String(cause)}`);
    }
  }

  /**
   * Send a resting session a notice once per key: a wait that only the session can check, such as checks that
   * waited on someone outside past an hour. A session that works or is held is not sent it, nor one that waits on its
   * background work unless the notice is about that work: it is then sent it with a clear asked as well, which that work holds.
   */
  async function sendOnce(threadId: string, key: string, content: Notice, { despiteBackground = false } = {}): Promise<boolean> {
    if (deps.chiefId() === threadId) return false;
    const thread = await bb.sdk.threads.get({ threadId });
    if (thread.archivedAt || isWorking(thread)) return false;
    if (await syncSetup(thread, null)) return false;
    if (!despiteBackground && ((await resetAsked(threadId)) || (await waitsOnBackground(bb, threadId)))) return false;
    const task = await readTask(threadId);
    if (!task || task.hold) return false;
    const sent = (await bb.storage.kv.get<string[]>(sentOnceKey(threadId))) ?? [];
    if (sent.includes(key)) return false;
    await bb.storage.kv.set(sentOnceKey(threadId), [...sent, key]);
    await notice(threadId, content);
    return true;
  }

  const watchBackground = createBackgroundWatch(bb, { openThreads: deps.openThreads, readTask, chiefId: deps.chiefId, notifyChief: deps.notifyChief, sendOnce });

  async function moved(threadId: string): Promise<void> {
    if (!(await sendOn(threadId))) await deps.wakeChief(threadId);
  }
  /** The task was replaced whole (`bb visor set`): what was sent, seen or is on its way for the one before says nothing of it. */
  async function dropSent(threadId: string): Promise<void> {
    replaced.set(threadId, Math.max(Date.now(), replacedOf(threadId) + 1));
    // Whoever replaces the task then reads in bb whether that message came.
    await handing.get(threadId)?.catch(() => undefined);
    stalled.forget(threadId);
    await stopsAnswered(threadId, Date.now());
    await markSent(threadId, null);
  }
  /** Forget the move the session was last sent on, so the same move later is sent again, and the reason it rested with: the one given at `restAt`, or the one that stands. */
  async function forgetSent(threadId: string, restAt?: number): Promise<void> {
    const at = restAt ?? (await readTask(threadId))?.rest?.at;
    if (at !== undefined) await updateTask(threadId, (latest) => (latest.rest?.at === at ? { ...latest, rest: null } : latest));
    await markSent(threadId, null);
  }

  async function sentMoves(): Promise<Record<string, string>> {
    const ids = await deps.openThreads();
    const sent = await Promise.all(ids.map(async (id) => [id, (await bb.storage.kv.get<string>(sentOnKey(id))) ?? ""] as const));
    return Object.fromEntries(sent.filter(([, text]) => text !== ""));
  }

  /** A wait that ended. on: the thread whose output tells what happened, or null for a ticket's status or a time. landed: its target landed. */
  type EndedWait = { on: string | null; step: boolean; landed: boolean; line: string };
  /**
   * End each wait of a task that its target's state ends, and tell the session: a waiting step goes back to todo,
   * a wait tied with visor_wait is dropped, one on a time once that time came. A step's wait on a ticket ends on the task's tickets as last read. A
   * held task keeps its waits until its hold is released. What ended is decided inside the task's write, so two
   * settles at once tell the session once.
   */
  async function settle(waiterId: string): Promise<void> {
    const task = await readTask(waiterId);
    if (!task || task.hold) return;
    const targets = new Map<string, WaitTarget>();
    for (const on of waitedOn(task)) targets.set(on, await deps.waitTarget(on));
    const name = (on: string, given: string | null) => `${given ?? UNNAMED_WAIT} (${code(on)})`;
    const threadEnd = (step: Task["steps"][number]) => {
      const target = step.state === "waiting" && step.waitsOn ? targets.get(step.waitsOn) : undefined;
      return target ? readWaitEnd(waitOfStep(target), target) : null;
    };
    const now = Date.now();
    const waitEnd = (wait: Task["waits"][number]) => {
      if (wait.until === UNTIL_TIME) return isDue(wait, now) ? "came" : null;
      const target = targets.get(wait.on);
      return target ? readWaitEnd(wait, target) : null;
    };
    // A task none of whose waits ended is not written: a write moves its On you and the chief's queue.
    const anyStepEnds = task.steps.some((step) => threadEnd(step) || readTicketWaitEnd(step, task.tickets));
    if (!anyStepEnds && !task.waits.some((wait) => waitEnd(wait))) return;
    const ended: EndedWait[] = [];
    const settled = await updateTask(waiterId, (latest) => {
      if (latest.hold) return latest;
      ended.length = 0;
      const steps = latest.steps.map((step, index) => {
        const how = threadEnd(step);
        const ticket = readTicketWaitEnd(step, latest.tickets);
        if (how && step.waitsOn) ended.push({ on: step.waitsOn, step: true, landed: false, line: `Step ${index + 1} waited on ${name(step.waitsOn, step.waitsOnName)}, which ${how}.` });
        else if (ticket && step.waitsOnTicket) ended.push({ on: null, step: true, landed: false, line: `Step ${index + 1} waited until ${ticketUntilText(step.waitsOnTicket)}: ${ticket}.` });
        else return step;
        return { ...step, ...NO_WAIT, state: "todo" as const };
      });
      const waits = latest.waits.filter((wait) => {
        const how = waitEnd(wait);
        if (wait.until === UNTIL_TIME) {
          const held = latest.steps.findIndex((step) => step.title === wait.holds);
          if (how) ended.push({ on: null, step: false, landed: false, line: `You waited until ${untilText(wait)}, to ${wait.reason}: that time ${how}.${held < 0 ? "" : ` It held your step ${held + 1}.`}` });
          return !how;
        }
        const target = targets.get(wait.on)?.task;
        if (how) ended.push({ on: wait.on, step: false, landed: target ? hasLanded(target) : false, line: `You waited on ${name(wait.on, wait.onName)} until ${untilText(wait)}, to ${wait.reason}: it ${how}.` });
        return !how;
      });
      return ended.length === 0 ? latest : { ...latest, steps, waits };
    });
    if (ended.length === 0) return;
    await forgetSent(waiterId);
    // A stopped landing tied to a fix lands again by itself once every fix it waited on landed. The landing is what the
    // session held back, so the session is not sent on for it. A wait on a time or a ticket that ended beside it is told
    // first: the landing then runs once that turn rests.
    const fixes = ended.filter((each) => each.on !== null);
    const lands = landingStopped(settled) && threadWaits(settled.waits).length === 0 && fixes.length > 0 && fixes.every((each) => each.landed);
    const told = lands ? ended.filter((each) => each.on === null) : ended;
    if (told.length > 0) await tellEnded(waiterId, told);
    if (lands) await deps.landAfterFix(waiterId);
  }

  async function tellEnded(waiterId: string, ended: readonly EndedWait[]): Promise<void> {
    const ons = [...new Set(ended.flatMap((each) => (each.on ? [each.on] : [])))];
    const then = [
      ...(ended.some((each) => each.step) ? ["carry each step on with visor_step"] : []),
      ...(ended.some((each) => !each.step) ? ["do what you held back, or say why it no longer holds"] : []),
    ].join(", and ");
    await notice(waiterId, {
      title: ended.length === 1 ? "A wait of yours ended" : "Waits of yours ended",
      lines: ended.map((each) => each.line),
      next: ons.length > 0 ? `Read what it did with ${ons.map((on) => code(`bb thread output ${on}`)).join(" and ")}. Then ${then}.` : `${then[0]!.toUpperCase()}${then.slice(1)}.`,
    });
  }

  /** A task's landing, its steps or its hold changed: settle its own waits, and each open task that waits on it. */
  async function taskChanged(threadId: string): Promise<void> {
    await settle(threadId);
    await settleWaiters(threadId);
  }

  async function settleWaiters(targetId: string): Promise<void> {
    for (const threadId of await deps.openThreads()) {
      if (threadId === targetId) continue;
      const task = await readTask(threadId);
      if (task && waitedOn(task).has(targetId)) await settle(threadId);
      if (task?.asked?.first?.on === targetId) await saved.readFirst(threadId);
    }
  }

  /** Settle each open task with a wait on a time that came: a time sends no event, so the 20-second clock reads it (server.ts). */
  async function settleDue(): Promise<void> {
    const now = Date.now();
    for (const threadId of await deps.openThreads()) {
      const task = await readTask(threadId);
      if (task?.waits.some((wait) => wait.until === UNTIL_TIME && isDue(wait, now))) await settle(threadId).catch((cause) => bb.log.warn(`the wait on a time of ${threadId} not ended: ${String(cause)}`));
    }
  }

  /** Settle each of these tasks once: a target's change that came while the plugin was not loaded sent no event. */
  async function settleAll(threadIds: readonly string[]): Promise<void> {
    for (const threadId of threadIds) {
      await settle(threadId)
        .then(() => saved.readFirst(threadId))
        .catch((cause) => bb.log.warn(`waits not read at load for ${threadId}: ${String(cause)}`));
    }
    await saved.load(threadIds);
  }
  // A session that works for a long stretch never reaches a turn's end: look at it once a minute while it runs.
  const lookedAt = new Map<string, number>();
  bb.events.on("experimental_thread.events", ({ thread }) => {
    if (thread.status !== "active") return;
    const now = Date.now();
    if (now - (lookedAt.get(thread.id) ?? 0) < 60_000) return;
    lookedAt.set(thread.id, now);
    void considerReset(thread.id, true).catch((cause) => bb.log.warn(`reset not asked for ${thread.id}: ${String(cause)}`));
  });

  /**
   * Send on each of these threads with a move the plugin missed while it was not loaded (a reload, a send that
   * threw): the chief no longer presses one, and a resting session would otherwise wait on nobody.
   */
  async function sendMissed(threadIds: readonly string[]): Promise<void> {
    for (const threadId of threadIds) {
      await endRest(threadId).then(() => sendOn(threadId)).catch((cause) => bb.log.warn(`not sent on at load for ${threadId}: ${String(cause)}`));
    }
  }

  /** Start a task, or save one: what a saved one waits for first can have happened while it was made. */
  async function start(task: TaskStart): Promise<string> {
    const threadId = await startTask(bb, { ...deps, sessions: read }, task);
    if (task.saved) await saved.readFirst(threadId).catch((cause) => bb.log.warn(`what ${threadId} waits for first not read: ${String(cause)}`));
    return threadId;
  }

  return { read, runAs, startedAs, startTask: start, askBuildReset, askReset, resetAsked, moved, sendOnce, watchBackground, watchStalled: stalled.watch, settleWaiters, settleAll, settleDue, taskChanged, dropSent, forgetSent, sentMoves, sendMissed, takeUp: saved.takeUp, restartForNewNames, turnOf: turns.turnOf, turnHandlers: turns.handlers, waitsOnBackground: (threadId: string) => waitsOnBackground(bb, threadId) };
}
