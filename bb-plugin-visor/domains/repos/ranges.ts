// The range a past landing or merged pull request lacks: its landing's base, read from the main checkout's reflog, or
// its merge commit, read from GitHub. Records made before the plugin kept them are filled as it loads.
import type { Task } from "../../model/index.js";

/** A repo's main checkout: a bb project folder and the host it is on. */
export type Place = { path: string; hostId: string };

export interface RangeReads {
  /** A repo's main checkout by its name, null when no bb project folder holds it. */
  checkoutOf: (repo: string) => Place | null;
  /** branch: the base a linked repo names, null for the thread's own repo, which lands on its remote's default. */
  landedBase: (place: Place, head: string, branch: string | null) => Promise<string | null>;
  mergeCommit: (place: Place, url: string) => Promise<string | null>;
}

/** What one task's fill found: each landed head's base by repo and head, each merge commit by pull url, and what it could not read. */
export type Found = { bases: Map<string, string>; merges: Map<string, string>; missed: string[] };

const keyOf = (repo: string, head: string) => `${repo}@${head}`;
/** How many characters of a commit name it in a log line: git's own short form. */
const SHORT_COMMIT = 7;
const short = (commit: string) => commit.slice(0, SHORT_COMMIT);

/** Read what a task's landing or merged pull requests lack of their range; a read that fails is a miss, with its reason. */
export async function findRanges(task: Task, reads: RangeReads): Promise<Found> {
  const found: Found = { bases: new Map(), merges: new Map(), missed: [] };
  const each = async (what: string, repo: string, read: (place: Place) => Promise<string | null>, keep: (value: string) => void) => {
    const place = reads.checkoutOf(repo);
    if (!place) return found.missed.push(`${what}: no bb project folder named ${repo}`);
    const value = await read(place).catch((cause: unknown) => (found.missed.push(`${what}: ${String(cause)}`), undefined));
    if (value === null) found.missed.push(`${what}: not found in ${place.path}`);
    if (value) keep(value);
  };
  if (task.land?.state === "landed") {
    for (const landed of task.land.commits.filter((commit) => commit.base === null)) {
      await each(`the base of ${landed.repo} ${short(landed.commit)}`, landed.repo, (place) => reads.landedBase(place, landed.commit, task.repos.find((repo) => repo.name === landed.repo)?.base ?? null), (base) =>
        found.bases.set(keyOf(landed.repo, landed.commit), base),
      );
    }
  }
  for (const pull of task.opened.filter((each) => each.state === "merged" && each.mergeCommit === null)) {
    await each(`the merge commit of ${pull.url}`, pull.repo, (place) => reads.mergeCommit(place, pull.url), (commit) => found.merges.set(pull.url, commit));
  }
  return found;
}

/** A task with what a fill found, written over the record as it stands now. */
export function withRanges(task: Task, found: Found): Task {
  return {
    ...task,
    land: task.land && {
      ...task.land,
      commits: task.land.commits.map((landed) => ({ ...landed, base: landed.base ?? found.bases.get(keyOf(landed.repo, landed.commit)) ?? null })),
    },
    opened: task.opened.map((pull) => ({ ...pull, mergeCommit: pull.mergeCommit ?? found.merges.get(pull.url) ?? null })),
  };
}
