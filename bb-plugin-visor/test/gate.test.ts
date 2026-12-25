// The second visor a gate is walked on (bin/gate-bb): its stand-in for gh answers the plugin's own reads and merge of the
// sample pull request, and its samples load, with a command that writes nothing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { hostname } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import entry from "../host.js";
import { taskSchema } from "../model/index.js";
import { moveOf } from "../read/move.js";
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
  const seeds = Object.values(samples("gate")) as { task: { decisions?: { command?: string | null }[] } }[];
  assert.equal(seeds.length, 5);
  const commands = seeds.flatMap(({ task }) => (task.decisions ?? []).flatMap(({ command }) => command ?? []));
  assert.equal(commands.length, 1);
  assert.match(commands[0]!, /^cd '\/tmp' \|\| exit 1\necho '[^']*'$/);
});

/** What the samples of a name hold, as bin/gate-bb sets them. */
const samples = (name: string) =>
  (JSON.parse(execFileSync("python3", ["-I", join(SEED, "seeds.py")], { env: { ...process.env, VISOR_SEEDS: name }, encoding: "utf8", maxBuffer: Infinity })) as { seeds: Record<string, Sample> }).seeds;
interface Sample {
  project: string;
  task: object;
  live?: string;
  archive?: boolean;
  until?: number;
}

/** How each practice project lands, as bin/gate-bb sets it. */
const LANDS: Record<string, "main" | "pull-request"> = { kit: "main", shop: "pull-request" };

test("the sample day fills every group of the list, plays only scenes that are written, and its one command only prints", () => {
  const day = samples("day");
  const scenes = JSON.parse(readFileSync(join(SEED, "scenes.json"), "utf8")) as Record<string, { line: string; loops?: boolean; error?: string }>;
  const groups: Record<string, string[]> = {};
  for (const [name, { task, project, live, archive = false, until }] of Object.entries(day)) {
    const scene = live === undefined ? null : scenes[live];
    if (live !== undefined) assert.ok(scene, `${name} plays ${live}, which scenes.json does not hold`);
    const group = until ? "until a date" : moveOf({ ...taskSchema.parse(task), landing: LANDS[project] ?? null }, { working: scene?.loops === true, pending: live === "asks", archived: archive }).group;
    (groups[group] ??= []).push(name);
  }
  // Enough at once that the list scrolls on a phone, with several in each group.
  for (const [group, least] of Object.entries({ "needs-you": 7, working: 4, waiting: 5, resting: 5, "until a date": 1 })) assert.ok((groups[group]?.length ?? 0) >= least, `${group}: ${groups[group]?.join(", ")}`);
  assert.equal(new Set(Object.values(scenes).map(({ line }) => line)).size, Object.keys(scenes).length, "two scenes start on one line");
  const commands = Object.values(day).flatMap(({ task }) => taskSchema.parse(task).decisions.flatMap(({ command, status }) => (command && status === "waiting" ? [command] : [])));
  assert.equal(commands.length, 1);
  assert.match(commands[0]!, /^cd '\/tmp' \|\| exit 1\necho '[^']*'$/);
});

test("the docs' samples hold the asks the guide pictures, and no name of this laptop", () => {
  const docs = samples("docs");
  for (const name of ["built", "heavy-plan", "go", "interview", "understanding", "answer", "x-landing"]) assert.ok(docs[name], `the docs picture ${name}, which the samples lack`);
  assert.ok(!JSON.stringify(docs).includes(hostname()), "a sample names this laptop, which a picture would show");
});
