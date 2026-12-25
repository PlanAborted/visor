// What a swarm's part asks of its lead, read from the part's own task, and the repos whose main holds a swarm's work.
import { CheckingState, type Task } from "../../model/index.js";
import { tookBack } from "../../read/takeback.js";
import { builtIsUsers, planIsUsers } from "../../read/asks.js";
import { alreadySent, hasLanded, itemOf, landingStopped, sentKeyOf, unlinkedWaitOf, type Move } from "../../read/move.js";

/** What waits on the lead: what it is in a few words, and a key that changes when it does. */
export interface PartWait {
  key: string;
  what: string;
}

/** What waits on the lead of a part that rests on a move, or null while the plugin still sends the part on or nothing waits. */
export function partWait(task: Task, move: Move, sentOn: string | null | undefined): PartWait | null {
  const unlinked = unlinkedWaitOf(task, move);
  if (unlinked) return { key: `unlinked:${unlinked.number}:${unlinked.step.note ?? ""}`, what: `its step ${unlinked.number} waits, and nothing wakes it: ${unlinked.step.note ?? "no note"}` };
  const item = itemOf(task, move);
  if (!item) return null;
  if (task.setupFailed) return { key: item.key, what: "bb could not set up its workspace" };
  if (task.hold) return { key: `held:${task.hold.at}`, what: `the ${task.hold.by} holds it: ${task.hold.why}` };
  if (move.action) return alreadySent(sentOn, move) ? { key: sentKeyOf(move), what: `it stopped again on what the plugin sent it on with (${move.text})` } : null;
  if (item.kind === "question") return { key: item.key, what: "a question" };
  if (item.kind === "plan") return { key: item.key, what: "its plan" };
  if (item.kind === "built") return { key: item.key, what: "its Built report" };
  // A stop on a new run is a new stop, whatever its words.
  if (landingStopped(task)) return { key: `${item.key}@${task.land!.at}`, what: "its merge into the swarm's branch stopped" };
  if (move.ask === "answer") return { key: item.key, what: "a question on its intent, which the split already says" };
  return { key: item.key, what: move.text };
}

/**
 * Why what waits on a part is the user's, whatever the lead thinks of it, or null when the lead decides it: a choice a
 * revert does not undo, an answer they took back, a settings file, or a real-system change no one made.
 */
export function partIsUsers(lead: Task, task: Task, item: NonNullable<ReturnType<typeof itemOf>>): string | null {
  if (item.kind === "question") {
    if (tookBack(lead, task.part!.name, item.id)) return `The user took back your answer, and ${item.id} asks them the same on your own record.`;
    const asked = task.decisions.find((each) => each.id === item.id);
    if (asked?.toChange != null) return "The question widens the task's scope.";
    if (asked?.inPerson) return "Only the user can see or do what this asks.";
    return asked?.reversible === false ? "A revert does not undo this choice." : null;
  }
  if (item.kind === "plan" && task.plan) {
    const settings = planIsUsers(task.plan.body);
    if (settings) return `The plan is the user's: ${settings}.`;
    return task.plan.body.risk.reversible ? null : "A revert does not undo this plan.";
  }
  return item.kind === "built" && task.built ? builtIsUsers(task.built.body) : null;
}

/**
 * Whether no part landed on the swarm's branch after its lead's last passed report, which the plugin takes only from a
 * lead that holds that whole branch (domains/build/index.ts#notTaken). What landed there later is in nothing the lead
 * handed over. A part whose record is gone is not known to be in.
 */
export function handedOverWhole(lead: Task, parts: readonly (Task | null)[]): boolean {
  const { checking } = lead;
  if (checking?.state !== CheckingState.passed) return false;
  return parts.every((part) => part !== null && (part.land?.state !== "landed" || part.land.at <= checking.at));
}

/**
 * The repos whose main holds a landed task's work, by name. A repo the user left out of the pull requests is not one,
 * and a task that landed with no repo changed has none.
 */
export function reposOnMain(task: Task): string[] {
  if (!hasLanded(task)) return [];
  if (task.land?.state === "landed") return task.land.commits.map((each) => each.repo);
  return task.opened.filter((pull) => pull.state === "merged").map((pull) => pull.repo);
}
