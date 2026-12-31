import { z } from "zod";
import { decisionSchema, MAX_OPTIONS, MIN_OPTIONS, optionSchema } from "./decisions.js";
import { line } from "./line.js";

/** Why an item the user took back waits on them, and is no longer the chief's to take. */
export const TAKEN_BACK = "You took it back";
/** The same words as the record kept them before 24 December 2026: read as today's, so what was taken back stays the user's. */
const OLD_TAKEN_BACK = "You took back the chief's decision";

/** Something of a task the chief brought to the user, with what it would have chosen. */
export const broughtSchema = z.object({
  threadId: z.string(),
  /** The item, as itemOf names it: question:<id>, plan:<version>, move:<text>. */
  item: z.string(),
  /** What the chief would choose, said before the user answers. Kept out of the pane until then. */
  guess: z.string().nullable().default(null),
  /** Why this one is the user's, in one line. */
  why: z.string().transform((why) => (why === OLD_TAKEN_BACK ? TAKEN_BACK : why)),
  at: z.number(),
  /** Whether the user's Automatic switch was On when it was brought; absent on an entry kept before this was. */
  automatic: z.boolean().optional(),
});
export type Brought = z.infer<typeof broughtSchema>;
/** The chief's name on what it puts to the user: its notification, its row, and its card's record, which carries no task. */
export const CHIEF_NAME = "The chief";
/** A question of the chief's own to the user (visor_chief_ask): the fields of a task's question that a card with no task holds. */
export const chiefAskSchema = decisionSchema.pick({
  id: true, question: true, short: true, whyNow: true, reason: true, reversible: true, status: true, choice: true, note: true, why: true, askedAt: true, answeredAt: true,
}).extend({
  short: line,
  options: z.array(optionSchema).min(MIN_OPTIONS).max(MAX_OPTIONS),
  /** Whether the chief was told of the answer: one it was not is listed to it until it is. */
  told: z.boolean().default(false),
});
export type ChiefAsk = z.infer<typeof chiefAskSchema>;
/** How a session the plugin starts runs: Full Access, or auto mode, whose checker reads the user's go. */
export const permissionModeSchema = z.enum(["full", "auto"]);
export type PermissionMode = z.infer<typeof permissionModeSchema>;
/** Where the hand-over of an item stands: the chief was not told of it yet, whoever takes it was, or bb did not take the notice, so the item is the user's. */
export const HandOver = { waits: "waits", told: "told", unsent: "unsent" } as const;
export type HandOver = (typeof HandOver)[keyof typeof HandOver];
/** The item of a task that is with the chief, or of a swarm's part that is with its lead, by its key. */
export const handedSchema = z.object({ item: z.string(), state: z.enum(HandOver) });
export type Handed = z.infer<typeof handedSchema>;
export const chiefStateSchema = z.object({
  threadId: z.string().nullable(),
  brought: z.array(broughtSchema),
  /** The chief's own cards: each one that waits on the user, and the last ones settled. */
  asks: z.array(chiefAskSchema).default([]),
  /** What the chief kept of the user's words for after its context reset. */
  carry: z.array(z.string()).default([]),
  /** The move the plugin already sent each task's session on, by thread. Once the session stops on it again, the chief steers it or brings it. */
  sent: z.record(z.string(), z.string()).default({}),
  /** What was last handed to the chief, or to a part's lead, by the task's thread. An item with no hand-over is on neither: it is the user's, or waits for the part's lead. */
  handed: z.record(z.string(), handedSchema).default({}),
  /**
   * The user's attention switch. Off: the chief brings the user their decisions. On: the chief
   * takes every decision a revert undoes in their place, on its own children, and the Accept that
   * lands on main, which a project's land command may push; a Go, an open, a post, a push and a
   * merge stay theirs.
   */
  automatic: z.boolean().default(false),
  /** The folders in crunch mode, on the user's word: their reports and landings run no check (the projects setting). */
  crunch: z.array(z.string()).default([]),
});
export type ChiefState = z.infer<typeof chiefStateSchema>;
