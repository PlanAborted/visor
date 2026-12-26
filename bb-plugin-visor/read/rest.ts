// The reason a session or the chief gave for a rest: when the task's record ends it.
import type { Task } from "../model/index.js";
import { moveOf, restOn } from "./move.js";

/** The task without a reason that explains a move its record no longer shows, so no later rest is read by an old one. */
export function withoutPastRest(task: Task): Task {
  if (!task.rest) return task;
  return restOn(task, moveOf({ ...task, rest: null }, { working: false, pending: false })) ? task : { ...task, rest: null };
}
