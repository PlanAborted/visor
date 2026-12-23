// Picks test files by their import graph and runs them. `all`: every test, except in a Claude Code
// session (CLAUDECODE set), where it runs `changed`: the whole suite runs at the landing. `fast`: the tests whose imports reach no
// server.ts, no host.ts and no child process, the inner loop. `changed [base]`: the tests whose
// imports reach a file changed since the merge base with `base` (BB_CHECK_BASE, else main), committed or
// not; a change to the test support, the package or a config selects them all. The first test that fails ends the
// run: Node's test runner has no bail flag, so its run() is aborted, which stops every file still running.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { run } from "node:test";
import { spec } from "node:test/reporters";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const SLOW = new Set(["server.ts", "host.ts"]);
const EVERYTHING = /^(test\/support\/|package(-lock)?\.json$|tsconfig.*\.json$|\.oxlintrc\.json$)/;
/** Tests that read files from disk rather than import them: each depends on what it reads (WORKFLOW.md cites files anywhere). */
const READS = { "test/boundary.test.ts": /\.tsx?$/, "test/icons.test.ts": /\.tsx?$/, "test/design-system.test.ts": /^lint\//, "test/context.test.ts": /^(skills\/|\.\.\/settings\/)/, "test/registrations.test.ts": /^\.\.\/\.\.\/home\/\.claude\/hooks\/gate-real-systems\.sh$/, "test/workflow.test.ts": /./, "test/visual.test.ts": /^visual\//, "test/step-list.test.ts": /^\.\.\/ui-gallery\/seed\//, "test/slack.test.ts": /^\.\.\/ui-gallery\/seed\//, "test/stage-words.test.ts": /^\.\.\/ui-gallery\/seed\// };

const [asked, base = process.env.BB_CHECK_BASE || "main"] = process.argv.slice(2);
if (asked !== "all" && asked !== "fast" && asked !== "changed") {
  console.error("usage: select.mjs all | fast | changed [base]");
  process.exit(2);
}
const inSession = asked === "all" && Boolean(process.env.CLAUDECODE);
if (inSession) console.log("In a session, the tests run only where the change reaches: the landing runs them all.");
const mode = inSession ? "changed" : asked;

/** A relative import's file: `./x.js` is `./x.ts` or `./x.tsx` when that exists, a folder its index.ts. */
function fileOf(from, specifier) {
  const path = resolve(dirname(from), specifier);
  const stem = path.replace(/\.js$/, "");
  return [path, `${stem}.ts`, `${stem}.tsx`, join(path, "index.ts")].find((each) => existsSync(each) && statSync(each).isFile()) ?? null;
}

const graphs = new Map();
/** An import or export of types alone: it runs no code, so a test reaches nothing through it, and tsc checks the types. */
const TYPES_ONLY = /^(?:import|export) type [^;]*;/gm;

/** The plugin files a file reaches through the imports it runs, itself included, and whether one starts a process. */
function reach(file, seen = { files: new Set(), process: false }) {
  seen.files.add(relative(ROOT, file));
  const text = readFileSync(file, "utf8").replace(TYPES_ONLY, "");
  if (/from\s+["'](node:)?child_process["']/.test(text)) seen.process = true;
  for (const [, specifier] of text.matchAll(/(?:from|import)\s*\(?\s*["'](\.[^"']+)["']/g)) {
    const next = fileOf(file, specifier);
    if (next && !seen.files.has(relative(ROOT, next))) reach(next, seen);
  }
  return seen;
}

const tests = readdirSync(join(ROOT, "test")).filter((name) => name.endsWith(".test.ts")).map((name) => `test/${name}`).sort();
for (const test of tests) graphs.set(test, reach(join(ROOT, test)));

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
  // Paths relative to the plugin, so a file beside it, as ../settings/default.json, keeps its place.
  const changed = [...git("diff", "--name-only", since, "--", top), ...git("ls-files", "--others", "--exclude-standard", "--full-name", "--", top)].map((file) => relative(ROOT, join(top, file)));
  if (changed.some((file) => EVERYTHING.test(file))) picked = tests;
  else picked = tests.filter((test) => changed.some((file) => graphs.get(test).files.has(file) || READS[test]?.test(file)));
  console.log(`changed since ${base}: ${changed.length} file(s)`);
}

console.log(`${picked.length} of ${tests.length} test files: ${picked.map((test) => test.slice(5, -8)).join(" ") || "none"}`);
if (picked.length === 0) process.exit(0);
/** How many of the slowest tests a run names: the few that cost the most, where a slow run is fixed at its cause. */
const SLOWEST_SHOWN = 5;
const MS_PER_SECOND = 1000;
const stop = new AbortController();
let failed = null;
/** Each test that passed, with its milliseconds: a file's own entry (nesting 0 with no test of that name) included. */
const timed = [];
// concurrency true runs files side by side, as `node --test` does; run() alone runs one at a time.
const stream = run({ files: picked.map((test) => join(ROOT, test)), cwd: ROOT, concurrency: true, execArgv: ["--import", "./test/support/ts-resolve.mjs"], signal: stop.signal });
stream.on("test:pass", ({ name, details }) => timed.push({ name, ms: details.duration_ms }));
stream.on("test:fail", ({ name }) => {
  failed ??= name;
  stop.abort();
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
for (const { name, ms } of timed.sort((a, b) => b.ms - a.ms).slice(0, SLOWEST_SHOWN)) {
  console.log(`slowest: ${(ms / MS_PER_SECOND).toFixed(1)} s  ${name}`);
}
if (failed !== null) console.log(`The tests stopped at their first failure (${failed}): the files still running were cut.`);
process.exitCode = failed === null ? 0 : 1;
