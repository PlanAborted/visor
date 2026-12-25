import { z } from "zod";

// ── The usage of the accounts the work runs on ───────────────────────────

/** One usage window of an account: how much is used, when it resets, and how long it lasts when bb says. */
export const usageWindowSchema = z.object({
  label: z.string(),
  /** 100 or more is spent. For a pool account the pool says which window is, as its percent is rounded. */
  usedPercent: z.number(),
  resetsAt: z.number().nullable(),
  /** The window's length in ms; null when bb names no length the plugin knows. */
  lengthMs: z.number().nullable(),
  /** The model a per-model window counts. */
  model: z.string().nullable(),
});
export type UsageWindow = z.infer<typeof usageWindowSchema>;

/** How an account's usage stands: read, signed out, not read for another reason, or turned off in the pool. */
export const AccountState = { ok: "ok", signedOut: "signed-out", unread: "unread", off: "off" } as const;

export const usageAccountSchema = z.object({
  id: z.string(),
  provider: z.string(),
  /** A pool account's name; null for the machine's own login, which its provider names. */
  name: z.string().nullable(),
  plan: z.string().nullable(),
  state: z.enum(AccountState),
  /** Why it is unread, in its source's words. */
  why: z.string().nullable(),
  /** When its windows were measured; null when they never were. */
  readAt: z.number().nullable(),
  windows: z.array(usageWindowSchema),
  /** Whether the work can run on it: a stop counts only the accounts that serve. */
  serves: z.boolean(),
  /** Whether the pool starts new work on it. */
  active: z.boolean(),
  /** Set while the pool says its provider refuses it, which no window need show: until when, null when it does not say. */
  refused: z.object({ until: z.number().nullable() }).nullable(),
  /** Whether it goes on past a spent window, on extra usage. */
  extra: z.boolean(),
});
export type UsageAccount = z.infer<typeof usageAccountSchema>;

/** Every account's usage, and each source that did not answer, with why. */
export const usageSchema = z.object({ accounts: z.array(usageAccountSchema), failed: z.array(z.object({ source: z.string(), why: z.string() })) });
export type Usage = z.infer<typeof usageSchema>;
