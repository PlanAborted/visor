// What a step back withdraws. A task stands in one phase of its work; an ask of the user's belongs to the phase it
// was written in. When the task goes back to an earlier phase (its intent asked again, a plan that waits again or was
// sent back, a report or an answer sent back, a landed task opened again), every waiting ask of a later phase was
// written on a state that may no longer hold: it is withdrawn, kept readable with why, and the session writes it again
// from the new state. The rule is an invariant the store applies on every write, never a step of each back-move.
//
// A build step that is not done (one an answer added, or one opened again) withdraws what hands the build over, the
// report, the answer and the pull request drafts, and nothing else: a question asked beside them still stands.
//
// Drafts whose every pull request merged or closed while they waited are withdrawn too: a press on them could write nowhere.
//
// A Slack message (outgoing) belongs to no phase, so no step back withdraws it. It is withdrawn once the user wrote,
// after it was drafted, where it would go: they answered themselves.
//
// The push and merge asks read the pull requests as GitHub holds them: they are not withdrawn here.
import { askPhaseSchema, type AskPhase, type Decision, type OutgoingArtifact, type Task } from "../model/index.js";
import { draftsLeft } from "./asks.js";
import { HELD_KINDS } from "./held.js";
import { brainstormRuns } from "./brainstorm.js";
import { interviewRuns } from "./interview.js";
import { noteAnswered, slackTime } from "./slack.js";

const order = (phase: AskPhase) => askPhaseSchema.options.indexOf(phase);

/** The phase a task stands in, and the step back that put it there, or null when it went forward. */
export interface InHand {
  phase: AskPhase;
  back: string | null;
}

/** The phase in hand, from the task alone. */
export function phaseInHand(task: Task): InHand {
  const interview = task.interview;
  if (interviewRuns(interview)) return { phase: "intent", back: "The intent was asked again" };
  const { plan, built, answer } = task;
  if (plan && plan.status !== "approved") {
    const words = { waiting: `Plan v${plan.version} waits for a decision`, "sent-back": `Plan v${plan.version} was sent back`, withdrawn: `Plan v${plan.version} was withdrawn` };
    return { phase: "plan", back: words[plan.status] };
  }
  if (task.reopened) return { phase: "build", back: "The task was opened again" };
  if (built && (built.status === "sent-back" || built.status === "withdrawn")) return { phase: "build", back: `Report v${built.version} was ${built.status === "sent-back" ? "sent back" : "withdrawn"}` };
  if (answer && (answer.status === "sent-back" || answer.status === "withdrawn")) return { phase: "build", back: `Answer v${answer.version} was ${answer.status === "sent-back" ? "sent back" : "withdrawn"}` };
  // A report waiting again on a task that drafted or opened its pull requests, as the chief's Accept taken back leaves it.
  if (built?.status === "waiting" && (task.pulls || task.replies || task.opened.length > 0)) return { phase: "evaluate", back: `Report v${built.version} waits for a decision again` };
  if (built?.status === "approved" || task.pulls || task.replies || task.opened.length > 0 || task.land) return { phase: "land", back: null };
  if (built || answer) return { phase: "evaluate", back: null };
  if (!plan && task.steps.length === 0) return { phase: "plan", back: null };
  return { phase: "build", back: null };
}

/** The end of every why a step back writes, which tells its withdrawals from the session's own. */
const AGAIN = "the session writes it again from the new state.";
/** Why a later ask was withdrawn, as the user reads it beside the ask. */
export const withdrawnWhy = (back: string) => `${back} after this was written: ${AGAIN}`;

/**
 * Why an ask of a later phase is not written now, or null when it is: the task stands back in a phase the new ask
 * does not end (its intent asked, its plan not approved, or, for the land's asks, its report sent back or the task
 * opened again), so the store would withdraw it on the write that makes it.
 */
export function laterRefusal(task: Task, of: AskPhase): string | null {
  const { phase, back } = phaseInHand(task);
  const holds = phase === "intent" || phase === "plan" || (of === "land" && phase === "build");
  if (!back || !holds || order(of) <= order(phase)) return null;
  const first = phase === "intent" ? `find the intent with ${brainstormRuns(task.interview) ? "visor_brainstorm" : "visor_intent"}` : phase === "plan" ? "propose the plan again with visor_propose_plan" : "report what was built with visor_report_built";
  return `${back}: the task stands back in its ${phase} phase, so nothing of a later phase is handed over now. First ${first}, then write this again from the new state.`;
}

/** The tool that asks a withdrawn card again: a Go card's, a switch card's, or a question's. */
const askAgainWith = (decision: Decision) => (decision.command !== null ? "visor_go" : decision.toChange !== null ? "visor_switch" : "visor_ask");

/**
 * What a step back withdrew, for the session to write again: with before, what waited there and is withdrawn now;
 * with none, each artifact the task still holds withdrawn. Null when there is none.
 */
export function writeAgain(after: Task, before: Task | null): string | null {
  const { plan, built, answer, pulls, replies } = after;
  const withdrawn = (kind: "plan" | "built" | "answer" | "pulls" | "replies") => after[kind]?.status === "withdrawn" && (!before || before[kind]?.status === "waiting");
  const lines = [
    withdrawn("plan") ? `plan v${plan?.version}, to propose again with visor_propose_plan` : null,
    withdrawn("built") ? `Built report v${built?.version}, to report again with visor_report_built once the build is done` : null,
    withdrawn("answer") ? `answer v${answer?.version}, to report again with visor_report_answer` : null,
    withdrawn("pulls") && draftsLeft(after).length > 0 ? `PR drafts v${pulls?.version}, to draft again with visor_propose_pulls` : null,
    withdrawn("replies") ? `replies v${replies?.version}, to draft again with visor_propose_replies` : null,
    ...after.decisions
      .filter((decision) => decision.status === "withdrawn" && decision.why?.endsWith(AGAIN) && before?.decisions.find((each) => each.id === decision.id)?.status === "waiting")
      .map((decision) => `question ${decision.id} (${decision.plain ?? decision.question}), to ask again with ${askAgainWith(decision)} if it still applies`),
  ].filter((line): line is string => line !== null);
  return lines.length === 0 ? null : `A step back withdrew what was written before it: ${lines.join("; ")}. Write each again from the new state: the agreed intent, the plan in force, or the note that sent it back.`;
}

/** Why nothing that hands the build over stands while a step of Claude's in it is not done, or null when none is left: a step of the user's holds no report. */
export function undoneRefusal(task: Pick<Task, "steps">): string | null {
  const at = task.steps.findIndex((step) => step.owner === "claude" && !step.afterLanding && step.state !== "done");
  return at < 0 ? null : `Step ${at + 1} is not done: finish it, or drop it from the plan with a revision, then hand the work over.`;
}

/** The task with every waiting ask that no longer stands withdrawn: one of a later phase, a hand-over of a build with a step not done, drafts no pull request can take, or a Slack message the user already answered. Drafts whose last pull request took them are approved in the same write. */
export function withdrawLater(task: Task): Task {
  return withdrawAnswered(settleUntaken(withdrawOutbuilt(withdrawLaterPhases(task))));
}

/** The task with its waiting Slack message withdrawn over a post of the user's, when the post is newer than what it was drafted after. */
function takeBack(task: Task, outgoing: OutgoingArtifact, ts: string): Task {
  if (Number(ts) <= Number(outgoing.seen ?? 0)) return task;
  return { ...task, outgoing: { ...outgoing, status: "withdrawn", note: `The user already wrote there themselves, at ${slackTime(ts)}.` } };
}

/** The task with its waiting Slack message withdrawn when the user's post is now the last one it answers; else the same task. */
function withdrawAnswered(task: Task): Task {
  const { outgoing } = task;
  if (outgoing?.status !== "waiting") return task;
  // A message that answered no post can meet a note later, as a first DM does once its colleague writes.
  const note = outgoing.answers === null ? noteAnswered(task, outgoing.body) : task.slack.find((each) => each.thread === outgoing.answers);
  return note?.last?.mine ? takeBack(task, outgoing, note.last.ts) : task;
}

/** The task with its waiting first DM withdrawn once the user wrote to that colleague themselves, in a DM the task holds no note of: members are that DM's, by Slack id. */
export function withdrawFirstDm(task: Task, members: readonly string[], ts: string): Task {
  const { outgoing } = task;
  if (outgoing?.status !== "waiting" || outgoing.body.person === null || !members.includes(outgoing.body.person)) return task;
  return takeBack(task, outgoing, ts);
}

/** Why drafts are withdrawn, or not taken, once each of their repos' pull requests ended. */
export const NO_PULL_TAKES = "Every pull request these drafts are for is merged or closed, so nothing takes them.";

/**
 * The task whose waiting drafts have none left to open or to write: approved when a pull request holds this version, as
 * only the user's press writes it there, so no failure after the last write leaves them waiting; else withdrawn. The
 * same task while one is left.
 */
function settleUntaken(task: Task): Task {
  const { pulls } = task;
  if (pulls?.status !== "waiting" || draftsLeft(task).length > 0) return task;
  const taken = task.opened.some((pull) => pull.draftVersion === pulls.version);
  return { ...task, pulls: taken ? { ...pulls, status: "approved" } : { ...pulls, status: "withdrawn", note: NO_PULL_TAKES } };
}

/** The task with the waiting report, answer and drafts withdrawn when a build step is not done; the same task when none is. */
function withdrawOutbuilt(task: Task): Task {
  const waits = HELD_KINDS.filter((kind) => task[kind]?.status === "waiting");
  if (waits.length === 0 || undoneRefusal(task) === null) return task;
  const note = withdrawnWhy("The build gained work");
  return waits.reduce((next, kind) => ({ ...next, [kind]: { ...next[kind], status: "withdrawn" as const, note } }), task);
}

/** The task with every waiting ask of a later phase than the one in hand withdrawn; the same task when none is. */
function withdrawLaterPhases(task: Task): Task {
  const { phase, back } = phaseInHand(task);
  if (!back) return task;
  const later = (of: AskPhase) => order(of) > order(phase);
  const why = withdrawnWhy(back);
  const laterDecision = (decision: Decision) => decision.status === "waiting" && decision.phase !== null && later(decision.phase);
  let changed = false;
  const withdraw = <A extends { status: string; note: string | null }>(artifact: A | null, of: AskPhase): A | null => {
    if (artifact?.status !== "waiting" || !later(of)) return artifact;
    changed = true;
    return { ...artifact, status: "withdrawn", note: why };
  };
  const next: Task = {
    ...task,
    plan: withdraw(task.plan, "plan"),
    built: withdraw(task.built, "evaluate"),
    answer: withdraw(task.answer, "evaluate"),
    pulls: withdraw(task.pulls, "land"),
    replies: withdraw(task.replies, "land"),
    decisions: task.decisions.map((decision) => (laterDecision(decision) ? { ...decision, status: "withdrawn" as const, why } : decision)),
  };
  return changed || task.decisions.some(laterDecision) ? next : task;
}
