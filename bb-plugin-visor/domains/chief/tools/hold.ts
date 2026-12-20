// The chief's visor_chief_hold: pause or stop a child's session, defer its task on the user's words, and archive it on their ask.
import { z } from "zod";
import { taskRef } from "./tasks.js";
import { HoldHow, line } from "../../../model/index.js";
import { refuse } from "../../../kernel/index.js";
import { automaticOf } from "../state.js";
import { heldRefusal, NOT_SAID, quoteSchema, SETTING_UP, type ChiefToolKit } from "./kit.js";
import { hasLanded, isDeferredHold } from "../../../read/move.js";

export function registerHold(kit: ChiefToolKit): void {
  /**
   * Why the chief may not archive a task on the word of the landed task that covers it, or null when it may: under
   * Automatic, the task is held, and the covering task landed.
   */
  async function coverRefusal(id: string, coveredBy: string): Promise<string | null> {
    if (!(await automaticOf(kit.deps.bb))) return "With Automatic Off, only the user's words archive a task: quote them.";
    if (!(await kit.deps.readTask(id))?.hold) return "Only a held task is archived for a task that covers it: hold it first.";
    const covering = await kit.deps.readTask(coveredBy);
    if (!covering || !hasLanded(covering)) return `${coveredBy} has not landed: archive this task once it has, or quote the user's words.`;
    return null;
  }

  const { deps, store, notChief, saidByUser, afterSetUp } = kit;
  const { bb } = deps;
  const { standing, resumesOf, hold, rest } = store;
  bb.agents.registerTool({
    name: "visor_chief_hold",
    description:
      "Hold a task's session: the plugin sends it on no more, and the user's word resumes it. With Automatic On, the hold is yours: it stays off the user's On you, and your visor_chief_tell steer resumes it. With Automatic Off, the task reads Held in the user's On you, and only their word resumes it. Only a thread that is your child. reason says in one line why. now false, for a session that works well (the user asks to pause it, or to keep their usage for other work): it ends its turn at a safe point, with its step recorded, and starts nothing new. now true, for a session going wrong (started on the wrong target, doing harm, or the user asks you to stop it): its turn is interrupted wherever it stands, and its runtime released; it also cuts a task already held, or a thread with no task. archive, with now true, also archives the thread and the threads under it, which removes their worktrees: on the user's ask, with quote their own words asking for it, or, with Automatic On, for a held task whose whole scope a landed task covers, with coveredBy that task's thread and no quote. defer, with now false, is the user's deferral: only on their ask, with quote their own words putting it off. A deferred task reads Deferred, with when and their words: it leaves their On you, you are woken for it no more, your steer cannot resume it, Automatic or not, and only their word brings it back. It replaces a pause or a stop already on the task.",
    presentation: { label: { pending: "Holding a session", completed: "Held a session" } },
    parameters: z.object({
      task: z.string().min(1),
      reason: line,
      now: z.boolean().default(false),
      archive: z.boolean().default(false),
      defer: z.boolean().default(false),
      quote: quoteSchema.nullable().default(null),
      coveredBy: z.string().min(1).nullable().default(null),
    }),
    async execute({ task: id, reason, now, archive, defer, quote, coveredBy }, { threadId }) {
      const denied = notChief(threadId);
      if (denied) return denied;
      const thread = await bb.sdk.threads.get({ threadId: id }).catch(() => null);
      if (!thread) return refuse(`No thread ${id}.`);
      if (thread.parentThreadId !== store.id()) {
        return refuse("That thread is not your child. Tell the user it is theirs to hold from its own thread.");
      }
      if (archive && !now) return refuse("Archiving cuts the session: give now true with archive.");
      if (defer) {
        if (now) return refuse("A deferral lets the session end its turn at a safe point: give now false with defer.");
        if (!quote) return refuse("Only the user defers a task: quote their own words putting it off, or hold it without defer.");
        if (!(await saidByUser(quote))) return refuse(NOT_SAID);
        const task = await deps.readTask(id);
        if (!task) return refuse(`No task on thread ${id}: only a task is deferred.`);
        if (isDeferredHold(task.hold)) return refuse(heldRefusal(task.hold.how));
        // Always the user's to resume, Automatic or not: the deferral is their word.
        await hold(id, { how: HoldHow.deferred, by: "chief", why: reason, at: Date.now(), resumes: "user", quote });
        const working = await rest(id, `the user deferred it: ${reason}`);
        await deps.stopLanding(id);
        return `${working ? "Told the session to end its turn at a safe point" : "The session rests"}: the task reads Deferred, off the user's On you, until their word brings it back. Give the user its line ${taskRef(id)}, with the user's reason in one sentence.`;
      }
      if (!now) {
        if (!(await deps.readTask(id))) return refuse(`No task on thread ${id}: give now true to stop it.`);
        const { held } = await standing(id);
        if (held) return refuse(heldRefusal(held));
        const working = await store.pause(id, reason);
        const until = (await automaticOf(bb)) ? "your visor_chief_tell steer or the user's word resumes it" : "the user's word resumes it";
        return `${working ? "Told the session to end its turn at a safe point" : "The session rests"}: the task is held until ${until}. Give the user its line ${taskRef(id)}, with why in one sentence.`;
      }
      if (archive && quote) {
        if (!(await saidByUser(quote))) return refuse(NOT_SAID);
      } else if (archive && coveredBy) {
        const covered = await coverRefusal(id, coveredBy);
        if (covered) return refuse(covered);
      } else if (archive) {
        return refuse("Archiving removes the thread's worktrees: only on the user's ask, or under Automatic for a held task a landed task covers. Quote their words, give coveredBy, or hold without archive.");
      }
      const task = await deps.readTask(id);
      // A stop cuts a deferred session's turn and leaves the deferral: only the user's word ends it.
      const deferred = isDeferredHold(task?.hold);
      // The hold is written before the stop, so the plugin's idle handler never sends the session on in between.
      const held = { by: "chief" as const, why: reason, at: Date.now(), resumes: await resumesOf(), quote: null };
      if (!deferred) await hold(id, { how: HoldHow.stopped, ...held });
      // The stop waits for the first prompt to reach the session, which then keeps the ask for the resume.
      // An archived thread is never resumed, so its stop does not wait.
      if (!deferred && !archive && SETTING_UP.includes(await afterSetUp(id))) {
        // The session runs its first turn once set up: the hold is a pause, which nothing sends on.
        await hold(id, { how: HoldHow.paused, ...held });
        await deps.stopLanding(id);
        return `Thread ${id} is still being set up, so it was not stopped: a stop now loses its ask. It is paused instead: its first turn runs once set up, and nothing sends it on after. Hold it now again once visor_chief_tasks shows it working.`;
      }
      await bb.sdk.threads.stop({ threadId: id });
      // A hold stops the task's landing after its session, so a stop that fails leaves no held session at work.
      if (!deferred) await deps.stopLanding(id);
      const archived = archive ? (await bb.sdk.threads.archive({ threadId: id })).archivedThreadIds : [];
      if (coveredBy && !quote && archived.includes(id)) await deps.coverCards(id, coveredBy, reason);
      const after = await bb.sdk.threads.get({ threadId: id });
      // bb leaves a thread "stopping" when the machine cannot confirm the interrupt.
      const stopped = after.status === "idle" || after.status === "error";
      return [
        stopped ? `Stopped thread ${id}` : `Asked thread ${id} to stop; it is still ${after.status}. Check it again with visor_chief_tasks`,
        archive ? (archived.length > 0 ? ` and archived ${archived.join(", ")}.` : ", but nothing was archived.") : ".",
        !task
          ? " It holds no task, so nothing reads Held."
          : deferred
            ? " It stays deferred: only the user's word brings it back."
            : (await automaticOf(bb))
            ? " It is held, off the user's On you: your visor_chief_tell steer or the user's word resumes it."
            : " It reads Held, and you cannot decide on it or steer it until the user sends it on.",
        coveredBy && !quote
          ? ` Give the user its line ${taskRef(id)} and the line ${taskRef(coveredBy)} of the task that landed its whole scope, with your reason: ${reason}`
          : ` Give the user its line ${taskRef(id)}, with why you stopped it: ${reason}`,
      ].join("");
    },
  });
}
