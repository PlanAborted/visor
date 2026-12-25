// What a task's open pull request waits on, in the words its page says it: who, since when, and where its checks stand.
// The reviewers are those its approved draft asked, as the read of GitHub names only who approved.
import type { Pull, SlackColleague, Task } from "../model/index.js";
import { approvedDraft, isLive } from "./asks.js";
import { pullName, pullWaitOf } from "./move.js";
import { nameOf } from "./people.js";

const NAMES = new Intl.ListFormat("en-GB", { type: "conjunction" });

export interface LandWait {
  /** Who it waits on: "Julia", or "GitHub" for its checks. */
  who: string;
  /** The wait in one sentence: "Julia reads the pull request". */
  question: string;
  /** The pull request, and what else is known of it. */
  why: string;
  pull: Pull;
}

const checksSaid: Record<Pull["checks"], string> = { passing: " The checks passed.", running: " The checks run.", failing: " Its checks fail.", none: "" };

/** A reviewer no draft names. */
export const A_REVIEWER = "the reviewer";

/** Who a review of this pull request waits on: those its draft asked who did not approve yet. */
export function reviewersOf(task: Pick<Task, "pulls">, pull: Pull, people: readonly SlackColleague[]): string {
  const asked = (approvedDraft(task, pull.repo)?.reviewers ?? []).filter((login) => !pull.approvedBy.includes(login));
  return asked.length > 0 ? NAMES.format(asked.map((login) => nameOf(people, login))) : A_REVIEWER;
}

/** What the first pull request that waits, waits on; null when none waits on its checks or on a review. */
export function landWaitOf(task: Pick<Task, "pulls" | "opened">, people: readonly SlackColleague[]): LandWait | null {
  const pull = task.opened.find((each) => ["checks", "review", "again"].includes(pullWaitOf(each) ?? ""));
  if (!pull) return null;
  if (pullWaitOf(pull) === "checks") return { who: "GitHub", question: "The checks run on GitHub", why: `${pullName(pull)}. Claude fixes what fails.`, pull };
  const who = reviewersOf(task, pull, people);
  const reads = who.includes(" and ") ? "read" : "reads";
  const again = pullWaitOf(pull) === "again" ? " again" : "";
  return { who, question: `${who[0]!.toUpperCase()}${who.slice(1)} ${reads} the pull request${again}`, why: `${pullName(pull)}.${checksSaid[pull.checks]}`, pull };
}

/** A pull request's row: its number and its title without the ticket and the type, then who has it, or how it ended. */
export function pullRowSaid(task: Pick<Task, "pulls">, pull: Pull, people: readonly SlackColleague[]): { name: string; about: string | null; state: string | null } {
  const about = approvedDraft(task, pull.repo)?.title.replace(/^(\[[^\]]*\]\s*)?(\w+(\([^)]*\))?!?:\s*)?/, "") ?? null;
  const wait = pullWaitOf(pull);
  const who = reviewersOf(task, pull, people);
  const state = !isLive(pull)
    ? null
    : wait === "review" || wait === "again"
      ? `${who[0]!.toUpperCase()}${who.slice(1)} ${who.includes(" and ") ? "have" : "has"} it.${checksSaid[pull.checks]}`
      : wait === "checks"
        ? "GitHub runs its checks."
        : null;
  return { name: pullName(pull), about, state };
}
