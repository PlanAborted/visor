// The chief's visor_chief_priority: its own level and goal fit for open tasks, or the user's word that sets one task's level.
import { z } from "zod";
import { prioritySchema, type FitTag } from "../../../model/index.js";
import { refuse } from "../../../kernel/index.js";
import { goalNamedSchema, NOT_SAID, quoteSchema, type ChiefToolKit } from "./kit.js";

const levelSchema = z.object({ task: z.string().min(1), level: prioritySchema });

export function registerPriority(kit: ChiefToolKit): void {
  const { deps, notChief, saidByUser, readGoal } = kit;
  const { bb } = deps;
  bb.agents.registerTool({
    name: "visor_chief_priority",
    description:
      "Set the priority of open tasks: urgent, normal or later, normal for a task no one set. Urgent tasks go first in the test slots, the landing queue and the sessions that run, later tasks last; a swarm's own test slots take its runs in the order they came. levels is your own level for each task you name: it replaces your last level for it, and the user's choice always wins over yours. set with quote carries the user's word that sets one task's level, alone: quote is their own words, exactly as they wrote them, and it is checked. fits is your read of tasks against the projects' goals (visor_chief_tasks shows them): for each task, the bb project whose goal it serves (a setup task can serve another project's goal) and its fit, limit when it removes what limits that goal today, goal when it serves the goal, none when no goal covers it, off when it goes against the goal, with why; limit and goal need a project that has a goal. A task another open task waits on is urgent while the wait holds, unless the user chose its level, and goes before its waiters; your level does not lower it. Within one level, goal fit goes first (limit, goal, none, off), then the task nearer to done, then the older one. visor_chief_tasks shows each task's priority and the rule that set it.",
    presentation: { label: { pending: "Setting the priorities", completed: "Set the priorities" } },
    parameters: z.object({
      levels: z.array(levelSchema).nullable().default(null),
      set: levelSchema.nullable().default(null),
      quote: quoteSchema.nullable().default(null),
      fits: z
        .array(goalNamedSchema.extend({ task: z.string().min(1) }))
        .nullable()
        .default(null),
    }),
    async execute({ levels, set, quote, fits }, { threadId }) {
      const denied = notChief(threadId);
      if (denied) return denied;
      if (set ? levels || fits : !levels && !fits) {
        return refuse("Give levels and fits, your own level and goal fit of tasks, or set with quote alone, the user's word that sets one task's level.");
      }
      // A landed, merged or agreed task holds no place, so a level on it would change nothing.
      const placed = new Set((await deps.ranks.ranks()).map((each) => each.threadId));
      const named = [...(levels ?? []), ...(set ? [set] : []), ...(fits ?? [])].map((each) => each.task);
      const unknown = named.filter((id) => !placed.has(id));
      if (unknown.length > 0) return refuse(`No open task not yet landed, merged or agreed on thread ${unknown.join(", ")}. Read them with visor_chief_tasks.`);
      if (set) {
        if (!quote) return refuse("Setting a level in the user's name is their word: give quote, their own words that ask it.");
        if (!(await saidByUser(quote))) return refuse(NOT_SAID);
        await deps.ranks.setByUser(set.task, set.level);
      }
      if (fits) {
        const tags: Record<string, FitTag> = {};
        for (const { task, ...goal } of fits) {
          const served = await readGoal(goal);
          if (typeof served === "string") return refuse(`${task}: ${served}`);
          tags[task] = { serves: served.projectId, fit: served.fit };
        }
        await deps.ranks.setFits(tags);
      }
      if (levels) await deps.ranks.setByChief(levels.map((each) => ({ threadId: each.task, level: each.level })));
      const ranked = await deps.ranks.ranks();
      return ["The order now, 1 first:", ...ranked.map((each) => `${each.rank}. ${each.threadId}: ${each.level} (${each.rule}${each.blocks ? ` ${each.blocks}` : ""})`)].join("\n");
    },
  });
}
