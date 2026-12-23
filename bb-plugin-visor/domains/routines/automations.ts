// What bb's automations plugin answers of the laptop's routines: each routine with its schedule, and its runs, newest
// first. Only the fields the routines domain reads are named; bb may add others.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { AUTOMATIONS_PLUGIN } from "../../read/sidebar.js";

/** The states bb gives a run. */
export const RunStatus = { running: "running", succeeded: "succeeded", failed: "failed", skipped: "skipped" } as const;

const runSchema = z.object({
  id: z.string(),
  threadId: z.string().nullable(),
  status: z.enum(RunStatus),
  skipReason: z.string().nullable(),
  error: z.string().nullable(),
  startedAt: z.number(),
  finishedAt: z.number().nullable(),
});
/** One run of a routine, its times in epoch ms. */
export type Run = z.infer<typeof runSchema>;

/** A trigger that starts its routine one time only: bb switches the routine off as it starts. */
export const ONCE = "once";

const readableSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  name: z.string(),
  enabled: z.boolean(),
  trigger: z.object({ triggerType: z.string() }),
  nextRunAt: z.number().nullable(),
  updatedAt: z.number(),
  problem: z.undefined().optional(),
});
/** A routine whose stored data bb cannot run: bb names the problem, and gives its switch only for some. */
const brokenSchema = z.object({ id: z.string(), projectId: z.string(), name: z.string(), enabled: z.boolean().optional(), problem: z.string() });
export type Routine = z.infer<typeof readableSchema>;
export type BrokenRoutine = z.infer<typeof brokenSchema>;

const overviewSchema = z.object({ automations: z.array(z.object({ automation: z.union([brokenSchema, readableSchema]) })) });
const runsSchema = z.object({ runs: z.array(runSchema) });

/** How many of a routine's runs one read takes: the most bb gives in one answer. */
const RUNS_READ = 200;

/** Every routine of every project. */
export async function listRoutines(bb: BbPluginApi): Promise<(Routine | BrokenRoutine)[]> {
  const { automations } = await bb.sdk.plugins.callRpc({ pluginId: AUTOMATIONS_PLUGIN, method: "automations_overview", input: null, outputSchema: overviewSchema });
  return automations.map((each) => each.automation);
}

/** A routine's last runs, newest first. */
export async function listRuns(bb: BbPluginApi, { id, projectId }: Routine): Promise<Run[]> {
  const input = { projectId, automationId: id, limit: RUNS_READ };
  return (await bb.sdk.plugins.callRpc({ pluginId: AUTOMATIONS_PLUGIN, method: "automations_runs", input, outputSchema: runsSchema })).runs;
}
