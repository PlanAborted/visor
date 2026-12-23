// What the sheets of a task's pull requests say, slot by slot, from its record: the drafts to open, a pull request whose
// text differs from its draft, and a merge (app/asks/open.tsx, app/asks/merge.tsx). Each `key` names all that the
// user's tick covers: a tick given on one key never stands for another, so a new draft or a new commit takes it away.
import { runsNoCheck, shortCommit } from "../model/built.js";
import type { Differs, KeptDraft, Pull, Task } from "../model/index.js";
import { draftsEffect, draftsLeft, draftsPress, draftsToOpen, mergeable, pullsToUpdate } from "./asks.js";
import { isDeferredHold, pullName } from "./move.js";

const IN_WORDS = new Intl.ListFormat("en", { type: "conjunction" });
const listed = (names: readonly string[]): string => IN_WORDS.format(names);

/** The row the user ticks: the words before the target, the target, and what the act does there. */
export interface Target {
  key: string;
  label: string;
  name: string;
  detail: string;
}

/** Whether what the user ticked, held by its key, is still the target the sheet shows. */
export const isTicked = (held: string | null, target: Target | null): boolean => target !== null && held === target.key;

/** What a sheet's bar and its question say. With no target there is nothing to tick, and no press that acts on GitHub. */
export interface SheetWords {
  question: string;
  target: Target | null;
  follows: string;
}

/** What nobody checked of the drafts: each of their repos with no run of its project's check; null when each has one. */
export function draftsUnchecked(task: Task): string | null {
  const ran = new Set((task.built?.ran ?? []).filter((check) => !runsNoCheck(check.command)).map((check) => check.repo));
  const missing = draftsLeft(task).map((draft) => draft.repo).filter((repo) => !ran.has(repo));
  return missing.length === 0 ? null : `Not checked: no run of the project's check is on record for ${listed(missing)}.`;
}

/** The sheet that opens the drafts, or writes them on the pull requests already open. */
export function openWords(task: Task, openedStatus: string): SheetWords {
  const opens = draftsToOpen(task).map((draft) => draft.repo);
  const updates = pullsToUpdate(task);
  const reviewers = [...new Set(draftsLeft(task).flatMap((draft) => draft.reviewers))];
  const ticketMove = task.keys.length > 0 && openedStatus ? ` Then moves ${listed(task.keys)} to ${openedStatus}.` : "";
  const label = updates.length === 0 ? "Opens on" : opens.length === 0 ? "Updates" : "Opens or updates on";
  return {
    question: `${draftsPress(task)}?`,
    target: {
      key: JSON.stringify([task.pulls?.version, opens, updates.map((pull) => pull.url)]),
      label,
      name: listed([...opens, ...updates.map(pullName)]),
      detail: `On GitHub, under your name. ${reviewers.length > 0 ? `Asks ${listed(reviewers)} for review.` : "Asks nobody for review."}`,
    },
    follows: draftsEffect(task, ticketMove),
  };
}

/** One line under Before it merges: `unchecked` is what nobody confirmed, `unmet` what someone said is not so. */
export interface MergeClaim {
  state: "seen" | "unchecked" | "unmet";
  claim: string;
  proof: string | null;
}

/** Who approved the pull request and what its checks said. The open conversations are the sheet's to draw, as each is a link. */
export function mergeClaims(pull: Pull): MergeClaim[] {
  const claims: MergeClaim[] = [];
  if (pull.approvedBy.length > 0) claims.push({ state: "seen", claim: `${listed(pull.approvedBy)} approved it`, proof: null });
  // A read stored before the plugin kept the names says only that GitHub holds it approved.
  else if (pull.review === "approved") claims.push({ state: "seen", claim: "It is approved", proof: "The last read names no one." });
  // GitHub keeps each reviewer's latest review alone, so a comment after an approval hides it.
  else claims.push({ state: "unchecked", claim: "GitHub shows no approval", proof: null });
  if (pull.review === "waiting") claims.push({ state: "unchecked", claim: "GitHub still waits for a review", proof: null });
  if (pull.changesAsked) claims.push({ state: "unmet", claim: "A reviewer asked for changes", proof: "No commit came after it." });
  claims.push(
    pull.checks === "passing"
      ? { state: "seen", claim: "Every check passed", proof: pull.head ? `At commit ${shortCommit(pull.head)}` : null }
      : { state: "unchecked", claim: "No check ran", proof: null },
  );
  return claims;
}

/**
 * The pull request whose merge waits on the user now, or null: none while the session works, as it may still change the
 * commit, and none on a closed task or a deferred one, which ask nothing.
 */
export const mergeAsked = (task: Task, thread: { working: boolean; archived?: boolean }): Pull | null =>
  thread.working || thread.archived || isDeferredHold(task.hold) ? null : mergeable(task);

/**
 * The sheet that merges a pull request GitHub lets through (mergeRefusal gives no reason against it). A record that
 * lacks its branch or its commit names no target: the server merges only the commit the user saw.
 */
export function mergeWords(task: Task, pull: Pull, mergedStatus: string): SheetWords {
  const { base, head } = pull;
  if (base === null || head === null) return { question: `Merge ${pullName(pull)}?`, target: null, follows: "Its branch or its commit is not known yet: press Read GitHub again first." };
  const isLast = task.opened.filter((each) => each.state !== "merged").length === 1;
  const after =
    isLast && task.keys.length > 0 && mergedStatus
      ? ` It is the last one: ${listed(task.keys)} then moves to ${mergedStatus}, and the QA plan goes to it as a comment.`
      : "";
  const name = pull.number === null ? "Pull request" : `Pull request #${pull.number}`;
  return {
    question: `Merge ${pullName(pull)} into ${base}?`,
    target: {
      key: JSON.stringify([pull.url, base, head]),
      label: "Merges into",
      name: `${base} of ${pull.repo}`,
      detail: `${name}, at commit ${shortCommit(head)}`,
    },
    follows: `Squash-merges it on GitHub.${after}`,
  };
}

/**
 * The sheet that settles how a pull request differs from its draft. With no approved draft there is nothing to write on
 * GitHub: only Leave it as it is can answer, and it names no target.
 */
export function differsWords(pull: Pull, differs: Differs, draft: KeptDraft | null): SheetWords {
  const name = pullName(pull);
  if (!draft) return { question: `Leave ${name} as it is on GitHub?`, target: null, follows: "Nothing changes on GitHub." };
  const text = differs.title !== null || differs.body !== null;
  const asks = differs.reviewers.length > 0 ? ` Asks ${listed(differs.reviewers)} for review.` : "";
  return {
    question: text ? `Put the draft's title and text on ${name}?` : `Ask ${listed(differs.reviewers)} to review ${name}?`,
    target: {
      key: JSON.stringify([pull.url, differs, draft.title, draft.body, draft.reviewers]),
      label: "Changes",
      name,
      detail: `On GitHub, under your name.${asks}`,
    },
    follows: `Writes the draft's title and text over what GitHub holds now.`,
  };
}
