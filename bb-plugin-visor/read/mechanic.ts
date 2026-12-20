// A mechanic task: an ask that names every act and writes no file outside its storage, which its session runs at once. It has no intent,
// plan, steps, report or pull request: it asks through Go cards and question cards, and ends on visor_finish.
import type { Task } from "../model/index.js";

export const MECHANIC_RUNS =
  "This is a mechanic task: it runs the ask at once, with no intent, brief, plan, steps, report or pull request, and writes no file outside its storage. Do each act the ask names: one that posts in the user's name or acts on a real system goes through visor_go, with the value it writes in the command when you worked it out, and a choice only the user can make goes through visor_ask. Then end with visor_finish and its short report, with left naming each part of the ask you did not do.";

/** Why a tool of the planned flow refuses this task, or null when the task is not a mechanic one. */
export function mechanicRefusal(task: Pick<Task, "kind"> | null | undefined): string | null {
  return task?.kind === "mechanic" ? MECHANIC_RUNS : null;
}
