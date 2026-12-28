// Landing an accepted task: each repo's branch onto its main checkout, by fast-forward or by its own land command.
import { mkdir, open, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { CHECKED_HEAD_ENV, CRUNCH_ENV, LAND_LINES_KEPT, LAND_LINES_LIVE, LandMark, LandStage, shortCommit, type HostHandlers, type LandedCommit, type LandProgress, type LandResult, type LandWait } from "../model/index.js";
import { spawn } from "node:child_process";
import { asShown, lastLines, lastLinesOf, TERMINAL_CODES } from "./lastline.js";
import { git, processAlive, run, signalGroup, stopGroup } from "./run.js";
import { rankOfFolder, stoppedMs } from "./slots.js";
import { rebasing, settleSquash, squashBranch } from "./squash.js";
import { lastWake } from "./wake.js";

/**
 * Fast-forward a main checkout, keeping the laptop's own copy of each file git
 * marks skip-worktree (one a laptop keeps for itself) that the landing changes or
 * removes: git refuses to overwrite it, and status never shows it. The copy is
 * set aside, the fast-forward runs, and the copy comes back; a file still
 * tracked keeps its mark.
 */
export async function fastForwardKeeping(checkout: string, head: string): Promise<void> {
  const marked = (await git(checkout, "ls-files", "-v")).split("\n").filter((line) => line.startsWith("S ")).map((line) => line.slice(2));
  const touched = new Set((await git(checkout, "diff", "--name-only", "HEAD", head)).split("\n").filter(Boolean));
  const kept: { file: string; text: Buffer }[] = [];
  for (const file of marked.filter((each) => touched.has(each))) {
    kept.push({ file, text: await readFile(join(checkout, file)) });
    await git(checkout, "update-index", "--no-skip-worktree", file);
    await git(checkout, "checkout", "HEAD", "--", file);
  }
  await git(checkout, "merge", "--ff-only", head);
  for (const { file, text } of kept) {
    await mkdir(dirname(join(checkout, file)), { recursive: true });
    await writeFile(join(checkout, file), text);
    const tracked = await git(checkout, "ls-files", "--error-unmatch", file).then(() => true, () => false);
    if (tracked) await git(checkout, "update-index", "--skip-worktree", file);
  }
}

type LandInput = Parameters<HostHandlers["land"]>[0];

/** The branch to land on: the linked repo's base, else the remote's default, else what the checkout is on. */
export async function baseOf(repo: { checkout: string; base: string | null }): Promise<{ on: string; base: string }> {
  const on = (await git(repo.checkout, "rev-parse", "--abbrev-ref", "HEAD")).trim();
  const remoteDefault = await git(repo.checkout, "symbolic-ref", "--short", "refs/remotes/origin/HEAD").then(
    (ref) => ref.trim().replace(/^origin\//, ""),
    () => null,
  );
  return { on, base: repo.base?.replace(/^origin\//, "") ?? remoteDefault ?? on };
}

/** Where a worktree's landing keeps the pid of its running check or land command: in its own git folder, never in the work. */
async function pidFileOf(worktree: string): Promise<string> {
  return join((await git(worktree, "rev-parse", "--absolute-git-dir")).trim(), "bb-land.pid");
}

/** Where a land or check command writes what it prints: beside its pid file. */
const outFileOf = (pidFile: string) => join(dirname(pidFile), "bb-land.out");
/** Where a command writes its exit status, which only a command a reload left keeps for a later worker: beside its pid file. */
const exitFileOf = (pidFile: string) => join(dirname(pidFile), "bb-land.exit");
/** Where a landing job keeps its progress while it runs, for a host worker a reload starts: beside its pid file. */
const progressFileOf = (pidFile: string) => join(dirname(pidFile), "bb-land.progress");

/** How often a command's end looks again whether its group still runs: a group's cleanup takes seconds. */
const GROUP_LOOK_MS = 100;

function groupAlive(pid: number): boolean {
  try {
    process.kill(-pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** How much of a command's output a stop shows: its end, where a failure prints. */
const OUTPUT_KEPT = 4000;

/** True while the process a worktree's pid file names is alive; a file left by a process gone is removed. */
async function commandAlive(worktree: string): Promise<boolean> {
  const pidFile = await pidFileOf(worktree);
  const pid = Number(await readFile(pidFile, "utf8").catch(() => ""));
  if (!pid) return false;
  if (processAlive(pid)) return true;
  await rm(pidFile, { force: true });
  return false;
}

/** How many landings one land command takes at most: its own and the jobs queued behind it on its checkout. */
const BATCH_MAX = 4;

/** A land command's timeout for a batch of `size`: a failed recheck runs again on halves of it, a binary search. */
const batchTimeoutMs = (timeoutMs: number, size: number) => timeoutMs * (1 + Math.ceil(Math.log2(size)));

const HALF_REBASED = "a rebase in the worktree is half done";

/**
 * How many times one landing prepares a repo again whose base moved before the fast-forwards. Each time holds the
 * landing for one more check of that repo, and a base that moves in every round is a cause to look at, not to outrun.
 */
const PREPARED_AGAIN_MAX = 3;

const NOT_ONE_COMMIT = "its commits could not be made one";

/** Make a repo's branch one commit under its squash title, and say why when it cannot be; a repo with none keeps its commits. */
async function squashFor(repo: LandInput["repos"][number]): Promise<string | null> {
  if (!repo.squash) return null;
  return squashBranch(repo.worktree, (await baseOf(repo)).base, repo.squash).then(
    () => null,
    (cause: unknown) => (cause instanceof Error ? cause.message : String(cause)),
  );
}

/**
 * Settle each repo's squash commit (settleSquash). One that fails is logged and keeps its refs, so the next try
 * settles it: the branch holds the same work either way.
 */
async function settleSquashes(repos: Pick<LandInput["repos"][number], "worktree" | "checkout" | "base">[]): Promise<void> {
  for (const repo of repos) {
    await baseOf(repo)
      .then(({ base }) => settleSquash(repo.worktree, base))
      .catch((cause) => console.error(`the squash commit in ${repo.worktree} not settled: ${String(cause)}`));
  }
}

/** What a land command did: null when it passed, else its exit and output; and its output either way. */
/** slept: its timeout ended it after a sleep of the machine, which the timeout counts: no fault of the command. */
type Ran = { failed: string | null; output: string; log?: string; slept?: boolean };

/**
 * The landing, per repo: refuse a folder with work not committed, rebase a branch that
 * fell behind its main, make its commits one under the repo's squash title, run the check on any commit it has not
 * passed, and only when
 * every repo is ready, fast-forward each main checkout. A repo whose base moved meanwhile, as during another repo's
 * land command, is rebased and checked again before any of them moves, PREPARED_AGAIN_MAX times at most. Never a merge commit, and the plugin never pushes:
 * a project's land command may push its main.
 * A repo whose project names its own land command lands by that command instead, once
 * every other repo is ready, on a branch made one commit in the same way, and counts as landed only when its base
 * then holds its head.
 * `riders`, the worktrees of jobs queued behind this one on the same checkout, go to the land command
 * in BB_LAND_WORKTREES, one a line, to land with it as a batch; `ran` receives what the command did, `enter`
 * each stage as it starts with the command it runs, `printing` the file the running command prints to, null once it
 * ended, and `finish` what each repo's stage did once it passed, with the last lines its command printed.
 * `longer` receives the time each check past the first may take.
 */
async function landRepos(
  repos: LandInput["repos"],
  riders: string[] = [],
  ran: (result: Ran) => void = () => {},
  enter: (stage: string, command?: string) => void = () => {},
  printing: (outFile: string | null) => void | Promise<void> = () => {},
  finish: (result: string, lines?: string[]) => void = () => {},
  longer: (ms: number) => void = () => {},
): Promise<LandResult> {
  const said = (repo: string, text: string) => (repos.length > 1 ? `${repo}: ${text}` : text);
  const tail = (output: string) => lastLines(output, LAND_LINES_KEPT, (line) => !line.startsWith(LandMark.stages) && !line.startsWith(LandMark.stage));
  const stop = (repo: string, why: string, output = "", whose: "session" | "user" = "session", log?: string, slept = false) => ({ state: "stopped" as const, repo, why, output, whose, ...(log ? { log } : {}), ...(slept ? { slept } : {}) });
  // The command runs in a process group of its own, which its timeout ends whole. Its pid stays in the
  // worktree's git folder while it runs, so a host worker that restarts reads it as still landing, and landStop finds it.
  // A batch's riders keep the command's pid too: their own waits read it as running, and their stop ends it.
  // A reload ends the worker, never the command: it writes to a file beside its pid file, as a pipe to the worker
  // would end it at its first line after the worker, and zsh stays its group's leader (`exit $?` follows the
  // command, so zsh does not exec it), which is what leftCommand looks for. It writes its exit status to a file, which
  // this worker removes, so only a command whose worker a reload ended leaves one, for readLost.
  // A signal ends zsh first: the command ends once its whole group did, so the next turn never runs beside its cleanup.
  const shell = async (command: string, cwd: string, timeoutMs: number, also: string[] = [], { crunch = false, checked = null }: { crunch?: boolean; checked?: string | null } = {}): Promise<Ran> => {
    const pidFiles = await Promise.all([cwd, ...also].map(pidFileOf));
    const outFile = outFileOf(pidFiles[0]!);
    const exitFile = exitFileOf(pidFiles[0]!);
    await rm(exitFile, { force: true });
    const env: NodeJS.ProcessEnv = { ...process.env, BB_LAND_EXIT: exitFile };
    // The riders are this command's alone: a landing that runs inside another's command, as this plugin's own tests do in
    // its check, would otherwise land the outer batch's worktrees.
    if (also.length > 0) env.BB_LAND_WORKTREES = also.join("\n");
    else delete env.BB_LAND_WORKTREES;
    // Crunch mode is the project's setting alone: a host started from a crunch session's shell carries BB_CRUNCH, which
    // the land command of a project out of crunch never inherits.
    if (crunch) env[CRUNCH_ENV] = "1";
    else delete env[CRUNCH_ENV];
    if (checked) env[CHECKED_HEAD_ENV] = checked;
    else delete env[CHECKED_HEAD_ENV];
    const out = await open(outFile, "w");
    // The EXIT trap writes the status even when the command itself runs `exit`; a signal that ends zsh writes none.
    const script = `trap 'print $? > "$BB_LAND_EXIT"' EXIT\n${command}\nexit $?`;
    const child = spawn("/bin/zsh", ["-lc", script], { cwd, env, detached: true, stdio: ["ignore", out.fd, out.fd] });
    const printed = async () => (await readFile(outFile, "utf8").catch(() => "")).slice(-OUTPUT_KEPT);
    const failed = new Promise<string | null>((resolve) => {
      child.on("error", (cause) => resolve(`exit none\n${cause.message}`));
      child.on("close", async (code, signal) => {
        while (signal !== null && groupAlive(child.pid!)) await new Promise((wake) => setTimeout(wake, GROUP_LOOK_MS));
        if (code === 0) return resolve(null);
        // A stop shows the output as a terminal shows it: no colour codes, no progress frames.
        void printed().then((output) => resolve(`exit ${code ?? signal ?? "none"}\n${asShown(output)}`.slice(-OUTPUT_KEPT)));
      });
    });
    // A command can end while the host waits: its end is listened for, above, before the first wait after its start.
    await out.close();
    const pid = child.pid!;
    // The limit adds back the minutes an urgent run's stops cost the command's heavy-suite runs.
    const startedAt = Date.now();
    let timer: NodeJS.Timeout | undefined;
    let timedOut = false;
    const arm = (delayMs: number) => {
      timer = setTimeout(() => {
        const left = startedAt + timeoutMs + stoppedMs([cwd, ...also], startedAt) - Date.now();
        if (left > 0) arm(left);
        else {
          timedOut = true;
          void stopGroup(pid);
        }
      }, delayMs);
    };
    arm(timeoutMs);
    await Promise.all(pidFiles.map((pidFile) => writeFile(pidFile, String(pid))));
    printing(outFile);
    try {
      const ended = await failed;
      const slept = timedOut && (await lastWake()) > startedAt;
      return { failed: ended, output: await printed(), log: outFile, ...(slept ? { slept } : {}) };
    } finally {
      await printing(null);
      clearTimeout(timer);
      await Promise.all([exitFile, ...pidFiles].map((file) => rm(file, { force: true })));
    }
  };
  /** A repo the landing moves itself, on its base and past its check: the head to land, or why it stops. */
  const prepare = async (repo: LandInput["repos"][number], passed: string | null): Promise<{ head: string; base: string } | ReturnType<typeof stop>> => {
    enter(LandStage.rebase);
    if (await rebasing(repo.worktree)) return stop(repo.name, HALF_REBASED);
    const dirty = (await git(repo.worktree, "status", "--porcelain", "--untracked-files=all")).trim();
    if (dirty) return stop(repo.name, "the worktree holds files not committed", dirty);
    // A part's landing leaves the main checkout as it is, whatever that holds.
    const changed = repo.part ? "" : (await git(repo.checkout, "status", "--porcelain", "--untracked-files=no")).trimEnd();
    if (changed) return stop(repo.name, `the main checkout ${repo.checkout} holds changes not committed`, changed, "user");
    const { on, base } = await baseOf(repo);
    if (!repo.part && on !== base) return stop(repo.name, `the main checkout ${repo.checkout} is on ${on}, not ${base}`, "", "user");
    const behind = await git(repo.worktree, "merge-base", "--is-ancestor", base, "HEAD").then(() => false, () => true);
    if (behind) {
      const rebased = await git(repo.worktree, "rebase", base).then(() => true, () => false);
      if (!rebased) {
        const files = (await git(repo.worktree, "diff", "--name-only", "--diff-filter=U").catch(() => "")).trim();
        await git(repo.worktree, "rebase", "--abort").catch(() => "");
        return stop(repo.name, `the rebase on ${base} conflicts`, files);
      }
    }
    const onto = shortCommit((await git(repo.worktree, "rev-parse", base)).trim());
    const commits = Number((await git(repo.worktree, "rev-list", "--count", `${base}..HEAD`)).trim());
    finish(said(repo.name, behind ? `Rebased ${commits} ${commits === 1 ? "commit" : "commits"} onto ${base} at ${onto}, with no conflict` : `Already on ${base} at ${onto}: nothing to rebase`));
    const unsquashed = await squashFor(repo);
    if (unsquashed) return stop(repo.name, NOT_ONE_COMMIT, unsquashed);
    const head = (await git(repo.worktree, "rev-parse", "HEAD")).trim();
    // What a session wrote since the first look would pass the check with this commit, and stay out of it.
    const since = repo.squash ? (await git(repo.worktree, "status", "--porcelain", "--untracked-files=all")).trim() : "";
    if (since) return stop(repo.name, "the worktree holds files not committed", since);
    if (repo.check && head !== passed) {
      enter(LandStage.check, repo.check);
      const { failed, output, log, slept } = await shell(repo.check, repo.worktree, repo.timeoutMs);
      if (failed) return stop(repo.name, `its check failed on ${head.slice(0, 7)}${behind ? ` after the rebase on ${base}` : ""}`, failed, "session", log, slept);
      finish(said(repo.name, `Passed on ${shortCommit(head)}`), tail(output));
    }
    return { head, base };
  };
  const ready: { repo: LandInput["repos"][number]; head: string; base: string }[] = [];
  for (const repo of repos) {
    if (repo.land) continue;
    const prepared = await prepare(repo, repo.checked);
    if ("state" in prepared) return prepared;
    ready.push({ repo, ...prepared });
  }
  const landed: LandedCommit[] = [];
  for (const repo of repos) {
    if (!repo.land) continue;
    if (await rebasing(repo.worktree)) return stop(repo.name, HALF_REBASED);
    const unsquashed = await squashFor(repo);
    if (unsquashed) return stop(repo.name, NOT_ONE_COMMIT, unsquashed);
    enter(LandStage.land, repo.land);
    // A pass stands for the land command's own check only when that is the same command, given whole in quotes.
    const checked = repo.check && [`'${repo.check}'`, `"${repo.check}"`].some((given) => repo.land!.includes(given)) ? repo.checked : null;
    const result = await shell(repo.land, repo.worktree, batchTimeoutMs(repo.timeoutMs, 1 + riders.length), riders, { crunch: repo.crunch, checked });
    ran(result);
    const { failed, log, slept } = result;
    const head = (await git(repo.worktree, "rev-parse", "HEAD")).trim();
    const { base } = await baseOf(repo);
    const holds = await git(repo.checkout, "merge-base", "--is-ancestor", head, base).then(() => true, () => false);
    // A command a signal ended after its fast-forward (a stop lets the merge finish) landed: main holds its head.
    // So did a batch's command that failed on a later branch, after main took this one.
    const landedAnyway = failed !== null && holds && (failed.startsWith("exit SIG") || riders.length > 0);
    if (failed && !landedAnyway) return stop(repo.name, `its land command failed: ${repo.land}`, failed, "session", log, slept);
    if (!holds) return stop(repo.name, `its land command passed, but ${base} does not hold ${head.slice(0, 7)}`);
    // A batch's command lands several heads, and one that failed after main took this head did not pass.
    const outcome = failed ? `Failed, but ${base} holds ${shortCommit(head)}` : riders.length > 0 ? `Passed for a batch of ${1 + riders.length}` : `Passed: ${base} holds ${shortCommit(head)}`;
    finish(said(repo.name, outcome), tail(result.output));
    landed.push({ repo: repo.name, commit: head, base: null });
  }
  const moved = async () => {
    for (const each of ready) {
      if (await git(each.repo.worktree, "merge-base", "--is-ancestor", each.base, each.head).then(() => false, () => true)) return each;
    }
    return null;
  };
  let again = 0;
  for (let each = await moved(); each; each = await moved()) {
    // No fix in the worktree stops a base from moving: the user hears of it.
    if (again === PREPARED_AGAIN_MAX) return stop(each.repo.name, `${each.base} moved again after ${PREPARED_AGAIN_MAX} more rebases`, "", "user");
    again += 1;
    longer(each.repo.timeoutMs);
    const prepared = await prepare(each.repo, each.head);
    if ("state" in prepared) return prepared;
    each.head = prepared.head;
  }
  if (ready.length > 0) enter(LandStage.fastForward);
  for (const each of ready) {
    const { repo, base } = each;
    const before = (await git(repo.checkout, "rev-parse", repo.part ? `refs/heads/${base}` : "HEAD")).trim();
    if (repo.part) {
      // git moves the branch only forward, and never one a worktree has checked out.
      const refused = await git(repo.worktree, "fetch", "--quiet", "--no-tags", ".", `HEAD:refs/heads/${base}`).then(() => null, (cause: unknown) => (cause instanceof Error ? cause.message : String(cause)));
      if (refused !== null) return stop(repo.name, `git refused to move ${base} forward`, refused, "user");
    } else await fastForwardKeeping(repo.checkout, each.head);
    finish(said(repo.name, `Moved ${base} from ${shortCommit(before)} to ${shortCommit(each.head)}`));
  }
  return { state: "landed" as const, commits: [...ready.map(({ repo, head }) => ({ repo: repo.name, commit: head, base: null })), ...landed] };
}

type Job = {
  name: string;
  repos: LandInput["repos"];
  /** The order it came in: of two jobs at one rank, the earlier goes first. */
  arrival: number;
  ended: Promise<LandResult>;
  queued: () => boolean;
  /** Ends the job from the batch of a job before it, which landed it or stopped on it. */
  settle: (result: LandResult) => void;
  /** True while a batch carries the job: its turn may still come, if the batch neither lands nor stops it. */
  riding: boolean;
  settled: boolean;
  /** The time its land command may take, a batch's being longer than one landing's; null before it starts. */
  budgetMs: number | null;
  /** Its turn: it runs its landing, ends, and frees its checkouts for the next turns. */
  start: () => void;
  /** The stages it plans and each one it entered, from its own turn on. */
  progress: LandProgress;
  /** The job whose batch carries it, whose stages its own follow once its turn; null while none does. */
  leader: Job | null;
  /** The file its running check or land command prints to; null while none runs. */
  outFile: string | null;
  /** Its progress writes, one after another (keep): the job's end waits for the last before it removes the file. */
  kept: Promise<void>;
  /** Stops following the stage lines its running land command prints; null while none runs. */
  stopMarks: (() => Promise<void>) | null;
};

function stagesOf(repos: LandInput["repos"]): string[] {
  const own = repos.filter((repo) => !repo.land);
  return [
    LandStage.turn,
    ...(own.length > 0 ? [LandStage.rebase] : []),
    ...(own.some((repo) => repo.check) ? [LandStage.check] : []),
    ...(repos.some((repo) => repo.land) ? [LandStage.land] : []),
    ...(own.length > 0 ? [LandStage.fastForward] : []),
  ];
}

function enter(job: Job, stage: string, command?: string): void {
  if (job.progress.trail.at(-1)?.stage === stage) return;
  job.progress.trail.push({ stage, at: Date.now(), ...(command ? { command } : {}) });
  keep(job);
}

function finish(job: Job, result: string, lines?: string[]): void {
  // A job's trail starts with its turn: it is never empty.
  const entry = job.progress.trail.at(-1)!;
  entry.result = entry.result ? `${entry.result}; ${result}` : result;
  if (lines) entry.lines = lines;
  keep(job);
}

/**
 * Write the job's progress beside the pid file of each of its worktrees: a reload of the plugin ends this host
 * worker, never the command it runs, and the next worker's wait reads the stages from there (readLost).
 */
function keep(job: Job): void {
  const text = JSON.stringify(job.progress);
  // One write at a time, in the order the job changed: the last one written is the job's latest.
  job.kept = job.kept.then(() =>
    Promise.all(
      job.repos.map(async (repo) => {
        // Written whole, then moved in place: a later worker never reads it half written.
        const file = progressFileOf(await pidFileOf(repo.worktree));
        await writeFile(`${file}.new`, text);
        await rename(`${file}.new`, file);
      }),
    )
      .then(() => undefined)
      .catch((cause) => console.error(`the landing's progress not kept for ${job.name}: ${String(cause)}`)),
  );
}

/**
 * How often the host reads what a running land command printed for the lines that name its stages: a stage's start
 * time is then late by a second at most, against the plugin's 5-second look, and a read of the few bytes printed since costs little.
 */
const MARK_LOOK_MS = 1000;

/**
 * Follow the stage lines a land command prints (LandMark) while it runs: its list takes the place of the one land
 * stage, and each stage it starts enters the trail. Only whole lines count, each once. Returns the stop, which reads
 * what came last.
 */
function followMarks(job: Job, outFile: string): () => Promise<void> {
  let offset = 0;
  let reading = Promise.resolve();
  const read = async () => {
    const file = await open(outFile, "r").catch(() => null);
    if (!file) return;
    try {
      const { size } = await file.stat();
      if (size <= offset) return;
      const { buffer } = await file.read(Buffer.alloc(size - offset), 0, size - offset, offset);
      const whole = buffer.lastIndexOf("\n");
      if (whole < 0) return;
      offset += whole + 1;
      for (const raw of buffer.subarray(0, whole).toString("utf8").split("\n")) mark(job, raw.replace(TERMINAL_CODES, "").trim());
    } finally {
      await file.close();
    }
  };
  const look = () => (reading = reading.then(read).catch((cause) => console.error(`the land command's stage lines not read: ${String(cause)}`)));
  const timer = setInterval(look, MARK_LOOK_MS);
  return async () => {
    clearInterval(timer);
    await look();
  };
}

/** One line a land command printed: a list of its stages, or the start of one, else nothing. */
function mark(job: Job, line: string): void {
  if (line.startsWith(LandMark.stages)) {
    const named = [...new Set(line.slice(LandMark.stages.length).split(LandMark.separator).map((name) => name.trim()).filter(Boolean))].map((name) => `${LandMark.prefix}${name}`);
    const stages = job.progress.stages.filter((stage) => !stage.startsWith(LandMark.prefix));
    const at = stages.indexOf(LandStage.land);
    if (at >= 0 && named.length > 0) {
      job.progress.stages = [...stages.slice(0, at), ...named, ...stages.slice(at + 1)];
      keep(job);
    }
  } else if (line.startsWith(LandMark.stage)) {
    const name = line.slice(LandMark.stage.length).trim();
    if (name) enter(job, `${LandMark.prefix}${name}`);
  }
}
/** The landing jobs in this host worker, by the plugin's name for each try; a job leaves once a wait read its end. */
const jobs = new Map<string, Job>();

/**
 * A job's rank: its best-ranked worktree's, as heavy-suite reads them (host/slots.ts), read at each turn. A rank file
 * that cannot be read ranks the job below every task, as heavy-suite does, and says so in the host's log: the
 * landings still take their turns.
 */
function rankOf(job: Job): number {
  try {
    return Math.min(...job.repos.map((repo) => rankOfFolder(repo.worktree)));
  } catch (cause) {
    console.error(`the landing queue reads no rank: ${cause instanceof Error ? cause.message : String(cause)}`);
    return Infinity;
  }
}
const inLine = (all: Iterable<Job>) =>
  [...all].map((job) => ({ job, rank: rankOf(job) })).sort((a, b) => a.rank - b.rank || a.job.arrival - b.job.arrival).map(({ job }) => job);

const batchable = (job: Job) => job.repos.length === 1 && job.repos[0]!.land !== null;

/**
 * The jobs queued next behind `leader` on its checkout with the same land command, in the order they take their
 * turns: the first queued job there that cannot ride ends the batch, so no job lands before one in line before it.
 */
function ridersOf(leader: Job): Job[] {
  const [own] = leader.repos;
  const riders: Job[] = [];
  for (const job of inLine(jobs.values())) {
    if (job === leader || !job.queued() || job.settled || !job.repos.some((repo) => lineOf(repo) === lineOf(own!))) continue;
    if (riders.length === BATCH_MAX - 1 || job.riding || !batchable(job) || job.repos[0]!.land !== own!.land) break;
    riders.push(job);
  }
  return riders;
}

/**
 * The riders a batch takes, each branch made one commit: the first that cannot be ends the batch, so its own turn
 * says why and no job lands before it.
 */
async function squashedRiders(found: Job[]): Promise<Job[]> {
  // Held from the start: a stop that comes while git runs leaves them to the batch.
  for (const rider of found) rider.riding = true;
  const riders: Job[] = [];
  for (const rider of found) {
    const repo = rider.repos[0]!;
    await settleSquashes([repo]);
    const unsquashed = await rebasing(repo.worktree).then((half) => (half ? HALF_REBASED : squashFor(repo)), String);
    if (unsquashed) {
      console.error(`${rider.name} rides no batch: ${unsquashed}`);
      break;
    }
    riders.push(rider);
  }
  for (const rider of found.slice(riders.length)) rider.riding = false;
  return riders;
}

/**
 * A job's turn: a job landed by a land command takes the jobs queued behind it on its checkout as riders.
 * After the command, each rider whose base holds its head ends landed; the first not landed, in the batch's
 * order, ends stopped with the command's output; a later rider keeps its own turn, as it was never taken.
 */
async function landJob(job: Job): Promise<LandResult> {
  // A try that a reload cut may have left its squash commit.
  await settleSquashes(job.repos);
  const riders = batchable(job) ? await squashedRiders(ridersOf(job)) : [];
  const [own] = job.repos;
  job.budgetMs = own?.land ? batchTimeoutMs(own.timeoutMs, 1 + riders.length) : null;
  for (const rider of riders) rider.leader = job;
  let ran: Ran = { failed: null, output: "" };
  const result = await landRepos(
    job.repos,
    riders.map((rider) => rider.repos[0]!.worktree),
    (each) => (ran = each),
    (stage, command) => enter(job, stage, command),
    (outFile) => {
      job.outFile = outFile;
      // A land command's own stage lines are followed while it runs; the end reads its last ones.
      if (outFile && job.progress.trail.at(-1)?.stage === LandStage.land) job.stopMarks = followMarks(job, outFile);
      else if (!outFile && job.stopMarks) {
        const stop = job.stopMarks;
        job.stopMarks = null;
        return stop();
      }
    },
    (done, lines) => finish(job, done, lines),
    (ms) => (job.budgetMs = Math.max(job.budgetMs ?? 0, job.repos.reduce((sum, repo) => sum + repo.timeoutMs, 0)) + ms),
  ).finally(async () => {
    // A rider its base took keeps its squash commit, which is what the reads below look for.
    await settleSquashes(riders.flatMap((rider) => rider.repos));
    for (const rider of riders) rider.riding = false;
  });
  let stopped = result.state === "stopped";
  for (const rider of riders) {
    if (stopped) break;
    const repo = rider.repos[0]!;
    const head = (await git(repo.worktree, "rev-parse", "HEAD")).trim();
    const { base } = await baseOf(repo);
    const holds = await git(repo.checkout, "merge-base", "--is-ancestor", head, base).then(() => true, () => false);
    if (holds) rider.settle({ state: "landed", commits: [{ repo: repo.name, commit: head, base: null }] });
    else {
      stopped = true;
      rider.settle({ state: "stopped", repo: repo.name, why: `the batch's land command did not land it: ${repo.land}`, output: ran.failed ?? ran.output, whose: "session" });
    }
  }
  // A rider the batch did not end keeps its own turn, with its own stages.
  for (const rider of riders) if (!rider.settled) rider.leader = null;
  return result;
}
/** The line a repo's landing waits in: its main checkout's, or, for a part, its group branch's, as it runs no check and leaves the checkout alone. */
const lineOf = (repo: LandInput["repos"][number]) => (repo.part ? `${repo.checkout}#${repo.base}` : repo.checkout);
/**
 * The lines a job's turn holds now (lineOf): a job starts only when none of its lines is held, so two landings
 * on one repo never run their checks at once, and each one's timeouts count from its turn.
 */
const held = new Map<string, Job>();
const waiting = new Set<Job>();
let arrivals = 0;

/**
 * Start each waiting job whose turn came, in line by rank: a job whose checkout is held, or wanted by a job in line
 * before it, waits, so a job never starts before one in line before it on the same checkout. A job a batch ended
 * leaves the line.
 */
function nextTurns(): void {
  const wanted = new Set<string>();
  for (const job of inLine(waiting)) {
    if (job.settled) {
      waiting.delete(job);
      continue;
    }
    const checkouts = job.repos.map(lineOf);
    if (job.riding || checkouts.some((checkout) => held.has(checkout) || wanted.has(checkout))) {
      for (const checkout of checkouts) wanted.add(checkout);
      continue;
    }
    waiting.delete(job);
    for (const checkout of checkouts) held.set(checkout, job);
    job.start();
  }
}

/**
 * The job a queued job waits behind: the one whose turn holds one of its checkouts, else the first in line before it
 * on one; null when it waits only for a command an earlier host worker left.
 */
function aheadOf(job: Job): Job | null {
  const checkouts = job.repos.map(lineOf);
  const holder = checkouts.map((checkout) => held.get(checkout)).find((each) => each && each !== job);
  if (holder) return holder;
  // A job out of the line already waits only for a command an earlier host worker left.
  const line = inLine(waiting);
  const place = line.indexOf(job);
  if (place < 0) return null;
  return line.slice(0, place).find((each) => each.repos.some((repo) => checkouts.includes(lineOf(repo)))) ?? null;
}

/** The last lines a running landing printed: a line that names a stage is the stage list's, never a line under it. */
const landingLinesOf = (outFile: string) => lastLinesOf(outFile, LAND_LINES_LIVE, (line) => !line.startsWith(LandMark.stages) && !line.startsWith(LandMark.stage));
/** A running landing's progress fields for its command's output: its last line, for the list, and its last lines, for the Land view. */
async function printedOf(outFile: string): Promise<Pick<LandProgress, "line" | "lines">> {
  const lines = await landingLinesOf(outFile);
  const line = lines.at(-1)?.trim();
  return line ? { line, lines } : {};
}

/**
 * The progress a wait answers with: a queued job names the job it waits behind, and a running one its command's last
 * line. A batch's rider lands with its leader: from its own turn, it follows the leader's stages, and waits behind no one.
 */
async function progressOf(job: Job): Promise<LandProgress> {
  const source = job.leader ?? job;
  const ahead = job.queued() && !job.leader ? aheadOf(job) : null;
  const printed = source.outFile ? await printedOf(source.outFile) : {};
  const trail = job.leader ? [...job.progress.trail, ...job.leader.progress.trail.slice(1)] : job.progress.trail;
  return { stages: [...source.progress.stages], trail: structuredClone(trail), ...(ahead ? { ahead: ahead.name } : {}), ...printed };
}

/** How often a job's turn looks again whether a left command still runs: often enough to start soon after it ends. */
const LEFT_COMMAND_LOOK_MS = 5_000;

/** The pid a worktree's pid file names while that process is still a command a host worker started (`zsh -lc`), else null. */
async function leftCommand(worktree: string): Promise<number | null> {
  if (!(await commandAlive(worktree).catch(() => false))) return null;
  const pid = Number(await readFile(await pidFileOf(worktree), "utf8").catch(() => ""));
  const command = await run("ps", ["-o", "command=", "-p", String(pid)]).then((ran) => ran.stdout.trim(), () => "");
  return command.startsWith("/bin/zsh -lc") ? pid : null;
}

/**
 * Waits while a worktree of a job's checkouts runs a land or check command that an earlier host worker started: a
 * reload of the plugin ends the worker, not the command, whose pid file outlives it. This worker's own jobs hold
 * their checkouts (`held`), so a command found here is a left one. Its own timeout ended with its worker, so past
 * the job's timeout the turn stops it, as that timeout would have. Each left command is logged once.
 */
async function untilNoLeftCommand(repos: LandInput["repos"]): Promise<void> {
  const since = Date.now();
  const timeoutMs = Math.max(...repos.map((repo) => repo.timeoutMs));
  const seen = new Set<number>();
  for (;;) {
    const worktrees = new Set<string>();
    for (const repo of repos) {
      const listed = await git(repo.checkout, "worktree", "list", "--porcelain");
      for (const line of listed.split("\n")) if (line.startsWith("worktree ")) worktrees.add(line.slice("worktree ".length));
    }
    const left: { worktree: string; pid: number }[] = [];
    for (const worktree of worktrees) {
      const pid = await leftCommand(worktree);
      if (pid !== null) left.push({ worktree, pid });
    }
    if (left.length === 0) return;
    for (const { worktree, pid } of left) {
      if (!seen.has(pid)) console.error(`a landing waits for the command an earlier host worker left in ${worktree} (pid ${pid})`);
      seen.add(pid);
      if (Date.now() - since > timeoutMs) {
        console.error(`the command left in ${worktree} (pid ${pid}) ran past the landing's timeout: stopped`);
        await stopGroup(pid);
      }
    }
    await new Promise((resolve) => setTimeout(resolve, LEFT_COMMAND_LOOK_MS));
  }
}

/** The progress a job an earlier host worker ran kept beside its pid file, with its command's last line; none when it kept none. */
async function keptProgress(worktree: string): Promise<{ progress?: LandProgress }> {
  const pidFile = await pidFileOf(worktree);
  const kept = await readFile(progressFileOf(pidFile), "utf8").catch(() => null);
  if (kept === null) return {};
  return { progress: { ...(JSON.parse(kept) as LandProgress), ...(await printedOf(outFileOf(pidFile))) } };
}

/**
 * With no job in this worker: running while a command lives, landed when every base holds its worktree's head,
 * stopped with its output when a command a reload left failed, so its recheck does not run again; else lost.
 * The exit file is read once: the stop it gives ends the try.
 */
async function readLost(repos: Parameters<HostHandlers["landWait"]>[0]["repos"]): Promise<LandWait> {
  for (const repo of repos) if (await commandAlive(repo.worktree)) return { state: "running", ...(await keptProgress(repo.worktree)) };
  // The command a reload left ended: no later wait reads its progress again.
  await Promise.all(repos.map(async (repo) => rm(progressFileOf(await pidFileOf(repo.worktree)), { force: true })));
  await settleSquashes(repos);
  const commits: LandedCommit[] = [];
  for (const repo of repos) {
    const head = (await git(repo.worktree, "rev-parse", "HEAD")).trim();
    const { base } = await baseOf(repo);
    const holds = await git(repo.checkout, "merge-base", "--is-ancestor", head, base).then(() => true, () => false);
    if (!holds) return leftFailure(repo);
    commits.push({ repo: repo.name, commit: head, base: null });
  }
  return { state: "landed", commits };
}

/** A stop with its output when the command a reload left in `repo` failed, else lost; the exit file goes once read. */
async function leftFailure(repo: { name: string; worktree: string }): Promise<LandWait> {
  const pidFile = await pidFileOf(repo.worktree);
  const exit = (await readFile(exitFileOf(pidFile), "utf8").catch(() => "")).trim();
  if (exit === "" || exit === "0") return { state: "lost" };
  await rm(exitFileOf(pidFile), { force: true });
  const output = (await readFile(outFileOf(pidFile), "utf8").catch(() => "")).slice(-OUTPUT_KEPT);
  return { state: "stopped", repo: repo.name, why: "its command failed after a reload of the plugin", output: `exit ${exit}\n${output}`.slice(-OUTPUT_KEPT), whose: "session", log: outFileOf(pidFile) };
}

/**
 * The commit a branch of a main checkout held before it took a landed head: the old value of the newest reflog entry
 * that set the branch to it, whoever moved it (the plugin's fast-forward, a land command, a batch). Null when the
 * reflog holds no such entry, or its old value is not an ancestor of the head, as after a reset.
 */
export async function landedBase(checkout: string, branch: string, head: string): Promise<string | null> {
  const values = (await git(checkout, "log", "-g", "--format=%H", `refs/heads/${branch}`).catch(() => "")).split("\n");
  const at = values.indexOf(head);
  const base = at >= 0 ? values[at + 1] : undefined;
  if (!base) return null;
  return (await git(checkout, "merge-base", "--is-ancestor", base, head).then(() => true, () => false)) ? base : null;
}

async function withBases(read: LandWait, repos: Parameters<HostHandlers["landWait"]>[0]["repos"]): Promise<LandWait> {
  if (read.state !== "landed") return read;
  const commits = await Promise.all(
    read.commits.map(async (landed) => {
      const repo = repos.find((each) => each.name === landed.repo);
      if (!repo) return landed;
      const { base } = await baseOf(repo);
      return { ...landed, base: await landedBase(repo.checkout, base, landed.commit) };
    }),
  );
  return { ...read, commits };
}

export const landingHandlers: Pick<HostHandlers, "land" | "landWait" | "landStop" | "landedBase" | "swarmBranch" | "dropSwarmBranch" | "changedSince" | "neverHeld"> = {
  swarmBranch: async ({ worktree, branch }) => {
    // A branch that exists holds the parts that landed on it: a later start never moves it.
    if (await git(worktree, "rev-parse", "--verify", "--quiet", `refs/heads/${branch}`).then(() => true, () => false)) return { created: false };
    await git(worktree, "branch", "--no-track", branch, "HEAD");
    return { created: true };
  },
  dropSwarmBranch: async ({ checkout, branch }) => {
    // for-each-ref prints nothing for a branch the repo lacks, and fails on a repo it cannot read.
    const commit = (await git(checkout, "for-each-ref", "--format=%(objectname)", `refs/heads/${branch}`)).trim() || null;
    if (commit === null) return { commit };
    await git(checkout, "branch", "-D", branch);
    return { commit };
  },
  changedSince: async ({ worktree, branch }) => ({
    files: (await git(worktree, "diff", "--name-only", "--no-renames", "-z", `refs/heads/${branch}...HEAD`)).split("\0").filter(Boolean),
  }),
  neverHeld: async ({ worktree, branch }) => {
    if (!(await git(worktree, "rev-parse", "--verify", "--quiet", `refs/heads/${branch}`).then(() => true, () => false))) return { commits: 0 };
    // The worktree's own log of its HEAD names each commit it stood on, before a rebase gave them new ids.
    const stood = [...new Set((await git(worktree, "rev-list", "--walk-reflogs", "HEAD")).split("\n").filter(Boolean))];
    return { commits: Number((await git(worktree, "rev-list", "--count", `refs/heads/${branch}`, "--not", "HEAD", ...stood)).trim()) };
  },
  landedBase: async ({ path, head, branch }) => {
    const { base } = await baseOf({ checkout: path, base: branch });
    return { base: await landedBase(path, base, head) };
  },
  land: async ({ job: name, repos }) => {
    // Set at intake, before any turn: a batch that carries this worktree as a rider reads its title from git config alone.
    for (const repo of repos) {
      if (!repo.title) continue;
      const branch = (await git(repo.worktree, "symbolic-ref", "--short", "HEAD")).trim();
      await git(repo.worktree, "config", `branch.${branch}.landTitle`, repo.title);
    }
    if (jobs.has(name)) return { state: "started" as const };
    let queued = true;
    let settle: (result: LandResult) => void = () => {};
    const settledBy = new Promise<LandResult>((resolve) => (settle = resolve));
    const job: Job = { name, repos, arrival: (arrivals += 1), ended: settledBy, queued: () => queued, settle: () => {}, riding: false, settled: false, budgetMs: null, start: () => {}, outFile: null, stopMarks: null, leader: null, kept: Promise.resolve(), progress: { stages: stagesOf(repos), trail: [{ stage: LandStage.turn, at: Date.now() }] } };
    job.settle = (result) => {
      job.settled = true;
      settle(result);
    };
    job.start = () => {
      void (repos.every((repo) => repo.part) ? Promise.resolve() : untilNoLeftCommand(repos))
        .then(() => {
          // A stop that came while the job waited for its turn ended it: it runs nothing.
          if (job.settled) return job.ended;
          queued = false;
          return landJob(job);
        })
        // A job never rejects: what throws is a stop the user reads.
        .catch((cause: unknown): LandResult => ({
          state: "stopped",
          repo: "",
          why: cause instanceof Error ? cause.message : String(cause),
          output: "",
          whose: "user",
        }))
        .then(async (result) => {
          // Before anyone reads the end: a session told of a stop finds its own commits again.
          await settleSquashes(repos);
          // The job's end is its wait's to read: no later worker reads its progress again.
          await job.kept;
          await Promise.all(repos.map(async (repo) => rm(progressFileOf(await pidFileOf(repo.worktree)), { force: true }))).catch(() => undefined);
          job.settle(result);
          for (const repo of repos) held.delete(lineOf(repo));
          nextTurns();
        });
    };
    jobs.set(name, job);
    keep(job);
    waiting.add(job);
    nextTurns();
    return { state: "started" as const };
  },
  landWait: async ({ job: name, repos, waitMs }) => {
    const job = jobs.get(name);
    if (!job) return withBases(await readLost(repos), repos);
    let timer: NodeJS.Timeout | undefined;
    const waited = new Promise<LandWait>((resolve) => {
      // A JSON answer holds no undefined: a job with no budget of its own leaves it out.
      timer = setTimeout(() => resolve(job.queued() ? { state: "queued" } : { state: "running", ...(job.budgetMs === null ? {} : { budgetMs: job.budgetMs }) }), waitMs);
    });
    try {
      const read = await Promise.race([job.ended, waited]);
      if (read.state !== "running" && read.state !== "queued") jobs.delete(name);
      return withBases({ ...read, progress: await progressOf(job) }, repos);
    } finally {
      clearTimeout(timer);
    }
  },
  // A job the plugin stops ends with its commands, whether this worker runs it or a worker before it did, and a job
  // that waits for its turn ends before it runs. A job a batch carries is left to that batch, which lands other tasks too.
  // The answer counts the jobs and the commands that live; each command ends in the background, once no git runs in it.
  landStop: async ({ repos }) => {
    let stopped = 0;
    const worktrees = new Set(repos.map((repo) => repo.worktree));
    for (const job of jobs.values()) {
      if (job.settled || !job.queued() || job.riding || !job.repos.some((repo) => worktrees.has(repo.worktree))) continue;
      job.settle({ state: "stopped", repo: "", why: "stopped before its turn", output: "", whose: "user" });
      waiting.delete(job);
      stopped += 1;
    }
    for (const repo of repos) {
      const pid = Number(await readFile(await pidFileOf(repo.worktree), "utf8").catch(() => ""));
      if (!pid || !signalGroup(pid, "SIGCONT")) continue;
      void stopGroup(pid);
      stopped += 1;
    }
    return { stopped };
  },
};
