// The one order of what waits on the user, and why the first item is first: what is urgent, then what stopped, then
// what another open task waits on, then the longest wait. The queue sorts by it (queue.ts), so every surface that
// names a first task names the same one, and says the same reason.
import { PRIORITY, RANK_RULE, type Ranked } from "../model/index.js";
import { isDeferredHold } from "./move.js";
import type { Queued, QueueRow } from "./queue.js";
import { sinceOf } from "./overview.js";
import type { Beside, Waits } from "./beside.js";
import { isStop, RowMark } from "./row.js";
import { waitedOn } from "./waits.js";

/** Each open task's level and who set it, by its thread; null while it is not read, when no item is urgent. */
export type Levels = ReadonlyMap<string, Pick<Ranked, "level" | "rule">> | null;

/** Why an item stands first. */
export type FirstWhy =
  | { why: "urgent"; by: "user" | "chief" }
  | { why: "stopped" }
  /** The first open task that waits on this one, by its thread. */
  | { why: "blocks"; threadId: string }
  | { why: "longest" };

/** The open tasks that wait on each thread, through a step or a wait of theirs, in the rows' order. One the user put off waits on no one. */
export function waitersOf<Row extends QueueRow>(rows: readonly Row[]): Map<string, Row[]> {
  const waiters = new Map<string, Row[]>();
  for (const row of rows) {
    if (!row.task || row.move.group === "resting" || isDeferredHold(row.task.hold)) continue;
    for (const on of waitedOn(row.task)) if (on !== row.thread.id) waiters.set(on, [...(waiters.get(on) ?? []), row]);
  }
  return waiters;
}

/** What puts an item before the wait's length does, or null. A task that is urgent only because another waits on it is said to block it. */
function leadOf(item: Queued<QueueRow>, waiters: ReadonlyMap<string, readonly QueueRow[]>, levels: Levels): FirstWhy | null {
  const level = levels?.get(item.thread.id);
  if (level?.level === PRIORITY.urgent && level.rule !== RANK_RULE.blocks) return { why: "urgent", by: level.rule === RANK_RULE.user ? "user" : "chief" };
  if (isStop(item.task, item.move)) return { why: "stopped" };
  const [blocked] = waiters.get(item.thread.id) ?? [];
  return blocked ? { why: "blocks", threadId: blocked.thread.id } : null;
}

const LEAD = ["urgent", "stopped", "blocks"] as const;
/** An item's place: what the chief may still answer after the rest, then what leads it, then since when it waits. */
type Place = readonly [chiefs: number, lead: number, since: number];

function placeOf(item: Queued<QueueRow>, waiters: ReadonlyMap<string, readonly QueueRow[]>, levels: Levels): Place {
  const lead = leadOf(item, waiters, levels);
  return [item.may === "decide" && !item.brought ? 1 : 0, lead && lead.why !== "longest" ? LEAD.indexOf(lead.why) : LEAD.length, sinceOf(item) ?? Infinity];
}

/** Two places in order. Two unknown waits are equal, where their difference would be no number. */
function compare(a: Place, b: Place): number {
  const at = a.findIndex((part, index) => part !== b[index]);
  return at < 0 ? 0 : a[at]! < b[at]! ? -1 : 1;
}

/**
 * The items in the order the user takes them. A one-way act never stands before the question of its own task, whose
 * answer may change what the act does: it takes the later place of the two.
 */
export function inOrder<Row extends QueueRow>(items: readonly Queued<Row>[], rows: readonly QueueRow[], levels: Levels): Queued<Row>[] {
  const waiters = waitersOf(rows);
  const places = new Map<Queued<Row>, Place>();
  const place = (item: Queued<Row>): Place => {
    const own = placeOf(item, waiters, levels);
    const question = item.after && placeOf(item.after, waiters, levels);
    return question && compare(question, own) > 0 ? question : own;
  };
  for (const item of items) places.set(item, place(item));
  return [...items].sort((a, b) => compare(places.get(a)!, places.get(b)!));
}

/**
 * The queue with what waits beside the tasks (beside.ts) in its place: a review whose session stopped among what stopped,
 * anything else by how long it waits. The tasks keep their own order.
 */
export function withBeside<Row extends QueueRow>(queue: readonly Queued<Row>[], beside: readonly Beside[], rows: readonly QueueRow[], levels: Levels): Waits<Row>[] {
  const waiters = waitersOf(rows);
  const left = beside.map((entry) => ({ entry, place: [0, entry.said.mark === RowMark.stop ? LEAD.indexOf("stopped") : LEAD.length, entry.since ?? Infinity] as Place })).sort((a, b) => compare(a.place, b.place));
  const all: Waits<Row>[] = [];
  for (const item of queue) {
    while (left[0] && compare(left[0].place, placeOf(item, waiters, levels)) < 0) all.push(left.shift()!.entry);
    all.push(item);
  }
  return [...all, ...left.map(({ entry }) => entry)];
}

/** Why the queue's first item is first; null with one task or none, where nothing is before anything, and when no rule tells. */
export function whyFirst(queue: readonly Queued<QueueRow>[], rows: readonly QueueRow[], levels: Levels): FirstWhy | null {
  const [first, ...rest] = queue;
  if (!first || rest.every((item) => item.thread.id === first.thread.id)) return null;
  const lead = leadOf(first, waitersOf(rows), levels);
  if (lead) return lead;
  const since = sinceOf(first);
  // A question the chief may still answer stands last however long it waits: the first is then not the longest.
  return since !== null && rest.every((item) => (sinceOf(item) ?? Infinity) >= since) ? { why: "longest" } : null;
}

/** The reason in words, with the name of the task it blocks. */
export function whyFirstText(first: FirstWhy, nameOf: (threadId: string) => string): string {
  if (first.why === "urgent") return first.by === "user" ? "First because you marked it urgent" : "First because the chief marked it urgent";
  if (first.why === "stopped") return "First because it stopped";
  return first.why === "blocks" ? `First because it blocks ${nameOf(first.threadId)}` : "First because it waits the longest";
}

/**
 * The tasks that stand under the ask they wait on, by that ask's thread: each once, under the first in the queue's
 * order. A task that asks something itself, or that Claude works on, keeps its own place.
 */
export function blockedUnder<Row extends QueueRow>(queue: readonly Queued<Row>[], rows: readonly Row[]): Map<string, Row[]> {
  const asks = new Set(queue.map((item) => item.thread.id));
  const waiters = waitersOf(rows);
  const under = new Map<string, Row[]>();
  const placed = new Set<string>();
  for (const id of asks) {
    const mine = (waiters.get(id) ?? []).filter((row) => row.move.group === "waiting" && !asks.has(row.thread.id) && !placed.has(row.thread.id));
    for (const row of mine) placed.add(row.thread.id);
    if (mine.length > 0) under.set(id, mine);
  }
  return under;
}
