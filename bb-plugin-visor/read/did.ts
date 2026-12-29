// What became of an ask once the user pressed: what they decided, read from the task itself, in the words its sheet
// says it in, and when Claude took it up. The sheet stays as it was pressed (app/AskedSheet.tsx) until the user goes on.
import { INTENT_ITEM, itemKey, parseItem, type Branch, type DecisionRecord, type Now, type RecordKind, type Task, TurnState } from "../model/index.js";
import { mergeable, type AskKind } from "./asks.js";
import { saidOf, waitingRound } from "./brainstorm.js";
import { goFollows, questionFollows } from "./follows.js";
import { waitingDecisions } from "./held.js";
import { AGREED_BY_CHIEF, awaitsAgreement, currentOf } from "./interview.js";
import { GO_LABEL, intentYes, planFollows } from "./presses.js";
import { acceptFollows } from "./report.js";
import { picksOf } from "./sheets.js";
import { pressedOn, setsOff } from "./takeback.js";

/** The key the decision record gives what an ask of this kind asks now; `decision` names one of several commands. Null when it asks nothing the record keeps. */
export function askedItem(task: Task, kind: AskKind, decision?: string): string | null {
  const versioned = (of: "plan" | "built" | "answer" | "pulls" | "replies" | "outgoing") => (task[of]?.status === "waiting" ? itemKey(of, task[of].version) : null);
  switch (kind) {
    case "question":
    case "go": {
      const asked = waitingDecisions(task).find((each) => (decision ? each.id === decision : (each.command !== null) === (kind === "go")));
      return asked ? itemKey("question", asked.id) : null;
    }
    case "react": {
      const waits = waitingRound(task.interview);
      return waits && itemKey("round", waits.round.shownAt);
    }
    case "answer": {
      if (awaitsAgreement(task.interview)) return INTENT_ITEM;
      const branch = currentOf(task.interview);
      return branch ? itemKey("branch", branch.id) : null;
    }
    case "agree":
      return versioned("answer");
    case "open":
      return versioned("pulls");
    case "post":
      return versioned("replies");
    case "send":
      return versioned("outgoing");
    case "merge": {
      const pull = mergeable(task);
      return pull ? itemKey("pulls", pull.url) : null;
    }
    default:
      return versioned(kind);
  }
}

/** How the press stands: yes, a change asked of Claude, or an end with nothing more to come. */
export const Pressed = { yes: "yes", back: "back", no: "no" } as const;
export type Pressed = (typeof Pressed)[keyof typeof Pressed];

export interface Did {
  how: Pressed;
  /** The word the question ends with once it is decided: "Not yet."; null where the option picked, or the user's own words, say it. */
  answer: string | null;
  /** The user's own words, under the question; null when they gave none. */
  words: { label: string; text: string } | null;
  /** The press in the past: "Sent back". */
  verb: string;
  follows: string;
  kind: RecordKind;
  /** What was chosen, as the record of an interview's answer holds it. */
  choice: string;
  /** The option a question was answered with, by its place, wherever the user pressed it; null for their own words alone. */
  pick?: number | null;
}

/** An answer to a question: its option's own row shows a pick, and the user's words stand under the question. */
function answered(pick: number | null, words: string | null): Pick<Did, "answer" | "words" | "pick"> {
  return { answer: null, words: words === null ? null : { label: pick === null ? "You answered" : "You added", text: words }, pick };
}

/** The pick an interview's answer holds, and the details that came with it (read/presses.ts, answerWords). */
function answeredBranch(branch: Branch, answer: string): ReturnType<typeof answered> {
  const picks = picksOf(branch);
  const whole = picks.findIndex((pick) => pick.answer === answer || (pick.words === null && branch.take === answer));
  if (whole >= 0) return answered(whole, null);
  const detailed = picks.findIndex((pick) => answer.startsWith(`${pick.answer}\n`));
  return detailed >= 0 ? answered(detailed, answer.slice(picks[detailed]!.answer.length + 1)) : answered(null, answer);
}

const NOT_YET = "Not yet.";
const RETURNS = "It returns here once it is changed.";
const YES = { how: Pressed.yes, answer: "Yes.", words: null, choice: "" } as const;
const back = (note: string | null) => ({ how: Pressed.back, answer: NOT_YET, words: note ? { label: "You asked", text: note } : null, verb: "Sent back", follows: RETURNS, choice: "" }) as const;

/** The longest word a question of each kind can end with once it is decided, whose room it holds while it waits; null for a kind that takes none. */
const LONGEST_WORD: Record<AskKind, string | null> = { question: null, react: null, answer: null, agree: null, go: YES.answer, merge: YES.answer, plan: NOT_YET, built: NOT_YET, open: NOT_YET, post: NOT_YET, send: NOT_YET };
export const wordAhead = (kind: AskKind): string | null => LONGEST_WORD[kind];

/** What the user decided on an item, as the task holds it now; null while it waits, and where Claude or the chief ended it. */
export function didOf(task: Task, item: string): Did | null {
  const { kind, id } = parseItem(item);
  switch (kind) {
    case "question": {
      const decision = task.decisions.find((each) => each.id === id);
      if (decision?.status !== "answered" || decision.answeredBy !== "user") return null;
      const option = decision.choice === null ? null : (decision.options[decision.choice]?.label ?? null);
      if (decision.command !== null) {
        return option === GO_LABEL
          ? { ...YES, verb: "Started", follows: goFollows(task, decision), kind: "question" }
          : { how: Pressed.no, answer: "No.", words: decision.note ? { label: "You said", text: decision.note } : null, verb: "Declined", follows: "The command does not run.", kind: "question", choice: "" };
      }
      return { how: Pressed.yes, ...answered(decision.choice, decision.note), verb: "Answered", follows: questionFollows(task, decision), kind: "question", choice: option ?? decision.note ?? "" };
    }
    case "branch": {
      const branch = task.interview?.branches.find((each) => each.id === id);
      if (branch?.state !== "answered" || branch.answeredBy !== "user" || branch.answer === null) return null;
      return { how: Pressed.yes, ...answeredBranch(branch, branch.answer), verb: "Answered", follows: "Claude asks the next question here, or writes back what you want.", kind: "intent", choice: branch.answer };
    }
    case "round": {
      const round = task.interview?.brainstorm?.rounds.find((each) => String(each.shownAt) === id);
      if (!round || round.reactedAt === null) return null;
      if (round.agreed) return { ...YES, answer: null, verb: "Agreed", follows: intentYes(task.kind).follows, kind: "intent" };
      const said = saidOf(round);
      return { how: Pressed.yes, answer: null, words: { label: "You said", text: said }, verb: "Sent", follows: "Claude draws the next round from it.", kind: "intent", choice: said };
    }
    case INTENT_ITEM:
      if (!task.interview?.agreed || task.interview.agreed.quote === AGREED_BY_CHIEF) return null;
      return { ...YES, answer: null, verb: "Agreed", follows: intentYes(task.kind).follows, kind: "intent" };
    case "plan": {
      const { plan } = task;
      if (!plan || String(plan.version) !== id || plan.by !== "user") return null;
      if (plan.status === "sent-back") return { ...back(plan.note), kind: "plan" };
      return plan.status === "approved" ? { ...YES, verb: "Approved", follows: planFollows(plan.body, task.steps), kind: "plan" } : null;
    }
    case "built": {
      const { built } = task;
      if (!built || String(built.version) !== id || built.by !== "user") return null;
      if (built.status === "sent-back") return { ...back(built.note), kind: "built" };
      return built.status === "approved" ? { ...YES, verb: "Accepted", follows: `${acceptFollows(task.landing)}.`, kind: "built" } : null;
    }
    case "answer": {
      // The press that builds the answer makes the task a change task, which keeps the answer as the one it replaced.
      if (task.replaced && String(task.replaced.answer.version) === id) return { ...YES, answer: null, verb: "Sent to be built", follows: "Claude plans it and starts.", kind: "answer" };
      const { answer } = task;
      if (!answer || String(answer.version) !== id) return null;
      if (answer.status === "sent-back") return { ...back(answer.note), answer: null, verb: "Sent", follows: "Claude answers again here.", kind: "answer" };
      return answer.status === "approved" ? { ...YES, answer: null, verb: "Ended", follows: "The answer stays readable under Done.", kind: "answer" } : null;
    }
    case "pulls": {
      const merged = task.opened.find((each) => each.url === id);
      if (merged) return merged.state === "merged" ? { ...YES, verb: "Merged", follows: `It is on ${merged.base ?? "main"} now.`, kind: "pulls" } : null;
      const { pulls } = task;
      if (!pulls || String(pulls.version) !== id) return null;
      if (pulls.status === "sent-back") return { ...back(pulls.note), kind: "pulls" };
      return pulls.status === "approved" ? { ...YES, verb: "Opened", follows: "The review comes next.", kind: "pulls" } : null;
    }
    case "replies": {
      const { replies } = task;
      if (!replies || String(replies.version) !== id) return null;
      if (replies.status === "sent-back") return { ...back(replies.note), kind: "replies" };
      return replies.status === "approved" ? { ...YES, verb: "Posted", follows: "The reviewers see it now.", kind: "replies" } : null;
    }
    case "outgoing": {
      const { outgoing } = task;
      if (!outgoing || String(outgoing.version) !== id) return null;
      if (outgoing.status === "sent-back") return { ...back(outgoing.note), kind: "outgoing" };
      if (outgoing.status === "dropped") return { how: Pressed.no, answer: "No.", words: null, verb: "Dropped", follows: "Nothing was sent.", kind: "outgoing", choice: "" };
      return outgoing.status === "approved" ? { ...YES, verb: "Sent", follows: "An answer comes to you in Messages.", kind: "outgoing" } : null;
    }
    default:
      return null;
  }
}

/** The record of the press: null until it is kept. An item can be decided again once it was taken back, so one that was is not it. */
export const recordOfPress = (records: readonly DecisionRecord[], threadId: string, item: string): DecisionRecord | null =>
  pressedOn(records.filter((each) => !each.overruled), threadId, item, 0);

/** Whether the press can be taken back, as the task stands: known before its record is kept, so the press that takes it back is there at once. */
export function takesBack(task: Task, item: string, did: Did): boolean {
  const { id } = parseItem(item);
  const reversible = task.decisions.find((each) => each.id === id)?.reversible ?? null;
  return setsOff(task, { kind: did.kind, item, by: "user", choice: did.choice, reversible }) === null;
}

/** When Claude was first seen at work after the press: its first line or act since. Null while nothing shows that it read it. */
export function readAt(now: Now | null, pressedAt: number): { at: number; works: boolean } | null {
  if (!now) return null;
  const seen = [now.doing?.since, now.said?.at, ...now.jobs.map((job) => job.since), ...now.earlier.map((line) => line.at)].filter((at) => at !== undefined && at > pressedAt);
  return seen.length === 0 ? null : { at: Math.min(...(seen as number[])), works: now.turn === TurnState.running };
}
