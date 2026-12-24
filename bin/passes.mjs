// The record of what passed, so that a run after a failure starts where the last one failed. bin/check, the plugin's
// test run (bb-plugin-visor/test/support/select.mjs) and bin/ui-gallery each write a line the moment a suite, a test
// file or a scene ends, so a run that is stopped or killed keeps its passes.
//
// The file is `passes` in the worktree's own git folder: the sessions and the landing of one task share it, two tasks
// never do, and it goes with the worktree. A line is `<state><tab><run><tab><name>`:
//   state  the hash of the version of what ran it and of every file the thing reaches, or `failed`
//   run    when and on which commit it ran, such as `2026-12-23 14:02 a1b2c3d`
//   name   `check/<suite>`, `test/<file>`, `fast/<scene>` or `full/<scene>`
// The last line of a name wins. Each line is one append, so two runs at once never mix theirs. A file with a line that
// reads as none of these is dropped whole, and everything runs. Outside a git checkout there is no record.
//
//   node bin/passes.mjs tidy <folder>   drop a damaged file, and keep each name's last line alone once it is long;
//                                       print the file's path
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const LINE = /^(failed|[0-9a-f]{40})\t([^\t]+)\t([^\t]+)$/;
/** The lines a file holds before it is cut to each name's last one: about 2 MB, read in a few milliseconds. */
const LONG = 20_000;
const FAILED = "failed";

/** What a run does with a thing: run it first, run it once the due ones passed, or leave it out. */
export const Case = { due: "due", stale: "stale", passed: "passed" };

const git = (folder, ...args) => execFileSync("git", ["-C", folder, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

/** Each name's last line in the file, or null when a line is damaged. */
function lastLines(path) {
  const last = new Map();
  if (!existsSync(path)) return last;
  const text = readFileSync(path, "utf8");
  if (text !== "" && !text.endsWith("\n")) return null;
  for (const line of text.split("\n").slice(0, -1)) {
    const [, state, run, name] = LINE.exec(line) ?? [];
    if (!name) return null;
    last.set(name, { state, run });
  }
  return last;
}

/** Drops a damaged file and shortens a long one. Returns each name's last line. */
function tidy(path) {
  const last = lastLines(path);
  if (last === null) {
    console.error(`The record of what passed is damaged (${path}): it starts again, and everything runs.`);
    rmSync(path, { force: true });
    return new Map();
  }
  if (last.size > 0 && readFileSync(path, "utf8").split("\n").length > LONG) {
    const short = `${path}.${process.pid}`;
    writeFileSync(short, [...last].map(([name, { state, run }]) => `${state}\t${run}\t${name}\n`).join(""));
    renameSync(short, path);
  }
  return last;
}

/** Whether a file changed, moved or went after a moment. The change time moves on a rename too, which the content's time does not. */
const changedSince = (path, moment) => (statSync(path, { throwIfNoEntry: false })?.ctimeMs ?? Infinity) >= moment;

/**
 * Opens the record of the checkout that holds `folder`. `version` names what a pass depends on beside the files, such as
 * Node's version. `since` is when the run began to use the files, for one that built from them before it opened the record. Outside a git
 * checkout every name is due and nothing is written.
 */
export function openPasses(folder, version, since = Date.now()) {
  let top;
  let path;
  try {
    top = git(folder, "rev-parse", "--show-toplevel");
    path = join(git(folder, "rev-parse", "--absolute-git-dir"), "passes");
  } catch {
    return { top: folder, files: [], caseOf: () => Case.due, runOf: () => null, failedLast: () => false, pass() {}, fail() {} };
  }
  const listing = execFileSync(join(dirname(fileURLToPath(import.meta.url)), "worktree-files"), [top], { encoding: "utf8" });
  const blobs = new Map(listing.split("\n").filter(Boolean).map((line) => [line.slice(line.indexOf("\t") + 1), line.slice(0, line.indexOf("\t"))]));
  const last = tidy(path);
  const now = new Date();
  const two = (part) => String(part).padStart(2, "0");
  const commit = execFileSync("git", ["-C", top, "rev-parse", "--short", "--verify", "-q", "HEAD"], { encoding: "utf8" }).trim();
  const run = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}:${two(now.getMinutes())} ${commit}`;

  const stateOf = (paths) => {
    const hash = createHash("sha1").update(`${version}\n`);
    for (const file of [...new Set(paths)].sort()) if (blobs.has(file)) hash.update(`${blobs.get(file)}\t${file}\n`);
    return hash.digest("hex");
  };
  const write = (state, name) => appendFileSync(path, `${state}\t${run}\t${name}\n`);
  return {
    /** The checkout's root. */
    top,
    /** Every file of the checkout, from its root. */
    files: [...blobs.keys()],
    /** What to do with a thing that reaches `paths`: due with no pass or a failure last, stale when a file it reaches changed. */
    caseOf(name, paths) {
      const line = last.get(name);
      if (!line || line.state === FAILED) return Case.due;
      return line.state === stateOf(paths) ? Case.passed : Case.stale;
    },
    /** The run a name's last line comes from. */
    runOf: (name) => last.get(name)?.run ?? null,
    failedLast: (name) => last.get(name)?.state === FAILED,
    /** Writes a pass, unless a file it reaches changed since the run began: what it passed on is then unknown. */
    pass(name, paths) {
      if (!paths.some((file) => blobs.has(file) && changedSince(join(top, file), since))) write(stateOf(paths), name);
    },
    fail: (name) => write(FAILED, name),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [verb, folder] = process.argv.slice(2);
  if (verb !== "tidy" || !folder) {
    console.error("usage: passes.mjs tidy <folder>");
    process.exit(2);
  }
  const path = join(git(folder, "rev-parse", "--absolute-git-dir"), "passes");
  tidy(path);
  console.log(path);
}
