import { z } from "zod";
import { actorSchema } from "./records.js";
import { groundingId } from "./grounding.js";
import { line, MAX_DONE_LINES } from "./line.js";
import { triedSchema, whyNotSchema } from "./tried.js";

// ── The interview: what the user means, found before the task is sized ───

/** A branch id: a short slug the session gives, such as who-reads-it. */
const branchId = z.string().trim().regex(/^[a-z0-9][a-z0-9-]{0,39}$/, "A branch id is a short slug: lower-case letters, digits and hyphens.");

/** At most this many grounding ids a question, or one of its answers, rests on: the pane draws each under it. */
export const MAX_RESTS = 6;

/** One row of what a question's answer changes: the answer, and its effect. */
export const changeRowSchema = z.object({
  answer: line,
  effect: line,
  /** The ids, among its question's rests, of what this answer shows (a mock of it): the pane draws each beside it. */
  rests: z.array(groundingId).max(MAX_RESTS).default([]),
  /** Whether this answer is the session's take: the pane marks it, and at most one row of a question is. */
  isTake: z.boolean().default(false),
});
export type ChangeRow = z.infer<typeof changeRowSchema>;

/** At most this many answers to compare: a two-column table stays readable on a phone. Decisions offer at most 3 options. */
export const MAX_CHANGE_ROWS = 4;
/** At least this many: a question with one outcome asks nothing. */
export const MIN_CHANGE_ROWS = 2;

/** One decision of the design tree, as a session maps it. */
export const mappedBranchSchema = z.object({
  id: branchId,
  /** A few words that name the decision, as a list shows it. Null on a branch mapped before titles. */
  title: line.nullable().default(null),
  /** The question in plain words, as a reader who knows nothing of the code reads it, drawn above it. Null on a session's own branch, and on one mapped before it. */
  plain: line.nullable().default(null),
  /** The question, in one line. The thread may say more. */
  question: line,
  /** What the answer decides: why the session asks. Null on a branch mapped before it. */
  why: line.nullable().default(null),
  /**
   * What each answer changes for the product's users or the teams building on it, one row per answer. A sentence on a
   * branch mapped before the rows. Null on a session's own branch, and on one mapped before it.
   */
  changes: z.union([z.array(changeRowSchema).max(MAX_CHANGE_ROWS), line]).nullable().default(null),
  /** The answer the session recommends: a yes accepts it. */
  take: line,
  /** The branches that must be settled before this one can be asked. */
  dependsOn: z.array(branchId).max(8).default([]),
  /** The ids of the grounding's facts, consumers or sources a question of the user's rests on; the pane draws them under it. */
  rests: z.array(groundingId).max(MAX_RESTS).default([]),
  /** On a question of the user's, the earlier decision they must know of to answer it, by its id in the record; null when none matters. */
  precedent: z.string().trim().min(1).nullable().default(null),
  /** user: a decision, put to the user. session: a fact the session finds in the code, never asked. */
  whose: z.enum(["user", "session"]).default("user"),
  /** On a question that proposes asking a person: what the session tried to settle the fact itself (read/tried.ts). */
  tried: triedSchema,
  /** Why those tries cannot settle it, or why it asks no fact. */
  whyNot: whyNotSchema,
});
export type MappedBranch = z.infer<typeof mappedBranchSchema>;

export const branchSchema = mappedBranchSchema.extend({
  /** open: not settled yet. answered: the user answered it. settled: the code answered it. dropped: the session took it out, and why is the answer. */
  state: z.enum(["open", "answered", "settled", "dropped"]).default("open"),
  /** The user's answer in their own words, the fact with where it was read, or why the question was dropped. */
  answer: z.string().nullable().default(null),
  /** When the session wrote this question: what the user typed in the thread after it can answer it. */
  at: z.number().default(0),
  /** When the session last wrote or kept its take: a take is stale once a prerequisite was settled after it. */
  takeAt: z.number().nullable().default(null),
  /** When it was answered, settled or dropped. */
  settledAt: z.number().nullable().default(null),
  /** Who answered it: the user, or the chief in their place under their Automatic switch. */
  answeredBy: actorSchema.nullable().default(null),
});
export type Branch = z.infer<typeof branchSchema>;

/** The most branches a task's tree holds: a larger one is split into tasks, each grilled on its own. */
export const MAX_BRANCHES = 40;

/** The fewest words a criterion's quote holds: fewer match by chance, and empty lines of the ticket around them. */
export const QUOTE_WORDS = 3;

/** One acceptance criterion as the session restates it in the ask, tied to the ticket sentence it comes from. */
export const criterionSchema = z.object({
  /** The criterion in the session's words. */
  line: line,
  /** The ticket it comes from. */
  key: z.string().trim().min(1),
  quote: z.string().trim().min(2).describe(`The ticket's own words it restates, as the ticket holds them: at least ${QUOTE_WORDS} words.`),
  /** The fields or things it asks for, such as name, price and tax. */
  terms: z.array(z.string().trim().min(1)).max(12).default([]),
});
export type Criterion = z.infer<typeof criterionSchema>;

/** The intent as the session states it back. */
export const understandingSchema = z.object({
  /** What is true for the user when the work is done. Every pane opens on it. */
  purpose: line,
  /** How the user judges it done. */
  done: z.array(line).min(1).max(MAX_DONE_LINES),
  /** What the user does not want. */
  notWanted: z.array(line).max(4).default([]),
  /** Who and what else it touches. */
  touches: z.array(line).max(4).default([]),
});
export type Understanding = z.infer<typeof understandingSchema>;

// ── The brainstorm: what the user wants, found from their reactions to drawn possibilities ──

/** What the user said of a scene with a press. On a small idea, `more` asks Claude to draw it. */
export const Reaction = { none: "none", more: "more", mix: "mix", not: "not" } as const;
export type Reaction = (typeof Reaction)[keyof typeof Reaction];
export const reactionSchema = z.enum(Reaction);

/** The fewest and the most scenes of a round: with one there is nothing to compare, and past six a phone's page is too long to say it all once. */
export const MIN_SCENES = 2;
export const MAX_SCENES = 6;
/** The most small ideas under a round's scenes: one line each. */
export const MAX_IDEAS = 8;

/** How a line of the draft stands: what the user wants, what they ruled out, and what nothing they said settles yet. */
export const DraftState = { wanted: "wanted", ruledOut: "ruledOut", open: "open" } as const;
export type DraftState = (typeof DraftState)[keyof typeof DraftState];
/** The most lines each state of the draft holds: what is wanted becomes the requirements the user agrees. */
export const MAX_DRAFT_LINES = MAX_DONE_LINES;

/** One line of the draft, with what of the user's it comes from. */
export const draftLineSchema = z.object({
  state: z.enum(DraftState),
  text: line,
  /** The scene or the small idea whose reaction it comes from, by name. */
  scene: line.nullable().default(null),
  /** The user's own words it comes from, exactly as they wrote them. */
  quote: line.nullable().default(null),
});
export type DraftLine = z.infer<typeof draftLineSchema>;

/** What the user wants so far, as the session reads it from their reactions. It becomes the intent once they agree it. */
export const intentDraftSchema = z.object({
  /** In one sentence, what they want: what the scenes they liked share. */
  purpose: line,
  lines: z.array(draftLineSchema).min(1).max(MAX_DRAFT_LINES * Object.keys(DraftState).length),
});
export type IntentDraft = z.infer<typeof intentDraftSchema>;

/** One drawn possibility, as the session shows it. */
export const shownSceneSchema = z.object({
  /** A name the user can say back; no two of a round share one. */
  name: line,
  /** A real moment: who, when, what happens. */
  moment: line,
  /** The absolute path of its picture on the thread's machine. */
  picture: z.string().trim().regex(/^\/.+\.(png|jpe?g|gif|webp)$/i, "A scene's picture is the absolute path of an image file: png, jpg, gif or webp."),
  /** What it makes possible. */
  possible: line,
  /** Why it could fail. */
  couldFail: line,
});
/** A possibility in one line, with no picture yet. */
export const shownIdeaSchema = shownSceneSchema.pick({ name: true, moment: true });

/** A scene as the record keeps it: a small idea holds no picture, and nothing it makes possible yet. */
export const sceneSchema = z.object({
  name: line,
  moment: line,
  picture: z.string().nullable().default(null),
  possible: line.nullable().default(null),
  couldFail: line.nullable().default(null),
  reaction: reactionSchema.default(Reaction.none),
});
export type Scene = z.infer<typeof sceneSchema>;

/** A few scenes shown together, which the user reacts to at once. */
export const shownRoundSchema = z.object({
  title: line,
  /** One line under the title: what the scenes come from. */
  why: line.nullable().default(null),
  scenes: z.array(shownSceneSchema).min(MIN_SCENES).max(MAX_SCENES),
  ideas: z.array(shownIdeaSchema).max(MAX_IDEAS).default([]),
});
export type ShownRound = z.infer<typeof shownRoundSchema>;

export const roundSchema = z.object({
  title: line,
  why: line.nullable().default(null),
  /** Empty on a round that shows the draft alone. */
  scenes: z.array(sceneSchema),
  /** What the user wants so far, shown under the scenes from round two on. */
  draft: intentDraftSchema.nullable().default(null),
  shownAt: z.number(),
  /** The user's own words on the whole round; null when they only pressed. */
  words: z.string().nullable().default(null),
  /** When the user reacted; null while the round waits on them. */
  reactedAt: z.number().nullable().default(null),
  /** Whether what they said was the yes to its draft, which became the intent. */
  agreed: z.boolean().default(false),
});
export type Round = z.infer<typeof roundSchema>;

export const brainstormSchema = z.object({
  rounds: z.array(roundSchema).default([]),
  /** When the user agreed what they want, which ends it: a question of meaning that opens later is the interview's. Null while it runs. */
  endedAt: z.number().nullable().default(null),
});
export type Brainstorm = z.infer<typeof brainstormSchema>;

export const interviewSchema = z.object({
  /** The ask as the user or the ticket wrote it, word for word. */
  ask: z.string(),
  /** The ask is clear: two careful readers would build the same thing. It holds no branch. */
  asStated: z.boolean().default(false),
  branches: z.array(branchSchema).default([]),
  /** The ticket's acceptance criteria as the session restates them, each with the ticket sentence it comes from. */
  criteria: z.array(criterionSchema).default([]),
  /** When the ask or the tree last changed: an understanding written before it is out of date, and so is a yes to it. */
  changedAt: z.number().default(0),
  /** The intent as the session writes it back, written again after the last answer: one written before stands for nothing. */
  understanding: understandingSchema.nullable().default(null),
  /** When the understanding was last written. */
  statedAt: z.number().nullable().default(null),
  /** The user's yes to the understanding: their own words, or their press on the Intent sheet. */
  agreed: z.object({ quote: z.string(), at: z.number() }).nullable().default(null),
  /** The rounds of scenes that find the intent in place of questions; null on a task that runs none. */
  brainstorm: brainstormSchema.nullable().default(null),
});
export type Interview = z.infer<typeof interviewSchema>;
