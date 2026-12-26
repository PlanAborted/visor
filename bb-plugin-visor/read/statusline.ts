// A task's status line: where the task stands, read from its record each time it is drawn. The chief's messages
// carry a reference to a task, and bb draws this line in its place, so no message holds a copy of the state that ages.
// The sentence that leads the line is the task's row in the list (queue.ts, saidOf); this file reads what the line says under it.
import type { Decision, Hold, Step, Task } from "../model/index.js";
import { DECIDER } from "./decider.js";
import { landNowOf, PULL_STAGES, pullStageOf, PullStage } from "./landing.js";
import { hasLanded, lowerFirst, progressOf, whoOfNote } from "./move.js";
import { plainWords } from "./spoken.js";

/** One question of the task as the line names it: asked, answered (by whom, with which option) or withdrawn. */
export interface DecisionStatus {
  id: string;
  question: string;
  status: Decision["status"];
  answeredBy: Decision["answeredBy"];
  /** The label of the option taken; null when none was, or the answer was the user's own words. */
  choice: string | null;
}

/** A question the line was asked about that the task's record does not hold. */
export interface UnknownDecision {
  id: string;
  status: "unknown";
}

export interface TaskStatus {
  /** The step in hand: the first not done, as progressOf reads it; null when every step is done or none is planned. */
  step: { number: number; total: number; title: string; state: Step["state"]; note: string | null } | null;
  /** The landing while it runs or stopped; null before it starts and once it landed, which the move says. */
  landing: string | null;
  /** Who held the task and how, a deferral included; null when nothing holds it. */
  hold: Pick<Hold, "how" | "by"> | null;
  /** When the user set the task aside until, in ms; null when it is not set aside. */
  asideUntil: number | null;
  /** The question the reference names, when it names one. */
  decision: DecisionStatus | UnknownDecision | null;
}

/** The pull request landing's stage in the task list's words, until the merge was handled. */
function pullLanding(task: Task): string | null {
  const stage = pullStageOf(task);
  if (stage === null || stage === PullStage.handled) return null;
  return PULL_STAGES.find((each) => each.stage === stage)?.label ?? stage;
}

/** A landing on main as its Land view leads with it, until it landed. */
function mainLanding(task: Task): string | null {
  const now = landNowOf(task);
  return now === null || now.kind === "landed" ? null : now.title;
}

function decisionStatus(task: Task, id: string): DecisionStatus | UnknownDecision {
  const decision = task.decisions.find((each) => each.id === id);
  if (!decision) return { id, status: "unknown" };
  return {
    id,
    question: decision.question,
    status: decision.status,
    answeredBy: decision.answeredBy,
    choice: decision.choice === null ? null : decision.options[decision.choice]!.label,
  };
}

/**
 * The task's status line from its record: its step, landing and hold, when the user set it aside until (the
 * deferrals' date, which the record does not hold), and, with a question's id, where that question stands.
 */
export function statusLine(task: Task, decisionId: string | null = null, asideUntil: number | null = null): TaskStatus {
  const { next, total } = progressOf(task.steps, hasLanded(task));
  return {
    step: next ? { number: next.number, total, title: next.step.title, state: next.step.state, note: next.step.note } : null,
    landing: task.landing === "main" ? mainLanding(task) : pullLanding(task),
    hold: task.hold ? { how: task.hold.how, by: task.hold.by } : null,
    asideUntil,
    decision: decisionId === null ? null : decisionStatus(task, decisionId),
  };
}

/** A hold's kind in the line's words. */
const HOLD_WORDS: Record<Hold["how"], string> = { stopped: "Stopped", paused: "Paused", deferred: "Deferred" };
/** Who took an act, as the user reads it. */
const whoWords = (by: Hold["by"]) => lowerFirst(DECIDER[by]);

/**
 * The step the task stands on. Only a wait is said: the move line above says whether Claude works on it, which a todo
 * or doing state in the record lags behind.
 */
function stepWords(step: NonNullable<TaskStatus["step"]>): string {
  const where = `Step ${step.number} of ${step.total}`;
  const title = plainWords(step.title);
  if (step.state !== "waiting") return `${where}: ${title}`;
  return `${where}, waiting: ${title}${step.note ? ` (waits on ${whoOfNote(step.note)})` : ""}`;
}

function decisionWords(decision: DecisionStatus | UnknownDecision): string {
  if (decision.status === "unknown") return `Question ${decision.id}: not in this task's record`;
  if (decision.status === "waiting") return `Waits on your answer: ${plainWords(decision.question)}`;
  if (decision.status === "withdrawn") return `Withdrawn: ${plainWords(decision.question)}`;
  const by = decision.answeredBy ? ` by ${whoWords(decision.answeredBy)}` : "";
  return `Answered${by}${decision.choice ? `, ${decision.choice}` : ""}: ${plainWords(decision.question)}`;
}

/**
 * The line's parts under its move, each a sentence the user reads: the step, the landing, the hold, the date it is
 * set aside until (in the words `until` gives, the reader's own date) and the question.
 */
export function statusWords(status: TaskStatus, until: (at: number) => string): string[] {
  const { step, landing, hold, asideUntil, decision } = status;
  return [
    step ? stepWords(step) : null,
    landing,
    hold ? `${HOLD_WORDS[hold.how]} by ${whoWords(hold.by)}` : null,
    asideUntil === null ? null : `Set aside: ${until(asideUntil)}`,
    decision ? decisionWords(decision) : null,
  ].filter((each): each is string => each !== null);
}
