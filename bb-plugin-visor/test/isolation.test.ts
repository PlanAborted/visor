// A test run writes only to its own fixture repos, whatever git variables the shell that started it holds.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

test("a test run started with GIT_DIR set leaves that repo as it was", () => {
  const dir = mkdtempSync(join(tmpdir(), "isolation-"));
  // GIT_DIR names a linked worktree's git dir, as in a hook or a bisect run in a worktree: a `git init` then makes the repo bare.
  const outer = join(dir, "outer");
  execFileSync("git", ["init", "-q", outer]);
  execFileSync("git", ["-C", outer, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "x"]);
  execFileSync("git", ["-C", outer, "worktree", "add", "-q", "--detach", join(dir, "wt")]);
  const fixture = join(dir, "fixture");
  const loader = resolve(import.meta.dirname, "support/ts-resolve.mjs");
  execFileSync(process.execPath, ["--import", loader, "-e", `require("node:child_process").execFileSync("git", ["init", "-q", ${JSON.stringify(fixture)}])`], {
    env: { ...process.env, GIT_DIR: join(outer, ".git", "worktrees", "wt") },
  });
  assert.equal(execFileSync("git", ["-C", outer, "config", "--get", "core.bare"], { encoding: "utf8" }).trim(), "false");
});

test("a test run reads and writes no cache of the laptop's, whatever XDG_CACHE_HOME the shell holds", () => {
  const dir = mkdtempSync(join(tmpdir(), "isolation-"));
  const outer = join(dir, "cache");
  const loader = resolve(import.meta.dirname, "support/ts-resolve.mjs");
  const seen = execFileSync(process.execPath, ["--import", loader, "-e", "process.stdout.write(process.env.XDG_CACHE_HOME)"], {
    encoding: "utf8",
    env: { ...process.env, XDG_CACHE_HOME: outer },
  });
  assert.notEqual(seen, outer);
  assert.ok(seen.startsWith(tmpdir()));
  assert.equal(existsSync(seen), false, "the process's cache is gone once it ends");
});
