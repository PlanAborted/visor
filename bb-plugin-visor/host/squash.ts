// A task's branch as one commit under one title: made for its landing, and undone when the landing did not take it.
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { git } from "./run.js";

/** Where a worktree keeps its branch's own tip while the branch stands on its squash commit: refs of that worktree alone. */
const SMALL_REF = "refs/worktree/bb-land/small";
/** Where a worktree keeps the squash commit its landing made, which a land command may rebase. */
const SQUASH_REF = "refs/worktree/bb-land/squash";

const commitAt = (worktree: string, ref: string) => git(worktree, "rev-parse", "--verify", "--quiet", `${ref}^{commit}`).then((id) => id.trim(), () => null);

/** The base branch on this machine and on the remote, those that exist: a branch may start from either. */
async function basesOf(worktree: string, base: string): Promise<string[]> {
  const found = await Promise.all([`refs/heads/${base}`, `refs/remotes/origin/${base}`].map(async (ref) => ((await commitAt(worktree, ref)) ? ref : null)));
  return found.filter((ref) => ref !== null);
}

/** True while a rebase in the worktree is half done: its HEAD is then no tip of the task's work. */
export async function rebasing(worktree: string): Promise<boolean> {
  const folders = (await git(worktree, "rev-parse", "--git-path", "rebase-merge", "--git-path", "rebase-apply")).trim().split("\n");
  return folders.some((folder) => existsSync(resolve(worktree, folder)));
}

/** Where a worktree keeps, for good, small commits no branch holds: one ref for each tip, named by its id. */
const keptRef = (small: string) => `refs/worktree/bb-land/kept/${small}`;

const headOf = async (worktree: string) => (await git(worktree, "rev-parse", "HEAD")).trim();

/** What a rebase keeps of a commit: its author, its date, its message, and each line it takes out or puts in. */
async function workOf(worktree: string, commit: string): Promise<string> {
  const signature = await git(worktree, "log", "-1", "--format=%an%n%ae%n%at%n%B", commit);
  const patch = await git(worktree, "diff-tree", "-p", "-U0", "--binary", "--no-ext-diff", "--no-textconv", `${commit}^`, commit);
  // The place of a change and its files' ids move with the base: the lines alone are the work.
  return `${signature}\n${patch.split("\n").filter((line) => !/^(@@|index) /.test(line)).join("\n")}`;
}

/** Drop both refs, and keep the small commits under a ref of their own unless a branch holds them, or their work. */
async function endRefs(worktree: string, small: string | null, keep: boolean): Promise<void> {
  if (keep && small) await git(worktree, "update-ref", keptRef(small), small);
  for (const ref of [SMALL_REF, SQUASH_REF]) await git(worktree, "update-ref", "-d", ref);
}

/**
 * Put the commits a branch holds past its base into one commit under `title`, with the same files. The branch's own
 * tip is kept under a ref before the branch moves, for settleSquash. A branch that already is that one commit keeps
 * its commit, so a check that passed on it still counts. It throws, and moves nothing, when the commits change no file
 * together, and when the branch gained a commit meanwhile.
 */
export async function squashBranch(worktree: string, base: string, title: string): Promise<void> {
  const small = await headOf(worktree);
  const fork = (await git(worktree, "merge-base", small, ...(await basesOf(worktree, base)))).trim();
  const commits = (await git(worktree, "rev-list", `${fork}..${small}`)).split("\n").filter(Boolean);
  if (commits.length === 0) return;
  if (commits.length === 1 && (await git(worktree, "log", "-1", "--format=%B", small)).trim() === title) return;
  const [tree, forkTree] = (await git(worktree, "rev-parse", `${small}^{tree}`, `${fork}^{tree}`)).trim().split("\n");
  if (tree === forkTree) throw new Error(`its ${commits.length} commits change no file together, so main has nothing to take: drop them from the branch`);
  const squash = (await git(worktree, "commit-tree", tree!, "-p", fork, "-m", title)).trim();
  // A tip an earlier try could not settle stays findable.
  await endRefs(worktree, await commitAt(worktree, SMALL_REF), true);
  await git(worktree, "update-ref", SMALL_REF, small);
  await git(worktree, "update-ref", SQUASH_REF, squash);
  await moveHead(worktree, squash, small);
}

/** Move the branch to a commit, only while it stands on `from`: a commit a session made meanwhile is never dropped. */
const moveHead = (worktree: string, to: string, from: string) => git(worktree, "update-ref", "-m", "bb: landing", "HEAD", to, from);

/** Give the branch its small commits back from `from`, files included: a file with changes not committed that would be written over stops it. */
async function restore(worktree: string, small: string, from: string): Promise<void> {
  await moveHead(worktree, small, from);
  // git reads a touched file as changed until its index is refreshed; it exits 1 on one that is.
  await git(worktree, "update-index", "-q", "--refresh").catch(() => "");
  await git(worktree, "read-tree", "-m", "-u", from, small).catch(async (cause) => {
    await moveHead(worktree, from, small);
    throw cause;
  });
}

/**
 * Once a landing ended, however it ended: a squash commit the base took stays, and one it did not take, rebased or
 * not, gives its place back to the branch's own commits. The remote's base counts too: a land command that pushed and
 * then failed to move main here did land the commit. A branch whose session changed it since, by a commit, an amend or
 * a conflict it resolved, stays as it is, and its small commits stay under a ref of their own (keptRef).
 */
export async function settleSquash(worktree: string, base: string): Promise<void> {
  const small = await commitAt(worktree, SMALL_REF);
  const squash = await commitAt(worktree, SQUASH_REF);
  if (!small || !squash) return small || squash ? endRefs(worktree, small, true) : undefined;
  // A rebase half done keeps both refs: the settle after it reads them.
  if (await rebasing(worktree)) return;
  const head = await headOf(worktree);
  const holds = await Promise.all((await basesOf(worktree, base)).map((ref) => git(worktree, "merge-base", "--is-ancestor", head, ref).then(() => true, () => false)));
  if (holds.includes(true) || head === small) return endRefs(worktree, small, false);
  const untouched = head === squash || (await workOf(worktree, head)) === (await workOf(worktree, squash));
  if (untouched) await restore(worktree, small, head);
  else console.error(`the branch in ${worktree} changed since its landing made it one commit: it stays, and its small commits are at ${keptRef(small)}`);
  await endRefs(worktree, small, !untouched);
}
