import { z } from "zod";

// ── Tickets ──────────────────────────────────────────────────────────────

/** The ticketStatuses setting: where a Jira ticket moves when its pull requests open and when the last one merges. */
export const ticketStatusesSchema = z.object({ opened: z.string().default(""), merged: z.string().default("") });

/** The relation a ticket has to its parent, as ticketRead names it beside Jira's own link names. */
export const PARENT = "has parent";

/** Every ticket key in a text, as AB-12 or SHOP-1324. */
export const TICKET_KEYS = /\b[A-Z][A-Z0-9]*-\d+\b/g;

/**
 * Where a project's tickets live, and the command that reaches them. Jira: a
 * key is the work item's own, and opens on `site` (example.atlassian.net).
 * Trello: a key's number is the card's number on the board (its `idShort`),
 * and a card is only read, but for takeTicket's two writes, createTicket's
 * create, which names the card `[<prefix>-<idShort>] <title>`, and the move of
 * a task's own card to the `done` list once the task ended.
 */
export const trackerSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("jira"), site: z.string().min(1).optional(), command: z.string().min(1).default("acli") }).strict(),
  z
    .object({
      kind: z.literal("trello"),
      board: z.string().min(1),
      /** The letters of the board's keys, as BAKE in BAKE-12: a card the plugin creates is named with it. */
      prefix: z.string().regex(/^[A-Z][A-Z0-9]+$/, "A prefix reads like BAKE.").optional(),
      /** The name of the board's list for finished work (any case): a task's own card moves there once the task ended. */
      done: z.string().min(1).optional(),
      command: z.string().min(1).default("trelly"),
    })
    .strict(),
]);
export type Tracker = z.infer<typeof trackerSchema>;

/** The path a Jira work item opens on, between its site and its key. */
const JIRA_BROWSE = "/browse/";
const HTTPS = "https://";

/** Where a Jira work item opens in the browser. */
export function jiraUrl(site: string, key: string): string {
  return `${HTTPS}${site}${JIRA_BROWSE}${key}`;
}

/** The site of a url jiraUrl built for `key`; null for any other url, such as a Trello card's. */
export function jiraSiteOf(url: string, key: string): string | null {
  const tail = `${JIRA_BROWSE}${key}`;
  return url.startsWith(HTTPS) && url.endsWith(tail) ? url.slice(HTTPS.length, -tail.length) : null;
}

/** How a project's work reaches its default branch: through a pull request, or straight onto main on the user's yes. */
export const landingSchema = z.enum(["pull-request", "main"]);
export type Landing = z.infer<typeof landingSchema>;

/**
 * A note a colleague wrote under a ticket: who, when (as the tracker dates it, ISO 8601), what, as plain text, and the
 * web addresses it links to (a Trello comment's addresses stay in its text).
 */
export const ticketCommentSchema = z.object({ author: z.string(), at: z.string(), text: z.string(), urls: z.array(z.string()).default([]) });
export type TicketComment = z.infer<typeof ticketCommentSchema>;

/**
 * A file or link added to a ticket: its name, where it opens, and the path of the laptop's copy of an uploaded file:
 * null for a link, and for an upload the laptop could not copy, with why in problem.
 */
export const ticketAttachmentSchema = z.object({ name: z.string(), url: z.string(), file: z.string().nullable(), problem: z.string().nullable().default(null) });
export type TicketAttachment = z.infer<typeof ticketAttachmentSchema>;

/** How a ticket's problem starts when its latest read failed, as against a failed move or write. */
export const NOT_READ = "Not read: ";

export const ticketSchema = z.object({
  key: z.string(),
  summary: z.string().default(""),
  /** The status as the tracker names it; empty until it was read. */
  status: z.string().default(""),
  /** The ticket's description as plain text, one line per paragraph or list item; empty until it was read. */
  text: z.string().default(""),
  /** Where the ticket opens in the browser, as its tracker gave it. */
  url: z.string().nullable().default(null),
  /** What last went wrong reading or moving it, in the tracker's words. */
  problem: z.string().nullable().default(null),
  /** Why takeTicket did not make it the user's and in progress at the task's start; it outlasts every later read. */
  notTaken: z.string().nullable().default(null),
  readAt: z.number().nullable().default(null),
  /** The tickets it links to, both ways, and its parent, as last read; empty until it was read, and on a Trello card. */
  links: z.array(z.object({ key: z.string(), summary: z.string(), relation: z.string() })).default([]),
  /** Every comment under it, oldest first, as last read; empty until it was read. */
  comments: z.array(ticketCommentSchema).default([]),
  /** Every file or link added to it, as last read, each upload with the laptop's copy of it; empty until it was read. */
  attachments: z.array(ticketAttachmentSchema).default([]),
});
export type Ticket = z.infer<typeof ticketSchema>;

/**
 * The description the plugin last wrote on a change task's own card, where createTicket is set, as Trello read it
 * back after that write. It lives on the task, not on the ticket, as each read of the tickets rewrites them. problem:
 * why the latest write did not happen (a description the plugin did not write stays), or null.
 */
export const cardTextSchema = z.object({ key: z.string(), text: z.string(), problem: z.string().nullable().default(null) });
export type CardText = z.infer<typeof cardTextSchema>;

/** One item of the Steps checklist on a task's own card: a step's title, and whether the step is done. */
export const checkItemSchema = z.object({ name: z.string().min(1), done: z.boolean() });
export type CheckItem = z.infer<typeof checkItemSchema>;

/**
 * The Steps checklist the plugin last wrote on a change task's own card, as Trello read it back: the checklist's id
 * and its items. problem: why the latest write did not happen, or null.
 */
export const cardStepsSchema = z.object({ key: z.string(), checklist: z.string().nullable(), items: z.array(checkItemSchema), problem: z.string().nullable().default(null) });
export type CardSteps = z.infer<typeof cardStepsSchema>;

/** Why no ticket of a project with no tracker is read: the setting's matter, never the task's. */
export const NO_TRACKER = "This project names no tracker in the plugin's projects setting.";
