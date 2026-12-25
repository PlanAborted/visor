// Picks test files by what they reach and runs them. `all`: every test, except in a Claude Code
// session (CLAUDECODE set), where it runs `changed`: the whole suite runs at the landing. `fast`: the tests whose imports reach no
// server.ts, no host.ts and no child process, the inner loop. `changed [base]`: the tests that reach a
// file changed since the merge base with `base` (BB_CHECK_BASE, else main), committed or
// not; a change to the test support, the package or a config selects them all. The first test that fails ends the
// run: Node's test runner has no bail flag, so its run() is aborted, which stops every file still running.
//
// A run after a failure starts where it failed (bin/passes.mjs): each test file writes a line as it ends. The due files
// run first, the one that failed at their head: those with no pass, or cut by the stop. The stale ones, whose reached
// files changed since their pass, run once every due one passed. The rest is left out, and the run names it.
// CHECK_WAVE=due or stale runs one of the two waves: bin/check runs its other suites of a wave beside each. A run that
// leaves the stale ones names them on a line that starts "wait for the rest:", which bin/check reads.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { run } from "node:test";
import { spec } from "node:test/reporters";
import { importsOf } from "../../../bin/imports.mjs";
import { Case, openPasses } from "../../../bin/passes.mjs";
import { BB_APPS } from "./bb-app.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const SLOW = new Set(["server.ts", "host.ts"]);
/** What every test depends on: its support and sample records, the package, the configs, and the record of passes itself. */
const EVERYTHING = /^(test\/(support|fixtures|replay)\/|package(-lock)?\.json$|tsconfig.*\.json$|\.oxlintrc\.json$|\.\.\/bin\/(imports\.mjs|passes\.mjs|worktree-files)$)/;
/**
 * What a test, or a file it imports, reads from disk where no import and no path written out in it says so
 * (WORKFLOW.md cites files anywhere).
 */
const READS = {
  "test/boundary.test.ts": /\.tsx?$/,
  "test/icons.test.ts": /\.(tsx?|json)$/,
  "test/design-system.test.ts": /^lint\//,
  "test/context.test.ts": /^(skills\/|\.\.\/settings\/)/,
  "test/sources.test.ts": /^skills\//,
  "test/magic-numbers.test.ts": /^lint\//,
  "host/context.ts": /^docs\/adr\//,
  "domains/chief/skills.ts": /^skills\/[^/]+\/SKILL\.md$/,
  "test/workflow.test.ts": /./,
  "test/visual.test.ts": /^visual\//,
  "test/support/seeds.ts": /^\.\.\/ui-gallery\/seed\//,
};

const [asked, base = process.env.BB_CHECK_BASE || "main"] = process.argv.slice(2);
if (asked !== "all" && asked !== "fast" && asked !== "changed") {
  console.error("usage: select.mjs all | fast | changed [base]");
  process.exit(2);
}
const inSession = asked === "all" && Boolean(process.env.CLAUDECODE);
if (inSession) console.log("In a session, the tests run only where the change reaches: the landing runs them all.");
const mode = inSession ? "changed" : asked;

const graphs = new Map();
/** The files of the plugin a test reaches, itself included, and whether one starts a process. */
function reach(test) {
  const files = importsOf(ROOT, join(ROOT, test));
  return { files, process: [...files].some((file) => /from\s+["'](node:)?child_process["']/.test(readFileSync(join(ROOT, file), "utf8"))) };
}

/** The files and folders the test files among `files` name in a string, from the file itself or from the plugin's root. */
function named(files) {
  const paths = new Set();
  for (const file of files) {
    if (!file.startsWith("test/")) continue;
    for (const [, , text] of readFileSync(join(ROOT, file), "utf8").matchAll(/(["'`])([\w@./-]*\w)\1/g)) {
      for (const from of [dirname(join(ROOT, file)), ROOT]) paths.add(relative(ROOT, resolve(from, text)));
    }
  }
  return paths;
}

/** Whether a string that names `path` reaches `file`: the file itself, or a file of the folder, which a lone word never names. */
const names = (path, file) => path === file || (path.replaceAll("../", "").includes("/") && file.startsWith(`${path}/`));

/** Whether a test depends on a file, each path taken from the plugin's root, so a file beside it starts with `../`. */
function reaches(test, file) {
  const { files, paths } = graphs.get(test);
  return EVERYTHING.test(file) || files.has(file) || [...files].some((each) => READS[each]?.test(file)) || [...paths].some((path) => names(path, file));
}

const tests = readdirSync(join(ROOT, "test")).filter((name) => name.endsWith(".test.ts")).map((name) => `test/${name}`).sort();
for (const test of tests) {
  const graph = reach(test);
  graphs.set(test, { ...graph, paths: named(graph.files) });
}

let picked;
if (mode === "all") {
  picked = tests;
} else if (mode === "fast") {
  picked = tests.filter((test) => {
    const graph = graphs.get(test);
    return !graph.process && ![...graph.files].some((file) => SLOW.has(file));
  });
} else {
  const git = (...args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).split("\n").filter(Boolean);
  const top = git("rev-parse", "--show-toplevel")[0];
  const since = git("merge-base", "HEAD", base)[0];
  // Paths relative to the plugin, so a file beside it, as ../settings/default.json, keeps its place. With no renames,
  // git lists a moved file by its old path too: a test that reaches that path is the one the move breaks.
  const changed = [...git("diff", "--name-only", "--no-renames", since, "--", top), ...git("ls-files", "--others", "--exclude-standard", "--full-name", "--", top)].map((file) => relative(ROOT, join(top, file)));
  picked = tests.filter((test) => changed.some((file) => reaches(test, file)));
  console.log(`changed since ${base}: ${changed.length} file(s)`);
}

console.log(`${picked.length} of ${tests.length} test files: ${picked.map((test) => test.slice(5, -8)).join(" ") || "none"}`);

/** The bb whose icons a test reads. */
const bbVersion = BB_APPS.map((app) => join(app, "package.json")).filter(existsSync).map((file) => JSON.parse(readFileSync(file, "utf8")).version)[0];
const passes = openPasses(ROOT, `node ${process.version}, bb ${bbVersion}`);
const pathsOf = new Map(picked.map((test) => [test, passes.files.filter((file) => reaches(test, relative(ROOT, join(passes.top, file))))]));
const nameOf = (test) => test.replace(/\.test\.ts$/, "");
const short = (list) => list.map((test) => test.slice(5, -8)).join(" ");
const cases = Object.groupBy(picked, (test) => passes.caseOf(nameOf(test), pathsOf.get(test)));
const due = (cases.due ?? []).sort((a, b) => passes.failedLast(nameOf(b)) - passes.failedLast(nameOf(a)));
const stale = cases.stale ?? [];
const wave = process.env.CHECK_WAVE;
if (wave !== Case.stale) {
  for (const [run, list] of Object.entries(Object.groupBy(cases.passed ?? [], (test) => passes.runOf(nameOf(test))))) {
    console.log(`left out, passed in the run of ${run}: ${short(list)}`);
  }
}

/** How many of the slowest tests a run names: the few that cost the most, where a slow run is fixed at its cause. */
const SLOWEST_SHOWN = 5;
const MS_PER_SECOND = 1000;
/** Each test that passed, with its milliseconds: a file's own entry (nesting 0 with no test of that name) included. */
const timed = [];

/** Runs test files side by side and writes each one's line as it ends. Returns the first test that failed, or null. */
async function runFiles(files) {
  const stop = new AbortController();
  let failed = null;
  // concurrency true runs files side by side, as `node --test` does; run() alone runs one at a time.
  const stream = run({ files: files.map((test) => join(ROOT, test)), cwd: ROOT, concurrency: true, execArgv: ["--import", "./test/support/ts-resolve.mjs"], signal: stop.signal });
  /** The first test that failed in each file, by its name: the file's own entry has the file's path for a name. */
  const failedIn = new Map();
  const stopAt = (test) => {
    if (failed !== null) return;
    failed = failedIn.get(test) ?? test;
    passes.fail(nameOf(test));
    stop.abort();
  };
  stream.on("test:pass", ({ name, details }) => timed.push({ name, ms: details.duration_ms }));
  stream.on("test:fail", ({ file }) => stopAt(relative(ROOT, file)));
  // test:complete comes as a test ends, while test:pass and test:fail are held until every file before theirs ended.
  // A file is stopped at its own end, never at its test's: cut before that, it would not print the error.
  stream.on("test:complete", ({ name, file, details }) => {
    const test = relative(ROOT, file);
    if (!details.passed && name !== file && !failedIn.has(test)) failedIn.set(test, name);
    if (name !== file) return;
    if (details.passed) passes.pass(nameOf(test), pathsOf.get(test));
    else stopAt(test);
  });
  /** A file or test the stop cut: the report leaves it out, so the failure that stopped the run reads alone. */
  const cut = (event) => event.type === "test:fail" && ["testAborted", "cancelledByParent"].includes(event.data.details?.error?.failureType);
  stream
    .compose(async function* (events) {
      for await (const event of events) if (!cut(event)) yield event;
    })
    .compose(spec)
    .pipe(process.stdout);
  await new Promise((resolve) => stream.on("end", resolve));
  return failed;
}

let failed = null;
if (due.length > 0 && wave !== Case.stale) {
  console.log(`first, with no pass yet: ${short(due)}`);
  failed = await runFiles(due);
}
if (stale.length > 0 && (failed !== null || wave === Case.due)) console.log(`wait for the rest: ${short(stale)}`);
if (failed === null && stale.length > 0 && wave !== Case.due) {
  console.log(`again, as a file they reach changed since they passed: ${short(stale)}`);
  failed = await runFiles(stale);
}
for (const { name, ms } of timed.sort((a, b) => b.ms - a.ms).slice(0, SLOWEST_SHOWN)) {
  console.log(`slowest: ${(ms / MS_PER_SECOND).toFixed(1)} s  ${name}`);
}
if (failed !== null) console.log(`The tests stopped at their first failure (${failed}): the files still running were cut.`);
process.exitCode = failed === null ? 0 : 1;
