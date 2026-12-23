// Where a task's landing stands, stage by stage: the stage it is in now and since when, for the sidebar row,
// and each stage of its try with done, now, skipped or to come and its time, for the task's list.
import { HELD_DETAIL, LAND_TRIES, LandMark, LandStage, landsOn, shortCommit, type Land, type LandEntry, type Pull, type Task } from "../model/index.js";
import { commentsOnYou, livePulls } from "./asks.js";
import { allMerged, awaitsLanding, LANDS_AFTER, LANDS_AFTER_WHO_MAX, lowerFirst, timedAtEnd, whoOf, type MoveLine } from "./move.js";

/** Each stage as the Evaluate tab lists it, but the two that name the branch it lands on (stageLabel). A stage this plugin does not know shows as its own name. */
const LABEL: Record<string, string> = {
  [LandStage.rest]: "Wait for Claude to rest",
  [LandStage.turn]: "Wait for the repo's turn",
  [LandStage.check]: "Run the whole check",
  [LandStage.land]: "Run the land command",
};
/** Each stage in the few words the sidebar row has after "Landing: ". */
const SHORT: Record<string, string> = {
  [LandStage.rest]: "waits for Claude to rest",
  [LandStage.turn]: "waits its turn",
  [LandStage.rebase]: "rebase",
  [LandStage.check]: "check",
  [LandStage.land]: "land command",
  [LandStage.fastForward]: "fast-forward",
};
/** A stage its land command named, by the name it printed. */
const named = (stage: string) => (stage.startsWith(LandMark.prefix) ? stage.slice(LandMark.prefix.length) : null);
/** A stage as the Evaluate tab lists it: a wait for the repo's turn names the task ahead, when one is. */
function stageLabel(stage: string, ahead: string | null, onto: string): string {
  if (stage === LandStage.turn && ahead) return `Wait for the repo's turn, behind ${ahead}`;
  if (stage === LandStage.rebase) return `Rebase on ${onto}`;
  if (stage === LandStage.fastForward) return `Fast-forward ${onto}`;
  return LABEL[stage] ?? named(stage) ?? stage;
}
/** A stage in the row's few words. */
const shortOf = (stage: string) => SHORT[stage] ?? named(stage) ?? stage;
/**
 * The row's line for a landing in a stage, with the time's place in it. A wait for the repo's turn names the task
 * ahead, when one is, cut to the room a wait line has, so its row in the waiting group keeps one line on a phone.
 */
export function landingLine(stage: string, ahead: string | null = null): MoveLine {
  if (stage === LandStage.turn && ahead) return timedAtEnd(`${LANDS_AFTER} ${whoOf(ahead, LANDS_AFTER_WHO_MAX)}`);
  return timedAtEnd(`Landing: ${shortOf(stage)}`);
}
/** The row's line for a landing that stopped, naming the stage it stopped in, with its time since the stop. */
export function stoppedLine(task: Landing): MoveLine {
  const stage = stoppedTryOf(task).at(-1)?.stage;
  return timedAtEnd(stage ? `Landing stopped: ${shortOf(stage)}` : "Landing stopped");
}

/** The stages the plugin's own landing plans before its host's job answered: every stage of a repo it lands itself. */
const PLANNED = [LandStage.turn, LandStage.rebase, LandStage.check, LandStage.fastForward];

type Landing = Pick<Task, "group" | "built" | "landing" | "land" | "reopened" | "opened" | "landTrail">;

/** The entries of the task's current landing: from its last wait for the session to rest on. */
function tryOf(task: Landing): LandEntry[] {
  const from = task.landTrail.map((entry) => entry.stage).lastIndexOf(LandStage.rest);
  return from < 0 ? task.landTrail : task.landTrail.slice(from);
}

/** The entries of the landing's last try, which stopped: from its turn, with the wait for rest before it, up to its stop. */
function stoppedTryOf(task: Landing): LandEntry[] {
  const stages = task.landTrail.map((entry) => entry.stage);
  const turn = stages.lastIndexOf(LandStage.turn);
  if (turn < 0) return [];
  const from = stages[turn - 1] === LandStage.rest ? turn - 1 : turn;
  // The session's rest after the stop starts the next try's wait: it is not the stopped try's.
  const rest = stages.indexOf(LandStage.rest, turn);
  return task.landTrail.slice(from, rest < 0 ? undefined : rest);
}

/** The stage the landing is in now and since when, while it waits for the session to rest or its try runs; else null. */
export function landingNow(task: Landing): LandEntry | null {
  const running = task.land?.state === "landing";
  if (!running && !awaitsLanding(task)) return null;
  const last = task.landTrail.at(-1);
  if (running) return last && last.stage !== LandStage.rest ? last : { stage: LandStage.turn, at: task.land!.at };
  return last?.stage === LandStage.rest ? last : null;
}

/** Where one stage of a landing stands. */
export const StageState = { done: "done", now: "now", stopped: "stopped", skipped: "skipped", toCome: "to come" } as const;
export type StageState = (typeof StageState)[keyof typeof StageState];
/**
 * One stage of the landing as the Evaluate tab lists it: ms is its time once it ended, since its start while it runs,
 * and line the last line its command printed while it runs. Once it ran, command is what it ran, result what came of
 * it and lines the last lines its command printed. A stop's cause is the landing's detail, not its stage's result.
 */
export interface StageRow {
  stage: string;
  label: string;
  state: StageState;
  ms: number | null;
  since: number | null;
  line: string | null;
  command: string | null;
  result: string | null;
  lines: string[];
}

/** What a landing stage says of what it did, or of where it stands when it kept no result. */
export function stageSaid(row: StageRow): string {
  if (row.result) return `${row.result}.`;
  if (row.state === StageState.stopped) return "The landing stopped here.";
  if (row.state === StageState.skipped) return row.stage === LandStage.check ? "Skipped: this commit passed the check already." : "Skipped: the landing did not need it.";
  if (row.state === StageState.toCome) return "To come.";
  return "Done.";
}

/** Which try a blocked landing is on; nothing when the user sent the stop to Claude, as the count then starts again. */
const tryOfThree = (land: Land) => (land.tries > 0 ? ` (try ${land.tries} of ${LAND_TRIES})` : "");

/** How the last line of a stop's detail names the file that holds all its command printed. */
const LOG_LINE = "Full output: ";
/** A stop as a landing keeps it in its detail: its cause on the first line, what the command printed last, and its log file. */
export interface Stop {
  cause: string;
  printed: string;
  log: string | null;
}
export const stopDetail = ({ cause, printed, log }: Stop): string => [cause, printed, log ? `${LOG_LINE}${log}` : ""].filter(Boolean).join("\n");
export function stopOf(detail: string): Stop {
  const [cause = "", ...rest] = detail.split("\n");
  const last = rest.at(-1);
  const log = last?.startsWith(LOG_LINE) ? last.slice(LOG_LINE.length) : null;
  return { cause, printed: (log === null ? rest : rest.slice(0, -1)).join("\n"), log };
}

/** A stop's cause as the user reads it: with no full stop, and with no repo's name when the task has one repo. */
export function plainCause(cause: string, repos: readonly string[]): string {
  const [repo, ...others] = new Set(repos);
  const prefix = `${repo}: `;
  return (repo && others.length === 0 && cause.startsWith(prefix) ? cause.slice(prefix.length) : cause).replace(/\.$/, "");
}

/** A way out of a stopped landing: the call its press makes, what it says and what follows it. */
export interface WayOut {
  call: "land_fix" | "land_again";
  label: string;
  effect: string;
}
/**
 * The two ways out of a stopped landing, and the place of the recommended one: Claude's fix, but for a stop that only
 * the user can fix (their main checkout, a setting), which runs again once they did.
 */
export function waysOut(land: Land): { ways: readonly WayOut[]; recommended: number } {
  const usersToFix = land.whose === "user";
  return {
    ways: [
      { call: "land_fix", label: "Let Claude fix it", effect: "Claude reads why it stopped and fixes the work. It then merges by itself." },
      { call: "land_again", label: "Try again as it is", effect: usersToFix ? "The work is not what stopped it. Fix the cause first." : "Nothing changes in the work. It can stop at the same place." },
    ],
    recommended: usersToFix ? 1 : 0,
  };
}

/**
 * What the Evaluate tab says of a landing that landed or stopped: what landed, or why it stopped, with what its command
 * printed last. A hold's stop is on purpose, and costs no try.
 */
export function landText(land: Land, onto = "main"): string {
  if (land.state === "landed") return `Landed on ${onto}: ${land.commits.map((each) => `${each.repo} ${shortCommit(each.commit)}`).join(", ")}`;
  const held = `${HELD_DETAIL}: `;
  if (land.detail?.startsWith(held)) return `Stopped on purpose: ${land.detail.slice(held.length)}. It lands again once the hold ends.`;
  if (land.state === "blocked") return `Claude fixes what stopped the landing${tryOfThree(land)}: ${land.detail ?? ""}`;
  return `It stopped after ${land.tries} ${land.tries === 1 ? "try" : "tries"}: ${land.detail ?? ""}`;
}

/**
 * What a landing on main does now, as the Land view leads with it: wait, Claude's rest or Claude's fix, which draw
 * Claude's thread under it; stage, a landing stage at work with its start, its command and the last lines it printed;
 * held, stopped and landed, which say why or what. Stopped carries both ways out.
 */
export type LandNowKind = "wait" | "stage" | "fix" | "held" | "stopped" | "landed";
export interface LandNow {
  kind: LandNowKind;
  title: string;
  since: number | null;
  command: string | null;
  lines: string[];
  text: string | null;
}

/** What the task's landing on main does now; null when it has none: before its report is accepted, or reopened. */
export function landNowOf(task: Landing): LandNow | null {
  if (task.reopened) return null;
  const land = task.land;
  const said = { since: null, command: null, lines: [], text: null };
  if (land?.state === "landed") return { ...said, kind: "landed", title: `Now: landed on ${landsOn(task)}`, text: landText(land, landsOn(task)) };
  const held = `${HELD_DETAIL}: `;
  if (land?.detail?.startsWith(held)) return { ...said, kind: "held", title: "Now: stopped on purpose", text: `${land.detail.slice(held.length)}. It lands again once the hold ends.` };
  if (land?.state === "stopped") return { ...said, kind: "stopped", title: `Now: it stopped after ${land.tries} ${land.tries === 1 ? "try" : "tries"}`, text: land.detail };
  if (land?.state === "blocked") return { ...said, kind: "fix", title: `Now: Claude fixes what stopped the landing${tryOfThree(land)}`, text: land.detail };
  const now = landingNow(task);
  if (!now) return null;
  // A stage a land command named keeps its own words: "CI" stays "CI".
  const title = `Now: ${named(now.stage) ?? lowerFirst(stageLabel(now.stage, land?.ahead?.title ?? null, landsOn(task)))}`;
  if (now.stage === LandStage.rest) return { ...said, kind: "wait", title, since: now.at };
  return { ...said, kind: "stage", title, since: now.at, command: now.command ?? null, lines: land?.lines ?? [] };
}

/**
 * Each stage of the task's current landing, in its order, with where it stands and its time. A landing that stopped
 * shows the try that stopped, its stop on the stage it stopped in, until its next try starts a fresh list.
 */
export function landingStages(task: Landing): StageRow[] {
  const land = task.land;
  const stopped = land?.state === "blocked" || land?.state === "stopped" ? land : null;
  const entries = stopped ? stoppedTryOf(task) : tryOf(task);
  const now = stopped ? null : landingNow(task);
  const landed = land?.state === "landed";
  // The last entry ends when the landing landed or stopped; while it runs it has no end yet.
  const lastEnd = landed || stopped ? land!.at : null;
  const stoppedIn = stopped ? (entries.at(-1)?.stage ?? null) : null;
  const planned = [LandStage.rest, ...(land && land.stages.length > 0 ? land.stages : PLANNED)];
  // A stage the landing entered that its list does not name, as a land command's stage line with no list, is a row of
  // its own after it. The land stage a land command's own list took the place of is no such stage.
  const replaced: string[] = planned.some((stage) => stage.startsWith(LandMark.prefix)) ? [LandStage.land] : [];
  const listed = [...planned, ...new Set(entries.map((entry) => entry.stage).filter((stage) => !planned.includes(stage) && !replaced.includes(stage)))];
  // A stage entered past the list (a repo the plugin lands again after another's) still counts toward its own row.
  const reached = (stage: string) => entries.some((entry) => entry.stage === stage);
  return listed.map((stage, index) => {
    const spans = entries.flatMap((entry, at) => (entry.stage === stage ? [{ start: entry.at, end: entries[at + 1]?.at ?? lastEnd }] : []));
    const label = stageLabel(stage, land?.ahead?.title ?? null, landsOn(task));
    const ran = entries.filter((entry) => entry.stage === stage);
    const results = ran.flatMap((entry) => (entry.result ? [entry.result] : []));
    const row = {
      stage,
      label,
      ms: null,
      since: null,
      line: null,
      // With several repos, the command and its lines are the last repo's, so they agree.
      command: ran.filter((entry) => entry.command).at(-1)?.command ?? null,
      result: results.length > 0 ? results.join("; ") : null,
      lines: ran.filter((entry) => entry.command).at(-1)?.lines ?? [],
    };
    if (now?.stage === stage && !landed) return { ...row, state: StageState.now, since: now.at, line: land?.state === "landing" ? land.line : null };
    const ms = spans.length > 0 && spans.every((span) => span.end !== null) ? spans.reduce((sum, span) => sum + span.end! - span.start, 0) : null;
    if (stoppedIn === stage) return { ...row, state: StageState.stopped, ms };
    if (spans.length > 0) return { ...row, state: StageState.done, ms };
    const later = landed || listed.slice(index + 1).some(reached);
    return { ...row, state: later ? StageState.skipped : StageState.toCome };
  });
}

/**
 * The stages of a landing through pull requests, in their order: the drafts wait for the user to open them, GitHub's
 * checks run, the review waits, the merge waits, and after the last merge the plugin moves the tickets and posts the QA
 * plan. Handled marks the landing's end. A fix, a push, a rebase and a branch rule have no stage of their own: each sits
 * in the stage it holds up. Each stored value keeps the name old trails hold, so they still read.
 */
export const PullStage = {
  open: "drafted",
  checks: "pr-checks",
  review: "review",
  merge: "merge",
  tickets: "merged",
  handled: "merge-handled",
} as const;
export type PullStage = (typeof PullStage)[keyof typeof PullStage];
/** The stages in their order, each with its name in the task's list; handled is the end, no stage of its own. */
export const PULL_STAGES: { stage: PullStage; label: string }[] = [
  { stage: PullStage.open, label: "Open" },
  { stage: PullStage.checks, label: "Checks" },
  { stage: PullStage.review, label: "Review" },
  { stage: PullStage.merge, label: "Merge" },
  { stage: PullStage.tickets, label: "Tickets and QA plan" },
];
const order = (stage: PullStage) => PULL_STAGES.findIndex((each) => each.stage === stage);
type PullLanding = Pick<Task, "landing" | "pulls" | "opened" | "mergeHandled" | "landTrail" | "keys">;

/**
 * The stage one pull request is in, read from its kept facts and not its state, so a closed one names the stage it
 * left: a conflict and its rebase wait on the merge, running or failing checks on the checks, an open review or its
 * comments on the review, and an approval, no review asked or a branch rule on the merge. A merged one is past Merge.
 */
export function stageOfPull(pull: Pull): PullStage {
  if (pull.state === "merged") return PullStage.tickets;
  if (pull.conflict) return PullStage.merge;
  if (pull.checks === "running" || pull.checks === "failing") return PullStage.checks;
  if (pull.review === "waiting" || pull.review === "changes" || pull.changesAsked || commentsOnYou(pull) > 0) return PullStage.review;
  return PullStage.merge;
}

/**
 * The stage a landing through pull requests is in: Open while a draft waits for its press, else the stage of the
 * open pull request furthest behind; after the last merge, Tickets and QA plan until the plugin handled the merge.
 * Null on a landing on main, before the drafts, and once no pull request is open and none waits.
 */
export function pullStageOf(task: PullLanding): PullStage | null {
  if (task.landing === "main") return null;
  // A task with no ticket has none to move and no QA plan to post: its landing ends at the last merge.
  if (allMerged(task)) return task.mergeHandled || task.keys.length === 0 ? PullStage.handled : PullStage.tickets;
  const drafts = task.pulls?.body.pulls ?? [];
  if (drafts.some((draft) => !task.opened.some((pull) => pull.repo === draft.repo))) return PullStage.open;
  const stages = livePulls(task).map(stageOfPull);
  if (stages.length === 0) return null;
  return stages.reduce((behind, stage) => (order(stage) < order(behind) ? stage : behind));
}

/**
 * The task with the stage its landing entered appended, when it changed: on main, its wait for the session to rest
 * (the host's job writes the rest); through pull requests, each stage its pull requests reach.
 */
export function withLandTrail(task: Task, at: number): Task {
  const last = task.landTrail.at(-1)?.stage;
  const stage = awaitsLanding(task) ? LandStage.rest : pullStageOf(task);
  if (stage === null || stage === last) return task;
  return { ...task, landTrail: [...task.landTrail, { stage, at }] };
}


/**
 * Each stage of a landing through pull requests, in its order, with where it stands and its time: done with its time
 * summed over each span it ran, now since its current span started, skipped when the landing passed it without
 * entering it (no checks, no review asked), and to come. A send-back puts the stages after the one it returned to back
 * to come. Every stage is done once the plugin handled the merge.
 */
export function pullLandingStages(task: PullLanding): StageRow[] {
  const now = pullStageOf(task);
  if (now === null) return [];
  const trail = task.landTrail;
  const at = now === PullStage.handled ? PULL_STAGES.length : order(now);
  const end = now === PullStage.handled ? (trail.at(-1)?.at ?? null) : null;
  return PULL_STAGES.map(({ stage, label }, index) => {
    const spans = trail.flatMap((entry, place) => (entry.stage === stage ? [{ start: entry.at, end: trail[place + 1]?.at ?? end }] : []));
    const row = { stage, label, ms: null, since: null, line: null, command: null, result: null, lines: [] };
    if (index === at) return { ...row, state: StageState.now, since: trail.at(-1)?.stage === stage ? trail.at(-1)!.at : null };
    if (index > at) return { ...row, state: StageState.toCome };
    if (spans.length === 0) return { ...row, state: StageState.skipped };
    const ms = spans.every((span) => span.end !== null) ? spans.reduce((sum, span) => sum + span.end! - span.start, 0) : null;
    return { ...row, state: StageState.done, ms };
  });
}
