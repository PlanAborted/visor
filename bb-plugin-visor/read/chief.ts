// What the chief may do with a task that waits on a decision: press its move,
// decide it in the user's place, or bring it to the user.
import type { Decision, Task } from "../model/index.js";
import { automaticTakes, builtIsUsers, planIsUsers, workIsUsers, type AskKind } from "./asks.js";
import { brainstormRuns } from "./brainstorm.js";
import { yesIsUsers } from "./interview.js";
import { chiefRunStopped, itemOf, landingStopped, MoveFact, type Move, type WaitingItem } from "./move.js";

/**
 * What the chief may do with a task that waits. press: the move only sends
 * the session on, and decides nothing: the plugin sends it, and the chief
 * steers the session once it stopped on it again. decide: the chief takes it
 * in the user's place: with Automatic Off, only a question a revert undoes,
 * from an earlier decision of the user; with Automatic On, every ask that
 * asks.ts marks automatic, a Built report and its drifts included, at every tier, except a report that leaves a
 * real-system change not made (builtIsUsers). bring: everything else is the
 * user's, and every decision of a work folder's task, Automatic or not (workIsUsers), so the chief wakes for none of it but a Built report, which it brings with its guess (wake.ts).
 */
export type ChiefMay = "press" | "decide" | "bring";

/** The ask kind of what waits, as asks.ts lists it. */
function askKindOf(task: Task, item: WaitingItem, move: Move): AskKind | null {
  switch (item.kind) {
    case "question":
      return task.decisions.find((decision) => decision.id === item.id)?.command ? "go" : "question";
    case "plan":
      return "plan";
    case "built":
      return "built";
    case "answer":
      return "agree";
    case "pulls":
      return "open";
    case "replies":
      return "post";
    case "outgoing":
      return "send";
    case "move":
      return move.ask === "answer" ? (brainstormRuns(task.interview) || yesIsUsers(task.interview) ? "react" : "answer") : null;
  }
}

/** Why the chief may not answer a question, or null when it may: Off, only one a revert undoes; On, any but a one-way one. One only the user can see or do is never its. */
export function chiefMayNot(decision: Decision, automatic = false): string | null {
  if (decision.command !== null) return "A Go on a real system is the user's own press. Bring it with visor_chief_bring.";
  if (decision.toChange !== null) return "A switch to a change task widens the task's scope: it is the user's. Bring it with visor_chief_bring.";
  if (decision.inPerson) return "Only the user can see or do what this asks. Bring it with visor_chief_bring.";
  if (decision.reversible === false) return "A revert does not undo this choice. It is the user's: bring it with visor_chief_bring.";
  if (decision.reversible === null && !automatic) {
    return "This question changes no code: it is about meaning or scope, which is the user's while Automatic is Off. Bring it with visor_chief_bring.";
  }
  return null;
}

export function chiefMay(task: Task | null | undefined, move: Move, automatic = false): ChiefMay | null {
  const item = itemOf(task, move);
  if (!item || !task) return null;
  // Only the user types a password or a yes in their terminal.
  if (move.fact === MoveFact.prompts) return "bring";
  const kind = askKindOf(task, item, move);
  const mayDecide = automatic && !workIsUsers(task);
  if (item.kind === "question") {
    if (workIsUsers(task)) return "bring";
    const question = task.decisions.find((decision) => decision.id === item.id);
    return question && !chiefMayNot(question, automatic) ? "decide" : "bring";
  }
  if (item.kind === "move") {
    // What the user likes is theirs, Automatic or not: the chief neither reacts, brings nor guesses it.
    if (kind === "react") return null;
    // The interview's question is the user's own words while Automatic is Off: the chief neither brings nor guesses it.
    if (kind === "answer") return mayDecide ? "decide" : null;
    // A stopped landing runs again on a Try again: under Automatic the chief presses it, and a stop on its own run is the user's.
    if (landingStopped(task)) return mayDecide && !chiefRunStopped(task) ? "decide" : "bring";
    return move.action ? "press" : "bring";
  }
  // A report that leaves a real-system change not made is the user's under Automatic too.
  if (item.kind === "built" && task.built && builtIsUsers(task.built.body)) return "bring";
  // So is a plan that changes a settings profile or the policy file.
  if (item.kind === "plan" && task.plan && planIsUsers(task.plan.body)) return "bring";
  return mayDecide && kind !== null && automaticTakes(kind) ? "decide" : "bring";
}
