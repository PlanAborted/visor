// Which Slack messages are meant for the user: a fixed rule, never a model's choice (docs/adr/0002-slack-bridge.md).
// A message no rule counts is dropped here, unread past these fields: never stored, never sent to a model. A bot's or an
// app's message never counts: here by its bot_id or subtype, and in the domain by its author's Slack profile.
import type { SlackMessage } from "../../model/index.js";

/** Why a message counts, one per agreed rule. */
export const Counted = {
  Dm: "a DM to the user",
  GroupDmMention: "a group DM that mentions the user",
  Mention: "a message that mentions the user or one of their groups",
  ThreadUserWrote: "a reply in a thread the user started or wrote in",
  GroupDmTaskWrote: "a message in a group DM a task wrote in",
  TaskFollows: "a reply in a thread a task follows",
} as const;
export type Counted = (typeof Counted)[keyof typeof Counted];

/** What the rules make of a message. */
export const Verdict = {
  /** No rule counts it: it is dropped. */
  Dropped: "dropped",
  /** The user wrote it: it never wakes the chief, and it marks its thread as one the user wrote in. */
  Own: "own",
} as const;
export type Verdict = (typeof Verdict)[keyof typeof Verdict];

/** The message kinds a rule reads: a plain message, one also sent to its channel, and one with a file. */
const READ_SUBTYPES: ReadonlySet<string | undefined> = new Set([undefined, "thread_broadcast", "file_share"]);

/** Slack's channel_type of a DM and of a group DM. */
const DM = "im";
const GROUP_DM = "mpim";

/** What the rules know of the user: who they are, their groups, the muted channels, and the threads that count. */
export interface Reader {
  user: string;
  groups: readonly string[];
  mute: readonly string[];
  /** Threads the user wrote in, by threadKey. */
  wroteIn: ReadonlySet<string>;
  /** Threads a task follows, by threadKey. */
  followed: ReadonlySet<string>;
}

/** A Slack thread's key: its channel and its root message's ts. */
export const threadKey = (channel: string, rootTs: string) => `${channel}:${rootTs}`;

/** The thread a message sits in, or null for a message that is no reply. */
export const threadOf = (message: SlackMessage): string | null =>
  message.thread_ts && message.thread_ts !== message.ts ? threadKey(message.channel, message.thread_ts) : null;

function mentions(text: string, reader: Reader): boolean {
  if (text.includes(`<@${reader.user}>`) || text.includes(`<@${reader.user}|`)) return true;
  return reader.groups.some((group) => text.includes(`<!subteam^${group}>`) || text.includes(`<!subteam^${group}|`));
}

/** Which rule counts a message, or why none does. */
export function count(message: SlackMessage, reader: Reader): Counted | Verdict {
  if (!READ_SUBTYPES.has(message.subtype) || !message.user || message.bot_id) return Verdict.Dropped;
  if (reader.mute.includes(message.channel)) return Verdict.Dropped;
  if (message.user === reader.user) return Verdict.Own;
  if (message.channel_type === DM) return Counted.Dm;
  if (mentions(message.text, reader)) return message.channel_type === GROUP_DM ? Counted.GroupDmMention : Counted.Mention;
  const thread = threadOf(message);
  if (thread && reader.followed.has(thread)) return Counted.TaskFollows;
  // A plain answer in a group DM a task wrote into counts, as a 1:1 DM does; it reaches the chief, which files it.
  if (message.channel_type === GROUP_DM && [...reader.followed].some((key) => key.startsWith(`${message.channel}:`))) return Counted.GroupDmTaskWrote;
  if (thread && (message.parent_user_id === reader.user || reader.wroteIn.has(thread))) return Counted.ThreadUserWrote;
  return Verdict.Dropped;
}
