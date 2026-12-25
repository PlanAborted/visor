// The Slack conversations a task holds: where a message from the task may go, read by the slack domain, which refuses
// any other place, and by the Messages page and tab, which list these, each named from the plugin's own record.
import type { Outgoing, SlackLast, SlackNote, SlackTalkRow, Task } from "../model/index.js";
import { slackPlain } from "./slackmark.js";
import { dateSaid } from "./time.js";

/** One place a message can go: a reply in a thread, or a new message in its conversation (thread null). */
export interface Place {
  channel: string;
  thread: string | null;
}

/** Slack's channel_type of a DM and of a group DM: a new message there reaches the same people. */
export const DIRECT_KINDS: ReadonlySet<string> = new Set(["im", "mpim"]);
const MS_PER_SECOND = 1000;
/** How the plugin labels the user as an author. */
export const YOU = "the user (you)";
/** How a new DM's place reads, before the person's name. */
export const NEW_DM = "a new DM with ";

const channelOf = (note: Pick<SlackNote, "thread">) => note.thread.slice(0, note.thread.indexOf(":"));
const rootOf = (note: Pick<SlackNote, "thread">) => note.thread.slice(note.thread.indexOf(":") + 1);

/** A Slack ts as a time a person reads, in UTC. */
export const slackTime = (ts: string) => `${new Date(Number(ts) * MS_PER_SECOND).toISOString().slice(0, "YYYY-MM-DDTHH:MM".length).replace("T", " ")} UTC`;

/** Why a message cannot go where it says, or null: only into a conversation the task holds, and only into one of its threads. */
export function placeRefusal(task: Pick<Task, "slack">, message: Pick<Outgoing, "channel" | "thread">): string | null {
  const notes = task.slack.filter((note) => channelOf(note) === message.channel);
  if (notes.length === 0) return `Channel ${message.channel} is not a Slack conversation of this task: a message goes only where a Slack thread reached the task.`;
  if (message.thread && !notes.some((note) => rootOf(note) === message.thread)) return `Thread ${message.thread} is not a Slack thread of this task in ${message.channel}.`;
  return null;
}

/** The later of two notes by their last post; a note with none comes first. */
const laterNote = (a: SlackNote, b: SlackNote) => (Number(b.last?.ts ?? 0) > Number(a.last?.ts ?? 0) ? b : a);

/**
 * The note whose last post a message would answer, or null when it answers none: its thread's; for a message outside a
 * thread in a DM or a group DM, or for a new DM to a person, the one of that conversation with the newest last post of
 * a colleague's, or, when the user answered them all, with the newest.
 * A new message in a channel answers no post.
 */
export function noteAnswered(task: Pick<Task, "slack">, message: Pick<Outgoing, "channel" | "thread" | "person">): SlackNote | null {
  const { channel, thread, person } = message;
  const answers = (note: SlackNote) => {
    if (person) return note.kind === "im" && note.authors.includes(person);
    if (channelOf(note) !== channel) return false;
    return thread ? rootOf(note) === thread : DIRECT_KINDS.has(note.kind);
  };
  const notes = task.slack.filter(answers);
  const open = notes.filter((note) => note.last && !note.last.mine);
  const among = open.length > 0 ? open : notes;
  return among.length > 0 ? among.reduce(laterNote) : null;
}

/**
 * The note a message drafted again outside a thread is still about, or null: the one the task's last draft answered in
 * the same conversation, while that draft was withdrawn or dropped and its post is still answered or dropped. Without
 * it, the repeat would pass as an answer to an older thread that ends on a colleague's post.
 */
export function noteRepeated(task: Pick<Task, "slack" | "outgoing">, message: Pick<Outgoing, "channel" | "thread" | "person">): SlackNote | null {
  const { outgoing } = task;
  if (message.thread || (outgoing?.status !== "withdrawn" && outgoing?.status !== "dropped")) return null;
  const note = task.slack.find((each) => each.thread === outgoing.answers);
  if (!note || !(note.last?.mine || note.dropped)) return null;
  return channelOf(note) === message.channel || (message.person !== null && note.authors.includes(message.person)) ? note : null;
}

/** The notes once a draft that answered one of them is dropped, or, with at null, once the user asks for one again: that note, and each other of its conversation whose last post is the same one. */
export function markDropped(notes: readonly SlackNote[], answered: SlackNote, at: number | null): SlackNote[] {
  const same = (note: SlackNote) => note.thread === answered.thread || (channelOf(note) === channelOf(answered) && !!note.last && note.last.ts === answered.last?.ts);
  return notes.map((note) => (same(note) ? { ...note, dropped: at } : note));
}

/** A post the user wrote: its conversation, its channel_type, and its thread's root, which is its own ts outside a thread. */
export interface OwnPost {
  channel: string;
  kind: string;
  root: string;
  ts: string;
}

/**
 * Whether a post of the user's answers a note, and is newer than the note's last post: in the note's own thread, or
 * outside any thread in its DM or group DM, where people answer with a plain message. A reply in another thread does not.
 */
export function answersNote(note: SlackNote, post: OwnPost): boolean {
  const there = channelOf(note) === post.channel && (rootOf(note) === post.root || (DIRECT_KINDS.has(post.kind) && post.root === post.ts));
  return there && Number(post.ts) > Number(note.last?.ts ?? 0);
}

/** The notes, each one a post of the user's answers with that post last. */
export const markAnswered = (notes: readonly SlackNote[], post: OwnPost, last: SlackLast): SlackNote[] => notes.map((note) => (answersNote(note, post) ? { ...note, last } : note));

/** A Slack ts as a time the user reads, in the laptop's time zone. */
const localTime = (ts: string) => dateSaid(Number(ts) * MS_PER_SECOND);

/** The conversations a task's posts came from, each by the colleagues in it, without what each one does ("Marie", for "Marie (PO)"). */
export function talksOf(task: Pick<Task, "slack">): { channel: string; who: string }[] {
  const talks = new Map(task.slack.map((note) => [note.thread.split(":")[0]!, note.people.filter((each) => each !== YOU).map((each) => each.replace(/ \([^)]*\)$/, ""))]));
  return [...talks].map(([channel, people]) => ({ channel, who: people.join(", ") || "a conversation" }));
}

/**
 * Where a message goes, in words the user can check before they tick it: the people the plugin knows there, and the
 * thread by its local time. Slack gives the plugin no channel name (the app holds no channels:read grant), so a channel
 * reads as one whose name is not known, never as its id.
 */
export function placeWords({ kind, people }: Pick<SlackNote, "kind" | "people">, thread: string | null): string {
  const others = people.filter((each) => each !== YOU).join(", ");
  const direct = DIRECT_KINDS.has(kind);
  const what = thread ? `the thread of ${localTime(thread)}` : "a new message";
  if (direct) return `${what} in your ${kind === "im" ? "DM" : "group DM"} with ${others || "someone whose name bb does not know"}`;
  const where = `a channel whose name bb does not know${others ? `, where ${others} wrote` : ""}`;
  return `${what} in ${where}${thread ? "" : ". Everyone in the channel reads it"}`;
}

/** Where a message goes, for the user, from the plugin's record of the conversation: never from a session's words. */
export function placeLabel(task: Pick<Task, "slack">, place: Place): string {
  const note = task.slack.find((each) => channelOf(each) === place.channel && (place.thread === null || rootOf(each) === place.thread));
  return placeWords(note ?? { kind: "channel", people: [] }, place.thread);
}

/** The most characters of a post the Messages page lists as a conversation's last line: two lines of a phone's row. */
const LAST_CHARS = 140;
/** A post's text cut to the Messages page's last line. */
export const lastLine = (text: string) => (text.length > LAST_CHARS ? `${text.slice(0, LAST_CHARS)}…` : text);

/** The three characters Slack escapes in a message's text, and what each stands for. */
const SLACK_ESCAPES: Readonly<Record<string, string>> = { "&amp;": "&", "&lt;": "<", "&gt;": ">" };

/**
 * A post's text as a person reads it: Slack's <@U123> mentions by the name the plugin knows, <!subteam^S1|@devs>,
 * <!here> and <url|label> by what they show, a bare <url> as the url, and &amp;, &lt; and &gt; as the characters they
 * stand for. A mention of someone it does not know keeps the id, so no one is named by a guess.
 */
export function readable(text: string, names: ReadonlyMap<string, string>): string {
  return text
    .replace(/<([^<>]+)>/g, (whole, inner: string) => {
    const [target = "", label] = inner.split("|");
    if (target.startsWith("@")) return `@${names.get(target.slice(1)) ?? label ?? target.slice(1)}`;
    if (label) return label;
    if (target.startsWith("!")) return `@${target.slice(1)}`;
    return target || whole;
  })
    .replace(/&(amp|lt|gt);/g, (escaped) => SLACK_ESCAPES[escaped] ?? escaped);
}

/** A name as a search compares it: lower case, with its accents dropped, so "samu" finds Samuel and "renee" Renée. */
export const folded = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Whether a search's words are in any of a person's names, accents and case aside. */
export const nameHolds = (words: string, ...names: string[]) => names.some((name) => folded(name).includes(folded(words.trim())));

/** A label the plugin writes, "Name (role)", as its name and its role; the role is null with none. */
export function splitLabel(label: string): { name: string; role: string | null } {
  const match = /^(.*?) \((.*)\)$/.exec(label);
  return match ? { name: match[1]!, role: match[2]! } : { name: label, role: null };
}

const KIND_SAID: Record<string, string> = { im: "Direct message", mpim: "Group message", channel: "Channel", group: "Private channel" };
/** Who a conversation is with and its kind: what it is named from. */
export type NamedTalk = Pick<SlackTalkRow, "people" | "kind">;
export const kindOf = (talk: NamedTalk): string => KIND_SAID[talk.kind] ?? "Conversation";

/** How many people a conversation of several is named by. */
const MAX_NAMED = 2;
/** Who a conversation is with, as its row and its sheet name them: one person with their role, or the first names of several. */
export function titleOf(talk: NamedTalk): { name: string; role: string | null } {
  const people = talk.people.map(splitLabel);
  if (people.length === 0) return { name: kindOf(talk), role: null };
  if (people.length === 1) return people[0]!;
  const named = people.slice(0, MAX_NAMED).map((person) => person.name.split(" ")[0]).join(", ");
  return { name: people.length > MAX_NAMED ? `${named} and ${people.length - MAX_NAMED} more` : named, role: null };
}

/** The last words of a conversation, the user's as You. */
export function lastSaid({ last }: Pick<SlackTalkRow, "last">): string {
  if (!last) return "Open it to read it";
  const who = last.mine ? "You" : splitLabel(last.author).name;
  if (last.text === null) return `${who} wrote last`;
  const words = slackPlain(last.text);
  return last.mine ? `You: ${words}` : words;
}
