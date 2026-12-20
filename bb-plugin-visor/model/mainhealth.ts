import { z } from "zod";

// ── Main's health ────────────────────────────────────────────────────────

/** An open task's last commit, run through its repo's main check while main fails. */
export const mainFixSchema = z.object({ threadId: z.string(), commit: z.string(), passed: z.boolean() });
export type MainFix = z.infer<typeof mainFixSchema>;

/** What the main check of one repo last said of main's head, and while it fails, of each open task's last commit. */
export const mainHealthSchema = z.object({
  checkout: z.string(),
  name: z.string(),
  commit: z.string(),
  passed: z.boolean(),
  /** The check's last output lines, so the chief reads why main fails. */
  output: z.string(),
  at: z.number(),
  /** The open tasks in this repo when it was read. */
  tasks: z.array(z.string()).default([]),
  fixes: z.array(mainFixSchema).default([]),
});
export type MainHealth = z.infer<typeof mainHealthSchema>;
