// Whose move a task is, and what the move is, as a function of the task's
// state. Nothing here is a session's own account of itself: the plan, the
// steps, the decisions and the pull requests say where the task stands. What
// the chief may do with a move is in chief.ts, the chief's queue of moves in
// queue.ts, and the sidebar's groups in sidebar.ts.
import { CheckingState, DECIDED_KINDS, HoldHow, isUnlinkedWait, threadWaits, timeOf, landsOn, LandStage, itemKey, RestOn, type Rest, type AnswerArtifact, type Hold, type Interview, TICKET_KEYS, type Decision, type TurnWait, WaitsOn, type DecidedKind, type Pull, type PullThread, type RepliesArtifact, type Step, type Task, type Wait } from "../model/index.js";
import { brainstormRuns, brainstorms, drawsSaid, nextNumber, waitingRound } from "./brainstorm.js";
import { agreeKey, AGREE_MOVE, reactKey, reactMove, answerKey, answerMove, ASK_LIST, asksOf, commentsOnYou, isLive, livePulls, type AskEntry } from "./asks.js";
import { awaitsMerge, mergeRefusal, textDiffers } from "./merge.js";
import { HeldBy, heldBy, isHeld, waitingDecisions } from "./held.js";
import { checkingOf, currentOf, doneLines, interviewRuns, sizingRefusal } from "./interview.js";
import { planCovers } from "./tier.js";
import { runningGo } from "./goes.js";
import { endsAlone, TurnHold, turnOf, type TurnFacts, type TurnThread } from "./turn.js";
import { partsIn, partsLeft, takeBranch } from "./split.js";
import { undoneRefusal } from "./withdraw.js";
import { comingSaid } from "./time.js";
import { landingLine, landingNow, PULL_STAGES, PullStage, pullStageOf, stageOfPull, stoppedLine } from "./landing.js";

export type MoveGroup = "needs-you" | "working" | "waiting" | "resting";
/** The panes of a task by id, with the name of the stage that draws each: the plan and the steps are both Build's. */
export const TASK_PANES = { intent: "Intent", plan: "Build", task: "Build", built: "Evaluate", answer: "Answer", pulls: "Land" } as const;
export type TaskTabId = keyof typeof TASK_PANES;

/**
 * What the Answer sheet draws: the task's answer, read against its done-when lines; or, once a switch made it a change
 * task, the research's answer against the research's own, which no one decides any more.
 */
export function answerShown(task: Task | null | undefined): { artifact: AnswerArtifact; done: string[]; replaced: boolean } | null {
  if (task?.answer) return { artifact: task.answer, done: doneLines(task), replaced: false };
  if (task?.replaced) return { artifact: task.replaced.answer, done: task.replaced.done, replaced: true };
  return null;
}

export function panesOf(task: Task | null | undefined): TaskTabId[] {
  const shows: Record<TaskTabId, boolean> = {
    intent: intentPaneShows(task),
    plan: Boolean(task?.plan),
    task: taskPaneShows(task ?? null),
    built: Boolean(task?.built),
    // A task that became a change task keeps its answer for reading.
    answer: answerShown(task) !== null,
    pulls: Boolean(task && (task.pulls || task.opened.length > 0)),
  };
  return (Object.keys(TASK_PANES) as TaskTabId[]).filter((pane) => shows[pane]);
}
/** What a move of the user's asks of them, in the order they take it: a press in a pane that decides, an answer in their own words to a session's question, or an act of their own, a word to the chief included. */
export const ASKS = ["decide", "answer", "do"] as const;
export type Ask = (typeof ASKS)[number];

export interface Move {
  group: MoveGroup;
  /** One phrase, its verb first when the move is the user's: for a decision, the presses that take it. */
  text: string;
  /** What the move asks of the user; null when the move is not theirs. */
  ask: Ask | null;
  /** The one act the user takes from the task's header: its label, what it tells the thread, and what Claude does then, as the task's list says it ("draft the plan"). */
  action: { label: string; message: string; next: string } | null;
  tab: TaskTabId;
  /** When a wait on someone or something else began, in ms; null when the move is no such wait or its start is unknown. */
  since: number | null;
  /**
   * A landing's line with its time in words, which goes between before and after; null when the move is no landing or
   * its start is unknown. The text leaves the time out: it stays the same from one minute to the next.
   */
  timed: { before: string; after: string } | null;
  /**
   * What the plugin sends the session on with once, when the text alone does not tell one break from the next: a
   * pull request's failing run, its conflicting head, its open comments, its change request. Absent: the text.
   */
  key?: string;
  /** Set on a wait or an end that nobody is on, so it is the user's: which of the calm cases it is. */
  nobody?: Nobody;
  /** What a move read from a fact outside the task's stages is, for the surfaces that say it in words of their own; absent on every other move. */
  fact?: MoveFact;
}

/**
 * The facts a move is read from beside the task's stages: the command of a Go that runs or asks for input, what holds the
 * session's turn, a turn that said and did nothing for long (longNowOf, now.ts), the reason a session or the chief gave
 * for a rest (restMove), or a session that rests again where the plugin had sent it on, and gave no reason (onceSent).
 */
export const MoveFact = { runs: "runs", prompts: "prompts", quiet: "quiet", rests: "rests", unsaid: "unsaid", ...TurnHold } as const;
export type MoveFact = (typeof MoveFact)[keyof typeof MoveFact];

/**
 * The states that read calm while nobody was on them: a merge a branch rule blocks, a pull request nobody was asked to
 * review or that is not ready, checks that run past a day, a pull request closed without a merge, a wait no link ends,
 * and a thread closed in bb before its finished work landed.
 */
export const Nobody = { blocked: "blocked", unasked: "unasked", checks: "checks", closedPull: "closed-pull", noLink: "no-link", closedThread: "closed-thread" } as const;
export type Nobody = (typeof Nobody)[keyof typeof Nobody];
/** How long GitHub's checks run before nobody can be thought to be on them, in ms: a day, past every usual run. */
export const CHECKS_LATE_MS = 24 * 60 * 60 * 1000;

export type MoveLine = Pick<Move, "text" | "timed">;

/** A line whose time ends it: "Landing: check, 3 min". */
export const timedAtEnd = (text: string): MoveLine => ({ text, timed: { before: `${text},`, after: "" } });

/** The move said in other words: the place of a time in its old line has none in a new one. */
export function retold(move: Move, text: string): Move {
  return text === move.text ? move : { ...move, text, timed: null };
}

/** The move's line as the user reads it: with its time, as long as its stage has run, when it says one. */
export function timedText(move: MoveLine, time: string): string {
  return move.timed ? [move.timed.before, time, move.timed.after].filter((part) => part !== "").join(" ") : move.text;
}

export interface ThreadState {
  working: boolean;
  /** A card of bb's own waits in the thread: a permission or a question. */
  pending: boolean;
  /** The thread is archived: the task is closed, and nothing is asked of anyone. */
  archived?: boolean;
  /** A background command or agent of the session still runs after its turn ended: the plugin sends it on no sooner. */
  background?: boolean;
  /** How many of those are helper agents: with no command beside them, the row says that helpers work. */
  helpers?: number;
  /** The task's run waits for a heavy-suite slot (bin/heavy-suite): who holds it, and since when it waits, in ms. */
  slotWait?: { holder: string; since: number } | null;
  /** The thread was started with /run-task, has no task record yet, and its session waits for a turn or runs one (startsTask). */
  starting?: boolean;
  /** The session came to rest a moment ago, or its command ended: the plugin sends it on now, if its move does (SETTLE_MS). */
  settling?: boolean;
  /** What holds the session's next turn, as bb says it (turn.ts): a failure, a retry, a place, its machine. */
  turn?: TurnFacts | null;
  /**
   * The move the plugin last sent the session on with, or null when it sent none: a move that only sends Claude on is
   * then the plugin's, or a stop. Absent where the plugin's own reads decide what to send, which take the move as it is.
   */
  sent?: string | null;
  /** An ask that the session's work hides stays in view: the chief has it under Automatic, or the user does (queue.ts, openState). */
  open?: boolean;
  /** The moment the state is read at, in ms, for a wait that lasts too long; now where it is absent. */
  now?: number;
}

/** What bb's sidebar says of a thread, as threadStateOf reads it. */
export interface ThreadFacts extends TurnThread {
  /** The thread's first message, as bb stores it. */
  titleFallback?: string | null;
  hasPendingInteraction: boolean;
  activity: { backgroundCommands: number; backgroundAgents: number };
}

export const isWorking = (thread: { status: string } | undefined): boolean => thread?.status === "active" || thread?.status === "starting";

/** The command that starts a task in a new thread: the chief's visor_chief_start and the user both send it as the first message. */
export const TASK_COMMAND = "/run-task";
/** The task command's older names: a thread started under one before the rename is still a task. */
export const OLD_TASK_COMMANDS = ["/work"] as const; // name-check: stored text
/** A thread's session waits for a turn or runs one: bb's status for a thread created and not yet run is pending. */
const IN_A_TURN = new Set(["pending", "starting", "active"]);
export const inATurn = (thread: { status?: string } | undefined): boolean => IN_A_TURN.has(thread?.status ?? "");
/**
 * Whether a thread is a task on its way: its first message is /run-task, and its session waits for a turn or runs one. Its
 * task record comes only after bb lists the thread, so until then the thread is drawn as a task that starts. A /run-task
 * thread that rests with no record (its session refused the task) reads so again on each later turn.
 */
export const startsTask = (thread: { titleFallback?: string | null; status?: string } | undefined): boolean =>
  thread?.titleFallback?.split(/\s/, 1)[0] === TASK_COMMAND && inATurn(thread);

/** A thread's state from what the sidebar says of it; a thread it does not hold reads as idle. */
export function threadStateOf(thread: ThreadFacts | undefined, archived: boolean, slotWait: ThreadState["slotWait"] = null, turnWait: TurnWait | null = null, settling = false): Required<Omit<ThreadState, "sent" | "now" | "open">> {
  return {
    working: isWorking(thread),
    pending: thread?.hasPendingInteraction === true,
    archived,
    background: (thread?.activity.backgroundCommands ?? 0) + (thread?.activity.backgroundAgents ?? 0) > 0,
    helpers: (thread?.activity.backgroundCommands ?? 0) > 0 ? 0 : (thread?.activity.backgroundAgents ?? 0),
    slotWait,
    starting: startsTask(thread),
    settling,
    turn: turnOf(thread, turnWait),
  };
}

export interface Progress {
  done: number;
  /** The steps counted: every surface that says "step 2 of 5" reads this one. */
  total: number;
  /** The first step that is not done; null when every step is. */
  next: { step: Step; number: number } | null;
}

/**
 * Where the steps stand. Before the task landed, a step marked afterLanding is never next and is not counted: the
 * session hands the Built report over while it waits, and the plugin sends the session on to it once the task landed.
 * Such a step comes last in a plan (read/plan.ts), so a step's number is its place in either count.
 */
export function progressOf(steps: readonly Step[], landed: boolean): Progress {
  const counted = landed ? steps : buildSteps({ steps });
  const at = counted.findIndex((step) => step.state !== "done");
  const next = at < 0 ? null : counted[at];
  return {
    done: counted.filter((step) => step.state === "done").length,
    total: counted.length,
    next: next ? { step: next, number: at + 1 } : null,
  };
}

/** The four stages every task passes, in order, as its list's rows: the Track draws one segment for each. The plan is the Build stage's draft. */
export const STAGES = ["Intent", "Build", "Evaluate", "Land"] as const;
const BUILD_STAGE = STAGES.indexOf("Build");
const BUILT_STAGE = STAGES.indexOf("Evaluate");
const LAND_STAGE = STAGES.indexOf("Land");
export function whoseStage(move: Pick<Move, "group">): "you" | "claude" | "other" {
  return move.group === "needs-you" ? "you" : move.group === "working" ? "claude" : "other";
}
export function allMerged(task: Pick<Task, "opened">): boolean {
  return task.opened.length > 0 && task.opened.every((pull) => pull.state === "merged");
}

/**
 * When the task's work landed, in ms: its last change to the landed phase, which a step done after the landing moves on,
 * else the landing's own time, else the read that first saw its last pull request merged, as a merged one is never read
 * again. Null when it did not land, or when no record says when.
 */
export function landedAt(task: Pick<Task, "land" | "opened" | "phases">): number | null {
  const onMain = task.land?.state === "landed";
  if (!onMain && !allMerged(task)) return null;
  const changed = [...task.phases].reverse().find((each) => each.phase === "landed")?.at;
  if (changed !== undefined) return changed;
  if (onMain) return task.land!.at;
  const reads = task.opened.map((pull) => pull.readAt).filter((at) => at !== null);
  return reads.length > 0 ? Math.max(...reads) : null;
}

/** Whether the task is merged and its one move after the merge ran: nothing about it is read again. */
export function mergeOver(task: Pick<Task, "opened" | "mergeHandled">): boolean {
  return allMerged(task) && task.mergeHandled;
}

/** An accepted task on a project that lands on main, whose landing stopped and waits on one of its two ways out (landing.ts waysOut). */
export function landingStopped(task: Pick<Task, "built" | "landing" | "land">): boolean {
  return task.built?.status === "approved" && task.landing === "main" && task.land?.state === "stopped";
}

/** A stopped landing on a run the chief started: it is the user's, as the chief runs a landing again only once. */
export function chiefRunStopped(task: Pick<Task, "built" | "landing" | "land">): boolean {
  return landingStopped(task) && task.land?.ranBy === "chief";
}

/**
 * Whether the task is past its landing: the plugin landed it, every pull request merged, or its accepted report changed
 * no repo. A task opened again for a change is not: its next Built report lands anew.
 */
export function hasLanded(task: Pick<Task, "opened" | "land" | "built" | "landing" | "pulls" | "reopened">): boolean {
  if (task.reopened) return false;
  return task.land?.state === "landed" || allMerged(task) || nothingToLand(task);
}

/** An accepted task on a project that lands on main whose landing waits to start: never tried, or blocked on its session. Merged pull requests landed it. */
export function awaitsLanding(task: Pick<Task, "built" | "landing" | "land" | "reopened" | "opened">): boolean {
  if (task.built?.status !== "approved" || task.landing !== "main" || task.reopened || allMerged(task)) return false;
  return task.land === null || task.land.state === "blocked";
}

/**
 * Whether the task ended its work: it is past its landing, it finished as a mechanic task, or it holds steps that are
 * all done. A task closed short of these was given up, and its card stays where it is.
 */
export function hasEnded(task: Pick<Task, "opened" | "land" | "built" | "landing" | "pulls" | "reopened" | "finished" | "steps">): boolean {
  return hasLanded(task) || (task.finished !== null && !stoppedShort(task)) || (task.steps.length > 0 && task.steps.every((step) => step.state === "done"));
}

/** Whether a mechanic task finished with part of its ask left undone: it waits on the user, and never closes by itself. */
export function stoppedShort(task: Pick<Task, "finished">): boolean {
  return (task.finished?.left.length ?? 0) > 0;
}

/** The steps marked afterLanding that are not done: they hold a landed task open until the session runs them. */
export function afterLandingLeft(task: Pick<Task, "steps">): Step[] {
  return task.steps.filter((step) => step.afterLanding && step.state !== "done");
}

/**
 * Where a task stands on its track: the index of the stage in hand, or STAGES.length once it is finished. Finished
 * is what moveOf ends on: closed, landed, every pull request merged, no repo changed, or the answer agreed.
 */
export function stageOf(task: Task | null | undefined, archived = false): number {
  if (archived) return STAGES.length;
  if (!task) return 0;
  // A landed task whose after-landing steps are left is still in its Land stage.
  if (hasLanded(task)) return afterLandingLeft(task).length > 0 ? LAND_STAGE : STAGES.length;
  if (task.answer?.status === "approved") return STAGES.length;
  if (task.reopened) return BUILD_STAGE;
  if (task.pulls || task.opened.length > 0 || task.land) return LAND_STAGE;
  if (task.built || task.answer) return BUILT_STAGE;
  if (task.plan || task.steps.length > 0) return BUILD_STAGE;
  return 0;
}

/** The move while a report's check runs: the plugin's, whether or not the session works beside it. */
export const CHECK_RUNS = "The plugin runs the check";
const INTENT_STAGE = STAGES.indexOf("Intent");
const sentBack = (artifact: { status: string } | null) => artifact?.status === "sent-back";
const withdrawn = (artifact: { status: string } | null) => artifact?.status === "withdrawn";
const OVER_STAGE = STAGES.length;
/** The steps of the build: a step that runs only after the landing belongs to Land. */
export const buildSteps = (task: { steps: readonly Step[] }) => task.steps.filter((step) => !step.afterLanding);

/**
 * The stage the task's list holds in hand, as the sidebar's Track draws it: an index into STAGES (an answer task's
 * Research and Answer at Build's and Evaluate's), or STAGES.length once the task is over. It is further back than
 * stageOf after a send-back or a changed intent.
 */
export function stageInHand(task: Task | null | undefined, archived: boolean): number {
  if (archived) return OVER_STAGE;
  if (!task) return INTENT_STAGE;
  // The intent is asked, or it changed and is asked again: everything after it waits. A task with nothing made yet
  // stands on its intent until it is found.
  const interview = task.interview;
  const asked = interviewRuns(interview);
  const nothingYet = !task.plan && task.steps.length === 0 && !task.built && !task.answer && task.opened.length === 0;
  if (asked || (nothingYet && sizingRefusal(task) !== null)) return INTENT_STAGE;
  const stage = stageOf(task);
  if (stage >= OVER_STAGE) return OVER_STAGE;
  // A plan that waits for the user, or that they sent back, is the build's draft again, whatever was built or drafted before.
  if (task.plan && task.plan.status !== "approved") return BUILD_STAGE;
  // A build step added after the drafts withdrew them: the build is in hand again until it is done.
  if (withdrawn(task.pulls) && undoneRefusal(task) !== null) return BUILD_STAGE;
  // A report that waits again on the user is evaluated again, whatever was drafted from it.
  if (stage === LAND_STAGE) return task.built?.status === "waiting" ? BUILT_STAGE : LAND_STAGE;
  if (sentBack(task.built) || sentBack(task.answer)) return BUILD_STAGE;
  // A task opened again for a change builds it until its next report waits on the user.
  if (task.reopened) return task.built?.status === "waiting" ? BUILT_STAGE : BUILD_STAGE;
  if (task.built?.status === "approved") return LAND_STAGE;
  // Every step is done and nothing stands handed over: Claude writes the report or the answer, or its check runs. A
  // report or an answer a step back withdrew is written again once the steps it went back to are done.
  const steps = buildSteps(task);
  const built = steps.length > 0 && steps.every((step) => step.state === "done");
  if (withdrawn(task.built) || withdrawn(task.answer)) return built ? BUILT_STAGE : BUILD_STAGE;
  if (task.built || task.answer || built) return BUILT_STAGE;
  return BUILD_STAGE;
}

/**
 * What Claude does in the stage in hand while its session works, in the words of that stage: the sidebar's line, the
 * task's list and the chief read it here. Three moves name their stage in words of their own and do not ask it: the
 * interview's (Intent), a landing on main and what stopped it (Land), and a landing through pull requests.
 */
export function claudeDoes(task: Task, stage: number): string {
  const { next } = progressOf(task.steps, hasLanded(task));
  const onStep = next ? `Claude works on step ${next.number}` : null;
  if (stage === INTENT_STAGE) {
    // A mechanic task has no intent to find: with no step yet, all it holds is its ask.
    if (task.kind === "mechanic") return "Claude does what you asked";
    if (!task.grounding) return READS_CODE;
    if (!task.brief) return "Claude writes the brief";
    if (brainstorms(task)) {
      const waits = waitingRound(task.interview);
      return waits ? `Claude works on round ${waits.number}` : drawsSaid(task.interview);
    }
    return task.interview && checkingOf(task.interview).length > 0 ? "Claude checks the next question against your last answer" : "Claude finds the intent";
  }
  if (stage === BUILD_STAGE) {
    if (task.plan?.status === "sent-back") return "Claude revises the plan";
    if (task.plan?.status === "withdrawn") return "Claude proposes the plan again";
    if (task.built?.status === "sent-back") return "Claude fixes what you sent back";
    if (task.answer?.status === "sent-back") return "Claude researches your reply";
    // Steps no plan in force covers wait for one, as a task whose tier rose: Claude writes that first (planCovers).
    if (onStep && planCovers(task)) return onStep;
    if (!task.plan || !planCovers(task)) return "Claude drafts the plan";
    return task.reopened ? "Claude works on the change" : "Claude works on the plan";
  }
  if (stage !== OVER_STAGE && heldBy(task) === HeldBy.answer) return "Claude works on your answer";
  if (stage === BUILT_STAGE) {
    if (task.kind === "answer") return task.answer?.status === "waiting" ? "Claude works on the answer" : "Claude writes the answer";
    if (task.checking?.state === CheckingState.running) return CHECK_RUNS;
    if (task.checking?.state === CheckingState.refused) return "Claude fixes what the check refused";
    return task.built?.status === "waiting" ? "Claude works on the report" : "Claude writes the report";
  }
  const landedOnMain = task.land?.state === "landed";
  if (stage === LAND_STAGE) return landedOnMain && onStep ? `Landed: ${onStep}` : (onStep ?? "Claude is working");
  if (landedOnMain) return "Landed: Claude is working";
  if (task.answer?.status === "approved") return "Agreed: Claude is working";
  return "Claude is working";
}

/**
 * Whether the Build sheet shows: from the first step that starts, or from the start on a mechanic task, which has no
 * intent or plan to agree. Once shown it stays, as buildStarted never goes back when a step returns to todo. A task
 * handed over (Built or later) shows it even when it records no started step.
 */
export function taskPaneShows(task: Task | null): boolean {
  if (!task) return false;
  return task.kind === "mechanic" || task.buildStarted !== null || task.steps.some((step) => step.state !== "todo") || stageOf(task) >= BUILT_STAGE;
}

export function intentPaneShows(task: Task | null | undefined): boolean {
  return !!task && task.kind !== "mechanic";
}

/**
 * The pane that draws a task's question, its Go and its move's act, whatever stage is in hand: Intent before a plan, then
 * the Build sheet, which draws the plan while it is the build's draft and the steps once it is approved and they run. The
 * task's list says a question on this pane's stage (workflow.ts).
 */
export function homeOf(task: Task | null | undefined): TaskTabId {
  if (!task) return "task";
  const runs = taskPaneShows(task);
  if (task.plan && (task.plan.status !== "approved" || !runs)) return "plan";
  return runs ? "task" : "intent";
}

/** A pane to take something in, or the stage's pane while the Build sheet is not there yet. */
export function shownPane(task: Task | null | undefined, pane: TaskTabId): TaskTabId {
  return pane === "task" ? homeOf(task) : pane;
}

/** The move of a task held by the user, or by the chief with Automatic Off: only the user's word resumes it. */
export const HELD = "Held: resume it";
/** Whether the user paused or stopped the task and nothing else on it asks them: it stands in For later. A hold of the chief's that waits on their word is theirs to decide, and stays in Needs you. */
export const pausedByUser = (task: Pick<Task, "hold"> | null | undefined, move: Pick<Move, "text">): boolean => task?.hold?.by === "user" && move.text === HELD;
/** The move of a task whose workspace bb could not set up: a message starts no turn, and the chief has bb's recovery command. */
export const SETUP_FAILED = "Workspace setup failed";
/** What a sender reads when bb refuses its message to such a task, and what the chief reads when it would decide on one. */
export const SETUP_REFUSAL =
  "bb could not set up this task's workspace, so a message starts a new setup and never a turn. The user recovers the workspace; their own message to the thread still goes.";
/** The move of a thread started with /run-task whose task record has not come yet. */
export const STARTS_TASK = "Claude starts the task";
/** A deferred task's move: the user put it off, and only their word brings it back. */
export const DEFERRED = "Deferred";
/** A deferred task whose session still works: it ends its turn at a safe point. */
export const DEFERRED_ENDING = "Claude ends its turn: you deferred it";

/** Whether a hold is the user's deferral: it holds the task until their word, and no one else's. */
export const isDeferredHold = (hold: Hold | null | undefined): hold is Hold => hold?.how === HoldHow.deferred;

/** The press a thread's menu offers beside Defer: Hold for an open task, Resume for one paused or stopped. */
export const HoldPress = { hold: "hold", resume: "resume" } as const;
export type HoldPress = (typeof HoldPress)[keyof typeof HoldPress];

/**
 * Which hold press a thread's menu shows, or null: none on a thread with no task, a closed thread or the chief's,
 * and none on a deferred task, which comes back through Bring back or Undefer.
 */
export function holdPressOf(task: Pick<Task, "hold"> | null | undefined, closed: boolean, chief: boolean): HoldPress | null {
  if (!task || closed || chief || isDeferredHold(task.hold)) return null;
  return task.hold ? HoldPress.resume : HoldPress.hold;
}
/** The moves of the user's whose words are fixed, which a task's row says in a sentence of its own (row.ts). */
export const CARD_IN_THREAD = "Answer the card in the thread";
export const FIND_INTENT = "Send Claude on to find the intent";
export const DRAW_ROUND = "Send Claude on to draw the next round";
export const SIZE_TASK = "Send Claude on to size the task";
export const FINISH_ASK = "Send Claude on to finish the ask";
export const STOPPED_SHORT = "Stopped short: end it, or start what is left";
const BLOCKED_FIX = "Claude fixes what stopped the landing";
export const LANDING_UNSET = "Name how this project lands in the visor plugin's projects setting: until then nothing is drafted or landed";

const START_STEP = "Start step ";
const GO_ON_WITH_STEP = "Go on with step ";

/**
 * Whether the plugin already sent the session on with this move: the move it last sent reads the same, or it
 * started the step this move goes on with. A session that stopped in a step it was sent to start stopped for a
 * reason, as one that stopped on the same move did: it is not sent on again.
 */
export function alreadySent(sent: string | null | undefined, move: Pick<Move, "text" | "key">): boolean {
  if (!sent) return false;
  const { text } = move;
  return sent === sentKeyOf(move) || (text.startsWith(GO_ON_WITH_STEP) && sent === START_STEP + text.slice(GO_ON_WITH_STEP.length));
}

/**
 * A move that sends Claude on, once the plugin sent it: the session rests there again and nobody said why, so going on
 * is the user's word. Any other move stays as it is.
 */
export const onceSent = (sent: string | null | undefined, move: Move): Move =>
  move.action && move.group === "needs-you" && !move.fact && alreadySent(sent, move) ? { ...move, fact: MoveFact.unsaid } : move;

/** What the plugin keeps of a move it sent the session on with: a new failing run, head or conversation is a new move. */
export const sentKeyOf = (move: Pick<Move, "text" | "key">): string => (move.key === undefined ? move.text : `${move.text}\n${move.key}`);

/**
 * The most characters a wait's who takes on the sidebar's move line, so "Waits on" and it stay on
 * one line at 390 wide on a task row under the chief's, the narrowest (the gallery's wrapped check measures it).
 * visor_step refuses a longer note.
 */
export const WHO_MAX = 18;
/** How a wait's line starts: a step's, and a pull request's checks'. */
const STEP_WAIT = "Waits on";
/** Who a wait waits on while its thread has no ticket key and no title yet: never its raw thread id. */
export const UNNAMED_WAIT = "a task not named";
/** The move of a session that read nothing yet. */
export const READS_CODE = "Claude reads the ticket and the code";
/** The move of a session that waits on the plugin's background ticket reads. */
export const TICKET_READS_WAIT = `${STEP_WAIT} ticket reads`;
/** How a landing's wait for the repo's turn behind another task's landing starts its line. */
export const LANDS_AFTER = "Lands after";
/** How a slot wait's line starts: who it names holds the heavy-suite slot the task's run waits for. */
export const SLOT_WAIT = "Slot held by";
const SLOT_WHO_MAX = WHO_MAX - (SLOT_WAIT.length - STEP_WAIT.length);
export const LANDS_AFTER_WHO_MAX = WHO_MAX - (LANDS_AFTER.length - STEP_WAIT.length);
/** The room "Checks: " leaves its who before the wait's time on a phone's nested row (the gallery's wrapped and cut checks measure it). */
const CHECKS_WHO_MAX = 17;
/** Where a note's prose goes on past who it names: its first clause. */
const CLAUSE_END = /[,;.:]\s|\s(?:then|to|for|until|before|after|so)\s/i;

/** The who of a wait note: the note without a leading "Waits on", which a session often writes itself. */
export const whoOfNote = (note: string | null): string => note?.trim().replace(/^waits on\s+/i, "").replace(/\.$/, "") ?? "";

/**
 * Who or what a wait is on, in at most WHO_MAX characters: a note stored before notes were held short says it in
 * prose, so it gives way to the ticket keys it names, then to its first clause, then to its first words.
 */
export function whoOf(note: string | null, room = WHO_MAX): string {
  const who = whoOfNote(note);
  if (who === "") return "someone else";
  if (who.length <= room) return who;
  return shortWho(who.replace(/^the\s+/i, ""), room);
}

/** A who too long for its room: the ticket keys it names (the first and how many more, when all do not fit), else its first clause, else its first words. */
function shortWho(who: string, room: number): string {
  if (who.length <= room) return who;
  const named = [...new Set(who.match(TICKET_KEYS) ?? [])];
  const all = named.join(", ");
  const [first, ...more] = named;
  const keys = all.length <= room || more.length === 0 ? all : `${first} +${more.length}`;
  const clause = who.split(CLAUSE_END)[0]!;
  const fits = [keys, clause].find((text) => text !== "" && text.length <= room);
  return fits ?? `${who.slice(0, room).replace(/\s+\S*$/, "")}…`;
}

/** The time that ends the first of these waits, in ms; null when none is on a time. */
function soonest(waits: readonly Wait[]): number | null {
  const times = waits.map(timeOf).filter((at) => at !== null);
  return times.length > 0 ? Math.min(...times) : null;
}
export const leadWait = (waits: readonly Wait[]): Wait | undefined => threadWaits(waits)[0] ?? waits.find((wait) => timeOf(wait) === soonest(waits));
/** The time a waiting step waits for, in ms: the soonest of the open waits that hold it. Null when it waits on a thread or a ticket. */
export function stepTimeOf(step: Pick<Step, "title" | "state" | "waitsOn" | "waitsOnTicket">, waits: readonly Wait[]): number | null {
  if (step.state !== "waiting" || step.waitsOn || step.waitsOnTicket) return null;
  return soonest(waits.filter((wait) => wait.holds === step.title));
}
/** A wait on a time, as a move and the page say it: "Waits until 26 Dec, 23:00". */
export const waitsUntil = (at: number): string => `Waits until ${comingSaid(at)}`;

/** The line of a wait and since when: on a time the line names its end, and how long it lasted says nothing. */
type WaitLine = Pick<Move, "text" | "since">;
const untilLine = (at: number): WaitLine => ({ text: waitsUntil(at), since: null });
function stepWaitLine(step: Step, waits: readonly Wait[]): WaitLine {
  const at = stepTimeOf(step, waits);
  return at === null ? { text: `${STEP_WAIT} ${whoOf(step.waitsOnName ?? step.note)}`, since: step.since } : untilLine(at);
}
/** The move's line of a wait tied with visor_wait: who it waits on, or until when. */
function tiedWaitLine(wait: Wait): WaitLine {
  const at = timeOf(wait);
  return at === null ? { text: `${STEP_WAIT} ${whoOf(wait.onName ?? UNNAMED_WAIT)}`, since: wait.since } : untilLine(at);
}

/**
 * The step a task rests on when it waits on others with no waitsOn link: nothing wakes the session when what it waits
 * on happens. Null when the move is another's, or the step is linked or held by an open wait.
 */
export function unlinkedWaitOf(task: Task, at: Pick<Move, "nobody">): { step: Step; number: number } | null {
  const { next } = progressOf(task.steps, hasLanded(task));
  if (!next || !isUnlinkedWait(next.step, task.waits)) return null;
  return at.nobody === Nobody.noLink ? next : null;
}

/** Why the session rests on a move that would send it on, or null when nobody said, or said it of another move. */
export const restOn = (task: Pick<Task, "rest"> | null | undefined, move: Pick<Move, "text" | "key" | "action">): Rest | null =>
  task?.rest && move.action && alreadySent(task.rest.move, move) ? task.rest : null;

/** Whether a background command of the session changes the move: it goes on past a send-on and past a reason to rest, and no other move reads it. */
export const readsBackground = (move: Pick<Move, "action" | "fact">): boolean => move.action !== null || move.fact === MoveFact.rests;

/** Who a rest on the chief waits for: a part's supervisor is its lead. */
export const supervisorName = (task: Pick<Task, "part">): string => (task.part ? "lead" : "chief");

/** The move of a rest whose reason was given: whoever it names has it, and the session is not sent on. */
function restMove(task: Task, rest: Rest): Move {
  const said = { since: rest.at, fact: MoveFact.rests };
  switch (rest.on) {
    case RestOn.user: return { ...move("needs-you", rest.needs), ...said };
    case RestOn.chief: return { ...move("waiting", `Waits for the ${supervisorName(task)}`), ...said };
    case RestOn.other: return { ...move("needs-you", rest.needs), ...said, nobody: Nobody.noLink };
  }
}

const move = (
  group: MoveGroup,
  text: string,
  tab: TaskTabId = "task",
  action: Move["action"] = null,
  ask: Ask | null = group === "needs-you" ? "do" : null,
): Move => ({ group, text, ask, action, tab, since: null, timed: null });
/** A move sent once per what breaks it (a run, a head, the open comments): a head not read yet sends it once on its text. */
const keyed = (key: string | null, ...args: Parameters<typeof move>): Move => (key ? { ...move(...args), key } : move(...args));

export function moveOf(task: Task | null | undefined, thread: ThreadState): Move {
  const placed = movePlaced(task, thread);
  return { ...placed, tab: shownPane(task, placed.tab) };
}

/** How the line of a command that waits for the user's input starts: what its terminal asks follows. */
export const TERMINAL_ASKS = "Answer the terminal:";
/** What a Go's command is called on every surface: by the system it runs on, which the user ticked. */
export const commandName = (go: Pick<Decision, "go">): string => (go.go ? `The command for ${go.go.target.name}` : "The command");

/**
 * The move of a task while the command of a Go runs in its terminal, or null when what the task's stages say comes
 * first. A command that asks for input stops until it has it, so it comes before every other ask. One that only runs
 * takes the place of a send-on, of a pause and of a wait a session wrote by hand: nothing is sent on, and no wait is
 * called stale, before it ends. What the user has to decide, and what Claude or the plugin does beside it, stay.
 */
function commandMove(task: Task, thread: ThreadState, next: Move): Move | null {
  const go = runningGo(task);
  if (!go) return null;
  if (go.goAsks) return { ...move("needs-you", `${TERMINAL_ASKS} ${go.goAsks.text}`), since: go.goAsks.at, fact: MoveFact.prompts };
  const stepWaits = progressOf(task.steps, hasLanded(task)).next?.step.state === "waiting";
  const asksUser = next.group === "needs-you" && !next.action && next.text !== HELD && !stepWaits;
  if (thread.working || thread.pending || asksUser || next.group === "working") return null;
  if (asksOf(task, false).length > 0) return null;
  const text = `${commandName(go)} runs in the terminal`;
  return { ...move("working", text), ...timedAtEnd(text), since: go.answeredAt, fact: MoveFact.runs };
}

/** What follows once a paused or rested task goes on: the step it takes up, and what comes after the last one. */
export function goesOnSaid(task: Task): string {
  const landed = hasLanded(task);
  const { next, total } = progressOf(task.steps, landed);
  if (next?.step.state !== "todo") return "Claude takes it up where it stopped.";
  if (next.number < total) return "Claude does it, then goes on to the next.";
  return landed ? "Claude does it, then the task is done." : task.kind === "answer" ? "Claude does it, then the answer comes to you." : "Claude does it, then the finished work comes to you.";
}

/** Since when a task waits, or was set aside, as its sheet's quiet line says it; `time` is how long ago that was. */
export const waitedSaid = (held: boolean, time: string | null): string => (time === null ? (held ? "Set aside" : "Waits") : held ? `Set aside ${time} ago` : `Waits for ${time}`);

/** The line of each hold of a session's turn. A retry and a place say more on a row, which has their time and reason (row.ts). */
export const TURN_TEXT: Record<TurnHold, string> = {
  [TurnHold.failed]: "Claude stopped on an error",
  [TurnHold.retries]: "Waits to try Claude's turn again",
  [TurnHold.asleep]: "Waits for the laptop to wake up",
  [TurnHold.queued]: "Claude's turn starts soon",
  [TurnHold.undelivered]: "A message did not reach Claude",
  [TurnHold.stopping]: "Claude is stopping",
  [TurnHold.setsUp]: "bb sets up the task's folder",
  [TurnHold.host]: "Waits for the machine the task runs on",
};
const TURN_WAITS: ReadonlySet<TurnHold> = new Set([TurnHold.retries, TurnHold.asleep, TurnHold.host]);

/**
 * The move of a task whose session's turn is held, or null when the hold changes nothing: the user has something to
 * take, or the task waits on someone else anyway. A turn that failed for good keeps the act that sends Claude on.
 */
function turnMove(turn: TurnFacts, thread: ThreadState, next: Move): Move | null {
  const text = TURN_TEXT[turn.hold];
  const claudes = thread.working || next.action !== null || next.text === BLOCKED_FIX;
  if (!claudes || (next.group === "needs-you" && !next.action)) return null;
  if (!endsAlone(turn.hold)) return thread.working ? null : { ...move("needs-you", text, next.tab, next.action), since: turn.since, fact: turn.hold };
  // A message bb holds with a reason waits for that; one it holds with none starts its turn in a moment.
  const waits = TURN_WAITS.has(turn.hold) || (turn.hold === TurnHold.queued && turn.reason !== null);
  return { ...move(waits ? "waiting" : "working", text, next.tab), since: turn.since, fact: turn.hold };
}

/** The move of a session that came to rest a moment ago with work left: the plugin sends it on now. */
export const GOES_ON = "Claude goes on";

/** What Claude's own work after its turn is, on a row and in the task's list. */
function backgroundText(helpers: number, step: number | undefined): string {
  const what = helpers === 0 ? "Claude runs a command" : helpers === 1 ? "Claude's helper works" : `Claude's ${helpers} helpers work`;
  return step === undefined ? what : `${what} on step ${step}`;
}

function movePlaced(task: Task | null | undefined, thread: ThreadState): Move {
  let next = moveAtRest(task, thread);
  if (thread.archived || isDeferredHold(task?.hold)) return next;
  // A thread with no task asks nothing of anyone here: it says that it failed, and stays where it is.
  if (!task) return thread.turn && !thread.working && !thread.pending && !thread.starting && !endsAlone(thread.turn.hold) ? { ...next, text: TURN_TEXT[thread.turn.hold], fact: thread.turn.hold } : next;
  if (next.text === SETUP_FAILED) return next;
  const command = commandMove(task, thread, next);
  if (command) return command;
  const turned = thread.turn ? turnMove(thread.turn, thread, next) : null;
  if (turned) return turned;
  const rest = thread.working ? null : restOn(task, next);
  if (thread.settling && !thread.working && next.action && !rest) return move("working", GOES_ON);
  // A session whose run only waits for a heavy-suite slot waits on its holder, unless the user has something to take.
  const asksUser = next.group === "needs-you" && !next.action;
  if (thread.slotWait && (thread.working || thread.background) && !asksUser) {
    return { ...move("waiting", `${SLOT_WAIT} ${whoOf(thread.slotWait.holder, SLOT_WHO_MAX)}`), since: thread.slotWait.since };
  }
  // A session whose background command runs is still at work: the move it would be sent on with is Claude's.
  if (thread.background && next.group === "needs-you" && next.action) {
    const step = progressOf(task.steps, hasLanded(task)).next;
    return move("working", backgroundText(thread.helpers ?? 0, step?.number));
  }
  // A session that holds an act with visor_wait is not sent on past it: the plugin tells it when the wait ends.
  const wait = leadWait(task.waits);
  if (wait && !thread.working && next.group === "needs-you" && next.action) {
    return { ...move("waiting", ""), ...tiedWaitLine(wait) };
  }
  // A session told to wait on the plugin's background ticket reads is not sent on: the reads-ended notice wakes it.
  if (task.reads && !thread.working && next.group === "needs-you" && next.action) {
    return { ...move("waiting", TICKET_READS_WAIT), since: task.reads.since };
  }
  // A swarm's lead builds nothing while a part is out, and the swarm works on, also when the lead's own step waits on a part: the plugin wakes it for what the parts bring (domains/swarm).
  const sentOn = next.group === "needs-you" ? next.action : null;
  if (task.swarm && !thread.working && (sentOn || (next.group === "waiting" && !task.hold))) {
    if (partsLeft(task).length > 0) return { ...move("working", partsIn(task.swarm)), since: task.swarm.startedAt };
    if (sentOn && task.plan?.status === "approved" && !task.built) next = { ...next, action: { ...sentOn, message: `${takeBranch(task.swarm, task.repos)} ${sentOn.message}` } };
  }
  if (rest) return restMove(task, rest);
  if (thread.sent !== undefined && !thread.working && next.group === "needs-you" && next.action) {
    const stopped = onceSent(thread.sent, next);
    return stopped.fact ? stopped : move("working", GOES_ON, next.tab);
  }
  return next;
}

function moveAtRest(task: Task | null | undefined, thread: ThreadState): Move {
  // The record of a thread that closed a moment ago can be the one from before its work landed.
  if (thread.archived) return task && closedUnlanded(task) && !thread.settling ? { ...move("needs-you", CLOSED_UNLANDED), nobody: Nobody.closedThread } : move("resting", finalMoveOf(task));
  // A deferred task asks nothing of anyone until the user's word brings it back, a card in its thread included:
  // it waits on that word alone, once its session ends its turn.
  const hold = task?.hold;
  if (isDeferredHold(hold)) return thread.working ? move("working", DEFERRED_ENDING) : { ...move("waiting", DEFERRED), since: hold.at };
  if (thread.pending) return move("needs-you", CARD_IN_THREAD, "task", null, "decide");
  if (!task) {
    if (thread.starting) return move("working", STARTS_TASK);
    if (thread.working) return move("working", "Claude is working");
    // An unread reply alone asks nothing of the user: the thread rests.
    return move("resting", "Done");
  }
  // A message to a session whose workspace bb could not set up starts no turn: nothing is offered to send.
  if (task.setupFailed && !thread.working) return { ...move("needs-you", SETUP_FAILED), since: task.setupFailed.at };

  // What asks the user comes from one closed list (asks.ts): most of it shows even while the session works.
  const [ask] = asksOf(task, thread.working, thread.open);
  if (ask) return move("needs-you", ask.text, ask.entry.pane, null, ask.entry.act);
  // A held task: the plugin sends it on no more. A hold the chief took under Automatic waits on the chief, never on the user.
  if (task.hold && !thread.working) {
    if (task.hold.resumes !== "user") return { ...move("waiting", `Held by the ${task.hold.resumes}`), since: task.hold.at };
    return move("needs-you", HELD);
  }
  if (task.kind === "mechanic") return mechanicMove(task, thread);
  // A report whose check still runs: the plugin records it, or sends the refusal to the session.
  if (task.checking?.state === CheckingState.running && !thread.working) return move("working", CHECK_RUNS, "task");
  // The interview that finds the intent, with nothing for the user to answer:
  // the session prepares the next question, or works on the answers.
  const interview = task.interview;
  if (brainstormRuns(interview)) return thread.working ? move("working", claudeDoes(task, INTENT_STAGE), "intent") : drawNext(interview);
  if (interviewRuns(interview)) {
    const open = interview.branches.some((branch) => branch.state === "open");
    const preparing = checkingOf(interview).length > 0 ? "Claude checks the next question against your last answer" : "Claude prepares the next question";
    if (thread.working) return move("working", open ? preparing : "Claude works on the answers");
    // A session that stopped there is sent on: a sized task's steps wait on the intent too.
    return move("needs-you", FIND_INTENT, "task", {
      label: "Go on with the intent",
      next: "find the intent",
      message: "The intent of this task is not found yet. Read where the interview stands with visor_show, and go on with visor_intent (the run-task skill's stages/intent.md).",
    });
  }
  // A plan a step back withdrew is proposed again before any step goes on: its steps were written on the old state.
  if (task.plan?.status === "withdrawn" && !thread.working) {
    return move("needs-you", "Ask for the plan again", "task", {
      label: "Ask for the plan again",
      next: "draft the plan again",
      message: `A step back withdrew plan v${task.plan.version}, written before it. Read the task as it now stands with visor_show, propose the plan again with visor_propose_plan, and end your turn.`,
    });
  }
  // A plan the user sent back is proposed again before any step goes on, at any tier: it never reads done.
  if (task.plan?.status === "sent-back" && !thread.working) {
    return move("needs-you", "Ask for the plan again", "task", {
      label: "Ask for the plan again",
      next: "revise the plan",
      message: `Plan v${task.plan.version} was sent back${task.plan.note ? `: ${task.plan.note}` : ""}. Revise it, propose it again with visor_propose_plan, and end your turn.`,
    });
  }
  // A task with no step, no plan and nothing handed over is not sized yet: it never reads done.
  const handed = task.built !== null || task.answer !== null || task.opened.length > 0;
  if (task.steps.length === 0 && task.plan === null && !handed) return unsized(task, thread);

  // A session that stopped before it rested on the user's answer, as a turn that failed: what the answer holds waits on it.
  if (heldBy(task) === HeldBy.answer && !thread.working) {
    return move("needs-you", "Go on with your answer", "task", {
      label: "Go on with your answer",
      next: "go on with your answer",
      message: "The user answered your question, and what you handed over before it is held until you rest on the answer. Read it with visor_show, do what it asks (a step it adds goes in the plan, with revision), or say that it changes nothing, and end your turn.",
    });
  }

  // On a project that lands on main, the plugin lands what the user accepted.
  // A task opened again for a change builds it: its last landing is behind it.
  // The Accept's landing starts at the session's rest with no command of its own running.
  // A landing names the stage it is in, and since when: its wait for the session to rest, or a stage of its try.
  // A task the plugin kept no stage for, as one accepted before it kept them, waits for the session to rest.
  // A wait for the repo's turn behind another task's landing runs nothing of this task: it waits on that task.
  const landingMove = (stage = landingNow(task)) =>
    stage
      ? {
          ...move(stage.stage === LandStage.turn && task.land?.ahead ? "waiting" : "working", "", "built"),
          ...landingLine(stage.stage, task.land?.ahead?.title ?? null),
          since: stage.at,
        }
      : move("working", landingLine(LandStage.rest).text, "built");
  if (task.land === null && awaitsLanding(task)) return landingMove();
  if (task.built?.status === "approved" && task.landing === "main" && task.land && !task.reopened) {
    const land = task.land;
    if (land.state === "landing") return landingMove();
    // What stopped it is the Land sheet's notice: the move points there and does not say it again.
    if (land.state === "blocked") return move("working", BLOCKED_FIX, "built");
    // A stopped landing tied to a fix waits on that fix, off the user's list: the plugin lands it again once the fix lands.
    const [fix] = threadWaits(task.waits);
    if (land.state === "stopped" && fix) return { ...move("waiting", "", "built"), ...tiedWaitLine(fix) };
    if (land.state === "stopped") return { ...move("needs-you", "", "built"), ...stoppedLine(task), since: land.at };
    // A landed task with after-landing steps left goes on with them, below.
    if (afterLandingLeft(task).length === 0) {
      if (thread.working) return move("working", claudeDoes(task, stageInHand(task, false)), "built");
      // A landed task closes by itself once its session rests: one that stays open holds work in a worktree.
      return move("resting", `Landed on ${landsOn(task)}`, "built");
    }
  }

  // A step is named by its number: its title, its note and the count are the step list's own.
  const { total, next } = progressOf(task.steps, hasLanded(task));
  if (thread.working) return move("working", claudeDoes(task, stageInHand(task, false)));

  const live = livePulls(task);
  // What the session committed for a pull request, the plugin pushes once it rests: until then the old run's failure is not its move.
  const pushing = live.find((pull) => pull.push);
  if (pushing) return move("working", `The plugin pushes ${pushing.repo}`, "pulls");
  const failing = live.find((pull) => pull.checks === "failing" && !checksWaitOutside(pull));
  if (failing) {
    return keyed(failing.failedRun ?? failing.head, "needs-you", `Fix the checks on ${failing.repo}`, "task", {
      label: "Hand the checks to Claude",
      next: "fix the checks",
      message: `The checks fail on the ${failing.repo} pull request (${failing.url}). Read the failing run, fix it, commit, and say what you saw. Push nothing: the plugin pushes your commits once you rest. When no commit of the task can fix it (a spent Actions budget or billing limit, a missing secret or permission, a runner or service that is down, a check only its owner can change), record who it waits on and what you read with visor_checks_wait instead.`,
    });
  }
  const conflicting = live.find((pull) => pull.conflict);
  if (conflicting) {
    const base = conflicting.base ?? "main";
    return keyed(conflicting.head, "needs-you", `Rebase ${conflicting.repo} on ${base}`, "task", {
      label: "Hand the conflict to Claude",
      next: "resolve the conflict",
      message: `The ${conflicting.repo} pull request (${conflicting.url}) conflicts with ${base}. In its worktree, fetch origin, rebase the branch on origin/${base}, resolve each conflict, finish the rebase, run the checks, and say what you saw. Push nothing: the plugin pushes the rebase, with a lease, once you rest.`,
    });
  }
  // Only comments still waiting on the user ask for them. A review that asked
  // for changes and was answered waits on its reviewer.
  const commented = live.find((pull) => commentsOnYou(pull) > 0);
  if (commented) {
    const count = commentsOnYou(commented);
    const threads = commented.comments.filter((thread) => thread.waitsOn === WaitsOn.user).map((thread) => (thread.last ? `${thread.thread}@${thread.last}` : thread.thread)).join(",");
    return keyed(
      threads,
      "needs-you",
      `Answer ${count} review ${count === 1 ? "comment" : "comments"} on ${commented.repo}`,
      "task",
      {
        label: "Hand the review to Claude",
        next: "draft the replies",
        message: `Reviewers commented on the ${commented.repo} pull request (${commented.url}). Read the comments with visor_review_comments, fix what is clear and commit it, then draft every reply with visor_propose_replies, with a correction of each passage of the description that is no longer true. Post nothing.`,
      },
    );
  }
  // A review that asks for changes in its body alone, with no commit after it: no comment counts it.
  const asked = live.find((pull) => pull.changesAsked);
  if (asked) {
    return keyed(asked.head, "needs-you", `Answer the change request on ${asked.repo}`, "task", {
      label: "Hand the change request to Claude",
      next: "answer the change request",
      message: `A reviewer requested changes on the ${asked.repo} pull request (${asked.url}), and no commit came after it. Read the review with gh pr view ${asked.url} --json reviews, fix what is clear and commit it, and ask the user with visor_ask what is theirs. Then read the description with visor_review_comments, and when a passage of it is no longer true, propose its correction with visor_propose_replies. Post nothing: the plugin pushes your commits once you rest.`,
    });
  }
  // Each pull request's wait is its row's on the Land sheet: the Build sheet draws none of them. The row names the stage
  // the landing is in, and the wait of a pull request in that stage, with how long the stage has run when the task kept its start.
  const stage = pullStageOf(task);
  const inStage = live.filter((pull) => stageOfPull(pull) === stage);
  const waits = (inStage.length > 0 ? inStage : live).map((pull) => ({ pull, wait: pullWaitOf(pull) }));
  const named = (text: string) => `${PULL_STAGES.find((each) => each.stage === stage)?.label ?? "Landing"}: ${lowerFirst(text)}`;
  const { outside } = waits.find(({ wait }) => wait === "outside")?.pull ?? {};
  if (outside) {
    // Who holds the checks comes right after the stage, so a cut row still names them.
    const text = `${PULL_STAGES.find((each) => each.stage === PullStage.checks)!.label}: ${whoOf(outside.who, CHECKS_WHO_MAX)}`;
    return { ...move("waiting", text, "pulls"), ...timedAtEnd(text), since: outside.at };
  }
  const stageStart = task.landTrail.at(-1)?.stage === stage ? task.landTrail.at(-1)!.at : null;
  const pullWait = (wait: string, nobody?: Nobody): Move => {
    const text = named(wait);
    const at = move(nobody ? "needs-you" : "waiting", text, "pulls");
    return { ...at, ...(stageStart === null ? null : { ...timedAtEnd(text), since: stageStart }), ...(nobody ? { nobody } : null) };
  };
  const blocked = waits.find(({ wait }) => wait === "blocked");
  if (blocked) return pullWait(`A branch rule blocks ${blocked.pull.repo}`, Nobody.blocked);
  if (live.length > 0) {
    const has = (kind: PullWait) => waits.some(({ wait }) => wait === kind);
    // The row has a few words: the reviewer comes first after the stage, so a cut row still names who it waits on.
    const approved = waits.some(({ pull }) => pull.review === "approved");
    if (has("checks")) return pullWait("running", stageStart !== null && (thread.now ?? Date.now()) - stageStart >= CHECKS_LATE_MS ? Nobody.checks : undefined);
    if (has("again") || has("review")) return pullWait(has("again") ? "reviewer looks again" : "reviewer's turn");
    return pullWait(approved ? "approved" : "no review asked", Nobody.unasked);
  }
  if (allMerged(task) && afterLandingLeft(task).length === 0) {
    return move("resting", "Merged");
  }

  // A tier above light builds only on a plan in force at its tier: a light plan does not cover a task that rose.
  if (task.tier && !planCovers(task)) {
    return move("needs-you", "Ask for a plan", "task", {
      label: "Ask for a plan",
      next: "draft the plan",
      message: `This task is ${task.tier.level}: ${task.tier.why}. Propose the plan at that tier with visor_propose_plan, with revision when a plan is in force, and end your turn.`,
    });
  }

  if (next) {
    if (next.step.state === "waiting") {
      return isUnlinkedWait(next.step, task.waits)
        ? { ...move("needs-you", ""), ...stepWaitLine(next.step, task.waits), nobody: Nobody.noLink }
        : { ...move("waiting", ""), ...stepWaitLine(next.step, task.waits) };
    }
    if (next.step.owner === "you") return move("needs-you", `Do your step ${next.number}`);
    // A step already in doing is gone on with, never started again.
    if (next.step.state === "doing") {
      return move("needs-you", `${GO_ON_WITH_STEP}${next.number}`, "task", {
        label: `${GO_ON_WITH_STEP}${next.number}`,
        next: `go on with step ${next.number}`,
        message: `Go on with step ${next.number}: ${next.step.title}. It is marked doing: read where it stands with visor_show, finish it, and mark it done with its proof once you saw it work.`,
      });
    }
    return move("needs-you", `${START_STEP}${next.number}`, "task", {
      label: `${START_STEP}${next.number}`,
      next: `start step ${next.number}`,
      message: `${next.step.afterLanding ? "This task landed. " : ""}Carry out step ${next.number}: ${next.step.title}. Mark it doing with visor_step, and done with its proof once you saw it work.${next.step.afterLanding ? " A command on a real system goes through visor_go." : ""}`,
    });
  }

  // No work is left, and nothing merged it: only the user says whether it ends or opens again.
  if (task.opened.some((pull) => pull.state === "closed") && !task.reopened) return { ...move("needs-you", CLOSED_PULL, "pulls"), nobody: Nobody.closedPull };
  if (task.answer?.status === "approved") return move("resting", "You agreed with the answer", "answer");
  if (total > 0 && task.kind === "answer") {
    return move("needs-you", task.answer ? "Ask for the answer again" : "Ask for the answer", "task", {
      label: "Show me the answer",
      next: "write the answer",
      message: task.answer?.status === "withdrawn"
        ? `A step back withdrew answer v${task.answer.version}, written before it: read the task as it now stands with visor_show, write the answer again, report it with visor_report_answer, and end your turn.`
        : task.answer
        ? "The user replied to the answer: read their reply with visor_show, revise it, report it again with visor_report_answer, and end your turn."
        : "Every step is done. Report the answer with visor_report_answer, and end your turn.",
    });
  }
  // A report the user sent back is fixed and reported again: it never reads done.
  if (task.built?.status === "sent-back") {
    return move("needs-you", "Ask for the fix", "task", {
      label: "Send Claude on to fix it",
      next: "fix what was sent back",
      message: `What was built (v${task.built.version}) is sent back${task.built.note ? `: ${task.built.note}` : ""}. Fix it, then report again with visor_report_built, and end your turn.`,
    });
  }
  if (total > 0 && (!task.built || task.built.status === "withdrawn" || task.reopened)) {
    return move("needs-you", "Ask for what was built", "task", {
      label: "Show me what was built",
      next: "write the report",
      message: "Every step is done. Report what was built with visor_report_built, and end your turn.",
    });
  }
  if (nothingToLand(task)) return move("resting", NO_REPO_CHANGED, "built");
  if (task.built?.status === "approved" && !task.pulls && task.opened.length === 0 && task.landing === null) {
    return move("needs-you", LANDING_UNSET);
  }
  if (task.built?.status === "approved" && (!task.pulls || task.pulls.status === "withdrawn") && task.opened.length === 0 && task.landing === "pull-request") {
    return move("needs-you", "Ask for the PR draft", "task", { label: "Draft the PR", message: draftMessage(task.built.ahead), next: "draft the pull request" });
  }
  if (total > 0) return move("resting", "Done");
  // A plan whose steps are not in force yet is not done either.
  return unsized(task, thread);
}

/**
 * What an open pull request waits on that is no one's move on the task: failed checks that a session recorded as
 * waiting on someone outside the task, a branch rule, its checks, or its reviewer.
 */
export type PullWait = "outside" | "blocked" | "checks" | "again" | "review";

/** A pull request's wait, as its row on the Land sheet says it. A wait outside the task names who it waits on instead. */
export const PULL_WAIT_TEXT: Record<Exclude<PullWait, "outside">, string> = {
  blocked: "A branch rule blocks the merge",
  checks: "Waits on the checks",
  again: "Waits on the reviewer to look again",
  review: "Waits on the reviewer",
};

/**
 * What a pull request waits on; null when it is not live, when its next move is the user's (failing checks no wait
 * outside the task holds, a conflict, comments, a change request, a merge), or when no review was asked and nothing else holds it. Commits
 * left to push do not end a wait: the plugin pushes them once the session rests.
 */
export function pullWaitOf(pull: Pull): PullWait | null {
  if (!isLive(pull)) return null;
  if (pull.conflict || commentsOnYou(pull) > 0 || pull.changesAsked) return null;
  if (checksWaitOutside(pull)) return "outside";
  if (pull.checks === "failing") return null;
  if (pull.review === "approved" && pull.checks !== "running" && pull.blocked) return "blocked";
  if (pull.checks === "running") return "checks";
  if (pull.review === "changes") return "again";
  return pull.review === "waiting" ? "review" : null;
}

/**
 * The open pull request whose merge is the user's to take though no ask says so: nobody is asked to review it and nothing
 * holds it. None while the task goes on, or while Claude has something to do on it first, as an open comment.
 */
export const freeToMerge = (task: Task, move: Pick<Move, "group" | "action">): Pull | undefined =>
  task.hold || move.group === "working" || move.action ? undefined : task.opened.find((pull) => pull.state === "open" && pullWaitOf(pull) === null && mergeRefusal(pull) === null);

/**
 * Whether a pull's failed checks wait on someone outside the task: a wait recorded on the same head commit, and no
 * check failed since that the record did not see. A check that passes on a re-run keeps the wait while another still
 * fails; a new failure ends it, and a read whose checks no longer fail drops the record.
 */
export function checksWaitOutside(pull: Pull): boolean {
  if (pull.checks !== "failing" || !pull.outside || !pull.failedRun) return false;
  const [head, ...failed] = pull.failedRun.split("\n");
  const [recordedHead, ...recorded] = pull.outside.run.split("\n");
  return head === recordedHead && failed.every((link) => recorded.includes(link));
}

export const pullName = (pull: Pick<Pull, "repo" | "number">): string =>
  pull.number === null ? `${pull.repo} pull request` : `${pull.repo} #${pull.number}`;

/**
 * A pull request's state as its row says it, each fact once: what is the user's to fix, else what it waits on,
 * else where it rests. Commits to push are the plugin's to push, so this line leaves them out.
 */
export function pullStateOf(pull: Pull): { group: MoveGroup; text: string } {
  if (pull.state === "merged") return { group: "resting", text: "Merged" };
  if (pull.state === "closed") return { group: "resting", text: "Closed" };
  const draft = pull.state === "draft" ? ["draft"] : [];
  const yours = [
    ...(pull.checks === "failing" && pullWaitOf(pull) !== "outside" ? ["checks fail"] : []),
    ...(pull.conflict ? ["conflicts with its base"] : []),
    ...(commentsOnYou(pull) > 0 ? [`${pull.comments.length} unresolved ${pull.comments.length === 1 ? "comment" : "comments"}`] : []),
    ...(pull.changesAsked ? ["a reviewer asked for changes"] : []),
  ];
  const wait = pullWaitOf(pull);
  const rest = pull.review === "approved" ? "approved" : "no review asked";
  const waitText = wait === "outside" ? `checks fail, waits on ${whoOfNote(pull.outside!.who) || "someone else"}` : wait ? lowerFirst(PULL_WAIT_TEXT[wait]) : rest;
  const facts = yours.length > 0 ? yours : [waitText];
  const group: MoveGroup = yours.length > 0 ? "needs-you" : wait ? "waiting" : "resting";
  return { group, text: upperFirst([...draft, ...facts].join(", ")) };
}

/** A pull request's state as its card on the Land sheet says it: one that waits on the user's merge says so, another open one's line starts with the landing stage it is in. */
export function pullCardLine(pull: Pull): { group: MoveGroup; text: string } {
  const said = pullStateOf(pull);
  if (!isLive(pull)) return said;
  if (said.group === "resting" && awaitsMerge(pull)) {
    return { group: "needs-you", text: textDiffers(pull) ? "Approved: settle its text, then merge" : "Approved: ready for you to merge" };
  }
  const stage = PULL_STAGES.find((each) => each.stage === stageOfPull(pull))!.label;
  return { ...said, text: `${stage}: ${lowerFirst(said.text)}` };
}

/** Whose turn an unresolved review conversation is: its reviewer's, Claude's to draft a reply, or the user's to post the drafted one. */
export const ThreadTurn = { reviewer: "reviewer", drafting: "drafting", post: "post" } as const;
export type ThreadTurn = (typeof ThreadTurn)[keyof typeof ThreadTurn];

export const THREAD_TURN_TEXT: Record<ThreadTurn, string> = {
  [ThreadTurn.reviewer]: "the reviewer's turn",
  [ThreadTurn.drafting]: "Claude drafts a reply",
  [ThreadTurn.post]: "your turn to post the drafted reply",
};

/** Whose turn a conversation on the repo's pull request is: a drafted reply waiting on the user's Press makes it theirs. */
export function threadTurnOf(thread: PullThread, repo: string, replies: RepliesArtifact | null): ThreadTurn {
  if (thread.waitsOn === WaitsOn.reviewer) return ThreadTurn.reviewer;
  const drafted = replies?.status === "waiting" && replies.body.repo === repo && replies.body.replies.some((reply) => reply.thread === thread.thread);
  return drafted ? ThreadTurn.post : ThreadTurn.drafting;
}

export const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
export const upperFirst = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const FIND_THE_RULE = "Its page on GitHub names the rule, often a conversation left unresolved.";

/**
 * What a row adds to its state line about why it cannot merge: the evidence that its failed checks wait on someone
 * outside the task, or a branch rule that blocks it and where to find the rule. A row that waits on its checks or on
 * its reviewer adds nothing: the rule is read again once they end.
 */
export function rowHint(pull: Pull): string | null {
  const wait = pullWaitOf(pull);
  if (wait === "outside") return pull.outside!.evidence;
  if (pull.state !== "open" || !pull.blocked || wait === "checks" || wait === "again") return null;
  return wait === "blocked" ? FIND_THE_RULE : `A branch rule blocks the merge. ${FIND_THE_RULE}`;
}


export const NO_REPO_CHANGED = "No repo changed";

/**
 * Whether an accepted report leaves nothing to draft or land: the plugin read
 * the task's repos with the report, and none holds a commit ahead of its base.
 * A project that lands on main lands it as any other report.
 */
export function nothingToLand(task: Pick<Task, "built" | "landing" | "pulls" | "opened" | "reopened">): boolean {
  return !task.reopened && task.built?.status === "approved" && task.built.ahead?.length === 0 && task.landing !== "main" && !task.pulls && task.opened.length === 0;
}

/** What the session drafts once its report is accepted: a pull request of each repo whose branch holds commits, and of no other. */
export function draftMessage(ahead: readonly string[] | null): string {
  if (ahead === null) return "Draft the pull request of each repo this task changed with visor_propose_pulls, and end your turn.";
  if (ahead.length === 0) return "No repo of this task holds a commit ahead of its base: draft nothing, change no file, and end your turn. The task closes by itself once its after-landing steps, if any, are done: the plugin sends you on to them.";
  return `Draft the pull request of each repo whose branch holds commits ahead of its base, and of no other, with visor_propose_pulls: ${ahead.join(", ")}. Then end your turn.`;
}

/** The move of a task whose pull request was closed on GitHub without a merge, and of one whose thread was closed in bb before its finished work landed. */
export const CLOSED_PULL = "Closed without a merge";
export const CLOSED_UNLANDED = "Closed before it landed";

/** Whether a closed thread leaves finished work behind that never landed, and that nobody ended: visor's own End press, a hold and a landing each settle it. */
export function closedUnlanded(task: Task): boolean {
  if (task.ended !== null || task.hold || hasLanded(task)) return false;
  return task.built?.status === "waiting" || task.built?.status === "approved" || livePulls(task).length > 0;
}

function finalMoveOf(task: Task | null | undefined): string {
  if (task?.land?.state === "landed") return `Landed on ${landsOn(task)}`;
  if (task && allMerged(task)) return "Merged";
  if (task && nothingToLand(task)) return NO_REPO_CHANGED;
  if (task?.finished) return task.finished.report;
  return "Closed";
}

/** The move of a mechanic task once nothing asks the user: at work, done on its report, or sent on to finish its ask. */
function mechanicMove(task: Task, thread: ThreadState): Move {
  if (thread.working) return move("working", "Claude is working");
  if (stoppedShort(task)) return move("needs-you", STOPPED_SHORT);
  if (task.finished) return move("resting", "Done");
  return move("needs-you", FINISH_ASK, "task", {
    label: "Go on with the ask",
    next: "finish the ask",
    message: "This mechanic task is not finished. Do what is left of its ask, then end with visor_finish (the run-task skill's stages/mechanic.md).",
  });
}

/** The move that sends the session on to draw the next round: a new one for each round, so round three is no second stop on round two. */
function drawNext(interview: Interview | null): Move {
  const next = nextNumber(interview);
  return keyed(`round ${next}`, "needs-you", DRAW_ROUND, "task", {
    label: `Draw round ${next}`,
    next: `draw round ${next}`,
    message: `This task is a brainstorm, and round ${next} is not shown yet. Read the task and what the user said with visor_show, draw round ${next}, and show it with visor_brainstorm (the run-task skill's stages/brainstorm.md). Ask no question.`,
  });
}

/** The move of a task that holds no step: find its intent, or size it once the intent is found. */
function unsized(task: Task, thread: ThreadState): Move {
  if (thread.working) return move("working", claudeDoes(task, stageInHand(task, false)));
  if (brainstorms(task)) return drawNext(task.interview);
  if (sizingRefusal(task)) {
    return move("needs-you", FIND_INTENT, "task", {
      label: "Go on with the intent",
      next: "find the intent",
      message: "The intent of this task is not found yet. Read where it stands with visor_show, and go on with visor_intent (the run-task skill's stages/intent.md).",
    });
  }
  return move("needs-you", SIZE_TASK, "task", {
    label: "Size the task",
    next: "draft the plan",
    message: "The intent is found and the task holds no step. Size it with visor_propose_plan (the run-task skill's step 1).",
  });
}

/** The artifacts of a task that wait for the user's decision, in that order; one a question holds asks for none. */
export function waitingArtifacts(task: Task | null | undefined): { kind: DecidedKind; version: number }[] {
  if (!task) return [];
  return DECIDED_KINDS.flatMap((kind) => {
    const artifact = task[kind];
    return artifact?.status === "waiting" && !isHeld(task, kind) ? [{ kind, version: artifact.version }] : [];
  });
}

/**
 * The terminals the task page opens in bb's side panel now, in the order it opens them: each running one it has not
 * opened yet, and the running Go's last, so that it stays in front while its command runs. On a phone the panel
 * covers the page, so there it opens them only while the user has the panel open.
 */
export function terminalsToOpen(running: readonly string[], opened: ReadonlySet<string>, goTerminal: string | null, place: { compact: boolean; panelOpen: boolean }): string[] {
  if (place.compact && !place.panelOpen) return [];
  const fresh = running.filter((id) => id !== goTerminal && !opened.has(id));
  // The Go's terminal opens again after any other, already open or not, so a terminal that starts later never hides it.
  return goTerminal && (fresh.length > 0 || !opened.has(goTerminal)) ? [...fresh, goTerminal] : fresh;
}

/** What waits for the user's decision, as one key: it changes when something new does, a new question or a question of the interview included. */
export function waitingKey(task: Task | null | undefined): string {
  const questions = (task?.decisions ?? []).filter((decision) => decision.status === "waiting").map((decision) => `question:${decision.id}`);
  const intent = intentAsk(task);
  const asked = task && intent ? [moveKey(task, intent)] : [];
  return [...questions, ...asked, ...waitingArtifacts(task).map(({ kind, version }) => `${kind}${version}`)].join("|");
}

const ANSWER_ASK = ASK_LIST.find((entry) => entry.kind === "answer") as AskEntry;
const REACT_ASK = ASK_LIST.find((entry) => entry.kind === "react") as AskEntry;
/** A round of scenes, the interview's question or the intent to agree, when one waits on the user: the Intent sheet takes it. */
const intentAsk = (task: Task | null | undefined): string | null => (task ? (REACT_ASK.waits(task) ?? ANSWER_ASK.waits(task)) : null);

/**
 * Each pane that holds something waiting on the user, as On you lists it: every ask, and the move on the user, such as
 * a stopped landing or a card in the thread. An ask of the Build sheet counts on the pane of the task's stage.
 */
export function waitingPanes(task: Task | null | undefined, thread: ThreadState): TaskTabId[] {
  if (!task || isDeferredHold(task.hold)) return [];
  // What waits on a swarm's part is its lead's to take, but for a card of bb's, which only the user answers.
  if (task.part && !thread.pending) return [];
  const asked = asksOf(task, thread.working, thread.open).map((ask) => shownPane(task, ask.entry.pane));
  const next = moveOf(task, thread);
  return [...new Set(next.group === "needs-you" ? [...asked, next.tab] : asked)];
}

/** The one thing of a task that waits for a decision, by a name that changes when the thing does. */
export type WaitingItem =
  | { kind: "question"; key: string; id: string }
  | { kind: DecidedKind; key: string; version: number }
  | { kind: "move"; key: string };

/** The item of a terminal that asks for input: its own, whatever else waits on the task, and a new one at each prompt. */
export function promptKey(task: Pick<Task, "decisions">): string {
  const go = runningGo(task);
  return itemKey("move", `terminal:${go?.id}@${go?.goAsks?.at}`);
}

export function itemOf(task: Task | null | undefined, move: Move): WaitingItem | null {
  if (!task || move.group !== "needs-you") return null;
  if (move.fact === MoveFact.prompts) return { kind: "move", key: promptKey(task) };
  const [question] = waitingDecisions(task);
  if (question) return { kind: "question", key: itemKey("question", question.id), id: question.id };
  const artifact = waitingArtifacts(task)[0];
  if (artifact) return { ...artifact, key: itemKey(artifact.kind, artifact.version) };
  return { kind: "move", key: moveKey(task, move.text) };
}

/** A move's item: an interview move carries the version of what it asks, so a rewritten intent or question waits as a new item. */
export function moveKey(task: Task, text: string): string {
  const interview = task.interview;
  if (interview && text === AGREE_MOVE) return agreeKey(interview.statedAt);
  const round = waitingRound(interview);
  if (round && text === reactMove(round.number)) return reactKey(round.round.shownAt);
  const current = currentOf(interview);
  if (current && text === answerMove(current.plain ?? current.question)) return answerKey(current);
  return itemKey("move", text);
}
