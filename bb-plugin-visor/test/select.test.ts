// The plugin's test run (test/support/select.mjs) ends at its first failing test: a file still running is cut, and the
// run exits 1. The next run starts at the file that failed and leaves out what passed, unless a file it reaches
// changed. Each test runs a copy of select.mjs in a temp plugin folder with tests of its own, which log their names.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { git, tempDir } from "./support/repo.js";
import { until } from "./support/until.js";

// NODE_TEST_CONTEXT, which this test's own runner sets, would make the child's run() skip every file, and bin/check
// sets CHECK_WAVE for the run that holds this test.
const { NODE_TEST_CONTEXT: _runner, CHECK_WAVE: _wave, ...inherited } = process.env;
const env = { ...inherited, CLAUDECODE: "" };
const SELECT = ["test/support/select.mjs", "all"];
/** The tests a change since main reaches. */
const SELECT_CHANGED = ["test/support/select.mjs", "changed", "main"];

/** A plugin folder with a copy of select.mjs and what it loads, and the given files. */
function pluginOf(t: TestContext, files: Record<string, string>) {
  const root = tempDir(t, "select-");
  const plugin = join(root, "plugin");
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(plugin, path)), { recursive: true });
    writeFileSync(join(plugin, path), text);
  };
  mkdirSync(join(plugin, "test", "support"), { recursive: true });
  for (const file of ["select.mjs", "ts-resolve.mjs", "bb-app.ts"]) copyFileSync(join("test", "support", file), join(plugin, "test", "support", file));
  mkdirSync(join(root, "bin"));
  for (const file of ["imports.mjs", "passes.mjs", "worktree-files"]) copyFileSync(join("..", "bin", file), join(root, "bin", file));
  for (const [path, text] of Object.entries(files)) write(path, text);
  const run = (extra: Record<string, string> = {}, select = SELECT) => spawnSync(process.execPath, select, { cwd: plugin, encoding: "utf8", env: { ...env, ...extra } });
  return { root, plugin, write, run };
}

/** The same in a git checkout, where passes are kept. `ran` runs the tests and returns the names of those that ran, in order. */
function checkoutOf(t: TestContext, files: Record<string, string>) {
  const log = join(tempDir(t, "select-log-"), "ran");
  const made = pluginOf(t, files);
  git(made.root, "init", "-q", "-b", "main");
  git(made.root, "add", "-A");
  git(made.root, "commit", "-q", "-m", "base");
  const logged = () => (existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean) : []);
  const ran = (extra: Record<string, string> = {}, select = SELECT) => {
    rmSync(log, { force: true });
    const { status, stdout, stderr } = made.run({ RAN: log, ...extra }, select);
    return { names: logged(), status, output: stdout + stderr };
  };
  return { ...made, log, logged, ran, record: join(made.root, ".git", "passes") };
}

/** A test file that logs its name, then runs a body. */
const logs = (name: string, body = "", head = "") =>
  `import { test } from "node:test";\nimport { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";\n${head}\ntest("${name}", async () => { appendFileSync(process.env.RAN!, "${name}\\n"); ${body} });\n`;
const FAILS = `throw new Error("broke");`;
/** Waits for another test file's line in the record, so a failure after it comes once that file passed. */
const after = (name: string) => `while (!(existsSync("../.git/passes") && readFileSync("../.git/passes", "utf8").includes("test/${name}\\n"))) await new Promise((r) => setTimeout(r, 20));`;
const SLOW = `if (process.env.SLOW) await new Promise((r) => setTimeout(r, 20_000));`;

test("the test run stops at its first failure, cutting a file before it that still runs, and exits 1", (t) => {
  const { root, run } = pluginOf(t, { "test/fails.test.ts": `import { test } from "node:test";\ntest("fails", () => { throw new Error("broke"); });\n` });
  const ran = join(root, "slow-ran");
  writeFileSync(
    join(root, "plugin", "test", "a-slow.test.ts"),
    `import { test } from "node:test";\nimport { writeFileSync } from "node:fs";\ntest("slow", async () => { await new Promise((r) => setTimeout(r, 20_000)); writeFileSync(${JSON.stringify(ran)}, "x"); });\n`,
  );
  const started = Date.now();
  const { status, stdout, stderr } = run();
  assert.equal(status, 1, stdout + stderr);
  assert.match(stdout, /stopped at their first failure \(fails\)/);
  assert.match(stdout, /broke/);
  assert.doesNotMatch(stdout, /AbortError/, "a file the stop cut is left out of the report");
  assert.ok(Date.now() - started < 15_000, "the slow file was cut, not waited for");
  assert.equal(existsSync(ran), false);
});

test("the test run names its slowest tests with their seconds, slowest first", (t) => {
  const wait = (ms: number) => `await new Promise((r) => setTimeout(r, ${ms}))`;
  const { run } = pluginOf(t, { "test/times.test.ts": `import { test } from "node:test";\ntest("slower", async () => { ${wait(600)}; });\ntest("slow", async () => { ${wait(300)}; });\n` });
  const { status, stdout, stderr } = run();
  assert.equal(status, 0, stdout + stderr);
  const slowest = stdout.split("\n").filter((line) => line.startsWith("slowest: "));
  assert.deepEqual(slowest.map((line) => line.replace(/^slowest: [0-9.]+ s {2}/, "")).filter((name) => name === "slower" || name === "slow"), ["slower", "slow"]);
});

test("after a failure, the next run starts at the file that failed, runs those the stop cut, and leaves out those that passed", (t) => {
  const { ran, write, record } = checkoutOf(t, {
    "test/a.test.ts": logs("a"),
    "test/b.test.ts": logs("b", SLOW),
    "test/c.test.ts": logs("c", after("a") + FAILS),
  });
  const first = ran({ SLOW: "1" });
  assert.equal(first.status, 1, first.output);
  write("test/c.test.ts", logs("c"));
  const second = ran();
  assert.equal(second.status, 0, second.output);
  assert.match(second.output, /left out, passed in the run of [0-9-]+ [0-9:]+ [0-9a-f]+: a\n/);
  assert.match(second.output, /first, with no pass yet: c b\n/);
  assert.deepEqual(second.names.sort(), ["b", "c"]);
  assert.deepEqual(ran().names, [], "everything passed on these files");
  rmSync(record);
  assert.deepEqual(ran().names.sort(), ["a", "b", "c"], "with no record, everything runs");
});

test("a pass whose file a fix reaches runs again once, after the file that failed passes", (t) => {
  const reads = logs("a", `if (value !== 1 && value !== 2) throw new Error("bad value");`, `import { value } from "../lib/value.js";`);
  const { ran, write } = checkoutOf(t, {
    "lib/value.ts": "export const value = 1;\n",
    "data/words.txt": "one\n",
    "test/a.test.ts": reads,
    "test/b.test.ts": logs("b", `readFileSync("data/words.txt", "utf8");`),
    "test/c.test.ts": logs("c", after("a") + after("b") + FAILS),
    "test/d.test.ts": logs("d", after("a")),
  });
  assert.equal(ran().status, 1);
  write("lib/value.ts", "export const value = 2;\n");
  write("data/words.txt", "two\n");
  const still = ran();
  assert.equal(still.status, 1);
  assert.ok(!still.names.includes("a") && !still.names.includes("b"), `the passes wait while c fails: ${still.names.join(" ")}`);
  write("test/c.test.ts", logs("c", `await new Promise((r) => setTimeout(r, 300)); appendFileSync(process.env.RAN!, "c ended\\n");`));
  const fixed = ran();
  assert.equal(fixed.status, 0, fixed.output);
  const ended = fixed.names.indexOf("c ended");
  assert.ok(ended >= 0);
  assert.deepEqual(fixed.names.slice(ended + 1).sort(), ["a", "b"], "the import and the path a test names both reach it");
});

test("the largest test file starts first", (t) => {
  const { ran } = checkoutOf(t, { "test/a.test.ts": logs("a"), "test/b.test.ts": logs("b", "", "// a longer file\n"), "test/c.test.ts": logs("c") });
  assert.match(ran().output, /first, with no pass yet: b a c\n/);
});

test("a run that is killed keeps the passes it had", async (t) => {
  const { ran, plugin, log, record } = checkoutOf(t, { "test/a.test.ts": logs("a"), "test/b.test.ts": logs("b", SLOW) });
  const child = spawn(process.execPath, SELECT, { cwd: plugin, env: { ...env, RAN: log, SLOW: "1" }, stdio: "ignore", detached: true });
  await until(() => existsSync(record) && readFileSync(record, "utf8").includes("test/a\n"), (kept) => kept, "a's line");
  process.kill(-child.pid!, "SIGKILL");
  assert.deepEqual(ran().names, ["b"]);
});

test("a damaged record runs everything and starts again", (t) => {
  const { ran, record } = checkoutOf(t, { "test/a.test.ts": logs("a") });
  assert.deepEqual(ran().names, ["a"]);
  assert.deepEqual(ran().names, []);
  appendFileSync(record, "3f9a\ttest/a");
  const damaged = ran();
  assert.deepEqual(damaged.names, ["a"]);
  assert.match(damaged.output, /damaged/);
  assert.deepEqual(ran().names, []);
});

test("a pass on files that changed while it ran is not kept", (t) => {
  const { ran, write } = checkoutOf(t, {
    "lib/value.ts": "export const value = 1;\n",
    "test/a.test.ts": logs("a", `if (process.env.EDIT) writeFileSync("lib/value.ts", "export const value = 2;\\n");`, `import "../lib/value.js";`),
  });
  assert.deepEqual(ran({ EDIT: "1" }).names, ["a"]);
  write("lib/value.ts", "export const value = 1;\n");
  assert.deepEqual(ran().names, ["a"], "the files read as they did when the run began, yet the test passed on others");
});

test("one wave runs alone when the check asks for it", (t) => {
  const { ran, write } = checkoutOf(t, { "test/a.test.ts": logs("a"), "test/b.test.ts": logs("b") });
  ran();
  write("test/a.test.ts", `${logs("a")}// moved\n`);
  write("test/c.test.ts", logs("c"));
  assert.deepEqual(ran({ CHECK_WAVE: "due" }).names, ["c"]);
  assert.deepEqual(ran({ CHECK_WAVE: "stale" }).names, ["a"]);
});

test("Node keeps the tests' compiled code for its own version alone, and a process a test starts adds none", (t) => {
  const { plugin, write, run } = pluginOf(t, { "test/a.test.ts": `import { test } from "node:test";\ntest("a", () => { if (process.env.NODE_COMPILE_CACHE) throw new Error("passed on"); });\n` });
  const compiled = join("node_modules", ".cache", "compiled");
  write(join(compiled, "v1.0.0", "old"), "of a Node no longer here");
  const { status, stdout, stderr } = run();
  assert.equal(status, 0, stdout + stderr);
  assert.deepEqual(readdirSync(join(plugin, compiled)), [process.version]);
  assert.ok(readdirSync(join(plugin, compiled, process.version)).length > 0, "the code is kept");
});

/** Three tests: one imports a file, one names a file by its path, one names a folder. */
const REACHING = {
  "lib/value.ts": "export const value = 1;\n",
  "data/words.txt": "one\n",
  "docs/notes/first.md": "first\n",
  "test/imports.test.ts": logs("imports", "", `import "../lib/value.js";`),
  "test/names.test.ts": logs("names", "", `const WORDS = "data/words.txt";`),
  "test/folder.test.ts": logs("folder", "", `const NOTES = "../docs/notes";`),
};
const picks = (t: TestContext, change: (made: ReturnType<typeof checkoutOf>) => void) => {
  const made = checkoutOf(t, REACHING);
  change(made);
  const { names, status, output } = made.ran({}, SELECT_CHANGED);
  assert.equal(status, 0, output);
  return names.sort();
};

test("with no change since main, no test runs", (t) => {
  assert.deepEqual(picks(t, () => {}), []);
});

test("an edit runs the tests that reach the file, committed or not", (t) => {
  assert.deepEqual(picks(t, ({ write }) => write("lib/value.ts", "export const value = 2;\n")), ["imports"]);
  const committed = picks(t, ({ root, write }) => {
    git(root, "checkout", "-q", "-b", "task");
    write("data/words.txt", "two\n");
    git(root, "commit", "-qam", "edit");
  });
  assert.deepEqual(committed, ["names"]);
});

test("a new file that git does not track yet runs the tests that reach it", (t) => {
  const made = ({ write }: ReturnType<typeof checkoutOf>) => {
    write("docs/notes/second.md", "second\n");
    write("test/new.test.ts", logs("new"));
  };
  assert.deepEqual(picks(t, made), ["folder", "new"]);
});

test("a renamed or deleted file runs the tests that reach its old path", (t) => {
  assert.deepEqual(picks(t, ({ root }) => git(root, "mv", "plugin/data/words.txt", "plugin/data/list.txt")), ["names"]);
  assert.deepEqual(picks(t, ({ root }) => git(root, "rm", "-q", "plugin/data/words.txt")), ["names"]);
});
