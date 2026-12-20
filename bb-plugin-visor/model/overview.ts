import { z } from "zod";
import { mainHealthSchema } from "./mainhealth.js";
import { slotRunSchema } from "./host-contract.js";
import { phaseSchema } from "./task.js";

// ── The Overview page ────────────────────────────────────────────────────

/** A part of the Overview that the server reads: what it read, or why it could not, so the tile says so. */
const partOf = <T extends z.ZodType>(value: T) => z.union([z.object({ ok: z.literal(true), value }), z.object({ ok: z.literal(false), why: z.string() })]);

/** A run on a heavy-suite slot, by the task that started it or whose folder it runs in, or none, and its readable name. */
export const overviewSlotSchema = slotRunSchema.omit({ folder: true, pid: true, rank: true, thread: true }).extend({ task: z.string().nullable(), folder: z.string(), name: z.string() });
export type OverviewSlot = z.infer<typeof overviewSlotSchema>;

/** One usage window of a provider: how much is used, when it resets, and how long it lasts when bb says. */
export const usageWindowSchema = z.object({
  label: z.string(),
  usedPercent: z.number(),
  resetsAt: z.number().nullable(),
  /** The window's length in ms; null when bb names no length the plugin knows. */
  lengthMs: z.number().nullable(),
  /** The model a per-model window counts. */
  model: z.string().nullable(),
});
export type UsageWindow = z.infer<typeof usageWindowSchema>;

/** One provider's usage, as bb reads it: ok with its windows, or why not (unauthenticated, expired, error). */
export const providerUsageSchema = z.object({
  provider: z.string(),
  status: z.string(),
  plan: z.string().nullable(),
  windows: z.array(usageWindowSchema),
});
export type ProviderUsage = z.infer<typeof providerUsageSchema>;

/** A task that landed or closed in the last 7 days, open or archived: the timeline draws its tape in its project's lanes. */
export const doneTaskSchema = z.object({
  threadId: z.string(),
  title: z.string(),
  projectId: z.string(),
  phases: z.array(phaseSchema),
  ended: z.enum(["landed", "closed"]),
  /** When it landed, or when its thread was archived without landing. */
  end: z.number(),
  /** How its work left the laptop: on main, or through pull requests. */
  how: z.enum(["main", "pulls"]),
  steps: z.number(),
});
export type DoneTask = z.infer<typeof doneTaskSchema>;

/** A project's flow over 14 days (read/flow.ts, ProjectFlow): its median start-to-landing time is the usual one. */
export const projectFlowSchema = z.object({ projectId: z.string(), tasks: z.number(), parts: z.record(z.string(), z.number()), median: z.number() });

/** What the Overview reads past what the app reads itself: main's health per repo, the slots, the usage, and the week. */
export const overviewSchema = z.object({
  mains: partOf(z.array(mainHealthSchema)),
  slots: partOf(z.array(overviewSlotSchema)),
  usage: partOf(z.array(providerUsageSchema)),
  done: partOf(z.array(doneTaskSchema)),
  flow: partOf(z.array(projectFlowSchema)),
});
export type Overview = z.infer<typeof overviewSchema>;
export type OverviewPart<T> = { ok: true; value: T } | { ok: false; why: string };
