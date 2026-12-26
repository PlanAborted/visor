// What a switch refuses, and what it changes: an answer task becomes a change task on the user's word or on their
// Build it press (domains/build answer_build), so the research stays in the same thread. Only that way: a change task never becomes an answer task. Only before the user
// agreed with the answer, as End the task ends it: a Build this press on the agreed answer starts a new change task instead. The change then finds its own intent and plan, at a tier of its
// own, and edits nothing until both are in force (editRefusal). The tool reads the user's words before these rules
// and passes the answer in as heard.
import { BUILD_THIS, type Task } from "../../model/index.js";
import { doneLines } from "../../read/interview.js";

/** A switch the task refuses as it stands in its turn: the session or the press that asked is told why. */
export class SwitchRefused extends Error {}

/** Why an answer task does not become a change task, or null when it does. */
export function switchRefusal(task: Task, quote: string | null, heard: boolean): string | null {
  if (task.kind !== "answer") return `Only an answer task becomes a change task: this is ${task.kind === "change" ? "a change task already" : "a mechanic task"}.`;
  if (task.answer?.status === "approved") return `The user agreed with the answer, which closed this task: a change starts as a new task. Tell the user in your final response that the ${BUILD_THIS} press on the Answer sheet starts it.`;
  if (quote && !heard) return "Those words are not in what the user typed in this thread, or passed on through the chief, since the research began: the ask that started it never asks for a change. Quote their own words asking for the change, or put the switch on a card with no quote.";
  return null;
}

/**
 * The answer task as a change task: its answer kept for reading, its intent, tier, plan and steps cleared for the
 * change's own, which is found by questions even where a brainstorm found the research's. The brief, the grounding and the decisions stay: they are the research the change starts from.
 */
export function switched(task: Task): Task {
  const replaced = task.answer && { answer: task.answer, intent: task.intent, done: doneLines(task) };
  return { ...task, kind: "change", answer: null, replaced, intent: null, tier: null, plan: null, steps: [], asked: task.asked && { ...task.asked, brainstorm: false } };
}

/** What the session does once the task is a change task. */
export function switchedText(change: string): string {
  return [
    `This is a change task now: ${change}`,
    "Find the change's intent with visor_intent, its ask the user's words asking for the change (or, on their press, the line of the card or of the answer's change), then size it with visor_propose_plan: it edits no repo until both are in force.",
    "Write the brief again with visor_brief and revision when the change's problem is not the research's.",
    "The research answer stays readable in the Answer stage, and its document in thread storage.",
  ].join(" ");
}

/** What the session does on a press that builds the answer's change, by the press's name: the press is the user's ask, so the change is planned at once. */
export function builtOnPress(press: string, change: string): string {
  return `${press} is the user's ask: record its line, "${change}", as the ask with visor_intent, with asStated unless it leaves a decision of the user's open, then size it with visor_propose_plan at once, and build it as soon as the plan is in force.`;
}

/** The question of a switch card, and of its record when the user's words make the switch. */
export const switchQuestion = (change: string) => `Make this answer task a change task: ${change}`;
