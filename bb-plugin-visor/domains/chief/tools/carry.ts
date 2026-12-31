// The chief's visor_chief_carry_over: what the chief keeps across a reset of its context.
import { z } from "zod";
import { CHIEF_CHANGED, line } from "../../../model/index.js";
import { refuse } from "../../../kernel/index.js";
import { notesLeftOut, numbered, oldestNotes } from "../instructions.js";
import { NOT_SAID, quoteSchema, type ChiefToolKit } from "./kit.js";

const HOLDS_WORK_NEEDED =
  "Say in holdsWork whether the note holds work or an idea the user gave, for now or for later: true or false, on each note. If your visor_chief_carry_over shows no holdsWork, pass it anyway; if it is still refused, tell the user your session must restart.";

export function registerCarryOver(kit: ChiefToolKit): void {
  const { deps, store, notChief, saidByUser } = kit;
  const { bb } = deps;
  bb.agents.registerTool({
    name: "visor_chief_carry_over",
    description:
      "Keep short-lived state you would need after your context is cleared and no record holds, such as a resume that waits or a dated reminder: the tasks and the decision record already stay. Work or an idea the user gave is never a note, as they cannot see it here: save it with visor_chief_start and later, in the turn they give it, and it stands under their For later. holdsWork says on each note whether it holds such work, and true is refused. Each note names in until the date or event that ends it. A correction of how you work, or a wish that always holds, is no note: it is a fault in your setup, so start or steer a setup task with visor_chief_start that makes it hold by design. Nor is a decision of the user's that lasts: visor_chief_keep keeps it. notes adds to the notes you keep; a kept note leaves only when you name its number in drop, once it no longer holds. While your reset is asked, and with reset, name every kept note's number in keep or drop. Your next context holds them in its instructions. Notes that pass bb's limit on your instructions are kept too: the answer names the oldest ones, which your instructions leave out and visor_chief_tasks gives whole in notesLeftOut. reset, only on the user's ask with quote their own words asking for it, also clears your context at the end of this turn: keep your notes in the same call.",
    presentation: { label: { pending: "Keeping notes for after the reset", completed: "Kept notes for after the reset" } },
    parameters: z.object({
      notes: z.array(z.object({ note: line, until: line.nullable().default(null), holdsWork: z.boolean({ error: HOLDS_WORK_NEEDED }) })).default([]),
      drop: z.array(z.number().int().min(1)).default([]),
      keep: z.array(z.number().int().min(1)).default([]),
      reset: z.boolean().default(false),
      quote: quoteSchema.nullable().default(null),
    }),
    async execute({ notes, drop, keep, reset, quote }, { threadId }) {
      const denied = notChief(threadId);
      if (denied) return denied;
      if (notes.length === 0 && drop.length === 0 && keep.length === 0 && !reset) return refuse("Give the notes to add, the numbers of kept notes to drop or keep, or both.");
      if (reset) {
        if (!quote) return refuse("A reset is only on the user's ask: quote their words asking for it.");
        if (!(await saidByUser(quote))) return refuse(NOT_SAID);
      }
      const work = notes.filter((each) => each.holdsWork).map((each) => each.note);
      if (work.length > 0) {
        return refuse(`The user cannot see work kept in a note: ${work.join(" / ")}. Save each with visor_chief_start and later, with their words that gave it as quote: it then stands under their For later.`);
      }
      const standing = notes.filter((each) => each.until === null).map((each) => each.note);
      if (standing.length > 0) {
        return refuse(
          `A note with no end is a standing rule: ${standing.join(" / ")}. Start or steer a setup task with visor_chief_start that makes it hold by design, or name the date or event that ends the note.`,
        );
      }
      const carry = store.carry();
      const unknown = [...drop, ...keep].filter((number) => number > carry.length);
      if (unknown.length > 0) return refuse(`You keep ${carry.length} notes: there is no note ${unknown.join(", ")}.`);
      const both = keep.filter((number) => drop.includes(number));
      if (both.length > 0) return refuse(`Note ${both.join(", ")} is in keep and in drop: name each note in one.`);
      // At a reset, the plugin's or the user's, every note is read again: one that no longer holds would ride into every next context.
      if (reset || (await deps.resetAsked(threadId))) {
        const unread = carry.map((_note, index) => index + 1).filter((number) => !keep.includes(number) && !drop.includes(number));
        if (unread.length > 0) {
          return refuse([`Your reset is asked: name each kept note in keep or drop. Not named yet:`, ...numbered(carry).filter((_note, index) => unread.includes(index + 1))].join("\n"));
        }
      }
      // A note leaves only when the chief drops it by its number: a call that only adds loses nothing.
      const kept = carry.filter((_note, index) => !drop.includes(index + 1));
      const next = [...new Set([...kept, ...notes.map(({ note, until }) => `${note} (until ${until})`)])];
      if (reset && !(await deps.askReset(threadId))) return refuse("Resets are off in the settings (resetAt 0): tell the user, and keep your notes without reset.");
      await store.setCarry(next);
      bb.realtime.publish(CHIEF_CHANGED, {});
      const leftOut = notesLeftOut(next, store.talk(), deps.always());
      const held =
        leftOut === 0
          ? "and your next context holds them in its instructions"
          : `and your instructions have no room for ${oldestNotes(leftOut)}, which visor_chief_tasks gives whole in notesLeftOut: drop each note that no longer holds`;
      const listed = [`You keep ${next.length} notes, ${held}:`, ...numbered(next)].join("\n");
      return reset ? `${listed}\nYour context is cleared at the end of this turn: tell the user in one line, and end it.` : listed;
    },
  });
}
