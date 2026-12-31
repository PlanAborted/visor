// What a view says while it does not know what stands now: one set of words for the task list, the Overview, the chief's
// page, a task's page and the decisions.
import { count } from "../model/index.js";
import { leftSaid, whenSaid } from "./time.js";

const NO_ANSWER = "visor gets no answer from bb";

/** The quiet line of a page that stays as it was while bb reconnects. */
export const reconnectingSaid = (asOf: number, now: number): string => `Reconnecting, as of ${leftSaid(asOf, now)}`;
/** The same before anything was read: there is nothing to give a time of. */
export const RECONNECTING = "Reconnecting…";

export const NOT_KNOWN = "What needs you now is not known";
/** The list's line, which has room for no more: bb's own reason where it refused, null where it gives no answer. */
export const notKnownSince = (asOf: number, why: string | null, now: number): string => `Not known since ${leftSaid(asOf, now)}: ${why?.replace(/\.$/, "") ?? NO_ANSWER}. It tries again by itself.`;
export const lastRead = (asOf: number, now: number): string => `Last read ${whenSaid(asOf, now)}`;
/** Since when a page that stays as it was is not read, and why: bb's own reason where it refused, null where it gives no answer. */
export const notReadSince = (asOf: number, why: string | null, now: number): string => `Not read since ${leftSaid(asOf, now)}: ${why ?? `${NO_ANSWER}.`}`;
/** Open tasks whose last read failed: what the page draws of them is from before, and says so by name. */
export const notReadAgain = (names: readonly string[]): string => (names.length === 1 ? `${names[0]} was not read again. It is drawn as it was before.` : `${count(names.length, "task")} were not read again. They are drawn as they were before.`);
export const NO_ANSWER_YET = `${NO_ANSWER}. It tries again by itself.`;

/** Why the Overview cannot say what needs the user, and how many things did when it was last read. */
export function lostWhy({ asOf, why, waited, now }: { asOf: number; why: string | null; waited: number; now: number }): string {
  const needed = `${waited === 0 ? "Nothing" : count(waited, "thing")} needed you ${whenSaid(asOf, now)}.`;
  const cause = why === null ? `${NO_ANSWER}, so neither this page nor your phone can tell you` : `bb did not give the tasks: ${why.replace(/\.$/, "")}`;
  return `${cause}. ${needed} It tries again by itself.`;
}
