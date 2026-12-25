// A project's check as a host job: one per worktree and commit, read from its files by any host worker,
// stopped at its timeout or when a new commit takes its place. Each test runs a real check in a real repo.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildHandlers } from "../host/build.js";
import { commit, git, tempDir } from "./support/repo.js";

const TIMEOUT_MS = 60_000;

/** A repo with one commit, a counter of runs and a release file the held check waits for. */
function setUp(t: TestContext) {
  const dir = tempDir(t, "checkjob-");
  const repo = join(dir, "repo");
  execFileSync("git", ["init", "-q", "-b", "main", repo]);
  commit(repo, "README.md", "one\n");
  const counter = join(dir, "counter");
  const release = join(dir, "release");
  const held = `echo run >> ${counter}; while [ ! -f ${release} ]; do sleep 0.1; done; echo checked`;
  const runs = () => (existsSync(counter) ? readFileSync(counter, "utf8").split("\n").filter(Boolean).length : 0);
  return { repo, held, runs, release: () => writeFileSync(release, ""), counter };
}

// The handlers take no context from bb: the job is read from the worktree's files alone.
type Handlers = typeof buildHandlers;
const checkStart = buildHandlers.checkStart as unknown as (input: Parameters<Handlers["checkStart"]>[0]) => ReturnType<Handlers["checkStart"]>;
const checkWait = buildHandlers.checkWait as unknown as (input: Parameters<Handlers["checkWait"]>[0]) => ReturnType<Handlers["checkWait"]>;
const start = (path: string, command: string, timeoutMs = TIMEOUT_MS, base: string | null = null, swarm = false) => checkStart({ path, command, timeoutMs, base, swarm });
const wait = (path: string, commit: string, waitMs = 0) => checkWait({ path, commit, waitMs });

async function until(ok: () => boolean): Promise<void> {
  for (let look = 0; look < 200 && !ok(); look += 1) await new Promise((done) => setTimeout(done, 50));
  assert.ok(ok(), "the condition never held");
}

const pidOf = (repo: string, head: string) =>
  (JSON.parse(readFileSync(join(git(repo, "rev-parse", "--absolute-git-dir"), "bb-check", `${head}.json`), "utf8")) as { pid: number }).pid;

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

test("two starts on one commit run one check, which a worker started after reads to its end", async (t) => {
  const { repo, held, runs, release } = setUp(t);
  const [first, second] = await Promise.all([start(repo, held), start(repo, held)]);
  assert.equal(first.job.state, "running");
  assert.equal(second.job.state, "running");
  assert.equal(first.commit, git(repo, "rev-parse", "HEAD"));
  await until(() => runs() === 1);

  // Another process, as a host worker that came after, reads the job from its files alone.
  const read = execFileSync(
    process.execPath,
    ["--import", "./test/support/ts-resolve.mjs", "-e", `import("./host/build.ts").then(({ buildHandlers }) => buildHandlers.checkWait({ path: ${JSON.stringify(repo)}, commit: ${JSON.stringify(first.commit)}, waitMs: 0 })).then((job) => console.log(JSON.stringify(job)))`],
    { encoding: "utf8" },
  );
  assert.equal(JSON.parse(read).state, "running");

  release();
  const done = await wait(repo, first.commit, 10_000);
  assert.deepEqual({ state: done.state, exit: done.exit }, { state: "ended", exit: 0 });
  assert.match(done.output, /checked/);

  // A passed commit answers its end without a new run.
  const again = await start(repo, held);
  assert.equal(again.job.exit, 0);
  assert.equal(runs(), 1);
});

test("a check started by a worker that ended runs on to its end", async (t) => {
  const { repo, held, runs, release } = setUp(t);
  execFileSync(
    process.execPath,
    ["--import", "./test/support/ts-resolve.mjs", "-e", `import("./host/build.ts").then(({ buildHandlers }) => buildHandlers.checkStart({ path: ${JSON.stringify(repo)}, command: ${JSON.stringify(held)}, timeoutMs: ${TIMEOUT_MS} }))`],
  );
  await until(() => runs() === 1);
  const head = git(repo, "rev-parse", "HEAD");
  assert.equal((await wait(repo, head)).state, "running");
  release();
  const done = await wait(repo, head, 10_000);
  assert.deepEqual({ state: done.state, exit: done.exit }, { state: "ended", exit: 0 });
});

test("a failed check gives its exit and output, and the next start runs it again", async (t) => {
  const { repo, runs, counter } = setUp(t);
  const failing = `echo run >> ${counter}; echo broke; exit 3`;
  const { commit: head } = await start(repo, failing);
  const done = await wait(repo, head, 10_000);
  assert.deepEqual({ state: done.state, exit: done.exit }, { state: "ended", exit: 3 });
  assert.match(done.output, /broke/);
  await start(repo, failing);
  await wait(repo, head, 10_000);
  assert.equal(runs(), 2);
});

/** The processes running now: their pid, their parent's pid and their command. */
const processes = () =>
  execFileSync("ps", ["-A", "-ww", "-o", "pid=,ppid=,command="], { encoding: "utf8" })
    .split("\n")
    .map((row) => row.trim().match(/^(\d+)\s+(\d+)\s+(.*)$/))
    .flatMap((found) => (found ? [{ pid: Number(found[1]), ppid: Number(found[2]), command: found[3]! }] : []));

/** The check watchdogs this test process started and that still run: zsh children whose script reads BB_CHECK_PID. */
const watchdogsOf = (rows: ReturnType<typeof processes>) => rows.filter((row) => row.ppid === process.pid && row.command.includes("/bin/zsh -c") && row.command.includes("BB_CHECK_PID"));
const watchdogs = () => watchdogsOf(processes()).length;

/**
 * Every watchdog is past its last write: ended, or in the grace sleep that follows its stop. A watchdog whose look
 * raced the host's own stop writes the job's exit file a moment after the job ended, into a folder a test removes.
 */
const watchdogsWritten = () => {
  const rows = processes();
  return watchdogsOf(rows).every((dog) => rows.some((row) => row.ppid === dog.pid && row.command.startsWith("sleep")));
};

test("a check's watchdog ends with its check, long before the check's timeout", async (t) => {
  const { repo, held, runs, release } = setUp(t);
  const { commit: head } = await start(repo, held);
  await until(() => runs() === 1);
  assert.ok(watchdogs() >= 1, "the running check has its watchdog");
  release();
  assert.equal((await wait(repo, head, 10_000)).exit, 0);
  // The timeout is a minute away: a watchdog that slept through it would hold a process for each check, all that time.
  await until(() => watchdogs() === 0);
});

test("a check past its timeout is stopped and says so", async (t) => {
  const { repo, held } = setUp(t);
  const { commit: head } = await start(repo, held, 1000);
  const pid = pidOf(repo, head);
  const done = await wait(repo, head, 10_000);
  assert.deepEqual({ state: done.state, exit: done.exit }, { state: "ended", exit: null });
  assert.match(done.output, /Stopped after 1 s\./);
  await until(() => !alive(pid));
  await until(watchdogsWritten);
});

test("a start on a new commit stops the check of the old one", async (t) => {
  const { repo, held, runs, release } = setUp(t);
  const old = await start(repo, held);
  await until(() => runs() === 1);
  const pid = pidOf(repo, old.commit);
  commit(repo, "README.md", "two\n");
  const next = await start(repo, held);
  assert.notEqual(next.commit, old.commit);
  await until(() => !alive(pid));
  await until(() => runs() === 2);
  release();
  assert.equal((await wait(repo, next.commit, 10_000)).exit, 0);
});

test("files not committed start nothing", async (t) => {
  const { repo, held, runs } = setUp(t);
  writeFileSync(join(repo, "loose.md"), "x\n");
  const started = await start(repo, held);
  assert.equal(started.files, 1);
  assert.equal(started.job.state, "ended");
  assert.equal(runs(), 0);
});

test("a check past its timeout is stopped by its own watchdog, with no host worker left to read it", async (t) => {
  const { repo, held, runs } = setUp(t);
  execFileSync(
    process.execPath,
    ["--import", "./test/support/ts-resolve.mjs", "-e", `import("./host/build.ts").then(({ buildHandlers }) => buildHandlers.checkStart({ path: ${JSON.stringify(repo)}, command: ${JSON.stringify(held)}, timeoutMs: 1000 }))`],
  );
  await until(() => runs() === 1);
  const head = git(repo, "rev-parse", "HEAD");
  const pid = pidOf(repo, head);
  // Only the files are read here: no checkWait, which would stop it itself.
  const exitFile = join(git(repo, "rev-parse", "--absolute-git-dir"), "bb-check", `${head}.exit`);
  await until(() => existsSync(exitFile) && readFileSync(exitFile, "utf8").trim() === "stopped");
  await until(() => !alive(pid));
});

test("a start on the same commit with another command stops the old check and runs the new one", async (t) => {
  const { repo, held, runs, counter } = setUp(t);
  const old = await start(repo, held);
  await until(() => runs() === 1);
  const pid = pidOf(repo, old.commit);
  const other = `echo run >> ${counter}; echo other`;
  await start(repo, other);
  await until(() => !alive(pid));
  const done = await wait(repo, old.commit, 10_000);
  assert.deepEqual({ exit: done.exit, output: done.output.trim() }, { exit: 0, output: "other" });
});

test("a running check's read gives the last line it printed, past its colour codes and carriage returns", async (t) => {
  const { repo, release } = setUp(t);
  const releaseFile = join(repo, "..", "release");
  const printing = `echo 'ok 1 - the fold'; printf '\\033[32mok 2 - the host\\033[0m\\n'; printf 'progress 10%%\\rprogress 90%%\\n'; while [ ! -f ${releaseFile} ]; do sleep 0.1; done; echo checked`;
  const started = await start(repo, printing);
  assert.equal(started.job.state, "running");
  let job = await wait(repo, started.commit);
  for (let look = 0; look < 200 && job.line !== "progress 90%"; look += 1) {
    await new Promise((done) => setTimeout(done, 50));
    job = await wait(repo, started.commit);
  }
  assert.equal(job.state, "running");
  assert.equal(job.line, "progress 90%");
  release();
  const ended = await wait(repo, started.commit, TIMEOUT_MS);
  assert.equal(ended.state, "ended");
  assert.equal(ended.line ?? null, null);
});

test("a part's check reads its swarm's branch as its base, and a check with none never inherits one", async (t) => {
  const { repo } = setUp(t);
  const outer = process.env.BB_CHECK_BASE;
  process.env.BB_CHECK_BASE = "swarm/outer";
  t.after(() => (outer === undefined ? delete process.env.BB_CHECK_BASE : (process.env.BB_CHECK_BASE = outer)));
  const part = await start(repo, 'echo "from [$BB_CHECK_BASE]"', TIMEOUT_MS, "swarm/prices");
  assert.match((await wait(repo, part.commit, TIMEOUT_MS)).output, /from \[swarm\/prices\]/);
  const alone = await start(repo, 'echo "from  [$BB_CHECK_BASE]"');
  assert.match((await wait(repo, alone.commit, TIMEOUT_MS)).output, /from {2}\[\]/);
});

test("the check of a whole swarm says so to its command, and any other never inherits it", async (t) => {
  const { repo } = setUp(t);
  const outer = process.env.BB_CHECK_SWARM;
  process.env.BB_CHECK_SWARM = "1";
  t.after(() => (outer === undefined ? delete process.env.BB_CHECK_SWARM : (process.env.BB_CHECK_SWARM = outer)));
  const whole = await start(repo, 'echo "swarm [$BB_CHECK_SWARM]"', TIMEOUT_MS, null, true);
  assert.match((await wait(repo, whole.commit, TIMEOUT_MS)).output, /swarm \[1\]/);
  const alone = await start(repo, 'echo "swarm  [$BB_CHECK_SWARM]"');
  assert.match((await wait(repo, alone.commit, TIMEOUT_MS)).output, /swarm {2}\[\]/);
});
