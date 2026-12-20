// A task's brief: what the task is about, which the user reads before any question of the session's.
import type { Task } from "../model/index.js";
import { RECORD_ORDER } from "./grounding.js";
import { isAgreed } from "./interview.js";

export const NO_BRIEF =
  `Write the task's brief with visor_brief first: the user reads what the task is about before any question. ${RECORD_ORDER}`;

/**
 * Why a question of the session's waits for the brief, or null when the task has one or needs none: a mechanic task,
 * which asks with no brief, and a quick one, whose ask names its change. A thread with no task yet has no brief.
 */
export function briefRefusal(task: Pick<Task, "kind" | "brief" | "tier"> | null | undefined): string | null {
  return task?.kind !== "mechanic" && task?.tier?.level !== "quick" && !task?.brief ? NO_BRIEF : null;
}

/** Whether the brief opens: the user still learns what the task is about, as the intent is neither agreed nor taken as stated. */
export function briefOpensOf(task: Pick<Task, "interview">): boolean {
  return !(task.interview?.asStated || isAgreed(task.interview));
}
