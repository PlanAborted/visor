// The Slack conversations a task holds: where a message from the task may go, read by the slack domain, which refuses
// any other place, and by the Messages page and tab, which list these, each named from the plugin's own record.
import type { Outgoing, SlackNote, Task } from "../model/index.js";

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

/** Where a message goes, for the user, from the plugin's record of the conversation: never from a session's words. */
export function placeLabel(task: Pick<Task, "slack">, place: Place): string {
  const note = task.slack.find((each) => channelOf(each) === place.channel && (place.thread === null || rootOf(each) === place.thread));
  const kind = note?.kind ?? "channel";
  const direct = DIRECT_KINDS.has(kind);
  const where = direct ? `${kind === "im" ? "the DM" : "the group DM"} ${place.channel}` : `channel ${place.channel}`;
  if (!place.thread && !direct) return `a new message in ${where}, which everyone in the channel reads`;
  const people = note?.people.filter((each) => each !== YOU) ?? [];
  const thread = place.thread ? `the thread of ${slackTime(place.thread)} in ${where}` : `a new message in ${where}`;
  return people.length > 0 ? `${thread}, with ${people.join(", ")}` : thread;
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
