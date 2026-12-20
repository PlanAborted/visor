import { z } from "zod";
import { line } from "./line.js";

// ── The grounding: what the brief and the questions rest on ─────────────
//
// Before the brief, the session maps who uses the task's outcome, opens each
// one's source of truth, and finds how it works today end to end. The plugin
// checks what it can of that record (every source is real, every linked
// ticket is accounted for) and refuses the brief without it.

/** A short id a consumer, a fact or a question names a source or a fact by. */
export const groundingId = z.string().trim().regex(/^[a-z][a-z0-9-]{0,39}$/, "An id is a short slug: lower-case letters, digits and hyphens.");

/** What the session opened: a ticket by its key, a file by its absolute path, a page by its address with a screenshot of it. */
export const sourceKindSchema = z.enum(["ticket", "file", "page"]);
export type SourceKind = z.infer<typeof sourceKindSchema>;

/** What a file source's ref is, as its field states it and its refusal names it. */
const FILE_REF = "a file's or a folder's absolute path on the thread's machine";
/** What a page source's image is, as its field states it and its refusal names it. */
const SCREENSHOT = "the absolute path of a screenshot of the page as the session saw it";

export const groundingSourceSchema = z
  .object({
    id: groundingId,
    kind: sourceKindSchema,
    ref: z.string().trim().min(1).max(500).describe(`A ticket's key (ABC-123), ${FILE_REF}, or a page's web address.`),
    image: z
      .string()
      .trim()
      .min(1)
      .max(500)
      .nullable()
      .default(null)
      .describe(`Its image is ${SCREENSHOT}; a page needs one, a ticket or a file has none.`),
    /** What the source shows, in the session's words. */
    seen: line,
  })
  .refine((source) => (source.kind === "page") === (source.image !== null), {
    message: `A page source gives image, ${SCREENSHOT}; a ticket or a file source gives none.`,
    path: ["image"],
  })
  .refine((source) => source.kind !== "file" || source.ref.startsWith("/"), { message: `A file source's ref is ${FILE_REF}.`, path: ["ref"] })
  .refine((source) => source.kind !== "ticket" || /^[A-Z][A-Z0-9]+-\d+$/.test(source.ref), { message: "A ticket source's ref is its key, as ABC-123." })
  .refine((source) => source.kind !== "page" || /^https?:\/\/\S+$/.test(source.ref), { message: "A page source's ref is its web address." })
  .refine((source) => source.image === null || source.image.startsWith("/"), { message: `A page source's image is ${SCREENSHOT}.`, path: ["image"] });
export type GroundingSource = z.infer<typeof groundingSourceSchema>;

const cites = z.array(groundingId).min(1).max(8);

/** Who or what uses the task's outcome: an app, a screen, a partner, a person, another ticket. */
export const consumerSchema = z.object({ id: groundingId, who: line, via: line, sources: cites });
/** One fact of how it works today, end to end. */
export const factSchema = z.object({ id: groundingId, text: line, sources: cites });

export const groundingInputSchema = z.object({
  sources: z.array(groundingSourceSchema).min(1).max(20),
  consumers: z.array(consumerSchema).min(1).max(8),
  facts: z.array(factSchema).min(1).max(20),
  /** The person at the end of the chain: what they see or get today, and after the task. */
  end: z.object({ who: line, today: line, after: line, sources: cites }),
  /** A ticket linked to the task's own that uses none of its outcome, with why. */
  dismissed: z.array(z.object({ key: z.string().trim().regex(/^[A-Z][A-Z0-9]+-\d+$/, "A ticket key reads like ABC-123."), why: line })).max(12).default([]),
});
export type GroundingInput = z.infer<typeof groundingInputSchema>;

export const groundingSchema = groundingInputSchema.extend({ at: z.number() });
export type Grounding = z.infer<typeof groundingSchema>;
