import { z } from "zod";

// ── The priority ─────────────────────────────────────────────────────────

/** A task's priority, first level first: a task nobody set is normal. */
export const PRIORITY = { urgent: "urgent", normal: "normal", later: "later" } as const;
export const prioritySchema = z.enum([PRIORITY.urgent, PRIORITY.normal, PRIORITY.later]);
export type Priority = z.infer<typeof prioritySchema>;
/** Each level in words, as the user reads it. */
export const PRIORITY_LABEL: Record<Priority, string> = { urgent: "Urgent", normal: "Normal", later: "Later" };
/** The levels in the order they serve, first level first. */
export const PRIORITIES: readonly Priority[] = prioritySchema.options;

/** One choice of the user's: their latest choice for a task is the one that counts. */
export const userPrioritySchema = z.object({ threadId: z.string(), level: prioritySchema, at: z.number() });
export type UserPriority = z.infer<typeof userPrioritySchema>;

/**
 * How a task fits a project's goal, best first: it removes what limits the goal today, it serves the goal, no goal
 * applies to it, or it is off the goal.
 */
export const GOAL_FIT = { limit: "limit", goal: "goal", none: "none", off: "off" } as const;
export const goalFitSchema = z.enum([GOAL_FIT.limit, GOAL_FIT.goal, GOAL_FIT.none, GOAL_FIT.off]);
export type GoalFit = z.infer<typeof goalFitSchema>;

/** The chief's read of a task against the goals: the project whose goal it serves (null for none) and its fit. */
export const fitTagSchema = z.object({ serves: z.string().nullable(), fit: goalFitSchema });
export type FitTag = z.infer<typeof fitTagSchema>;

/** What the plugin keeps: the user's levels, which win, then the chief's, and the chief's goal fit of each task. */
export const prioritiesSchema = z.object({
  user: z.array(userPrioritySchema).default([]),
  chief: z.array(z.object({ threadId: z.string(), level: prioritySchema })).default([]),
  fits: z.record(z.string(), fitTagSchema).default({}),
});
export type Priorities = z.infer<typeof prioritiesSchema>;

/**
 * The rule that set a task's level, the first that applies: the user chose it, another open task waits on it so it is
 * urgent, the chief set it, or no one did and it is normal.
 */
export const RANK_RULE = { blocks: "blocks", user: "user", chief: "chief", default: "default" } as const;
export const rankRuleSchema = z.enum([RANK_RULE.blocks, RANK_RULE.user, RANK_RULE.chief, RANK_RULE.default]);
export type RankRule = z.infer<typeof rankRuleSchema>;

/**
 * A task's level and its place in the one order of open tasks, 1 first, which the test slots, the landing queue and
 * the session cap serve by. blocks names a task that waits on it, for the blocks rule.
 */
export const rankedSchema = z.object({
  threadId: z.string(),
  rank: z.number().int().min(1),
  level: prioritySchema,
  rule: rankRuleSchema,
  blocks: z.string().nullable(),
});
export type Ranked = z.infer<typeof rankedSchema>;

/**
 * A task's wait for a heavy-suite slot (bin/heavy-suite): since when it waits, in epoch ms, and who holds the slot,
 * as the sidebar names it: the holding task's name, or the folder of a run no task holds.
 */
export const taskSlotWaitSchema = z.object({ threadId: z.string(), since: z.number().int(), holder: z.string() });
export type TaskSlotWait = z.infer<typeof taskSlotWaitSchema>;
