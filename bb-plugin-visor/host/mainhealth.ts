// Main's health: a project's main check, run on main's head, or on a task's last commit merged onto main's head as its
// landing would make it, in a scratch worktree, so the main checkout, which landings fast-forward, never holds a file a
// check writes. Before a read of main, the host takes in what landed on main's upstream (follow). The host only adds and
// removes the scratch worktree: the check runs there as a check job (host/build.ts), so no host call waits for it, and
// the project's timeout has no cap.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MainScratchState, type HostHandlers } from "../model/index.js";
import { baseOf, fastForwardKeeping } from "./landing.js";
import { git } from "./run.js";

async function removeScratch(checkout: string, scratch: string): Promise<void> {
  await git(checkout, "worktree", "remove", "--force", scratch).catch(async () => {
    await rm(scratch, { recursive: true, force: true });
    await git(checkout, "worktree", "prune");
  });
}

/** A main checkout that does not follow its upstream: its own head, and why (it diverged, holds changes, or is on another branch). */
type Stuck = { commit: string; why: string };

/**
 * Bring a main checkout to the head of its branch's upstream, as landed there by anyone: fetch it, and fast-forward
 * a clean checkout on that branch. A branch with no upstream, or one level with or ahead of it, stays as it is.
 * A failed fetch throws: the read fails, and the last health stays.
 */
async function follow(checkout: string, on: string, base: string): Promise<Stuck | null> {
  const remote = await git(checkout, "config", `branch.${base}.remote`).then((out) => out.trim(), () => null);
  const merge = await git(checkout, "config", `branch.${base}.merge`).then((out) => out.trim(), () => null);
  if (!remote || !merge) return null;
  await git(checkout, "fetch", "--quiet", remote, merge);
  const upstream = (await git(checkout, "rev-parse", `${base}@{upstream}`)).trim();
  // A stuck read names the checkout's own head: once the checkout follows again, its head moves, and the check runs.
  const commit = (await git(checkout, "rev-parse", base)).trim();
  const ahead = await git(checkout, "merge-base", "--is-ancestor", upstream, base).then(() => true, () => false);
  if (ahead) return null;
  const behind = await git(checkout, "merge-base", "--is-ancestor", base, upstream).then(() => true, () => false);
  if (!behind) return { commit, why: `${base} diverged from ${remote}: it cannot fast-forward to ${remote}'s head.` };
  if (on !== base) return { commit, why: `${base} is behind ${remote}, and the checkout is on ${on}, so it does not fast-forward.` };
  const changed = (await git(checkout, "status", "--porcelain", "--untracked-files=no")).trim();
  if (changed) return { commit, why: `${base} is behind ${remote}, and the checkout holds changes, so it does not fast-forward.` };
  await fastForwardKeeping(checkout, upstream);
  return null;
}

export const mainHealthHandlers: Pick<HostHandlers, "mainCheck" | "mainCheckDone" | "originAhead"> = {
  originAhead: async ({ checkout }) => {
    const { base } = await baseOf({ checkout, base: null });
    await git(checkout, "fetch", "--quiet", "origin", base);
    return { base, ahead: Number((await git(checkout, "rev-list", "--count", `${base}..origin/${base}`)).trim()) };
  },
  mainCheck: async ({ checkout, base, worktree, known }) => {
    const branch = await baseOf({ checkout, base });
    if (!worktree) {
      const stuck = await follow(checkout, branch.on, branch.base);
      if (stuck) return { state: MainScratchState.behind, ...stuck };
    }
    const main = (await git(checkout, "rev-parse", branch.base)).trim();
    const commit = worktree ? (await git(worktree, "rev-parse", "HEAD")).trim() : main;
    if (commit === known) return { state: MainScratchState.known, commit };
    const scratch = await mkdtemp(join(tmpdir(), "bb-main-check-"));
    await git(checkout, "worktree", "add", "--detach", scratch, main);
    // A task that branched before main broke holds none of the break: only its commit merged onto main says
    // whether its landing fixes main. A commit that conflicts with main fixes nothing.
    if (worktree && commit !== main) {
      const merged = await git(scratch, "-c", "user.name=bb", "-c", "user.email=bb@localhost", "merge", "--no-edit", "-q", commit).then(() => true, () => false);
      if (!merged) {
        await removeScratch(checkout, scratch);
        return { state: MainScratchState.conflict, commit };
      }
    }
    return { state: MainScratchState.ready, commit, scratch };
  },

  mainCheckDone: async ({ checkout, scratch }) => {
    await removeScratch(checkout, scratch);
    return {};
  },
};
