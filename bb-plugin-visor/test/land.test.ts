// The host's landing, on real repos in a temporary folder, per repo.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { execFileSync, spawn } from "node:child_process";
import fsPromises from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { dirname, join } from "node:path";
import entry from "../host.js";
import { landedBase } from "../host/landing.js";
import { processAlive } from "../host/run.js";
import { commit, EXIT_WITH_TEST, fixture, git, whileGate } from "./support/repo.js";
import { HANG_MS, until } from "./support/until.js";

/** The pause between the host's looks at a command an earlier landing left: LEFT_COMMAND_LOOK_MS in host/landing.ts. */
const LEFT_COMMAND_LOOK_MS = 5_000;
/** What that pause lasts here: long enough for the look before it to end, and short enough that no test sits it out. */
const QUICK_LOOK_MS = 100;
// The host's other timers keep their length. A test that mocks the clock replaces this timer, and gets it back at its end.
const realSetTimeout = globalThis.setTimeout;
globalThis.setTimeout = ((run: (...args: unknown[]) => void, ms?: number, ...args: unknown[]) =>
  realSetTimeout(run, ms === LEFT_COMMAND_LOOK_MS ? QUICK_LOOK_MS : ms, ...args)) as typeof setTimeout;

/** A main checkout on `branch` with one commit. */
const checkoutOn = (branch: string) =>
  fixture("land-", (dir) => {
    const checkout = join(dir, "repo");
    git(dir, "init", "-q", "-b", branch, checkout);
    commit(checkout, "README.md", "one\ntwo\nthree\n");
  });
const checkouts = { main: checkoutOn("main"), master: checkoutOn("master") };

/** A main checkout on `branch` with one commit, and a task's worktree cut from it. */
function repoOn(t: TestContext, branch: keyof typeof checkouts) {
  const dir = checkouts[branch](t);
  const checkout = join(dir, "repo");
  const worktree = join(dir, "task");
  git(checkout, "worktree", "add", "-q", "-b", "task", worktree);
  return { checkout, worktree };
}
type Ended = { state: string; why?: string; output?: string; commits?: { repo: string; commit: string; base: string | null }[]; progress?: unknown };
const handler = (method: "land" | "landWait" | "landStop") => entry.handlers[method] as unknown as (input: unknown) => Promise<Ended>;
let tasks = 0;
/** Start a landing job for a new task, and the wait that reads it. */
type Repo = { name: string; worktree: string; checkout: string; base: string | null } & Record<string, unknown>;
/** The timeout each repo's check and land command gets in these tests. */
const TIMEOUT_MS = 20_000;
async function start(repos: Repo[]) {
  const job = `thr_land@${(tasks += 1)}`;
  const full = repos.map((repo) => ({ land: null, crunch: false, timeoutMs: TIMEOUT_MS, ...repo }));
  assert.equal((await handler("land")({ job, repos: full })).state, "started");
  const wait = (waitMs: number) =>
    handler("landWait")({ job, repos: full.map(({ name, worktree, checkout, base }) => ({ name, worktree, checkout, base })), waitMs });
  return { job, wait };
}
/** The budget of a batch of three: TIMEOUT_MS times 1 + log2(3), rounded up. */
const BATCH_OF_THREE_MS = TIMEOUT_MS * 3;
/** A landing, run to its end. A wait returns as soon as the landing ends. */
const land = async (repos: Repo[]) => (await start(repos)).wait(HANG_MS);

test("a linked repo whose base is master lands on master", async (t) => {
  const { checkout, worktree } = repoOn(t, "master");
  commit(worktree, "NOTES.md", "a note\n");
  const result = await land([{ name: "dots", worktree, checkout, check: null, checked: null, base: "origin/master" }]);
  assert.equal(result.state, "landed");
  assert.equal(git(checkout, "rev-parse", "master"), git(worktree, "rev-parse", "HEAD"));
});

test("the thread's own repo lands on the branch its checkout is on when no remote names one", async (t) => {
  const { checkout, worktree } = repoOn(t, "main");
  commit(worktree, "NOTES.md", "a note\n");
  const result = await land([{ name: "shop", worktree, checkout, check: null, checked: null, base: null }]);
  assert.equal(result.state, "landed");
  assert.equal(git(checkout, "rev-parse", "main"), git(worktree, "rev-parse", "HEAD"));
});

test("a branch behind its base is rebased and rechecked before it lands", async (t) => {
  const { checkout, worktree } = repoOn(t, "main");
  commit(worktree, "NOTES.md", "a note\n");
  commit(checkout, "OTHER.md", "moved on\n");
  const failing = await land([{ name: "shop", worktree, checkout, check: "test -f MISSING.md", checked: null, base: null }]);
  assert.equal(failing.state, "stopped");
  assert.match(failing.why ?? "", /check failed .* after the rebase on main/);
  const passing = await land([{ name: "shop", worktree, checkout, check: "test -f OTHER.md", checked: null, base: null }]);
  assert.equal(passing.state, "landed");
  assert.equal(git(checkout, "log", "--format=%s", "-2"), "edit NOTES.md\nedit OTHER.md");
});

test("a check that ends before its output file closes in the host still ends the landing", async (t) => {
  const { checkout, worktree } = repoOn(t, "main");
  commit(worktree, "NOTES.md", "a note\n");
  const pidFile = join(dirname(checkout), "check.pid");
  const checkEnded = () => existsSync(pidFile) && readFileSync(pidFile, "utf8").endsWith("\n") && !processAlive(Number(readFileSync(pidFile, "utf8")));
  // The host's close of the check's output file ends only once the check is gone.
  const open = fsPromises.open;
  let held = 0;
  fsPromises.open = async (path, ...rest) => {
    const file = await open(path, ...rest);
    if (!String(path).endsWith("bb-land.out") || held > 0) return file;
    held += 1;
    const close = file.close.bind(file);
    file.close = async () => {
      await close();
      await until(checkEnded, Boolean, "the check's end");
    };
    return file;
  };
  syncBuiltinESMExports();
  t.after(() => {
    fsPromises.open = open;
    syncBuiltinESMExports();
  });
  const result = await land([{ name: "shop", worktree, checkout, check: `echo $$ > ${pidFile}`, checked: null, base: null }]);
  assert.equal(held, 1);
  assert.equal(result.state, "landed");
});

test("each landing stage keeps what it did: the rebase onto main's commit, the check's command and last lines, and main's move", async (t) => {
  const { checkout, worktree } = repoOn(t, "main");
  commit(worktree, "NOTES.md", "a note\n");
  commit(checkout, "OTHER.md", "moved on\n");
  const before = git(checkout, "rev-parse", "--short=7", "HEAD");
  const check = "for n in $(seq 1 25); do printf '\\033[32msuite %s\\033[0m\\n' $n; done; echo";
  const result = await land([{ name: "shop", worktree, checkout, check, checked: null, base: null }]);
  assert.equal(result.state, "landed");
  const head = git(worktree, "rev-parse", "--short=7", "HEAD");
  const trail = (result.progress as { trail: { stage: string; command?: string; result?: string; lines?: string[] }[] }).trail;
  const of = (stage: string) => trail.find((entry) => entry.stage === stage);
  assert.equal(of("rebase")?.result, `Rebased 1 commit onto main at ${before}, with no conflict`);
  assert.equal(of("check")?.command, check);
  assert.equal(of("check")?.result, `Passed on ${head}`);
  assert.deepEqual(of("check")?.lines, Array.from({ length: 20 }, (_, index) => `suite ${index + 6}`), "the last 20 lines, with no colour codes or blank line");
  assert.equal(of("fast-forward")?.result, `Moved main from ${before} to ${head}`);
  const again = repoOn(t, "main");
  commit(again.worktree, "NOTES.md", "a note\n");
  const main = git(again.checkout, "rev-parse", "--short=7", "HEAD");
  const already = await land([{ name: "shop", worktree: again.worktree, checkout: again.checkout, check: null, checked: null, base: null }]);
  const rebase = (already.progress as { trail: { stage: string; result?: string }[] }).trail.find((entry) => entry.stage === "rebase");
  assert.equal(rebase?.result, `Already on main at ${main}: nothing to rebase`);
});

test("a conflict lands nothing, names the file and leaves the worktree as it was", async (t) => {
  const { checkout, worktree } = repoOn(t, "main");
  commit(worktree, "README.md", "one\nTWO\nthree\n");
  commit(checkout, "README.md", "one\ndeux\nthree\n");
  const before = git(checkout, "rev-parse", "main");
  const result = await land([{ name: "shop", worktree, checkout, check: null, checked: null, base: null }]);
  assert.equal(result.state, "stopped");
  assert.match(result.why ?? "", /rebase on main conflicts/);
  assert.match(result.output ?? "", /README.md/);
  assert.equal(git(checkout, "rev-parse", "main"), before);
  assert.equal(git(worktree, "status", "--porcelain"), "");
});

test("a checkout on another branch than the base lands nothing", async (t) => {
  const { checkout, worktree } = repoOn(t, "master");
  commit(worktree, "NOTES.md", "a note\n");
  const result = await land([{ name: "dots", worktree, checkout, check: null, checked: null, base: "origin/main" }]);
  assert.equal(result.state, "stopped");
  assert.match(result.why ?? "", /is on master, not main/);
  assert.equal((result as { whose?: string }).whose, "user");
});

test("a main checkout with changes not committed lands nothing, and is the user's", async (t) => {
  const { checkout, worktree } = repoOn(t, "master");
  commit(worktree, "NOTES.md", "a note\n");
  writeFileSync(join(checkout, "README.md"), "one\ntwo\nthree\nfour\n");
  const result = await land([{ name: "dots", worktree, checkout, check: null, checked: null, base: "origin/master" }]);
  assert.equal(result.state, "stopped");
  assert.equal((result as { whose?: string }).whose, "user");
  // The stop names the changed file, so whoever reads it knows what to commit or drop.
  assert.match(result.output ?? "", /^ M README\.md$/);
  assert.notEqual(git(checkout, "rev-parse", "master"), git(worktree, "rev-parse", "HEAD"));
});

/** A land script as a project names one: rebase on main, then fast-forward main in the checkout. */
const LAND_SCRIPT = 'git rebase -q main && git -C "$CHECKOUT" merge -q --ff-only "$(git rev-parse HEAD)"';

test("a project's own land command lands the branch instead of the plugin's rebase and fast-forward", async (t) => {
  const { checkout, worktree } = repoOn(t, "main");
  commit(worktree, "NOTES.md", "a note\n");
  commit(checkout, "OTHER.md", "moved on\n");
  const moved = git(checkout, "rev-parse", "main");
  const result = await land([{ name: "shop", worktree, checkout, check: "false", checked: null, base: null, land: `export CHECKOUT=${checkout}; ${LAND_SCRIPT}` }]);
  assert.equal(result.state, "landed", `${result.why} ${result.output}`);
  assert.equal(git(checkout, "rev-parse", "main"), git(worktree, "rev-parse", "HEAD"));
  assert.deepEqual(result.commits, [{ repo: "shop", commit: git(worktree, "rev-parse", "HEAD"), base: moved }]);
});

test("a land command that fails lands nothing and hands back its output", async (t) => {
  const { checkout, worktree } = repoOn(t, "main");
  commit(worktree, "NOTES.md", "a note\n");
  const before = git(checkout, "rev-parse", "main");
  const result = await land([{ name: "shop", worktree, checkout, check: null, checked: null, base: null, land: "echo 'not landed: the recheck failed' >&2; exit 1" }]);
  assert.equal(result.state, "stopped");
  assert.match(result.why ?? "", /land command failed/);
  assert.match(result.output ?? "", /exit 1\nnot landed: the recheck failed/);
  assert.equal(git(checkout, "rev-parse", "main"), before);
});

test("a land command that passes without landing is not counted as landed", async (t) => {
  const { checkout, worktree } = repoOn(t, "main");
  commit(worktree, "NOTES.md", "a note\n");
  const result = await land([{ name: "shop", worktree, checkout, check: null, checked: null, base: null, land: "true" }]);
  assert.equal(result.state, "stopped");
  assert.match(result.why ?? "", /main does not hold/);
});

test("a land command waits until every other repo is ready", async (t) => {
  const own = repoOn(t, "main");
  const other = repoOn(t, "main");
  commit(own.worktree, "NOTES.md", "a note\n");
  commit(other.worktree, "NOTES.md", "a note\n");
  const result = await land([
    { name: "studio", worktree: own.worktree, checkout: own.checkout, check: null, checked: null, base: null, land: `export CHECKOUT=${own.checkout}; ${LAND_SCRIPT}` },
    { name: "shop", worktree: other.worktree, checkout: other.checkout, check: "false", checked: null, base: null },
  ]);
  assert.equal(result.state, "stopped");
  assert.notEqual(git(own.checkout, "rev-parse", "main"), git(own.worktree, "rev-parse", "HEAD"));
});

/** A shell line that puts an empty commit on a checkout's branch, as a session or a sync job does during a landing. */
const moves = (checkout: string) => `git -C ${checkout} -c user.name=t -c user.email=t@t commit -q --allow-empty -m moved`;
const linesOf = (file: string) => readFileSync(file, "utf8").split("\n").filter(Boolean).length;

test("a linked repo whose main moves during the other repo's land command is rebased, checked again and lands", async (t) => {
  const own = repoOn(t, "main");
  const other = repoOn(t, "main");
  commit(own.worktree, "NOTES.md", "a note\n");
  commit(other.worktree, "NOTES.md", "a note\n");
  const runs = join(dirname(other.checkout), "runs");
  const result = await land([
    { name: "studio", worktree: own.worktree, checkout: own.checkout, check: null, checked: null, base: null, land: `export CHECKOUT=${own.checkout}; ${LAND_SCRIPT} && ${moves(other.checkout)}` },
    { name: "shop", worktree: other.worktree, checkout: other.checkout, check: `echo run >> ${runs}`, checked: null, base: null },
  ]);
  assert.equal(result.state, "landed", `${result.why} ${result.output}`);
  assert.equal(git(own.checkout, "rev-parse", "main"), git(own.worktree, "rev-parse", "HEAD"));
  const head = git(other.worktree, "rev-parse", "HEAD");
  assert.equal(git(other.checkout, "rev-parse", "main"), head);
  assert.equal(git(other.checkout, "log", "--format=%s", "-2", "main"), "edit NOTES.md\nmoved");
  assert.equal(linesOf(runs), 2, "the head that landed passed the check");
  assert.equal(result.commits?.find((each) => each.repo === "shop")?.commit, head);
  const trail = (result.progress as { trail: { stage: string }[] }).trail.map((entry) => entry.stage);
  assert.deepEqual(trail.slice(trail.indexOf("rebase")), ["rebase", "check", "land", "rebase", "check", "fast-forward"], "no fast-forward shows before the one that ran");
});

test("a check that runs again after its main moves during the first gives the landing the time of one more", async (t) => {
  const { checkout, worktree } = repoOn(t, "main");
  commit(worktree, "NOTES.md", "a note\n");
  const gate = join(dirname(checkout), "gate");
  t.after(() => rmSync(gate, { force: true }));
  // The first run moves main and closes the gate; the second waits on it.
  const check = `if [ -e ${gate}.first ]; then ${whileGate(gate)}; else touch ${gate}.first ${gate}; ${moves(checkout)}; fi`;
  const { wait } = await start([{ name: "shop", worktree, checkout, check, checked: null, base: null }]);
  const running = (await until(() => wait(0), (read) => "budgetMs" in read || read.state === "landed" || read.state === "stopped", "a longer budget")) as { budgetMs?: number };
  assert.equal(running.budgetMs, TIMEOUT_MS * 2);
  rmSync(gate);
  assert.equal((await wait(HANG_MS)).state, "landed");
});

test("a repo whose main moves during each of its checks stops on the user after three more rebases, and main keeps what moved it", async (t) => {
  const { checkout, worktree } = repoOn(t, "main");
  commit(worktree, "NOTES.md", "a note\n");
  const runs = join(dirname(checkout), "runs");
  const result = await land([{ name: "shop", worktree, checkout, check: `echo run >> ${runs}; ${moves(checkout)}`, checked: null, base: null }]);
  assert.equal(result.state, "stopped");
  assert.match(result.why ?? "", /main moved again after 3 more rebases/);
  assert.equal((result as { whose?: string }).whose, "user");
  assert.equal(linesOf(runs), 4);
  assert.equal(git(checkout, "log", "--format=%s", "-1", "main"), "moved");
});

test("a landing that untracks a file the main checkout keeps as its own lands, and the laptop's copy stays", async (t) => {
  const { checkout, worktree } = repoOn(t, "main");
  commit(checkout, "hosts.yml", "user: shared\n");
  git(worktree, "rebase", "-q", "main");
  // The laptop keeps its own copy: marked skip-worktree, and changed.
  git(checkout, "update-index", "--skip-worktree", "hosts.yml");
  writeFileSync(join(checkout, "hosts.yml"), "user: mine\n");
  git(worktree, "rm", "-q", "hosts.yml");
  git(worktree, "commit", "-qm", "untrack hosts.yml");
  const result = await land([{ name: "dots", worktree, checkout, check: null, checked: null, base: null }]);
  assert.equal(result.state, "landed", JSON.stringify(result));
  assert.equal(readFileSync(join(checkout, "hosts.yml"), "utf8"), "user: mine\n");
  assert.equal(git(checkout, "ls-files", "hosts.yml"), "");
});

/** Where a worktree's landing keeps the pid of its running command. */
const pidFileOf = (worktree: string) => join(git(worktree, "rev-parse", "--absolute-git-dir"), "bb-land.pid");
/** Once the landing's command started in `worktree`: the host writes its pid file then. */
const commandStarted = (worktree: string) => until(() => existsSync(pidFileOf(worktree)), (kept) => kept, `the pid file in ${worktree}`);

test("a landing job reads running while its check runs, keeps the check's pid, then reads its end", async (t) => {
  const { checkout, worktree } = repoOn(t, "main");
  commit(worktree, "NOTES.md", "a note\n");
  // The check ends once the test removes its gate, so it runs for as long as the test reads it.
  const gate = join(worktree, "..", "gate");
  writeFileSync(gate, "");
  const { wait } = await start([{ name: "shop", worktree, checkout, check: `${whileGate(gate)}`, checked: null, base: null }]);
  // Before its check starts the job reads queued, while its turn looks for a command an earlier worker left.
  const started = async () => {
    assert.match((await wait(0)).state, /^(queued|running)$/);
    return existsSync(pidFileOf(worktree));
  };
  await until(started, (kept) => kept, "the running check's pid file");
  assert.equal((await wait(0)).state, "running");
  rmSync(gate);
  const ended = await wait(HANG_MS);
  assert.equal(ended.state, "landed", JSON.stringify(ended));
  assert.equal(git(checkout, "rev-parse", "main"), git(worktree, "rev-parse", "HEAD"));
  assert.ok(!existsSync(pidFileOf(worktree)), "the pid file goes once the check ends");
});

test("while a landing's check runs, a wait reads the last 10 lines it printed, the last one also as its line", async (t) => {
  const { checkout, worktree } = repoOn(t, "main");
  commit(worktree, "NOTES.md", "a note\n");
  const gate = join(worktree, "..", "gate");
  writeFileSync(gate, "");
  const check = `for n in $(seq 1 14); do echo "  suite $n"; done; echo; ${whileGate(gate)}`;
  const { wait } = await start([{ name: "shop", worktree, checkout, check, checked: null, base: null }]);
  const running = await until(() => wait(0), (each) => (each.progress as { line?: string } | undefined)?.line === "suite 14", "the check's last line");
  const progress = running.progress as { line: string; lines: string[] };
  assert.deepEqual(progress.lines, Array.from({ length: 10 }, (_, index) => `  suite ${index + 5}`), "the last 10 lines, indents kept, the blank line left out");
  rmSync(gate);
  assert.equal((await wait(HANG_MS)).state, "landed");
});

test("a landing the host worker lost reads running while its command lives, lost while main lacks it, landed once main holds it", async (t) => {
  const { checkout, worktree } = repoOn(t, "main");
  commit(worktree, "NOTES.md", "a note\n");
  // No job of this task in the worker, as after a restart; its command still runs.
  const lostWait = (waitMs: number) =>
    handler("landWait")({ job: "thr_lostjob@1", repos: [{ name: "shop", worktree, checkout, base: null }], waitMs });
  const command = spawn("sleep", ["30"]);
  t.after(() => command.kill());
  writeFileSync(pidFileOf(worktree), String(command.pid));
  assert.equal((await lostWait(0)).state, "running");
  command.kill();
  await new Promise((resolve) => command.once("exit", resolve));
  assert.equal((await lostWait(0)).state, "lost");
  assert.ok(!existsSync(pidFileOf(worktree)), "a pid file of a process gone is removed");
  const before = git(checkout, "rev-parse", "main");
  git(checkout, "merge", "-q", "--ff-only", "task");
  assert.deepEqual(await lostWait(0), { state: "landed", commits: [{ repo: "shop", commit: git(worktree, "rev-parse", "HEAD"), base: before }] });
});

test("a landing records the commit main held before it, which a rebase makes the moved main, not where the branch was cut", async (t) => {
  const { checkout, worktree } = repoOn(t, "main");
  const cutAt = git(checkout, "rev-parse", "main");
  commit(worktree, "NOTES.md", "a note\n");
  commit(checkout, "OTHER.md", "moved on\n");
  const moved = git(checkout, "rev-parse", "main");
  const result = await land([{ name: "shop", worktree, checkout, check: null, checked: null, base: null }]);
  assert.notEqual(moved, cutAt);
  assert.deepEqual(result.commits, [{ repo: "shop", commit: git(worktree, "rev-parse", "HEAD"), base: moved }]);
});

test("a past landing's base is read from the reflog of the branch its checkout lands on", async (t) => {
  const { checkout, worktree } = repoOn(t, "main");
  const before = git(checkout, "rev-parse", "main");
  commit(worktree, "NOTES.md", "a note\n");
  git(checkout, "merge", "-q", "--ff-only", "task");
  const head = git(checkout, "rev-parse", "main");
  const read = entry.handlers.landedBase as unknown as (input: { path: string; head: string; branch: string | null }) => Promise<{ base: string | null }>;
  assert.deepEqual(await read({ path: checkout, head, branch: null }), { base: before });
  git(checkout, "checkout", "-q", "-b", "develop", before);
  commit(checkout, "DEV.md", "on develop\n");
  const developHead = git(checkout, "rev-parse", "develop");
  git(checkout, "checkout", "-q", "main");
  assert.deepEqual(await read({ path: checkout, head: developHead, branch: "origin/develop" }), { base: before }, "a linked repo's base names its branch");
});

test("a landed head the branch took by a reset has no base: the old value is no ancestor of it", async (t) => {
  const { checkout, worktree } = repoOn(t, "main");
  const start = git(checkout, "rev-parse", "main");
  commit(checkout, "SIDE.md", "side\n");
  git(checkout, "reset", "-q", "--hard", start);
  assert.equal(await landedBase(checkout, "main", start), null);
  commit(worktree, "NOTES.md", "a note\n");
  assert.equal(await landedBase(checkout, "main", git(worktree, "rev-parse", "HEAD")), null);
});

test("a second landing on one checkout reads queued until the first ends, then lands after it", async (t) => {
  const { checkout, worktree } = repoOn(t, "main");
  const second = join(worktree, "..", "second");
  git(checkout, "worktree", "add", "-q", "-b", "second", second);
  commit(worktree, "NOTES.md", "a note\n");
  commit(second, "PRICES.md", "a price\n");
  const gate = join(worktree, "..", "gate");
  writeFileSync(gate, "");
  const first = await start([{ name: "shop", worktree, checkout, check: `${whileGate(gate)}`, checked: null, base: null }]);
  const next = await start([{ name: "shop", worktree: second, checkout, check: "true", checked: null, base: null }]);
  await commandStarted(worktree);
  const running = await first.wait(0);
  assert.equal(running.state, "running");
  // An answer is JSON: a job with no budget of its own leaves the budget out, never undefined.
  assert.ok(!("budgetMs" in running), JSON.stringify(running));
  const queued = await next.wait(100);
  assert.equal(queued.state, "queued", "the second waits for the first, on the same checkout");
  assert.equal((queued.progress as { ahead?: string }).ahead, first.job, "the second names the job that holds the checkout");
  rmSync(gate);
  assert.equal((await first.wait(HANG_MS)).state, "landed");
  const ended = await next.wait(HANG_MS);
  assert.equal(ended.state, "landed", JSON.stringify(ended));
  assert.equal(git(checkout, "log", "--format=%s", "-2"), "edit PRICES.md\nedit NOTES.md");
});

test("a stop ends a landing that waits for its turn before it runs, and leaves the one that runs", async (t) => {
  const { checkout, worktree } = repoOn(t, "main");
  const second = join(worktree, "..", "second");
  git(checkout, "worktree", "add", "-q", "-b", "second", second);
  commit(worktree, "NOTES.md", "a note\n");
  commit(second, "PRICES.md", "a price\n");
  const gate = join(worktree, "..", "gate");
  writeFileSync(gate, "");
  const ran = join(worktree, "..", "ran");
  const first = await start([{ name: "shop", worktree, checkout, check: `${whileGate(gate)}`, checked: null, base: null }]);
  const next = await start([{ name: "shop", worktree: second, checkout, check: `touch ${ran}`, checked: null, base: null }]);
  await commandStarted(worktree);
  assert.equal((await next.wait(100)).state, "queued");
  assert.deepEqual(await handler("landStop")({ repos: [{ name: "shop", worktree: second, checkout, base: null }] }), { stopped: 1 });
  const ended = await next.wait(HANG_MS);
  assert.deepEqual([ended.state, ended.why], ["stopped", "stopped before its turn"]);
  rmSync(gate);
  assert.equal((await first.wait(HANG_MS)).state, "landed");
  assert.ok(!existsSync(ran), "the stopped landing ran its check");
  assert.equal(git(checkout, "log", "--format=%s", "-1"), "edit NOTES.md");
});

test("of two landings queued on one checkout, the higher-ranked task's starts first, though it came later", async (t) => {
  const { checkout, worktree } = repoOn(t, "main");
  const dir = join(worktree, "..");
  const [low, top] = [join(dir, "low"), join(dir, "top")];
  git(checkout, "worktree", "add", "-q", "-b", "low", low);
  git(checkout, "worktree", "add", "-q", "-b", "top", top);
  commit(worktree, "FIRST.md", "first\n");
  commit(low, "LOW.md", "low\n");
  commit(top, "TOP.md", "top\n");
  // The ranks heavy-suite reads, in a cache folder of the test's own: the later task ranks first.
  const cache = join(dir, "cache");
  mkdirSync(cache);
  writeFileSync(join(cache, "bb-rank.tsv"), `${low}\t3\n${top}\t1\n`);
  const before = process.env.XDG_CACHE_HOME;
  process.env.XDG_CACHE_HOME = cache;
  t.after(() => (before === undefined ? delete process.env.XDG_CACHE_HOME : (process.env.XDG_CACHE_HOME = before)));
  const gate = join(dir, "gate");
  writeFileSync(gate, "");
  const order = join(dir, "order.log");
  const first = await start([{ name: "shop", worktree, checkout, check: `${whileGate(gate)}`, checked: null, base: null }]);
  await commandStarted(worktree);
  const lower = await start([{ name: "shop", worktree: low, checkout, check: `echo low >> ${order}`, checked: null, base: null }]);
  const higher = await start([{ name: "shop", worktree: top, checkout, check: `echo top >> ${order}`, checked: null, base: null }]);
  rmSync(gate);
  assert.equal((await first.wait(HANG_MS)).state, "landed");
  assert.equal((await higher.wait(HANG_MS)).state, "landed");
  assert.equal((await lower.wait(HANG_MS)).state, "landed");
  assert.equal(readFileSync(order, "utf8"), "top\nlow\n");
});

/**
 * A land command that lands its own worktree and those BB_LAND_WORKTREES names, in order, each rebased on
 * main and fast-forwarded, stopping at the first that holds a file named RED; each run adds a line to `log`.
 */
const batchScript = (checkout: string, log: string) =>
  `echo run >> ${log}; for w in "$PWD" ${"${(f)BB_LAND_WORKTREES}"}; do [ -n "$w" ] || continue; [ -e "$w/RED" ] && exit 1; ` +
  `git -C "$w" rebase -q main && git -C ${checkout} merge -q --ff-only "$(git -C "$w" rev-parse HEAD)" || exit 1; done`;

/** Three task worktrees on one checkout, each with a commit of its own, and a first job that holds the checkout until `gate` goes. */
async function queuedBehindOne(t: TestContext, red: string | null, held = "", afterA: (checkout: string) => Promise<void> = async () => {}) {
  const { checkout, worktree } = repoOn(t, "main");
  const dir = join(worktree, "..");
  const log = join(dir, "runs.log");
  const gate = join(dir, "gate");
  writeFileSync(gate, "");
  commit(worktree, "FIRST.md", "first\n");
  const first = await start([{ name: "shop", worktree, checkout, check: null, checked: null, base: null, land: `${whileGate(gate)}; ${batchScript(checkout, log)}` }]);
  await commandStarted(worktree);
  const queued = [];
  for (const name of ["a", "b", "c"]) {
    const each = join(dir, name);
    git(checkout, "worktree", "add", "-q", "-b", name, each);
    commit(each, `${name}.md`, `${name}\n`);
    if (name === red) commit(each, "RED", "red\n");
    // The same land command as the first job's turn will run: a rider needs the same one.
    queued.push({ name, worktree: each, job: await start([{ name: "shop", worktree: each, checkout, check: null, checked: null, base: null, land: `${held}${batchScript(checkout, log)}` }]) });
    if (name === "a") await afterA(checkout);
  }
  return { checkout, log, gate, first, queued };
}

test("three landings queued on one checkout land on one run of the land command", async (t) => {
  const batchGate = join(mkdtempSync(join(tmpdir(), "land-batch-")), "gate");
  writeFileSync(batchGate, "");
  t.after(() => rmSync(join(batchGate, ".."), { recursive: true, force: true }));
  const { checkout, log, gate, first, queued } = await queuedBehindOne(t, null, `${whileGate(batchGate)}; `);
  for (const each of queued) assert.equal((await each.job.wait(0)).state, "queued");
  rmSync(gate);
  assert.equal((await first.wait(HANG_MS)).state, "landed");
  const [leader, ...riders] = queued;
  await commandStarted(leader!.worktree);
  const { progress: _, ...running } = await leader!.job.wait(0);
  assert.deepEqual(running, { state: "running", budgetMs: BATCH_OF_THREE_MS }, "a batch of three may run 1 + log2(3), rounded up, timeouts");
  type Progress = { ahead?: string; trail: { stage: string; at: number }[] };
  const leading = (await leader!.job.wait(0)).progress as Progress;
  for (const rider of riders) {
    const read = await rider.job.wait(0);
    assert.equal(read.state, "queued", "a rider reads queued: its own budget does not run");
    // A rider lands with its leader: it waits behind no one, and its own turn comes before the leader's stages.
    const progress = read.progress as Progress;
    assert.equal(progress.ahead, undefined);
    assert.deepEqual(progress.trail.map((entry) => entry.stage), ["turn", ...leading.trail.slice(1).map((entry) => entry.stage)]);
    assert.ok(progress.trail[0]!.at <= progress.trail[1]!.at, "its own turn starts before the batch's stages");
  }
  rmSync(batchGate);
  for (const each of queued) {
    const ended = await each.job.wait(HANG_MS);
    assert.equal(ended.state, "landed", JSON.stringify(ended));
    assert.deepEqual(ended.commits, [{ repo: "shop", commit: git(each.worktree, "rev-parse", "HEAD"), base: git(each.worktree, "rev-parse", "HEAD^") }]);
  }
  assert.equal(readFileSync(log, "utf8"), "run\nrun\n", "the first job's run, then one run for the three");
  assert.equal(git(checkout, "log", "--format=%s", "-3"), "edit c.md\nedit b.md\nedit a.md");
});

test("a landing run inside another batch's command never lands that batch's worktrees", async (t) => {
  const outer = repoOn(t, "main");
  commit(outer.worktree, "OUTER.md", "outer\n");
  commit(outer.checkout, "MOVED.md", "moved\n");
  const outerHead = git(outer.worktree, "rev-parse", "HEAD");
  const before = process.env.BB_LAND_WORKTREES;
  process.env.BB_LAND_WORKTREES = outer.worktree;
  t.after(() => (before === undefined ? delete process.env.BB_LAND_WORKTREES : (process.env.BB_LAND_WORKTREES = before)));
  const { checkout, worktree } = repoOn(t, "main");
  commit(worktree, "NOTES.md", "a note\n");
  const log = join(worktree, "..", "runs.log");
  const result = await land([{ name: "shop", worktree, checkout, check: null, checked: null, base: null, land: batchScript(checkout, log) }]);
  assert.equal(git(outer.worktree, "rev-parse", "HEAD"), outerHead, "the outer batch's worktree is not rebased");
  assert.equal(result.state, "landed", JSON.stringify(result));
});

test("in a batch, the first job not landed stops with the command's output, and a later one lands on its own turn", async (t) => {
  const { checkout, log, gate, first, queued } = await queuedBehindOne(t, "b");
  rmSync(gate);
  assert.equal((await first.wait(HANG_MS)).state, "landed");
  const [a, b, c] = queued;
  assert.equal((await a!.job.wait(HANG_MS)).state, "landed");
  const stopped = await b!.job.wait(HANG_MS);
  assert.equal(stopped.state, "stopped");
  assert.match(stopped.why ?? "", /did not land it/);
  assert.match(stopped.output ?? "", /exit 1/);
  // c's own turn starts as the batch ends, so main is read once c ended: never b, and c by its own run.
  const later = await c!.job.wait(HANG_MS);
  assert.equal(later.state, "landed", JSON.stringify(later));
  assert.equal(readFileSync(log, "utf8"), "run\nrun\nrun\n", "the first job's run, the batch's, then c's own");
  assert.equal(git(checkout, "log", "--format=%s", "-2"), "edit c.md\nedit a.md", "main holds a then c, and never b");
});

test("a batch takes no job queued after one that cannot ride: that one keeps its turn first", async (t) => {
  let between: Awaited<ReturnType<typeof start>> | undefined;
  // A job with no land command, which cannot ride, queued after a and before b and c.
  const { checkout, log, gate, first, queued } = await queuedBehindOne(t, null, "", async (checkout) => {
    const plain = join(checkout, "..", "plain");
    git(checkout, "worktree", "add", "-q", "-b", "plain", plain);
    commit(plain, "PLAIN.md", "plain\n");
    between = await start([{ name: "shop", worktree: plain, checkout, check: null, checked: null, base: null }]);
  });
  rmSync(gate);
  assert.equal((await first.wait(HANG_MS)).state, "landed");
  for (const each of [queued[0]!.job, between!, queued[1]!.job, queued[2]!.job]) assert.equal((await each.wait(HANG_MS)).state, "landed");
  assert.equal(git(checkout, "log", "--format=%s", "-4"), "edit c.md\nedit b.md\nedit PLAIN.md\nedit a.md");
  assert.equal(readFileSync(log, "utf8"), "run\nrun\nrun\n", "the first job's run, a's alone, then one for b and c");
});

/** The test's TypeScript loader, which a host worker of its own takes too. */
const TS_RESOLVE = new URL("./support/ts-resolve.mjs", import.meta.url).pathname;

/** Start landing job `job` in a host worker of its own, and return that worker once it answered "started". */
async function workerLanding(t: TestContext, job: string, repos: Repo[]) {
  const input = { job, repos: repos.map((repo) => ({ land: null, crunch: false, timeoutMs: TIMEOUT_MS, ...repo })) };
  const worker = spawn(process.execPath, ["--import", TS_RESOLVE, new URL("./support/land-worker.ts", import.meta.url).pathname, JSON.stringify(input)], {
    stdio: ["ignore", "pipe", "inherit"],
  });
  t.after(() => worker.kill("SIGKILL"));
  const answer = await new Promise<string>((resolve) => worker.stdout.once("data", (chunk: Buffer) => resolve(chunk.toString().trim())));
  assert.equal(answer, "started");
  return worker;
}

/** The stages a landing job kept beside its worktree's pid file, in the order it entered them. */
function keptStages(worktree: string): string[] {
  const kept = join(dirname(pidFileOf(worktree)), "bb-land.progress");
  if (!existsSync(kept)) return [];
  return (JSON.parse(readFileSync(kept, "utf8")) as { trail: { stage: string }[] }).trail.map((entry) => entry.stage);
}

test("a landing a reload cut off reads its stages and its check's last line from the new worker's wait", async (t) => {
  const { checkout, worktree } = repoOn(t, "main");
  commit(worktree, "NOTES.md", "a note\n");
  const gate = join(worktree, "..", "gate");
  writeFileSync(gate, "");
  const repo: Repo = { name: "shop", worktree, checkout, check: `echo "suite one"; ${whileGate(gate)}`, checked: null, base: null };
  const worker = await workerLanding(t, "thr_cut@1", [repo]);
  await commandStarted(worktree);
  await until(() => keptStages(worktree), (stages) => stages.at(-1) === "check", "the kept check stage");
  // A reload ends the worker; its check runs on.
  worker.kill("SIGKILL");
  await new Promise((resolve) => worker.once("exit", resolve));
  const read = () => handler("landWait")({ job: "thr_cut@1", repos: [{ name: "shop", worktree, checkout, base: null }], waitMs: 0 });
  const running = await until(read, (each) => (each.progress as { line?: string } | undefined)?.line === "suite one", "the check's first line");
  assert.equal(running.state, "running");
  assert.deepEqual((running.progress as { lines?: string[] }).lines, ["suite one"], "the new worker reads the last lines too");
  const progress = running.progress as { stages: string[]; trail: { stage: string }[] };
  assert.deepEqual(progress.stages, ["turn", "rebase", "check", "fast-forward"]);
  assert.deepEqual(progress.trail.map((entry) => entry.stage), ["turn", "rebase", "check"]);
  rmSync(gate);
  await until(read, (each) => each.state !== "running", "the check's end");
});

test("stage lines a land command prints at once are kept in their order, and a reload reads the last one", async (t) => {
  const { checkout, worktree } = repoOn(t, "main");
  commit(worktree, "NOTES.md", "a note\n");
  const gate = join(worktree, "..", "gate");
  writeFileSync(gate, "");
  const land = `echo "bb-land-stages: Sync | Recheck | Push"; echo "bb-land-stage: Sync"; echo "bb-land-stage: Recheck"; echo "bb-land-stage: Push"; echo pushing; ${whileGate(gate)}`;
  const worker = await workerLanding(t, "thr_burst@1", [{ name: "shop", worktree, checkout, check: null, checked: null, base: null, land }]);
  await commandStarted(worktree);
  const read = () => handler("landWait")({ job: "thr_burst@1", repos: [{ name: "shop", worktree, checkout, base: null }], waitMs: 0 });
  // The worker reads the lines each second: once it kept the last stage, a reload ends it.
  await until(() => keptStages(worktree), (stages) => stages.at(-1) === "land:Push", "the kept Push stage");
  worker.kill("SIGKILL");
  await new Promise((resolve) => worker.once("exit", resolve));
  const progress = (await read()).progress as { stages: string[]; trail: { stage: string }[]; line?: string };
  assert.deepEqual(progress.stages, ["turn", "land:Sync", "land:Recheck", "land:Push"]);
  assert.deepEqual(progress.trail.map((entry) => entry.stage), ["turn", "land", "land:Sync", "land:Recheck", "land:Push"]);
  assert.equal(progress.line, "pushing");
  rmSync(gate);
  await until(read, (each) => each.state !== "running", "the land command's end");
});

test("a land command outlives the host worker that started it, and a new worker's landing waits for it", async (t) => {
  const { checkout, worktree } = repoOn(t, "main");
  const next = join(worktree, "..", "next");
  git(checkout, "worktree", "add", "-q", "-b", "next", next);
  commit(worktree, "NOTES.md", "a note\n");
  commit(next, "NEXT.md", "next\n");
  const gate = join(worktree, "..", "gate");
  const ticks = join(worktree, "..", "ticks");
  writeFileSync(gate, "");
  // One command, as a project's land command is, which prints while it runs and lands once the gate goes.
  const script = join(worktree, "..", "land.sh");
  writeFileSync(script, `${whileGate(gate, `echo tick; echo tick >> ${ticks}; `)}\ngit rebase -q main && git -C ${checkout} merge -q --ff-only "$(git rev-parse HEAD)"\n`);
  const lands = (tree: string): Repo => ({ name: "shop", worktree: tree, checkout, check: null, checked: null, base: null, land: `/bin/sh ${script}` });
  const worker = await workerLanding(t, "thr_left@1", [lands(worktree)]);
  await commandStarted(worktree);
  // The pid file comes before the command's first line: the count of lines starts once there is one.
  await until(() => existsSync(ticks), (printed) => printed, "the land command's first line");
  const pid = Number(readFileSync(pidFileOf(worktree), "utf8"));
  // A reload ends the worker; the command runs on and still prints.
  worker.kill("SIGKILL");
  await new Promise((resolve) => worker.once("exit", resolve));
  const printed = readFileSync(ticks, "utf8").length;
  const printsOn = () => readFileSync(ticks, "utf8").length > printed;
  await until(() => printsOn() || !alive(pid), (ended) => ended, "a line the command prints after its worker ended, or its end");
  assert.ok(alive(pid) && printsOn(), "the land command lives on and prints");
  const job = await start([lands(next)]);
  assert.equal((await job.wait(1_000)).state, "queued", "the left land command holds the checkout");
  rmSync(gate);
  const ended = await job.wait(HANG_MS);
  assert.equal(ended.state, "landed", JSON.stringify(ended));
  assert.equal(git(checkout, "log", "--format=%s", "-2"), "edit NEXT.md\nedit NOTES.md", "the left command landed first, then the next");
});

test("a landing a reload left runs its land command once, and the two queued behind it land on one run after it", async (t) => {
  const { checkout, worktree } = repoOn(t, "main");
  const dir = join(worktree, "..");
  const log = join(dir, "runs.log");
  const gate = join(dir, "gate");
  writeFileSync(gate, "");
  commit(worktree, "A.md", "a\n");
  // Each run logs its start and its end, so two runs at once show as two starts in a row. A's prints while it runs.
  const logged = (body: string) => `echo start >> ${log}; ${body}${batchScript(checkout, log)}; echo end >> ${log}`;
  const lands = (tree: string, land: string): Repo => ({ name: "shop", worktree: tree, checkout, check: null, checked: null, base: null, land });
  const a = lands(worktree, logged(`${whileGate(gate, `echo tick; `)}; `));
  const worker = await workerLanding(t, "thr_reload@1", [a]);
  await commandStarted(worktree);
  // The reload: the worker that runs A's land command ends mid-run.
  worker.kill("SIGKILL");
  await new Promise((resolve) => worker.once("exit", resolve));
  const queued = [];
  for (const name of ["b", "c"]) {
    const each = join(dir, name);
    git(checkout, "worktree", "add", "-q", "-b", name, each);
    commit(each, `${name}.md`, `${name}\n`);
    queued.push({ worktree: each, job: await start([lands(each, logged(""))]) });
  }
  const readA = () => handler("landWait")({ job: "thr_reload@1", repos: [{ name: "shop", worktree, checkout, base: null }], waitMs: 0 });
  assert.equal((await readA()).state, "running", "A's land command lives on after its worker");
  for (const each of queued) assert.equal((await each.job.wait(0)).state, "queued", "B and C wait for A's command");
  rmSync(gate);
  for (const each of queued) {
    const ended = await each.job.wait(HANG_MS);
    assert.equal(ended.state, "landed", JSON.stringify(ended));
  }
  assert.equal((await readA()).state, "landed");
  assert.equal(readFileSync(log, "utf8"), "start\nrun\nend\nstart\nrun\nend\n", "A's run, then one run for B and C, never two at once");
  assert.equal(git(checkout, "log", "--format=%s", "-3"), "edit c.md\nedit b.md\nedit A.md");
});

test("a land command a reload left that fails reads stopped with its output, once, and never lost", async (t) => {
  const { checkout, worktree } = repoOn(t, "main");
  commit(worktree, "NOTES.md", "a note\n");
  const gate = join(worktree, "..", "gate");
  writeFileSync(gate, "");
  const a: Repo = { name: "shop", worktree, checkout, check: null, checked: null, base: null, land: `${whileGate(gate)}; echo the recheck failed; exit 3` };
  const worker = await workerLanding(t, "thr_failed@1", [a]);
  await commandStarted(worktree);
  worker.kill("SIGKILL");
  await new Promise((resolve) => worker.once("exit", resolve));
  const readA = () => handler("landWait")({ job: "thr_failed@1", repos: [{ name: "shop", worktree, checkout, base: null }], waitMs: 0 });
  assert.equal((await readA()).state, "running");
  rmSync(gate);
  const ended = await until(readA, (read) => read.state !== "running", "the left command's end");
  assert.equal(ended.state, "stopped", JSON.stringify(ended));
  assert.match(ended.output ?? "", /^exit 3\nthe recheck failed/);
  assert.equal((await readA()).state, "lost", "the stop is read once: a later try runs its landing again");
});

test("a land command a signal ended ends once its whole group did, so the next turn never runs beside its cleanup", async (t) => {
  const { checkout, worktree } = repoOn(t, "main");
  commit(worktree, "NOTES.md", "a note\n");
  const cleaned = join(worktree, "..", "cleaned");
  const ready = join(worktree, "..", "ready");
  // A runner that takes a while to clean up after the stop, as a suite's runners do. It is stopped only once its trap is set.
  const runner = `/bin/sh -c 'trap "sleep 1; touch ${cleaned}; exit 0" TERM; touch ${ready}; while :; do ${EXIT_WITH_TEST}; sleep 0.05; done' & wait`;
  const job = await start([{ name: "shop", worktree, checkout, check: null, checked: null, base: null, land: runner }]);
  await until(() => existsSync(ready), (set) => set, "the runner's trap");
  assert.deepEqual(await handler("landStop")({ repos: [{ name: "shop", worktree, checkout, base: null }] }), { stopped: 1 });
  const ended = await job.wait(HANG_MS);
  assert.equal(ended.state, "stopped", JSON.stringify(ended));
  assert.ok(existsSync(cleaned), "the runner's cleanup ended before the job did");
});

/** A land or check command as a host worker starts one, in a group of its own, its pid in `worktree`'s pid file. */
function leftCommand(t: TestContext, worktree: string) {
  const command = spawn("/bin/zsh", ["-lc", "sleep 300\nexit $?"], { stdio: "ignore", detached: true });
  t.after(() => {
    try {
      process.kill(-command.pid!);
    } catch {}
  });
  writeFileSync(pidFileOf(worktree), String(command.pid));
  return command;
}

test("a pid file whose pid another process took holds no landing", async (t) => {
  const { checkout, worktree } = repoOn(t, "main");
  const left = join(worktree, "..", "left");
  git(checkout, "worktree", "add", "-q", "-b", "left", left);
  commit(worktree, "NOTES.md", "a note\n");
  // A process that is no command a host worker started now has the pid the file names.
  const other = spawn("sleep", ["300"], { stdio: "ignore" });
  t.after(() => other.kill());
  writeFileSync(pidFileOf(left), String(other.pid));
  const ended = await (await start([{ name: "shop", worktree, checkout, check: "true", checked: null, base: null }])).wait(HANG_MS);
  assert.equal(ended.state, "landed", JSON.stringify(ended));
});

test("a command left past the job's timeout is stopped, and the job lands", async (t) => {
  const { checkout, worktree } = repoOn(t, "main");
  const left = join(worktree, "..", "left");
  git(checkout, "worktree", "add", "-q", "-b", "left", left);
  commit(worktree, "NOTES.md", "a note\n");
  const command = leftCommand(t, left);
  const ended = await (await start([{ name: "shop", worktree, checkout, check: "true", checked: null, base: null, timeoutMs: 1_000 }])).wait(HANG_MS);
  assert.equal(ended.state, "landed", JSON.stringify(ended));
  assert.notEqual(command.exitCode ?? command.signalCode, null, "the left command was stopped");
});

/** The state ps shows for a process, or null once no process has that pid. */
function stateOf(pid: number): string | null {
  try {
    return execFileSync("ps", ["-o", "stat=", "-p", String(pid)], { encoding: "utf8" }).trim();
  } catch (cause) {
    // ps exits 1 and prints nothing for a pid no process holds; any other failure is the test's to see.
    const failed = cause as { status?: number; stdout?: string };
    if (failed.status === 1 && !failed.stdout?.trim()) return null;
    throw cause;
  }
}
/**
 * True while a process runs. One that is exiting (E) or a zombie (Z) has ended: it waits only for the system or its
 * parent to collect it, which a loaded machine does late.
 */
const alive = (pid: number) => {
  const state = stateOf(pid);
  return state !== null && !state.startsWith("Z") && !state.includes("E");
};

test("a process that ended and waits to be collected does not count as alive", async (t) => {
  // perl forks a child that ends at once, and never waits for it until perl is killed: the child stays a zombie.
  const parent = spawn("/usr/bin/perl", ["-e", '$| = 1; my $child = fork; exit 0 unless $child; print "$child\\n"; sleep while 1'], { stdio: ["ignore", "pipe", "ignore"] });
  t.after(() => parent.kill());
  const child = Number(await new Promise<string>((resolve) => parent.stdout.once("data", (chunk: Buffer) => resolve(chunk.toString()))));
  while (!stateOf(child)?.startsWith("Z")) await new Promise((resolve) => setTimeout(resolve, 25));
  assert.equal(alive(child), false);
});
/** A check that starts a process of its own, as a suite starts its runners, and writes its pid in `file`. */
const checkWithChild = (file: string) => `sleep 300 & echo $! > ${file}; wait`;
/** The pid a check wrote, once it wrote it: a check starts as late as a busy laptop makes it. */
async function childOf(file: string): Promise<number> {
  const pid = await until(() => (existsSync(file) ? readFileSync(file, "utf8").trim() : ""), (text) => text !== "", `the check's ${file}`);
  return Number(pid);
}

test("a check past its timeout ends with every process it started", async (t) => {
  const { checkout, worktree } = repoOn(t, "main");
  commit(worktree, "NOTES.md", "a note\n");
  const file = join(worktree, "..", "child.pid");
  // The check's timeout runs on a mocked clock, moved past it once the check started its process, however late that is.
  // Date moves with it: the timeout reads the time to add back the minutes an urgent run's stops cost.
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const { wait } = await start([{ name: "shop", worktree, checkout, check: checkWithChild(file), checked: null, base: null }]);
  const child = await childOf(file);
  t.after(() => alive(child) && process.kill(child));
  t.mock.timers.tick(TIMEOUT_MS);
  // The timeout fired in the tick: the wait's own bound runs on the real clock again.
  t.mock.timers.reset();
  const ended = await wait(HANG_MS);
  assert.equal(ended.state, "stopped", JSON.stringify(ended));
  assert.match(ended.output ?? "", /exit SIGTERM/);
  assert.equal(alive(child), false, "the check's own process ended with it");
});

test("a landing the plugin stops ends its check with every process it started", async (t) => {
  const { checkout, worktree } = repoOn(t, "main");
  commit(worktree, "NOTES.md", "a note\n");
  const file = join(worktree, "..", "child.pid");
  const { wait } = await start([{ name: "shop", worktree, checkout, check: checkWithChild(file), checked: null, base: null }]);
  const child = await childOf(file);
  t.after(() => alive(child) && process.kill(child));
  await commandStarted(worktree);
  assert.deepEqual(await handler("landStop")({ repos: [{ name: "shop", worktree, checkout, base: null }] }), { stopped: 1 });
  const ended = await wait(HANG_MS);
  assert.equal(ended.state, "stopped", JSON.stringify(ended));
  assert.equal(alive(child), false, "the check's own process ended with it");
  assert.notEqual(git(checkout, "rev-parse", "main"), git(worktree, "rev-parse", "HEAD"));
});

test("a stop lets a git the land command runs finish its work, then ends the command", async (t) => {
  const { checkout, worktree } = repoOn(t, "main");
  commit(worktree, "NOTES.md", "a note\n");
  // A stand-in for git, as ps names it: a shell started through a link named git. It works until the gate goes.
  const bin = join(worktree, "..", "bin");
  mkdirSync(bin);
  symlinkSync("/bin/sh", join(bin, "git"));
  const gate = join(worktree, "..", "gate");
  const done = join(worktree, "..", "merged");
  writeFileSync(gate, "");
  // After git, the land command goes on, as a land script does: the stop ends that part.
  const runs = join(worktree, "..", "git-runs");
  const command = `${join(bin, "git")} -c 'touch ${runs}; ${whileGate(gate)}; touch ${done}'; sleep 30`;
  const { wait } = await start([{ name: "shop", worktree, checkout, check: null, checked: null, base: null, land: command }]);
  // The command's shell starts before its git: a stop between the two has no git to wait for.
  await until(() => existsSync(runs), (started) => started, "the land command's git");
  assert.deepEqual(await handler("landStop")({ repos: [{ name: "shop", worktree, checkout, base: null }] }), { stopped: 1 });
  await new Promise((resolve) => setTimeout(resolve, 500));
  assert.equal((await wait(0)).state, "running", "the stop waits while git runs");
  assert.ok(!existsSync(done));
  rmSync(gate);
  assert.equal((await wait(HANG_MS)).state, "stopped");
  assert.ok(existsSync(done), "git finished its work before the stop");
});

test("a land command stopped after its fast-forward reads landed", async (t) => {
  const { checkout, worktree } = repoOn(t, "main");
  commit(worktree, "NOTES.md", "a note\n");
  const merged = join(worktree, "..", "merged");
  const command = `export CHECKOUT=${checkout}; ${LAND_SCRIPT} && touch ${merged}; sleep 30`;
  const { wait } = await start([{ name: "shop", worktree, checkout, check: null, checked: null, base: null, land: command }]);
  await until(() => existsSync(merged), (done) => done, "the land command's fast-forward");
  await commandStarted(worktree);
  assert.deepEqual(await handler("landStop")({ repos: [{ name: "shop", worktree, checkout, base: null }] }), { stopped: 1 });
  const ended = await wait(HANG_MS);
  assert.equal(ended.state, "landed", JSON.stringify(ended));
});

test("a part lands on its swarm's branch alone, whatever the main checkout holds, and beside a landing on main", async (t) => {
  const { checkout, worktree } = repoOn(t, "main");
  git(checkout, "branch", "swarm/prices");
  const main = git(checkout, "rev-parse", "main");
  // The swarm's branch holds another part's commit, so this one is rebased on it.
  const other = join(dirname(checkout), "other");
  git(checkout, "worktree", "add", "-q", "-b", "other", other);
  commit(other, "OTHER.md", "another part\n");
  git(other, "fetch", "-q", ".", "HEAD:refs/heads/swarm/prices");
  const before = git(checkout, "rev-parse", "swarm/prices");
  commit(worktree, "NOTES.md", "a note\n");
  // The user's checkout is on a branch of their own, with a change not committed.
  git(checkout, "checkout", "-q", "-b", "mine");
  writeFileSync(join(checkout, "README.md"), "mine\n");
  // A landing on main of the same repo holds the repo's turn, until the gate opens.
  const gate = join(dirname(checkout), "gate");
  writeFileSync(gate, "");
  t.after(() => rmSync(gate, { force: true }));
  const holding = await start([{ name: "repo", worktree: other, checkout, check: null, checked: null, base: "main", land: whileGate(gate), timeoutMs: HANG_MS }]);

  const part = { name: "repo", worktree, checkout, check: null, checked: null, base: "swarm/prices", part: true };
  const result = await land([part]);
  assert.equal(result.state, "landed", result.why);
  assert.equal((await holding.wait(0)).state, "running", "the part did not wait for main's landing");
  rmSync(gate);
  await holding.wait(HANG_MS);
  const head = git(worktree, "rev-parse", "HEAD");
  assert.equal(git(checkout, "rev-parse", "swarm/prices"), head);
  assert.deepEqual(result.commits, [{ repo: "repo", commit: head, base: before }]);
  assert.equal(git(checkout, "log", "--format=%s", "-2", "swarm/prices"), "edit NOTES.md\nedit OTHER.md");
  assert.equal(git(checkout, "rev-parse", "main"), main, "main stays where it was");
  assert.equal(readFileSync(join(checkout, "README.md"), "utf8"), "mine\n");
});

test("a part stops on the user when a worktree has its swarm's branch checked out", async (t) => {
  const { checkout, worktree } = repoOn(t, "main");
  git(checkout, "worktree", "add", "-q", "-b", "swarm/prices", join(dirname(checkout), "lead"));
  const before = git(checkout, "rev-parse", "swarm/prices");
  commit(worktree, "NOTES.md", "a note\n");
  const result = await land([{ name: "repo", worktree, checkout, check: null, checked: null, base: "swarm/prices", part: true }]);
  assert.equal(result.state, "stopped");
  assert.match(result.why ?? "", /git refused to move swarm\/prices forward/);
  assert.equal(git(checkout, "rev-parse", "swarm/prices"), before);
});
