// The chief's visor_chief_relay: a decision the user gave in words, carried out on the task.
import { z } from "zod";
import { messageOf, refuse } from "../../../kernel/index.js";
import { CHIEF_APPROVE_TAKES_NO_NOTE } from "../../../read/asks.js";
import { heldRefusal } from "../../../read/held.js";
import { landingStopped } from "../../../read/move.js";
import { NOT_SAID, quoteSchema, type ChiefToolKit } from "./kit.js";

/** The user's words ask to open a pull request: they name opening and a pull request, as "open the PR" or "open the pull requests" does. */
const OPENS = /\bopen\b/i;
const PULL_REQUEST = /\b(prs?|pull requests?)\b/i;
/** Words that hold the open back: "don't open the PR yet", "do not open it", "wait before you open". */
const HELD_BACK = /\b(don'?t|do not|not|never|no|wait|hold)\b/i;
export const asksToOpen = (quote: string): boolean => OPENS.test(quote) && PULL_REQUEST.test(quote) && !HELD_BACK.test(quote.replace(/[‘’]/g, "'"));

export function registerRelay(kit: ChiefToolKit): void {
  const { deps, store, notChief, saidByUser } = kit;
  const { bb } = deps;
  const { standingOrGone } = store;
  bb.agents.registerTool({
    name: "visor_chief_relay",
    description:
      "Carry out a decision the user gave you in words, on the thing that waits on a task. quote is their own words, exactly as they wrote them, to you or to a session that passed them on to you; it is checked. decision: answer (a question, with choice), approve or send-back (a plan, with choices for its decisions; a Built report; on a project that lands on main, approve lands it), approve on a landing that stopped (it lands again), approve on pull request drafts when their words ask you to open the pull request (\"open the PR\"): the plugin opens it, as their Open press does; send-back for pull request drafts, replies and a drafted message. Merging, posting replies, sending a message and a Go are the user's own press: you cannot relay them. note is what to change, in their words: an approve takes no note.",
    presentation: { label: { pending: "Relaying the user's decision", completed: "Relayed the user's decision" } },
    parameters: z.object({
      task: z.string().min(1),
      quote: quoteSchema,
      decision: z.enum(["answer", "approve", "send-back"]),
      choice: z.number().int().min(0).nullable().default(null),
      choices: z.array(z.number().int().min(0)).default([]),
      note: z.string().trim().nullable().default(null),
    }),
    async execute({ task: id, quote, decision, choice, choices, note }, { threadId }) {
      const denied = notChief(threadId);
      if (denied) return denied;
      if (decision === "approve" && note) return refuse(CHIEF_APPROVE_TAKES_NO_NOTE);
      if (!(await saidByUser(quote))) return refuse(NOT_SAID);
      const each = await standingOrGone(id);
      const held = each?.task && decision === "approve" ? heldRefusal(each.task) : null;
      if (held) return refuse(held);
      const item = each?.item;
      if (!each?.task || !item) return refuse("Nothing on that task waits on the user.");
      const task = each.task;
      try {
        await deps.asSaid(quote, async () => {
          if (item.kind === "question") {
            if (decision !== "answer" || choice === null) throw new Error("A question takes decision answer, with choice.");
            // A Go runs a command on a real system or posts in the user's name: only their press on its card gives it.
            if (each.task?.decisions.find((asked) => asked.id === item.id)?.command) {
              throw new Error("A Go is the user's own press on its card in On you. You cannot relay it.");
            }
            await deps.handlers.decision_answer({ threadId: id, id: item.id, choice, note });
          } else if (item.kind === "move") {
            // Their word to land is their asking: a stopped landing runs again, as their Land again press does.
            if (!landingStopped(task)) throw new Error(`"${each.move.text}" is the user's own press in the task's pane. You cannot relay it.`);
            if (decision !== "approve") throw new Error("A stopped landing takes approve, which lands it again.");
            await deps.handlers.land_again({ threadId: id });
          } else {
            if (decision === "answer") throw new Error(`A ${item.kind} takes approve or send-back.`);
            if (decision === "send-back" && !note) throw new Error("To send it back, note says what to change, in the user's words.");
            if (item.kind === "plan") await deps.handlers.plan_decide({ threadId: id, version: item.version, decision, choices, note });
            else if (item.kind === "built") await deps.handlers.built_decide({ threadId: id, version: item.version, decision, note });
            else if (decision === "approve" && item.kind === "pulls" && asksToOpen(quote)) {
              await deps.handlers.pulls_decide({ threadId: id, version: item.version, decision, note: null });
            } else if (decision === "approve") {
              throw new Error(
                item.kind === "pulls"
                  ? "Their words do not ask to open the pull request: opening it waits for their words that say so (open the PR), or their Open press in the Land tab."
                  : item.kind === "outgoing"
                    ? "Sending a message is the user's own press, in the task's Messages tab or On you. You cannot relay it."
                    : "Posting replies is the user's own press in the Land tab. You cannot relay it.",
              );
            } else if (item.kind === "pulls") await deps.handlers.pulls_decide({ threadId: id, version: item.version, decision, note });
            else if (item.kind === "outgoing") await deps.handlers.outgoing_decide({ threadId: id, version: item.version, decision, text: "", note });
            else await deps.handlers.replies_decide({ threadId: id, version: item.version, decision, kept: [], note });
          }
        });
      } catch (cause) {
        return refuse(messageOf(cause));
      }
      return "Done as the user said, and recorded as their decision.";
    },
  });
}
