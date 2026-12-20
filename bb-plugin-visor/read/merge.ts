// Why an open pull request cannot merge yet, as one rule that the Pull
// requests pane holds Merge back on and pull_merge enforces, so the pane never offers a
// merge that the server or GitHub refuses. The On you's merge ask (asks.ts,
// mergeable) asks only for a pull this rule allows, and waits for more: an
// approval and no comment left open.
import type { Pull } from "../model/index.js";

/** The reason an open pull request cannot merge, in one sentence; null when it can. */
export function mergeRefusal(pull: Pull): string | null {
  // A squash takes GitHub's title and body: one that differs from the draft waits for the user's word on it.
  if (pull.differs) return "It differs from its draft: update it or keep it as it is first.";
  if (pull.push) return "The plugin pushes the worktree's commits first, once Claude rests.";
  if (pull.checks === "failing" || pull.checks === "running") return `Its checks are ${pull.checks}.`;
  if (pull.review === "changes") return "A reviewer asked for changes.";
  if (pull.conflict) return "It conflicts with its base: rebase the branch first.";
  if (pull.blocked) return "GitHub blocks this merge: a rule of the branch is not met. Its page names the rule, often a conversation left unresolved.";
  return null;
}
