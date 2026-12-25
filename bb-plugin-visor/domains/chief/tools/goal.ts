// The chief's visor_chief_goal: set a project's goal on the user's words or their press, and its limit and owner task on its own read.
import { z } from "zod";
import { refuse } from "../../../kernel/index.js";
import type { Goal } from "../../../model/index.js";
import { NOT_SAID, PRESS_DESCRIPTION, PRESS_OR_QUOTE, pressLine, pressSchema, quoteSchema, type ChiefToolKit } from "./kit.js";

export function registerGoal(kit: ChiefToolKit): void {
  const { deps, notChief, pressedByUser, saidByUser } = kit;
  const { bb, goals } = deps;
  bb.agents.registerTool({
    name: "visor_chief_goal",
    description:
      "Set a bb project's goal for its current phase, or what limits it today. purpose (what the project is for now), measure (what shows progress) and endSign (what shows the phase is over) are the user's: give all three for a new goal, or any of them to change one, with quote their own words saying it, or press, the card on which they chose it; the goal's date is then today. limit (what holds the goal back today) and owner (the one open task that removes it) are your read of the work, from the picture visor_chief_tasks gives and the papercuts log: keep them current, without a quote, limit null to clear both. endAsked true records that you asked the user (visor_chief_ask) whether the phase is over, so you ask once, and again only once their answer changed the goal. One word of the user's replaces a goal. A goal is never written into a lasting doc. " +
      PRESS_DESCRIPTION,
    presentation: { label: { pending: "Setting a goal", completed: "Set a goal" } },
    parameters: z.object({
      project: z.string().min(1),
      purpose: z.string().trim().min(1).optional(),
      measure: z.string().trim().min(1).optional(),
      endSign: z.string().trim().min(1).optional(),
      quote: quoteSchema.optional(),
      press: pressSchema.optional(),
      limit: z.string().trim().min(1).nullable().optional(),
      owner: z.string().regex(/^thr_[a-z0-9]+$/, "A bb thread id reads like thr_abc123.").optional(),
      endAsked: z.boolean().default(false),
    }),
    async execute({ project: name, purpose, measure, endSign, quote, press, limit, owner, endAsked }, { threadId }) {
      const denied = notChief(threadId);
      if (denied) return denied;
      const projects = await bb.sdk.projects.list();
      const project = projects.find((each) => each.name.toLowerCase() === name.toLowerCase());
      if (!project) return refuse(`No bb project ${name}: name one of ${projects.map((each) => each.name).join(", ")}.`);
      const current = await goals.find(project.id);
      const words = purpose !== undefined || measure !== undefined || endSign !== undefined;
      if (quote && press) return refuse(PRESS_OR_QUOTE);
      const pressed = words && press ? await pressedByUser(press) : null;
      if (typeof pressed === "string") return refuse(pressed);
      const said = pressed ? pressLine(pressed) : quote;
      if (words) {
        if (!said) return refuse("What a goal is belongs to the user: give quote, their own words saying it, or press, the card on which they chose it.");
        if (quote && !(await saidByUser(quote))) return refuse(NOT_SAID);
      }
      const [newPurpose, newMeasure, newEndSign] = [purpose ?? current?.purpose, measure ?? current?.measure, endSign ?? current?.endSign];
      if (!newPurpose || !newMeasure || !newEndSign) {
        return refuse(`${project.name} has no goal yet: give purpose, measure and endSign together, with the user's words as quote or their press.`);
      }
      if (owner !== undefined && limit === null) return refuse("An owner removes a limit: give the limit with it, or leave owner out to clear both.");
      if (owner !== undefined && !(limit ?? current?.limit)) return refuse("An owner removes a limit: give limit with it.");
      if (owner !== undefined) {
        const thread = await bb.sdk.threads.get({ threadId: owner }).catch(() => null);
        if (!thread || thread.archivedAt || !(await deps.readTask(owner))) return refuse(`No open task on ${owner}: the owner is the open task that removes the limit.`);
      }
      const goal: Goal = {
        purpose: newPurpose,
        measure: newMeasure,
        endSign: newEndSign,
        setAt: words ? Date.now() : current!.setAt,
        quote: words ? said! : current!.quote,
        limit: limit === undefined ? (current?.limit ?? null) : limit,
        owner: limit === null ? null : (owner ?? current?.owner ?? null),
        endAskedAt: endAsked ? Date.now() : words && endSign !== undefined ? null : (current?.endAskedAt ?? null),
      };
      await goals.save(project.id, goal);
      return `${project.name}'s goal is saved. ${words ? "Tell the user in one line what changed." : "Write to the user only if the order or a limit changed."}`;
    },
  });
}
