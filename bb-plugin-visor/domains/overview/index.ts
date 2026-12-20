// The overview domain: what the Overview page reads past the tasks, each part on its own, so a part that cannot be
// read is said in its tile while the others draw. The page's sums are read/overview.ts and read/faults.ts.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { warnAwake, type DoneTask, type MainHealth, type Overview, type OverviewPart, type OverviewSlot, type ProviderUsage, type Task } from "../../model/index.js";
import type { ProjectFlow } from "../../read/flow.js";

export interface OverviewDeps {
  /** Main's health per repo (the main health domain). */
  mains(): Promise<MainHealth[]>;
  /** Each slot's holder and waiters, by task (the ranks domain). */
  slots(): Promise<OverviewSlot[]>;
  /** Each project's flow over 14 days (the flow domain). */
  flow(): Promise<ProjectFlow[]>;
  readTask(threadId: string): Promise<Task | null>;
  /** Every task the plugin kept, open or closed, and the open ones (the tasks domain). */
  allThreads(): Promise<string[]>;
  openThreads(): Promise<string[]>;
}

/** How far back the timeline and Recently landed read: a week. */
const DAY_HOURS = 24;
const WEEK_DAYS = 7;

const HOUR_MS = 3_600_000;
const FIVE_HOURS = 5;
const WEEK_HOURS = WEEK_DAYS * DAY_HOURS;
export const WEEK_MS = WEEK_HOURS * HOUR_MS;
/** The window kinds bb names, as `bb settings usage --json` printed them on 2026-12-15, and the length of each. */
const WINDOW_LENGTH_MS: Record<string, number> = { "five-hour": FIVE_HOURS * HOUR_MS, weekly: WEEK_HOURS * HOUR_MS };

/** bb's usage read, parsed at the boundary: the SDK's type names no window kind, which bb sends. */
const usageReadSchema = z.record(
  z.string(),
  z.object({
    status: z.string(),
    planLabel: z.string().nullish(),
    windows: z
      .array(z.object({ label: z.string(), usedPercent: z.number(), resetsAt: z.string().nullish(), kind: z.string().nullish(), model: z.string().nullish() }))
      .default([]),
  }),
);

/** The providers' usage as the page reads it: a provider not installed here is left out. */
export function usageOf(read: unknown): ProviderUsage[] {
  return Object.entries(usageReadSchema.parse(read)).flatMap(([provider, each]) =>
    each.status === "not_installed"
      ? []
      : [
          {
            provider,
            status: each.status,
            plan: each.planLabel ?? null,
            windows: each.windows.map((window) => ({
              label: window.label,
              usedPercent: window.usedPercent,
              resetsAt: window.resetsAt ? Date.parse(window.resetsAt) : null,
              lengthMs: (window.kind && WINDOW_LENGTH_MS[window.kind]) || null,
              model: window.model ?? null,
            })),
          },
        ],
  );
}

export function createOverview(bb: BbPluginApi, deps: OverviewDeps) {
  /** A part read on its own: why it failed goes to the page, and to the log. */
  async function part<T>(what: string, read: () => Promise<T>): Promise<OverviewPart<T>> {
    try {
      return { ok: true, value: await read() };
    } catch (cause) {
      warnAwake(bb.log, `the overview's ${what} are not read`, cause);
      return { ok: false, why: cause instanceof Error ? cause.message : String(cause) };
    }
  }

  /**
   * The tasks that landed or closed in the last week. A task that landed counts by its phases; one that closed without
   * landing by its thread's archive, read only for a task closed now whose record moved in the week.
   */
  async function doneTasks(now: number): Promise<DoneTask[]> {
    const since = now - WEEK_MS;
    const open = new Set(await deps.openThreads());
    const done: DoneTask[] = [];
    for (const threadId of await deps.allThreads()) {
      const task = await deps.readTask(threadId);
      const last = task?.phases.at(-1);
      if (!task || !last || last.at < since) continue;
      const landed = [...task.phases].reverse().find((each) => each.phase === "landed");
      if (!(landed && landed.at >= since) && open.has(threadId)) continue;
      // A thread deleted from bb keeps its stored task, but no title or project to draw it by.
      const thread = await bb.sdk.threads.get({ threadId }).catch((cause) => {
        bb.log.warn(`${threadId} is left out of the overview's week: its thread could not be read: ${String(cause)}`);
        return null;
      });
      if (!thread) continue;
      const end = landed && landed.at >= since ? landed.at : thread.archivedAt;
      if (end == null || end < since) continue;
      done.push({
        threadId,
        title: thread.title ?? threadId,
        projectId: thread.projectId,
        phases: task.phases,
        ended: landed && landed.at >= since ? "landed" : "closed",
        end,
        how: task.landing === "main" ? "main" : "pulls",
        steps: task.steps.length,
      });
    }
    return done;
  }

  async function overview_get(): Promise<Overview> {
    const now = Date.now();
    const [mains, slots, usage, done, flow] = await Promise.all([
      part("main checks", deps.mains),
      part("slots", deps.slots),
      part("usage limits", async () => usageOf(await bb.sdk.system.usageLimits())),
      part("tasks of the week", () => doneTasks(now)),
      part("flow", deps.flow),
    ]);
    return { mains, slots, usage, done, flow };
  }

  return { handlers: { overview_get } };
}
