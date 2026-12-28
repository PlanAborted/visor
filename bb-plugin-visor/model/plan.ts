import { z } from "zod";
import { frame } from "./artifact.js";
import { optionSchema } from "./decisions.js";
import { designSchema } from "./design.js";
import { line, repoName } from "./line.js";
import { approverSchema } from "./records.js";
import { splitPartSchema } from "./split.js";
import { plannedStepSchema } from "./steps.js";
import { rulesSchema } from "./rules.js";
import { erSchema, flowSchema, outlineSchema, statesSchema, structureSchema } from "./structure.js";
import { doubtSchema, stakesSchema, tierLevelSchema } from "./tier.js";

export const riskSchema = z.object({
  /** Whether a revert of the change undoes all of it. */
  reversible: z.boolean(),
  /** What a revert undoes, or what it leaves behind. */
  undo: line,
  /** Who and what the change reaches. */
  reach: line,
});

/** The most real-system changes a plan names: as many as its renames, a plan that reaches more is a heavier task. */
export const MAX_REAL_SYSTEMS = 4;

/** A change the work makes to what a real system holds (a budget, a transfer, a ticket, a deploy), and the step that proposes it for the user's Go, or why none does. */
export const realSystemSchema = z.object({
  /** The system, as the user names it: BakeBooks, FlourBank, the prod database. */
  system: line,
  /** What it holds after the change. */
  change: line,
  /** The plan's step that proposes the change on a visor_go card, by number; null when none does. */
  step: z.number().int().min(1).nullable().default(null),
  /** Why no step proposes it; null when one does. */
  why: line.nullable().default(null),
});
export type RealSystem = z.infer<typeof realSystemSchema>;

export const planSchema = z.object({
  /** What is true for the product's user when the work is done. */
  intent: line,
  /** What the plan is for, as the words that complete "Approve the plan to ...?"; null on a plan that gives none. */
  purpose: line.nullable().default(null),
  /** Facts that hold today, each with where it was read. */
  /** Empty only on a light plan. */
  context: z
    .array(z.object({ text: line, source: z.string().trim().nullable().default(null) }))
    .max(4)
    .default([]),
  /** Empty only on a light plan. */
  approach: z
    .array(z.object({ text: line, repo: repoName.nullable().default(null) }))
    .max(5)
    .default([]),
  /** A stored plan's How it flows, as Mermaid source: a new plan gives flow, and its tool takes no diagram. */
  diagram: z.string().nullable().default(null),
  /** How it flows: the messages between the parts its C4 diagrams and outline name. */
  flow: flowSchema.nullable().default(null),
  /** A business rule with cases that end differently, as a decision table: each case serves a done-when line. */
  rules: rulesSchema.nullable().default(null),
  /** The states of each ER field of a closed set the work adds or changes, and the events between them. */
  states: statesSchema,
  /** C4 diagrams of what the work changes, drawn under the Approve decision. */
  structure: structureSchema,
  /** The outline of the code units the work changes, drawn under the C4 diagrams. */
  outline: outlineSchema.nullable().default(null),
  /** Whether the work changes stored data: a schema, a migration, a backfill. Null on a plan proposed before the rule. */
  changesData: z.boolean().nullable().default(null),
  /** An ER diagram of the data change, required when the work changes stored data. */
  er: erSchema.nullable().default(null),
  /** Choices that are the user's. The first option is the recommended one. */
  decisions: z
    .array(
      z.object({
        /** The question in plain words, drawn above it; null on a plan proposed before it. */
        plain: line.nullable().default(null),
        question: line,
        /** Why the first option is the recommended one, in a few words; null on a plan proposed before it. */
        reason: line.nullable().default(null),
        options: z.array(optionSchema).min(2).max(3),
      }),
    )
    .max(3)
    .default([]),
  steps: z.array(plannedStepSchema).min(1),
  /** Who builds what, on the plan of a swarm's lead alone; empty on any other plan. */
  split: z.array(splitPartSchema).default([]),
  risk: riskSchema.extend({
    unverified: z.array(line).max(3).default([]),
  }),
  notDoing: z.array(line).max(3).default([]),
  /** Each name a user or an agent sees that the work moves or renames, with the files that keep it and why. */
  renames: z
    .array(
      z.object({
        /** The old name, as the repos spell it; searched without case. */
        name: z.string().trim().min(2).max(80),
        /** Files that keep the old name, each by its path or a folder ending in a slash, with why it stays. */
        left: z.array(z.object({ path: z.string().trim().min(1).max(200), why: line })).max(8).default([]),
      }),
    )
    .max(4)
    .default([]),
  /** Each change the work makes to what a real system holds; a stored plan proposed before the rule holds none. */
  realSystems: z.array(realSystemSchema).max(MAX_REAL_SYSTEMS).default([]),
  /** Null on a plan proposed before tiers; the tool that proposes one requires it. */
  stakes: stakesSchema.nullable().default(null),
  /** How the work was shaped, on a large or repeated one (read/design.ts); null on any other plan. */
  design: designSchema.nullable().default(null),
  /** The claims of a heavy plan or a swarm's split, doubted before the user sees them. */
  doubts: z.array(doubtSchema).max(8).default([]),
});
export type Plan = z.infer<typeof planSchema>;

export const planArtifactSchema = z.object({
  kind: z.literal("plan"),
  ...frame,
  /** Who let it proceed: the user's press, the chief under their Automatic switch, a part's lead, or the plugin, when nothing in it was the user's. */
  by: approverSchema.default("user"),
  body: planSchema,
  /** The tier the plan was proposed at: a task that rises above it needs the plan again. Null on a plan from before the rule. */
  tier: tierLevelSchema.nullable().default(null),
  /** The option taken for each decision, by index. */
  choices: z.array(z.number().int().min(0)).default([]),
  /** The option the user took for each decision of an earlier version that this one still holds, by index; null where they took none. The sheet starts from it. */
  taken: z.array(z.number().int().min(0).nullable()).default([]),
  /** Each change of the plan after it was approved, with why, oldest first. */
  revisions: z.array(z.object({ version: z.number().int(), why: z.string(), at: z.number() })).default([]),
  /** The plan the user last decided, with what they said: this one is read against it. Null on a first plan. */
  before: z.object({ version: z.number().int(), note: z.string().nullable(), body: planSchema }).nullable().default(null),
});
export type PlanArtifact = z.infer<typeof planArtifactSchema>;
