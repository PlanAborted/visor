// A task read that lands only in batches of the bound, to prove a read over every open task holds at most AT_ONCE reads
// in flight and still reads every task.
import { AT_ONCE } from "../../kernel/index.js";
import { taskSchema, type Task } from "../../model/index.js";

/** More open tasks than a read holds at once, so a read of all at once goes past the bound. */
export const MANY_OPEN = Array.from({ length: AT_ONCE * 3 + 1 }, (_, index) => `thr_${index}`);

/** How long a held read waits for its batch before it fails: far past a batch whose reads started together. */
const HELD_MS = 1000;

/**
 * Each read lands once the bound's worth of reads are in flight (or the last one started), a turn later, so every read
 * started meanwhile counts: read one after another, the first waits past HELD_MS and fails.
 */
export function batchedReads(open: readonly string[]) {
  const read = new Set<string>();
  const waiting: (() => void)[] = [];
  let inFlight = 0;
  let most = 0;
  const readTask = (threadId: string) =>
    new Promise<Task | null>((resolve, reject) => {
      read.add(threadId);
      setTimeout(() => reject(new Error(`${threadId} waited for a batch that never filled`)), HELD_MS).unref();
      inFlight += 1;
      most = Math.max(most, inFlight);
      waiting.push(() => {
        inFlight -= 1;
        resolve(taskSchema.parse({}));
      });
      if (waiting.length === AT_ONCE || read.size === open.length)
        setTimeout(() => {
          for (const release of waiting.splice(0)) release();
        });
    });
  return { readTask, read, most: () => most };
}
