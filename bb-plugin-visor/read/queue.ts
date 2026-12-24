// The chief's queue: what waits on the user across tasks, in the order they
// take it, and how each task's move reads once the chief takes it from them.
import { count, itemKey, type Brought, type ChiefState, type Task } from "../model/index.js";
import { AGREE_MOVE, asksOf, CORRECT_MOVE, draftsLeft, goMove, SEND_MOVE, type AskKind } from "./asks.js";
import { chiefMay, type ChiefMay } from "./chief.js";
import { ASKS, alreadySent, CARD_IN_THREAD, FIND_INTENT, FINISH_ASK, HELD, STOPPED_SHORT, isDeferredHold, isWorking, itemOf, LANDING_UNSET, retold, shownPane, SIZE_TASK, type Ask, type Move, type WaitingItem } from "./move.js";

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


/**
 * What waits on the user, across tasks: decisions first, then answers to a
 * session's question, then the user's own acts, a word for the chief included. Within each, what the chief
 * brought comes first, oldest first, and a question the chief may still
 * answer from an earlier decision comes last. What the chief sends on by
 * itself is not the user's, nor is a task that waits on anyone else. A task's
 * one-way acts never come before its question, wherever the question ranks.
 */
const broughtFor = (chief: ChiefState, threadId: string, key: string) =>
  chief.brought.find((each) => each.threadId === threadId && each.item === key);

const childOf = (row: QueueRow, chief: ChiefState | null): chief is ChiefState =>
  !row.thread.hasPendingInteraction && !!chief?.threadId && row.thread.parentThreadId === chief.threadId;

/**
 * Whether the plugin sends Claude on with this move by itself, so the move is Claude's and not the user's. It holds
 * for a child of the chief whose move only sends it on, until the plugin already sent that move: once the session
 * stopped on it again, the move is the user's, and the chief steers it or brings it.
 */
export function chiefSendsOn(row: QueueRow, chief: ChiefState | null): boolean {
  if (!childOf(row, chief) || !row.task) return false;
  return chiefMay(row.task, row.move, chief.automatic) === "press" && !alreadySent(chief.sent[row.thread.id], row.move);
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

/** A task's move as every surface shows it: one the chief's queue leaves to Claude reads as Claude's, never as the user's. */
export function shownMoveOf(row: QueueRow, chief: ChiefState | null): Move {
  if (chiefSendsOn(row, chief)) return { ...retold(row.move, SENT_ON), group: "working", ask: null };
  if (chiefTakes(row, chief)) return { ...retold(row.move, CHIEF_DECIDES), group: "working", ask: null };
  if (chiefSteers(row, chief)) return { ...retold(row.move, CHIEF_STEERS), group: "working", ask: null };
  return row.move;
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
  if (!task || row.thread.hasPendingInteraction || row.move.group !== "needs-you") return { acts: [], rest: row };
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

export function queueOf<Row extends QueueRow>(rows: readonly Row[], chief: ChiefState | null): Queued<Row>[] {
  const items: Queued<Row>[] = [];
  for (const whole of rows) {
    // Only a task is the user's to see here: a thread with no task record (a routine, a one-off session) never is.
    if (whole.thread.id === chief?.threadId || !whole.task) continue;
    // A deferred task asks nothing until the user's word brings it back, a card in its thread included.
    if (isDeferredHold(whole.task.hold)) continue;
    const { acts, rest } = splitActs(whole);
    const own = rest && restItem(rest, whole.task, chief);
    const taken = acts.map(({ row, item, kind }): Queued<Row> => ({ ...row, item, kind, may: "bring", brought: chief ? broughtFor(chief, row.thread.id, item.key) : undefined }));
    if (own?.kind === "question") items.push(own, ...taken.map((act) => ({ ...act, after: own })));
    else items.push(...taken, ...(own ? [own] : []));
  }
  const rank = (each: Queued<Row>): number =>
    Math.max(ASKS.indexOf(askOf(each)) * 3 + (each.brought ? 0 : each.may === "decide" ? 2 : 1), each.after ? rank(each.after) : 0);
  const broughtAt = (each: Queued<Row>): number => Math.max(each.brought?.at ?? 0, each.after?.brought?.at ?? 0);
  return items.sort((a, b) => rank(a) - rank(b) || broughtAt(a) - broughtAt(b));
}

/** The item of a task's row past its acts, or null when nothing of it is the user's now. */
function restItem<Row extends QueueRow>(rest: Row, whole: Task, chief: ChiefState | null): Queued<Row> | null {
  const item = rest.thread.hasPendingInteraction
    ? ({ kind: "move", key: itemKey("move", rest.move.text) } as const)
    : itemOf(rest.task, rest.move);
  if (!item || chiefTakes(rest, chief) || chiefSendsOn(rest, chief) || chiefSteers(rest, chief)) return null;
  const may = rest.thread.hasPendingInteraction ? "bring" : chiefMay(rest.task, rest.move, (chief?.automatic ?? false) && rest.thread.parentThreadId === chief?.threadId);
  const kind = rest.task ? (asksOf(rest.task).find((each) => each.text === rest.move.text)?.entry.kind ?? null) : null;
  // The item is read on its share of the task: the panes it opens read the whole.
  return { ...rest, task: whole, item, kind, may, brought: chief ? broughtFor(chief, rest.thread.id, item.key) : undefined };
}

/** How many of a noun an item holds, by its kind: one or several. */
interface Count {
  one: string;
  of: (item: Queued<QueueRow>) => number;
}

const ONE = () => 1;
const noun = (one: string, of: Count["of"] = ONE): Count => ({ one, of });
const NOUNS: Record<AskKind | "do", Count> = {
  // One question item holds every waiting question that is not a Go: "Decide 2 questions".
  question: noun("question", (item) => item.task!.decisions.filter((each) => each.status === "waiting" && each.command === null).length),
  answer: noun("question"),
  go: noun("Go"),
  open: noun("PR draft", (item) => draftsLeft(item.task!).length),
  post: noun("reply", (item) => Math.max(1, item.task!.replies!.body.replies.length)),
  send: noun("message"),
  plan: noun("plan"),
  built: noun("build to accept"),
  agree: noun("answer to agree"),
  merge: noun("merge"),
  do: noun("thing to do"),
};
const nounOf = (item: Queued<QueueRow>): Count => NOUNS[item.kind ?? "do"];

/**
 * The short line that heads a row for an item whose move holds a question's whole text: a verb and how many it holds,
 * for example "Decide 1 question". The question itself stays in its pane, which reads the item's move. Null when the
 * item's move already says the act in a few words ("Open or send back 2 PR drafts") and heads the row whole.
 */
const SHORT: Partial<Record<AskKind, (n: number) => string>> = {
  question: (n) => `Decide ${count(n, "question")}`,
  go: (n) => `Go or no on ${count(n, "command")}`,
  answer: (n) => `Answer ${count(n, "question")}`,
};

/**
 * The sidebar's short form of each move of the user's whose words run past a phone's line: a verb and what it acts on.
 * A move's whole words stay where they are read in full (the pane, the task's list, the notification). A pattern matches
 * the whole text; a move that matches none is short already and is said as it is.
 */
export const SIDEBAR_LINES: readonly { full: string | RegExp; line: string | ((match: RegExpMatchArray) => string) }[] = [
  { full: CARD_IN_THREAD, line: "Answer the thread's card" },
  { full: HELD, line: "Resume the task" },
  { full: FIND_INTENT, line: "Find the intent" },
  { full: SIZE_TASK, line: "Size the task" },
  { full: FINISH_ASK, line: "Finish the ask" },
  { full: STOPPED_SHORT, line: "Stopped short" },
  { full: LANDING_UNSET, line: "Set how it lands" },
  { full: AGREE_MOVE, line: "Agree the intent" },
  { full: "Approve or send back the plan", line: "Approve the plan" },
  { full: "Accept or send back what was built", line: "Accept the work" },
  { full: "Accept and merge, or send back what was built", line: "Accept and merge the work" },
  { full: "Close the task on its answer, or reply", line: "Close on the answer" },
  { full: "Build the answer, close the task, or reply", line: "Build or close the answer" },
  { full: "Open or send back the PR draft", line: "Open the PR draft" },
  { full: /^Open or send back (\d+) PR drafts$/, line: (match) => `Open ${match[1]} PR drafts` },
  { full: CORRECT_MOVE, line: "Correct the PR description" },
  { full: /^Update the pull request, or .+$/, line: "Update the PR" },
  { full: /^Update (\d+) pull requests, or .+$/, line: (match) => `Update ${match[1]} PRs` },
  { full: /^Open (\d+) and update (\d+) pull requests?, or .+$/, line: (match) => `Open ${match[1]}, update ${count(Number(match[2]), "PR")}` },
  { full: "Post or send back the reply", line: "Post the reply" },
  { full: SEND_MOVE, line: "Send the message" },
  { full: /^Post or send back (\d+) replies$/, line: (match) => `Post ${match[1]} replies` },
  { full: /^Fix the checks on .+$/, line: "Fix the checks" },
  { full: /^Rebase .+ on .+$/, line: "Rebase the branch" },
  { full: /^Answer (\d+) review (comments?) on .+$/, line: (match) => `Answer ${match[1]} ${match[2]}` },
  { full: /^Answer the change request on .+$/, line: "Answer the change request" },
  { full: /^Tell the chief the word step (\d+) waits on$/, line: (match) => `Unblock step ${match[1]}` },
];

/** The sidebar's line of a move: its short form, or its own words when they are short already. */
export function sidebarLineOf(text: string): string {
  for (const { full, line } of SIDEBAR_LINES) {
    const match = typeof full === "string" ? (full === text ? [text] as RegExpMatchArray : null) : text.match(full);
    if (match) return typeof line === "string" ? line : line(match);
  }
  return text;
}

const shortOf = (item: Queued<QueueRow>) => (item.move.text === AGREE_MOVE || item.kind === null ? undefined : SHORT[item.kind]);

/**
 * What waits on the user, one row per task, as the sidebar lists it: in the queue's order, with the group, the item and
 * the pane of the task's first item. The row's line says the first item's act in a few words, counting with it the
 * rest of its noun, then how many more wait, as the row counts pull requests past its line: "Go or no on 2 commands +1".
 */
export function byTask<Row extends QueueRow>(queue: readonly Queued<Row>[]): (Queued<Row> & { counted: boolean })[] {
  const tasks = new Map<string, Queued<Row>[]>();
  for (const item of queue) tasks.set(item.thread.id, [...(tasks.get(item.thread.id) ?? []), item]);
  return [...tasks.values()].map(([first, ...rest]) => {
    const short = shortOf(first!);
    const head = nounOf(first!);
    // A short head counts every item of its noun; any other head is the task's only item of its kind. The rest is counted.
    let own = short ? head.of(first!) : 0;
    let more = 0;
    for (const item of rest) {
      const noun = nounOf(item);
      if (short && noun.one === head.one) own += noun.of(item);
      else more += noun.of(item);
    }
    const tail = more > 0 ? ` +${more}` : "";
    // A counted line says how many this task holds, so it is never said once over the rows of other tasks.
    return { ...first!, counted: short !== undefined || more > 0, move: retold(first!.move, `${short ? short(own) : sidebarLineOf(first!.move.text)}${tail}`) };
  });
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
