// The chief's visor_chief_relay: a decision the user gave in words, carried out on the task.
import { z } from "zod";
import { messageOf, refuse } from "../../../kernel/index.js";
import { CHIEF_APPROVE_TAKES_NO_NOTE, draftsLeft, draftsPress, draftsToOpen, pullsToUpdate } from "../../../read/asks.js";
import { heldBy, HeldBy, questionHoldRefusal } from "../../../read/held.js";
import { landingStopped } from "../../../read/move.js";
import type { Task } from "../../../model/index.js";
import { NOT_SAID, partRefusal, quoteSchema, type ChiefToolKit } from "./kit.js";

/** The act the user's words name: opening a pull request, or updating one that is open with its new draft. */
const OPENS = /\bopen\b/i;
/** "update … PR", with the words between them: a noun ("any update since PR 586?") asks for news. */
const UPDATES = /(?<!\b(?:an|any|the)\s+)\bupdate\s+((?:(?!\bupdate\b).)*?)\b(?:prs?|pull requests?)\b/gi;
/** Words that may stand between the verb and the pull request, beside the names of the repos it is in. */
const POINTS_AT = /^(the|that|this|my|your|our|both|all|and|\d+)$/i;
const PULL_REQUEST = /\b(prs?|pull requests?)\b/i;
/** Words that hold the act back: "don't open the PR yet", "do not open it", "wait before you open". */
const HELD_BACK = /\b(don'?t|do not|not|never|no|wait|hold)\b/i;
const heldBack = (quote: string): boolean => HELD_BACK.test(quote.replace(/[‘’]/g, "'"));
const asksToOpen = (quote: string): boolean => OPENS.test(quote) && PULL_REQUEST.test(quote) && !heldBack(quote);
/** Only a pointing word or one of these repos may stand between the verb and "PR": "update the tests in the PR" names another write. */
const asksToUpdate = (quote: string, repos: readonly string[]): boolean =>
  !heldBack(quote) &&
  [...quote.matchAll(UPDATES)].some(([, between = ""]) =>
    between.split(/[\s,]+/).every((word) => word === "" || POINTS_AT.test(word) || repos.some((repo) => repo.toLowerCase() === word.toLowerCase())),
  );
/** The user's words ask for what approving the drafts does: "open the PR" opens, "update the pull request" writes a new draft on an open one, and drafts that do both need both words. */
export const asksForDrafts = (quote: string, task: Task): boolean =>
  (draftsToOpen(task).length === 0 || asksToOpen(quote)) && (pullsToUpdate(task).length === 0 || asksToUpdate(quote, pullsToUpdate(task).map((pull) => pull.repo))) && draftsLeft(task).length > 0;

export function registerRelay(kit: ChiefToolKit): void {
  const { deps, store, notChief, saidByUser } = kit;
  const { bb } = deps;
  const { standingOrGone } = store;
  bb.agents.registerTool({
    name: "visor_chief_relay",
    description:
      "Carry out a decision the user gave you in words, on the thing that waits on a task. quote is their own words, exactly as they wrote them, to you or to a session that passed them on to you; it is checked. decision: answer (a question, with choice), approve or send-back (a plan, with choices for its decisions; a Built report; on a project that lands on main, approve lands it), approve on a landing that stopped (it lands again), approve on pull request drafts when their words ask you to open the pull request (\"open the PR\"): the plugin opens it, as their Open press does; a new draft of a pull request already open takes words that ask to update it (\"update the PR\"), and drafts that do both take both words; send-back for pull request drafts, replies and a drafted message; drop, only for a drafted message, whatever else waits on the task, when their words say they do not want it sent (\"drop it\", \"I already answered\"): nothing is sent and the session writes no new version, while a send-back asks for one, so never send back a message they want gone. Merging, posting replies, sending a message and a Go are the user's own press: you cannot relay them. note is what to change, in their words: an approve takes no note.",
    presentation: { label: { pending: "Relaying the user's decision", completed: "Relayed the user's decision" } },
    parameters: z.object({
      task: z.string().min(1),
      quote: quoteSchema,
      decision: z.enum(["answer", "approve", "send-back", "drop"]),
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
      const leads = partRefusal(each?.task);
      if (leads) return refuse(leads);
      // A drop names the drafted message itself, whatever else waits on the task before it.
      if (decision === "drop") {
        if (note) return refuse("A drop takes no note, as no new version is written: send the message back with the note, or drop it with none.");
        const drafted = each?.task?.outgoing;
        if (drafted?.status !== "waiting") return refuse("No drafted message waits on that task: only a drafted message is dropped.");
        try {
          await deps.asSaid(quote, () => deps.handlers.outgoing_decide({ threadId: id, version: drafted.version, decision, text: "", note: null }));
        } catch (cause) {
          return refuse(messageOf(cause));
        }
        return `Dropped the message v${drafted.version} to ${drafted.body.to}, as the user said: nothing was sent.`;
      }
      const item = each?.item;
      // What a question holds is not the task's item: the question is, or nothing once it is answered. Any other item (replies, a message) takes its own decision.
      const other = !!each?.task && !!item && item.kind !== "move" && heldBy(each.task) === HeldBy.answer;
      const held = each?.task && decision !== "answer" && !other ? questionHoldRefusal(each.task) : null;
      if (held) return refuse(decision === "send-back" ? `${held} To pass on what the user wants changed now, use visor_chief_tell.` : held);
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
            // Their word to land is their asking: a stopped landing runs again, as their Try again does.
            if (!landingStopped(task)) throw new Error(`"${each.move.text}" is the user's own press in On you or on the task's page. You cannot relay it.`);
            if (decision !== "approve") throw new Error("A stopped landing takes approve, which lands it again.");
            await deps.handlers.land_again({ threadId: id });
          } else {
            if (decision === "answer") throw new Error(`A ${item.kind} takes approve or send-back.`);
            if (decision === "send-back" && !note) throw new Error("To send it back, note says what to change, in the user's words.");
            if (item.kind === "plan") await deps.handlers.plan_decide({ threadId: id, version: item.version, decision, choices, note });
            else if (item.kind === "built") await deps.handlers.built_decide({ threadId: id, version: item.version, decision, note });
            else if (decision === "approve" && item.kind === "pulls" && asksForDrafts(quote, task)) {
              await deps.handlers.pulls_decide({ threadId: id, version: item.version, decision, note: null });
            } else if (decision === "approve") {
              throw new Error(
                item.kind === "pulls"
                  ? pullsToUpdate(task).length > 0
                    ? `Their words do not ask for all this press does (${draftsPress(task)}): it waits for their words that say so, or their press in On you or in the Land stage of the task's page.`
                    : "Their words do not ask to open the pull request: opening it waits for their words that say so (open the PR), or their Open press in On you or in the Land stage of the task's page."
                  : item.kind === "outgoing"
                    ? "Sending a message is the user's own press, in the task's Messages tab or On you. You cannot relay it."
                    : "Posting replies is the user's own press in On you or in the Land stage of the task's page. You cannot relay it.",
              );
            } else if (item.kind === "pulls") await deps.handlers.pulls_decide({ threadId: id, version: item.version, decision, note });
            else if (item.kind === "outgoing") await deps.handlers.outgoing_decide({ threadId: id, version: item.version, decision, text: "", note });
            else await deps.handlers.replies_decide({ threadId: id, version: item.version, decision, kept: [], note });
          }
        });
      } catch (cause) {
        return refuse(messageOf(cause));
      }
      // The chief hears which item it was: with a draft held, the item may be another than the one the user meant.
      return `Done as the user said, on what waits there (${each.move.text}), and recorded as their decision.`;
    },
  });
}
