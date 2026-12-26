// A task's workflow as the rows of its one list (app/ui/StepList.tsx): a function of the task, its thread's state and
// the time, as moveOf is for the move.
//
// Four stages, in this order, whatever happened: Intent, Build, Evaluate, Land (an answer task: Intent, Research,
// Answer). A stage is a thing with a state: what Claude and the user hand back and forth (the intent, the plan, the
// report, a pull request, replies) is never a list of steps, it is one row whose line says where it stands. The words
// follow one path: drafting, then "drafted, for you to …", then what the user decided. Only work that runs step after
// step is listed under its stage: the steps of the build (the plan is their draft), the stages of a landing on main,
// and one row per pull request when a task opens several.
//
// When the work goes back (a report sent back, an intent that changed, a landed task opened again), no row is added:
// the stage in hand moves back, and each later stage keeps one line that says what it holds from before. A later ask
// that still waited is withdrawn then (read/withdraw.ts), and its line says so.
import { count, landsOn, noCheckSaid, runsNoCheck, type Pull, type Step, type Task, type Wait } from "../model/index.js";
import { asksOf, commentsOnYou, draftsToOpen, mergeable, pullsToUpdate, type AskKind } from "./asks.js";
import { textDiffers } from "./merge.js";
import { DECIDER } from "./decider.js";
import { heldBy, waitingDecisions } from "./held.js";
import { brainstormRuns, brainstorms, saidOf, waitingRound } from "./brainstorm.js";
import { awaitsAgreement, currentOf, interviewRuns, isAgreed, provenLines } from "./interview.js";
import { landingStages, landText, PULL_STAGES, pullLandingStages, PullStage, StageState, stageOfPull, type StageRow } from "./landing.js";
import { allMerged, buildSteps, claudeDoes, hasLanded, homeOf, isDeferredHold, MoveFact, moveOf, Nobody, nothingToLand, progressOf, pullName, pullStateOf, pullWaitOf, retold, STAGES, stageInHand, stepTimeOf, taskPaneShows, waitsUntil, type Move, type TaskTabId, type ThreadState } from "./move.js";
import { runningGo } from "./goes.js";
import { agoAt, lastedFor } from "./time.js";
import { claimOf } from "./proof.js";
import { unsaidSaid } from "./row.js";

/**
 * A row's state: whose it is, or how it ended. todo: to come. working: Claude or the plugin works on it. you: it waits
 * on the user. other: it waits on someone or something else. done. stopped: it failed and stands still. skipped: it
 * did not run. held: the user or the chief set it aside.
 */
export type RowState = "todo" | "working" | "you" | "other" | "done" | "stopped" | "skipped" | "held";

/** The closable tabs a row opens: one per stage (Build holds the plan and the steps, Land the pull requests or the landing on main), and the drafted message. */
export type ListTab = "intent" | "build" | "built" | "land" | "answer" | "message";

/** What a press does in place, deciding nothing: send Claude on with the move's act, resume a hold, bring a deferred task back. */
export type RowAct = "send" | "resume" | "bring-back";

export interface StepRow {
  key: string;
  state: RowState;
  /** A turn runs on it now: its mark spins. */
  live?: boolean;
  title: string;
  /** Short data on the title's line: a count, a time, a version. */
  trailing?: string;
  /** The repo of a step, when the steps span several. */
  repo?: string;
  /** Its state in a few words, in the state's colour, when the mark alone does not say it. */
  lead?: string;
  /** What it is about, in one sentence. */
  about?: string;
  /** The about is what a command printed: drawn as code, on one line. */
  code?: boolean;
  /** The one press of a row that waits on the user: its label, as "See the plan". */
  cta?: string;
  /** A link that leaves bb: an open pull request. */
  link?: { label: string; url: string };
  /** The link is the row's title, as each of several pull requests is. */
  linkTitle?: boolean;
  /** The tab a press on the row opens, to read. */
  opens?: ListTab;
  /** A question or a Go waits in the row's tab, whatever else the row says. */
  asks?: boolean;
  /** The row's press acts in place instead of opening the tab. */
  acts?: RowAct;
  /** A stage's steps. */
  rows?: readonly StepRow[];
  /** A fold's rows: a press on the fold shows them in its place, in the list. */
  folded?: readonly StepRow[];
}

const INTENT = STAGES.indexOf("Intent");
const BUILD = STAGES.indexOf("Build");
const BUILT = STAGES.indexOf("Evaluate");
const LAND = STAGES.indexOf("Land");
const OVER = STAGES.length;

/** The most steps a stage lists before it folds the done ones and the far ones into one row each. */
export const STEPS_SHOWN = 7;
/** How many steps to come stay listed once the list folds. */
const NEXT_SHOWN = 2;

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
const sentence = (text: string) => (/[.?!]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);
/** The tab a pane's content now lives in. */
const TAB_OF: Record<TaskTabId, ListTab> = { intent: "intent", plan: "build", task: "build", built: "built", answer: "answer", pulls: "land" };
export const tabOfPane = (pane: TaskTabId): ListTab => TAB_OF[pane];
type Said = Pick<StepRow, "state" | "live" | "lead" | "about" | "cta" | "acts">;
const afterSteps = (task: Task) => task.steps.filter((step) => step.afterLanding);

/** The keys a row and the item it shows in its stage's view share: the list marks one, the view the other. */
export const stepKey = (index: number) => `step-${index}`;
export const pullKey = (pull: Pick<Pull, "url">) => `pull-${pull.url}`;
const DRAFT_PULL = "draft-pull-";
export const draftPullKey = (repo: string) => `${DRAFT_PULL}${repo}`;
const isDraftPull = (key: string) => key.startsWith(DRAFT_PULL);
const repoOfDraftPull = (key: string) => key.slice(DRAFT_PULL.length);
/** The keys of the Intent stage's rows: the brief, each question of the user's, the intent written back, the ticket's criteria. */
export const BRIEF_KEY = "intent-brief";
export const questionKey = (id: string) => `question-${id}`;
/** A round of a brainstorm, by its number. */
export const roundKey = (number: number) => `round-${number}`;
export const UNDERSTANDING_KEY = "intent-understanding";
export const CRITERIA_KEY = "intent-criteria";
/** The key of the row of a drafted message, under the stage in hand: its view's own id, as a stage's row has its stage's. */
export const MESSAGE_KEY = "message" satisfies ListTab;
/** What the stage row of a drafted message says: alone, or after the stage's own ask. */
const MESSAGE_LEAD = "Message drafted, for you to send.";
const MESSAGE_TOO = "A message waits too.";
/** The keys of the Evaluate stage's rows: each done-when line by its number, the departures, each project's check by its place. */
export const doneWhenKey = (line: number) => `done-when-${line}`;
export const DRIFTS_KEY = "drifts";
export const checkKey = (index: number) => `check-${index}`;
/** The step a planned step keeps, by its title, as the plugin carries it on approval: -1 for a new one. */
const keptOf = (steps: readonly Step[], title: string) => steps.findIndex((step) => step.title === title);
/** A planned step's key: the step it keeps, or its own place in the draft. */
export function planStepKey(steps: readonly Step[], title: string, index: number): string {
  const kept = keptOf(steps, title);
  return kept < 0 ? `planned-${index}` : stepKey(kept);
}

/** What the rows read besides the task: its thread's state, and the time their words count from. */
interface On {
  task: Task;
  thread: ThreadState;
  move: Move;
  at: number;
  now: number;
}

/** The stages of a task's list, by name: an answer task researches and answers where a change builds, is evaluated and lands. */
export function stagesOf(task: Pick<Task, "kind"> | null | undefined): readonly string[] {
  return task?.kind === "answer" ? ["Intent", "Research", "Answer"] : STAGES;
}

/** The stage that holds a task's plan and its steps, by the name its row shows. */
export const buildStageOf = (task: Pick<Task, "kind"> | null | undefined): string => stagesOf(task)[1]!;

/** What a row says while its stage is Claude's to move, or waits on someone else: the move's own words. */
function fromMove({ move, thread, now }: On, resting: string): Said {
  if (move.group === "working") return { state: "working", live: thread.working || Boolean(thread.background), about: move.text === "Claude is working" ? undefined : sentence(move.text) };
  if (move.group === "waiting") return { state: "other", about: sentence(move.since ? `${move.text}, for ${agoAt(move.since, now)}` : move.text) };
  // Claude rests and nothing sent it on: one press does, and decides nothing.
  if (move.action) return { state: "you", lead: "Claude rests.", about: `Send it on to ${move.action.next}.`, cta: "Send Claude on", acts: "send" };
  if (move.group === "needs-you") return { state: "you", about: sentence(move.text) };
  return { state: "working", about: resting || undefined };
}

/** What the row of a report, an answer or a draft says while a question or its answer holds it: that it is drafted, and what it waits on. */
function heldSaid(on: On, drafted: string): Said {
  const said = fromMove(on, "");
  return { ...said, lead: said.lead ? `${drafted} ${said.lead}` : drafted };
}

/**
 * The Intent stage's rows, of the tree that holds now: the brief, each question of the user's, asked or to come (a
 * dropped one goes), the intent written back, and the ticket's criteria.
 */
function intentRows(task: Task): StepRow[] {
  const { interview, brief } = task;
  const opens = "intent" as const;
  const current = currentOf(interview);
  const rows: StepRow[] = brief ? [{ key: BRIEF_KEY, state: "done", title: "What this task is about", trailing: brief.version > 1 ? `v${brief.version}` : undefined, opens }] : [];
  const waits = waitingRound(interview);
  for (const [index, round] of (interview?.brainstorm?.rounds ?? []).entries()) {
    rows.push({ key: roundKey(index + 1), state: round === waits?.round ? "you" : "done", title: `Round ${index + 1}`, about: round === waits?.round ? undefined : round.agreed ? "Agreed as what you want" : saidOf(round) || "You ended the brainstorm here", opens });
  }
  for (const branch of interview?.branches ?? []) {
    if (branch.whose !== "user") continue;
    const title = branch.title ?? branch.plain ?? branch.question;
    if (branch.state === "answered") rows.push({ key: questionKey(branch.id), state: "done", title, about: branch.answer ?? undefined, lead: branch.answeredBy === "chief" ? "The chief answered." : undefined, opens });
    else if (branch.id === current?.id) rows.push({ key: questionKey(branch.id), state: "you", title, opens });
    else if (branch.state === "open") rows.push({ key: questionKey(branch.id), state: "todo", title, opens });
  }
  if (awaitsAgreement(interview) || isAgreed(interview)) rows.push({ key: UNDERSTANDING_KEY, state: isAgreed(interview) ? "done" : "you", title: "The intent written back", opens });
  const criteria = interview?.criteria.length ?? 0;
  if (criteria > 0) rows.push({ key: CRITERIA_KEY, state: "done", title: `The ticket's criteria, ${criteria}`, opens });
  return rows;
}

function intentRow(on: On): StepRow {
  const { task } = on;
  const { interview } = task;
  const sub = intentRows(task);
  // The stage is named for what runs in it: a brainstorm ends at the moment the intent is agreed.
  const base = { key: "intent", title: brainstorms(task) ? "Brainstorm" : "Intent", opens: "intent" as const, rows: sub.length > 0 ? sub : undefined };
  if (on.at > INTENT) return { ...base, state: "done" };
  const round = brainstormRuns(interview) ? waitingRound(interview) : null;
  if (round && on.move.group === "needs-you") {
    const alone = round.round.scenes.length === 0;
    return { ...base, state: "you", lead: alone ? "Drafted, for you to agree." : `Round ${round.number}, for you to react to.`, about: alone ? round.round.draft?.purpose : round.round.title, cta: alone ? "See the intent" : "See the scenes" };
  }
  const current = currentOf(interview);
  if (current && interview) {
    const asked = interview.branches.filter((branch) => branch.whose === "user");
    const position = asked.filter((branch) => branch.state !== "open").length + 1;
    return { ...base, state: "you", lead: `Question ${position} of ${asked.length}, for you to answer.`, about: current.plain ?? current.question, cta: "See the question" };
  }
  if (awaitsAgreement(interview)) return { ...base, state: "you", lead: "Drafted, for you to agree.", about: interview?.understanding?.purpose, cta: "See the intent" };
  const reading = sentence(claudeDoes(task, INTENT));
  const said = fromMove(on, reading);
  return { ...base, ...said, about: said.about ?? (said.state === "working" ? reading : undefined) };
}

/**
 * A build step as a row: its mark says where it stands, and a line only what the mark cannot: who it waits on. Its key
 * is its place in the task's steps, `first` being the place of the first step in the list it is read from.
 */
function stepRow(step: Step, waits: readonly Wait[], index: number, next: number | null, thread: ThreadState, showRepo: boolean, opens: ListTab | undefined, first = 0): StepRow {
  const isNext = next === index + 1;
  const yours = step.owner === "you" && step.state !== "done";
  const until = stepTimeOf(step, waits);
  const state: RowState =
    step.state === "done" ? "done" : yours && isNext ? "you" : step.state === "waiting" ? "other" : step.state === "doing" || (isNext && thread.working) ? "working" : "todo";
  return {
    key: stepKey(first + index),
    opens,
    state,
    live: state === "working" && thread.working,
    title: step.title,
    repo: showRepo && step.repo ? step.repo : undefined,
    trailing: yours && !isNext ? "yours" : undefined,
    lead: yours && isNext ? "Yours to do." : undefined,
    about: step.state !== "waiting" ? undefined : until !== null ? sentence(waitsUntil(until)) : step.waitsOnName ? sentence(`Waits on ${step.waitsOnName}`) : step.note ? sentence(`Waits on ${step.note.replace(/^waits on\s+/i, "")}`) : undefined,
    cta: yours && isNext ? "See the step" : undefined,
  };
}

/**
 * The steps as rows: all of them while they are few, else the one done last, those in hand, the next ones, and a row
 * for each fold. `first` is the place of the first of them in the task's steps, which their keys count from.
 */
function stepRows(steps: readonly Step[], waits: readonly Wait[], thread: ThreadState, landed: boolean, opens: ListTab | undefined, first = 0): StepRow[] {
  const next = progressOf(steps, landed).next?.number ?? null;
  const showRepo = new Set(steps.map((step) => step.repo).filter(Boolean)).size > 1;
  const rows = steps.map((step, index) => stepRow(step, waits, index, next, thread, showRepo, opens, first));
  if (rows.length <= STEPS_SHOWN) return rows;
  const firstOpen = rows.findIndex((row) => row.state !== "done");
  const doneBefore = firstOpen < 0 ? rows.length : firstOpen;
  const from = Math.max(0, doneBefore - 1);
  const shown: StepRow[] = [];
  const folded: StepRow[] = [];
  let toCome = 0;
  // The rows in hand and the next ones, never more than STEPS_SHOWN: what is past them folds into one row.
  for (const row of rows.slice(doneBefore)) {
    // Once one row folds, the rows after it fold too: an opened fold shows them in their order.
    if (folded.length === 0 && shown.length < STEPS_SHOWN && (row.state !== "todo" || toCome < NEXT_SHOWN)) {
      shown.push(row);
      if (row.state === "todo") toCome++;
    } else folded.push(row);
  }
  return [
    ...(from > 0 ? [{ key: `done-before-${first}`, state: "done" as const, title: `${count(from, "step")} done`, folded: rows.slice(0, from) }] : []),
    ...rows.slice(from, doneBefore),
    ...shown,
    ...(folded.length > 0 ? [{ key: `to-come-${first}`, state: "todo" as const, title: count(folded.length, "more step"), folded }] : []),
  ];
}

function buildRow(on: On): StepRow {
  const { task, thread, move } = on;
  const steps = buildSteps(task);
  const plan = task.plan;
  const done = steps.filter((step) => step.state === "done").length;
  const opens: ListTab | undefined = plan || taskPaneShows(task) ? "build" : undefined;
  const base = { key: "build", title: task.kind === "answer" ? "Research" : "Build", opens };
  if (on.at > BUILD) {
    const later = afterSteps(task).filter((step) => step.state !== "done").length;
    const about = steps.length > 0 ? `${done < steps.length ? `${done} of ${count(steps.length, "step")}` : count(steps.length, "step")} done${later > 0 ? `, ${later} more after the landing` : ""}.` : undefined;
    return { ...base, state: "done", about, rows: steps.length > 0 ? stepRows(steps, task.waits, thread, hasLanded(task), opens) : undefined };
  }
  if (on.at < BUILD) {
    // It holds work from before the intent changed: one line says so, and nothing runs until the intent is agreed.
    const held =
      plan?.status === "withdrawn"
        ? `Plan v${plan.version} withdrawn: it is proposed again once the intent is agreed.`
        : steps.length > 0
          ? `${plan ? `Plan v${plan.version}, ` : ""}${done} of ${count(steps.length, "step")} done. It is revised once the intent is agreed.`
          : undefined;
    return { ...base, state: "todo", about: held };
  }
  // The plan is the draft of the build: its steps are listed as they will run, and its approval is the stage's own
  // state. A step a revision keeps holds its state, by its title, as the plugin carries it on approval.
  const drafted = (): StepRow[] =>
    (plan?.body.steps ?? []).map((planned, index) => {
      const kept = keptOf(steps, planned.title);
      return kept < 0 ? { key: planStepKey(steps, planned.title, index), state: "todo" as const, title: planned.title, opens } : stepRow(steps[kept]!, task.waits, kept, null, thread, false, opens);
    });
  if (plan?.status === "waiting") {
    const choices = plan.body.decisions.length;
    const heavy = task.tier?.level === "heavy" ? ` Heavy: ${task.tier.why}.` : "";
    const revision = plan.revisions.find((each) => each.version === plan.version);
    return {
      ...base,
      state: "you",
      trailing: plan.version > 1 ? `v${plan.version}` : undefined,
      lead: revision ? "Revised, for you to approve." : "Drafted, for you to approve.",
      about: revision ? sentence(revision.why) : `${count(plan.body.steps.length, "step")}${choices > 0 ? ` and ${count(choices, "choice")} of yours` : ""}.${heavy}`,
      cta: "See the plan",
      rows: drafted(),
    };
  }
  if (plan?.status === "sent-back") {
    const said = fromMove(on, "");
    const back = `You sent plan v${plan.version} back${plan.note ? `: “${plan.note}”` : "."}`;
    return { ...base, ...said, about: said.cta ? `Send it on to revise the plan. ${back}` : `${sentence(claudeDoes(task, BUILD))} ${back}` };
  }
  if (plan?.status === "withdrawn") {
    const said = fromMove(on, "");
    const back = `Plan v${plan.version} withdrawn${plan.note ? `: ${lowerFirst(plan.note)}` : "."}`;
    return { ...base, ...said, about: said.cta ? `Send it on to propose the plan again. ${back}` : `${sentence(claudeDoes(task, BUILD))} ${back}` };
  }
  if (!plan && steps.length === 0) {
    const said = fromMove(on, "");
    return { ...base, ...said, about: move.group === "working" ? sentence(claudeDoes(task, BUILD)) : said.about };
  }
  const rows = steps.length > 0 ? stepRows(steps, task.waits, thread, hasLanded(task), opens) : drafted();
  const counted = { ...base, trailing: `${done} of ${steps.length > 0 ? steps.length : rows.length}`, rows };
  if (rows.some((row) => row.state === "you")) return { ...counted, state: "you" };
  const sentBack = task.built?.status === "sent-back" || task.answer?.status === "sent-back";
  const said = fromMove(on, "");
  // A step's own row says what it waits on, and which one Claude works on: the stage does not say it again.
  const quiet = said.state === "working" || (said.state === "other" && rows.some((row) => row.state === "other"));
  return { ...counted, ...said, about: quiet ? (sentBack ? sentence(claudeDoes(task, BUILD)) : task.reopened ? "Opened again for a change." : undefined) : said.about };
}

/**
 * The Evaluate stage's rows, of the report that holds now: each done-when line it answers, its departures from the
 * plan, and each project's check. A report sent back or withdrawn has none.
 */
function builtRows(task: Task): StepRow[] {
  const built = task.built;
  if (!built || (built.status !== "waiting" && built.status !== "approved")) return [];
  const opens = "built" as const;
  const lines = provenLines(task);
  const rows: StepRow[] = [...built.body.doneWhen]
    .sort((a, b) => a.line - b.line)
    .map((answer) => ({ key: doneWhenKey(answer.line), state: answer.met ? "done" : "stopped", title: lines[answer.line - 1] ?? `Line ${answer.line}`, about: answer.met ? undefined : (claimOf(answer, built.body.media).shown ?? undefined), opens }));
  if (built.body.drifts.length > 0) rows.push({ key: DRIFTS_KEY, state: built.status !== "waiting" ? "done" : heldBy(task) ? "other" : "you", title: `Departs from the plan, ${built.body.drifts.length}`, opens });
  const several = built.ran.length > 1;
  built.ran.forEach((check, index) => {
    const none = runsNoCheck(check.command);
    rows.push({ key: checkKey(index), state: none ? "skipped" : check.exit === 0 ? "done" : "stopped", title: several ? `The check, ${check.repo}` : "The check", about: none ? noCheckSaid(check.command) : undefined, opens });
  });
  return rows;
}

function builtRow(on: On): StepRow {
  const { task, thread, now } = on;
  const built = task.built;
  const sub = on.at < BUILT ? [] : builtRows(task);
  const base = { key: "built", title: "Evaluate", opens: built ? ("built" as const) : undefined, trailing: built && built.version > 1 ? `v${built.version}` : undefined, rows: sub.length > 0 ? sub : undefined };
  const departures = built ? count(built.body.drifts.length, "departure") : "";
  if (on.at < BUILT) {
    const back =
      built?.status === "sent-back"
        ? `Report v${built.version} sent back${built.note ? `: “${built.note}”` : "."}`
        : built?.status === "withdrawn"
          ? `Report v${built.version} withdrawn${built.note ? `: ${lowerFirst(built.note)}` : "."}`
          : built && (task.reopened || (built.status === "approved" && task.pulls?.status === "withdrawn"))
            ? `Report v${built.version} accepted before the change.`
            : undefined;
    return { ...base, state: "todo", about: back };
  }
  if (on.at > BUILT && built) {
    const who = built.by === "plugin" ? "Report done, with nothing in it for you to decide" : `Accepted by ${lowerFirst(DECIDER[built.by])}`;
    return { ...base, state: "done", about: `${who}${built.body.drifts.length > 0 ? `, with ${departures} from the plan` : ""}.` };
  }
  if (on.at > BUILT) return { ...base, state: "done" };
  if (built?.status === "waiting" && heldBy(task)) return { ...base, ...heldSaid(on, "Report drafted.") };
  if (built?.status === "waiting") {
    const lines = built.body.doneWhen;
    const met = lines.length > 0 ? `${lines.filter((line) => line.met).length} of ${count(lines.length, "done-when line")} met` : "";
    const about = [met, built.body.drifts.length > 0 ? `${departures} from the plan` : ""].filter(Boolean).join(", ");
    return { ...base, state: "you", lead: "Report drafted, for you to accept.", about: about ? sentence(about) : undefined, cta: "See the report" };
  }
  if (task.checking?.state === "running") return { ...base, state: "working", live: true, about: `The check runs on the report, for ${agoAt(task.checking.at, now)}.` };
  if (task.checking?.state === "refused" && thread.working) return { ...base, state: "working", live: true, about: sentence(claudeDoes(task, BUILT)) };
  // What failed and needs a press of the user's waits on them: it carries their mark, and its words say what failed.
  if (task.checking?.state === "refused") {
    const said = fromMove(on, "");
    return { ...base, ...said, lead: "The check refused the report.", about: said.state === "you" && said.acts ? "Claude rests: send it on to fix it." : said.about };
  }
  const writes = sentence(claudeDoes(task, BUILT));
  const said = fromMove(on, writes);
  return { ...base, ...said, about: said.state === "working" ? writes : said.about };
}

function answerRow(on: On): StepRow {
  const answer = on.task.answer;
  const base = { key: "answer", title: "Answer", opens: answer ? ("answer" as const) : undefined, trailing: answer && answer.version > 1 ? `v${answer.version}` : undefined };
  if (on.at < BUILT) {
    const about =
      answer?.status === "sent-back"
        ? `Answer v${answer.version}: you replied${answer.note ? ` “${answer.note}”` : "."}`
        : answer?.status === "withdrawn"
          ? `Answer v${answer.version} withdrawn${answer.note ? `: ${lowerFirst(answer.note)}` : "."}`
          : undefined;
    return { ...base, state: "todo", about };
  }
  if (answer?.status === "approved") return { ...base, state: "done", about: answer.body.answer };
  if (answer?.status === "waiting" && heldBy(on.task)) return { ...base, ...heldSaid(on, "Drafted.") };
  if (answer?.status === "waiting") return { ...base, state: "you", lead: "Drafted, for you to agree.", about: answer.body.answer, cta: "See the answer" };
  const writes = sentence(claudeDoes(on.task, BUILT));
  const said = fromMove(on, writes);
  return { ...base, ...said, about: said.state === "working" ? writes : said.about };
}

const LAND_STATE: Record<StageRow["state"], RowState> = { done: "done", now: "working", "to come": "todo", skipped: "skipped", stopped: "stopped" };

/** The stages of a task's landing on main as rows, which the list draws under Land and the Land view draws as their items; their times count to now. */
export function landingRows(task: Task, now: number = Date.now()): StepRow[] {
  // The stages are listed once one of them started: before that they say nothing the Land row does not.
  const staged = landingStages(task);
  return staged.some((row) => row.state !== StageState.toCome) ? staged.map((row) => landingStep(row, now)) : [];
}

/** The key of a landing stage's row, which the Land view marks its item by. */
export const landingKey = (stage: string) => `land-${stage}`;

/** One stage of a landing on main as a row, with its time and, while it runs, the last line its command printed. */
const landingStep = (row: StageRow, now: number): StepRow => ({
  key: landingKey(row.stage),
  opens: "land",
  state: LAND_STATE[row.state],
  live: row.state === "now",
  title: row.label,
  trailing: row.since !== null ? agoAt(row.since, now) : row.ms !== null ? lastedFor(row.ms) : undefined,
  about: row.line ?? undefined,
  code: row.line !== null,
});

/** Whether a new draft of an open pull request waits for the user's press, which writes it on GitHub. */
const redrafted = (task: Task, pull: Pull): boolean => task.pulls?.status === "waiting" && pullsToUpdate(task).includes(pull);

/** A pull request as a thing with a state, under the landing stage it is in: its link and what it waits on, then merged. */
function pullRow(on: On, pull: Pull): StepRow {
  const { task, thread, move } = on;
  const base = { key: pullKey(pull), title: pullName(pull), link: { label: pullName(pull), url: pull.url }, opens: "land" as const };
  if (pull.state === "merged") return { ...base, state: "done", about: "Merged." };
  if (pull.state === "closed") return { ...base, state: move.nobody === Nobody.closedPull ? "stopped" : "skipped", about: "Closed without a merge." };
  const replies = task.replies?.status === "waiting" && task.replies.body.repo === pull.repo ? task.replies.body.replies : null;
  const corrects = replies?.length === 0;
  const drafted = replies && (corrects ? "A correction of its description is drafted" : `${replies.length} ${replies.length === 1 ? "reply" : "replies"} drafted`);
  if (redrafted(task, pull)) return { ...base, ...(heldBy(task) ? heldSaid(on, "Redrafted.") : { state: "you" as const, lead: "Redrafted, for you to update.", cta: "See the draft", about: drafted ? `${drafted} too, for you to post.` : undefined }) };
  if (drafted) return { ...base, state: "you", lead: `${drafted}, for you to post.`, cta: corrects ? "See the correction" : "See the replies" };
  if (pull.push) return { ...base, state: "working", about: thread.working ? "A fix is committed: the plugin pushes it once Claude rests." : "The plugin pushes the committed fix." };
  if (mergeable(task)?.repo === pull.repo) return { ...base, state: "you", lead: textDiffers(pull) ? "Approved, for you to settle its text, then merge." : "Approved, for you to merge.", cta: "See the pull request" };
  const said = pullStateOf(pull);
  if (said.group === "needs-you") {
    // Checks that fail, a conflict, review comments: Claude's to fix or to draft replies for, once it is sent on.
    // The move sends Claude on to one pull request at a time, by its repo: only that row carries the press.
    const what = commentsOnYou(pull) > 0 ? "draft the replies" : "fix it";
    if (thread.working) return { ...base, state: "working", live: true, about: `${said.text}. Claude works on it.` };
    if (move.group === "working") return { ...base, state: "working", about: `${said.text}. Claude goes on with it.` };
    const named = move.action !== null && move.text.split(" ").includes(pull.repo);
    return named
      ? { ...base, state: "you", lead: `${said.text}.`, about: `Claude rests: send it on to ${what}.`, cta: "Send Claude on", acts: "send" }
      : { ...base, state: "you", lead: `${said.text}.`, about: "Claude takes it after the other pull request." };
  }
  // What nobody is on waits on the user, on the pull request it is about.
  const wait = pullWaitOf(pull);
  const stands = move.nobody === Nobody.unasked ? wait === null : move.nobody !== undefined && move.nobody === wait;
  return { ...base, state: stands ? "you" : "other", about: `${said.text}.` };
}

function landRow(on: On): StepRow {
  const { task, thread, now } = on;
  const after = afterSteps(task);
  const opens: ListTab | undefined = task.pulls || task.opened.length > 0 || task.land ? "land" : undefined;
  // The steps after the landing come last in the task's steps (read/plan.ts): their keys count on from the build's.
  const afterRows = after.length > 0 ? stepRows(after, task.waits, thread, true, taskPaneShows(task) ? "build" : undefined, task.steps.length - after.length) : [];
  const base = { key: "land", title: "Land", opens };
  const left = () => count(after.filter((step) => step.state !== "done").length, "step");
  if (on.at < LAND) {
    const before = task.land?.state === "landed" ? "Landed once: it lands again after the change." : task.opened.length > 0 ? `${count(task.opened.length, "pull request")} from before the change.` : undefined;
    return { ...base, state: "todo", about: before };
  }
  if (on.at > LAND) {
    if (task.land?.state === "landed") return { ...base, state: "done", about: sentence(landText(task.land, landsOn(task))), rows: [...landingRows(task, now), ...afterRows] };
    if (allMerged(task)) {
      const pulls = task.opened.map((pull) => ({ pull, row: pullRow(on, pull) }));
      return { ...base, state: "done", about: `Merged: ${task.opened.map(pullName).join(", ")}.`, rows: [...pullStageRows(task, on, pulls, [], pulls.length > 1), ...afterRows] };
    }
    return { ...base, state: "done", about: nothingToLand(task) ? "No repo changed: nothing to land." : undefined };
  }
  if (task.landing === "main") {
    const land = task.land;
    const staged = landingStages(task);
    const rows = [...landingRows(task, now), ...afterRows];
    if (land?.state === "stopped") {
      const where = staged.find((row) => row.state === "stopped")?.label;
      return { ...base, state: "you", lead: where ? `Stopped at ${lowerFirst(where)}, for you to decide.` : "Stopped, for you to decide.", about: land.detail ? sentence(land.detail) : undefined, cta: "See why it stopped", rows };
    }
    if (land?.state === "blocked") return { ...base, state: "working", live: thread.working, about: "Claude fixes what stopped the landing.", rows };
    if (land?.state === "landed") return { ...base, ...fromMove(on, ""), about: `Landed on ${landsOn(task)}. ${left()} left after it.`, rows: afterRows };
    // A wait behind another task's landing is that task's move, as the sidebar shows it.
    return { ...base, ...(on.move.group === "waiting" ? { state: "other" as const } : { state: "working" as const, live: true }), rows };
  }
  // Through pull requests: each is one row, drafted until the user opens it, then open with its link.
  const drafts = task.pulls?.status === "waiting" ? draftsToOpen(task) : [];
  const several = task.opened.length + drafts.length > 1;
  const pulls = task.opened.map((pull) => ({ pull, row: pullRow(on, pull) }));
  const ask: Said = heldBy(task) ? heldSaid(on, "Drafted.") : { state: "you", lead: "Drafted, for you to open.", cta: "See the draft" };
  const draftRows = drafts.map((draft): StepRow => ({ key: draftPullKey(draft.repo), title: several ? `${draft.repo} pull request` : "Pull request", ...ask, about: ask.about ?? (several ? undefined : draft.title) }));
  const things = [...pulls.map(({ row }) => row), ...draftRows];
  if (things.length === 0) {
    const said = fromMove(on, "Claude drafts the pull request.");
    return { ...base, ...said, about: said.state === "working" ? "Claude drafts the pull request." : said.about, rows: afterRows };
  }
  const stages = pullStageRows(task, on, pulls, draftRows, several);
  if (allMerged(task) && afterRows.length > 0) return { ...base, ...fromMove(on, ""), about: `Merged: ${task.opened.map(pullName).join(", ")}. ${left()} left after it.`, rows: [...stages.filter(isLeft), ...afterRows] };
  const current = stages.find((row) => row.state === "you") ?? stages.find((row) => row.state !== "done" && row.state !== "skipped" && row.state !== "todo");
  const merged = task.opened.filter((pull) => pull.state === "merged").length;
  return {
    ...base,
    state: on.move.nobody === Nobody.closedPull ? "stopped" : (current?.state ?? "other"),
    live: current?.live,
    trailing: several && task.opened.length > 0 ? `${merged} of ${task.opened.length} merged` : undefined,
    rows: [...stages, ...afterRows],
  };
}

/**
 * The stages of a landing through pull requests, as rows of the Land row: each with its state and time, and the pull
 * requests in it under it, a merged one under Merge. The stage in hand takes its one pull request's line and press,
 * or, with several, lists each as a row of its own named by its link.
 */
function pullStageRows(task: Task, on: On, pulls: { pull: Pull; row: StepRow }[], drafts: StepRow[], several: boolean): StepRow[] {
  const placed = (stage: string) => [
    ...pulls.filter(({ pull }) => (pull.state === "merged" ? PullStage.merge : stageOfPull(pull)) === stage).map(({ row }) => row),
    ...(stage === PullStage.open ? drafts : []),
  ];
  return pullLandingStages(task).map((stage): StepRow => {
    const row = landingStep(stage, on.now);
    const inIt = placed(stage.stage);
    if (stage.state !== StageState.now) {
      // A pull request ahead of the landing, or one past it, is named under the stage it is in, with its state.
      const names = pulls.filter(({ row: each }) => inIt.includes(each)).map(({ pull }) => `${pullName(pull)}: ${lowerFirst(pullStateOf(pull).text)}`);
      const named = names.length > 0 ? { ...row, about: `${stage.state === StageState.toCome ? "Here already: " : ""}${names.join("; ")}.` } : row;
      // A new draft of one of them waits on the user whatever stage the landing is in: the stage's row says it.
      const asked = pulls.find(({ pull, row: each }) => inIt.includes(each) && redrafted(task, pull))?.row;
      return asked ? { ...named, state: asked.state, live: asked.live, lead: asked.lead, cta: asked.cta, acts: asked.acts, opens: asked.opens } : named;
    }
    if (stage.stage === PullStage.tickets) return { ...row, state: "working", live: true, about: "The plugin moves the tickets and posts the QA plan." };
    const yours = inIt.find((each) => each.state === "you");
    const state: RowState = yours ? "you" : inIt.some((each) => each.state === "working") ? "working" : "other";
    const live = inIt.some((each) => each.live);
    if (inIt.length === 1) {
      // A stage with one thing is that thing: its row takes the thing's state, line, press and link.
      const [thing] = inIt as [StepRow];
      return { ...row, key: thing.key, state: thing.state, live: thing.live, lead: thing.lead, about: thing.about, cta: thing.cta, acts: thing.acts, link: thing.link, opens: thing.opens ?? row.opens };
    }
    if (stage.stage === PullStage.open && pulls.length === 0) {
      // Several drafts and none open yet: the stage's line names their repos, and no row repeats it.
      const repos = `${drafts.map((draft) => repoOfDraftPull(draft.key)).join(", ")}.`;
      return { ...row, ...draftsSaid(drafts), about: [drafts[0]!.about, repos].filter(Boolean).join(" ") };
    }
    return {
      ...row,
      ...(stage.stage === PullStage.open ? draftsSaid(drafts) : undefined),
      state,
      live,
      rows: several ? inIt.map((each) => (isDraftPull(each.key) ? { ...each, cta: undefined, acts: undefined } : { ...each, linkTitle: true, opens: each.cta && !each.acts ? each.opens : undefined })) : undefined,
    };
  });
}

/** What the Open stage says of several drafts, which all wait on the same thing: the user's press, or what holds them. */
function draftsSaid(drafts: readonly StepRow[]): Said {
  const { state, live, acts, cta } = drafts[0]!;
  const lead = `${count(drafts.length, "pull request")} drafted${state === "you" && !acts ? ", for you to open" : ""}.`;
  return { state, live: live ?? false, lead, cta: state === "you" && !acts ? "See the drafts" : cta, acts };
}

/** The state of the stage in hand while a fact outside the stages places the task: a command in the terminal, or what holds the session's turn. */
function factState(move: Move): RowState {
  if (move.fact === MoveFact.failed || move.fact === MoveFact.undelivered) return "stopped";
  return move.group === "needs-you" ? "you" : move.group === "working" ? "working" : "other";
}

/** A session that rests again where the plugin had sent it on, with no reason given: it goes on once the user says so. */
const restsUnsaid = (task: Task, move: Move): Said => ({ state: "you", lead: sentence(unsaidSaid(task, move)), about: "Let it go on, or tell it something.", cta: "Go on", acts: "send" });

/**
 * What sets the whole task aside, on the row of the stage in hand: a hold, a deferral, a workspace bb could not set up,
 * a card in the thread, a command that runs in the terminal, or what holds the session's turn.
 */
function setAside({ task, thread, move, now }: On): Said | null {
  if (move.fact === MoveFact.unsaid) return restsUnsaid(task, move);
  if (move.fact) return { state: factState(move), live: move.group === "working", lead: sentence(move.text) };
  const hold = task.hold;
  const deferred = isDeferredHold(hold) ? hold : null;
  if (deferred?.saved) {
    const first = task.asked?.first;
    const waits = first ? sentence(first.metAt === null ? `First: ${first.text}` : `It happened: ${first.text}`) : null;
    return { state: "held", lead: `Saved ${agoAt(deferred.at, now)} ago. Nothing started.`, about: [deferred.quote && `“${deferred.quote}”`, waits].filter(Boolean).join(" ") || undefined, cta: "Bring it back", acts: "bring-back" };
  }
  if (deferred) return { state: "held", lead: `Deferred ${agoAt(deferred.at, now)} ago.`, about: deferred.quote ? `“${deferred.quote}”` : "It asks nothing of you until you bring it back.", cta: "Bring it back", acts: "bring-back" };
  if (task.setupFailed && !thread.working) return { state: "you", lead: "bb could not set up the workspace.", about: sentence(task.setupFailed.reason) };
  if (thread.pending) return { state: "you", lead: "A card waits in the thread.", about: "Answer it in the chat." };
  if (hold && !thread.working) {
    const resumes = hold.resumes === "user";
    return { state: "held", lead: `${DECIDER[hold.by]} ${hold.how} it ${agoAt(hold.at, now)} ago.`, about: sentence(hold.why), cta: resumes ? "Resume" : undefined, acts: resumes ? "resume" : undefined };
  }
  return null;
}

/** What the row of the stage that draws the session's questions and Gos says of them: the first one, and how many follow. */
function askedSaid(task: Task): Said | null {
  const [first, ...rest] = waitingDecisions(task);
  if (!first) return null;
  const more = rest.length > 0 ? ` Then ${rest.length} more.` : "";
  return first.command !== null
    ? { state: "you", live: false, lead: "Needs your Go.", about: `${sentence(first.question)}${more}`, cta: "See the command" }
    : { state: "you", live: false, lead: "Question, for you to decide.", about: `${sentence(first.plain ?? first.question)}${more}`, cta: "See the question" };
}

/**
 * The move of the stage in hand while a question or a Go waits on another stage's row: the task's move without it, so no
 * row says it twice. A move of the user's, and a report or a draft the question holds, wait on that answer instead.
 */
function moveBeside(task: Task, thread: ThreadState, stage: string): Move {
  const [first] = waitingDecisions(task);
  const beside = moveOf({ ...task, decisions: task.decisions.filter((decision) => decision.status !== "waiting") }, thread);
  if (beside.group !== "needs-you" && !heldBy(task)) return beside;
  return { ...retold(beside, `Waits on your ${first?.command != null ? "Go" : "answer"} in ${stage}`), group: "waiting", ask: null, action: null, since: null };
}

/**
 * The row of a message drafted for Slack, while it waits on the user: its press shows the message on its sheet, on every
 * kind of task. A deferred task asks nothing until it comes back.
 */
function messageRow(task: Task): StepRow | null {
  if (task.outgoing?.status !== "waiting" || isDeferredHold(task.hold)) return null;
  // The sheet says where it goes: the row says only that it waits.
  return { key: MESSAGE_KEY, state: "you", title: "The message", lead: "Drafted, for you to send.", cta: "See the message", opens: "message" };
}

/**
 * The stage a drafted message waits under in the task's list, by its name: the stage in hand, the last one once every
 * stage is over. null on a mechanic task, which has no stages.
 */
export function messageStage(task: Task): string | null {
  if (task.kind === "mechanic") return null;
  const stages = stagesOf(task);
  return stages[stageIndex(stageInHand(task, false), stages.length)]!;
}

/** The index of the stage in hand among a list's stages: the last one once every stage is over. */
const stageIndex = (at: number, count: number) => Math.min(at, count - 1);

/** Where a mechanic task's report stands before it is written: on whatever holds the task, unless an act of the user's waits first. */
const reportState = (move: Move, asks: boolean): RowState => (asks ? "todo" : move.group === "resting" ? "todo" : factState(move));

/** A mechanic task has no stages: its acts, each a Go of the user's, and its report. */
function mechanicRows(task: Task, thread: ThreadState): StepRow[] {
  const move = moveOf(task, thread);
  const running = move.fact === MoveFact.runs || move.fact === MoveFact.prompts ? runningGo(task) : null;
  const acts = task.decisions.map((decision, index): StepRow => ({
    key: `act-${index}`,
    state: decision.id === running?.id ? factState(move) : decision.status === "waiting" ? "you" : decision.status === "withdrawn" ? "skipped" : "done",
    title: decision.why ?? decision.question,
    lead: decision.id === running?.id ? sentence(move.text) : decision.status !== "waiting" ? undefined : decision.command === null ? "Question, for you to decide." : "Needs your Go.",
    cta: decision.status !== "waiting" ? undefined : decision.command === null ? "See the question" : "See the command",
    opens: "build",
  }));
  const message = thread.archived ? null : messageRow(task);
  const report: StepRow = task.finished
    ? { key: "report", state: "done", title: "Report", about: task.finished.report }
    : { key: "report", title: "Report", ...(move.fact === MoveFact.unsaid ? restsUnsaid(task, move) : { state: reportState(move, task.decisions.some((each) => each.status === "waiting")), live: thread.working }) };
  const left = (task.finished?.left ?? []).map((item, index): StepRow => ({ key: `${LEFT_KEY}${index}`, state: "you", title: item, lead: "Left undone: start a task for it." }));
  return [...acts, ...(message ? [message] : []), report, ...left];
}

/** How the key of a row starts that names what a mechanic task left undone. */
export const LEFT_KEY = "left-";

const isLeft = (row: StepRow) => row.state !== "done" && row.state !== "skipped";

/** A stage that is over is one line, with only what is not done under it: its tab holds the rest, and its versions. */
function overStage(stage: StepRow): StepRow {
  const left = stage.rows?.filter(isLeft) ?? [];
  return { ...stage, trailing: undefined, rows: left.length > 0 ? left : undefined };
}

/** The task's workflow, as the rows of its one list; its times count to `now`, the moment it is drawn unless a test gives one. */
export function workflowOf(task: Task, state: ThreadState, now: number = Date.now()): StepRow[] {
  const thread = { ...state, now };
  if (task.kind === "mechanic") return mechanicRows(task, thread);
  // A stage at work always opens: its view starts with what works on it now, even before it holds anything to read.
  return stageRows(task, thread, now).map((stage) => (stage.state === "working" && !stage.opens ? { ...stage, opens: stage.key as ListTab } : stage));
}

/** The press of an ask that waits on a stage the task does not have in hand. */
const SEE: Partial<Record<AskKind, string>> = { plan: "See the plan", built: "See the report", agree: "See the answer", open: "See the draft", post: "See the replies", merge: "See the pull request" };

/** What a stage's row says in place of its own state. */
const saying = (stage: StepRow, said: Said): StepRow => ({ ...stage, live: undefined, lead: undefined, about: undefined, cta: undefined, acts: undefined, ...said });

/**
 * The stages, each saying what waits in its own tab. A question or a Go waits on the stage whose pane draws it (homeOf),
 * whatever stage is in hand; a drafted message waits under the stage in hand, the last one once every stage is over. A
 * hold, a failed setup or a card in the thread takes the row of the stage in hand.
 */
function stageRows(task: Task, thread: ThreadState, now: number): StepRow[] {
  const at = stageInHand(task, thread.archived === true);
  // A closed task and a deferred one ask nothing.
  const silent = thread.archived === true || isDeferredHold(task.hold);
  const question = silent ? null : askedSaid(task);
  const home = TAB_OF[homeOf(task)];
  const names = stagesOf(task);
  const inHand = stageIndex(at, names.length);
  const draw = (on: On) => (task.kind === "answer" ? [intentRow(on), buildRow(on), answerRow(on)] : [intentRow(on), buildRow(on), builtRow(on), landRow(on)]);
  const on: On = { task, thread, move: moveOf(task, thread), at, now };
  const homeAt = STAGE_TABS.indexOf(home);
  const drawn = draw(question && homeAt !== inHand ? { ...on, move: moveBeside(task, thread, names[homeAt]!) } : on);
  const aside = at < OVER || on.move.fact ? setAside(on) : null;
  const asks = silent ? [] : asksOf(task, thread.working, thread.open);
  const message = thread.archived ? null : messageRow(task);
  return drawn.map((own, index) => {
    const mine = index === inHand;
    let stage = index < at ? overStage(own) : own;
    const later = index > at ? asks.find((ask) => TAB_OF[ask.entry.pane] === stage.key && SEE[ask.entry.kind]) : undefined;
    if (later) stage = saying(stage, { state: "you", lead: sentence(later.text), cta: SEE[later.entry.kind] });
    if (mine && aside) stage = saying(stage, aside);
    if (question && index === homeAt) stage = { ...(mine && aside ? besideAside(stage, question) : saying(stage, question)), asks: true };
    if (!mine || !message) return stage;
    const asksItself = stage.asks || aside !== null || (stage.state === "you" && stage.cta !== undefined && stage.acts === undefined);
    const said = at >= OVER && !stage.asks ? { ...stage, lead: undefined } : asksItself ? stage : saying(stage, { state: "you" });
    return alsoSends({ ...said, rows: [message, ...(stage.rows ?? [])] });
  });
}

/** The tab of each stage, in the order of its rows; an answer task's Research is its Build. */
const STAGE_TABS: readonly ListTab[] = ["intent", "build", "built", "land"];

/** A row that sets the task aside and holds a question too: the press that resumes the task stays, and with none the question's shows. */
function besideAside(stage: StepRow, question: Said): StepRow {
  const too = question.cta === "See the command" ? "A Go waits too." : "A question waits too.";
  return { ...stage, state: stage.acts ? stage.state : "you", lead: `${stage.lead} ${too}`, cta: stage.cta ?? question.cta };
}

/** The stage row of a drafted message says so, after its own ask when it has one. */
function alsoSends(stage: StepRow): StepRow {
  if (stage.lead === MESSAGE_LEAD) return stage;
  return { ...stage, state: "you", lead: stage.lead ? `${stage.lead} ${MESSAGE_TOO}` : MESSAGE_LEAD };
}

/** Whether the row's See press opens the tab to a decision of the user's. */
const seesDecision = (row: StepRow, tab: ListTab): boolean => row.opens === tab && (row.asks === true || (row.state === "you" && row.cta !== undefined && row.acts === undefined));

/**
 * The first row whose See press opens the tab to a decision of the user's, a stage before its own rows. A row that waits
 * on the user with no See press (a card in the chat, a workspace bb could not set up) is decided elsewhere.
 */
export function waitingRow(rows: readonly StepRow[], tab: ListTab): StepRow | null {
  for (const row of rows) {
    const found = seesDecision(row, tab) ? row : waitingRow(row.rows ?? [], tab);
    if (found) return found;
  }
  return null;
}

/** Whether a decision of the user's waits in the tab: the tab closes once none does. */
export const waitsIn = (rows: readonly StepRow[], tab: ListTab): boolean => waitingRow(rows, tab) !== null;

/**
 * Whether a new wait leaves the user on the tab they are on (selected, a tab's id): only when everything that waits is
 * decided there, such as the interview's next question in the Intent tab. A wait elsewhere brings the list forward.
 * sending: a drafted message waits, which has a tab of its own.
 */
export function staysOnTab(selected: string | null, waiting: readonly TaskTabId[], sending = false): boolean {
  const tabs = [...waiting.map(tabOfPane), ...(sending ? [MESSAGE_KEY] : [])];
  return selected !== null && tabs.length > 0 && tabs.every((tab) => tab === selected);
}

/** Every closable tab of a task's list, by its id. */
export const LIST_TAB_IDS: readonly ListTab[] = ["intent", "build", "built", "land", "answer", "message"];

/** The keys of the stages of a landing through pull requests, which hold none or several pull requests and no one item. */
const PULL_STAGE_KEYS: readonly string[] = PULL_STAGES.map(({ stage }) => landingKey(stage));

/** Whether a row's press shows its view from the top, as a stage's own row does, with no item of its own to mark. */
export const showsFromTop = (key: string): boolean => (LIST_TAB_IDS as readonly string[]).includes(key) || PULL_STAGE_KEYS.includes(key);

/**
 * The tabs a decision was taken in since the list was last read, wherever the user took it (the tab, the chief's card,
 * GitHub): each waited then and waits no more, so it closes. A tab that never waited was opened to read, and stays.
 * The Intent tab waits through the whole interview, the moments Claude maps the next question included, until the
 * user agrees the intent: its questions come one after the other in the same tab. waiting is what to remember for the
 * next read.
 */
export function decidedTabs(waited: readonly ListTab[], rows: readonly StepRow[], task: Pick<Task, "interview">): { decided: ListTab[]; waiting: ListTab[] } {
  const waiting = LIST_TAB_IDS.filter((tab) => waitsIn(rows, tab) || (tab === "intent" && interviewRuns(task.interview)));
  return { decided: waited.filter((tab) => !waiting.includes(tab)), waiting };
}
