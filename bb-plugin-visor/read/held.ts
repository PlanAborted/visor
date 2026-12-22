// What a question holds. A question the session asks the user may change the work, so while it waits, and while the
// session works on its answer, the report, the answer or the pull request drafts written before it ask for no approval:
// they stay to read. Any question holds them, as no field tells which ones bear on the work: one the
// session forgot would leave a one-way press live. A Go holds none, as its command changes nothing of the work.
//
// The hold ends in one of three ways: the session rests with nothing changed and they ask again (settling, cleared by
// the sessions domain), the session writes a new version, or the answer added a build step, which withdraws them
// (withdraw.ts). decidable (asks.ts) refuses the approval itself, so every press and the chief's relay meet one check.
import type { Decision, Task } from "../model/index.js";

/** What holds a task's drafts: a question that waits on the user, or their answer, which the session still works on. */
export const HeldBy = { question: "question", answer: "answer" } as const;
export type HeldBy = (typeof HeldBy)[keyof typeof HeldBy];

/** The kinds of pane artifact a question holds. */
export const HELD_KINDS = ["built", "answer", "pulls"] as const;
export type HeldKind = (typeof HELD_KINDS)[number];

const waits = (decision: Decision) => decision.status === "waiting";
const isQuestion = (decision: Decision) => decision.command === null;
/** Whether a decision waits on the user and may change the work: a question that is no switch card. */
const holds = (decision: Decision) => waits(decision) && isQuestion(decision) && decision.toChange === null;

/** The questions and Gos that wait on the user, in the order they take them: the questions first, as one may change what a Go is for. */
export function waitingDecisions(task: Pick<Task, "decisions">): Decision[] {
  const waiting = task.decisions.filter(waits);
  return [...waiting.filter(isQuestion), ...waiting.filter((decision) => !isQuestion(decision))];
}

/** The report, the answer and the drafts that wait for a decision, held or not. */
export const waitingOf = (task: Task): HeldKind[] => HELD_KINDS.filter((kind) => task[kind]?.status === "waiting");

/** What holds a task's report, answer or drafts, or null when nothing does or none of them waits. */
export function heldBy(task: Task): HeldBy | null {
  if (waitingOf(task).length === 0) return null;
  if (task.decisions.some(holds)) return HeldBy.question;
  return task.settling === null ? null : HeldBy.answer;
}

/** Whether a question or its answer holds an artifact of this kind. */
export const isHeld = (task: Task, kind: string): boolean => (HELD_KINDS as readonly string[]).includes(kind) && heldBy(task) !== null;

/** Why a held artifact takes no approval, as its pane says it. A task set aside works on no answer until it resumes. */
export function heldLine(task: Pick<Task, "hold">, by: HeldBy): string {
  if (by === HeldBy.question) return "Waits on your answer to a question, which may change it.";
  return task.hold
    ? "Waits for Claude to work on your answer, which may change it. The task is on hold: resume it first."
    : "Waits while Claude works on your answer, which may change it.";
}

/** Why a press or a relay that decides what a question holds is refused, or null when nothing holds it. */
export function questionHoldRefusal(task: Task): string | null {
  const by = heldBy(task);
  if (by === null) return null;
  if (by === HeldBy.question) return "Not yet: a question of this task waits for the user's answer, which may change this work. Answer it first.";
  return task.hold
    ? "Not yet: Claude has the user's answer to a question still to work on, which may change this work, and the task is on hold. It asks again once the task resumes and Claude rests."
    : "Not yet: Claude works on the user's answer to a question, which may change this work. It asks again once Claude rests.";
}

/** The task held from now on for an answer the session only just heard: a rest before it heard the answer ends no hold. */
export const heldFrom = (task: Task, now: number): Task => (waitingOf(task).length === 0 ? task : { ...task, settling: now });

/** Whether a question's answer stands otherwise than it did: it stopped waiting, or the user's own answer replaced the chief's. */
function answeredSince(before: Task, after: Task): boolean {
  return before.decisions.some((was) => {
    const now = after.decisions.find((each) => each.id === was.id);
    if (holds(was)) return !now || !waits(now);
    return isQuestion(was) && was.toChange === null && was.status === "answered" && now?.status === "answered" && (now.answeredBy !== was.answeredBy || now.choice !== was.choice);
  });
}

/**
 * When a question's answer last changed while a report, an answer or drafts waited, kept until the session rests on it.
 * Null once none of them waits, or the session wrote a new version of one, which it wrote with the answer at hand.
 */
export function settlingOf(before: Task, after: Task, now: number): number | null {
  const waiting = waitingOf(after);
  if (waiting.length === 0) return null;
  if (answeredSince(before, after)) return now;
  return waiting.some((kind) => before[kind]?.version !== after[kind]?.version) ? null : after.settling;
}
