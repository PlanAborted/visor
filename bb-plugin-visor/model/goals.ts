// A project's goal: the phase it is in now, which the chief ranks work against.
import { z } from "zod";

/**
 * What a project is for in its current phase. `purpose`, `measure` and `endSign` are the user's words, and `setAt` is
 * when they were last set. `limit` is what holds the goal back today, and `owner` the open task that removes it: the
 * chief sets both from its read of the work. `endAskedAt` is when the chief asked the user whether the end sign shows.
 */
export const goalSchema = z.object({
  purpose: z.string().min(1),
  measure: z.string().min(1),
  endSign: z.string().min(1),
  setAt: z.number().int(),
  quote: z.string().min(1),
  limit: z.string().min(1).nullable().default(null),
  owner: z.string().nullable().default(null),
  endAskedAt: z.number().int().nullable().default(null),
});
export type Goal = z.infer<typeof goalSchema>;
