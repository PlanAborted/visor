// The stand-in for gh merges only the sample pull request at the commit it shows, and refuses every other call.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const STUB = fileURLToPath(new URL("./seed/stub-gh.mjs", import.meta.url));
const URL_150 = "https://github.com/demo/shop/pull/150";

function inRepo(run) {
  const repo = mkdtempSync(join(tmpdir(), "stub-gh-"));
  mkdirSync(join(repo, ".git"));
  const gh = (...args) => spawnSync(STUB, args, { cwd: repo, encoding: "utf8" });
  const state = () => JSON.parse(gh("pr", "view", "--json", "state,headRefOid").stdout);
  try {
    run(gh, state);
  } finally {
    rmSync(repo, { recursive: true });
  }
}

test("a merge at the shown commit reads as merged after", () => inRepo((gh, state) => {
  const { state: before, headRefOid } = state();
  assert.equal(before, "OPEN");
  assert.equal(gh("pr", "merge", URL_150, "--squash", "--match-head-commit", headRefOid).status, 0);
  assert.equal(state().state, "MERGED");
}));

test("a merge at another commit or of another pull request is refused", () => inRepo((gh, state) => {
  const { headRefOid } = state();
  assert.equal(gh("pr", "merge", URL_150, "--squash", "--match-head-commit", "0000000").status, 1);
  assert.equal(gh("pr", "merge", "https://github.com/demo/kit/pull/1", "--squash", "--match-head-commit", headRefOid).status, 1);
  assert.equal(state().state, "OPEN");
}));

test("a call it does not know fails, and names itself", () => inRepo((gh) => {
  const { status, stderr } = gh("pr", "create", "--title", "x");
  assert.equal(status, 1);
  assert.match(stderr, /no answer for gh pr create/);
}));
