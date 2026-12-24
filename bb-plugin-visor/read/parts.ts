// The four stages of a task as its page lists them: each one mark and one short line, and small rows only under the
// stage in hand while it holds several things (the interview's questions, the steps that run, two pull requests or more).
// The states are workflowOf's (workflow.ts); the words are the page's own, a few for each state.
import { count, type Task } from "../model/index.js";
import { asksOf, draftsToOpen, pullsToUpdate } from "./asks.js";
import { heldBy, waitingDecisions } from "./held.js";
import { awaitsAgreement, currentOf } from "./interview.js";
import { buildSteps, claudeDoes, hasLanded, moveOf, progressOf, stageInHand, type ThreadState } from "./move.js";
import { questionPosition } from "./sheets.js";
import { MESSAGE_KEY, workflowOf, type ListTab, type RowState, type StepRow } from "./workflow.js";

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

/** The rows of a stage the page lists under it: questions, steps, pull requests, a drafted message and their folds. */
const LISTED = /^(question-|step-|pull-|draft-pull-|done-before-|to-come-)/;

const subOf = (row: StepRow, asks: boolean): PartRow => ({
  key: row.key,
  mark: asks && row.state === "working" ? "here" : SUB_MARKS[row.state],
  text: row.title,
  opens: row.opens ?? null,
  folded: row.folded?.map((each) => subOf(each, asks)),
});

function intentSays(task: Task, state: RowState): string | null {
  const { interview } = task;
  if (state === "done") {
    const lines = interview?.understanding?.done.length ?? 0;
    return lines > 0 ? `You agreed ${count(lines, "requirement")}` : interview?.asStated ? "Taken as you said it" : null;
  }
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
  const at = next ? `Step ${next.number} of ${total}` : null;
  const asked = waitingDecisions(task);
  const command = asked.some((each) => each.command !== null);
  const what = asked.length === 0 ? null : asked.length > 1 ? `${asked.length} questions` : command ? "a command" : "a question";
  if (what) return at ? `${at}: ${what}` : `Asks ${what}`;
  if (state === "you" && next?.step.owner === "you") return `${at} is yours`;
  return at ?? (state === "working" ? "Claude plans it" : null);
}

function builtSays(task: Task, state: RowState): string | null {
  const { built } = task;
  if (state === "todo") return "You accept the result";
  if (state === "done") return built?.by === "chief" ? "The chief accepted it for you" : built?.by === "plugin" ? "Nothing in it was yours to decide" : built ? "You accepted it" : null;
  if (built?.status === "waiting" && !heldBy(task)) {
    const unmet = built.body.doneWhen.filter((line) => !line.met).length;
    return unmet > 0 ? `Finished, ${count(unmet, "requirement")} not met` : "Finished";
  }
  return task.checking?.state === "running" || state === "working" ? "Being checked" : null;
}

function answerSays(state: RowState): string | null {
  return state === "todo" ? "You read it" : state === "you" ? "The answer is ready" : state === "done" ? "You read it" : null;
}

function landSays(task: Task, state: RowState): string | null {
  if (state === "todo") return task.landing === "main" ? "Straight to main" : task.landing === "pull-request" ? "By pull request, you merge" : null;
  if (state === "done") return task.opened.length > 0 ? "Merged" : "On main";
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
  return null;
}

/** The stages of the task, in order. */
export function partsOf(task: Task, thread: ThreadState, now: number = Date.now()): Part[] {
  const rows = workflowOf(task, thread, now).filter((row) => row.key !== MESSAGE_KEY);
  const move = moveOf(task, thread);
  const at = stageInHand(task, thread.archived ?? false);
  const stopped = task.land?.state === "stopped" && !thread.archived;
  return rows.map((row) => {
    const own =
      row.key === "intent" ? intentSays(task, row.state)
      : row.key === "build" ? buildSays(task, row.state)
      : row.key === "built" ? builtSays(task, row.state)
      : row.key === "answer" ? answerSays(row.state)
      : row.key === "land" ? landSays(task, row.state)
      : null;
    const inHand = row.state !== "done" && row.state !== "todo" && row.state !== "skipped";
    // A stage in hand that has no word of its own says the move: who it waits on, what the plugin runs.
    const say = own ?? (inHand && heldBy(task) ? "Waits on your answer" : inHand ? (move.text || claudeDoes(task, at)) : null);
    const planned = row.key === "build" && task.plan?.status === "waiting";
    const listed = (row.rows ?? []).filter((each) => LISTED.test(each.key));
    const pulls = listed.filter((each) => each.key.startsWith("pull-"));
    const asks = row.state === "you";
    const subs = !inHand || planned || row.key === "built" || row.key === "answer" ? [] : listed.length === pulls.length && pulls.length < 2 ? [] : listed;
    const message = (row.rows ?? []).filter((each) => each.key === MESSAGE_KEY);
    return {
      key: row.key,
      name: row.title,
      mark: stopped && row.key === "land" ? "stop" : MARKS[row.state],
      say,
      opens: row.opens ?? (row.key as ListTab),
      subs: [...subs, ...message].map((each) => subOf(each, asks)),
    };
  });
}
