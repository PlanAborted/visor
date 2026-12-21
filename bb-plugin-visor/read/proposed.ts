// A draft message to a colleague goes through visor_propose_message, where the user edits and sends it with two
// presses: a draft written only into an answer, a Built report or the chat is one the user has to ask for again. A
// report names each draft it holds, word for word, and the plugin checks it against every text the task proposed or
// the user sent (Task.messageTexts). It reads no text for a draft: it guards against a session that names its draft
// and skipped the proposal, not one that hides it.
import type { Task } from "../model/index.js";

/** A message's words, as two drafts that differ only in spacing compare. */
const words = (text: string) => text.replace(/\s+/g, " ").trim();

/** Why a report that holds these drafts is refused, or null when each is a message the task proposed or sent. */
export function unproposedDraft(task: Pick<Task, "messageTexts">, drafts: readonly string[]): string | null {
  const proposed = new Set(task.messageTexts.map(words));
  const left = drafts.filter((draft) => !proposed.has(words(draft)));
  if (left.length === 0) return null;
  const which = left.length === 1 ? "A draft message this report holds is" : `${left.length} draft messages this report holds are`;
  return `${which} not a message the task proposed: run draft-copy for it, propose it with visor_propose_message, where the user edits and sends it, and report again with the proposed text in drafts. Never leave a draft to a colleague in the chat or a file only.`;
}
