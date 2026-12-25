// What a report rests on: the project's check on a worktree's last commit, and the proof files it names.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, open, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { CHECK_BASE_ENV, CHECK_OUTPUT_KEPT, CHECK_SWARM_ENV, CheckJobState, type HostHandlers } from "../model/index.js";
import { lastLineOf } from "./lastline.js";
import { endGroup, git, processAlive, STOP_GRACE_MS } from "./run.js";
import { stoppedMs } from "./slots.js";

type CheckJob = Awaited<ReturnType<HostHandlers["checkWait"]>>;
/** What a check job keeps beside its log and its exit: what it runs and since when, and the process group that runs it. */
/** path is the worktree the check runs in; a job started before it holds none. */
type CheckMeta = { command: string; path?: string; started: number; timeoutMs: number; pid: number };

/** How often a wait reads a job's exit again: a check takes seconds at least, so a quarter second costs nothing. */
const CHECK_LOOK_MS = 250;
/** Milliseconds in a second, to say a timeout in seconds. */
const MS_PER_S = 1000;
/** How often a watchdog looks whether its check still runs, in hundredths of a second (zselect's unit): a second costs nothing beside a check's minutes. */
const WATCHDOG_LOOK_CS = 100;
/** What a job's exit file holds when the plugin stopped it at its timeout. */
const STOPPED = "stopped";

/**
 * Where a worktree's check jobs live: in its own git folder, never in the work, one set of files per commit:
 * <commit>.json (CheckMeta), <commit>.log (what the check printed) and <commit>.exit (its exit, written at its end).
 */
async function checkDirOf(path: string): Promise<string> {
  return join((await git(path, "rev-parse", "--absolute-git-dir")).trim(), "bb-check");
}

const filesOf = (dir: string, commit: string) => ({
  meta: join(dir, `${commit}.json`),
  log: join(dir, `${commit}.log`),
  exit: join(dir, `${commit}.exit`),
});

async function readMeta(dir: string, commit: string): Promise<CheckMeta | null> {
  return readFile(filesOf(dir, commit).meta, "utf8").then((text) => JSON.parse(text) as CheckMeta, () => null);
}

/** A job's exit as its file holds it, a number or stopped; null while there is none, or none whole. */
async function readExit(dir: string, commit: string): Promise<string | null> {
  const text = await readFile(filesOf(dir, commit).exit, "utf8").then((read) => read.trim(), () => null);
  return text !== null && (text === STOPPED || /^\d+$/.test(text)) ? text : null;
}

/** What the check's wrapper and its watchdog write a job's exit to before its rename (`$BB_CHECK_EXIT.part`). */
const SHELL_EXIT_PART = ".part";
/** What the host writes a job's exit to: its own, so a watchdog that stops the job at once never renames it away. */
const HOST_EXIT_PART = ".host.part";

/** Write a job's exit through a rename, so a reader never sees it half written. */
async function writeExit(dir: string, commit: string, exit: string): Promise<void> {
  const file = filesOf(dir, commit).exit;
  await writeFile(`${file}${HOST_EXIT_PART}`, exit);
  await rename(`${file}${HOST_EXIT_PART}`, file);
}

async function outputOf(dir: string, commit: string): Promise<string> {
  return (await readFile(filesOf(dir, commit).log, "utf8").catch(() => "")).slice(-CHECK_OUTPUT_KEPT);
}

/** A job's end from its exit file: a number, or stopped at its timeout. */
async function ended(dir: string, commit: string, exit: string, meta: CheckMeta | null): Promise<CheckJob> {
  const output = await outputOf(dir, commit);
  if (exit === STOPPED) return { state: CheckJobState.ended, exit: null, output: `${output}\nStopped after ${(meta?.timeoutMs ?? 0) / MS_PER_S} s.`.slice(-CHECK_OUTPUT_KEPT) };
  return { state: CheckJobState.ended, exit: Number(exit), output };
}

/** Stop a job at its timeout: its exit says so before its group ends, so a later read never takes it as lost. */
async function stopAtTimeout(dir: string, commit: string, pid: number): Promise<void> {
  if ((await readExit(dir, commit)) !== null) return;
  await writeExit(dir, commit, STOPPED);
  endGroup(pid);
}

/** A job read once from its files. */
async function readJob(dir: string, commit: string): Promise<CheckJob> {
  const meta = await readMeta(dir, commit);
  const exit = await readExit(dir, commit);
  if (exit !== null) return ended(dir, commit, exit, meta);
  if (meta && processAlive(meta.pid)) {
    // The limit adds back the minutes an urgent run's stops cost the check's heavy-suite runs.
    const stopped = meta.path ? stoppedMs([meta.path], meta.started) : 0;
    if (Date.now() < meta.started + meta.timeoutMs + stopped) return { state: CheckJobState.running, exit: null, output: "", line: await lastLineOf(filesOf(dir, commit).log) };
    await stopAtTimeout(dir, commit, meta.pid);
    return readJob(dir, commit);
  }
  // The wrapper writes the exit as its last act: read it once more, as it may have ended between the two reads.
  const late = await readExit(dir, commit);
  if (late !== null) return ended(dir, commit, late, meta);
  return { state: CheckJobState.lost, exit: null, output: await outputOf(dir, commit) };
}

async function removeJob(dir: string, commit: string): Promise<void> {
  const { exit } = filesOf(dir, commit);
  await Promise.all([...Object.values(filesOf(dir, commit)), `${exit}${SHELL_EXIT_PART}`, `${exit}${HOST_EXIT_PART}`].map((file) => rm(file, { force: true })));
}

/** Stop every job of a worktree but the one on `keep`, and remove its files. */
async function clearOthers(dir: string, keep: string): Promise<void> {
  const commits = new Set((await readdir(dir)).map((file) => file.split(".")[0]!).filter((commit) => commit !== keep));
  for (const commit of commits) {
    const meta = await readMeta(dir, commit);
    if (meta && (await readExit(dir, commit)) === null && processAlive(meta.pid)) endGroup(meta.pid);
    await removeJob(dir, commit);
  }
}

/**
 * Spawn the check in a process group of its own, in a login shell so it finds the user's tools. Its output goes
 * straight to the log file, never through a pipe to this worker: a pipe whose reader died ends the check with SIGPIPE.
 * The wrapper writes the exit once the check ends, through a rename, so a reader never sees half of it.
 */
async function spawnCheck(path: string, dir: string, commit: string, command: string, timeoutMs: number, { base, swarm }: { base: string | null; swarm: boolean }): Promise<void> {
  const files = filesOf(dir, commit);
  const log = await open(files.log, "w");
  const env: NodeJS.ProcessEnv = { ...process.env, BB_CHECK_COMMAND: command, BB_CHECK_EXIT: files.exit };
  // Both are this check's alone: a host that itself runs inside another check carries that one's.
  if (base) env[CHECK_BASE_ENV] = base;
  else delete env[CHECK_BASE_ENV];
  if (swarm) env[CHECK_SWARM_ENV] = "1";
  else delete env[CHECK_SWARM_ENV];
  try {
    const wrapper = '/bin/zsh -lc "$BB_CHECK_COMMAND"; print -r -- $? > "$BB_CHECK_EXIT.part" && mv "$BB_CHECK_EXIT.part" "$BB_CHECK_EXIT"';
    const child = spawn("/bin/zsh", ["-c", wrapper], {
      cwd: path,
      detached: true,
      stdio: ["ignore", log.fd, log.fd],
      env,
    });
    child.unref();
    // A fork the machine refuses (EAGAIN at the user's process limit) fails the start: it never surfaces later as an error no one listens for.
    await once(child, "spawn");
    const pid = child.pid!;
    // pid stays the last key: the watchdog finds its own run by ":<pid>}".
    await writeFile(files.meta, JSON.stringify({ command, path, started: Date.now(), timeoutMs, pid } satisfies CheckMeta));
    // A watchdog of its own, outside the check's group, stops it at its timeout whether or not a host worker still
    // lives: a hung check never holds the machine's slots. It ends as soon as the check's wrapper ends, so no watchdog
    // outlives its check; it waits in zselect, which forks no sleep. At the timeout it does nothing once the job ended,
    // or its files name a later run; a job whose files went (its worktree removed) it stops.
    const watchdog =
      'zmodload zsh/zselect; end=$(( SECONDS + BB_CHECK_SECONDS )); ' +
      'while (( SECONDS < end )) && kill -0 $BB_CHECK_PID 2>/dev/null; do zselect -t $BB_CHECK_LOOK; done; ' +
      'kill -0 $BB_CHECK_PID 2>/dev/null || exit 0; ' +
      '[[ -f $BB_CHECK_EXIT ]] && exit 0; [[ -f $BB_CHECK_META ]] && ! grep -q ":$BB_CHECK_PID}" $BB_CHECK_META && exit 0; ' +
      'print -r -- stopped > "$BB_CHECK_EXIT.part" && mv "$BB_CHECK_EXIT.part" "$BB_CHECK_EXIT"; ' +
      'kill -TERM -$BB_CHECK_PID 2>/dev/null; sleep $BB_CHECK_GRACE; kill -KILL -$BB_CHECK_PID 2>/dev/null';
    const guard = spawn("/bin/zsh", ["-c", watchdog], {
      detached: true,
      stdio: "ignore",
      env: { ...process.env, BB_CHECK_SECONDS: String(timeoutMs / MS_PER_S), BB_CHECK_LOOK: String(WATCHDOG_LOOK_CS), BB_CHECK_GRACE: String(STOP_GRACE_MS / MS_PER_S), BB_CHECK_META: files.meta, BB_CHECK_EXIT: files.exit, BB_CHECK_PID: String(pid) },
    });
    guard.unref();
    // A watchdog the machine refuses to fork leaves the check with no timeout: stop the check and fail the start.
    await once(guard, "spawn").catch((cause) => {
      endGroup(pid);
      throw cause;
    });
  } finally {
    await log.close();
  }
}

/** Starts in flight per worktree: two starts at once on one worktree run one after the other, so one spawns. */
const starting = new Map<string, Promise<unknown>>();

export const buildHandlers: Pick<HostHandlers, "missingFiles" | "unseenFiles" | "checkStart" | "checkWait"> = {
  checkStart: ({ path, command, timeoutMs, base, swarm }) => {
    const start = async () => {
      const commit = (await git(path, "rev-parse", "HEAD")).trim();
      const files = (await git(path, "status", "--porcelain", "--untracked-files=all")).split("\n").filter(Boolean).length;
      if (files > 0) return { commit, files, job: { state: CheckJobState.ended, exit: null, output: "" } };
      const dir = await checkDirOf(path);
      await mkdir(dir, { recursive: true });
      await clearOthers(dir, commit);
      const meta = await readMeta(dir, commit);
      if (meta?.command === command) {
        const job = await readJob(dir, commit);
        // A check that runs, or passed, on this commit is the one: a failed, stopped or lost one runs again.
        if (job.state === CheckJobState.running || job.exit === 0) return { commit, files, job };
      } else if (meta && (await readExit(dir, commit)) === null && processAlive(meta.pid)) {
        endGroup(meta.pid);
      }
      await removeJob(dir, commit);
      await spawnCheck(path, dir, commit, command, timeoutMs, { base, swarm });
      return { commit, files, job: { state: CheckJobState.running, exit: null, output: "" } };
    };
    const next = (starting.get(path) ?? Promise.resolve()).then(start, start);
    starting.set(path, next.catch(() => {}));
    return next;
  },

  checkWait: async ({ path, commit, waitMs }) => {
    const dir = await checkDirOf(path);
    const until = Date.now() + waitMs;
    for (;;) {
      const job = await readJob(dir, commit);
      if (job.state !== CheckJobState.running || Date.now() >= until) return job;
      await new Promise((done) => setTimeout(done, Math.min(CHECK_LOOK_MS, Math.max(0, until - Date.now()))));
    }
  },

  unseenFiles: async ({ paths, folders }) => {
    const missing: string[] = [];
    for (const path of paths) {
      const seen = await stat(path).then(
        async (info) => (info.isFile() && info.size > 0) || (folders && info.isDirectory() && (await readdir(path)).length > 0),
        () => false,
      );
      if (!seen) missing.push(path);
    }
    return { missing };
  },

  missingFiles: async ({ root, files }) => {
    const missing: string[] = [];
    for (const file of files) {
      const target = resolve(root, file);
      // A proof file is inside the storage folder and holds something.
      const inside = target.startsWith(`${resolve(root)}/`);
      const found = inside && (await stat(target).then((info) => info.isFile() && info.size > 0, () => false));
      if (!found) missing.push(file);
    }
    return { missing };
  },
};
