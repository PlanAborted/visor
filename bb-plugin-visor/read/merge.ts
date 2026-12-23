// Why an open pull request cannot merge yet, as one rule that the Pull
// requests pane holds Merge back on and pull_merge enforces, so the pane never offers a
// merge that the server or GitHub refuses. awaitsMerge names the pull requests that wait
// on the user's merge: their card and the On you's merge ask (asks.ts, mergeable) both read it.
import type { Differs, Pull } from "../model/index.js";

/** Whether GitHub's title or body differs from the draft: a squash takes both, so the user settles them before the merge. */
export const textDiffers = (pull: Pick<Pull, "differs">): boolean => pull.differs !== null && (pull.differs.title !== null || pull.differs.body !== null);

/** The difference its card asks the user to settle, or null: an approved pull request needs no more reviewers, so only its text is left. */
export const differsToSettle = (pull: Pull): Differs | null =>
  (pull.state === "open" || pull.state === "draft") && (textDiffers(pull) || pull.review !== "approved") ? pull.differs : null;

/** The reason an open pull request cannot merge, in one sentence; null when it can. */
export function mergeRefusal(pull: Pull): string | null {
  if (textDiffers(pull)) return "It differs from its draft: update it or leave it as it is first.";
  if (pull.push) return "The plugin pushes the worktree's commits first, once Claude rests.";
  if (pull.checks === "failing" || pull.checks === "running") return `Its checks are ${pull.checks}.`;
  if (pull.review === "changes") return "A reviewer asked for changes.";
  if (pull.conflict) return "It conflicts with its base: rebase the branch first.";
  if (pull.blocked) return "GitHub blocks this merge: a rule of the branch is not met. Its page names the rule, often a conversation left unresolved.";
  return null;
}

/** Whether a pull request waits on the user alone: open, approved, and nothing holds its merge but, at most, the text they settle first. */
export const awaitsMerge = (pull: Pull): boolean => pull.state === "open" && pull.review === "approved" && mergeRefusal({ ...pull, differs: null }) === null;
