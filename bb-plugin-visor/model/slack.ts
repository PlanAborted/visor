// The Slack bridge's shapes (docs/adr/0002-slack-bridge.md): its setting, and what the host gives the plugin to open
// the Socket Mode link. No shape holds a token: the tokens stay in the host's keychain reads.
import { z } from "zod";
import { artifactStatusSchema, frame } from "./artifact.js";
import { line } from "./line.js";
import { triedSchema, whyNotSchema } from "./tried.js";

/** The visor plugin's slack setting, set only in one laptop's uncommitted local profile. */
export const slackSettingSchema = z
  .object({
    /** True on the one laptop whose plugin holds the Socket Mode link: two links on one app token split the events. */
    enabled: z.boolean().default(false),
    /** The channel ids whose messages never count, whatever they say. */
    mute: z.array(z.string().min(1)).default([]),
  })
  .strict();
export type SlackSetting = z.infer<typeof slackSettingSchema>;
/** The keys the slack setting no longer reads: a laptop's profile may still hold them (read/setting.ts readSetting). */
export const SLACK_RETIRED = ["people"] as const;

/**
 * A colleague on the user's people list, kept in the plugin's storage on the laptop whose link runs, and edited on the
 * Messages page: each author of a thread is labelled from it with their role, or as not in it.
 */
export const slackColleagueSchema = z
  .object({
    /** Their Slack user id. */
    id: z.string().regex(/^[UW][A-Z0-9]+$/, "A Slack user id reads like U0123ABCD."),
    /** The name the plugin labels them with. */
    name: z.string().trim().min(1),
    /** What they do for the user, such as PO or back-end dev. */
    role: z.string().trim().min(1, "Write their role, such as PO."),
    /** Their GitHub login, which names them on a reply to their review comment; set by hand on the Messages page. */
    github: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/, "A GitHub login reads like octocat.")
      .optional(),
  })
  .strict();
export type SlackColleague = z.infer<typeof slackColleagueSchema>;

/** What a Socket Mode link needs: its one-use URL, the user it reads as, and the user groups that user is in. */
export const slackLinkSchema = z.object({
  url: z.string().url(),
  user: z.string().min(1),
  groups: z.array(z.string().min(1)),
});
export type SlackLink = z.infer<typeof slackLinkSchema>;

/** The fields of a Slack message event the counting rules read: Slack sends more, and the plugin keeps none of it. */
export const slackMessageSchema = z.object({
  type: z.literal("message"),
  subtype: z.string().optional(),
  channel: z.string(),
  channel_type: z.string(),
  user: z.string().optional(),
  /** Set on a message a bot or an app posted, whoever its user is. */
  bot_id: z.string().optional(),
  text: z.string().default(""),
  ts: z.string(),
  thread_ts: z.string().optional(),
  parent_user_id: z.string().optional(),
});
export type SlackMessage = z.infer<typeof slackMessageSchema>;

/** One message of a Slack thread as the host reads it, with its author's Slack name. */
export const slackPostSchema = z.object({
  user: z.string(),
  name: z.string(),
  text: z.string(),
  ts: z.string(),
  /** Set when a bot or an app posted it. */
  bot: z.boolean().optional(),
  /** How many replies its thread holds, as a conversation's history reads it. */
  replies: z.number().optional(),
});
export type SlackPost = z.infer<typeof slackPostSchema>;

/** A thread's last post, as the Messages page lists it: who wrote it, and whether it was the user, which says it waits on no reply. */
export const slackLastSchema = z.object({
  /** Its author as the plugin labels them. */
  author: z.string(),
  /** Its text, cut to one row; null where the plugin keeps no text of the thread, as for one brought to the chief. */
  text: z.string().nullable(),
  mine: z.boolean(),
  /** Its Slack ts. */
  ts: z.string(),
});
export type SlackLast = z.infer<typeof slackLastSchema>;

/** A Slack message's key, its channel and its ts, as the plugin names one to the chief: C123:1700000000.000100. */
export const SLACK_KEY = /^[A-Z0-9]+:\d+\.\d+$/;
export const SLACK_KEY_RULE = "A Slack message key reads like C123:1700000000.000100.";
/** How a label names a colleague the people list does not hold. */
export const NOT_LISTED = "not in the people list";

/** A Slack thread the plugin brought to a task, as it last read it: one note per thread, kept in the task record. */
export const slackNoteSchema = z.object({
  /** The thread's channel and root ts, as channel:ts. */
  thread: z.string(),
  /** Slack's channel_type of its conversation: im, mpim, channel or group. */
  kind: z.string().default("channel"),
  /** Its authors as the plugin labels them, the user included. */
  people: z.array(z.string()).default([]),
  /** Its authors' Slack ids, the user included, which an @ tag finds a colleague's conversations by. */
  authors: z.array(z.string()).default([]),
  /** What the session was sent: the thread, each author labelled and each post quoted as data. */
  text: z.string(),
  at: z.number(),
  /** Its last post; null in a note kept before the plugin recorded it. */
  last: slackLastSchema.nullable().default(null),
  /** When, in ms, the user dropped a draft that answered its last post: no other is drafted for that post. A colleague's new post clears it, and so does a message the user sends or asks for again. */
  dropped: z.number().nullable().default(null),
});
export type SlackNote = z.infer<typeof slackNoteSchema>;

/** What a Slack Web API error says when Slack itself answered no: nothing it was asked to do was done. */
export const SLACK_REFUSED = "refused by Slack";

/** Why a message is refused before it reaches Slack: the user's own writing rule, held for every post. */
export const NO_EM_DASH = "No em dash: use a colon, a comma, parentheses or a full stop.";
const messageText = z.string().trim().min(1).refine((text) => !text.includes("\u2014"), NO_EM_DASH);

/** One message to Slack, in the user's name: where it goes, and what it says. */
export const outgoingSchema = z.object({
  /** The channel it goes to: one of the task's Slack threads' channels; null for a new DM, which opens only when it is sent. */
  channel: z.string().trim().min(1).nullable(),
  /** The colleague a new DM goes to, by Slack user id; null for a message into a conversation the task holds. */
  person: z.string().regex(/^[UW][A-Z0-9]+$/, "A Slack user id reads like U0123ABCD.").nullable().default(null),
  /** The root ts of the thread it replies in; null for a new message in the channel. */
  thread: z.string().trim().min(1).nullable(),
  /** Where it goes, for the user to read, built by the plugin from the task's Slack note (read/slack.ts placeLabel). */
  to: line,
  /** The message as Slack shows it, in Slack's formatting, with its @mentions as <@ID>. */
  text: messageText,
});
export type Outgoing = z.infer<typeof outgoingSchema>;
/**
 * What a session drafts, or the user writes: into a conversation the task holds (channel, and thread or null), or a new
 * DM to a colleague (person). The plugin opens the DM and writes where it goes for the user to read.
 */
export const draftSchema = z
  .object({
    channel: z.string().trim().min(1).nullable().default(null),
    thread: z.string().trim().min(1).nullable().default(null),
    person: outgoingSchema.shape.person,
    text: messageText,
    tried: triedSchema,
    whyNot: whyNotSchema,
    /** What it adds to what the user already wrote there, when theirs is the last post. */
    adds: line.nullable().default(null),
    /** What shows that the message is true, which the user reads beside it. */
    shown: line.nullable().default(null).describe("What shows that the message is true: what you ran or read, and what it showed. The user reads it beside the text, under Is it true?"),
    /** What the message says that nothing shows. */
    unshown: line.nullable().default(null).describe("What the message says that nobody checked, such as a date nobody set. Null when all of it was seen to be so."),
    /** The user's own words that ask for a message again, after they dropped one for the same post. */
    quote: z.string().trim().min(1).nullable().default(null),
  })
  .refine((draft) => (draft.channel === null) !== (draft.person === null), "Give channel, for a conversation the task holds, or person, for a new DM: one of the two.")
  .refine((draft) => draft.person === null || draft.thread === null, "A new DM has no thread: give thread null with person.");
export type Draft = z.infer<typeof draftSchema>;

/** A colleague in the workspace, as Slack names them: whom the user can start a DM with. */
export const slackPersonSchema = z.object({
  id: z.string(),
  /** The name they show, which they choose and which need not be unique. */
  name: z.string(),
  /** Their Slack handle, unique in the workspace. */
  handle: z.string(),
  realName: z.string(),
});
export type SlackPerson = z.infer<typeof slackPersonSchema>;

/** A message the session drafted: it waits for the user's two presses in the task's Messages tab, On you and its own view, which a row of the task's list opens. */
export const outgoingArtifactSchema = z.object({
  kind: z.literal("outgoing"),
  ...frame,
  /** dropped: the user ended it, nothing was sent, and no new version is asked for. */
  status: z.enum([...artifactStatusSchema.options, "dropped"]),
  body: outgoingSchema,
  /** The note whose last post it answers, by its thread's key; null when it answers none, as a first DM does. */
  answers: z.string().nullable().default(null),
  /** The ts of the last post it was drafted after, whoever's: a later post of the user's there withdraws it. */
  seen: z.string().nullable().default(null),
  /** What it adds to what the user already wrote there, which the card shows; null when their post was not the last. */
  adds: line.nullable().default(null),
  /** What shows that the message is true, and what in it nothing shows, both as the session said them; null when it said none. */
  shown: line.nullable().default(null),
  unshown: line.nullable().default(null),
});
export type OutgoingArtifact = z.infer<typeof outgoingArtifactSchema>;

/** One post of a conversation the Messages page opens, read from Slack at that moment and kept nowhere. */
export const slackThreadPostSchema = z.object({
  ts: z.string(),
  /** Its author's Slack id, which Add puts on the people list. */
  user: z.string(),
  /** Its author as the plugin labels them: the user, a colleague with their role, or a stranger named so. */
  author: z.string(),
  /** Its author's Slack name, which a stranger takes on the people list. */
  name: z.string(),
  /** Its text, with Slack's mentions and links written as a person reads them. */
  text: z.string(),
  mine: z.boolean(),
  /** Its author is the user, on the people list, or a bot: no Add. */
  known: z.boolean(),
});
export type SlackThreadPost = z.infer<typeof slackThreadPostSchema>;

/** A Slack thread brought to the chief, as the plugin records it: no text, only who is in it and its last post. */
export const chiefThreadSchema = z.object({
  /** Slack's channel_type of its conversation. */
  kind: z.string(),
  people: z.array(z.string()).default([]),
  last: slackLastSchema.nullable().default(null),
});
export type ChiefThread = z.infer<typeof chiefThreadSchema>;

/** How a top-level post of a conversation, with its thread, reached its task, or why it has none. */
export const SlackHow = {
  /** A task sent it, or sent into its thread. */
  Sent: "sent",
  /** The chief routed it to a task. */
  Filed: "filed",
  /** The user moved it to a task from its label. */
  Moved: "moved",
  /** It names a ticket key one live task holds. */
  Key: "key",
  /** A colleague posted it right below one live task's posts. */
  Below: "below",
  /** A colleague posted it right after their own post that went to a live task. */
  Burst: "burst",
  /** No rule took it: it waits with the chief. */
  Chief: "chief",
  /** The chief or the user said it is about no task. */
  None: "none",
} as const;
export type SlackHow = (typeof SlackHow)[keyof typeof SlackHow];

/** The ways a task chose a post, by sending it or by a person's word: its thread counts, and its replies come back to that task. */
export const FOLLOWING: ReadonlySet<SlackHow> = new Set([SlackHow.Sent, SlackHow.Filed, SlackHow.Moved]);

/** Where one top-level post of a conversation went: its task, or null when it waits with the chief or goes to no task. */
export const slackRouteSchema = z.object({
  task: z.string().nullable(),
  how: z.enum(Object.values(SlackHow) as [SlackHow, ...SlackHow[]]),
  /** Set on a post a session drafted for its task: it answers no other task's post, as a post the user wrote does. */
  drafted: z.literal(true).optional(),
});
export type SlackRoute = z.infer<typeof slackRouteSchema>;

/**
 * One Slack conversation as the plugin keeps it: a DM, a group DM or a channel, whole, with where each of its top-level
 * posts went. It keeps no text: its last post's text only when that post went to a task, whose note holds it anyway.
 */
export const slackTalkSchema = z.object({
  /** Slack's channel_type: im, mpim, channel or group. */
  kind: z.string(),
  /** Labels of its authors that match no Slack id (carryMembers), which the page shows as written. */
  people: z.array(z.string()).default([]),
  /** Its authors but the user, by Slack id, with the name Slack shows: a label is built from them when it is read. */
  members: z.record(z.string(), z.string()).default({}),
  last: slackLastSchema.nullable().default(null),
  /** The ts of the newest post the user saw on the Messages page; null while they never opened it. */
  seen: z.string().nullable().default(null),
  /** Where each top-level post went, by its ts. */
  roots: z.record(z.string(), slackRouteSchema).default({}),
});
export type SlackTalk = z.infer<typeof slackTalkSchema>;
/** A conversation's authors but the user: their Slack names by their Slack ids. */
export type SlackMembers = SlackTalk["members"];

/** An open task as a conversation names it: its thread, its title and its ticket keys. */
export const slackTaskSchema = z.object({ threadId: z.string(), title: z.string(), keys: z.array(z.string()) });
export type SlackTask = z.infer<typeof slackTaskSchema>;

/** One conversation on the Messages page: a DM, a group DM or a channel, whole, with the open tasks its posts went to. */
export const slackTalkRowSchema = z.object({
  channel: z.string(),
  kind: z.string(),
  /** Its authors as the plugin labels them, the user left out. */
  people: z.array(z.string()),
  /** The open tasks its posts went to, the newest post's first. */
  tasks: z.array(slackTaskSchema),
  last: slackLastSchema.nullable(),
  /** When it last moved, in ms: its last post, else 0. */
  at: z.number(),
  /** Its last post is a colleague's, newer than what the user saw of it: it waits on them. */
  waits: z.boolean(),
});
export type SlackTalkRow = z.infer<typeof slackTalkRowSchema>;

/** A top-level post of an opened conversation: where it went, and how many replies its thread folds. */
export const slackTalkPostSchema = slackThreadPostSchema.extend({
  replies: z.number(),
  /** Where it went: an open task, or null at the chief or for no task; null as a whole for a post no rule read. */
  route: z.object({ how: slackRouteSchema.shape.how, task: slackTaskSchema.nullable() }).nullable(),
});
export type SlackTalkPost = z.infer<typeof slackTalkPostSchema>;

/** A post that went to a task, with the posts of its conversation right before it, which a task's tab shows greyed. */
export const slackTaskPostSchema = z.object({ post: slackTalkPostSchema, before: z.array(slackThreadPostSchema) });
export type SlackTaskPost = z.infer<typeof slackTaskPostSchema>;

/** An opened conversation: its top-level posts, oldest first, and the open tasks a post can move to. */
export const slackTalkReadSchema = z.object({ posts: z.array(slackTalkPostSchema), tasks: z.array(slackTaskSchema) });
export type SlackTalkRead = z.infer<typeof slackTalkReadSchema>;
