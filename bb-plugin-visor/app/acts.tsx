// What an item of On you is taken in, wherever On you draws it (the chief's pane, the Overview page): the task's pane
// it is decided in, or the sheet of a one-way act, which holds the act's own presses.
import type { ReactNode } from "react";
import type { TaskTabId } from "../read/move";
import { ACTS } from "../read/queue";
import { askSheet } from "./asks";
import type { QueueItem } from "./chief";

/** The pane the waiting thing is decided in. */
export function homePane(entry: QueueItem): TaskTabId {
  const { item } = entry;
  if (item.kind === "plan" || item.kind === "built" || item.kind === "answer" || item.kind === "pulls") return item.kind;
  if (item.kind === "replies") return "pulls";
  // A merge is taken in the Land tab; the interview in the Intent tab; a question or a step of the user's, in the pane of the task's stage.
  return entry.move.tab;
}

/** The sheet of an item that is a one-way act; null for an item decided in its task's pane, which draws its own sheet. */
export function actSheet({ kind, task, thread, item }: QueueItem): ReactNode {
  if (!task || kind === null || !ACTS.has(kind)) return null;
  // Each Go is an item of its own: its sheet is that command's, not the first of the task's.
  return askSheet(kind, thread.id, task, item.kind === "question" ? item.id : undefined);
}
