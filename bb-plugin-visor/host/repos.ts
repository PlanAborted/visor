// A task's repos on the machine: what a branch changed, a linked worktree made and given back, a stray REBASE_HEAD cleared, what a worktree still holds, which files hold a name, where a folder's repo is, and a new repo made.
import { appendFile, copyFile, mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join, resolve, sep } from "node:path";
import type { HostHandlers } from "../model/index.js";
import { pathOf } from "../model/patch.js";
import { run, MAX, git, GIT } from "./run.js";

/**
 * Where the branch left its base: the newest commit that HEAD and the base branch both hold.
 * The base holds a commit when its branch holds it on this machine or on the remote, as for
 * a task's work left; the remote branch is fetched first, so a base that moved since counts.
 * A repo with no origin has only its branch on this machine, and so has a swarm's branch, which is never pushed.
 */
async function forkPoint(path: string, base: string): Promise<string> {
  const name = base.replace(/^origin\//, "");
  const remotes = (await git(path, "remote")).split("\n");
  if (remotes.includes("origin")) {
    await git(path, "fetch", "--quiet", "origin", name).catch(async (cause: unknown) => {
      // git's exit code is the same for a branch the remote lacks and a remote it cannot reach: only the remote's own list tells them apart.
      if (await git(path, "ls-remote", "origin", `refs/heads/${name}`)) throw cause;
    });
  }
  const refs: string[] = [];
  for (const ref of [`refs/heads/${name}`, `refs/remotes/origin/${name}`]) {
    if (await git(path, "rev-parse", "--verify", "--quiet", ref).then(() => true, () => false)) refs.push(ref);
  }
  if (refs.length === 0) throw new Error(`No branch ${name} to diff against`);
  return (await git(path, "merge-base", "HEAD", ...refs)).trim();
}

/** A file git does not track yet, as a patch that adds it. git diff exits 1 when it finds a difference. */
async function untrackedPatch(path: string, file: string): Promise<string> {
  return run(GIT, ["-C", path, ...NAMES_AS_THEY_ARE, "diff", "--no-index", "--", "/dev/null", file], { maxBuffer: MAX }).then(
    () => "",
    (cause: { code?: number; stdout?: string }) => {
      if (cause.code !== 1 || cause.stdout === undefined) throw cause;
      return cause.stdout;
    },
  );
}

/** Remove a worktree from its main checkout, never forced: one with work in it stays, with git's reason. */
export async function removeWorktree(source: string, path: string): Promise<{ removed: boolean; reason: string | null }> {
  try {
    await git(source, "worktree", "remove", path);
    return { removed: true, reason: null };
  } catch (cause) {
    // The error's message opens with the command line; git's own reason is in what it printed.
    const printed = (cause as { stderr?: string }).stderr?.trim() ?? "";
    return { removed: false, reason: printed.split("\n").find((text) => /^(fatal|error):/.test(text)) ?? (printed || String(cause)) };
  }
}

/**
 * Copy the files git ignores in a checkout that the pathspecs name and a test keeps into its fresh worktree,
 * unless the worktree has one; the files copied. The pathspecs keep git from listing every ignored file,
 * such as a node_modules, which overflows the output it may print.
 */
export async function copyIgnored(checkout: string, worktree: string, pathspecs: string[], keep: (file: string) => boolean): Promise<string[]> {
  // A package in node_modules may ship its own CLAUDE.md or .env: the worktree installs its own packages.
  const listed = await git(checkout, "ls-files", "--others", "--ignored", "--exclude-standard", "--", ...pathspecs, ":(exclude,glob)**/node_modules/**");
  const ignored = listed.split("\n").filter(keep);
  const copied: string[] = [];
  for (const file of ignored) {
    const target = join(worktree, file);
    if (await stat(target).then(() => true, () => false)) continue;
    await mkdir(dirname(target), { recursive: true });
    await copyFile(join(checkout, file), target);
    copied.push(file);
  }
  return copied;
}

export const ENV_PATHS = [":(glob)**/.env", ":(glob)**/.env.*"];
/** A repo's env file, such as apps/api/.env.local, and never its example, sample or template. */
export const envFile = (file: string) => /(^|\/)\.env(\.[\w.-]+)?$/.test(file) && !/example|sample|template/i.test(file);

export const INSTRUCTION_PATHS = [":(glob)**/CLAUDE.md", ":(glob)**/CLAUDE.local.md", ":(glob)**/AGENTS.md", ":(glob)**/.claude/**"];
/** The instructions a session loads from a repo's folders: a repo may keep them out of git. */
export const instructionFile = (file: string) => /(^|\/)(CLAUDE(\.local)?\.md|AGENTS\.md)$/.test(file) || /(^|\/)\.claude\//.test(file);

/** How many characters of a commit name it in a range's label: git's own short form. */
const SHORT_SHA = 7;

/** What makes git write a file's name in a patch as it is, an accented letter included. */
const NAMES_AS_THEY_ARE = ["-c", "core.quotepath=false"];
function filesOf(diff: string): { path: string; patch: string }[] {
  return diff
    .split(/^(?=diff --git )/m)
    .filter((part) => part.startsWith("diff --git "))
    .map((patch) => ({
      path: pathOf(patch),
      patch,
    }));
}

/** owner/name of a GitHub remote url, https or ssh, with or without a user and .git; null for another host. */
export const githubRepoOf = (url: string): string | null => /github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?\/?$/.exec(url.trim())?.[1] ?? null;

/**
 * The page on GitHub that shows base..head: the commit's page when the range is one commit, else a compare.
 * Null when origin is not GitHub or no remote branch holds the head, as GitHub would then show nothing.
 */
async function githubLink(path: string, base: string, head: string): Promise<string | null> {
  const repo = githubRepoOf(await git(path, "remote", "get-url", "origin").catch(() => ""));
  if (!repo) return null;
  // GitHub shows a range only when origin holds both ends: a local base gives a page with nothing on it.
  const onOrigin = async (commit: string) => Boolean((await git(path, "for-each-ref", "--contains", commit, "refs/remotes/origin")).trim());
  if (!(await onOrigin(head)) || !(await onOrigin(base))) return null;
  const parent = (await git(path, "rev-parse", "--verify", "--quiet", `${head}^`).catch(() => "")).trim();
  return parent === base ? `https://github.com/${repo}/commit/${head}` : `https://github.com/${repo}/compare/${base}...${head}`;
}

/** The script a repo keeps to set up a new worktree of it, as bb runs it for a thread's own repo: its packages, its tools. */
const SETUP_SCRIPT = ".bb-env-setup.sh";
/** How much of a failed setup's output its error keeps: its last lines name the cause. */
const SETUP_OUTPUT_KEPT = 2000;

/**
 * Run a linked repo's setup script in its worktree, at each link: an install that already ran passes again at once. A
 * repo with none sets up nothing. A failure fails the link with the script's output, before a check runs on no packages.
 */
async function runSetup(name: string, path: string): Promise<void> {
  const script = join(path, SETUP_SCRIPT);
  if (!(await stat(script).then(() => true, () => false))) return;
  await run("bash", [script], { cwd: path, maxBuffer: MAX }).catch((cause: { stdout?: string; stderr?: string; message: string }) => {
    const output = `${cause.stdout ?? ""}${cause.stderr ?? ""}`.trim() || cause.message;
    throw new Error(`${name}'s ${SETUP_SCRIPT} failed in ${path}:\n${output.slice(-SETUP_OUTPUT_KEPT)}`);
  });
}

/** A new repo's branch and its first commit, which gives a task's worktree a base to cut from. */
const NEW_REPO_BRANCH = "main";
const NEW_REPO_COMMIT = "Initial commit";
const NOT_GIT = /not a git repository/i;

/** The root of the repo that holds a folder, read from its nearest existing folder; null outside any repo. */
async function repoAbove(path: string): Promise<string | null> {
  let folder = path;
  while (!(await stat(folder).then(() => true, () => false))) folder = dirname(folder);
  return git(folder, "rev-parse", "--show-toplevel").then(
    (root) => root.trim(),
    (cause: { stderr?: string }) => {
      if (NOT_GIT.test(cause.stderr ?? "")) return null;
      throw cause;
    },
  );
}

/** The spaces a settings profile is indented by, as the profiles in settings/ are written. */
const PROFILE_INDENT = 2;

export const repoHandlers: Pick<HostHandlers, "repoChanges" | "landedChanges" | "fileSides" | "linkRepo" | "unlinkRepo" | "clearStrayRebase" | "workLeft" | "namesIn" | "repoRoot" | "createRepo" | "addProfileProject" | "remoteOf"> = {
  // What the branch changed since it left its base, uncommitted work and new files included.
  repoChanges: async ({ path, base }) => {
    const branch = (await git(path, "rev-parse", "--abbrev-ref", "HEAD")).trim();
    let diff = await git(path, ...NAMES_AS_THEY_ARE, "diff", await forkPoint(path, base));
    for (const file of (await git(path, "ls-files", "--others", "--exclude-standard", "-z")).split("\0").filter(Boolean)) {
      diff += await untrackedPatch(path, file);
    }
    return { branch, files: filesOf(diff), link: null };
  },

  // A landing's range in the main checkout, which keeps its commits once the worktree is gone. A merge commit
  // GitHub made is fetched first when the checkout lacks it; the base may be a revision, such as the head's parent.
  landedChanges: async ({ path, base, head }) => {
    const held = await git(path, "cat-file", "-e", `${head}^{commit}`).then(() => true, () => false);
    if (!held) await git(path, "fetch", "--quiet", "origin");
    const from = (await git(path, "rev-parse", "--verify", `${base}^{commit}`)).trim();
    return {
      branch: `${from.slice(0, SHORT_SHA)}..${head.slice(0, SHORT_SHA)}`,
      files: filesOf(await git(path, ...NAMES_AS_THEY_ARE, "diff", from, head)),
      link: await githubLink(path, from, head),
    };
  },

  fileSides: async ({ path, base, head, was, now }) => {
    if (head) {
      const from = (await git(path, "rev-parse", "--verify", `${base}^{commit}`)).trim();
      return { was: await git(path, "show", `${from}:${was}`), now: await git(path, "show", `${head}:${now}`) };
    }
    const file = resolve(path, now);
    if (!file.startsWith(`${resolve(path)}${sep}`)) throw new Error(`${now} is outside ${path}`);
    return { was: await git(path, "show", `${await forkPoint(path, base)}:${was}`), now: await readFile(file, "utf8") };
  },

  // A second repo joins a task as a worktree on a branch of the same name,
  // cut from the repo's own default branch. The main checkout is never
  // pulled, switched or stashed: only its remote refs are refreshed.
  linkRepo: async ({ source, primary, branch, threadId }, context) => {
    const common = resolve(source, (await git(source, "rev-parse", "--git-common-dir")).trim());
    const name = basename(dirname(common));
    const path = join(context.experimental_paths.dataDir, "tasks", threadId, name);
    await git(source, "fetch", "--quiet", "origin").catch(() => undefined);
    const head = await git(source, "symbolic-ref", "--short", "refs/remotes/origin/HEAD").catch(() => "");
    const base = head.trim() || (await git(source, "rev-parse", "--abbrev-ref", "HEAD")).trim();
    const exists = await stat(path).then(() => true, () => false);
    if (!exists) {
      await mkdir(dirname(path), { recursive: true });
      const known = await git(source, "rev-parse", "--verify", "--quiet", `refs/heads/${branch}`).then(() => true, () => false);
      if (known) await git(source, "worktree", "add", path, branch);
      else await git(source, "worktree", "add", "-b", branch, path, base);
    }
    // A fresh worktree has no untracked files: bring the env files along.
    const copied = await copyIgnored(source, path, ENV_PATHS, envFile);
    await runSetup(name, path);
    // A session in auto mode edits outside its own folder only with leave: a settings
    // file there adds the new worktree. bb's sandbox is off, so no write list is needed.
    const settingsFile = join(primary, ".claude", "settings.local.json");
    const settings = JSON.parse(await readFile(settingsFile, "utf8").catch(() => "{}")) as {
      permissions?: { additionalDirectories?: string[] };
    };
    const add = (list: string[] | undefined, items: string[]) => [...new Set([...(list ?? []), ...items])];
    settings.permissions = {
      ...settings.permissions,
      additionalDirectories: add(settings.permissions?.additionalDirectories, [path]),
    };
    await mkdir(dirname(settingsFile), { recursive: true });
    await writeFile(settingsFile, `${JSON.stringify(settings, null, 2)}\n`, "utf8");
    const primaryCommon = resolve(primary, (await git(primary, "rev-parse", "--git-common-dir")).trim());
    const exclude = join(primaryCommon, "info", "exclude");
    const excluded = await readFile(exclude, "utf8").catch(() => "");
    if (!excluded.split("\n").includes(".claude/settings.local.json")) {
      await mkdir(dirname(exclude), { recursive: true });
      await appendFile(exclude, `${excluded.endsWith("\n") || excluded === "" ? "" : "\n"}.claude/settings.local.json\n`);
    }
    return { name, path, base, copied };
  },

  // Never forced: a worktree with work in it stays, and says why.
  unlinkRepo: async ({ source, path }) => removeWorktree(source, path),

  // A rebase in progress keeps its own folder beside REBASE_HEAD, and stays as it is.
  clearStrayRebase: async ({ path }) => {
    const gitDir = (await git(path, "rev-parse", "--absolute-git-dir")).trim();
    const holds = (name: string) => stat(join(gitDir, name)).then(() => true, () => false);
    if (!(await holds("REBASE_HEAD")) || (await holds("rebase-merge")) || (await holds("rebase-apply"))) return { cleared: false };
    await git(path, "update-ref", "-d", "REBASE_HEAD");
    return { cleared: true };
  },

  // Read before a task is closed. A commit counts as landed when the base
  // branch holds its change, on this machine or on the remote.
  workLeft: async ({ path, base }) => {
    const branch = (await git(path, "rev-parse", "--abbrev-ref", "HEAD")).trim();
    const files = (await git(path, "status", "--porcelain", "--untracked-files=all")).split("\n").filter(Boolean).length;
    const name = base.replace(/^origin\//, "");
    const landed: string[] = [];
    for (const ref of [`refs/heads/${name}`, `refs/remotes/origin/${name}`]) {
      if (await git(path, "rev-parse", "--verify", "--quiet", ref).then(() => true, () => false)) landed.push(ref);
    }
    // With no base branch to count against, the commits cannot be judged: a failure, never a zero.
    if (landed.length === 0) throw new Error(`No branch ${name} to count the commits against`);
    // A commit landed by rebase or cherry-pick has a new hash on the base: it counts only when no base ref holds its patch.
    // A merge commit has no patch id, so it always counts.
    const lacked = await Promise.all(
      landed.map(async (ref) => new Set((await git(path, "rev-list", "--right-only", "--cherry-pick", `${ref}...HEAD`)).split("\n").filter(Boolean))),
    );
    const commits = [...lacked[0]].filter((commit) => lacked.every((set) => set.has(commit))).length;
    return { branch, base: name, files, commits };
  },

  // The base branch, not the worktree: the hits stay the same once the work renamed them. git grep exits 1 when nothing holds the name.
  namesIn: async ({ path, base, name }) => {
    const printed = await run(GIT, ["-C", path, "grep", "-l", "-I", "-i", "-F", "--full-name", "-e", name, base, "--"], { maxBuffer: MAX }).then(
      (result) => result.stdout,
      (cause: { code?: number }) => {
        if (cause.code !== 1) throw cause;
        return "";
      },
    );
    return { files: printed.split("\n").filter(Boolean).map((file) => file.slice(base.length + 1)) };
  },

  createRepo: async ({ path, origin }) => {
    const held = await readdir(path).catch((cause: NodeJS.ErrnoException) => {
      if (cause.code === "ENOENT") return [];
      throw cause;
    });
    if (held.length > 0) throw new Error(`${path} holds files: a new repo starts in an empty folder.`);
    const root = await repoAbove(path);
    if (root) throw new Error(`${path} lies inside the repo at ${root}: a new repo starts outside any repo.`);
    await mkdir(path, { recursive: true });
    await git(path, "init", "--quiet", "--initial-branch", NEW_REPO_BRANCH);
    await git(path, "commit", "--quiet", "--allow-empty", "--message", NEW_REPO_COMMIT);
    if (origin) await git(path, "remote", "add", "origin", origin);
    return { path };
  },

  remoteOf: async ({ path }) => {
    const remotes = (await git(path, "remote")).split("\n");
    return { origin: remotes.includes("origin") ? (await git(path, "remote", "get-url", "origin")).trim() : null };
  },

  addProfileProject: async ({ profile, folder, entry }) => {
    const text = await readFile(profile, "utf8").catch((cause: NodeJS.ErrnoException) => {
      if (cause.code === "ENOENT") return "{}";
      throw cause;
    });
    const held = JSON.parse(text) as { projects?: Record<string, unknown> };
    const home = homedir();
    const key = folder === home || folder.startsWith(`${home}/`) ? `{{HOME}}${folder.slice(home.length)}` : folder;
    if (held.projects?.[key]) return { added: false };
    await mkdir(dirname(profile), { recursive: true });
    await writeFile(profile, `${JSON.stringify({ ...held, projects: { ...held.projects, [key]: entry } }, null, PROFILE_INDENT)}\n`);
    return { added: true };
  },

  repoRoot: async ({ path }) => {
    const root = (await git(path, "rev-parse", "--show-toplevel")).trim();
    // A worktree's main checkout is the folder that holds the shared .git, and its name is that folder's.
    const common = resolve(path, (await git(path, "rev-parse", "--git-common-dir")).trim());
    const branch = (await git(path, "rev-parse", "--abbrev-ref", "HEAD")).trim();
    return { root, checkout: dirname(common), name: basename(dirname(common)), branch };
  },
};
