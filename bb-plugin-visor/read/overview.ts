// Since when a thing waits on the user, and the Slack conversations that wait on their reply.
import type { SlackTalkRow, Task } from "../model/index.js";
import type { Queued, QueueRow } from "./queue.js";

/** When the task's phase on the user began; null when it stands in no such phase. */
export function userPhaseSince(task: Pick<Task, "phases">): number | null {
  const last = task.phases.at(-1);
  return last?.phase === "user" ? last.at : null;
}

/**
 * When an item began to wait on the user: a question's time of asking, else its move's own start (a stopped landing, a
 * workspace that failed), else the start of the task's phase on the user. Null when no record says, as for a card in
 * its thread.
 */
export function sinceOf(row: Pick<Queued<QueueRow>, "task" | "item" | "move">): number | null {
  const { task, item, move } = row;
  if (!task) return null;
  if (item.kind === "question") return task.decisions.find((decision) => decision.id === item.id)?.askedAt ?? null;
  return move.since ?? userPhaseSince(task);
}

/** How many Slack conversations wait on the user's reply: the last post is a colleague's they did not see. */
export const repliesOwed = (talks: readonly SlackTalkRow[]): number => talks.filter((talk) => talk.waits && talk.last).length;
