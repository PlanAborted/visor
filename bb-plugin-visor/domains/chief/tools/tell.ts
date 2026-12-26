// The chief's visor_chief_tell: a message to a task's session, the user's words or the chief's steer.
import { z } from "zod";
import { code, messageOf, reachedWith, refuse, RETRY_MS, type Notice } from "../../../kernel/index.js";
import { TIME_WAIT } from "../../../read/waits.js";
import type { Task } from "../../../model/index.js";
import { automaticOf } from "../state.js";
import { isDeferredHold } from "../../../read/move.js";
import { GOAL_DESCRIPTION, goalNamedSchema, heldRefusal, NOT_SAID, partRefusal, PRESS_DESCRIPTION, PRESS_OR_QUOTE, pressLine, pressSchema, quoteSchema, RULE_DESCRIPTION, ruleSchema, type ChiefToolKit } from "./kit.js";

/** A steer that promises the session a word later: nothing keeps such a promise, so the session stalls. */
const PROMISE_TO_TELL = /\b(you('ll| will)? be (told|notified)|you are told|you('ll| will) hear|I('ll| will) (tell you|let you know|ping you|get back to you))\b/i;

const NOT_DELIVERED = "A message did not reach its session";

export function registerTell(kit: ChiefToolKit): void {
  const { deps, store, notify, forgetWake, notChief, saidByUser, saidByUserSince, pressedByUser, readGoal, citedRule } = kit;
  const { bb } = deps;
  const { hold } = store;
  /** Each task's messages still on their way: one waits for the one before it, so a session gets them in order. */
  const sending = new Map<string, Promise<void>>();

  /**
   * Under Automatic a steer is the chief's alone (chiefHas), so a session that stops again on the same move after
   * the chief's message wakes the chief again: the plugin forgets the wake once the message arrived.
   */
  async function steered(threadId: string): Promise<void> {
    if (!(await automaticOf(bb)) || (await store.standingOrGone(threadId))?.may !== "press") return;
    await forgetWake(threadId);
  }

  /** Send a message to a task's session, trying again on a failure, then keep it in the task's record; the chief hears only when it never arrives. */
  async function deliver(threadId: string, text: string, said: Task["messages"], since: number): Promise<void> {
    for (const wait of [...RETRY_MS, null]) {
      try {
        await bb.sdk.threads.send({ threadId, mode: "steer-if-active", senderThreadId: store.id() ?? undefined, input: [{ type: "text", text, mentions: [] }] });
        await steered(threadId);
        break;
      } catch (cause) {
        // A send that timed out can still have arrived: it is not sent twice.
        if (await reachedWith(bb, threadId, since, text).catch(() => false)) break;
        if (wait === null) return notify(threadId, notDelivered(threadId, text, cause));
        await new Promise((resolve) => setTimeout(resolve, wait));
      }
    }
    if (!(await deps.readTask(threadId))) return bb.log.warn(`the session ${threadId} got the chief's message, but its task is gone, so nothing was kept`);
    await deps.updateTask(threadId, (latest) => ({ ...latest, messages: [...latest.messages, ...said] }));
  }

  /** Queue a message behind the task's earlier ones. */
  function queue(threadId: string, text: string, said: Task["messages"], since: number): void {
    const next = (sending.get(threadId) ?? Promise.resolve())
      .then(() => deliver(threadId, text, said, since))
      .catch((cause) => bb.log.warn(`the chief's message to ${threadId} not delivered or not kept: ${messageOf(cause)}`));
    sending.set(threadId, next);
    void next.then(() => {
      if (sending.get(threadId) === next) sending.delete(threadId);
    });
  }

  bb.agents.registerTool({
    name: "visor_chief_tell",
    description:
      "Send a message to a task's session, or the same message to each task of a list, at any time, while it works or while it waits: the user's own words as quote (exactly as they wrote them, to you or to a session that passed them on to you; it is checked), their press on a card as press, your own steering as steer, or a steer beside either. A working session gets it in its running turn. It answers no question, plan or report that waits on the user: approve, send back, answer and accept go through visor_chief_relay, visor_chief_decide or visor_chief_bring. That a step of the user's is done goes through it, once they wrote it. " +
      PRESS_DESCRIPTION +
      " The plugin writes the question and the choice to the session. A held task takes the user's words alone, never a press, or your steer when you took the hold under Automatic, which resumes it. Only a thread that is your child: a task of a list that cannot be told is named in the answer, and the others are told. It returns at once and the message goes out in the background, tried again when bb fails: once it arrives, the task's record keeps it (visor_show and visor_chief_tasks show it), and a notice tells you when it cannot get through. Do not check it or send it again. A steer names its goal: " +
      GOAL_DESCRIPTION +
      " The user's words or press alone need none. " +
      RULE_DESCRIPTION,
    presentation: { label: { pending: "Telling a session", completed: "Told a session" } },
    parameters: z.object({
      task: z.union([z.string().min(1), z.array(z.string().min(1)).min(1)]),
      quote: quoteSchema.nullable().default(null),
      press: pressSchema.nullable().default(null),
      steer: z.string().trim().min(1).nullable().default(null),
      goal: goalNamedSchema.nullable().default(null),
      rule: ruleSchema.nullable().default(null),
    }),
    async execute({ task, quote, press, steer: given, goal, rule }, { threadId }) {
      const denied = notChief(threadId);
      if (denied) return denied;
      if (!quote && !press && !given) return refuse("Give the user's words as quote, their press as press, your own words as steer, or a steer beside either.");
      if (quote && press) return refuse(PRESS_OR_QUOTE);
      if (given && !goal) return refuse("A steer names the goal it serves: give goal.");
      if (given && PROMISE_TO_TELL.test(given)) {
        return refuse(`A steer never promises to tell the session later: nothing keeps that promise. Steer it to tie the wait itself with visor_wait (on, until lands, closes, rests or step, reason, and holds for a step of its own), and the plugin tells it when the wait ends. ${TIME_WAIT}`);
      }
      const served = given && goal ? await readGoal(goal) : null;
      if (typeof served === "string") return refuse(served);
      // The user's quoted words or press beside a steer back what it says they said, never a standing rule of theirs.
      const cited = given ? await citedRule(given, rule, quote !== null || press !== null) : { line: null };
      if (typeof cited === "string") return refuse(cited);
      // The steer the session gets and the record keeps names the goal it serves, and the rule it cites.
      const steer = given && served ? `${given}${cited.line ? ` (${cited.line})` : ""} (Goal: ${served.label}.)` : null;
      if (quote && !(await saidByUser(quote))) return refuse(NOT_SAID);
      const pressed = press ? await pressedByUser(press) : null;
      if (typeof pressed === "string") return refuse(pressed);
      const chosen = pressed ? pressLine(pressed) : null;
      const theirs = quote ?? chosen;
      const at = Date.now();
      const said = [
        ...(theirs ? [{ by: "user" as const, text: theirs, at }] : []),
        ...(steer ? [{ by: "chief" as const, text: steer, at }] : []),
      ];
      const text = [
        ...(quote ? [`The chief passes on the user's own words: "${quote}"`] : []),
        ...(chosen ? [`The chief passes on the user's press. ${chosen} It covers that choice alone.`] : []),
        ...(theirs
          ? [
              "If they ask for what the agreed intent does not cover, it is a change of intent: map it with visor_intent before you build it (stages/intent.md).",
            ]
          : []),
        ...(steer ? [`The chief steers: ${steer}`] : []),
        "This answers no question, plan or report that waits on the user. Take it into your work, and say in your final response what you changed for it.",
      ].join("\n");

      /** Tell one task, or say why not. */
      async function tellOne(id: string): Promise<string | null> {
        const thread = await bb.sdk.threads.get({ threadId: id }).catch(() => null);
        const task = await deps.readTask(id);
        if (!thread || !task) return `No task on thread ${id}.`;
        const leads = partRefusal(task);
        if (leads) return leads;
        if (thread.parentThreadId !== store.id()) return "That thread is not your child. Tell the user it is theirs to tell from its own thread.";
        if (thread.archivedAt) return "That task is closed. Nothing reaches its session.";
        // A message sends a session on: the chief's own words or a press, which can predate the hold, send on only a hold the chief took under Automatic, and the user's words resume any.
        const held = task.hold ?? null;
        const ownHold = held?.resumes === "chief" && (await automaticOf(bb));
        if (!quote && held && !ownHold) return heldRefusal(held.how);
        // A quote ends any hold, so a deferral takes only words the user wrote after it: their earlier words cannot end it.
        if (quote && held && isDeferredHold(held) && !(await saidByUserSince(quote, held.at))) return heldRefusal(held.how);
        if (held?.saved) {
          // The task's ask goes to its session first, and the user's words behind it.
          const failed = await deps.takeUp(id).then(() => null, messageOf);
          if (failed) return `The saved task does not start: ${failed}`;
        } else if (quote || ownHold) await hold(id, null);
        queue(id, text, said, at);
        return null;
      }

      const ids = [...new Set(typeof task === "string" ? [task] : task)];
      const refused: string[] = [];
      for (const id of ids) {
        const why = await tellOne(id);
        if (why) refused.push(ids.length === 1 ? why : `${id}: ${why}`);
      }
      if (refused.length === ids.length) return refuse(refused.join("\n"));
      const told = ids.length - refused.length;
      return [
        `Sending it to ${told === 1 ? "the session" : `${told} sessions`} now: each task's record keeps it once it arrives, and a notice tells you only if it cannot get through. You are woken when a session needs you.`,
        ...(refused.length > 0 ? ["Not told:", ...refused.map((line) => `- ${line}`)] : []),
      ].join("\n");
    },
  });
}

/** The notice of a message that never reached its session, with the message itself so the chief can send it again. */
function notDelivered(threadId: string, text: string, cause: unknown): Notice {
  return {
    title: NOT_DELIVERED,
    lines: [`${code(threadId)}: bb refused it ${RETRY_MS.length + 1} times, last with ${messageOf(cause)}. The task's record does not keep it, and a hold or deferral the user's words ended stays ended.`],
    data: { intro: "The message:", lines: text.split("\n") },
    next: "Send it again with visor_chief_tell, or bring it to the user.",
  };
}
