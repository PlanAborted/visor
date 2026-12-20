// The goals domain: each bb project's goal for its current phase, kept by project id. The chief writes it with
// visor_chief_goal, on the user's quoted words for what the goal is, and on its own read for what limits it today.
// A goal is changeable state: lasting docs describe only this mechanism, never a goal's text.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import type { Command } from "../../kernel/index.js";
import { goalSchema, type Goal } from "../../model/index.js";

const PREFIX = "goal:";
const goalKey = (projectId: string) => `${PREFIX}${projectId}`;
/** The length of a day in ISO form, YYYY-MM-DD. */
const ISO_DAY_LENGTH = 10;
const dayOf = (at: number) => new Date(at).toISOString().slice(0, ISO_DAY_LENGTH);

export function createGoals(bb: BbPluginApi) {
  /** Each project's goal, by its project id. */
  async function all(): Promise<Record<string, Goal>> {
    const goals: Record<string, Goal> = {};
    for (const key of await bb.storage.kv.list(PREFIX)) goals[key.slice(PREFIX.length)] = goalSchema.parse(await bb.storage.kv.get<unknown>(key));
    return goals;
  }

  async function find(projectId: string): Promise<Goal | null> {
    const stored = await bb.storage.kv.get<unknown>(goalKey(projectId));
    return stored === undefined ? null : goalSchema.parse(stored);
  }

  async function save(projectId: string, goal: Goal): Promise<Goal> {
    const parsed = goalSchema.parse(goal);
    await bb.storage.kv.set(goalKey(projectId), parsed);
    return parsed;
  }

  /** Each goal as lines, under its project's name. */
  async function print(): Promise<string> {
    const goals = Object.entries(await all());
    if (goals.length === 0) return "No project has a goal.";
    const names = new Map((await bb.sdk.projects.list()).map((project) => [project.id, project.name]));
    return goals
      .map(([projectId, goal]) =>
        [
          `${names.get(projectId) ?? projectId} (set ${dayOf(goal.setAt)})`,
          `  Purpose: ${goal.purpose}`,
          `  Measure: ${goal.measure}`,
          `  End sign: ${goal.endSign}${goal.endAskedAt ? ` (asked ${dayOf(goal.endAskedAt)})` : ""}`,
          `  Limit: ${goal.limit ?? "none named"}${goal.owner ? `, owned by ${goal.owner}` : ""}`,
        ].join("\n"),
      )
      .join("\n\n");
  }

  const command: Command = {
    name: "goals",
    usage: [["bb visor goals", "Print each project's goal, its limit and the task that owns it"]],
    help: { summary: "Print each project's goal", usage: "bb visor goals" },
    reads: true,
    thread: false,
    run: async () => ({ exitCode: 0, stdout: await print() }),
  };

  return { all, find, save, print, commands: [command] };
}

export type Goals = ReturnType<typeof createGoals>;
