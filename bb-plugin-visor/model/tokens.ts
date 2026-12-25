import { z } from "zod";

// ── The tokens the work uses ─────────────────────────────────────────────

/** One reply of Claude, as its transcript gives what it used. Input leaves out what the cache wrote or read. */
export const tokenReplySchema = z.object({
  id: z.string(),
  /** Claude Code's session: a subagent's reply gives the session that started it. */
  session: z.string(),
  at: z.number(),
  model: z.string(),
  input: z.number(),
  /** Written to the cache for 5 minutes, and for an hour. */
  write5m: z.number(),
  write1h: z.number(),
  cachedRead: z.number(),
  output: z.number(),
});
export type TokenReply = z.infer<typeof tokenReplySchema>;
