// Reading the interview that finds a task's intent: which question the user sees next, whether the
// intent is agreed, and whether the task may be sized or edit a repo. The interview's writes are the
// intent domain's (domains/intent/rules.ts); these reads serve every domain and the app.
import type { Branch, Interview, Task, Understanding } from "../model/index.js";

export const open = (branch: Branch) => branch.state === "open";
export const list = (ids: readonly string[]) => ids.join(", ");

/** The open branches whose every prerequisite is resolved (answered, settled or dropped): what can be asked, or found, now, in the order mapped. */
export function frontierOf(interview: Pick<Interview, "branches">): Branch[] {
  const waiting = new Set(interview.branches.filter(open).map((branch) => branch.id));
  return interview.branches.filter((branch) => open(branch) && !branch.dependsOn.some((id) => waiting.has(id)));
}

/**
 * The decisions the user can answer now, in the order the session mapped them. A question that rests on an answer
 * Claude has not read yet is not one of them: it is checkingOf's until Claude keeps or rewrites it, and the user
 * answers on meanwhile.
 */
export function readyOf(interview: Pick<Interview, "branches">): Branch[] {
  return frontierOf(interview).filter((branch) => branch.whose === "user" && !takeIsStale(interview, branch));
}

/** The questions Claude checks against an answer it has not read yet (takeIsStale): off, after the others, until Claude keeps or rewrites each. */
export function checkingOf(interview: Pick<Interview, "branches">): Branch[] {
  return frontierOf(interview).filter((branch) => branch.whose === "user" && takeIsStale(interview, branch));
}

/** The question the pane shows: the first one the user can answer now. */
export function currentOf(interview: Interview | null | undefined): Branch | null {
  return interview ? (readyOf(interview)[0] ?? null) : null;
}

/**
 * A take is written on the session's own takes upstream. It goes stale when a
 * prerequisite was settled after it some other way: the user answered in their
 * own words, or a fact was found. A yes to the upstream take is what the take
 * assumed, so it stays. The session then rewrites the take, or keeps it.
 */
export function takeIsStale(interview: Pick<Interview, "branches">, branch: Branch): boolean {
  return branch.dependsOn.some((id) => {
    const need = interview.branches.find((each) => each.id === id);
    if (need?.settledAt == null || need.settledAt <= (branch.takeAt ?? branch.at)) return false;
    return !(need.state === "answered" && need.answer === need.take);
  });
}

/** What a question rests on: the answered and settled branches it depends on. */
export function restsOn(interview: Interview, branch: Branch): Branch[] {
  return branch.dependsOn.flatMap((id) => interview.branches.filter((each) => each.id === id && (each.state === "answered" || each.state === "settled")));
}

/** Where an interview stands, as the pane counts it: decisions answered, ready now, and waiting on answers or facts. */
export function interviewCounts(interview: Interview): { answered: number; ready: number; waiting: number } {
  const theirs = interview.branches.filter((branch) => branch.whose === "user");
  const ready = readyOf(interview).length;
  return {
    answered: theirs.filter((branch) => branch.state === "answered").length,
    ready,
    waiting: theirs.filter(open).length - ready,
  };
}

/** The understanding, when it was written against the ask and the tree as they stand and no branch is open. */
export function statedOf(interview: Interview | null | undefined): Understanding | null {
  if (!interview?.understanding || interview.statedAt === null || interview.statedAt < interview.changedAt) return null;
  return interview.branches.some(open) ? null : interview.understanding;
}

/**
 * A task's headline: the purpose of the understanding that stands, else the task's intent, else the ask in the
 * user's own words (fromAsk), else none.
 */
export function goalOf(task: Pick<Task, "intent" | "interview">): { text: string; fromAsk: boolean } | null {
  const text = statedOf(task.interview)?.purpose ?? task.intent;
  if (text) return { text, fromAsk: false };
  return task.interview?.ask ? { text: task.interview.ask, fromAsk: true } : null;
}

/** Whether the interview runs: it has questions, and the user has not agreed the intent yet. */
export function interviewRuns(interview: Interview | null | undefined): interview is Interview {
  return Boolean(interview && interview.branches.length > 0 && !isAgreed(interview));
}

/** Whether the user agreed the understanding that stands. A yes to an older one agrees nothing. */
export function isAgreed(interview: Interview | null | undefined): boolean {
  if (!interview || !statedOf(interview) || !interview.agreed || interview.statedAt === null) return false;
  return interview.agreed.at >= interview.statedAt;
}

/** How the user judges the work done, once they agreed the intent: the lines a plan's steps serve and a Built report answers. */
export function doneLines(task: Pick<Task, "interview"> | null): string[] {
  return task && isAgreed(task.interview) ? (task.interview?.understanding?.done ?? []) : [];
}

/** The lines a Built report proves: the done-when lines the user agreed, else the task's intent as its one line. */
export function provenLines(task: Pick<Task, "interview" | "intent"> | null): string[] {
  if (!task) return [];
  if (isAgreed(task.interview)) return doneLines(task);
  return task.intent ? [task.intent] : [];
}

/** Whether a stated understanding waits on the user's yes. */
export function awaitsAgreement(interview: Interview | null | undefined): boolean {
  return Boolean(statedOf(interview) && !isAgreed(interview));
}

// ── The gate, and what the session hears ─────────────────────────────────

/** Why a task cannot be sized yet, or null when its intent is found. A task sized before interviews keeps going. */
export function sizingRefusal(task: Task | null): string | null {
  const interview = task?.interview ?? null;
  if (!interview) {
    if (task && (task.plan !== null || task.steps.length > 0)) return null;
    return "Record the intent first with visor_intent: the ask word for word, taken as stated when two careful readers would build the same thing, or else its branches (the run-task skill's stages/intent.md).";
  }
  const openNow = interview.branches.filter(open).map((branch) => branch.id);
  if (openNow.length > 0) return `The intent is not found yet: ${openNow.length === 1 ? "branch" : "branches"} ${list(openNow)} still open.`;
  if (interview.branches.length === 0) {
    return interview.asStated ? null : "The ask is recorded, and nothing says how it reads: map the branches that make it unclear, or record it as stated, with visor_intent.";
  }
  if (isAgreed(interview)) return null;
  return statedOf(interview)
    ? "The user did not agree the intent yet: the Intent tab shows it to them."
    : "No question is open: write the intent back with visor_intent's understanding, as it stands after the last answer.";
}

/**
 * Why a change task's session may not edit a repo yet, or null when it may: it edits once its
 * intent is found and its steps are in force, and never while a changed ask is grilled again.
 */
export function editRefusal(task: Task): string | null {
  const unsized = sizingRefusal(task);
  if (unsized) return `This change task edits no repo until its intent is found. ${unsized} Notes go under $BB_THREAD_STORAGE or the temp folder.`;
  if (task.steps.length === 0) {
    return task.plan?.status === "waiting"
      ? "This change task edits no repo until the user approves its plan in the Build tab."
      : "This change task edits no repo until it is sized: record its plan with visor_propose_plan.";
  }
  return null;
}

/** What the session does next, said after each call so the record drives the interview. */
export function nextOf(interview: Interview): string {
  if (interview.branches.length === 0) {
    return interview.asStated ? "The ask is taken as stated. Size the task." : "Map the branches, or record the ask as stated.";
  }
  if (isAgreed(interview)) return "The intent is agreed. Size the task with visor_propose_plan.";
  const facts = frontierOf(interview).filter((branch) => branch.whose === "session").map((branch) => branch.id);
  const find = facts.length > 0 ? ` Find with a sub-agent, and settle: ${list(facts)}.` : "";
  const stale = checkingOf(interview).map((branch) => branch.id);
  const rewrite = stale.length > 0 ? ` The take of ${list(stale)} was written before the answers given since: map each again with a new take, or keep it as it is.` : "";
  if (interview.branches.some(open)) {
    const ready = readyOf(interview).length;
    return `${ready} ${ready === 1 ? "question is" : "questions are"} ready in the Intent tab, where the user answers them one after the other; each answer reaches you as a notice.${rewrite}${find} Keep the rest of the tree right as answers come in, and write the understanding again after the last answer. Write no question in the thread, and end your turn with one short line.`;
  }
  if (statedOf(interview)) return "The intent stands in the Intent tab, waiting for the user's yes. End your turn with one short line.";
  return "No question is open. Write the intent back now: understanding (purpose, how they judge it done, what they do not want, who else it touches).";
}
