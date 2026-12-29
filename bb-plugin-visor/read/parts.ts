// The four stages of a task as its page lists them: each one mark and one short line, and small rows only under the
// stage in hand while it holds several things (the interview's questions, the steps that run, two pull requests or more).
// The states are workflowOf's (workflow.ts). The stage in hand says where the task stands in the words of its row in the
// task list, under the row's mark; its own few words stand only where an ask of the user's waits, and on every other stage.
import { count, type Branch, type OutgoingArtifact, type Pull, type SlackColleague, type Step, type Task } from "../model/index.js";
import { asksOf, draftsToOpen, pullsToUpdate } from "./asks.js";
import { didFor } from "./decider.js";
import { heldBy, waitingDecisions } from "./held.js";
import { drawnOf, waitingRound } from "./brainstorm.js";
import { awaitsAgreement, currentOf } from "./interview.js";
import { allMerged, buildSteps, claudeDoes, CLOSED_UNLANDED, hasLanded, isDeferredHold, landedAt, moveOf, Nobody, progressOf, pullName, pullStateOf, pullWaitOf, stageInHand, type ThreadState } from "./move.js";
import { recipient } from "./going.js";
import { differsToSettle, textDiffers } from "./merge.js";
import { countIn, partsLeft } from "./split.js";
import { partKey, type PartStand } from "./swarm.js";
import { questionPosition } from "./sheets.js";
import { plainWords } from "./spoken.js";
import { rowSaid, RowMark, type RowSaid } from "./row.js";
import { agoAt, whenSaid } from "./time.js";
import { landWaitOf } from "./wait.js";
import { LEFT_KEY, MESSAGE_KEY, pullKey, questionKey, stepKey, workflowOf, type ListTab, type RowState, type StepRow } from "./workflow.js";

/** How a stage or a small row stands, by the name of its mark (app/ui/Mark.tsx). */
export type PartMark = "past" | "you" | "stop" | "work" | "wait" | "todo" | "here" | "aside" | "bad";

export interface Part {
  key: string;
  name: string;
  mark: PartMark;
  /** Its one short line; null when its mark says it all. */
  say: string | null;
  /** What a press on it shows; null when it holds nothing yet. */
  opens: ListTab;
  subs: PartRow[];
  /** Set on the stage a fact beside the stages stands on: a command in the terminal, or what holds the session's turn (MoveFact). */
  holdsFact?: true;
}

export interface PartRow {
  key: string;
  mark: PartMark;
  text: string;
  opens: ListTab | null;
  /** The rows a press on this one shows in its place. */
  folded?: PartRow[];
}

const MARKS: Record<RowState, PartMark> = { done: "past", you: "you", working: "work", other: "wait", stopped: "stop", todo: "todo", skipped: "aside", held: "aside" };
/** A small row's mark: the one in hand is a plain dot while its stage asks, as the stage's own mark says whose move it is. */
const SUB_MARKS: Record<RowState, PartMark> = { ...MARKS, you: "here", stopped: "bad" };

/** The stage in hand's mark, by the mark of the task's row in the list. */
const HAND_MARKS: Record<RowMark, PartMark> = { you: "you", saw: "you", stop: "stop", work: "work", wait: "wait", past: "past", aside: "aside", todo: "todo", none: "todo" };
/** A swarm's part as a small row, by the mark of its row in the task list. */
const PART_MARKS: Record<RowMark, PartMark> = { you: "here", saw: "here", stop: "bad", work: "work", wait: "wait", past: "past", aside: "aside", todo: "todo", none: "todo" };

/** The rows of a stage the page lists under it: questions, steps, pull requests, a drafted message and their folds. */
const LISTED = /^(question-|round-|step-|pull-|draft-pull-|done-before-|to-come-)/;

const subOf = (row: StepRow, asks: boolean): PartRow => ({
  key: row.key,
  mark: asks && row.state === "working" ? "here" : SUB_MARKS[row.state],
  text: plainWords(row.title),
  opens: row.opens ?? null,
  folded: row.folded?.map((each) => subOf(each, asks)),
});

const upperFirst = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function intentSays(task: Task, state: RowState, now: number): string | null {
  const { interview } = task;
  if (state === "done") {
    if (task.kind === "answer" && interview?.agreed) return `You asked it ${whenSaid(interview.agreed.at, now)}`;
    const lines = interview?.understanding?.done.length ?? 0;
    return lines > 0 ? `You agreed ${count(lines, "requirement")}` : interview?.asStated ? "Taken as you said it" : null;
  }
  const waits = waitingRound(interview);
  if (waits) return waits.round.scenes.length === 0 ? "Is this what you want?" : `Round ${waits.number}, ${count(drawnOf(waits.round).length, "scene")}`;
  if (interview && currentOf(interview)) return questionPosition(interview);
  if (awaitsAgreement(interview)) return "Is this what you want?";
  return state === "working" ? "Claude reads what you ask" : null;
}

function buildSays(task: Task, state: RowState): string | null {
  const steps = buildSteps(task);
  const answers = task.kind === "answer";
  if (state === "todo") return answers ? "Claude looks into it" : "Claude plans it, then does it";
  if (state === "done") {
    const done = steps.filter((step) => step.state === "done").length;
    const later = task.steps.length - steps.length;
    return steps.length === 0 ? null : `${count(done, "step")} done${later > 0 ? `, ${later} after the merge` : ""}`;
  }
  if (task.plan?.status === "waiting") {
    const choices = task.plan.body.decisions.length;
    return `Plan ready${choices > 0 ? `, ${count(choices, "choice")}` : ""}`;
  }
  const { next, total } = progressOf(steps, hasLanded(task));
  const at = task.swarm && partsLeft(task).length > 0 ? countIn(task.swarm) : next ? `Step ${next.number} of ${total}` : null;
  const asked = waitingDecisions(task);
  const command = asked.some((each) => each.command !== null);
  const what = asked.length === 0 ? null : asked.length > 1 ? `${asked.length} questions` : command ? "a command" : "a question";
  if (what) return at ? `${at}: ${what}` : `Asks ${what}`;
  if (state === "you" && next?.step.owner === "you") return `${at} is yours`;
  return at ?? (state === "working" ? "Claude plans it" : null);
}

function builtSays(task: Task, state: RowState, now: number, acceptedAt: number | null): string | null {
  const { built } = task;
  if (state === "todo") return "You accept the result";
  if (state === "done" && built && built.status !== "approved") return "Closed before you accepted it";
  if (state === "done") return built?.by === "plugin" ? "Nothing in it was yours to decide" : built ? `${didFor(built.by, "accepted it")}${built.by !== "user" || acceptedAt === null ? "" : ` ${whenSaid(acceptedAt, now)}`}` : null;
  if (built?.status === "waiting" && !heldBy(task)) {
    const unmet = built.body.doneWhen.filter((line) => !line.met).length;
    return unmet > 0 ? `Finished, ${count(unmet, "requirement")} not met` : "Finished";
  }
  return task.checking?.state === "running" || state === "working" ? "Being checked" : null;
}

function answerSays(task: Task, state: RowState, closed: boolean): string | null {
  if (closed && task.answer?.status !== "approved") return task.answer ? "Closed before you read it" : "Closed before an answer";
  return state === "todo" ? "You read it" : state === "you" ? "The answer is ready" : state === "done" ? "You read it" : null;
}

export function landedHow(task: Task): "Merged" | "On main" | "Nothing to land" | null {
  if (task.land?.state === "landed") return "On main";
  if (allMerged(task)) return "Merged";
  return hasLanded(task) ? "Nothing to land" : null;
}

/** The pull request whose difference from its draft the Land stage's sheet asks to settle, once no other ask waits there. */
const differing = (task: Task): Pull | undefined => (isDeferredHold(task.hold) ? undefined : task.opened.find((pull) => differsToSettle(pull)));

function landSays(task: Task, state: RowState, now: number, wait: { since: number | null; people: readonly SlackColleague[] }): string | null {
  if (state === "todo") return task.landing === "main" ? "Straight to main" : task.landing === "pull-request" ? "By pull request, you merge" : null;
  if (state === "done") {
    const how = landedHow(task);
    if (!how) return "Closed before it landed";
    const at = landedAt(task);
    return `${how}${at === null ? "" : ` ${whenSaid(at, now)}`}`;
  }
  if (task.land?.state === "stopped") return "Not merged";
  const kinds = new Set(asksOf(task).map((each) => each.entry.kind));
  if (kinds.has("open")) {
    const opens = draftsToOpen(task).length;
    return opens > 0 ? `${count(opens, "pull request")} to open` : `${count(pullsToUpdate(task).length, "pull request")} to update`;
  }
  if (kinds.has("post")) {
    const replies = Math.max(1, task.replies?.body.replies.length ?? 1);
    return `${replies} ${replies === 1 ? "reply" : "replies"} to post`;
  }
  if (kinds.has("merge")) return "Approved, not merged";
  const differs = differing(task);
  if (differs) return textDiffers(differs) ? "New words to approve" : "A reviewer was not asked";
  const waits = state === "other" ? landWaitOf(task, wait.people) : null;
  if (!waits) return null;
  if (waits.who === "GitHub") return "GitHub: the checks";
  return `${upperFirst(waits.who)}${wait.since === null ? ": the review" : `, for ${agoAt(wait.since, now)}`}`;
}

/** A pull request as a small row, where the task opened several: its number, and where it stands in a word or two. */
function pullPart(pull: Pull): PartRow {
  const { group } = pullStateOf(pull);
  const wait = pullWaitOf(pull);
  const stands = pull.state === "merged" ? "merged" : pull.state === "closed" ? "closed" : wait === "checks" ? "its checks run" : wait === "review" || wait === "again" ? "in review" : group === "needs-you" ? "to fix" : pull.review === "approved" ? "approved" : "open";
  const mark = pull.state === "merged" ? "past" : pull.state === "closed" ? "aside" : group === "needs-you" ? "here" : "wait";
  return { key: pullKey(pull), mark, text: `${pullName(pull)}, ${stands}`, opens: "land" };
}

/** A swarm's parts under the lead's Build, then its own steps in one fold: they come once every part is in. */
function swarmSubs(stands: readonly PartStand[], steps: readonly PartRow[]): PartRow[] {
  const own = steps.flatMap((row) => row.folded ?? [row]).map((row): PartRow => ({ ...row, mark: "todo" }));
  const rows = stands.map(({ name, said }): PartRow => ({ key: partKey(name), mark: PART_MARKS[said.mark], text: `${name}, ${said.fact}`, opens: "build" }));
  return own.length === 0 ? rows : [...rows, { key: "to-come-lead", mark: "todo", text: `${count(own.length, "step")} after them`, opens: null, folded: own }];
}

const messageSays = (task: Task, message: OutgoingArtifact) => `A message for ${recipient(task, message.body)}`;

/** The stages of the task, in order. `acceptedAt` is when its report was accepted, which the decision record holds; `people` names a GitHub login; `stands` holds a swarm's parts; `list` is the task's row as the task list says it, read from the task alone where a caller has no list. */
export function partsOf(task: Task, state: ThreadState, now: number = Date.now(), acceptedAt: number | null = null, people: readonly SlackColleague[] = [], stands: readonly PartStand[] = [], list: RowSaid | null = null): Part[] {
  const thread = { ...state, now };
  const every = workflowOf(task, thread, now);
  const rows = every.filter((row) => row.key !== MESSAGE_KEY);
  const move = moveOf(task, thread);
  const at = stageInHand(task, thread.archived ?? false);
  const stopped = task.land?.state === "stopped" && !thread.archived;
  const handAt = Math.min(at, rows.length - 1);
  const said = list ?? rowSaid({ task, move: moveOf(task, { ...thread, sent: thread.sent ?? null }), people, turn: thread.turn });
  // An ask of the user's is said by the stage that holds it, in words that name it there.
  const asking = said.mark === RowMark.you && !move.fact && asksOf(task, thread.working, thread.open).some((ask) => ask.text === move.text);
  const isInHand = (row: StepRow) => row.state !== "done" && row.state !== "todo" && row.state !== "skipped";
  // A mechanic task has no stage: what it stands on is its first row in hand, an act or its report. Each thing it left undone is a row of its own, which its name says.
  const placedAt = thread.archived || asking ? -1 : task.kind === "mechanic" ? rows.findIndex((row) => isInHand(row) && !row.key.startsWith(LEFT_KEY)) : handAt;
  const parts = rows.map((row, index): Part => {
    const own =
      row.key === "intent" ? intentSays(task, row.state, now)
      : row.key === "build" ? buildSays(task, row.state)
      : row.key === "built" ? builtSays(task, row.state, now, acceptedAt)
      : row.key === "answer" ? answerSays(task, row.state, thread.archived ?? false)
      : row.key === "land" ? landSays(task, row.state, now, { since: move.since, people })
      : row.key.startsWith(LEFT_KEY) ? "Left undone"
      : null;
    const inHand = isInHand(row);
    // A stage in hand that has no word of its own says the move: who it waits on, what the plugin runs.
    const holdsFact = move.fact !== undefined && inHand && (task.kind === "mechanic" || index === handAt);
    // A thread closed in bb before its finished work landed: the last stage says so, and holds what the user does about it.
    const unlanded = move.nobody === Nobody.closedThread && index === rows.length - 1;
    const settles = row.key === "land" && inHand && !thread.archived && differing(task) !== undefined;
    const asRow = inHand && index === placedAt && !settles ? said : null;
    const say = unlanded ? CLOSED_UNLANDED : asRow?.say ?? own ?? (inHand && heldBy(task) ? "Waits on your answer" : inHand ? (move.text || claudeDoes(task, at)) : null);
    const planned = row.key === "build" && task.plan?.status === "waiting";
    const listed = row.key === "land" && task.opened.length > 1 ? [] : (row.rows ?? []).filter((each) => LISTED.test(each.key));
    const pulls = listed.filter((each) => each.key.startsWith("pull-"));
    const asks = row.state === "you";
    const subs = !inHand || planned || row.key === "built" || row.key === "answer" ? [] : listed.length === pulls.length && pulls.length <= 1 ? [] : listed;
    const swarms = row.key === "build" && inHand && partsLeft(task).length > 0;
    const message = (row.rows ?? []).filter((each) => each.key === MESSAGE_KEY);
    // A drafted message is what the stage waits on, unless the task asks something else first.
    const sends = message.length > 0 && asksOf(task, thread.working, thread.open).every(({ entry }) => entry.kind === "send") && task.outgoing;
    // A stage a closed task never passed says so, with no tick, and asks nothing more.
    const unread = row.key === "answer" && thread.archived === true && task.answer?.status !== "approved";
    const closedShort = unread || (row.state === "done" && ((row.key === "built" && task.built !== null && task.built.status !== "approved") || (row.key === "land" && landedHow(task) === null)));
    return {
      key: row.key,
      name: row.title,
      ...(holdsFact ? { holdsFact } : {}),
      mark: unlanded ? "stop" : closedShort ? "aside" : sends || settles ? "you" : asRow ? HAND_MARKS[asRow.mark] : stopped && row.key === "land" ? "stop" : MARKS[row.state],
      say: sends ? messageSays(task, sends) : say,
      // A mechanic task has no stages: its acts and its report all show on the one sheet of its work.
      opens: row.opens ?? (task.kind === "mechanic" ? "build" : (row.key as ListTab)),
      subs: [...[...message, ...(swarms ? [] : subs)].map((each) => subOf(each, asks || each.key === MESSAGE_KEY)), ...(swarms ? swarmSubs(stands, subs.map((each) => subOf(each, asks))) : []), ...(inHand && row.key === "land" && task.opened.length > 1 ? task.opened.map(pullPart) : [])],
    };
  });
  // A mechanic task has no stage to list the message under: it is a row of the list's own, at its place among the acts and the report.
  const messageAt = every.findIndex((row) => row.key === MESSAGE_KEY);
  if (messageAt < 0 || !task.outgoing) return parts;
  const message: Part = { key: MESSAGE_KEY, name: every[messageAt]!.title, mark: "you", say: messageSays(task, task.outgoing), opens: MESSAGE_KEY, subs: [] };
  return [...parts.slice(0, messageAt), message, ...parts.slice(messageAt)];
}

/** A small row that has a sheet of its own, in place of its stage's: a step that is not the one in hand, or a question to come. */
export type OwnSheet = { stage: "build"; index: number; step: Step } | { stage: "intent"; branch: Branch };

/** The own sheet of the row of this key; null for a row that its stage's sheet holds. */
export function ownSheetOf(task: Task, parts: readonly Part[], key: string): OwnSheet | null {
  const index = task.steps.findIndex((_, at) => stepKey(at) === key);
  const step = task.steps[index];
  const row = parts.flatMap((each) => each.subs).flatMap((each) => [each, ...(each.folded ?? [])]).find((each) => each.key === key);
  // The step in hand is on its stage's own sheet: a press on it shows that one. The next step, not begun, has its own.
  if (step) return progressOf(task.steps, hasLanded(task)).next?.number !== index + 1 || row?.mark === "todo" ? { stage: "build", index, step } : null;
  const branch = task.interview?.branches.find((each) => questionKey(each.id) === key && each.state === "open" && each.id !== currentOf(task.interview)?.id);
  return branch ? { stage: "intent", branch } : null;
}
