import { z } from "zod";
import { line } from "./line.js";

// ── Tiers: the ceremony a task gets, computed from its stakes ───────────

export const tierLevelSchema = z.enum(["quick", "light", "medium", "heavy"]);
export type TierLevel = z.infer<typeof tierLevelSchema>;

/** The task's tier and why it holds. It only rises: only the user lowers one. */
export const tierSchema = z.object({ level: tierLevelSchema, why: z.string() });

/**
 * How a source reaches its reader. start: Claude Code loads it when the
 * session starts. later: Claude Code loads it when the session reads a file it
 * covers. handed: the visor plugin hands it whole. pointer: the plugin names it,
 * and the reader reads it when its moment comes. skill: a file of the work
 * skill, read when its stage starts. agent: a helper agent's own instructions.
 */
export const sourceHowSchema = z.enum(["start", "later", "handed", "pointer", "skill", "agent"]);
export const sourceSchema = z.object({ path: z.string(), how: sourceHowSchema, when: z.string().nullable() });
export type Source = z.infer<typeof sourceSchema>;
/** What a task's session receives, and each helper agent its tier spawns, as the plugin works it out from the rules that hand each source. */
export const sourcesSchema = z.object({
  /** The machine the files are on, for the pane to open them. */
  hostId: z.string(),
  session: z.array(sourceSchema),
  /** Each helper agent also loads the session's start files. */
  agents: z.array(z.object({ name: z.string(), when: z.string().nullable(), reads: z.array(sourceSchema) })),
});
export type Sources = z.infer<typeof sourcesSchema>;
export type Tier = z.infer<typeof tierSchema>;

/** What a session declares about a task's stakes when it sizes it. */
export const stakesSchema = z.object({
  /** The whole approach is undecided: data model, contract, sequencing or rollout. */
  approachOpen: z.boolean(),
  /** A mistake reaches every client, partners, or money. */
  wideReach: z.boolean(),
  /** The ask or the intent names the exact change, and the session worked out the edit before it plans. */
  named: z.boolean().default(false),
});
export type Stakes = z.infer<typeof stakesSchema>;

/** One claim of a heavy plan, as an agent without the session's reasoning judged it. */
export const doubtSchema = z.object({ claim: line, holds: z.boolean(), reason: line });
