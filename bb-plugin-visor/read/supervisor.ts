// Whose a session is: the chief drives the tasks it started, and a swarm's lead drives its parts.
import type { Task } from "../model/index.js";

/** The thread that decides what waits on a task in the user's place: the lead of a swarm's part, else the chief, or null with neither. */
export const supervisorOf = (task: Pick<Task, "part"> | null, chiefId: string | null): string | null => task?.part?.lead ?? chiefId;

/** Whether a session takes a place under the session cap: a task of the chief's, a swarm's lead among them. Its parts take none: SWARM_PARTS_MAX limits them for each swarm. */
export function countsUnderCap(task: Pick<Task, "part"> | null, thread: { parentThreadId?: string | null }, chiefId: string): boolean {
  return thread.parentThreadId === chiefId && !task?.part;
}
