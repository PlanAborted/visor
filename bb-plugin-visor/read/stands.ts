// Whether a decision of the record still holds: nobody took it back, no later answer to the same question replaced it,
// and a plan's choice still has its plan in force.
import type { DecisionRecord } from "../model/index.js";
import { PLAN_APPROVED } from "./presses.js";

/** Whether the same question of the same task was answered again since. */
export const answeredAgain = (record: DecisionRecord, records: readonly DecisionRecord[]): boolean =>
  record.item !== null && record.threadId !== null && records.some((each) => each.threadId === record.threadId && each.item === record.item && each.at > record.at);

/**
 * Whether a plan's choice went with its plan: the choice's own record names no item, so it stands only while the plan
 * recorded just before it stands and no later plan of the task was approved.
 */
export function planGone(choice: DecisionRecord, records: readonly DecisionRecord[]): boolean {
  if (choice.kind !== "plan-choice" || choice.threadId === null) return false;
  const plans = records.filter((each) => each.kind === "plan" && each.threadId === choice.threadId);
  const own = plans.filter((each) => each.at <= choice.at).at(-1);
  return !own || own.overruled || plans.some((each) => each.at > choice.at && !each.overruled && each.choice === PLAN_APPROVED);
}

export const stands = (record: DecisionRecord, records: readonly DecisionRecord[]): boolean =>
  !record.overruled && !answeredAgain(record, records) && !planGone(record, records);
