// The machine's power state: when it last woke from sleep, as macOS's kernel records it, and whether it is fully awake.
import type { HostHandlers, SleepSpan } from "../model/index.js";
import { MAX, run } from "./run.js";

/** The kernel counts the wake in seconds and microseconds; the plugin counts in milliseconds. */
const MS_PER_SEC = 1000;
const US_PER_MS = 1000;

/**
 * The capabilities a full wake has and a DarkWake lacks: a DarkWake (Power Nap, a network wake) runs without Graphics
 * (Apple's IOPMLib, kIOPMCapabilityGraphics), and Network is what a turn needs.
 */
const FULL_WAKE_CAPABILITIES = ["Graphics", "Network"] as const;

/** The last wake from sleep, in epoch ms, from `sysctl kern.waketime` ("{ sec = 1796302996, usec = 537987 } Thu Dec ..."): 0 when the machine never slept. */
export async function lastWake(): Promise<number> {
  const { stdout } = await run("sysctl", ["-n", "kern.waketime"]);
  const found = /sec = (\d+), usec = (\d+)/.exec(stdout);
  if (!found) throw new Error(`sysctl kern.waketime answered what the plugin cannot read: ${stdout.trim()}`);
  return Number(found[1]) * MS_PER_SEC + Math.floor(Number(found[2]) / US_PER_MS);
}

/** Whether the machine is fully awake, from `pmset -g systemstate` ("Current System Capabilities are: CPU Graphics Audio Network"). */
export async function fullWake(): Promise<boolean> {
  const { stdout } = await run("pmset", ["-g", "systemstate"]);
  const found = /Current System Capabilities are:(.*)/.exec(stdout);
  if (!found) throw new Error(`pmset -g systemstate answered what the plugin cannot read: ${stdout.trim()}`);
  const capabilities = found[1]!.trim().split(/\s+/);
  return FULL_WAKE_CAPABILITIES.every((each) => capabilities.includes(each));
}

/**
 * What awk keeps of the power log: its first dated line, which says since when the log knows, and each sleep, wake or
 * boot, never a request for a wake ("Wake Requests").
 */
const POWER_LINES = "(!seen && /^[0-9]/) || /^[0-9-]+ [0-9:]+ [+-][0-9]+ (Sleep|DarkWake|Wake|Start)[ \\t][ \\t]/ { seen = 1; print }";
/** The date a line of the power log starts with: "2026-12-23 06:12:53 -0500". */
const POWER_DATE = /^(\d\S+) (\S+) ([+-]\d\d)(\d\d) /;
/** The event such a line tells of, after its date: "Sleep  Entering Sleep state ...". */
const POWER_EVENT = /^\S+ \S+ \S+ (Sleep|DarkWake|Wake|Start)\s\s/;
/** The events that end a sleep: a full wake, or a boot. A machine that enters or leaves a DarkWake still sleeps. */
const SLEEP_ENDS: readonly string[] = ["Wake", "Start"];

/** When a line of the power log was written, in epoch ms, or null for a line with no date. */
function loggedAt(text: string): number | null {
  const found = POWER_DATE.exec(text);
  return found ? Date.parse(`${found[1]}T${found[2]}${found[3]}:${found[4]}`) : null;
}

/** The sleeps the power log's events tell of, oldest first; one that has not ended ends at `now`. */
export function sleepsIn(events: string, now: number): SleepSpan[] {
  const spans: SleepSpan[] = [];
  let from: number | null = null;
  for (const text of events.split("\n")) {
    const event = POWER_EVENT.exec(text)?.[1];
    const at = loggedAt(text);
    if (event === undefined || at === null) continue;
    if (!SLEEP_ENDS.includes(event)) from ??= at;
    else if (from !== null) {
      spans.push({ from, to: at });
      from = null;
    }
  }
  return from === null ? spans : [...spans, { from, to: now }];
}

/** Since when the power log knows, and its sleeps, from `pmset -g log`: awk keeps its few power lines, as the whole log is about 90 MB. */
async function powerLog(): Promise<{ knownFrom: number; spans: SleepSpan[] }> {
  const { stdout } = await run("bash", ["-o", "pipefail", "-c", `pmset -g log | LC_ALL=C awk '${POWER_LINES}'`], { maxBuffer: MAX });
  const knownFrom = loggedAt(stdout);
  if (knownFrom === null) throw new Error("pmset -g log answered no dated line");
  return { knownFrom, spans: sleepsIn(stdout, Date.now()) };
}

export const wakeHandlers: Pick<HostHandlers, "lastWake" | "sleeps"> = {
  lastWake: async () => {
    const [at, full] = await Promise.all([lastWake(), fullWake()]);
    return { at, fullWake: full };
  },
  sleeps: async ({ since }) => {
    const { knownFrom, spans } = await powerLog();
    return { knownFrom, spans: spans.filter((span) => span.to >= since) };
  },
};
