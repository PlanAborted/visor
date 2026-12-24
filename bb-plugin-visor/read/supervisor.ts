// Whose a session is: the chief drives the tasks it started, and a swarm's lead drives its parts.
import type { Task } from "../model/index.js";

/** Whether a session takes a place under the session cap: a task of the chief's, and each part of a swarm. */
export function countsUnderCap(task: Pick<Task, "part"> | null, thread: { parentThreadId?: string | null }, chiefId: string): boolean {
  return thread.parentThreadId === chiefId || Boolean(task?.part);
}
