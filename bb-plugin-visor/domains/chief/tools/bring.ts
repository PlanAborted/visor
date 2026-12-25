// The chief's visor_chief_bring: what waits on a task, brought to the user's queue.
import { z } from "zod";
import { CHIEF_CHANGED, line } from "../../../model/index.js";
import { refuse } from "../../../kernel/index.js";
import { claimsIn, type StateKind } from "../../../read/claims.js";
import { automaticOf } from "../state.js";
import { partRefusal, type ChiefToolKit } from "./kit.js";

/**
 * The kinds of state a why may not state: the step, a decision and a hold, which bb draws beside it. A why says why the
 * item is the user's, so it speaks of them and of what failed: those kinds are left to it.
 */
const WHY_STATES: readonly StateKind[] = ["step", "decision", "hold"];

export function registerBring(kit: ChiefToolKit): void {
  const { deps, store, notChief } = kit;
  const { bb } = deps;
  const { standingOrGone } = store;
  bb.agents.registerTool({
    name: "visor_chief_bring",
    description:
      "Bring what waits on a task to the user: it joins their On you, and they decide it there or on the task's page. why says in one line why it is theirs or what to look at. guess is what you would choose (the option's label for a question; Approved for a plan, Accepted for a Built report, Opened for pull request drafts, Posted for replies, or Sent back), said now and shown to them only after they answer: it measures how well you know their mind. why is your reason only: bb draws where the task stands beside it, so a why that states a step, a decision or a hold is refused. It never asks for a typed word: the item has its press. Then write the task's ::task line to the user, one item at a time.",
    presentation: { label: { pending: "Bringing it to the user", completed: "Brought it to the user" } },
    parameters: z.object({ task: z.string().min(1), why: line, guess: z.string().trim().nullable().default(null) }),
    async execute({ task: id, why, guess }, { threadId }) {
      const denied = notChief(threadId);
      if (denied) return denied;
      // The user reads why beside the task's state, which bb draws from its record: a state in why ages there.
      const stated = claimsIn(why, [], WHY_STATES).stated;
      if (stated.length > 0) return refuse(`why states the task's state by hand (${stated.map((each) => `"${each.words}"`).join(", ")}): say only why it is the user's or what to look at.`);
      const each = await standingOrGone(id);
      const leads = partRefusal(each?.task);
      if (leads) return refuse(leads);
      if (!each?.item) return refuse("Nothing on that task waits on the user.");
      if (each.move.ask === "answer" && !(await automaticOf(bb))) {
        return refuse("The session asks the user itself, and the question is in their queue already. Give the user the task's ::task line: there is nothing to bring or guess.");
      }
      await store.bring({ threadId: id, item: each.item.key, guess, why, at: Date.now() });
      bb.realtime.publish(CHIEF_CHANGED, {});
      deps.brought?.(id);
      return `It is in the user's queue: ${each.move.text}.`;
    },
  });
}
