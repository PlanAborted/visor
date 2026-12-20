// What an item of On you is taken in, wherever On you draws it (the chief's pane, the Overview page): the task's pane
// it is decided in, or the card of a one-way act, which holds the act's own presses.
import type { ReactNode } from "react";
import type { TaskTabId } from "../read/move";
import { asksOf, mergeable } from "../read/asks";
import type { Task } from "../model";
import type { QueueItem } from "./chief";
import { OpenCard, PullActCard } from "./PullsTab";
import { DecisionBody } from "./TaskMove";
import { PostCard } from "./RepliesTab";
import { SendCard } from "./Messages";

/** The pane the waiting thing is decided in. */
export function homePane(entry: QueueItem): TaskTabId {
  const { item } = entry;
  if (item.kind === "plan" || item.kind === "built" || item.kind === "answer" || item.kind === "pulls") return item.kind;
  if (item.kind === "replies") return "pulls";
  // A merge is taken in the Land tab; the interview in the Intent tab; a question or a step of the user's, in the pane of the task's stage.
  return entry.move.tab;
}

/** A one-way act as its own card in On you (queueOf): what it asks, and what its press acts on, beside the press. */
export interface ActCard {
  /** The task the act belongs to: its brief heads the card. */
  task: Task;
  title: string;
  body: ReactNode;
}

/** The card an item is drawn as, or null for an item decided in its task's pane: a Go, an open, a post, a message or a merge. */
export function actOf(entry: QueueItem): ActCard | null {
  const { item, task } = entry;
  const threadId = entry.thread.id;
  if (!task) return null;
  if (item.kind === "question") {
    const go = task.decisions.find((decision) => decision.id === item.id && decision.command !== null);
    return go ? { task, title: go.question, body: <DecisionBody threadId={threadId} decision={go} grounding={task.grounding} more={0} /> } : null;
  }
  if (item.kind === "pulls") return { task, title: entry.move.text, body: <OpenCard threadId={threadId} task={task} /> };
  if (item.kind === "replies" && task.replies) return { task, title: entry.move.text, body: <PostCard threadId={threadId} artifact={task.replies} /> };
  if (item.kind === "outgoing" && task.outgoing) return { task, title: entry.move.text, body: <SendCard threadId={threadId} artifact={task.outgoing} /> };
  // A merge is a card when it is the item's move: the pull request it acts on comes from the same rule as its ask.
  const kind = item.kind === "move" ? asksOf(task).find((ask) => ask.text === entry.move.text)?.entry.kind : undefined;
  const pull = kind === "merge" ? mergeable(task) : undefined;
  if (pull) return { task, title: entry.move.text, body: <PullActCard threadId={threadId} task={task} pull={pull} /> };
  return null;
}
