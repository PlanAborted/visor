// What each pane opens, for a given task (app/sections.ts). The tables are
// data, so these tests guard them, not the drawing: a section that opens
// where it must not, or one more open section than the budget, fails here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { z } from "zod";
import {
  answerArtifactSchema,
  answerSchema,
  builtArtifactSchema,
  builtSchema,
  decisionSchema,
  interviewSchema,
  outgoingArtifactSchema,
  outgoingSchema,
  peerDraftSchema,
  planArtifactSchema,
  planSchema,
  keptDraftSchema,
  pullsArtifactSchema,
  pullSchema,
  recordSchema,
  repliesArtifactSchema,
  taskSchema,
  understandingSchema,
} from "../model/index.js";
import { ASK_LIST, draftsLeft, type AskKind } from "../read/asks.js";
import {
  AGREE_SHEET,
  ANSWER_SHEET,
  BUILT_SHEET,
  CHIEF_RECORD,
  DRAFT_LETTER,
  earlierRevisions,
  failingDoubts,
  GO_SHEET,
  heldDoubts,
  MERGE_SHEET,
  OPEN_BUDGET,
  OPEN_SHEET,
  ownChecks,
  PLAN_SHEET,
  planStateLines,
  POST_SHEET,
  QUESTION_SHEET,
  REVIEW_FRAME,
  REVIEW_SECTIONS,
  sectionsOf,
  SEND_SHEET,
  TASK_RECORD,
  withdrawnLine,
  type FrameMap,
  type SectionRow,
  type SheetMap,
} from "../app/sections.js";
import { Form } from "../app/ui/forms.js";

// ── Each fact is drawn once: the map covers every schema field exactly once ──

/** The keys a schema can hold, under a prefix, with the named object fields opened into their own keys. */
function keysOf(schema: z.ZodType, prefix = "", open: Record<string, z.ZodType> = {}): string[] {
  let inner: unknown = schema;
  while ((inner as { _zod?: { def?: { innerType?: unknown } } })._zod?.def?.innerType) inner = (inner as { _zod: { def: { innerType: unknown } } })._zod.def.innerType;
  return Object.keys((inner as { shape: Record<string, unknown> }).shape).flatMap((key) =>
    open[key] ? keysOf(open[key] as z.ZodType, `${prefix}${key}.`) : [`${prefix}${key}`],
  );
}

/** Every field a map places, with its parts merged: a field split by state counts once, as long as no part repeats. */
function placed(rows: readonly { fields: readonly string[] }[], frame: FrameMap): string[] {
  const all = [...rows.flatMap((row) => row.fields), ...Object.values(frame.slots).flat(), ...Object.values(frame.elsewhere ?? {}).flat(), ...frame.dropped];
  const dupes = all.filter((field, index) => all.indexOf(field) !== index);
  assert.deepEqual(dupes, [], "a field or a part of one is placed twice");
  const wholes = all.map((field) => field.split(":")[0] as string);
  // A field placed whole is not also placed in parts.
  for (const field of new Set(wholes)) {
    const parts = all.filter((each) => each.split(":")[0] === field);
    assert.ok(parts.length === 1 || parts.every((each) => each.includes(":")), `${field} is placed whole and in parts`);
  }
  return [...new Set(wholes)].sort();
}

test("every field a record's schema can hold has exactly one slot, or is dropped", () => {
  const maps: [string, string[], string[]][] = [
    [
      "Task",
      [
        ...keysOf(taskSchema).filter((key) => key !== "interview"),
        ...keysOf(interviewSchema, "interview.").filter((key) => key !== "interview.understanding"),
        ...keysOf(understandingSchema, "interview.understanding."),
      ],
      placed([], TASK_RECORD),
    ],
    ["a draft", keysOf(keptDraftSchema), placed([], DRAFT_LETTER)],
    ["a review", keysOf(peerDraftSchema), placed(REVIEW_SECTIONS, REVIEW_FRAME)],
    ["a decision of the chief", keysOf(recordSchema), placed([], CHIEF_RECORD)],
  ];
  for (const [pane, schema, map] of maps) assert.deepEqual(map, [...schema].sort(), pane);
});

test("each kind of ask has a file, and its sheet places every field of its record once", () => {
  const decision = keysOf(decisionSchema);
  const maps: Record<AskKind, [SheetMap, string[]]> = {
    question: [QUESTION_SHEET, decision],
    go: [GO_SHEET, decision],
    answer: [ANSWER_SHEET, [...keysOf(interviewSchema).filter((key) => key !== "understanding"), ...keysOf(understandingSchema, "understanding.")]],
    plan: [PLAN_SHEET, keysOf(planArtifactSchema, "", { body: planSchema })],
    built: [BUILT_SHEET, keysOf(builtArtifactSchema, "", { body: builtSchema })],
    agree: [AGREE_SHEET, keysOf(answerArtifactSchema, "", { body: answerSchema })],
    open: [OPEN_SHEET, keysOf(pullsArtifactSchema)],
    post: [POST_SHEET, keysOf(repliesArtifactSchema, "", { body: repliesArtifactSchema.shape.body })],
    send: [SEND_SHEET, keysOf(outgoingArtifactSchema, "", { body: outgoingSchema })],
    merge: [MERGE_SHEET, keysOf(pullSchema)],
  };
  for (const { kind } of ASK_LIST) {
    const [map, schema] = maps[kind];
    const file = readFileSync(new URL(`../app/asks/${kind}.tsx`, import.meta.url), "utf8");
    assert.ok(file.includes(`export const ${kind}: AskSheet = `), `app/asks/${kind}.tsx exports no sheet`);
    assert.deepEqual(placed([], map), [...schema].sort(), kind);
  }
});

const ids = (sections: { id: string }[]) => sections.map((each) => each.id);
test("a pane opens at most its budget of sections, and one more folds under For reference", () => {
  const rows: SectionRow<string, null>[] = ["a", "b", "c", "d", "e", "f"].map((id) => ({ id, label: id, form: Form.fold, when: () => "open" as const, fields: [] }));
  const shown = sectionsOf([...rows, { id: "gone", label: "gone", form: Form.fold, when: () => "hidden", fields: [] }], null);
  assert.equal(shown.open.length, OPEN_BUDGET);
  assert.deepEqual([ids(shown.open), ids(shown.fold)], [["a", "b", "c", "d", "e"], ["f"]]);
});

// ── What a stage says of its artifact ─────────────────────────────────

const plan = (more: Record<string, unknown> = {}, revisions: unknown[] = [], status = "waiting") =>
  planArtifactSchema.parse({ kind: "plan", version: 1 + revisions.length, status, revisions, body: planSchema.parse({
    intent: "The user exports a month as CSV.",
    context: [{ text: "No export exists.", source: "README.md:1" }],
    approach: [{ text: "Add an export command." }],
    steps: [{ title: "Build the export", owner: "claude", check: "The test passes." }, { title: "Try it", owner: "you" }],
    risk: { reversible: true, undo: "A revert undoes it.", reach: "The shop repo only." },
    stakes: { approachOpen: false, wideReach: false },
    ...more,
  }) });

test("the claims a plan rests on part into those that hold and those that do not", () => {
  const doubts = [
    { claim: "The export fits in memory.", holds: true, reason: "A month holds a few hundred rows." },
    { claim: "No client reads the old file.", holds: false, reason: "The mobile app's code was not read." },
  ];
  assert.deepEqual([failingDoubts(plan({ doubts })), heldDoubts(plan({ doubts }))].map((each) => each.map((doubt) => doubt.claim)), [["No client reads the old file."], ["The export fits in memory."]]);
});

test("the status line says why this version changed, and only the revisions before it are earlier ones", () => {
  const twice = [{ version: 2, why: "The user asked for an import too.", at: 5 }, { version: 3, why: "The import reads CSV only.", at: 6 }];
  const revised = plan({}, twice, "approved");
  assert.deepEqual([planStateLines(revised), earlierRevisions(revised).map((each) => each.version)], [["Changed in v3: The import reads CSV only."], [2]]);
  const once = plan({}, [twice[0]], "approved");
  assert.deepEqual([planStateLines(once), earlierRevisions(once)], [["Changed in v2: The user asked for an import too."], []]);
});

test("the status line says a plan was sent back, with the note, and a note added to an approval", () => {
  const withNote = (status: string, note: string | null, by = "user") => planArtifactSchema.parse({ ...plan({}, [], status), note, by });
  assert.deepEqual(planStateLines(withNote("sent-back", "Split the export.")), ["You sent it back: Split the export."]);
  assert.deepEqual(planStateLines(withNote("sent-back", null)), ["You sent it back."]);
  assert.deepEqual(planStateLines(withNote("sent-back", "Wait for the API.", "chief")), ["The chief sent it back: Wait for the API."]);
  assert.deepEqual(planStateLines(withNote("approved", "Keep the old export a week.")), ["You added: Keep the old export a week."]);
  // An approval with no note, and a plan that waits, say nothing more than the band.
  assert.deepEqual([planStateLines(withNote("approved", null)), planStateLines(withNote("approved", null, "plugin")), planStateLines(plan())], [[], [], []]);
});

// ── The Evaluate tab ───────────────────────────────────────────────────────

const built = (body: Record<string, unknown> = {}, ran: unknown[] = []) =>
  builtArtifactSchema.parse({
    kind: "built",
    version: 1,
    status: "waiting",
    body: { outcome: "A user exports a month as CSV.", changes: [{ text: "A command writes the file." }], tryIt: ["Run the export."], visible: false, ...body },
    ran,
  });

test("a Built report needs no account of the checks its session ran", () => {
  assert.deepEqual(built().body.checks, []);
});

test("the checks of a report leave out what a requirement's test shows, but never a failed one", () => {
  const repeated = { checks: [{ command: "npm test", passed: true, saw: "9 pass." }], doneWhen: [{ line: 1, met: true, proof: "It passed.", evidence: [{ kind: "test", command: " npm test", output: "9 pass." }] }] };
  assert.deepEqual(ownChecks(built(repeated).body), []);
  assert.deepEqual(ownChecks(built({ ...repeated, checks: [{ command: "npm test", passed: false, saw: "1 fails." }] }).body).map((check) => check.passed), [false]);
});

// ── The Land stage ───────────────────────────────────────────

test("a new draft of an open pull request is left to decide until the user approves it, and one of a merged pull request never is", () => {
  const draft = { repo: "api", title: "feat: add the export", why: "The accountant needs it.", changes: ["A command writes the CSV."], risk: { reversible: true, undo: "A revert.", reach: "The shop." } };
  const second = (status: string, state = "open") => taskSchema.parse({ opened: [{ repo: "api", url: "https://github.com/demo/api/pull/1", number: 1, state, draftVersion: 1 }], pulls: { kind: "pulls", version: 2, status, body: { pulls: [draft] } } });
  assert.deepEqual([second("waiting"), second("sent-back"), second("approved"), second("waiting", "merged")].map((task) => draftsLeft(task).length), [1, 1, 0, 0]);
});

// ── A drafted review ─────────────────────────────────────────────────────

test("a drafted review opens its comments and what was not checked, and folds what was", () => {
  const review = peerDraftSchema.parse({
    verdict: "comment",
    does: "It adds a CSV export of the time entries.",
    body: "One fault to fix before this merges.",
    comments: [{ path: "src/export.ts", line: 12, weight: "must", body: "The quotes are not escaped." }],
    checked: ["Read the diff.", "Ran the tests."],
    unchecked: ["The export on a month with no entry."],
  });
  const shown = sectionsOf(REVIEW_SECTIONS, review);
  assert.deepEqual([ids(shown.open), ids(shown.fold)], [["comments", "unchecked"], ["checked"]]);
  const clean = peerDraftSchema.parse({ verdict: "approve", does: "It fixes a typo.", body: "Good.", checked: ["Read the diff."] });
  assert.deepEqual([ids(sectionsOf(REVIEW_SECTIONS, clean).open), ids(sectionsOf(REVIEW_SECTIONS, clean).fold)], [[], ["checked"]]);
});

test("a withdrawn artifact's status line says why, and one that waits says nothing of it", () => {
  const why = "The intent was asked again after this was written: the session writes it again from the new state.";
  assert.equal(withdrawnLine({ status: "withdrawn", note: why }), `Withdrawn: ${why}`);
  assert.equal(withdrawnLine({ status: "waiting", note: null }), null);
});
