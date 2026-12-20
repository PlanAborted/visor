// The machine's processes every host concern calls: git in a folder, and gh as the account that owns a repo.
import { execFile, spawnSync } from "node:child_process";
import { basename } from "node:path";
import { promisify } from "node:util";

export const run = promisify(execFile);
export const MAX = 16 * 1024 * 1024;

/**
 * macOS's stand-in for git: each call looks up the developer tools' folder and starts their git, a second process.
 * Measured 2026-12-03: 48 ms a call through it against 19 ms for the developer tools' git called directly.
 */
const GIT_SHIM = "/usr/bin/git";

/** The git that PATH finds, or, where that is macOS's stand-in, the developer tools' git it starts. */
export function gitOn(path: string | undefined): string {
  const found = spawnSync("/usr/bin/which", ["git"], { encoding: "utf8", env: { PATH: path } }).stdout.trim();
  if (found !== GIT_SHIM) return "git";
  const tools = spawnSync("/usr/bin/xcrun", ["--find", "git"], { encoding: "utf8" });
  if (tools.status !== 0) throw new Error(`macOS's git stand-in is on PATH, and xcrun finds no git behind it: ${tools.stderr.trim()}`);
  return tools.stdout.trim();
}

/** The git every host call runs, found once when the host starts. */
export const GIT = gitOn(process.env.PATH);

export async function git(path: string, ...args: string[]): Promise<string> {
  return (await run(GIT, ["-C", path, ...args], { maxBuffer: MAX })).stdout;
}

export async function gh(command: string, cwd: string, ...args: string[]): Promise<string> {
  return (await run(command, args, { cwd, maxBuffer: MAX })).stdout;
}

export type Gh = (...args: string[]) => Promise<string>;

/**
 * gh as the account that owns the repo, by that account's own token: gh's
 * active account never matters, so nothing switches it. A login gh holds no
 * token for fails here, before any write.
 */
export async function ghAs(command: string, cwd: string, login: string): Promise<Gh> {
  if (login === "") return (...args) => gh(command, cwd, ...args);
  const env = { ...process.env, GH_TOKEN: (await gh(command, cwd, "auth", "token", "--user", login)).trim() };
  return async (...args) => (await run(command, args, { cwd, maxBuffer: MAX, env })).stdout;
}

/** How long a command's group has to end after its SIGTERM, before a SIGKILL ends it. */
export const STOP_GRACE_MS = 10_000;
/** How long a stop waits for a git the group runs to end, and how often it looks again. */
const GIT_WAIT_MS = 5 * 60_000;
const GIT_LOOK_MS = 250;

/** Send a signal to a process group; false when the group is gone. */
export function signalGroup(pid: number, name: NodeJS.Signals): boolean {
  try {
    process.kill(-pid, name);
    return true;
  } catch {
    return false;
  }
}

/** Whether a process group runs git now: a merge or a checkout a signal must not cut. */
async function runsGit(pid: number): Promise<boolean> {
  const rows = (await run("ps", ["-A", "-o", "pgid=,comm="], { maxBuffer: MAX })).stdout.split("\n");
  return rows.some((row) => {
    const [group, command = ""] = row.trim().split(/\s+(.*)/);
    return Number(group) === pid && basename(command) === "git";
  });
}

/**
 * Signal a process group once no git runs in it, so a stop never cuts a land command's fast-forward halfway
 * (the files written, the ref not). The group is frozen while it is read, so no git starts between the read
 * and the signal; a git that runs is let finish, up to GIT_WAIT_MS. False when the group is gone.
 */
async function signalWithoutGit(pid: number, name: NodeJS.Signals): Promise<boolean> {
  const until = Date.now() + GIT_WAIT_MS;
  for (;;) {
    if (!signalGroup(pid, "SIGSTOP")) return false;
    // A group that cannot be read counts as one that runs git: it waits, up to GIT_WAIT_MS.
    const gitRuns = await runsGit(pid).catch(() => true);
    if (!gitRuns || Date.now() > until) {
      signalGroup(pid, name);
      signalGroup(pid, "SIGCONT");
      return true;
    }
    signalGroup(pid, "SIGCONT");
    await new Promise((resolve) => setTimeout(resolve, GIT_LOOK_MS));
  }
}

/** End a command's whole process group (a check's suite, its runners, the slot it holds): TERM first, then KILL. True when the group lived. */
export async function stopGroup(pid: number): Promise<boolean> {
  if (!(await signalWithoutGit(pid, "SIGTERM"))) return false;
  setTimeout(() => void signalWithoutGit(pid, "SIGKILL"), STOP_GRACE_MS).unref();
  return true;
}

/** End a group at once, TERM then KILL, with no wait for a git it runs: for a check, which lands nothing a signal could cut. */
export function endGroup(pid: number): void {
  if (!signalGroup(pid, "SIGTERM")) return;
  setTimeout(() => void signalGroup(pid, "SIGKILL"), STOP_GRACE_MS).unref();
}

/** True while a process lives. A group a stop froze while it read it stays frozen when the worker that froze it ended: it runs on. */
export function processAlive(pid: number): boolean {
  signalGroup(pid, "SIGCONT");
  try {
    process.kill(pid, 0);
    return true;
  } catch (cause) {
    // EPERM: the process lives, under another user.
    return (cause as NodeJS.ErrnoException).code === "EPERM";
  }
}
