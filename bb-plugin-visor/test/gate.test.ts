// The second visor a gate is walked on (bin/gate-bb): its stand-in for gh answers the plugin's own reads and merge of the
// sample pull request, and its samples load, with a command that writes nothing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import entry from "../host.js";
import { tempDir } from "./support/repo.js";

const SEED = fileURLToPath(new URL("../../ui-gallery/seed", import.meta.url));

interface Read {
  url: string;
  state: string;
  head: string;
  approvedBy: string[];
  comments: unknown[];
}

test("a merge press on the sample pull request reads it, merges it at the commit shown, and reads it merged", async (t) => {
  const path = tempDir(t, "gate-");
  mkdirSync(join(path, ".git"));
  const gh = join(SEED, "stub-gh.mjs");
  const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<Read>>;
  const before = await handlers.pullStatus!({ path, gh });
  assert.deepEqual([before.state, before.approvedBy, before.comments], ["open", ["Marie"], []]);
  await handlers.mergePull!({ path, gh, url: before.url, head: before.head, login: "" });
  assert.equal((await handlers.pullStatus!({ path, gh })).state, "merged");
});

test("the gate's five samples load, and the command among them only prints", () => {
  const out = execFileSync("python3", ["-I", join(SEED, "seeds.py")], { env: { ...process.env, VISOR_SEEDS: "gate" }, encoding: "utf8", maxBuffer: Infinity });
  const seeds = Object.values((JSON.parse(out) as { seeds: Record<string, { task: { decisions?: { command?: string | null }[] } }> }).seeds);
  assert.equal(seeds.length, 5);
  const commands = seeds.flatMap(({ task }) => (task.decisions ?? []).flatMap(({ command }) => command ?? []));
  assert.equal(commands.length, 1);
  assert.match(commands[0]!, /^cd '\/tmp' \|\| exit 1\necho '[^']*'$/);
});
