// The chief's visor_chief_ask: a question of the chief's own, put to the user as a card they press.
import { z } from "zod";
import { chiefAskSchema, line } from "../../../model/index.js";
import { messageOf, refuse, WRITING_RULES } from "../../../kernel/index.js";
import type { ChiefToolKit } from "./kit.js";

/** The line the chief writes for its own card: bb draws the card in the chat from what the plugin keeps. */
export const askRef = (id: string) => `::ask{id="${id}"}`;

export function registerAsk(kit: ChiefToolKit): void {
  const { deps, store, notChief } = kit;
  deps.bb.agents.registerTool({
    name: "visor_chief_ask",
    description: `Ask the user something of your own, as a card with options they press, in your chat and in their On you. Use it each time you need their word: which task or option they mean, whether a phase is over, whether a fault starts a task, a yes, a look at a screen. Never end a reply on words for them to type ("tell me when", "reply yes"): the plugin sends it back. A field on the card takes their own words, and they can still write to you: then act on what they wrote and close the card.

Not for what a task asks: its question, plan, report or Go has its own card, which you bring with visor_chief_bring. Not for what you can read or decide yourself.

${WRITING_RULES}
- question: the whole question in one sentence, readable on its own.
- short: the question in three to six words, with its question mark, as its row says it.
- options: two or three, the recommended one first; effect says what you do once they press it. An option that starts work names that work in its label ("Close the loop gap"), as the start's ask must hold it. For a look at a screen: what they saw ("It reads right", "Something is off").
- whyNow: why you ask it now, in one sentence.
- reason: why the first option is the recommended one, in a few words.
- reversible: false when nothing undoes the choice, which then takes two presses; true when it can be undone; null when it changes nothing by itself.

It answers with the card's line: put that line alone in your reply, where the card goes, and end your turn. The press arrives as the plugin's notice with the card's id: give that id as press to visor_chief_start, visor_chief_tell or visor_chief_goal. A press covers what the question and the option say, and no other act: it never stands for a Go, a merge, a post, a landing, an archive or a delete, each of which has its own press or needs their words: to end a task, point them to End the task in the menu on its page.

close, alone, takes a card back: id, and why in one sentence. Close each card the user answered in the chat, or that no longer applies.`,
    presentation: { label: { pending: "Asking the user", completed: "Asked the user" } },
    parameters: z.object({
      question: line.nullable().default(null),
      short: line.nullable().default(null),
      options: chiefAskSchema.shape.options.nullable().default(null),
      whyNow: line.nullable().default(null),
      reason: line.nullable().default(null),
      reversible: z.boolean().nullable().default(null),
      close: z.object({ id: z.string().trim().min(1), why: line }).nullable().default(null),
    }),
    async execute({ question, short, options, whyNow, reason, reversible, close }, { threadId }) {
      const denied = notChief(threadId);
      if (denied) return denied;
      if (close) {
        if (question || short || options || whyNow || reason) return refuse("close goes alone: close a card, or ask with a new one.");
        return store.asks.close(close.id, close.why).then(
          () => `Card ${close.id} is closed: it left the user's On you.`,
          (cause: unknown) => refuse(messageOf(cause)),
        );
      }
      if (!question || !short || !options || !whyNow || !reason) return refuse("A card needs question, short, options, whyNow and reason.");
      const put = await store.asks.ask({ question, short, options, whyNow, reason, reversible });
      return `The card is in the user's On you. Put this line alone where the card goes in your reply, and end your turn: ${askRef(put.id)}`;
    },
  });
}
