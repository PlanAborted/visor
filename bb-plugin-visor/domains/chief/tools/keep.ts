// The chief's visor_chief_keep: a decision the user typed, kept in the decision record with their exact words.
import { z } from "zod";
import { CHIEF_NAME, line } from "../../../model/index.js";
import { quoted, typedSince } from "../../../kernel/said.js";
import { refuse } from "../../../kernel/index.js";
import { stands } from "../../../read/stands.js";
import { keptPrecedent, LookAct, NO_PRECEDENT } from "../../decisions/index.js";
import { NOT_SAID, quoteSchema, type ChiefToolKit } from "./kit.js";

/** How far back the whole message of a quote is looked for: the chief keeps a decision in the turn that hears it. */
const MESSAGE_WITHIN_MS = 86_400_000;

/** The line the chief writes for a decision it kept: bb draws it with its presses (app/StatusLine.tsx). */
export const keptRef = (id: string) => `::kept{id="${id}"}`;

export function registerKeep(kit: ChiefToolKit): void {
  const { deps, store, isOpenTask, notChief, saidByUser } = kit;
  const { bb, records } = deps;
  bb.agents.registerTool({
    name: "visor_chief_keep",
    description: `Keep a decision the user typed to you, in the decision record, so nobody asks it again and nothing breaks it unseen. Use it in the turn you hear it, whenever their words settle something past this moment: how their product, their setup or their tasks work, what they want or no longer want. Not for an answer to what waits (visor_chief_relay keeps it), an order to do one thing now, a wish for later (visor_chief_start with later), an opinion or a question.

- question: what their words settle, as a question in one sentence, readable on its own months later: name the project or the thing. "How many commits does a task put on visor's main?".
- quote: their own words that decide it, exactly as they typed them. The plugin checks them, and keeps the whole message beside them.
- agents: true when it says how you or the sessions work. A record changes no behaviour: setup then names the open task that makes it hold by design, which you start first with visor_chief_start.
- setup: that task's thread id; null when agents is false.
- replaces: the id of the earlier decision, whoever took it, that their words take the place of. Leave it out on the first call: the tool answers with the closest earlier choices, when any shares its words, and keeps nothing. Then call again with the id, or with "${NO_PRECEDENT}" when both can hold. Their latest word wins: never ask them which one holds, and name the one it replaces.

It answers with a line to put alone in your reply: it draws what you kept, with Right and Undo. Until they press Right, you may read it and act on what they asked, and never decide in their place by it.`,
    presentation: { label: { pending: "Keeping the decision", completed: "Kept the decision" } },
    parameters: z.object({
      question: line,
      quote: quoteSchema,
      agents: z.boolean(),
      setup: z.string().regex(/^thr_[a-z0-9]+$/, "A bb thread id reads like thr_abc123.").nullable().default(null),
      replaces: z.string().trim().min(1).nullable().default(null),
    }),
    async execute({ question, quote, agents, setup, replaces }, { threadId }) {
      const denied = notChief(threadId);
      if (denied) return denied;
      if (!(await saidByUser(quote))) return refuse(NOT_SAID);
      if (agents && setup === null) return refuse("A record changes nothing in how agents work: start a setup task with visor_chief_start that makes it hold by design, then keep the decision with that task's thread as setup.");
      if (setup !== null && !(await isOpenTask(setup))) return refuse(`${setup} holds no open task: setup names the open task that makes the decision hold.`);
      const all = await records.all();
      const twin = all.filter((each) => each.kind === "typed" && each.choice === quote && stands(each, all)).at(-1);
      // The same short words typed again since answer something else.
      if (twin && !quoted(await typedSince(bb, threadId, twin.at), quote, true)) return refuse(`You kept these words already, as ${twin.id}: ${keptRef(twin.id)}`);
      const old = keptPrecedent(replaces);
      const unread = await deps.precedents.refusal(threadId, LookAct.Keep, [{ question, options: [quote], precedent: replaces, replaces: old !== null }], null);
      if (unread) return refuse(unread);
      const message = (await typedSince(bb, threadId, Date.now() - MESSAGE_WITHIN_MS)).filter((text) => quoted([text], quote, true)).at(-1);
      const task = setup === null ? null : (await bb.sdk.threads.get({ threadId: setup })).title;
      const [kept] = await records.add([
        {
          threadId: store.id(),
          task: CHIEF_NAME,
          kind: "typed",
          question,
          choice: quote,
          note: message && message.trim() !== quote ? message : null,
          source: message ? "your message to the chief" : "what you typed in bb",
          reason: setup === null ? null : `The task "${task ?? setup}" makes it hold.`,
          replaces: old,
          unpressed: true,
        },
      ]);
      return `Kept as ${kept!.id}${old ? `, in place of ${old}, which no longer stands: say so in one line` : ""}. Put this line alone in your reply: ${keptRef(kept!.id)}`;
    },
  });
}
