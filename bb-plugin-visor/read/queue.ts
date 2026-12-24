// The chief's queue: what waits on the user across tasks, in the order they
// take it, and how each task's move reads once the chief takes it from them.
import { itemKey, type Brought, type ChiefState, type Task } from "../model/index.js";
import { asksOf, goMove, type AskKind } from "./asks.js";
import { chiefMay, type ChiefMay } from "./chief.js";
import { alreadySent, isDeferredHold, isWorking, itemOf, Nobody, onceSent, pausedByUser, retold, shownPane, type Ask, type Move, type WaitingItem } from "./move.js";
import { inOrder, type Levels } from "./order.js";
import { TakenBy } from "./row.js";

/** A task's thread as the queue reads it: the sidebar's thread, or anything with these fields. */
export interface QueueRow {
  /** status: bb's, which says whether the session works (isWorking). */
  thread: { id: string; parentThreadId: string | null; hasPendingInteraction: boolean; status: string };
  task: Task | undefined;
  move: Move;
}

export type Queued<Row extends QueueRow> = Row & {
  item: WaitingItem;
  /** The ask it is, or null for what is the user's to do outside the closed list (their step, a word for the chief). */
  kind: AskKind | null;
  may: ChiefMay | null;
  /** Set once the chief brought it, with its one line of why. */
  brought: Brought | undefined;
  /** On a one-way act, the question of the same task it comes after: the answer may change what the act does. */
  after?: Queued<Row>;
};


/** What the chief brought of a task's item, or undefined. */
const broughtFor = (chief: ChiefState, threadId: string, key: string) =>
  chief.brought.find((each) => each.threadId === threadId && each.item === key);

const childOf = (row: QueueRow, chief: ChiefState | null): chief is ChiefState =>
  !row.thread.hasPendingInteraction && !!chief?.threadId && row.thread.parentThreadId === chief.threadId;

/**
 * Whether the plugin sends Claude on with this move by itself, so the move is Claude's and not the user's. It holds
 * for every task whose move only sends it on, whoever started it, until the plugin already sent that move: once the
 * session stopped on it again it is a stop, which is the user's, or the chief's to steer for a child of its own.
 */
export function chiefSendsOn(row: QueueRow, chief: ChiefState | null): boolean {
  // The plugin sends nothing after a turn that failed for good: the session goes on once somebody says so.
  if (row.thread.hasPendingInteraction || !row.task || row.move.fact) return false;
  return chiefMay(row.task, row.move, chief?.automatic) === "press" && !alreadySent(chief?.sent[row.thread.id], row.move);
}

/**
 * Whether the chief takes this decision in the user's place under Automatic, so it is not the user's until the chief
 * brings it. Only a child of the chief: the chief is woken only for its children (wakeFor), so another task's
 * decision stays the user's.
 */
export function chiefTakes(row: QueueRow, chief: ChiefState | null): boolean {
  if (!childOf(row, chief) || !row.task || !chief.automatic) return false;
  const item = itemOf(row.task, row.move);
  return item !== null && chiefMay(row.task, row.move, true) === "decide" && !broughtFor(chief, row.thread.id, item.key);
}

/**
 * Whether the chief steers this move under Automatic, so it is not the user's until the chief brings it: a send-on
 * move of a child of the chief that the plugin already sent, and the session stopped on again.
 */
export function chiefSteers(row: QueueRow, chief: ChiefState | null): boolean {
  if (!childOf(row, chief) || !row.task || !chief.automatic) return false;
  const item = itemOf(row.task, row.move);
  return item !== null && chiefMay(row.task, row.move, true) === "press" && alreadySent(chief.sent[row.thread.id], row.move) && !broughtFor(chief, row.thread.id, item.key);
}

/** What the plugin's send-on and the chief's Automatic take from the user: the move reads as Claude's. */
export const SENT_ON = "The plugin sends Claude on";
export const CHIEF_DECIDES = "The chief decides it for you";
export const CHIEF_STEERS = "The chief steers Claude";
/** What a swarm's part reads while its lead has something of it to take, and while the user holds it. */
export const LEAD_DECIDES = "The lead decides it";
export const HELD_PART = "Held";

/** A swarm's part whose move its lead takes: every one but a card of bb's in its thread, which only the user answers. */
const isLeads = (row: QueueRow): boolean => Boolean(row.task?.part) && !row.thread.hasPendingInteraction;

const TAKEN_TEXT: Record<TakenBy, string> = { [TakenBy.plugin]: SENT_ON, [TakenBy.decides]: CHIEF_DECIDES, [TakenBy.steers]: CHIEF_STEERS, [TakenBy.lead]: LEAD_DECIDES };

/** Who has a move of the user's that the chief's queue or a swarm's lead takes from them, or null when it stays theirs. */
export function takenBy(row: QueueRow, chief: ChiefState | null): TakenBy | null {
  if (isLeads(row)) {
    if (row.move.group !== "needs-you" || row.task!.hold) return null;
    return row.move.action && !alreadySent(chief?.sent[row.thread.id], row.move) ? TakenBy.plugin : TakenBy.lead;
  }
  if (chiefSendsOn(row, chief)) return TakenBy.plugin;
  if (chiefTakes(row, chief)) return TakenBy.decides;
  return chiefSteers(row, chief) ? TakenBy.steers : null;
}

/** A task's move as every surface shows it: one the chief's queue leaves to Claude reads as Claude's, never as the user's. */
export function shownMoveOf(row: QueueRow, chief: ChiefState | null): Move {
  if (isLeads(row) && row.move.group === "needs-you" && row.task!.hold) return { ...retold(row.move, HELD_PART), group: "waiting", ask: null };
  const by = takenBy(row, chief);
  return by ? { ...retold(row.move, TAKEN_TEXT[by]), group: "working", ask: null } : onceSent(chief?.sent[row.thread.id], row.move);
}

/** Whether an item the chief brought is the move the plugin last sent: what it brought of the task before does not count. */
const isMoveSent = (item: string, sent: string | undefined): boolean =>
  sent !== undefined && item.startsWith(MOVE_ITEM) && alreadySent(sent.split("\n")[0], { text: item.slice(MOVE_ITEM.length) });
const MOVE_ITEM = itemKey("move", "");

/**
 * The move the plugin last sent this thread's session on with, for the task's own page (ThreadState.sent): none while the
 * chief steers the stop under Automatic, as the task goes on without the user.
 */
export function sentFor(thread: { id: string; parentThreadId: string | null }, chief: ChiefState | null): string | null {
  const steered = !!chief?.automatic && chief.threadId !== null && thread.parentThreadId === chief.threadId && !chief.brought.some((each) => each.threadId === thread.id && isMoveSent(each.item, chief.sent[thread.id]));
  return steered ? null : (chief?.sent[thread.id] ?? null);
}

/** What an item in the queue asks of the user, as the queue groups it: a move that names no ask is one to do. */
export function askOf(row: { move: Move }): Ask {
  return row.move.ask ?? "do";
}

/** The move of an ask, on the row's move; null with no ask. */
function askedMove(move: Move, task: Task, ask: ReturnType<typeof asksOf>[number] | undefined): Move | null {
  return ask ? { ...retold(move, ask.text), ask: ask.entry.act, tab: shownPane(task, ask.entry.pane), action: null } : null;
}

/** The asks that wait in On you as an item each, drawn on a sheet of their own: a Go, an open, a post, a message to send, a merge. */
export const ACTS: ReadonlySet<AskKind> = new Set<AskKind>(["go", "open", "post", "send", "merge"]);

/** A row and the act it holds: an item of its own in On you, which the chief never takes (chiefMayNot, automaticTakes). */
interface Act<Row> {
  row: Row;
  item: WaitingItem;
  kind: AskKind;
}

/**
 * What a task's row asks of the user, as items. Each Go, the open and the post wait as an item of their own, and so
 * does a push or a merge that is the row's own move. What else waits is one row of its own, read on the task without
 * those acts: queueOf puts a question before them, and anything else after. A push or a merge behind another ask comes once the asks before it are answered.
 */
function splitActs<Row extends QueueRow>(row: Row): { acts: Act<Row>[]; rest: Row | null } {
  const task = row.task;
  if (!task || row.thread.hasPendingInteraction || row.move.nobody === Nobody.closedThread || row.move.group !== "needs-you") return { acts: [], rest: row };
  const all = asksOf(task, false);
  const askOfKind = (kind: AskKind) => all.find((each) => each.entry.kind === kind);
  const acts: Act<Row>[] = [];
  const go = askOfKind("go");
  for (const decision of task.decisions.filter((each) => each.status === "waiting" && each.command !== null)) {
    const move = askedMove(row.move, task, go && { ...go, text: goMove(decision.question) });
    if (move) acts.push({ row: { ...row, move }, item: { kind: "question", key: itemKey("question", decision.id), id: decision.id }, kind: "go" });
  }
  const open = askOfKind("open");
  const openMove = askedMove(row.move, task, open);
  if (openMove && task.pulls) acts.push({ row: { ...row, move: openMove }, item: { kind: "pulls", key: itemKey("pulls", task.pulls.version), version: task.pulls.version }, kind: "open" });
  const post = askOfKind("post");
  const postMove = askedMove(row.move, task, post);
  if (postMove && task.replies) acts.push({ row: { ...row, move: postMove }, item: { kind: "replies", key: itemKey("replies", task.replies.version), version: task.replies.version }, kind: "post" });
  const send = askOfKind("send");
  const sendMove = askedMove(row.move, task, send);
  if (sendMove && task.outgoing) acts.push({ row: { ...row, move: sendMove }, item: { kind: "outgoing", key: itemKey("outgoing", task.outgoing.version), version: task.outgoing.version }, kind: "send" });
  // A merge waits for the session to rest, which the row does not say: it splits off only as the row's own move.
  const merge = askOfKind("merge");
  if (merge && row.move.text === merge.text) acts.push({ row, item: { kind: "move", key: itemKey("move", merge.text) }, kind: "merge" });
  if (acts.length === 0) return { acts, rest: row };
  const rest: Task = {
    ...task,
    decisions: task.decisions.filter((decision) => decision.command === null),
    pulls: open ? null : task.pulls,
    replies: post ? null : task.replies,
    outgoing: send ? null : task.outgoing,
  };
  const actTexts = new Set(all.filter((each) => ACTS.has(each.entry.kind)).map((each) => each.text));
  const restMove = actTexts.has(row.move.text) ? askedMove(row.move, task, asksOf(rest, isWorking(row.thread)).find((each) => !ACTS.has(each.entry.kind))) : row.move;
  return { acts, rest: restMove ? { ...row, task: rest, move: restMove } : null };
}

/**
 * What waits on the user, across tasks, in the one order of order.ts: what is urgent, what stopped, what another task
 * waits on, then the longest wait. A question the chief may still answer from an earlier decision comes last. What the
 * chief sends on by itself is not the user's, nor is a task that waits on anyone else. `levels` is each task's
 * priority (domains/ranks): with none, no item is urgent.
 */
export function queueOf<Row extends QueueRow>(rows: readonly Row[], chief: ChiefState | null, levels: Levels = null): Queued<Row>[] {
  const items: Queued<Row>[] = [];
  for (const whole of rows) {
    if (whole.thread.id === chief?.threadId) continue;
    // A thread with no task record (a routine, a one-off session) is the user's only while a card of bb's own waits in it.
    if (!whole.task) {
      if (whole.thread.hasPendingInteraction && whole.move.group === "needs-you") items.push(cardItem(whole));
      continue;
    }
    if (isLeads(whole)) continue;
    // A deferred task asks nothing until the user's word brings it back, a card in its thread included.
    if (isDeferredHold(whole.task.hold)) continue;
    // Nor does a paused one with nothing else on it: it stands in For later, where the user resumes it.
    if (pausedByUser(whole.task, whole.move)) continue;
    const { acts, rest } = splitActs(whole);
    const own = rest && restItem(rest, whole.task, chief);
    const taken = acts.map(({ row, item, kind }): Queued<Row> => ({ ...row, item, kind, may: "bring", brought: chief ? broughtFor(chief, row.thread.id, item.key) : undefined }));
    if (own?.kind === "question") items.push(own, ...taken.map((act) => ({ ...act, after: own })));
    else items.push(...taken, ...(own ? [own] : []));
  }
  return inOrder(items, rows, levels);
}

/** A card that waits in a thread with no task, which the user answers as any other ask: the chief has no part in it. */
const cardItem = <Row extends QueueRow>(row: Row): Queued<Row> => ({ ...row, item: { kind: "move", key: itemKey("move", row.move.text) }, kind: null, may: "bring", brought: undefined });

/** The item of a task's row past its acts, or null when nothing of it is the user's now. */
function restItem<Row extends QueueRow>(rest: Row, whole: Task, chief: ChiefState | null): Queued<Row> | null {
  const item = rest.thread.hasPendingInteraction
    ? ({ kind: "move", key: itemKey("move", rest.move.text) } as const)
    : itemOf(rest.task, rest.move);
  if (!item || chiefTakes(rest, chief) || chiefSendsOn(rest, chief) || chiefSteers(rest, chief)) return null;
  const may = rest.thread.hasPendingInteraction ? "bring" : chiefMay(rest.task, rest.move, (chief?.automatic ?? false) && rest.thread.parentThreadId === chief?.threadId);
  const kind = rest.task ? (asksOf(rest.task).find((each) => each.text === rest.move.text)?.entry.kind ?? null) : null;
  // The item is read on its share of the task: the panes it opens read the whole.
  return { ...rest, move: onceSent(chief?.sent[rest.thread.id], rest.move), task: whole, item, kind, may, brought: chief ? broughtFor(chief, rest.thread.id, item.key) : undefined };
}

/** What waits on the user, one row per task, as the sidebar lists it: in the queue's order, each task on its first item. */
export function byTask<Row extends QueueRow>(queue: readonly Queued<Row>[]): Queued<Row>[] {
  const seen = new Set<string>();
  return queue.filter(({ thread }) => !seen.has(thread.id) && seen.add(thread.id));
}

/**
 * The place in the queue the user stands on. The item they look at stays in view while the queue changes around
 * it; once it leaves (decided), the item that takes its place shows, or the last one when it was the last.
 */
export function placeIn(keys: readonly string[], at: { key: string; index: number } | null): number {
  const found = at ? keys.indexOf(at.key) : -1;
  if (found >= 0) return found;
  return Math.max(0, Math.min(at?.index ?? 0, keys.length - 1));
}
