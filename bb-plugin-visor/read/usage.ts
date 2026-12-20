// The providers' usage windows, as the Overview's Usage tile reads them: how much is used, how much of the window has
// passed, and where the window ends at the pace so far: past its whole, when it runs out and how long before its reset.
import type { ProviderUsage, UsageWindow } from "../model/index.js";
import { agoAt } from "./time.js";

/** A window's whole, in percent. */
const WHOLE = 100;
/**
 * How long a window runs before its pace says anything: in its first half hour a turn or two moves its use by several
 * points, so a projection from them swings past 100% and back. Half an hour is a tenth of a five-hour window.
 */
const PACE_FROM_MINUTES = 30;
const MS_PER_MINUTE = 60_000;
export const PACE_FROM_MS = PACE_FROM_MINUTES * MS_PER_MINUTE;

export interface WindowRead {
  label: string;
  usedPercent: number;
  /** How much of the window has passed, 0 to 1; null when its length or reset is not known. */
  passed: number | null;
  /** The use the window ends at if its pace holds, in percent, past 100 when it runs out; null when not projected. */
  paceEnd: number | null;
  /** When it runs out at this pace (now, once spent); null when it does not. */
  runsOutAt: number | null;
  resetsAt: number | null;
}

/** One window as the tile reads it at a moment. */
export function windowReadOf(window: UsageWindow, now: number): WindowRead {
  const { label, usedPercent, resetsAt, lengthMs } = window;
  const read = { label, usedPercent, resetsAt, passed: null, paceEnd: null, runsOutAt: usedPercent >= WHOLE ? now : null };
  if (lengthMs === null || resetsAt === null) return read;
  const elapsed = Math.min(lengthMs, Math.max(0, lengthMs - (resetsAt - now)));
  const passed = elapsed / lengthMs;
  if (elapsed < PACE_FROM_MS || usedPercent >= WHOLE) return { ...read, passed };
  const paceEnd = usedPercent / passed;
  const runsOutAt = paceEnd > WHOLE ? now + ((WHOLE - usedPercent) / usedPercent) * elapsed : null;
  return { ...read, passed, paceEnd, runsOutAt };
}

/** What a window's line under its bar says: when it runs out, or where it ends, and when it resets. */
export function windowLine(read: WindowRead, now: number): string {
  const reset = read.resetsAt === null ? null : `resets in ${agoAt(now, read.resetsAt)}`;
  if (read.runsOutAt !== null && read.resetsAt !== null) {
    if (read.runsOutAt <= now) return `spent, ${reset}`;
    return `runs out in ${agoAt(now, read.runsOutAt)}, ${agoAt(read.runsOutAt, read.resetsAt)} before the reset`;
  }
  return [read.paceEnd === null ? null : `ends near ${Math.round(read.paceEnd)}%`, reset].filter((part) => part !== null).join(" · ");
}

/** The providers whose usage bb could not read here (unauthenticated, expired, an error), with why in bb's word. */
export const unreadProviders = (usage: readonly ProviderUsage[]): ProviderUsage[] => usage.filter((provider) => provider.status !== "ok");

/** The soonest a window runs out, or null when none does at its pace. */
export function soonestOut(reads: readonly WindowRead[]): number | null {
  const outs = reads.flatMap((read) => (read.runsOutAt === null ? [] : [read.runsOutAt]));
  return outs.length > 0 ? Math.min(...outs) : null;
}
