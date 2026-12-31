// The machine's sleep: a host call or a socket that the sleep cut short is no failure. It resumes after the wake, so
// it logs no warning and reaches the chief as no fault.
import type { PluginLogger } from "@get-bb/plugin-sdk";
import { z } from "zod";
import type { HostClient } from "./host-contract.js";
import { messageOf } from "../kernel/cli.js";

/** What bb's server answers when a host call outlived its timeout: on a sleeping Mac, the timer runs out during the sleep. */
export const HOST_TIMEOUT = "Timed out waiting for command result";
/**
 * What bb's host daemon answers when a host plugin call outlived its deadline, before or after it reached the plugin's
 * worker: "host plugin call <id> exceeded its deadline" or "... reached its deadline before dispatch".
 */
const HOST_DEADLINE = /host plugin call \S+ (exceeded its deadline|reached its deadline before dispatch)/;
const timedOut = (cause: unknown) => messageOf(cause).includes(HOST_TIMEOUT) || HOST_DEADLINE.test(messageOf(cause));
/** How long the read of the last wake may take: sysctl answers in milliseconds, and the host is awake when it is asked. */
const WAKE_READ_MS = 10_000;

/**
 * How long after the machine's wake its network may still be coming up: a call that fails within it is no fault. Measured
 * on Slack's link, it opened at most 32 s after a wake (2026-12-07); twice that leaves room for a slower network.
 */
export const NETWORK_AFTER_WAKE_MS = 60_000;

/** One sleep of the machine, in epoch ms: from when it fell asleep to its next full wake. */
export const sleepSpanSchema = z.object({ from: z.number().int(), to: z.number().int() });
export type SleepSpan = z.infer<typeof sleepSpanSchema>;

/** A host call or a link that started before the machine's last wake: the sleep cut it, and nothing failed. */
export class CutBySleep extends Error {
  public constructor(what: string, cause: unknown) {
    super(`${what} was cut by the machine's sleep: ${messageOf(cause)}`, { cause });
    this.name = "CutBySleep";
  }
}

/** Whether the machine slept since `since` (epoch ms): its last wake came after it. A host that cannot say counts as awake. */
export async function sleptSince(host: HostClient, hostId: string, since: number): Promise<boolean> {
  const woke = await host.call("lastWake", {}, { hostId, timeoutMs: WAKE_READ_MS }).catch(() => null);
  return woke !== null && woke.at > since;
}

/**
 * Whether the machine is fully awake (not in a DarkWake) and has been for NETWORK_AFTER_WAKE_MS, so its network is up.
 * A host that cannot say counts as not awake: the caller asks again later.
 */
export async function awakeWithNetwork(host: HostClient, hostId: string): Promise<boolean> {
  const woke = await host.call("lastWake", {}, { hostId, timeoutMs: WAKE_READ_MS }).catch(() => null);
  return woke !== null && woke.fullWake && Date.now() - woke.at >= NETWORK_AFTER_WAKE_MS;
}

/** The host client whose calls reject with CutBySleep when bb timed them out across a sleep of the machine. */
export function sleepAware(host: HostClient): HostClient {
  const call = (async (method: string, input: never, options: { hostId: string }) => {
    const started = Date.now();
    try {
      return await host.call(method as never, input, options as never);
    } catch (cause) {
      if (timedOut(cause) && (await sleptSince(host, options.hostId, started))) throw new CutBySleep(method, cause);
      throw cause;
    }
  }) as HostClient["call"];
  return {
    call,
    experimental_onWorkerExit: (handler) => host.experimental_onWorkerExit(handler),
    experimental_onSignal: (signal, handler) => host.experimental_onSignal(signal, handler),
  };
}

/** Log a failure as a warning, or, when the sleep cut it, as a line of information: the next run does it again. */
export function warnAwake(log: PluginLogger, what: string, cause: unknown): void {
  if (cause instanceof CutBySleep) log.info(`${what}: ${cause.message}; the next run reads it again`);
  else log.warn(`${what}: ${String(cause)}`);
}

/** Logs a read that runs again and again: a failure once, until its cause is another or a read of the same thing lands. */
export function repeatedRead(log: PluginLogger) {
  const said = new Map<string, string>();
  return {
    failed(what: string, cause: unknown): void {
      if (said.get(what) === String(cause)) return;
      said.set(what, String(cause));
      warnAwake(log, what, cause);
    },
    landed: (what: string): void => void said.delete(what),
  };
}
