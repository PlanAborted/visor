import { z } from "zod";
import { frame } from "./artifact.js";
import { MAX_MEDIA, mediaSchema } from "./built.js";
import { line } from "./line.js";

// ── An answer task's answer ─────────────────────────────────────────────

/** A Markdown file in the thread's storage folder, by its path inside it. */
const storageMarkdown = z
  .string()
  .trim()
  .regex(/^[\w][\w./ -]*\.md$/i, "A Markdown file, by its path inside the thread's storage folder.")
  .refine((file) => !file.split("/").includes(".."), "A path inside the storage folder, with no '..'.");

/** A mockup page in the thread's storage folder, by its path inside it: the index.html that visual/page.mjs writes. */
const storageHtml = z
  .string()
  .trim()
  .regex(/^[\w][\w./ -]*\.html?$/i, "An HTML page, by its path inside the thread's storage folder.")
  .refine((file) => !file.split("/").includes(".."), "A path inside the storage folder, with no '..'.");

/** The most mockups an answer shows: each is a tab of the Answer sheet, and a row of tabs past 6 wraps on a phone. */
const MAX_MOCKUPS = 6;

/** The press on a waiting answer that builds its change, which makes its task a change task. */
export const BUILD_IT = "Build it";
/** The press on an agreed answer, whose task is closed: it starts a new change task that builds the change. */
export const BUILD_THIS = "Build this";

/** What an answer task found or drafted, for the user to agree with or reply to. */
export const answerSchema = z
  .object({
    /** The answer in one sentence: what was found, or what the draft is. */
    answer: line,
    /** Mockup pages of what the answer proposes, drawn first in the pane, one tab each. */
    mockups: z.array(z.object({ file: storageHtml, caption: line })).max(MAX_MOCKUPS).default([]),
    /** Screenshots and recordings that show what was found, drawn first in the pane under the mockups. */
    media: z.array(mediaSchema).max(MAX_MEDIA).default([]),
    /** Each done-when line of the agreed intent, by number, with whether it is met and its evidence. */
    doneWhen: z
      .array(z.object({ line: z.number().int().min(1).max(4), met: z.boolean(), proof: line }))
      .max(4)
      .default([]),
    /** Each finding, with the file, page, ticket or command it rests on. */
    findings: z
      .array(z.object({ text: line, source: z.string().trim().min(1) }))
      .max(8)
      .default([]),
    /** The draft or the full report, drawn whole in the pane. */
    document: storageMarkdown.nullable().default(null),
    /** What could not be read or settled. */
    unknowns: z.array(line).max(3).default([]),
    /** What was read to find it. */
    read: z.array(line).min(1).max(8),
    /** The change the answer leads to, in one line, which the Answer sheet offers to build; null when it leads to none. */
    change: line.nullable().default(null),
  })
  .refine((body) => body.findings.length > 0 || body.document !== null, "Give the findings, the document, or both: an answer holds what was found or drafted.");
export type Answer = z.infer<typeof answerSchema>;

export const answerArtifactSchema = z.object({
  kind: z.literal("answer"),
  ...frame,
  body: answerSchema,
  /** The thread of the change task a Build this press on the agreed answer started, which builds its change; null before. */
  buildThread: z.string().nullable().default(null),
});
export type AnswerArtifact = z.infer<typeof answerArtifactSchema>;

/** The research of an answer task that became a change task: its answer, read against its own goal and done-when lines, which the change replaces. */
export const replacedSchema = z.object({
  answer: answerArtifactSchema,
  intent: z.string().nullable(),
  done: z.array(z.string()),
});
export type Replaced = z.infer<typeof replacedSchema>;
