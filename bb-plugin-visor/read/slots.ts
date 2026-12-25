// A heavy-suite slot at risk: one whose queue holds other tasks up. One rule for the chief's notice
// (domains/ranks, tellChief) and the Overview's Stuck or at risk tile.
import type { SlotRun } from "../model/index.js";

const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60_000;
/**
 * A wait the chief hears of. Of the 69 waits ~/.cache/heavy-suite.waits held on 2026-12-04, the median was 92 s, a
 * quarter ran past 259 s and the longest 1141 s; past 5 min is that worst quarter, and the 838 s wait of 2026-12-04
 * would have reached the chief 9 min before it ended.
 */
const SLOT_WAIT_LONG_MINUTES = 5;
export const SLOT_WAIT_LONG_MS = SLOT_WAIT_LONG_MINUTES * MS_PER_MINUTE;

/** A run on a slot, named by the task whose folder it runs in, or by none. */
export type SlotQueueLine = Pick<SlotRun, "slot" | "swarm" | "state" | "since"> & { task: string | null };

/** One slot as heavy-suite keeps it: each swarm has a heavy, a commit and a gallery slot of its own, and every other task shares three. */
export const slotKey = ({ slot, swarm }: Pick<SlotRun, "slot" | "swarm">): string => `${slot}@${swarm}`;

/** The runs on each slot, in the queue's order. */
export const bySlot = <Line extends SlotQueueLine>(lines: readonly Line[]): Line[][] =>
  [...new Set(lines.map(slotKey))].map((key) => lines.filter((line) => slotKey(line) === key));

/** One slot's queue: who holds it, and the runs that wait on it from another task than the slot's, in the queue's order. */
export interface SlotQueue<Line extends SlotQueueLine> {
  slot: SlotRun["slot"];
  swarm: SlotRun["swarm"];
  holder: Line | undefined;
  waiting: Line[];
  /** A waiter past SLOT_WAIT_LONG_MS: the queue holds other tasks up. Shorter waits are runs that take turns, however many. */
  atRisk: boolean;
}

/**
 * Each slot's queue. A run waiting behind its own task's run holds no other task up, so only waiters from another
 * task, or from no task, count. The slot's task is its holder's, or, between one holder and the next, the first
 * waiter's, which takes the slot next.
 */
export function slotQueues<Line extends SlotQueueLine>(lines: readonly Line[], now: number): SlotQueue<Line>[] {
  return bySlot(lines).map((own) => {
    const { slot, swarm } = own[0]!;
    const holder = own.find((line) => line.state === "holds");
    const queued = own.filter((line) => line.state === "waits");
    const slotTask = (holder ?? queued[0])?.task ?? null;
    const waiting = queued.filter((line) => line.task === null || line.task !== slotTask);
    return { slot, swarm, holder, waiting, atRisk: waiting.some((line) => now - line.since * MS_PER_SECOND >= SLOT_WAIT_LONG_MS) };
  });
}
