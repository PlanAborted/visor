// A host call that bb timed out across the machine's sleep: it logs no warning, while one timed out awake still warns.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createFakePluginHost } from "@get-bb/plugin-sdk/testing";
import { hostClient } from "../model/index.js";
import { CutBySleep, HOST_TIMEOUT, repeatedRead, sleepAware, warnAwake } from "../model/sleep.js";
import entry from "../host.js";

/** A host whose repoRoot call times out as bb reports it, on a machine last woken at `woke`. */
function timingOut(t: TestContext, woke: () => number) {
  const { bb, harness } = createFakePluginHost({
    pluginId: "visor",
    experimental_callHostRpc: async (call) => {
      if (call.method === "lastWake") return { at: woke(), fullWake: true };
      throw new Error(HOST_TIMEOUT);
    },
  });
  t.after(() => harness.dispose());
  return { bb, harness, host: sleepAware(hostClient(bb)) };
}

/** Run a job's read as the jobs do: a failure is logged through warnAwake. */
async function jobRead(bb: ReturnType<typeof timingOut>["bb"], host: ReturnType<typeof timingOut>["host"]): Promise<unknown> {
  return host.call("repoRoot", { path: "/repo" }, { hostId: "host_1" }).catch((cause: unknown) => {
    warnAwake(bb.log, "thr_1's repos are not read for main's health", cause);
    return cause;
  });
}

test("a host call timed out across the machine's sleep is cut by it, and the job logs no warning", async (t) => {
  // The fake answers within the millisecond the call started, so the wake is a millisecond on.
  const { bb, harness, host } = timingOut(t, () => Date.now() + 1);
  assert.ok((await jobRead(bb, host)) instanceof CutBySleep);
  assert.deepEqual(harness.logEntries.filter((line) => line.level === "warn"), []);
  assert.match(harness.logEntries.at(-1)?.message ?? "", /cut by the machine's sleep/);
});

test("a host call timed out while the machine was awake is no sleep's, and the job warns", async (t) => {
  const { bb, harness, host } = timingOut(t, () => 0);
  assert.ok(!((await jobRead(bb, host)) instanceof CutBySleep));
  assert.match(harness.logEntries.find((line) => line.level === "warn")?.message ?? "", new RegExp(HOST_TIMEOUT));
});

test("the host reads the machine's last wake from kern.waketime", { skip: process.platform !== "darwin" }, async () => {
  const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<{ at: number }>>;
  const sec = Number(/sec = (\d+)/.exec(execFileSync("sysctl", ["-n", "kern.waketime"], { encoding: "utf8" }))?.[1]);
  const { at } = await handlers.lastWake!({});
  assert.equal(Math.floor(at / 1000), sec);
});

test("the host reads a full wake from pmset's capabilities: Graphics and Network present", { skip: process.platform !== "darwin" }, async () => {
  const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<{ fullWake: boolean }>>;
  const capabilities = /Current System Capabilities are:(.*)/.exec(execFileSync("pmset", ["-g", "systemstate"], { encoding: "utf8" }))?.[1]?.trim().split(/\s+/) ?? [];
  const { fullWake } = await handlers.lastWake!({});
  assert.equal(fullWake, capabilities.includes("Graphics") && capabilities.includes("Network"));
});

test("a read that fails again and again is logged once for each cause, and again once it landed", () => {
  const lines: string[] = [];
  const reads = repeatedRead({ warn: (line: string) => void lines.push(line), info: () => undefined } as never);
  for (const cause of ["gone", "gone", "offline", "offline"]) reads.failed("the folder is not read", cause);
  reads.landed("the folder is not read");
  reads.failed("the folder is not read", "offline");
  assert.deepEqual(lines, ["gone", "offline", "offline"].map((cause) => `the folder is not read: ${cause}`));
});
