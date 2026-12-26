// What asks the user, as one closed list (research/workflow-redesign.md, the
// fourth line of the design): a heavy plan, the one-way acts, a question
// that is theirs, and an answer task's answer. Everything else proceeds, then presents. One entry per ask
// kind: an iteration of what asks the user is one edit here, with one test.
import { count, itemKey, WaitsOn, type Branch, type Built, type DecidedKind, type KeptDraft, type Plan, type PlanArtifact, type Pull, type Swarm, type Task, type TierLevel } from "../model/index.js";
import { heldBy, isHeld, questionHoldRefusal } from "./held.js";
import { brainstormRuns, waitingRound } from "./brainstorm.js";
import { awaitsAgreement, currentOf, interviewRuns } from "./interview.js";
import { awaitsMerge, textDiffers } from "./merge.js";

export type AskKind = "question" | "go" | "react" | "answer" | "plan" | "built" | "agree" | "open" | "post" | "send" | "merge";

/** A one-way act's presses: the first arms it, the second sends it (WORKFLOW.md, What leaves the laptop). */
const TWO_PRESSES = 2;

export interface AskEntry {
  kind: AskKind;
  /** The line of the closed list it falls under. */
  is: "a question of yours" | "a heavy plan" | "a one-way act" | "an answer of yours";
  /** The pane it is taken in. */
  pane: "intent" | "task" | "plan" | "built" | "answer" | "pulls";
  /** The most presses it takes: two when it can act in the user's name on the text shown, or a revert does not undo it. */
  presses: 1 | 2;
  /**
   * Whether the chief takes it in the user's place while their Automatic switch is On. Of the
   * one-way acts, only the Accept that lands on main is the chief's then, as the user let it be;
   * a Go, an open, a post, a push, a merge and an answer task's answer stay theirs either way, and
   * so does a question a revert does not undo (chiefMayNot in chief.ts).
   */
  automatic: boolean;
  /**
   * Whether it shows while the session works: an act on what the session may still change waits until it rests, and
   * so does a plan, a report or an intent it may be replacing.
   */
  whileWorking: boolean;
  /** What the move asks of the user: a decision, an answer in their own words, or an act of their own. */
  act: "decide" | "answer" | "do";
  /** The move's text while it waits on the user, or null when it does not; working says the session works now. */
  waits(task: Task, working?: boolean): string | null;
}

const waitingQuestions = (task: Task, go: boolean) =>
  task.decisions.filter((decision) => decision.status === "waiting" && (decision.command !== null) === go);
/** Whether a pull request is still open, as a draft or for review: not merged, not closed. */
export const isLive = (pull: Pick<Pull, "state">): boolean => pull.state === "open" || pull.state === "draft";
type Drafted = Pick<Task, "pulls" | "opened">;
/** The drafts but those the user left out. */
export const draftsOf = (task: Pick<Task, "pulls">): KeptDraft[] => (task.pulls ? task.pulls.body.pulls.filter((draft) => !task.pulls!.left.includes(draft.repo)) : []);
/** The task as it stands once the drafts of these repos are left out too. */
export const leavingOut = <T extends Drafted>(task: T, repos: readonly string[]): T =>
  task.pulls && repos.length > 0 ? { ...task, pulls: { ...task.pulls, left: [...new Set([...task.pulls.left, ...repos])] } } : task;
/** The approved draft of a repo's pull request, which its Update writes and GitHub is compared with, or null for one the user left out: a newer one the user did not approve yet has its own press. */
export const approvedDraft = (task: Pick<Task, "pulls">, repo: string): KeptDraft | null =>
  (task.pulls?.status === "approved" && draftsOf(task).find((draft) => draft.repo === repo)) || null;
/** The drafts whose repo has no pull request yet: approving them opens one. */
export const draftsToOpen = (task: Drafted): KeptDraft[] => draftsOf(task).filter((draft) => !task.opened.some((pull) => pull.repo === draft.repo));
/** The pull requests still open whose repo has a newer draft the user did not approve yet: approving it writes the draft on them. */
export function pullsToUpdate(task: Drafted): Pull[] {
  if (!task.pulls || task.pulls.status === "approved") return [];
  const { version } = task.pulls;
  return task.opened.filter((pull) => isLive(pull) && pull.draftVersion !== version && draftsOf(task).some((draft) => draft.repo === pull.repo));
}
/** The drafts still to approve: a draft leaves the pane once a pull request holds it. */
export function draftsLeft(task: Drafted): KeptDraft[] {
  const left = new Set([...draftsToOpen(task), ...pullsToUpdate(task)].map((each) => each.repo));
  return draftsOf(task).filter((draft) => left.has(draft.repo));
}
/** What approving the drafts does, as its press says it: it opens a pull request, writes a new draft on an open one, or both. */
export function draftsPress(task: Drafted): string {
  const opens = draftsToOpen(task).length;
  const updates = pullsToUpdate(task).length;
  if (opens > 0 && updates > 0) return `Open ${opens} and update ${count(updates, "pull request")}`;
  const n = updates || opens;
  return `${updates > 0 ? "Update" : "Open"} ${n === 1 ? "the pull request" : `${n} pull requests`}`;
}

/** What an update does to the pull requests that are open, which others may have added to; null when the drafts only open new ones. */
export function writesOver(task: Drafted): string | null {
  const updates = pullsToUpdate(task).length;
  if (updates === 0) return null;
  return `Writes the new ${updates === 1 ? "draft over the open pull request's" : "drafts over the open pull requests'"} title and body, what others added there included, and asks for review`;
}
/** What follows a press that opens a pull request: its ticket moves, or its branch is pushed; null when the drafts only update. */
export function opensNew(task: Drafted, ticketMove: string): string | null {
  const opens = draftsToOpen(task).length;
  return opens === 0 ? null : `${ticketMove || `${opens === 1 ? "The branch is" : "Each branch is"} pushed.`} You merge later.`;
}
/** What the press on the drafts does on GitHub. */
export function draftsEffect(task: Drafted, ticketMove: string): string {
  const [opens, write] = [opensNew(task, ticketMove), writesOver(task)];
  if (opens === null) return `${write}, in your name.`;
  return write === null ? opens : `${opens} ${write}.`;
}

export const livePulls = (task: Pick<Task, "opened">): Pull[] => task.opened.filter(isLive);
/** How many of a pull request's unresolved review conversations wait on the user's word: someone else spoke last. */
export const commentsOnYou = (pull: Pick<Pull, "comments">): number => pull.comments.filter((thread) => thread.waitsOn === WaitsOn.user).length;

/** A pull request the On you asks the user to merge: one that awaitsMerge, with nothing failing, commented, conflicting, asked to change or left for the plugin to push on any of the task's. */
export function mergeable(task: Task): Pull | null {
  const live = livePulls(task);
  if (live.some((pull) => pull.checks === "failing" || commentsOnYou(pull) > 0 || pull.conflict || pull.changesAsked || pull.push)) return null;
  return live.find(awaitsMerge) ?? null;
}

/** The interview's moves on the user: its question, and the intent written back for their yes. */
export const answerMove = (question: string) => `Answer: ${question}`;
/** The move of one go card: each waits in On you as its own item (queueOf). */
export const goMove = (question: string) => `Go or no: ${question}`;
export const AGREE_MOVE = "Agree or correct the intent";
/** The move of a post that holds no reply, only a correction of the pull request's description. */
export const CORRECT_MOVE = "Post or send back the correction of the PR description";
/** The move of a drafted message: its own view, which its row in the task's list opens, and the task's Messages tab take it. */
export const SEND_MOVE = "Send or drop the message";
/** The On you item of an interview question, by its version: a rewritten question is a new item. */
export const answerKey = (branch: Pick<Branch, "question" | "plain" | "at">) => itemKey("move", `${answerMove(branch.plain ?? branch.question)}@${branch.at}`);
/** The On you item of the intent written back, by its version: an intent stated again is a new item. */
export const agreeKey = (statedAt: number | null) => itemKey("move", `${AGREE_MOVE}@${statedAt}`);
/** The move of a round of scenes that waits: the user reacts to all of it at once. */
export const reactMove = (number: number) => `React to round ${number}`;
/** The On you item of a round, by when it was shown: a round drawn again is a new item. */
export const reactKey = (shownAt: number) => itemKey("round", shownAt);
/** The items of a task that its session can write again under the same name: each interview question, the intent written back, the plan and the report, by the version read now. */
export const versionsOf = ({ interview, plan, built }: Pick<Task, "interview" | "plan" | "built">): string[] => [
  ...(interview ? [...interview.branches.map(answerKey), agreeKey(interview.statedAt), ...(interview.brainstorm?.rounds ?? []).map((round) => reactKey(round.shownAt))] : []),
  ...(plan ? [itemKey("plan", plan.version)] : []),
  ...(built ? [itemKey("built", built.version)] : []),
];

export const ASK_LIST: readonly AskEntry[] = [
  {
    kind: "question",
    automatic: true,
    is: "a question of yours",
    pane: "task",
    presses: TWO_PRESSES,
    whileWorking: true,
    act: "decide",
    waits: (task) => {
      const open = waitingQuestions(task, false);
      return open.length === 0 ? null : open.length === 1 ? `Decide: ${open[0]?.plain ?? open[0]?.question}` : `Decide ${open.length} questions`;
    },
  },
  {
    // A command on a real system: the hook runs it once after the Go.
    kind: "go",
    automatic: false,
    is: "a one-way act",
    pane: "task",
    presses: TWO_PRESSES,
    whileWorking: true,
    act: "decide",
    waits: (task) => {
      const open = waitingQuestions(task, true);
      return open.length === 0 ? null : open.length === 1 ? goMove(open[0]?.question ?? "") : `Go or no on ${open.length} commands`;
    },
  },
  {
    // A round of scenes: what the user likes is theirs to say, so the chief never takes it. It leaves their list while
    // the session works, as a message they typed in the thread can be their reaction, which the session is recording.
    kind: "react",
    automatic: false,
    is: "a question of yours",
    pane: "intent",
    presses: 1,
    whileWorking: false,
    act: "answer",
    waits: (task) => {
      const waits = brainstormRuns(task.interview) ? waitingRound(task.interview) : null;
      return waits && reactMove(waits.number);
    },
  },
  {
    // What the user means: the interview's next question, or the intent written back for their yes.
    kind: "answer",
    automatic: true,
    is: "a question of yours",
    pane: "intent",
    presses: 1,
    whileWorking: true,
    act: "answer",
    // The interview's question shows while the session works; the intent written back waits until it rests, as the
    // session may be writing it again.
    waits: (task, working = false) => {
      const interview = task.interview;
      if (!interviewRuns(interview)) return null;
      const current = currentOf(interview);
      if (current) return answerMove(current.plain ?? current.question);
      return awaitsAgreement(interview) && !working ? AGREE_MOVE : null;
    },
  },
  {
    kind: "plan",
    automatic: true,
    // A heavy plan, a plan that holds a decision of the user's, or one that changes a settings file: planWaits says which.
    is: "a heavy plan",
    pane: "plan",
    // One press, once each choice is made: a step that changes a real system asks for its own Go before it runs.
    presses: 1,
    whileWorking: false,
    act: "decide",
    waits: (task) => (task.plan?.status === "waiting" ? "Approve or send back the plan" : null),
  },
  {
    // On a project that lands on main the Accept lands it, and a job of the user's that pushes main or the project's land command may push it.
    kind: "built",
    automatic: true,
    is: "a one-way act",
    pane: "built",
    // Accept takes a second press when it lands on main or accepts a line not met (acceptConfirm).
    presses: TWO_PRESSES,
    whileWorking: false,
    act: "decide",
    waits: (task) =>
      task.built?.status !== "waiting" || heldBy(task)
        ? null
        : `${task.landing === "main" ? "Accept and merge, or send back" : "Accept or send back"} what was built`,
  },
  {
    // An answer task ends on what it found or drafted: End the task ends it, a reply sends it back, Build it builds the change it names.
    kind: "agree",
    automatic: false,
    is: "an answer of yours",
    pane: "answer",
    presses: 1,
    whileWorking: false,
    act: "decide",
    waits: (task) => (task.answer?.status !== "waiting" || heldBy(task) ? null : task.answer.body.change ? "Build the answer, end the task, or reply" : "End the task on its answer, or reply"),
  },
  {
    kind: "open",
    automatic: false,
    is: "a one-way act",
    pane: "pulls",
    presses: TWO_PRESSES,
    whileWorking: true,
    act: "decide",
    waits: (task) => {
      if (task.pulls?.status !== "waiting" || heldBy(task)) return null;
      const updates = pullsToUpdate(task).length;
      if (updates > 0) return `${draftsPress(task)}, or send back the draft${draftsLeft(task).length === 1 ? "" : "s"}`;
      const drafts = draftsToOpen(task).length;
      if (drafts === 0) return null;
      return drafts === 1 ? "Open or send back the PR draft" : `Open or send back ${drafts} PR drafts`;
    },
  },
  {
    // A post resolves each conversation whose reply asks nothing back.
    kind: "post",
    automatic: false,
    is: "a one-way act",
    pane: "pulls",
    presses: TWO_PRESSES,
    whileWorking: true,
    act: "decide",
    waits: (task) => {
      if (task.replies?.status !== "waiting") return null;
      const count = task.replies.body.replies.length;
      if (count === 0) return CORRECT_MOVE;
      return count === 1 ? "Post or send back the reply" : `Post or send back ${count} replies`;
    },
  },
  {
    // A message to Slack goes out in the user's name, as its sheet shows it, only on this press.
    kind: "send",
    automatic: false,
    is: "a one-way act",
    pane: "task",
    presses: TWO_PRESSES,
    whileWorking: true,
    act: "decide",
    waits: (task) => (task.outgoing?.status === "waiting" ? SEND_MOVE : null),
  },
  {
    kind: "merge",
    automatic: false,
    is: "a one-way act",
    pane: "pulls",
    presses: TWO_PRESSES,
    whileWorking: false,
    act: "do",
    waits: (task) => {
      const ready = mergeable(task);
      if (!ready) return null;
      return textDiffers(ready) ? `Settle ${ready.repo}'s text` : `Merge ${ready.repo}`;
    },
  },
];

/** Whether the chief takes an ask of this kind in the user's place while Automatic is On. */
export function automaticTakes(kind: AskKind): boolean {
  return ASK_LIST.some((entry) => entry.kind === kind && entry.automatic);
}

/**
 * The task as the chief has a part in it. A Go is the user's alone and stands in On you as its own item, so an ask the
 * chief may take behind it is read without it. With no such ask, the task as it is.
 */
export function pastGoes(task: Task): Task {
  const own = { ...task, decisions: task.decisions.filter((decision) => decision.status !== "waiting" || decision.command === null) };
  return asksOf(own).some(({ entry }) => entry.automatic) ? own : task;
}

/** Whether a move is an ask of the kinds the chief takes: a question, the interview's own, the intent written back, a plan or a report. */
export function isAutomaticAsk(task: Task, move: { text: string }): boolean {
  return asksOf(task).some(({ entry, text }) => entry.automatic && text === move.text);
}

/**
 * The asks a task raises now, in the order the user takes them. `open`: one the chief may take stays in view while the
 * session works, as the chief or the user has it now (queue.ts, openState).
 */
export function asksOf(task: Task, working = false, open = false): { entry: AskEntry; text: string }[] {
  return ASK_LIST.flatMap((entry) => {
    const hides = working && !(open && entry.automatic);
    if (hides && !entry.whileWorking) return [];
    const text = entry.waits(task, hides);
    return text === null ? [] : [{ entry, text }];
  });
}

/** The option the user took on a decision of the new plan, by the label they chose; null when they took none there. */
function takenIn(current: PlanArtifact | null, decision: Plan["decisions"][number]): number | null {
  // Only a plan in force holds choices the user took: one waiting or sent back holds none yet.
  if (current?.status !== "approved") return null;
  const at = current.body.decisions.findIndex((each) => each.question === decision.question);
  if (at < 0) return null;
  const label = current.body.decisions[at]?.options[current.choices[at] ?? 0]?.label;
  const index = decision.options.findIndex((option) => option.label === label);
  return index < 0 ? null : index;
}

/**
 * Why a plan waits on the user, or null when it proceeds. The agreed intent
 * replaces the plan's approval: only a heavy plan, a decision in it the user
 * did not take yet, or a settings file it newly changes (planIsUsers) is theirs.
 * A swarm's split is theirs once (splitWaits), whatever the tier.
 */
export function planWaits(current: PlanArtifact | null, next: Plan, level: TierLevel, swarm: Swarm | null = null): string | null {
  const split = swarm && splitWaits(swarm, current, next);
  if (split) return split;
  if (!swarm && level === "heavy") return "the task is heavy, and a heavy plan waits for approval";
  // A plan the user sent back is theirs to see again.
  if (current?.status === "sent-back") return "the user sent the last plan back";
  const settings = planIsUsers(next, current?.status === "approved" ? current.body : null);
  if (settings) return settings;
  // A decision is the user's taken one only when its question and the option they chose are both still there.
  const untaken = next.decisions.find((decision) => takenIn(current, decision) === null);
  return untaken ? `it holds a decision the user did not take: ${untaken.question}` : null;
}

/**
 * Why a swarm's split waits, or null when its lead changes it alone: the first one starts the parts, and a later one
 * that changes the intent, or that a revert no longer undoes, is no longer what was approved.
 */
function splitWaits(swarm: Swarm, current: PlanArtifact | null, next: Plan): string | null {
  if (swarm.split.length === 0) return "a swarm's first split waits for approval";
  // Only a plan in force says what was approved: one that waits or came back may hold the very change that made it wait.
  if (current?.status !== "approved") return "the last split was not approved";
  if (current.body.intent !== next.intent) return "it changes the intent the split was approved for";
  if (current.body.risk.reversible && !next.risk.reversible) return "a revert no longer undoes it";
  const known = new Set(current.body.steps.filter((step) => step.oneWay).map((step) => step.title));
  const oneWay = next.steps.find((step) => step.oneWay && !known.has(step.title));
  if (oneWay) return `it adds a step that a revert does not undo: ${oneWay.title}`;
  return null;
}

/**
 * The files that set how a project lands, what checks it and what the guards let through: the visor plugin's settings
 * profiles, a private layer's profile, and the policy file. Ending a step's path is enough, as a linked repo's path
 * starts with its name.
 */
const USERS_SETTINGS = [
  "settings/default.json",
  "settings/local.json",
  "layer/profile.json",
  "bb-layer/profile.json",
  "layer/policy.json",
  "bb-layer/policy.json",
  "bb-policy.json",
] as const;

/**
 * Why a plan is the user's to approve, Automatic or not, or null: a step changes a file of USERS_SETTINGS, or a part of
 * its split owns one or a folder that holds one, that the plan approved before it did not already change.
 */
export function planIsUsers(plan: SettingsPlan, approved: SettingsPlan | null = null): string | null {
  const held = new Set(approved ? changedBy(approved) : []);
  const file = changedBy(plan).find((path) => !held.has(path) && USERS_SETTINGS.some((name) => path === name || path.endsWith(`/${name}`)));
  const folder = ownedBy(plan).find((path) => !held.has(path) && USERS_SETTINGS.some((name) => folderHolds(path, name)));
  const found = file ?? folder;
  return found ? `it changes ${found}, which ${file ? "sets" : "holds a file that sets"} how a project lands and checks or what the guards let through, and only the user approves that` : null;
}
type SettingsPlan = Pick<Plan, "steps"> & Partial<Pick<Plan, "split">>;
const ownedBy = (plan: SettingsPlan): string[] => (plan.split ?? []).flatMap((part) => part.owns);
const changedBy = (plan: SettingsPlan): string[] => [...plan.steps.flatMap((step) => step.files), ...ownedBy(plan)];
/** Whether an owned folder holds a settings file: "settings" holds settings/default.json, and so does "app/settings". */
const folderHolds = (path: string, name: string): boolean => {
  const slash = name.indexOf("/");
  return slash > 0 && (path === name.slice(0, slash) || path.endsWith(`/${name.slice(0, slash)}`));
};

/** The options the user took before that a revised plan still holds, kept through the versions that waited since. */
export function takenBefore(current: PlanArtifact | null, next: Plan): (number | null)[] {
  const taken = current?.status === "approved" ? current.choices : (current?.taken ?? []);
  return next.decisions.map((decision) => {
    const at = current?.body.decisions.findIndex((each) => each.question === decision.question) ?? -1;
    const label = current?.body.decisions[at]?.options[taken[at] ?? -1]?.label;
    const index = decision.options.findIndex((option) => option.label === label);
    return index < 0 ? null : index;
  });
}

/** The user's choices carried to a revised plan, by the question and the label they chose. */
export function carriedChoices(current: PlanArtifact | null, next: Plan): number[] {
  return next.decisions.map((decision) => takenIn(current, decision) ?? 0);
}

/**
 * Whether a report waits on the user. On main the Accept lands it, a one-way
 * act. A departure from the plan, a done-when line not met, something the
 * session did not see work, or a real-system change not done is a question of
 * theirs. Otherwise a report on a project that lands by pull request proceeds
 * to the drafts, whose Open is the user's. Work for later waits on no one.
 */
export function builtWaits(task: Pick<Task, "landing">, built: Pick<Built, "drifts" | "doneWhen" | "notDone" | "unverified">): boolean {
  return task.landing !== "pull-request" || built.drifts.length > 0 || built.doneWhen.some((answer) => !answer.met) || built.unverified.length > 0 || built.notDone.length > 0;
}

/**
 * Why a Built report is the user's even under Automatic, or null when the chief may take it: a real-system change no
 * step made is theirs to accept or send back.
 */
export function builtIsUsers(built: Pick<Built, "notDone">): string | null {
  return built.notDone.length > 0 ? `The report leaves ${count(built.notDone.length, "real-system change")} not made, which only the user accepts.` : null;
}

/**
 * Why a task's decisions are the user's, Automatic or not, or null when the chief may take them: a work folder's,
 * and one whose folder could not be read.
 */
export function workIsUsers(task: Pick<Task, "work">): string | null {
  if (task.work === false) return null;
  return task.work ? "the task is in a work folder" : "the task's project setting could not be read";
}

/**
 * What the second press of Accept commits to, or null when one press accepts: a merge into main may reach GitHub, by a
 * job of the user's that pushes main or the project's land command, and a revert does not undo a push; and accepting a requirement not met accepts a gap
 * the user named. It stands in the press, under Confirm, so it is two short lines at most.
 */
export function acceptConfirm(landsOnMain: boolean, unmet: number): string | null {
  if (landsOnMain) return unmet > 0 ? `${unmet} not met. On main for good once pushed` : "On main for good once it is pushed";
  return unmet > 0 ? `${unmet} not met, accepted as it is` : null;
}

/** What the second press on a stopped landing commits to: either way out ends on main. */
export const LAND_CONFIRM = "Press Confirm: it then merges into main by itself. Once pushed, a revert does not undo it.";

/** The kinds of pane artifact the user decides, and how a refusal names each. */
const DECIDED: Record<DecidedKind, { none: string; now: string; one: string; is: "is" | "are" }> = {
  plan: { none: "This task has no plan", now: "The plan is now", one: "Plan", is: "is" },
  built: { none: "Nothing was reported as built", now: "The report is now", one: "Report", is: "is" },
  answer: { none: "No answer was reported", now: "The answer is now", one: "Answer", is: "is" },
  pulls: { none: "No pull request is drafted", now: "The drafts are now", one: "Drafts", is: "are" },
  replies: { none: "No reply is drafted", now: "The replies are now", one: "Replies", is: "are" },
  outgoing: { none: "No message is drafted", now: "The message is now", one: "Message", is: "is" },
};

/** Why an approve never carries a note: an approve acts or closes at once, so no session would read it. */
export const APPROVE_TAKES_NO_NOTE = "A note goes back to the session with Send back or Reply: clear it to approve.";
/** The same rule as the chief's tools say it: they refuse an approve with a note before they act on anything. */
export const CHIEF_APPROVE_TAKES_NO_NOTE = "An approve takes no note, as no session reads it: send it back with the note, or answer the user's question yourself and approve with none.";

/**
 * The artifact a press decides: the one the pane showed (version), still waiting. Throws, for the pane to show,
 * when an approve carries a note, there is none, a newer one replaced it, it was already decided, or a question holds
 * its approval (held.ts).
 */
export function decidable<Kind extends DecidedKind>(
  task: Task,
  kind: Kind,
  version: number,
  decision: "approve" | "send-back" | "drop",
  note: string | null,
): NonNullable<Task[Kind]> {
  if (decision === "approve" && note) throw new Error(APPROVE_TAKES_NO_NOTE);
  const artifact = task[kind];
  const words = DECIDED[kind];
  if (!artifact) throw new Error(words.none);
  if (artifact.version !== version) throw new Error(`${words.now} v${artifact.version}; read ${words.is === "are" ? "them" : "it"} again`);
  if (artifact.status !== "waiting") throw new Error(`${words.one} v${version} ${words.is} already ${artifact.status}`);
  if (decision === "approve" && isHeld(task, kind)) throw new Error(questionHoldRefusal(task)!);
  return artifact as NonNullable<Task[Kind]>;
}
