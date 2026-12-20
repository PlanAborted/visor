// The machine's power state: when it last woke from sleep, as macOS's kernel records it, and whether it is fully awake.
import type { HostHandlers } from "../model/index.js";
import { run } from "./run.js";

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

export const wakeHandlers: Pick<HostHandlers, "lastWake"> = {
  lastWake: async () => {
    const [at, full] = await Promise.all([lastWake(), fullWake()]);
    return { at, fullWake: full };
  },
};
