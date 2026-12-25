// What a view says while it does not know what stands now: one set of words for the task list, the Overview, the chief's
// page, a task's page and the decisions.
import { count } from "../model";
import { leftSaid, whenSaid } from "./time";

const NO_ANSWER = "visor gets no answer from bb";

/** The quiet line of a page that stays as it was while bb reconnects. */
export const reconnectingSaid = (asOf: number, now: number): string => `Reconnecting, as of ${leftSaid(asOf, now)}`;
/** The same before anything was read: there is nothing to give a time of. */
export const RECONNECTING = "Reconnecting…";

/** What needs the user, once it is not known. */
export const NOT_KNOWN = "What needs you now is not known";
export const notKnownSince = (asOf: number, now: number): string => `Not known since ${leftSaid(asOf, now)}`;
/** When what is shown was last known to stand so. */
export const lastRead = (asOf: number, now: number): string => `Last read ${whenSaid(asOf, now)}`;
/** Since when a page that stays as it was is not read, and why: bb's own reason where it refused, null where it gives no answer. */
export const notReadSince = (asOf: number, why: string | null, now: number): string => `Not read since ${leftSaid(asOf, now)}: ${why ?? `${NO_ANSWER}.`}`;
/** Why a view has nothing to show yet. */
export const NO_ANSWER_YET = `${NO_ANSWER}. It tries again by itself.`;

/** Why the Overview cannot say what needs the user, and how many things did when it was last read. bb is asked again by itself only where it gave no answer. */
export function lostWhy({ asOf, why, waited, now }: { asOf: number; why: string | null; waited: number; now: number }): string {
  const needed = `${waited === 0 ? "Nothing" : count(waited, "thing")} needed you ${whenSaid(asOf, now)}.`;
  return why === null ? `${NO_ANSWER}, so neither this page nor your phone can tell you. ${needed} It tries again by itself.` : `bb did not give the tasks: ${why.replace(/\.$/, "")}. ${needed}`;
}
