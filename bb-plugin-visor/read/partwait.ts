// What a swarm's part asks of its lead, read from the part's own task: the wake that tells the lead (domains/swarm) and
// the part's row (queue.ts) read it here, so a row says that the lead has an item only once the lead was told of that one.
import type { Task } from "../model/index.js";
import { alreadySent, itemOf, landingStopped, MoveFact, sentKeyOf, unlinkedWaitOf, type Move } from "./move.js";

/** What waits on the lead: what it is in a few words, and a key that changes when it does. */
export interface PartWait {
  key: string;
  what: string;
}

/** What waits on the lead of a part that rests on a move, or null while the plugin still sends the part on or nothing waits. */
export function partWait(task: Task, move: Move, sentOn: string | null | undefined): PartWait | null {
  if (move.fact === MoveFact.rests && task.rest) return { key: `rest:${task.rest.at}`, what: `it rests for this: ${task.rest.needs}. ${task.rest.why}` };
  const unlinked = unlinkedWaitOf(task, move);
  if (unlinked) return { key: `unlinked:${unlinked.number}:${unlinked.step.note ?? ""}`, what: `its step ${unlinked.number} waits, and nothing wakes it: ${unlinked.step.note ?? "no note"}` };
  const item = itemOf(task, move);
  if (!item) return null;
  if (task.setupFailed) return { key: item.key, what: "bb could not set up its workspace" };
  if (task.hold) return { key: `held:${task.hold.at}`, what: `the ${task.hold.by} holds it: ${task.hold.why}` };
  if (move.action) return alreadySent(sentOn, move) ? { key: sentKeyOf(move), what: `it rests again on what the plugin sent it on with, with no reason given (${move.text})` } : null;
  if (item.kind === "question") return { key: item.key, what: "a question" };
  if (item.kind === "plan") return { key: item.key, what: "its plan" };
  if (item.kind === "built") return { key: item.key, what: "its Built report" };
  // A stop on a new run is a new stop, whatever its words.
  if (landingStopped(task)) return { key: `${item.key}@${task.land!.at}`, what: "its merge into the swarm's branch stopped" };
  if (move.ask === "answer") return { key: item.key, what: "a question on its intent, which the split already says" };
  return { key: item.key, what: move.text };
}
