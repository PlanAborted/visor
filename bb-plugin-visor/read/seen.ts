// Whether the user looked at what a task asks of them: its mark on the list is then a ring, on every device, until the
// ask changes or waits for long.
import type { Seen, Task } from "../model/index.js";
import type { ThreadState } from "./move.js";
import { pageAsks } from "./page.js";

/** How long an ask the user looked at stays quiet, in ms: a day later it stands out again, as nobody took it. */
export const SEEN_QUIET_MS = 24 * 60 * 60 * 1000;

const quiet = (seen: Seen | undefined, key: string, now: number) => (seen?.[key] ?? 0) + SEEN_QUIET_MS > now;

/** Of these asks, the ones to write down as seen: not seen yet, or so long ago that they stand out again. */
export const unseenOf = (keys: readonly string[], seen: Seen | undefined, now: number): string[] => keys.filter((key) => !quiet(seen, key, now));

/** Whether everything the task asks was looked at. A task that asks nothing by name (a session that stopped) never is. */
export function isSeen(task: Task, thread: ThreadState, seen: Seen | undefined, now: number): boolean {
  const asks = pageAsks(task, thread);
  return asks.length > 0 && asks.every((ask) => quiet(seen, ask.key, now));
}
