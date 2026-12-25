// Where an item of what waits on the user is decided: the task's pane that holds it.
import type { TaskTabId } from "../read/move";
import type { QueueItem } from "./chief";

/** The pane the waiting thing is decided in. */
export function homePane(entry: QueueItem): TaskTabId {
  const { item } = entry;
  if (item.kind === "plan" || item.kind === "built" || item.kind === "answer" || item.kind === "pulls") return item.kind;
  if (item.kind === "replies") return "pulls";
  // A merge is taken on the Land sheet; the interview on the Intent sheet; a question or a step of the user's, in the pane of the task's stage.
  return entry.move.tab;
}
