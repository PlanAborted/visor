// The range a past landing or merged pull request lacks, filled as the plugin loads: the reads are fakes here, and
// the host's reflog read runs on a real repo in land.test.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { taskSchema } from "../model/index.js";
import { findRanges, withRanges, type RangeReads } from "../domains/repos/ranges.js";

const CONFIG = { path: "/Users/me/.config", hostId: "host_1" };
const MONO = { path: "/Users/me/code/work/svc-mono-repo", hostId: "host_1" };
const reads = (asked: string[]): RangeReads => ({
  checkoutOf: (repo) => ({ ".config": CONFIG, "svc-mono-repo": MONO })[repo] ?? null,
  landedBase: async (place, head, branch) => (asked.push(`base ${place.path} ${head}${branch ? ` on ${branch}` : ""}`), head === "head1" ? "base1" : null),
  mergeCommit: async (place, url) => (asked.push(`merge ${place.path} ${url}`), url.endsWith("/343") ? "merge343" : null),
});
const landed = (commits: { repo: string; commit: string; base?: string | null }[]) =>
  taskSchema.parse({ intent: "A landed task.", land: { state: "landed", tries: 1, detail: null, commits, at: 1 } });

test("a past landing takes its base from its checkout, and a repo no project folder holds stays null and is named", async () => {
  const asked: string[] = [];
  const task = landed([{ repo: ".config", commit: "head1" }, { repo: "bb-setup", commit: "head2" }]);
  const found = await findRanges(task, reads(asked));
  assert.deepEqual(asked, ["base /Users/me/.config head1"]);
  assert.deepEqual(found.missed, ["the base of bb-setup head2: no bb project folder named bb-setup"]);
  assert.deepEqual(withRanges(task, found).land?.commits, [
    { repo: ".config", commit: "head1", base: "base1" },
    { repo: "bb-setup", commit: "head2", base: null },
  ]);
});

test("a linked repo's landing is read on the base branch the task names for it", async () => {
  const asked: string[] = [];
  const task = taskSchema.parse({ ...landed([{ repo: "svc-mono-repo", commit: "head1" }]), repos: [{ name: "svc-mono-repo", path: "/w/mono", base: "origin/develop" }] });
  await findRanges(task, reads(asked));
  assert.deepEqual(asked, ["base /Users/me/code/work/svc-mono-repo head1 on origin/develop"]);
});

test("a landing whose base is recorded is not read again, and a head the reflog lacks is a miss", async () => {
  const asked: string[] = [];
  const found = await findRanges(landed([{ repo: ".config", commit: "head1", base: "kept" }, { repo: ".config", commit: "gone" }]), reads(asked));
  assert.deepEqual(asked, ["base /Users/me/.config gone"]);
  assert.deepEqual(found.missed, ["the base of .config gone: not found in /Users/me/.config"]);
});

test("a merged pull request takes its merge commit from GitHub, and an open one is not read", async () => {
  const asked: string[] = [];
  const task = taskSchema.parse({
    intent: "A merged task.",
    opened: [
      { repo: "svc-mono-repo", url: "https://github.com/acme/mono/pull/343", state: "merged" },
      { repo: "svc-mono-repo", url: "https://github.com/acme/mono/pull/344", state: "open" },
    ],
  });
  const found = await findRanges(task, reads(asked));
  assert.deepEqual(asked, ["merge /Users/me/code/work/svc-mono-repo https://github.com/acme/mono/pull/343"]);
  assert.deepEqual(withRanges(task, found).opened.map((pull) => pull.mergeCommit), ["merge343", null]);
});

test("a read that fails is a miss with its reason, and the others still fill", async () => {
  const failing: RangeReads = { ...reads([]), landedBase: async (_, head) => { if (head === "head2") throw new Error("git broke"); return "base1"; } };
  const task = landed([{ repo: ".config", commit: "head2" }, { repo: ".config", commit: "head1" }]);
  const found = await findRanges(task, failing);
  assert.deepEqual(found.missed, ["the base of .config head2: Error: git broke"]);
  assert.deepEqual(withRanges(task, found).land?.commits.map((commit) => commit.base), [null, "base1"]);
});
