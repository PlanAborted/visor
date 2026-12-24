// What the sheets of a task's pull requests say, slot by slot, from its record: the drafts to open, a pull request whose
// text differs from its draft, and a merge (app/asks/open.tsx, app/asks/merge.tsx). Each `key` names all that the
// user's tick covers: a tick given on one key never stands for another, so a new draft or a new commit takes it away.
import { runsNoCheck, shortCommit } from "../model/built.js";
import { count, type Differs, type KeptDraft, type Pull, type Reply, type SlackColleague, type Task } from "../model/index.js";
import { nameOf } from "./people.js";
import { draftsLeft, draftsPress, opensNew, writesOver, draftsToOpen, mergeable, pullsToUpdate } from "./asks.js";
import { isDeferredHold, pullName } from "./move.js";
import { whenSaid } from "./time.js";

const IN_WORDS = new Intl.ListFormat("en-GB", { type: "conjunction" });
const listed = (names: readonly string[]): string => IN_WORDS.format(names);

/** Two things are "both", more are "all". */
const PAIR = 2;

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

/** What the project's check said of a draft's repo, or that nobody ran it. */
export function draftChecked(task: Pick<Task, "built">, draft: KeptDraft): { shown: string | null; gap: string | null } {
  const run = (task.built?.ran ?? []).filter((check) => check.repo === draft.repo && !runsNoCheck(check.command)).at(-1);
  const undone = draft.risk.reversible ? [] : [`A revert does not undo it. ${draft.risk.undo}`];
  const gap = [...(run ? (run.exit === 0 ? [] : ["The project's check failed."]) : ["The project's check was not run."]), ...undone];
  return { shown: run?.exit === 0 ? "The project's check passed." : null, gap: gap.length > 0 ? gap.join(" ") : null };
}

/** Why the drafts wait now: who accepted the work, whether its checks passed, and that nobody sees it yet. */
export function openWhy(task: Task, acceptedAt: number | null, now: number): string {
  const { built } = task;
  const passed = draftsLeft(task).every((draft) => draftChecked(task, draft).shown !== null) && (built?.body?.checks ?? []).every((check) => check.passed);
  const who = built?.status !== "approved" ? null : built.by === "chief" ? "The chief accepted the work for you" : built.by === "plugin" ? null : `You accepted the work${acceptedAt === null ? "" : ` ${whenSaid(acceptedAt, now)}`}`;
  const accepted = who === null ? (passed ? "Every check passed." : null) : passed ? `${who}, and every check passed.` : `${who}.`;
  const over = writesOver(task);
  return [accepted, task.opened.length === 0 ? "Nothing is on GitHub yet." : null, over === null ? null : `${over}.`].filter((each) => each !== null).join(" ");
}

/** Who is asked to review each draft: in one sentence when it is the same people for all, else repo by repo. */
function reviewSaid(drafts: readonly KeptDraft[], people: readonly SlackColleague[]): string {
  const said = (logins: readonly string[], what: string) => (logins.length === 0 ? `Nobody is asked to review ${what}.` : `${listed(logins.map((login) => nameOf(people, login)))} ${logins.length === 1 ? "reviews" : "review"} ${what}.`);
  const setOf = (draft: KeptDraft) => JSON.stringify([...draft.reviewers].sort());
  const same = new Set(drafts.map(setOf)).size <= 1;
  if (!same) return drafts.map((draft) => said(draft.reviewers, draft.repo)).join(" ");
  const logins = drafts[0]?.reviewers ?? [];
  return logins.length === 0 ? "Nobody is asked to review." : said(logins, drafts.length === 1 ? "it" : drafts.length === PAIR ? "both" : "them all");
}

/** The sheet that opens the drafts, or writes them on the pull requests already open. */
export function openWords(task: Task, openedStatus: string, name: string, people: readonly SlackColleague[]): SheetWords {
  const opens = draftsToOpen(task).map((draft) => draft.repo);
  const updates = pullsToUpdate(task);
  const ticketMove = task.keys.length > 0 && openedStatus ? `${listed(task.keys)} ${task.keys.length === 1 ? "moves" : "move"} to ${openedStatus}.` : "";
  const label = updates.length === 0 ? "Opens on" : opens.length === 0 ? "Updates" : "Opens or updates on";
  return {
    question: `${draftsPress(task)} for ${name}?`,
    target: {
      key: JSON.stringify([task.pulls?.version, opens, updates.map((pull) => pull.url)]),
      label,
      name: listed([...opens, ...updates.map(pullName)]),
      detail: `On GitHub, under your name. ${reviewSaid(draftsLeft(task), people)}`,
    },
    // What it writes over stands under the question (openWhy): the bar keeps its room for the decision on a phone.
    follows: opensNew(task, ticketMove) ?? "It changes at once, in your name.",
  };
}

/** One line under Before it merges: `unchecked` is what nobody confirmed, `unmet` what someone said is not so. */
export interface MergeClaim {
  state: "seen" | "unchecked" | "unmet";
  claim: string;
  proof: string | null;
}

/** What the review's remarks came to: "After 2 remarks, both fixed." Null when the record holds none. */
function remarksSaid(replies: readonly Reply[]): string | null {
  if (replies.length === 0) return null;
  const fixed = replies.filter((reply) => reply.change !== null).length;
  const all = replies.length === 1 ? "fixed" : replies.length === PAIR ? "both fixed" : "all fixed";
  return `After ${count(replies.length, "remark")}, ${fixed === replies.length ? all : `${fixed} fixed in the code`}.`;
}

/** The replies the task posted on this pull request's review, but those the user left out: its remarks, each with what became of it. */
export const remarksOf = (task: Pick<Task, "replies">, pull: Pick<Pull, "repo">): Reply[] =>
  task.replies?.status === "approved" && task.replies.body.repo === pull.repo ? task.replies.body.replies.filter((_, index) => task.replies?.kept?.[index] !== false) : [];

/** Why the merge is asked now: what the work is for, who approved it, and whether anything else holds it. */
export function mergeWhy(task: Pick<Task, "intent">, pull: Pull, people: readonly SlackColleague[]): string {
  const approved = pull.approvedBy.length > 0 ? `${listed(pull.approvedBy.map((login) => nameOf(people, login)))} approved it` : null;
  const free = pull.comments.length === 0 && pull.review !== "waiting" && !pull.changesAsked;
  const held = free ? (approved ? `${approved}, and nothing else holds it.` : null) : approved ? `${approved}.` : null;
  return [task.intent, held].filter((each) => each !== null).join(" ");
}

/** Who approved the pull request and what its checks said. The open conversations are the sheet's to draw, as each is a link. */
export function mergeClaims(pull: Pull, replies: readonly Reply[], people: readonly SlackColleague[]): MergeClaim[] {
  const claims: MergeClaim[] = [];
  const approvers = listed(pull.approvedBy.map((login) => nameOf(people, login)));
  if (pull.approvedBy.length > 0) claims.push({ state: "seen", claim: `${approvers} approved it`, proof: remarksSaid(replies) });
  // A read stored before the plugin kept the names says only that GitHub holds it approved.
  else if (pull.review === "approved") claims.push({ state: "seen", claim: "It is approved", proof: "The last read names no one." });
  // GitHub keeps each reviewer's latest review alone, so a comment after an approval hides it.
  else claims.push({ state: "unchecked", claim: "GitHub shows no approval", proof: null });
  if (pull.review === "waiting") claims.push({ state: "unchecked", claim: "GitHub still waits for a review", proof: null });
  if (pull.changesAsked) claims.push({ state: "unmet", claim: "A reviewer asked for changes", proof: "No commit came after it." });
  claims.push(
    pull.checks === "passing"
      ? { state: "seen", claim: "Every check passed", proof: pull.head ? `On the last commit, ${shortCommit(pull.head)}.` : null }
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
export function mergeWords(task: Task, pull: Pull, mergedStatus: string, work: string): SheetWords {
  const { base, head } = pull;
  if (base === null || head === null) return { question: `Merge ${work}?`, target: null, follows: "Its branch or its commit is not known yet: read GitHub again first." };
  const isLast = task.opened.filter((each) => each.state !== "merged").length === 1;
  const after =
    isLast && task.keys.length > 0 && mergedStatus
      ? ` ${listed(task.keys)} ${task.keys.length === 1 ? "moves" : "move"} to ${mergedStatus}, with the QA plan as a comment.`
      : "";
  const name = pull.number === null ? "Pull request" : `Pull request #${pull.number}`;
  return {
    question: `Merge ${work} into ${base}?`,
    target: {
      key: JSON.stringify([pull.url, base, head]),
      label: "Merges into",
      name: `${base} of ${pull.repo}`,
      detail: `${name}, at commit ${shortCommit(head)}.`,
    },
    follows: `It is squashed into one commit.${after}`,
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
