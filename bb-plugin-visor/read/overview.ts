// The Overview page's reads, from what the app already reads: the top line that says the day's state in one sentence,
// and On you as a deck, the next decision on top and the queue behind it, each with what it holds.
import { count, type SlackTalkRow, type Task } from "../model/index.js";
import type { AskKind } from "./asks.js";
import type { Queued, QueueRow } from "./queue.js";
import { rowSaid } from "./row.js";
import { agoAt } from "./time.js";

/** How an item is taken: one press, or a read before the press (a plan, a Built report, an answer to agree). */
export type DeckHow = "press" | "read";

/** The asks the user reads before deciding: every other one is a press. */
const READS: ReadonlySet<AskKind> = new Set<AskKind>(["plan", "built", "agree"]);

/** One item of On you as the deck draws it. */
export interface DeckItem {
  /** The item's place-independent name: its task and what waits there. */
  key: string;
  threadId: string;
  /** What it asks, in the sentence of its row. */
  ask: string;
  how: DeckHow;
  /** The task's steps not done yet: what waits behind this item. */
  holds: number;
  /** When it began to wait on the user; null when no record says. */
  since: number | null;
}

/** The steps of a task not done yet. */
export const holdsOf = (task: Task | undefined): number => task?.steps.filter((step) => step.state !== "done").length ?? 0;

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

/** On you as the deck draws it, in the queue's order (queueOf): the first is the next decision. */
export function deckOf(queue: readonly Queued<QueueRow>[]): DeckItem[] {
  return queue.map((row) => ({
    key: `${row.thread.id}:${row.item.key}`,
    threadId: row.thread.id,
    ask: rowSaid(row).say,
    how: row.kind !== null && READS.has(row.kind) ? "read" : "press",
    holds: holdsOf(row.task),
    since: sinceOf(row),
  }));
}

/** The steps the deck's items hold in all, each task counted once however many of its items wait. */
export function heldOf(deck: readonly DeckItem[]): number {
  const byTask = new Map(deck.map((item) => [item.threadId, item.holds]));
  return [...byTask.values()].reduce((sum, holds) => sum + holds, 0);
}

/** The oldest wait of the deck, or null when no item says when it began. */
export function oldestOf(deck: readonly DeckItem[]): number | null {
  const known = deck.flatMap((item) => (item.since === null ? [] : [item.since]));
  return known.length > 0 ? Math.min(...known) : null;
}

/** A Slack conversation that waits on the user's reply, as On you lists it. */
export interface SlackWait {
  channel: string;
  /** Who wrote last, as the plugin labels them: "Name (role)". */
  who: string;
  /** What they wrote, cut to one row; null where the plugin keeps no text. */
  text: string | null;
  at: number;
}

/** The conversations whose last post is a colleague's the user did not see, newest first as the read gives them. */
export function slackWaitsOf(talks: readonly SlackTalkRow[]): SlackWait[] {
  return talks.flatMap((talk) => (talk.waits && talk.last ? [{ channel: talk.channel, who: talk.last.author, text: talk.last.text, at: talk.at }] : []));
}

/** A part of the top line: words, and the tone that marks them, or null for plain words. */
export interface LinePart {
  text: string;
  tone: "you" | "ok" | "bad" | null;
}

/**
 * The top line: what waits on the user and for how long, then the Slack conversations that wait on a reply. With
 * neither, it says nothing waits. `slack` is null when Slack is off here, and "unread" while its read is under way
 * or failed: it says nothing of Slack then, and no all-clear. Last,
 * the worst fault (read/faults.ts, the first), when it holds other tasks up.
 */
export function topLineOf(deck: readonly DeckItem[], slack: readonly SlackWait[] | null | "unread", now: number, worst: { what: string; holds: readonly string[] } | null = null): LinePart[] {
  const parts: LinePart[] = [];
  const replies = Array.isArray(slack) ? slack.length : 0;
  if (deck.length > 0) {
    const oldest = oldestOf(deck);
    parts.push({ text: count(deck.length, "decision"), tone: "you" });
    parts.push({ text: ` ${deck.length === 1 ? "waits" : "wait"} on you${oldest === null ? "" : `, the oldest for ${agoAt(oldest, now)}`}.`, tone: null });
  }
  if (replies > 0) {
    parts.push({ text: `${parts.length > 0 ? " " : ""}${count(replies, "Slack conversation")}`, tone: "you" });
    parts.push({ text: ` ${replies === 1 ? "waits" : "wait"} on your reply.`, tone: null });
  }
  // With Slack not read yet, or failed, nothing is said of it, and an empty queue is no all-clear.
  const empty: LinePart = slack === "unread" ? { text: "No decision waits on you.", tone: null } : { text: "Nothing waits on you.", tone: "ok" };
  const said = parts.length > 0 ? parts : [empty];
  // The fault that holds the most tasks up, when it holds any: the one thing that stalls other work.
  if (worst && worst.holds.length > 0) said.push({ text: ` ${worst.what}`, tone: "bad" }, { text: ` and holds ${count(worst.holds.length, "task")}.`, tone: null });
  return said;
}
