import { z } from "zod";
import { line } from "./line.js";

// ── The brief: what a task is about, read in one press ──────────────────

/** A web address the user opens from the brief: the ticket, the epic, a Figma frame. */
const httpUrl = z.string().trim().regex(/^https?:\/\/\S+$/, "A web address: http or https, no spaces.").max(500);

/** A link the brief shows, with the few words that name it. */
export const briefLinkSchema = z.object({ label: line, url: httpUrl });

/** A ticket the task's ticket sits after or before, by its key and what it does. */
const neighbourSchema = z.object({ key: z.string().trim().regex(/^[A-Z][A-Z0-9]+-\d+$/, "A ticket key reads like ABC-123."), what: line });

/** What the session writes once, after it grounds the task, for the user to read before any question. */
export const briefInputSchema = z.object({
  /** The problem as the person at the end of the chain sees it, in plain words. */
  problem: line,
  /** What the task builds or finds, in plain words. */
  build: line,
  /** Where the work sits; each part null or empty when the task has none (no ticket, no epic, no screen). */
  where: z
    .object({
      epic: line.nullable().default(null),
      screen: z.object({ name: line, figma: httpUrl.nullable().default(null) }).nullable().default(null),
      before: z.array(neighbourSchema).max(4).default([]),
      after: z.array(neighbourSchema).max(4).default([]),
    })
    .default({ epic: null, screen: null, before: [], after: [] }),
  /** The words the questions use, each with a short meaning. */
  words: z.array(z.object({ word: line, meaning: line })).max(8).default([]),
  /** The ticket, the epic, the designs. */
  links: z.array(briefLinkSchema).max(6).default([]),
});
export type BriefInput = z.infer<typeof briefInputSchema>;

/** The brief as the task keeps it: its version, and why the last version was written again. */
export const briefSchema = briefInputSchema.extend({
  version: z.number().int().min(1),
  /** Why the brief was written again; null on its first version. */
  revision: z.string().nullable().default(null),
  at: z.number(),
});
export type Brief = z.infer<typeof briefSchema>;
