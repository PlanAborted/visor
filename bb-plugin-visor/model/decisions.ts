import { z } from "zod";
import { actorSchema } from "./records.js";
import { groundingId } from "./grounding.js";
import { line } from "./line.js";

// ── Decisions: a question for the user, never prose in the chat ──────────

/** The phases of a task's work, in order: a step back to one withdraws the waiting asks of every later one (read/withdraw.ts). */
export const askPhaseSchema = z.enum(["intent", "plan", "build", "evaluate", "land"]);
export type AskPhase = z.infer<typeof askPhaseSchema>;

export const optionSchema = z.object({ label: line, effect: line });

export const decisionSchema = z.object({
  id: z.string(),
  question: line,
  /** The question in plain words, drawn above it; null on a go card, whose command is the question, and on one asked before it. */
  plain: line.nullable().default(null),
  /** The first option is the recommended one. */
  options: z.array(optionSchema).min(2).max(3),
  /** Whether a revert undoes the choice; null when it changes no code. */
  reversible: z.boolean().nullable().default(null),
  /** waiting: in the Build tab. answered: the user or the chief answered it. withdrawn: the session took it back, and why says why. */
  status: z.enum(["waiting", "answered", "withdrawn"]),
  /** The ids of the grounding's facts, consumers or sources the question rests on; empty on a go card. */
  rests: z.array(groundingId).max(6).default([]),
  /** An earlier decision of the user the session found that may answer this one, by its id in the record. */
  precedent: z.string().nullable().default(null),
  /** Who answered: the user, or the chief in their place. */
  answeredBy: actorSchema.nullable().default(null),
  choice: z.number().int().min(0).nullable().default(null),
  note: z.string().nullable().default(null),
  /** The user's own words that answered it: their note on the card, their words in the thread, or their words to the chief that it passed on. */
  quote: z.string().nullable().default(null),
  /** Why the session withdrew it, or the step back that did: the user reads it in the Build tab. */
  why: z.string().nullable().default(null),
  /** The phase the task stood in when it was asked; null on a card asked before phases were stamped, which no step back withdraws. */
  phase: askPhaseSchema.nullable().default(null),
  askedAt: z.number(),
  answeredAt: z.number().nullable().default(null),
  /** A go card's exact command, which the user's press on Go runs in the thread's bb terminal. */
  command: z.string().nullable().default(null),
  /** The exact words a go card posts in the user's name, shown on the card; the command reads them from the file $GO_TEXT names. */
  text: z.string().nullable().default(null),
  /** The bb terminal the user's Go press ran the command in, for the session to read its end. */
  terminal: z.string().nullable().default(null),
  /**
   * The Go command's end the plugin told the session: its exit code, or "closed" for a terminal that closed with no
   * end line. A new Go writes null. A Go stored before the plugin followed its end reads "closed", as told: following
   * it after a restart would wake its session for a command that ended long before.
   */
  goEnd: z.union([z.number().int(), z.literal("closed")]).nullable().default("closed"),
  /** On a switch card (visor_switch), the change its first option makes the answer task into; null on every other card. */
  toChange: line.nullable().default(null),
});
export type Decision = z.infer<typeof decisionSchema>;
