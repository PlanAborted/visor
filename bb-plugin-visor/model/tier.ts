import { z } from "zod";
import { line } from "./line.js";

// ── Tiers: the ceremony a task gets, computed from its stakes ───────────

export const tierLevelSchema = z.enum(["quick", "light", "medium", "heavy"]);
export type TierLevel = z.infer<typeof tierLevelSchema>;

/** The task's tier and why it holds. It only rises: only the user lowers one. */
export const tierSchema = z.object({ level: tierLevelSchema, why: z.string() });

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
