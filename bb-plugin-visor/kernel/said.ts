// The user's own words: one check, for a task's session and for the chief.
//
// A quote is the user's when the plugin finds it in what the user wrote, in
// the caller's own thread or in a thread whose message reached it: the chief
// passes the user's words on to a session, and a session passes them on to the
// chief. An agent's message is never the user's words, and neither is what the
// plugin itself sends as if typed: bb's timeline shows those with the user's
// marks, so the plugin sends its notices from a sender thread and keeps every other text it sends.
import { createHash } from "node:crypto";
import type { BbPluginApi } from "@get-bb/plugin-sdk";

/** The chief thread's first prompt: the plugin writes it, so it is not the user's. */
export const CHIEF_FIRST_PROMPT =
  "You are my chief. Read the tasks with visor_chief_tasks, and tell me in a few lines what waits on me, one item first.";
/** The same prompt as a chief thread started before the chief's tools took the visor_ prefix holds it. */
const OLD_CHIEF_FIRST_PROMPT =
  "You are my chief. Read the tasks with chief_tasks, and tell me in a few lines what waits on me, one item first."; // name-check: stored text
/** How a notice the plugin sent with no sender thread begins: the check never takes such a row for the user's. */
export const NOTICE_LABEL = "From the work plugin, not from the user:"; // name-check: stored text
/** How an unattended routine's prompt ends (settings/routines.json): bb starts it with the user's marks, so the check never takes it for theirs. */
export const ROUTINE_MARK = "(unattended, started by bb)";

/** A row of a thread's timeline, as far as the plugin reads it: a message, a notice, or a tool call (workKind "tool"). */
export type Row = {
  kind?: string;
  workKind?: string;
  toolName?: string | null;
  toolArgs?: Record<string, unknown> | null;
  status?: string | null;
  role?: string;
  initiator?: string;
  senderThreadId?: string | null;
  text?: string;
  turnId?: string | null;
  createdAt?: number;
  operationKind?: string;
  /** The rows of a finished turn, which bb folds into one row of kind "turn". */
  children?: Row[] | null;
  /** Set by pagesOf on a row that stands inside a finished turn. */
  folded?: true;
};

const squash = (text: string) =>
  text.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();
const digest = (text: string) => createHash("sha256").update(squash(text)).digest("hex");
const keptKey = (threadId: string) => `plugin-words:${threadId}`;
const ownKey = (threadId: string) => `user-words:${threadId}`;
/** How many kept texts a thread remembers: far more than a thread's presses and shows. */
const KEPT_CAP = 400;

/** The user's own words inside a text the plugin sent for them, by the digest of that text. */
type OwnWords = { digest: string; words: string };

/**
 * What keeps a text the plugin sends into a thread with the user's marks (a press in a
 * pane, a task's first prompt), before or as it is sent: the check never takes it for theirs.
 * `own` are the user's words the text carries (a show's note and spoken sentences): the check takes
 * those, and only those, for theirs.
 * It keeps one text at a time, so two at once never drop one: the kernel makes one per plugin instance.
 */
export function wordsKeeper(bb: BbPluginApi): (threadId: string, text: string, own?: readonly string[]) => Promise<void> {
  let keeping: Promise<unknown> = Promise.resolve();
  return (threadId, text, own = []) => {
    const next = keeping.then(async () => {
      const kept = (await bb.storage.kv.get<string[]>(keptKey(threadId))) ?? [];
      await bb.storage.kv.set(keptKey(threadId), [...kept, digest(text)].slice(-KEPT_CAP));
      if (own.length === 0) return;
      const owned = (await bb.storage.kv.get<OwnWords[]>(ownKey(threadId))) ?? [];
      await bb.storage.kv.set(ownKey(threadId), [...owned, { digest: digest(text), words: own.join("\n") }].slice(-KEPT_CAP));
    });
    keeping = next.catch(() => undefined);
    return next;
  };
}

/**
 * A page's rows with those of each finished turn laid after its own row. bb folds a finished turn, and with it each
 * message an agent or the plugin sent into it as it ran; the user's own message stays a top row.
 */
const unfolded = (rows: readonly Row[]): Row[] => rows.flatMap((row) => [row, ...(row.children ?? []).map((child) => ({ ...child, folded: true as const }))]);

/**
 * A thread's timeline, a page at a time, newest page first; the rows of a page stay oldest first. An older page can
 * hold a folded row newer than a row of a newer page, so a reader of folded rows after a moment reads every page.
 * `deferContent` leaves out the tools' output, which no reader here takes.
 */
async function* pagesOf(bb: BbPluginApi, threadId: string): AsyncGenerator<Row[]> {
  let before: { beforeAnchorId: string; beforeAnchorSeq: string } | undefined;
  for (;;) {
    const page = await bb.sdk.threads.timeline({ threadId, includeNestedRows: true, deferContent: true, ...before });
    yield unfolded(page.rows as Row[]);
    const older = page.timelinePage.olderCursor;
    if (!older) return;
    before = { beforeAnchorId: older.anchorId, beforeAnchorSeq: String(older.anchorSeq) };
  }
}

/** Every row of a thread, oldest first. */
export async function rowsOf(bb: BbPluginApi, threadId: string): Promise<Row[]> {
  const pages: Row[][] = [];
  for await (const rows of pagesOf(bb, threadId)) pages.unshift(rows);
  return pages.flat();
}

const fromUser = (row: Row) => row.kind === "conversation" && row.role === "user";

export type TypedWords = { at: number; text: string };

/** The texts the plugin sent into a thread with the user's marks (wordsKeeper), and the user's own words in some of them. */
type Kept = { plugin: ReadonlySet<string>; own: ReadonlyMap<string, string> };

async function keptOf(bb: BbPluginApi, threadId: string): Promise<Kept> {
  const [plugin, owned] = await Promise.all([bb.storage.kv.get<string[]>(keptKey(threadId)), bb.storage.kv.get<OwnWords[]>(ownKey(threadId))]);
  return { plugin: new Set(plugin ?? []), own: new Map((owned ?? []).map((each) => [each.digest, each.words])) };
}

/** Whether a row carries the user's marks and is not one the plugin or bb wrote in their name by a fixed text. */
const markedByUser = (row: Row): row is Row & { text: string } =>
  fromUser(row) &&
  row.initiator === "user" &&
  !row.senderThreadId &&
  typeof row.text === "string" &&
  row.text !== CHIEF_FIRST_PROMPT &&
  row.text !== OLD_CHIEF_FIRST_PROMPT &&
  !row.text.trimStart().startsWith(NOTICE_LABEL) &&
  !row.text.trimEnd().endsWith(ROUTINE_MARK);

/**
 * The user's own words in a row, or null when it holds none: the whole text of a row they typed, and only
 * their own words (wordsKeeper's `own`) in a text the plugin sent for them. A message with a sender came from another thread.
 */
function userTextOf(row: Row, kept: Kept): string | null {
  if (!markedByUser(row)) return null;
  const sum = digest(row.text);
  return kept.plugin.has(sum) ? (kept.own.get(sum) ?? null) : row.text;
}

function typedIn(rows: readonly Row[], since: number, kept: Kept): TypedWords[] {
  return rows.flatMap((row) => {
    const text = userTextOf(row, kept);
    return text !== null && (since === 0 || (row.createdAt ?? 0) > since) ? [{ at: row.createdAt ?? 0, text }] : [];
  });
}

export const Speaker = { User: "user", Agent: "agent" } as const;
export type Speaker = (typeof Speaker)[keyof typeof Speaker];
export type TalkLine = { who: Speaker; text: string };

const fromAgent = (row: Row): row is Row & { text: string } => row.kind === "conversation" && row.role === "assistant" && typeof row.text === "string";

/**
 * The last `count` messages of a thread's talk with the user, oldest first: what the user typed, and the
 * agent's replies to it. A reply to a notice or to another thread's message is not part of the talk. bb leaves a
 * message of agent-only text out of the timeline, so a reply in a turn that no row of the user's started answers
 * such a message: the reply's turn tells it. The thread's first prompt has no turn: the first reply's turn is its.
 * What a finished turn folds (the agent's lines between its tools, a notice sent into it) is not part of the talk.
 */
export async function lastTalk(bb: BbPluginApi, threadId: string, count: number): Promise<TalkLine[]> {
  const kept = await keptOf(bb, threadId);
  const talk: TalkLine[] = [];
  let answersUser = false;
  let userTurn: string | null = null;
  for (const row of await rowsOf(bb, threadId)) {
    if (row.folded) continue;
    const text = userTextOf(row, kept);
    if (text !== null) {
      answersUser = true;
      userTurn = row.turnId ?? null;
      talk.push({ who: Speaker.User, text });
    } else if (fromUser(row)) {
      answersUser = false;
    } else if (answersUser && fromAgent(row)) {
      const turn = row.turnId ?? null;
      userTurn ??= turn;
      if (turn !== userTurn) answersUser = false;
      else talk.push({ who: Speaker.Agent, text: row.text });
    }
  }
  return talk.slice(-count);
}

async function typed(bb: BbPluginApi, threadId: string, rows: readonly Row[], since: number): Promise<TypedWords[]> {
  return typedIn(rows, since, await keptOf(bb, threadId));
}

const sendersIn = (rows: readonly Row[], threadId: string) =>
  rows.flatMap((row) => (fromUser(row) && row.senderThreadId && row.senderThreadId !== threadId ? [row.senderThreadId] : []));

const textsOf = (words: readonly TypedWords[]) => words.map((each) => each.text);

export async function userWords(bb: BbPluginApi, threadId: string): Promise<string[]> {
  const rows = await rowsOf(bb, threadId);
  const words = textsOf(await typed(bb, threadId, rows, 0));
  for (const sender of new Set(sendersIn(rows, threadId))) {
    // A thread that cannot be read gives no words: a quote is then not found there.
    words.push(...textsOf(await typed(bb, sender, await rowsOf(bb, sender).catch(() => []), 0)));
  }
  return words;
}

/**
 * The words that can name a task's tickets: its ask, the thread's first message, whoever sent it
 * (the user, or the chief's start, which the plugin keeps as its own words), and what the user typed in the thread itself.
 * Another thread's words are left out: the chief's steer can name a ticket to drop.
 */
export async function askWords(bb: BbPluginApi, threadId: string): Promise<string[]> {
  const rows = await rowsOf(bb, threadId);
  const ask = rows.find(fromUser)?.text;
  return [...(ask ? [ask] : []), ...textsOf(await typed(bb, threadId, rows, 0))];
}

/**
 * What the user typed in one thread after a moment: their words to that thread
 * itself. What they wrote to another thread is about something else, so it
 * never answers what this thread put to them.
 */
export async function typedSince(bb: BbPluginApi, threadId: string, since: number): Promise<string[]> {
  const kept = await keptOf(bb, threadId);
  const pages: Row[][] = [];
  for await (const rows of pagesOf(bb, threadId)) {
    pages.unshift(rows);
    // A page that reaches back to the moment is the last one that can hold a message after it.
    if (since > 0 && rows.some((row) => !row.folded && row.createdAt !== undefined && row.createdAt <= since)) break;
  }
  return textsOf(typedIn(pages.flat(), since, kept));
}

export async function typedWords(bb: BbPluginApi, threadId: string, since: number): Promise<TypedWords[]> {
  return typed(bb, threadId, await rowsOf(bb, threadId), since);
}

/** bb lists threads this many at a time. */
const LIST_PAGE = 200;

/**
 * What the user typed in every bb thread after a moment, the chief's and archived ones included, oldest first.
 * A thread bb last changed before the moment holds no message after it, so its timeline is not read.
 */
export async function typedEverywhere(bb: BbPluginApi, since: number): Promise<(TypedWords & { threadId: string; title: string })[]> {
  const found: (TypedWords & { threadId: string; title: string })[] = [];
  for (const archived of [false, true]) {
    for (let offset = 0; ; offset += LIST_PAGE) {
      const threads = await bb.sdk.threads.list({ archived, includeHidden: true, limit: LIST_PAGE, offset });
      for (const thread of threads) {
        if (thread.updatedAt <= since) continue;
        const title = thread.title ?? thread.titleFallback ?? "";
        for (const words of await typed(bb, thread.id, await rowsOf(bb, thread.id), since)) found.push({ ...words, threadId: thread.id, title });
      }
      if (threads.length < LIST_PAGE) break;
    }
  }
  return found.sort((a, b) => a.at - b.at);
}

/** A quote shorter than this is found inside almost any text, so it counts only as a whole message. */
const SHORT_QUOTE = 4;
/** Marks a short answer ends or starts with, which do not count in a whole-message match: "Yes." is "yes". */
const EDGE_MARKS = /^[\s.,!?;:'"]+|[\s.,!?;:'"]+$/g;
const bare = (text: string) => squash(text).replace(EDGE_MARKS, "");
const isShort = (quote: string) => bare(quote).length < SHORT_QUOTE;

/**
 * Whether a quote is in the words given. A short quote ("yes", "ok", "yep") counts
 * only as a whole message, and only where the caller says the words answer one thing (`whole`).
 */
export function quoted(words: readonly string[], quote: string, whole = false): boolean {
  if (isShort(quote)) return whole && bare(quote).length > 0 && words.some((text) => bare(text) === bare(quote));
  const wanted = squash(quote);
  return words.some((text) => squash(text).includes(wanted));
}

/**
 * Whether the user wrote the quote in one thread, read newest page first: it stops at a match,
 * and a short quote is checked only against the latest message. With `senders`, it reads every page
 * when no match comes, and adds the threads whose message reached this one, newest first.
 */
async function saidIn(bb: BbPluginApi, threadId: string, quote: string, senders: Set<string> | null): Promise<boolean> {
  const kept = await keptOf(bb, threadId);
  const short = isShort(quote);
  let latestRead = false;
  for await (const rows of pagesOf(bb, threadId)) {
    for (const sender of sendersIn(rows, threadId).reverse()) senders?.add(sender);
    if (!latestRead) {
      const words = textsOf(typedIn(rows, 0, kept));
      if (short ? words.length > 0 && quoted(words.slice(-1), quote, true) : quoted(words, quote)) return true;
      latestRead = short && words.length > 0;
    }
    if (latestRead && !senders) return false;
  }
  return false;
}

/**
 * Whether the user wrote the quote. A short one ("yes", "ok", "yep") answers only what was
 * last put to them: it counts as the whole of their latest message in the thread, or in a thread whose message reached it.
 * Each thread is read newest first and no further than a match, so a recent quote costs a page or two.
 */
export async function userSaid(bb: BbPluginApi, threadId: string, quote: string): Promise<boolean> {
  const senders = new Set<string>();
  if (await saidIn(bb, threadId, quote, senders)) return true;
  for (const sender of senders) {
    // A thread that cannot be read gives no words: a quote is then not found there.
    if (await saidIn(bb, sender, quote, null).catch(() => false)) return true;
  }
  return false;
}

/**
 * Whether the user typed the quote in a message to this thread itself, after the message that opened it: that one is
 * the thread's ask, which its whole work answers. A short quote counts as the whole of a message.
 */
export async function typedAfterAsk(bb: BbPluginApi, threadId: string, quote: string): Promise<boolean> {
  const kept = await keptOf(bb, threadId);
  let inOldestMessage = false;
  for await (const rows of pagesOf(bb, threadId)) {
    const messages = rows.filter(fromUser);
    if (messages.length === 0) continue;
    // The match stood in the oldest message of a newer page, and this page holds one before it.
    if (inOldestMessage) return true;
    const holds = (row: Row) => quoted(textsOf(typedIn([row], 0, kept)), quote, true);
    if (messages.slice(1).some(holds)) return true;
    inOldestMessage = holds(messages[0]!);
  }
  return false;
}

/** When a stop interrupted the thread's last turn, or null: a stop row comes after the last message that reached it. */
export async function stoppedLast(bb: BbPluginApi, threadId: string): Promise<number | null> {
  const rows = await rowsOf(bb, threadId);
  const last = (match: (row: Row) => boolean) => rows.reduce((found, row, index) => (match(row) ? index : found), -1);
  const stop = last((row) => row.kind === "system" && row.operationKind === "thread-interrupted");
  return stop > last(fromUser) ? (rows[stop]?.createdAt ?? 0) : null;
}

/**
 * Whether a message reached the thread after a moment from anyone but the given senders: the user typed it, or the
 * plugin sent it on their press. With `startedTurn`, one an agent or the plugin sent into a turn that ran does not count.
 */
export async function reachedSince(bb: BbPluginApi, threadId: string, since: number, except: readonly (string | null)[], { startedTurn = false } = {}): Promise<boolean> {
  return (await rowsOf(bb, threadId)).some(
    (row) => fromUser(row) && !(startedTurn && row.folded) && (row.createdAt ?? 0) > since && (!row.senderThreadId || !except.includes(row.senderThreadId)),
  );
}

/**
 * Whether the user's own message reached the thread after a moment: one they typed or sent with a press in its pane.
 * A message another thread sent (the chief, a session, the plugin's notice sender) is not theirs.
 */
export async function userReachedSince(bb: BbPluginApi, threadId: string, since: number): Promise<boolean> {
  return (await rowsOf(bb, threadId)).some((row) => fromUser(row) && (row.createdAt ?? 0) > since && !row.senderThreadId);
}

/** Whether a message that holds `mark` reached the thread after a moment: it started a turn there, or came into one that ran. bb puts its sender's line before a sent message's text. */
export async function reachedWith(bb: BbPluginApi, threadId: string, since: number, mark: string): Promise<boolean> {
  return (await rowsOf(bb, threadId)).some((row) => fromUser(row) && (row.createdAt ?? 0) > since && (row.text ?? "").includes(mark));
}
