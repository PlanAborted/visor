// The chief's visor_chief_review: a colleague's pull request the user asks to have reviewed goes on the Reviews page,
// where the plugin's own review drafts it (the reviews domain) and only the user's press posts it.
import { z } from "zod";
import { messageOf, refuse } from "../../../kernel/index.js";
import { repoOfPull } from "../../../model/index.js";
import { NOT_SAID, quoteSchema, type ChiefToolKit } from "./kit.js";

export function registerReview(kit: ChiefToolKit): void {
  const { deps, notChief, saidByUser } = kit;
  deps.bb.agents.registerTool({
    name: "visor_chief_review",
    description:
      "Review a colleague's pull request the user asks you to have reviewed: the plugin puts it on their Reviews page and starts its own review there, whether or not GitHub asks them for it. One pull request a call: call it again for each one they name. It is no task: it takes no ask of yours, it wakes you only when its session fails or is stuck, and the user reads the draft on the Reviews page and posts it there with their own press. Never start a task for such a review, and never name another review skill. Naming one already reviewed drafts it afresh. It refuses the user's own pull request, one merged or closed, and one whose repo no bb project holds.\n- pull: the pull request's link, or its number with project.\n- project: the bb project whose repo the number is in; left out with a link.\n- quote: the user's own words asking for the review, exactly as they wrote them.",
    presentation: { label: { pending: "Starting a peer review", completed: "Started a peer review" } },
    parameters: z.object({
      pull: z.string().trim().min(1),
      project: z.string().trim().min(1).nullable().default(null),
      quote: quoteSchema,
    }),
    async execute({ pull, project, quote }, { threadId }) {
      const denied = notChief(threadId);
      if (denied) return denied;
      if (!(await saidByUser(quote))) return refuse(NOT_SAID);
      const number = /^#?(\d+)$/.exec(pull)?.[1];
      if (!number && !repoOfPull(pull)) return refuse("Give pull as the pull request's GitHub link, or as its number with project.");
      const projects = await deps.bb.sdk.projects.list();
      const found = projects.find((each) => each.name.toLowerCase() === project?.toLowerCase());
      if (number && !found) return refuse(`Name the bb project whose repo holds #${number} in project: one of ${projects.map((each) => each.name).join(", ")}.`);
      try {
        const review = await deps.startReview(number ?? pull, found?.id ?? null);
        return `The review of ${review.repo} #${review.number} is on the user's Reviews page, and its session drafts it now. They read it there, and their press posts it. Tell them so in one line.`;
      } catch (cause) {
        return refuse(`No review started: ${messageOf(cause)}`);
      }
    },
  });
}
