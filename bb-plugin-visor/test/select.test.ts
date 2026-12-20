// The plugin's test run (test/support/select.mjs) ends at its first failing test: a file still running is cut, and the
// run exits 1. It runs a copy of select.mjs in a temp plugin folder whose tests are one that fails and one that is slow.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tempDir } from "./support/repo.js";

test("the test run stops at its first failure, cutting a file still running, and exits 1", (t) => {
  const root = tempDir(t, "select-");
  mkdirSync(join(root, "test", "support"), { recursive: true });
  for (const file of ["select.mjs", "ts-resolve.mjs"]) copyFileSync(join("test", "support", file), join(root, "test", "support", file));
  const ran = join(root, "slow-ran");
  writeFileSync(join(root, "test", "fails.test.ts"), `import { test } from "node:test";\ntest("fails", () => { throw new Error("broke"); });\n`);
  writeFileSync(
    join(root, "test", "slow.test.ts"),
    `import { test } from "node:test";\nimport { writeFileSync } from "node:fs";\ntest("slow", async () => { await new Promise((r) => setTimeout(r, 20_000)); writeFileSync(${JSON.stringify(ran)}, "x"); });\n`,
  );
  const started = Date.now();
  // NODE_TEST_CONTEXT, which this test's own runner sets, would make the child's run() skip every file.
  const { NODE_TEST_CONTEXT: _runner, ...env } = process.env;
  const run = spawnSync(process.execPath, ["test/support/select.mjs", "all"], { cwd: root, encoding: "utf8", env: { ...env, CLAUDECODE: "" } });
  assert.equal(run.status, 1, run.stdout + run.stderr);
  assert.match(run.stdout, /stopped at their first failure \(fails\)/);
  assert.match(run.stdout, /broke/);
  assert.doesNotMatch(run.stdout, /AbortError/, "a file the stop cut is left out of the report");
  assert.ok(Date.now() - started < 15_000, "the slow file was cut, not waited for");
  assert.equal(existsSync(ran), false);
});

test("the test run names its slowest tests with their seconds, slowest first", (t) => {
  const root = tempDir(t, "select-");
  mkdirSync(join(root, "test", "support"), { recursive: true });
  for (const file of ["select.mjs", "ts-resolve.mjs"]) copyFileSync(join("test", "support", file), join(root, "test", "support", file));
  const wait = (ms: number) => `await new Promise((r) => setTimeout(r, ${ms}))`;
  writeFileSync(join(root, "test", "times.test.ts"), `import { test } from "node:test";\ntest("slower", async () => { ${wait(600)}; });\ntest("slow", async () => { ${wait(300)}; });\n`);
  const { NODE_TEST_CONTEXT: _runner, ...env } = process.env;
  const run = spawnSync(process.execPath, ["test/support/select.mjs", "all"], { cwd: root, encoding: "utf8", env: { ...env, CLAUDECODE: "" } });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  const slowest = run.stdout.split("\n").filter((line) => line.startsWith("slowest: "));
  assert.deepEqual(slowest.map((line) => line.replace(/^slowest: [0-9.]+ s {2}/, "")).filter((name) => name === "slower" || name === "slow"), ["slower", "slow"]);
});
