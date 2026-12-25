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

/** A window as a look read it: its length and reset name it, never the account. Those of `accounts` accounts that reset together are one, with the points of all. */
export const limitWindowSchema = z.object({ lengthMs: z.number(), resetsAt: z.number(), accounts: z.number(), usedPercent: z.number() });
export type LimitWindow = z.infer<typeof limitWindowSchema>;
/** Every open window of the accounts, read at one time. */
export interface LimitReading {
  at: number;
  windows: LimitWindow[];
}

export const tokenUseSchema = z.object({
  tokens: z.number(),
  /** An estimate of its share of one account's limit, in percent; null while too little is known to make one. */
  fiveHour: z.number().nullable(),
  week: z.number().nullable(),
  /** The share of a five-hour limit it used in the last half hour, in percent; null as fiveHour. */
  lately: z.number().nullable(),
});
export type TokenUse = z.infer<typeof tokenUseSchema>;
