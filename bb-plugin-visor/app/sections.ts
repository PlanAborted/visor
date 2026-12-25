// Where each field of a task's record is drawn, as data: every field a schema can hold has exactly one slot, or is
// dropped with the reason. test/sections.test.ts checks it, so a new field cannot go unseen. A value worked out from a
// field (a count, the move line) counts as that field, and a field split by state names each part after a colon
// ("decisions:waiting"). A task's stages draw their record on the sheet (app/asks, app/record.tsx); the Reviews page
// still draws its draft by section, until the redesign's step that takes it from the mockup.
import type { BuiltArtifact, PeerDraft, PlanArtifact } from "../model/index.js";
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

// ── A task: which stage of its page holds each field ─────────────────

/** Each stage's own artifact is placed field by field in its sheet's map below. */
export const TASK_RECORD: FrameMap = {
  slots: {
    // The column beside the sheet (ListTab.tsx): what the task is for, its tickets and its stages.
    column: ["intent", "interview.understanding.purpose", "asked", "keys", "tickets", "cardText", "waits", "slack"],
    intent: ["brief", "grounding", "interview.criteria", "interview.branches", "interview.understanding.done", "interview.understanding.notWanted", "interview.understanding.touches"],
    // A mechanic task's report stands where its steps would.
    build: ["plan", "tier", "steps", "checking", "repos", "decisions:withdrawn", "finished"],
    built: ["built"],
    answer: ["answer", "replaced"],
    land: ["land", "landing", "landTrail", "pulls", "opened", "replies", "phases"],
    message: ["outgoing"],
    // What holds the task is the question of the sheet in hand, on any stage.
    move: ["decisions:waiting", "hold", "setupFailed"],
  },
  dropped: [
    // The kind picks the task's stages and its report: it restates no fact.
    "kind",
    // A work folder keeps what its tasks ask with the user: the chief's queue reads it.
    "work",
    // The group says where a part's landing goes: the landing reads it.
    "group",
    // Whether the chief heard that work left keeps the task open is the plugin's own record: the chief brings it to the user.
    "leftTold",
    // A wait on the plugin's ticket reads is the move's and the chief's: it ends by itself once the reads end.
    "reads",
    // Answered questions are the Decisions page's records.
    "decisions:answered",
    // The session's own copy of the ask, which the chat shows as the first message: the column says what the task does.
    "interview.ask",
    "interview.asStated",
    "interview.changedAt",
    "interview.statedAt",
    "interview.agreed",
    "qaPosted",
    "mergeHandled",
    // A task opened again shows it in its move and its steps: the words that opened it are the session's to read.
    "reopened",
    // Since when the session works on an answer: the stage in hand says what it waits for.
    "settling",
    "carry",
    "resets",
    // The own card's Steps checklist mirrors the steps, which the page shows: a failed write is said to the session.
    "cardSteps",
    "lastWords",
    // The texts of the messages proposed and sent are the report check's record: the page shows the message itself.
    "messageTexts",
    "messages",
    // When the build started picks whether the Build stage shows.
    "buildStarted",
  ],
};

// ── What a stage says of its artifact ────────────────────────────────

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

/** The checks the session ran that are not already a done-when line's test: the line draws that one. A failed check always stays, as the line's test shows no outcome. */
export function ownChecks(body: BuiltArtifact["body"]): BuiltArtifact["body"]["checks"] {
  const tested = new Set(body.doneWhen.flatMap((answer) => answer.evidence.flatMap((evidence) => (evidence.kind === "test" ? [evidence.command.trim()] : []))));
  return body.checks.filter((check) => !check.passed || !tested.has(check.command.trim()));
}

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

// ── A decision the chief took in the user's place (ChiefDecided.tsx) ─────

/** One row: under its kind, the task with the question and the choice, what it rests on beside them, and one Take it back. */
export const CHIEF_RECORD: FrameMap = {
  slots: { heading: ["kind"], claim: ["task", "question", "choice"], proof: ["reason", "precedent"], press: ["overruled"] },
  dropped: [
    // The list is the chief's decisions, which a revert undoes, so who and whether it is reversible say nothing.
    "by",
    "reversible",
    // The options offered and whether the choice was the recommended one belong to the user's own record.
    "options",
    "recommended",
    "guess",
    "note",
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

/** The sheet's slots (ui/Sheet.tsx), in the order it draws them; `after` holds what only the stage's sheet says once it was decided (record.tsx). */
export type SheetSlot = "quiet" | "question" | "why" | "unchecked" | "choice" | "proof" | "decided" | "follows" | "presses" | "after";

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
    "goAsks",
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
    "goAsks",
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
    after: ["status", "by", "choices"],
  },
  // The stakes set the tier, which the task holds.
  dropped: ["kind", "tier", "body.stakes"],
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
    after: ["status", "by"],
  },
  // visible only asks the session for a picture, and ahead decides which repos get a draft. The changes restate the diff
  // in the session's words. landTitle is the squash title the landing gives the land command.
  dropped: ["kind", "ahead", "body.visible", "body.changes", "body.landTitle"],
};

/** An answer task's answer. Its question is the task's own ask. */
export const AGREE_SHEET: SheetMap = {
  slots: {
    question: ["body.answer"],
    proof: ["body.doneWhen:unmet", "body.unknowns", "body.findings", "body.mockups", "body.media"],
    decided: ["body.doneWhen:met", "body.document", "body.read"],
    presses: ["body.change"],
    // How it ended, and the change task it started.
    after: ["status", "note", "buildThread"],
  },
  dropped: [
    "kind",
    // Every press names the version it decides.
    "version",
  ],
};

/** The pull requests' drafts, one version at a time; each draft's own fields are placed by DRAFT_LETTER. */
export const OPEN_SHEET: SheetMap = {
  slots: {
    proof: ["body"],
    // What the user left out goes with the press that opens the rest. The tick holds for the version it was given on.
    presses: ["version", "left"],
    after: ["status", "note"],
  },
  dropped: ["kind"],
};

/** One drafted pull request on its letter, and in the words of the sheet around it. */
export const DRAFT_LETTER: FrameMap = {
  // Whom the press asks for a review follows it. A draft made before bodies followed the template shows its changes and its plan.
  slots: { letter: ["repo", "base", "title", "body", "changes", "qa"], follows: ["reviewers"] },
  // The body says why in the words that go out. A template is read into the body, and the sections fill it. The report
  // the user accepted said whether a revert undoes the work.
  dropped: ["why", "template", "sections", "risk"],
};

/** The replies to a review, with the corrections of the pull request's description. */
export const POST_SHEET: SheetMap = {
  slots: {
    // The question counts the replies kept, and why counts the comments that changed the code.
    choice: ["body.replies", "kept"],
    proof: ["body.description"],
    // The pull request the user ticks, and what the press does there: a correction already made is not made again.
    follows: ["body.repo", "described"],
    after: ["status", "note"],
  },
  dropped: ["kind", "version"],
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
    // How it ended, and what holds it, on its row of the Land stage.
    after: ["state", "conflict", "blocked", "outside", "failedRun"],
  },
  dropped: [
    // The plugin's: what the worktree holds to push: which version was written on it, and what the merge leaves.
    "push",
    "draftVersion",
    "mergeCommit",
  ],
};
