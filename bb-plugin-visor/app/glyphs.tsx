// The small marks a step and a task are read by: a state glyph, an owner
// glyph, a pull request's glyph and a repo chip.
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { Pull, Step, StepState } from "../model";
import { Chip, ink, RowMark, tone } from "./ui";

/** Each step state as a row of the task's list draws it, so a step reads the same in its tab and in the list. */
const ROW_STATE = { todo: "todo", doing: "working", waiting: "other", done: "done" } as const satisfies Record<StepState, string>;

/** A 16 px mark for a step's state, the list's own (ui/StepList.tsx). `live` spins the in-progress mark. */
export function StepGlyph({ state, live = false }: { state: StepState; live?: boolean }) {
  return <RowMark state={ROW_STATE[state]} live={state === "doing" && live} />;
}

export function OwnerGlyph({ owner, className }: { owner: Step["owner"]; className?: string }) {
  return owner === "you" ? (
    <Icon name="UserRound" aria-label="Yours" className={cn("size-3.5 shrink-0", className)} />
  ) : (
    <Icon name="Bot" aria-label="Claude's" className={cn("size-3.5 shrink-0", className)} />
  );
}

const PULL_ICON = {
  open: "GitPullRequest",
  draft: "GitPullRequestDraft",
  merged: "GitMerge",
  closed: "GitPullRequestClosed",
} as const satisfies Record<Pull["state"], string>;

/** A pull request's mark, by its state, toned by where it stands: merged, closed, failing or asked to change, or still on its way. */
export function PullGlyph({ pull, className }: { pull: Pull; className?: string }) {
  const stateTone =
    pull.state === "merged" ? tone.ok : pull.state === "closed" ? ink[3] : pull.checks === "failing" || pull.review === "changes" ? tone.bad : tone.other;
  return <Icon name={PULL_ICON[pull.state]} fallback="GitPullRequest" aria-hidden="true" className={cn(className, stateTone)} />;
}

/** Whether repo chips tell the user anything: only when the work spans more than one repo. */
export const spansRepos = (repos: readonly (string | null)[]) => new Set(repos.filter(Boolean)).size > 1;

export function RepoChip({ name }: { name: string }) {
  return <Chip>{name}</Chip>;
}

