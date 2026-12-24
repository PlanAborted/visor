// What each pane shows, as data: per pane, its sections in order, each open,
// folded under "For reference", or hidden, by a rule on the task. A pane reads
// goal, then what the user decides (Pane.tsx); an open section is evidence for
// the pane's own decision, so it is open only when it changes that decision.
// The Build tab is the exception: the plan itself is open in every state.
//
// Each fact is drawn once. Every field a pane's schema can hold has exactly one
// slot: a section row, a part of the frame (goal, notice, band, asks), another
// pane, or dropped. A value worked out from a field (a count, the move line)
// counts as that field. A field split by state names each part after a colon
// ("decisions:waiting"). test/sections.test.ts checks every schema field is
// placed once, and what each pane opens for a given task.
import { CheckingState, count, type AnswerArtifact, type BuiltArtifact, type KeptDraft, type PeerDraft, type PlanArtifact, type Task } from "../model/index.js";
import { draftsLeft } from "../read/asks.js";
import { awaitsAgreement, currentOf, isAgreed } from "../read/interview.js";
import { drawsAny, drawsSteps } from "../read/mermaid.js";
import { hasLanded, progressOf } from "../read/move.js";
import { Form } from "./ui/forms.js";

export type Show = "open" | "fold" | "hidden";

/** One section of a pane, and the rule on what the pane shows (a task, a review) that opens, folds or hides it. */
export interface SectionRow<Id extends string, On> {
  id: Id;
  label: string | ((on: On) => string);
  /** Which of the five forms draws it (ui/forms.ts). */
  form: Form;
  when: (on: On) => Show;
  /** The schema fields it draws, and no other row or slot of its pane draws them. */
  fields: readonly string[];
  /** What it draws carries its own labels: the pane draws it with no heading of its own, so no label heads another. */
  bare?: true;
  /** It is the pane's own matter (the steps, the text that goes out in the user's name): a tab never shortens it to a line. */
  whole?: true;
}

/** Where a pane's fields go that are not in a section row: a part of the frame, another pane, or nowhere. */
export interface FrameMap {
  /** The parts of the frame, each with the fields it draws. */
  slots: Record<string, readonly string[]>;
  /** Fields another pane draws, by that pane. */
  elsewhere?: Record<string, readonly string[]>;
  /** Fields no pane draws: machinery, or a fact another field already says. */
  dropped: readonly string[];
}

/** A pane opens at most this many sections under its decision. One more folds under For reference. */
export const OPEN_BUDGET = 5;

export interface Shown<Id extends string> {
  open: { id: Id; label: string; bare?: true; whole?: true }[];
  fold: { id: Id; label: string; bare?: true }[];
}

/** A pane's sections, in the table's order: the open ones, then the ones under For reference. */
export function sectionsOf<Id extends string, On>(rows: readonly SectionRow<Id, On>[], on: On): Shown<Id> {
  const shown: Shown<Id> = { open: [], fold: [] };
  for (const row of rows) {
    const show = row.when(on);
    if (show === "hidden") continue;
    const section = { id: row.id, label: typeof row.label === "string" ? row.label : row.label(on), ...(row.bare ? { bare: true as const } : {}), ...(row.whole ? { whole: true as const } : {}) };
    if (show === "open" && shown.open.length < OPEN_BUDGET) shown.open.push(section);
    else shown.fold.push(section);
  }
  return shown;
}

// ── The Intent tab: what the user means, read in full before they answer or agree ──

const settledCount = (task: Task) => task.interview?.branches.filter((branch) => branch.state === "answered" || branch.state === "settled" || (branch.state === "dropped" && branch.whose === "user")).length ?? 0;

export type IntentSection = "brief" | "grounding" | "criteria" | "judged" | "questions";

/** A question of the user's waits on the Intent tab. */
const asking = (task: Task) => currentOf(task.interview) !== null;

// Everything here is what the answer or the yes rests on, so every section is open, but the brief and the grounding
// fold while a question waits.
export const INTENT_SECTIONS: readonly SectionRow<IntentSection, Task>[] = [
  // What the task is about: it carries its own heading and version. It folds while a question waits, which comes first.
  { id: "brief", form: Form.fold, label: "What this task is about", when: (task) => (!task.brief ? "hidden" : asking(task) ? "fold" : "open"), fields: ["brief"], bare: true },
  // What the brief and the questions rest on: who uses the outcome, the end person, and each source. Their today and after open the brief.
  // It folds while a question waits: the question's own fold names the parts it rests on.
  { id: "grounding", form: Form.fold, label: "What it rests on", when: (task) => (!task.grounding ? "hidden" : asking(task) ? "fold" : "open"), fields: ["grounding"] },
  // The ticket's criteria as Claude restated them, each over the ticket's own words.
  {
    id: "criteria", form: Form.checklist,
    label: (task) => `The ticket's criteria, ${task.interview?.criteria.length ?? 0}`,
    when: (task) => ((task.interview?.criteria.length ?? 0) === 0 ? "hidden" : "open"),
    fields: ["interview.criteria"],
  },
  // Once agreed, how the work is judged done. Before that, the ask to agree draws these parts itself.
  {
    id: "judged", form: Form.checklist,
    label: "How you judge it done",
    when: (task) => (isAgreed(task.interview) && task.interview?.understanding ? "open" : "hidden"),
    fields: ["interview.understanding.done:agreed", "interview.understanding.notWanted:agreed", "interview.understanding.touches:agreed"],
    bare: true,
  },
  // Each answer the interview settled, which the user can change, each fact from the code, and each question Claude dropped.
  {
    id: "questions", form: Form.fold,
    label: (task) => `Questions and answers, ${settledCount(task)}`,
    when: (task) => (settledCount(task) > 0 ? "open" : "hidden"),
    fields: ["interview.branches:settled"],
  },
];

/** The Intent tab's sections while an ask of its own is on its sheet: what the sheet draws already is left out. */
export function intentBesideSheet(task: Task): Shown<IntentSection> {
  const drawn: readonly IntentSection[] = awaitsAgreement(task.interview) ? ["brief", "grounding", "criteria", "questions"] : ["questions"];
  const { open, fold } = sectionsOf(INTENT_SECTIONS, task);
  const left = <Each extends { id: IntentSection }>(each: Each) => !drawn.includes(each.id);
  return { open: open.filter(left), fold: fold.filter(left) };
}

/** The fields of a task that are not the Intent tab's or the Build tab's: each artifact's own pane draws them. */
const ARTIFACT_PANES = {
  plan: ["plan", "tier"],
  built: ["built", "land", "landing", "landTrail", "repos:reported"],
  answer: ["answer", "replaced"],
  pulls: ["pulls", "replies", "opened"],
} as const;

/** A task's fields that no pane draws, for the Intent and the Build tab alike. */
const TASK_DROPPED = [
  // The kind picks the task's panes and its report: it restates no fact.
  "kind",
  // A work folder keeps what its tasks ask with the user: the chief's queue reads it, and no pane restates it.
  "work",
  // Where the task's time went is the chief's measure: no pane restates it.
  "phases",
  // The group says where a part's landing goes: the landing reads it, and no pane draws it.
  "group",
  // Whether the chief heard that work left keeps the task open is the plugin's own record: the chief brings it to the user.
  "leftTold",
  // A wait tied with visor_wait is the chief's to see in its picture of the open waits; a step's own wait shows on its step.
  "waits",
  // A wait on the plugin's ticket reads is the move's and the chief's: it ends by itself once the reads end.
  "reads",
  // Answered questions are the Decisions page's records.
  "decisions:answered",
  // The session's own copy of the ask, which the Chat tab shows as the first message: the list says what the task does.
  "interview.ask",
  "interview.asStated",
  "interview.changedAt",
  "interview.statedAt",
  "interview.agreed",
  "qaPosted",
  "mergeHandled",
  // A task opened again shows it in its move and its steps: the words that opened it are the session's to read.
  "reopened",
  // Since when the session works on an answer: each held artifact's own pane says that it waits (HeldNote in StageParts.tsx).
  "settling",
  "carry",
  "resets",
  // The own card's Steps checklist mirrors the steps, which the pane shows: a failed write is said to the session.
  "cardSteps",
  "lastWords",
  // The texts of the messages proposed and sent are the report check's record: the pane shows the message itself.
  "messageTexts",
  "messages",
  // The task's Messages tab draws the Slack threads and the drafted message (app/MessagesTab.tsx).
  "slack",
  "outgoing",
  // A mechanic task's report is its closed row's move (finalMoveOf in read/move.ts): no pane restates it.
  "finished",
  // When the build started picks whether the Build tab shows (taskPaneShows): no pane restates it.
  "buildStarted",
];

/** The goal: the task's list opens on it once agreed (app/TaskHead.tsx), and no tab heads with it. */
const GOAL = ["intent", "interview.understanding.purpose"];
/** The list opens on what the task does: of what the chief started it on, only the summary shows. */
const LIST = [...GOAL, "asked"];

export const INTENT_FRAME: FrameMap = {
  slots: {
    // The question the user answers now, or the intent written back with its parts for their yes.
    asks: [
      "interview.branches:open",
      "interview.understanding.done:unagreed",
      "interview.understanding.notWanted:unagreed",
      "interview.understanding.touches:unagreed",
    ],
  },
  elsewhere: {
    list: LIST,
    task: ["keys", "tickets", "cardText", "decisions:waiting", "decisions:withdrawn", "hold", "setupFailed", "steps", "checking", "repos:unreported"],
    ...ARTIFACT_PANES,
  },
  dropped: TASK_DROPPED,
};

// ── The Build tab: take my move, or see there is none ────────────────────

const withdrawnCount = (task: Task) => task.decisions.filter((decision) => decision.status === "withdrawn").length;

export type TaskSection = "steps" | "check" | "graph" | "diff" | "withdrawn" | "sources";

export const TASK_SECTIONS: readonly SectionRow<TaskSection, Task>[] = [
  // The order the work reaches the user in, drawn from the steps: shown on every change task with steps.
  {
    id: "steps", form: Form.checklist, whole: true,
    label: (task) => `Steps, ${progressOf(task.steps, hasLanded(task)).done} of ${task.steps.length} done`,
    // The steps say where the task stands: they stay in view under any ask, and are the pane's evidence when none waits.
    when: (task) => (task.steps.length === 0 ? "hidden" : "open"),
    fields: ["steps"],
  },
  // The last report's check: each repo's commit and command, and its outcome once it ended. Open while it runs or
  // after it refused the report; once it passed, the Evaluate tab holds the report, and the check is reference.
  {
    id: "check", form: Form.checklist,
    label: (task) => `Check, ${task.checking?.state ?? ""}`,
    when: (task) => (!task.checking ? "hidden" : task.checking.state === CheckingState.passed ? "fold" : "open"),
    fields: ["checking"],
  },
  // The steps as a graph of repos and waits, drawn from the steps: shown only when that says more than the list.
  { id: "graph", form: Form.diagram, label: "Steps and what they wait on", when: (task) => (drawsSteps(task.steps) ? "open" : "hidden"), fields: [], bare: true },
  // The diff of the thread's own repo, then of each linked one; once a report exists, the Evaluate tab draws it.
  // An answer task changes no repo: it has no diff.
  { id: "diff", form: Form.fold, label: "Diff", when: (task) => (task.kind === "change" && !task.built && (task.steps.length > 0 || task.plan) ? "fold" : "hidden"), fields: ["repos:unreported"] },
  // Each question the session withdrew, with why it no longer applies. It is reference: the asks hold what waits.
  {
    id: "withdrawn", form: Form.fold,
    label: (task) => `Withdrawn questions, ${withdrawnCount(task)}`,
    when: (task) => (withdrawnCount(task) > 0 ? "fold" : "hidden"),
    fields: ["decisions:withdrawn"],
  },
  // What the session and its helper agents receive, read from the machine when it opens: reference once the task is sized.
  { id: "sources", form: Form.fold, label: "What Claude was given", when: (task) => (task.steps.length > 0 || task.plan ? "fold" : "hidden"), fields: [] },
];

export const TASK_FRAME: FrameMap = {
  slots: {
    notice: ["keys", "tickets", "cardText"],
    asks: ["decisions:waiting"],
    // The move line names whose move it is and points at a step or a repo; a held task's move says who held it and why,
    // and a task whose workspace bb could not set up says so.
    move: ["hold", "setupFailed"],
  },
  elsewhere: {
    list: LIST,
    // What the user means, and everything it rests on.
    intent: [
      "brief",
      "grounding",
      "interview.criteria",
      "interview.branches:open",
      "interview.branches:settled",
      "interview.understanding.done:unagreed",
      "interview.understanding.notWanted:unagreed",
      "interview.understanding.touches:unagreed",
      "interview.understanding.done:agreed",
      "interview.understanding.notWanted:agreed",
      "interview.understanding.touches:agreed",
    ],
    ...ARTIFACT_PANES,
  },
  dropped: TASK_DROPPED,
};

// ── The Build tab: the user's choices are asks; the plan itself stays open in every state ──

export type PlanSection = "approach" | "steps" | "notDoing" | "risk" | "diagrams" | "context" | "doubts" | "revisions";

/** The revision that made this version, if a revision made it: the status line says it. */
const latestRevision = ({ version, revisions }: PlanArtifact) => revisions.find((revision) => revision.version === version) ?? null;
/** The revisions before this version: reference. */
export const earlierRevisions = ({ version, revisions }: PlanArtifact) => revisions.filter((revision) => revision.version !== version);

/** What a step back withdrew says beside it: why, and that the session writes it again. */
export const withdrawnLine = ({ status, note }: { status: string; note: string | null }): string | null => (status === "withdrawn" ? `Withdrawn: ${note ?? "a step back took it back."}` : null);

/** The plan's state as the status line says it: a send-back and its note, a note added to an approval, and why this version changed. */
export function planStateLines(plan: PlanArtifact): string[] {
  const who = plan.by === "chief" ? "The chief" : "You";
  const noted = plan.note ? `: ${plan.note}` : ".";
  const revision = latestRevision(plan);
  return [
    plan.status === "sent-back" ? `${who} sent it back${noted}` : null,
    withdrawnLine(plan),
    plan.status === "approved" && plan.note ? `${who} added${noted}` : null,
    revision ? `Changed in v${revision.version}: ${revision.why}` : null,
  ].filter((line) => line !== null);
}

/** The claims a plan rests on that do not hold: the Risk section draws them. */
export const failingDoubts = ({ body }: PlanArtifact) => body.doubts.filter((doubt) => !doubt.holds);
/** The claims a plan rests on that hold: reference. */
export const heldDoubts = ({ body }: PlanArtifact) => body.doubts.filter((doubt) => doubt.holds);

// The plan itself is open whatever its state: how it goes about it, its steps, what it leaves out, its risk and its
// diagrams. It is what the work follows once the plan is decided: one that waits is its sheet (PLAN_SHEET). These five are the
// open budget. What the plan rests on, the doubts that hold and the revisions are looked up later: they fold.
export const PLAN_SECTIONS: readonly SectionRow<PlanSection, PlanArtifact>[] = [
  { id: "approach", form: Form.checklist, label: "How it goes about it", when: ({ body }) => (body.approach.length > 0 ? "open" : "hidden"), fields: ["body.approach"] },
  { id: "steps", form: Form.checklist, whole: true, label: ({ body }) => count(body.steps.length, "step"), when: () => "open", fields: ["body.steps"] },
  {
    id: "notDoing", form: Form.checklist,
    label: "Leaves out",
    // A file a rename keeps with its old name is left out too.
    when: (plan) => (plan.body.notDoing.length > 0 || plan.body.renames.some((rename) => rename.left.length > 0) ? "open" : "hidden"),
    fields: ["body.notDoing", "body.renames"],
  },
  // How far a mistake reaches and whether a revert undoes it, the one-way line first.
  // Each change to what a real system holds, with the step that proposes it for the user's Go, or why none does.
  { id: "risk", form: Form.checklist, label: "Risk", when: () => "open", fields: ["body.risk", "body.realSystems"] },
  // The four diagrams as planned, each drawn open with its name (Structure.tsx), so the section adds no heading over it.
  {
    id: "diagrams", form: Form.diagram,
    label: "Diagrams",
    when: ({ body }) => (drawsAny(body) ? "open" : "hidden"),
    fields: ["body.structure", "body.outline", "body.er", "body.changesData", "body.diagram", "body.flow", "body.rules", "body.states"],
    bare: true,
  },
  { id: "context", form: Form.fold, label: "What it rests on", when: ({ body }) => (body.context.length > 0 ? "fold" : "hidden"), fields: ["body.context"] },
  // Each claim the plan rests on, those that do not hold first and marked; the label counts them.
  {
    id: "doubts", form: Form.checklist,
    label: (plan) => `Doubts, ${plan.body.doubts.length}${failingDoubts(plan).length > 0 ? `, ${failingDoubts(plan).length} not holding` : ""}`,
    when: ({ body }) => (body.doubts.length > 0 ? "fold" : "hidden"),
    fields: ["body.doubts"],
  },
  // How the plan changed before this version: the session keeps it true to the work, and says why each time.
  {
    id: "revisions", form: Form.fold,
    label: (plan) => count(earlierRevisions(plan).length, "earlier revision"),
    when: (plan) => (earlierRevisions(plan).length > 0 ? "fold" : "hidden"),
    fields: ["revisions:earlier"],
  },
];

export const PLAN_FRAME: FrameMap = {
  slots: {
    header: ["version"],
    // Who let it proceed.
    band: ["status", "by"],
    // One open line under the band: the note of a send-back or an approval, and why this version changed.
    status: ["note", "revisions:latest"],
    asks: ["body.decisions", "choices"],
  },
  // The stakes set the tier, which the band names, and the plan's own tier only gates a step.
  // The plan's own intent stands as the goal on the task's list, on a task with no agreed intent (read/workflow.ts).
  elsewhere: { list: ["body.intent"] },
  // What the plan is for, and what an earlier version took and held, are read only by the plan that waits (PLAN_SHEET).
  dropped: ["kind", "body.stakes", "body.purpose", "tier", "taken", "before"],
};

// ── The Evaluate tab: the done-when answers lead the evidence for Accept, and the departures are read beside them ──

export type BuiltSection = "doneWhen" | "approach" | "drifts" | "internals" | "checks" | "unverified" | "notDone" | "after" | "followUps" | "seen" | "diagrams" | "tryIt" | "diff" | "reviewed";

/** The checks the session ran that are not already a done-when line's test: the line draws that one. A failed check always stays, as the line's test shows no outcome. */
export function ownChecks(body: BuiltArtifact["body"]): BuiltArtifact["body"]["checks"] {
  const tested = new Set(body.doneWhen.flatMap((answer) => answer.evidence.flatMap((evidence) => (evidence.kind === "test" ? [evidence.command.trim()] : []))));
  return body.checks.filter((check) => !check.passed || !tested.has(check.command.trim()));
}

export const BUILT_SECTIONS: readonly SectionRow<BuiltSection, BuiltArtifact>[] = [
  // The user's own done-when lines, one each with its mark, a line not met first, then one line summing those that did
  // not run on the laptop: accepting is reading this list. A line's proof opens on its press, and names the pictures it
  // cites, which Seen working draws.
  {
    id: "doneWhen", form: Form.checklist,
    label: "Done when",
    when: (built) => (built.body.doneWhen.length > 0 ? "open" : "hidden"),
    fields: ["body.doneWhen"],
  },
  // How the work did it, in a few plain lines: the user reads it beside the diff.
  { id: "approach", form: Form.checklist, label: "How it did it", when: (built) => (built.body.approach.length > 0 ? "open" : "hidden"), fields: ["body.approach"] },
  // Where the work departs from the plan: the user reads how far it kept to it, and the chief judges them under Automatic.
  { id: "drifts", form: Form.checklist, label: "Departs from the plan", when: (built) => (built.body.drifts.length > 0 ? "open" : "hidden"), fields: ["body.drifts"] },
  // The choices the plan did not fix and that are no drift: read on a press, never decided.
  { id: "internals", form: Form.fold, label: "Internal choices", when: (built) => (built.body.internals.length > 0 ? "fold" : "hidden"), fields: ["body.internals"] },
  // The plugin's own run of the project's check, then what the session ran beyond it and beyond the done-when tests.
  {
    id: "checks", form: Form.checklist,
    label: "Checks",
    when: (built) => (built.ran.length > 0 || ownChecks(built.body).length > 0 ? "open" : "hidden"),
    fields: ["ran", "body.checks"],
  },
  // What the session did not see work makes the report wait on a judge (builtWaits): it is read before Accept.
  { id: "unverified", form: Form.checklist, label: "Not verified", when: (built) => (built.body.unverified.length > 0 ? "open" : "hidden"), fields: ["body.unverified"] },
  // A real-system change no step made makes the report the user's (builtIsUsers): it is read before Accept.
  { id: "notDone", form: Form.checklist, label: "Not in this change", when: (built) => (built.body.notDone.length > 0 ? "open" : "hidden"), fields: ["body.notDone"] },
  // The steps that run only once the task landed: the plugin sends the session on to them then, and the task stays open until they are done.
  { id: "after", form: Form.checklist, label: "After it lands", when: (built) => (built.after.length > 0 ? "open" : "hidden"), fields: ["after"] },
  // Work for later that the intent does not ask for: read on a press, and it keeps the report from no one.
  { id: "followUps", form: Form.fold, label: "For later", when: (built) => (built.body.followUps.length > 0 ? "fold" : "hidden"), fields: ["body.followUps"] },
  // Every picture shows open, once, whatever line cites it: a picture is what the user sees working at a glance.
  { id: "seen", form: Form.fold, label: "Seen working", when: (built) => (built.body.media.length > 0 ? "open" : "hidden"), fields: ["body.media"] },
  // The four diagrams as built, each one row that opens on a press (Structure.tsx).
  {
    id: "diagrams", form: Form.diagram,
    label: "As built",
    when: (built) => (drawsAny(built.body) ? "open" : "hidden"),
    fields: ["body.structure", "body.outline", "body.er", "body.diagram", "body.flow", "body.rules", "body.states"],
    bare: true,
  },
  // How to try it and the task's diff (the Build tab hands it here once a report exists) are reference: the
  // done-when lines carry the proof.
  { id: "tryIt", form: Form.fold, label: "Try it", when: (built) => (built.body.tryIt.length > 0 ? "fold" : "hidden"), fields: ["body.tryIt"] },
  { id: "diff", form: Form.fold, label: "Diff", when: () => "fold", fields: [] },
  {
    id: "reviewed", form: Form.checklist,
    label: (built) => count(built.body.reviewedBy.length, "review"),
    when: (built) => (built.body.reviewedBy.length > 0 ? "fold" : "hidden"),
    fields: ["body.reviewedBy"],
  },
];

export const BUILT_FRAME: FrameMap = {
  slots: {
    header: ["version"],
    band: ["status", "by"],
    notice: ["note"],
  },
  // visible only asks the session for a picture.
  // ahead only decides which repos get a pull request draft (move.ts).
  // The outcome and the changes restate the goal and the diff in the session's words: the diagrams and the diff say
  // what changed. The plugin still reads the outcome (domains/build).
  // landTitle is the squash title the landing gives the land command, checked against the project's rule (read/title.ts).
  // names only completes the question of the report's sheet and of the merge's.
  // before is what the report that waits is read against (BUILT_SHEET).
  dropped: ["kind", "before", "body.visible", "ahead", "body.outcome", "body.names", "body.changes", "body.landTitle"],
};

// ── The Answer tab: what an answer task found or drafted, agreed with or replied to ──

export type AnswerSection = "shown" | "doneWhen" | "findings" | "document" | "unknowns" | "read";

export const ANSWER_SECTIONS: readonly SectionRow<AnswerSection, AnswerArtifact>[] = [
  // The mockups and pictures of what the answer found or proposes come first: the user reads them before the lines.
  { id: "shown", form: Form.fold, label: "How it looks", when: ({ body }) => (body.mockups.length + body.media.length > 0 ? "open" : "hidden"), fields: ["body.mockups", "body.media"] },
  // The user's own done-when lines, each met or not with its evidence: agreeing is reading this list.
  { id: "doneWhen", form: Form.checklist, label: "Done when", when: ({ body }) => (body.doneWhen.length > 0 ? "open" : "hidden"), fields: ["body.doneWhen"] },
  { id: "findings", form: Form.checklist, label: "Found", when: ({ body }) => (body.findings.length > 0 ? "open" : "hidden"), fields: ["body.findings"] },
  // The draft or the report, drawn whole: it is what the user agrees with.
  { id: "document", form: Form.fold, label: "In full", when: ({ body }) => (body.document ? "open" : "hidden"), fields: ["body.document"] },
  // What stays unknown changes whether the user agrees.
  { id: "unknowns", form: Form.checklist, label: "Not known", when: ({ body }) => (body.unknowns.length > 0 ? "open" : "hidden"), fields: ["body.unknowns"] },
  { id: "read", form: Form.fold, label: "What Claude read", when: () => "fold", fields: ["body.read"] },
];

export const ANSWER_FRAME: FrameMap = {
  slots: {
    header: ["version"],
    band: ["status"],
    // The answer in one sentence, read against the goal; a reply the user sent stands under it.
    notice: ["body.answer", "note"],
    // The change the answer leads to, on the Build this press beside End the task, and the change task the press started.
    action: ["body.change", "buildThread"],
  },
  dropped: ["kind"],
};

// ── The Land tab: open, then merge ─────────────────────────────

export type PullsSection = "opened" | "replies" | "drafts" | "changes";

export const PULLS_SECTIONS: readonly SectionRow<PullsSection, Task>[] = [
  { id: "opened", form: Form.checklist, whole: true, label: "Pull requests", when: (task) => (task.opened.length > 0 ? "open" : "hidden"), fields: ["opened"] },
  {
    id: "replies", form: Form.ask, whole: true,
    label: (task) => `${task.replies?.body.replies.length === 0 ? "Correction of the description" : "Replies to the review"} on ${task.replies?.body.repo ?? ""}`,
    when: (task) => (task.replies ? "open" : "hidden"),
    fields: ["replies"],
  },
  { id: "drafts", form: Form.ask, whole: true, label: "Drafts", when: (task) => (draftsLeft(task).length > 0 ? "open" : "hidden"), fields: ["pulls"] },
  // What the drafts carry, read before Open without a switch to Built: the plugin's run of the project's check and
  // the task's diff. Once every pull request is open, GitHub shows it.
  { id: "changes", form: Form.fold, label: "What it changes", when: (task) => (task.kind === "change" && draftsLeft(task).length > 0 ? "fold" : "hidden"), fields: [] },
];

/**
 * One opened pull request is one row: its state, checks, review, comments, conflict and block, the wait its failed
 * checks hold, its link, how it differs from its draft with Update and Leave it as it is, and Merge. The base, a change request, which run failed
 * and what the worktree holds to push only move the task (the plugin pushes it once the session rests); the merge commit is what
 * the task's diff shows once it merged; the head shows in the Merge press, which merges that commit alone. Who approved it shows on its merge sheet (MERGE_SHEET).
 */
export const PULL_ROW: FrameMap = {
  slots: { row: ["repo", "url", "state", "checks", "review", "comments", "conflict", "blocked", "outside", "readAt"], differs: ["differs"], merge: ["head"] },
  dropped: ["number", "base", "approvedBy", "changesAsked", "failedRun", "push", "mergeCommit", "draftVersion"],
};

/** The drafts as a whole: one decision, Open, over every draft. */
export const DRAFTS_FRAME: FrameMap = {
  slots: { band: ["status"], notice: ["note"], drafts: ["body", "left"] },
  dropped: ["kind", "version"],
};

/** The replies as a whole: the repo in the section's label, one card per reply, the corrections of the description, and Post. */
export const REPLIES_FRAME: FrameMap = {
  slots: { label: ["body.repo"], cards: ["body.replies"], corrections: ["body.description", "described"], toggles: ["kept"], band: ["status"], notice: ["note"] },
  dropped: ["kind", "version"],
};

/** One reply's card. */
export const REPLY_CARD: FrameMap = {
  slots: { card: ["reviewer", "where", "comment", "reply", "asks"] },
  // The thread id only addresses the post. The reply leads with what was done, so what the commits changed would say it twice.
  dropped: ["thread", "change"],
};

/** One drafted pull request: the text that goes out in the user's name. */
export type DraftSection = "why" | "reviewers" | "danger" | "template" | "changes" | "qa" | "body";

export const DRAFT_SECTIONS: readonly SectionRow<DraftSection, KeptDraft>[] = [
  // The body says why in the words that go out: the session's own reason is reference.
  { id: "why", form: Form.fold, label: "Why", when: () => "fold", fields: ["why"] },
  { id: "reviewers", form: Form.checklist, label: "Asks for review", when: (draft) => (draft.reviewers.length > 0 ? "open" : "hidden"), fields: ["reviewers"] },
  // A merge a revert undoes carries no danger worth a line.
  { id: "danger", form: Form.checklist, label: "Merge danger", when: (draft) => (draft.risk.reversible ? "hidden" : "open"), fields: ["risk:oneWay"] },
  // A repo with no template is said before Open, never a silent change of shape; a template followed is the body's label.
  { id: "template", form: Form.checklist, label: "No pull request template", when: (draft) => (draft.template === null && draft.body !== "" ? "open" : "hidden"), fields: ["template"] },
  // The body is the text that goes out in the user's name: it is read before Open, open. It holds what changed and
  // the QA plan; a draft made before bodies followed the template has none, and shows them one press away.
  {
    id: "body", form: Form.fold,
    label: (draft) => (draft.template ? `Body, in ${draft.template}` : "Body"),
    when: (draft) => (draft.body !== "" ? "open" : "hidden"),
    fields: ["body"],
  },
  { id: "changes", form: Form.checklist, label: (draft) => `What changed, ${draft.changes.length}`, when: (draft) => (draft.body === "" ? "fold" : "hidden"), fields: ["changes"] },
  { id: "qa", form: Form.checklist, label: (draft) => `QA plan, ${draft.qa.length}`, when: (draft) => (draft.body === "" && draft.qa.length > 0 ? "fold" : "hidden"), fields: ["qa"] },
];

export const DRAFT_FRAME: FrameMap = {
  // The base shows only when it is not main; the repo only when the drafts span repos.
  slots: { header: ["title", "repo", "base"] },
  // The sections are the session's fill of the template: the body draws them as they go out.
  dropped: ["risk:reversible", "sections"],
};

// ── A drafted review of a colleague's pull request ───────────────────────

export type ReviewSection = "comments" | "unchecked" | "checked";

export const REVIEW_SECTIONS: readonly SectionRow<ReviewSection, PeerDraft>[] = [
  { id: "comments", form: Form.checklist, label: (draft) => `Comments, ${draft.comments.length}`, when: (draft) => (draft.comments.length > 0 ? "open" : "hidden"), fields: ["comments"] },
  // What was not checked changes how closely the user reads; what was checked does not.
  { id: "unchecked", form: Form.checklist, label: "Not checked", when: (draft) => (draft.unchecked.length > 0 ? "open" : "hidden"), fields: ["unchecked"] },
  { id: "checked", form: Form.fold, label: "What Claude checked", when: () => "fold", fields: ["checked"] },
];

export const REVIEW_FRAME: FrameMap = {
  // The verdict is Claude's recommendation on the send; the body is the text that goes out with it.
  slots: { goal: ["does"], final: ["verdict", "body"] },
  dropped: [],
};

// ── The chief's pane: a decision the chief took in the user's place ──────

/** One row of Decided for you: the question and the choice, one Take it back, and one fold. */
export const CHIEF_RECORD: FrameMap = {
  slots: { row: ["task", "question", "choice"], decision: ["overruled"], fold: ["precedent", "reason"] },
  dropped: [
    // The list is the chief's decisions, which a revert undoes, so who and whether it is reversible say nothing.
    "by",
    "reversible",
    // The options offered and whether the choice was the recommended one belong to the user's own record.
    "options",
    "recommended",
    "guess",
    "note",
    "kind",
    "keys",
    "id",
    "at",
    "threadId",
    "source",
    // What Take it back reopens: the plugin's key, not the user's reading.
    "item",
  ],
};

// ── The sheet: where each kind of ask draws its fields (app/asks) ────

/** The sheet's slots (ui/Sheet.tsx), in the order it draws them. */
export type SheetSlot = "quiet" | "question" | "why" | "unchecked" | "choice" | "proof" | "decided" | "follows" | "presses";

/** Where one kind of ask draws the fields of its record on the sheet. */
export interface SheetMap extends Omit<FrameMap, "slots"> {
  slots: { [Slot in SheetSlot]?: readonly string[] };
}

/** A question: a decision with no command. */
export const QUESTION_SHEET: SheetMap = {
  slots: {
    quiet: ["askedAt", "reversible"],
    // The plain words are the question when the session gave them; its own words then stand under the proof.
    question: ["plain", "question:asked"],
    why: ["whyNow"],
    unchecked: ["rests:none or gone"],
    choice: ["options", "reason"],
    proof: ["rests:found", "question:exact"],
    presses: ["choice", "note"],
  },
  dropped: [
    "id",
    "status",
    // The question in a few words is its row's (read/row.ts): the sheet asks it whole.
    "short",
    // Known only once it is answered or withdrawn, and the sheet shows one that waits.
    "answeredBy",
    "answeredAt",
    "quote",
    "why",
    // A Go's own.
    "command",
    "go",
    "text",
    "terminal",
    "goEnd",
    // The plugin's: what a step back withdraws, what the chief may answer from, and what a switch's answer starts.
    "phase",
    "precedent",
    "toChange",
  ],
};

/** A Go: a decision whose command the press runs. */
export const GO_SHEET: SheetMap = {
  slots: {
    quiet: ["askedAt", "go:wayBack"],
    question: ["question"],
    why: ["whyNow"],
    unchecked: ["go:none"],
    proof: ["text", "command", "go:does", "go:checks"],
    follows: ["go:takes"],
    // The target is ticked above the bar, whose two presses stand for Go and No.
    presses: ["go:target", "options", "choice", "note"],
  },
  dropped: [
    "id",
    // A question's row: a Go names its target.
    "short",
    "status",
    // Known only once it is answered or withdrawn, and the sheet shows one that waits.
    "answeredBy",
    "answeredAt",
    "quote",
    "why",
    "terminal",
    "goEnd",
    // Always false on a Go: whether a way back exists is go's own.
    "reversible",
    // A question's own.
    "plain",
    "reason",
    "rests",
    // The plugin's.
    "phase",
    "precedent",
    "toChange",
  ],
};

/** The interview's question, and the intent written back. */
export const ANSWER_SHEET: SheetMap = {
  slots: {
    quiet: ["statedAt"],
    // The question that waits fills the question, its choice and its proof; the ones before it are what was decided.
    question: ["branches:waiting", "understanding.purpose"],
    proof: ["understanding.done", "understanding.notWanted", "understanding.touches", "criteria"],
    decided: ["branches:decided"],
  },
  dropped: [
    // The ask is in the chat, as the task's first message.
    "ask",
    "asStated",
    "changedAt",
    // The sheet shows an intent that waits for the yes.
    "agreed",
  ],
};

/** A plan that waits. */
export const PLAN_SHEET: SheetMap = {
  slots: {
    // The steps that a revert does not undo are named beside the version, before anything else is read.
    quiet: ["version", "body.steps:oneWay"],
    question: ["body.purpose"],
    // The intent the user agreed, and the plan's own on a task with none.
    // On a plan that came back, what the user asked with the version before, and how many steps changed since it.
    why: ["body.intent", "body.risk:oneWay", "revisions:latest", "before"],
    unchecked: ["body.risk:unverified", "body.doubts:failing"],
    // Each choice opens on the option the user took in an earlier version, and unpicked where they took none.
    choice: ["body.decisions", "taken"],
    proof: [
      "body.steps:all",
      "body.risk:reach",
      "body.realSystems",
      "body.structure",
      "body.outline",
      "body.er",
      "body.changesData",
      "body.states",
      "body.rules",
      "body.flow",
      "body.diagram",
      "body.notDoing",
      "body.renames",
      "body.context",
      "body.approach",
      "body.doubts:held",
      "revisions:earlier",
    ],
    presses: ["note"],
  },
  // Who decided it is known only once it is decided. The stakes set the tier, which the task holds.
  dropped: ["kind", "status", "by", "choices", "tier", "body.stakes"],
};

/** A Built report that waits. A stopped landing is on the same file's second sheet, drawn from the task's land. */
export const BUILT_SHEET: SheetMap = {
  slots: {
    quiet: ["version"],
    question: ["body.doneWhen:unmet", "body.names"],
    // On a report that came back, what the user asked with the version before, and how many lines changed since it.
    why: ["body.outcome", "before"],
    unchecked: ["body.doneWhen:counts"],
    // Not met, then not checked, then checked, each beside what was seen; then where the work left the plan.
    proof: ["body.doneWhen:evidence", "body.unverified", "body.notDone", "body.media", "body.drifts"],
    // Under what the chief decided, which is in the decision records: what changed, what is left, and the folds.
    decided: [
      "body.approach", "body.structure", "body.outline", "body.er", "body.diagram", "body.flow", "body.rules", "body.states",
      "after", "body.followUps",
      "body.tryIt", "ran", "body.checks", "body.reviewedBy", "body.internals",
    ],
    presses: ["note"],
  },
  // Status and by are known only once it is decided, and the sheet shows one that waits. The rest as in BUILT_FRAME.
  dropped: ["status", "by", "kind", "ahead", "body.visible", "body.changes", "body.landTitle"],
};

/** An answer task's answer. Its question is the task's own ask. */
export const AGREE_SHEET: SheetMap = {
  slots: {
    question: ["body.answer"],
    proof: ["body.doneWhen:unmet", "body.unknowns", "body.findings", "body.mockups", "body.media"],
    decided: ["body.doneWhen:met", "body.document", "body.read"],
    presses: ["body.change"],
  },
  dropped: [
    "kind",
    // The sheet shows an answer that waits: how it ended, and the change task it started, are the Answer tab's.
    "status",
    "note",
    "buildThread",
    // Every press names the version it decides.
    "version",
  ],
};

/** The pull requests' drafts, one version at a time; each draft's own fields are placed by DRAFT_SECTIONS. */
export const OPEN_SHEET: SheetMap = {
  slots: {
    proof: ["body"],
    // What the user left out goes with the press that opens the rest. The tick holds for the version it was given on.
    presses: ["version", "left"],
  },
  // The note is the words an earlier version went back with, and the sheet shows one that waits.
  dropped: ["kind", "status", "note"],
};

/** The replies to a review, with the corrections of the pull request's description. */
export const POST_SHEET: SheetMap = {
  slots: {
    // The question counts the replies kept, and why counts the comments that changed the code.
    choice: ["body.replies", "kept"],
    proof: ["body.description"],
    // The pull request the user ticks, and what the press does there: a correction already made is not made again.
    follows: ["body.repo", "described"],
  },
  // The sheet shows a draft that waits: the note of a send-back is the next version's to answer.
  dropped: ["kind", "version", "status", "note"],
};

/** A drafted message. */
export const SEND_SHEET: SheetMap = {
  slots: {
    // Whom it reaches, read from the conversation it goes into.
    question: ["body.channel", "body.thread"],
    why: ["adds", "answers", "seen"],
    // What shows it is true, and what nothing shows, beside the text.
    proof: ["body.text", "shown", "unshown"],
    follows: ["body.to"],
  },
  // A new DM's colleague is named in the place it goes to.
  dropped: ["kind", "version", "status", "note", "body.person"],
};

/** A pull request to merge, and first how its text differs from its draft. */
export const MERGE_SHEET: SheetMap = {
  slots: {
    quiet: ["readAt"],
    question: ["number", "base"],
    why: ["url"],
    proof: ["approvedBy", "review", "checks", "comments", "changesAsked", "differs"],
    // The row the user ticks names the repo and the commit: the press merges that commit alone.
    presses: ["repo", "head"],
  },
  dropped: [
    // Only an open pull request that nothing holds back (mergeRefusal) reaches the merge, so these say nothing there.
    // One whose text is settled first can have them: its row under Pull requests says them.
    "state",
    "conflict",
    "blocked",
    "push",
    "failedRun",
    "outside",
    // The plugin's: which version was written on it, and what the merge leaves.
    "draftVersion",
    "mergeCommit",
  ],
};
