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
  storedReplySchema,
  taskSchema,
  understandingSchema,
} from "../model/index.js";
import { ASK_LIST, draftsLeft, type AskKind } from "../read/asks.js";
import {
  AGREE_SHEET,
  ANSWER_SHEET,
  BUILT_SHEET,
  GO_SHEET,
  MERGE_SHEET,
  OPEN_SHEET,
  PLAN_SHEET,
  POST_SHEET,
  QUESTION_SHEET,
  SEND_SHEET,
  type SheetMap,
  ANSWER_FRAME,
  ANSWER_SECTIONS,
  BUILT_FRAME,
  BUILT_SECTIONS,
  CHIEF_RECORD,
  DRAFT_FRAME,
  DRAFT_SECTIONS,
  DRAFTS_FRAME,
  failingDoubts,
  ownChecks,
  planStateLines,
  OPEN_BUDGET,
  PLAN_FRAME,
  PLAN_SECTIONS,
  PULL_ROW,
  PULLS_SECTIONS,
  REPLIES_FRAME,
  REPLY_CARD,
  REVIEW_FRAME,
  REVIEW_SECTIONS,
  sectionsOf,
  INTENT_FRAME,
  INTENT_SECTIONS,
  intentBesideSheet,
  TASK_FRAME,
  TASK_SECTIONS,
  type FrameMap,
  withdrawnLine,
  type SectionRow,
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

test("every field a pane's schema can hold has exactly one slot, or is dropped", () => {
  const maps: [string, string[], string[]][] = [
    [
      "Task",
      [
        ...keysOf(taskSchema).filter((key) => key !== "interview"),
        ...keysOf(interviewSchema, "interview.").filter((key) => key !== "interview.understanding"),
        ...keysOf(understandingSchema, "interview.understanding."),
      ],
      placed(TASK_SECTIONS, TASK_FRAME),
    ],
    [
      "Intent",
      [
        ...keysOf(taskSchema).filter((key) => key !== "interview"),
        ...keysOf(interviewSchema, "interview.").filter((key) => key !== "interview.understanding"),
        ...keysOf(understandingSchema, "interview.understanding."),
      ],
      placed(INTENT_SECTIONS, INTENT_FRAME),
    ],
    ["Plan", keysOf(planArtifactSchema, "", { body: planSchema }), placed(PLAN_SECTIONS, PLAN_FRAME)],
    ["Built", keysOf(builtArtifactSchema, "", { body: builtSchema }), placed(BUILT_SECTIONS, BUILT_FRAME)],
    ["Answer", keysOf(answerArtifactSchema, "", { body: answerSchema }), placed(ANSWER_SECTIONS, ANSWER_FRAME)],
    ["Pull requests", keysOf(taskSchema).filter((key) => ["pulls", "replies", "opened"].includes(key)), placed(PULLS_SECTIONS, { slots: {}, dropped: [] })],
    ["the drafts", keysOf(pullsArtifactSchema), placed([], DRAFTS_FRAME)],
    ["a draft", keysOf(keptDraftSchema), placed(DRAFT_SECTIONS, DRAFT_FRAME)],
    ["an opened pull request", keysOf(pullSchema), placed([], PULL_ROW)],
    ["the replies", keysOf(repliesArtifactSchema, "", { body: repliesArtifactSchema.shape.body }), placed([], REPLIES_FRAME)],
    ["a reply", keysOf(storedReplySchema), placed([], REPLY_CARD)],
    ["a review", keysOf(peerDraftSchema), placed(REVIEW_SECTIONS, REVIEW_FRAME)],
    ["a decision of the chief", keysOf(recordSchema), placed([], CHIEF_RECORD)],
  ];
  for (const [pane, schema, map] of maps) assert.deepEqual(map, [...schema].sort(), pane);
});

test("each kind of ask has a file, and one on the new sheet places every field of its record once", () => {
  const decision = keysOf(decisionSchema);
  const maps: Record<AskKind, [SheetMap | null, string[]]> = {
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
    // A file with no sheet keeps today's card, and says so by its null.
    const file = readFileSync(new URL(`../app/asks/${kind}.tsx`, import.meta.url), "utf8");
    assert.equal(file.includes(`export const ${kind}: AskSheet | null = null;`), map === null, `app/asks/${kind}.tsx and its map in sections.ts disagree on whether it is on the sheet`);
    if (map) assert.deepEqual(placed([], map), [...schema].sort(), kind);
  }
});

test("a field another pane draws is a field that pane's map covers", () => {
  // The Build tab hands its artifacts to their panes; each of those maps covers the artifact's own fields above.
  assert.deepEqual(Object.keys(TASK_FRAME.elsewhere ?? {}).sort(), ["answer", "built", "intent", "list", "plan", "pulls"]);
  assert.deepEqual(Object.keys(INTENT_FRAME.elsewhere ?? {}).sort(), ["answer", "built", "list", "plan", "pulls", "task"]);
  // What the Build tab hands the Intent tab is what the Intent tab draws itself, and the reverse.
  const own = (rows: readonly { fields: readonly string[] }[], frame: FrameMap, elsewhere: string) => {
    const others = Object.entries(frame.elsewhere ?? {}).filter(([pane]) => pane !== elsewhere).flatMap(([, fields]) => fields);
    return [...rows.flatMap((row) => row.fields), ...Object.values(frame.slots).flat()].filter((field) => !others.includes(field) && !(frame.slots.goal ?? []).includes(field)).sort();
  };
  assert.deepEqual([...(TASK_FRAME.elsewhere?.intent ?? [])].sort(), own(INTENT_SECTIONS, INTENT_FRAME, "task"));
  assert.deepEqual([...(INTENT_FRAME.elsewhere?.task ?? [])].sort(), own(TASK_SECTIONS, TASK_FRAME, "intent"));
  // The plan draws all of itself but its own intent, which the task's list says: what is approved is read where it is approved.
  assert.deepEqual(PLAN_FRAME.elsewhere, { list: ["body.intent"] });
});

test("beside its sheet the Intent tab leaves out what the sheet draws, and keeps the criteria a question's sheet does not draw", () => {
  const settled = { id: "who", question: "Who?", take: "All.", state: "answered", answer: "All", settledAt: 1 };
  const criteria = [{ line: "It exports.", key: "SHOP-1", quote: "As a user I export" }];
  const beside = (more: object) => {
    const shown = intentBesideSheet(taskSchema.parse({ interview: { ask: "Add an export", criteria, ...more } }));
    return [...shown.open, ...shown.fold].map((each) => each.id);
  };
  assert.deepEqual(beside({ branches: [settled, { id: "format", question: "Which?", take: "CSV." }] }), ["criteria"]);
  assert.deepEqual(beside({ branches: [settled], understanding: { purpose: "Users export.", done: ["x"] }, statedAt: 2 }), []);
});

test("every section of every pane names one of the five forms", () => {
  const tables: Record<string, readonly { id: string; form?: unknown }[]> = {
    TASK_SECTIONS,
    PLAN_SECTIONS,
    BUILT_SECTIONS,
    ANSWER_SECTIONS,
    PULLS_SECTIONS,
    DRAFT_SECTIONS,
    REVIEW_SECTIONS,
  };
  const forms: unknown[] = Object.values(Form);
  const formless = Object.entries(tables).flatMap(([table, rows]) => rows.filter((row) => !forms.includes(row.form)).map((row) => `${table}.${row.id}`));
  assert.deepEqual(formless, [], "a section names no form, or a form that is not one of the five");
});

const ids = (sections: { id: string }[]) => sections.map((each) => each.id);
const pull = (repo: string, state = "open") => ({ repo, url: `https://github.com/demo/${repo}/pull/1`, number: 1, state });

test("a pane opens at most its budget of sections, and one more folds under For reference", () => {
  const rows: SectionRow<string, null>[] = ["a", "b", "c", "d", "e", "f"].map((id) => ({ id, label: id, form: Form.fold, when: () => "open" as const, fields: [] }));
  const shown = sectionsOf([...rows, { id: "gone", label: "gone", form: Form.fold, when: () => "hidden", fields: [] }], null);
  assert.equal(shown.open.length, OPEN_BUDGET);
  assert.deepEqual([ids(shown.open), ids(shown.fold)], [["a", "b", "c", "d", "e"], ["f"]]);
});

test("the steps are one open checklist whose label holds the count, and the rest of the Build tab folds", () => {
  const claude = taskSchema.parse({ steps: [{ title: "One", owner: "claude", state: "done", proof: "seen" }, { title: "Two", owner: "claude", state: "doing" }] });
  const shown = sectionsOf(TASK_SECTIONS, claude);
  assert.deepEqual([ids(shown.open), ids(shown.fold)], [["steps"], ["diff", "sources"]]);
  assert.equal(shown.open[0]?.label, "Steps, 1 of 2 done");
  // A question that waits keeps them in view under it, so the pane says where the task stands.
  const decision = { id: "q1", question: "Do Platinum customers move to Gold?", options: [{ label: "Yes", effect: "They move." }, { label: "No", effect: "They stay." }], status: "waiting", askedAt: 1 };
  const fresh = [{ title: "Rename the API tiers", owner: "claude" }];
  assert.deepEqual(ids(sectionsOf(TASK_SECTIONS, taskSchema.parse({ steps: fresh, decisions: [decision] })).open), ["steps"]);
});

test("the Build tab opens the steps of every task with steps, and no bar over them: the task's list holds the landing", () => {
  const before = [{ title: "Write the backfill", owner: "claude", state: "done", proof: "seen" }];
  const open = (task: object) => ids(sectionsOf(TASK_SECTIONS, taskSchema.parse(task)).open);
  for (const landing of ["main", "pull-request", null]) assert.deepEqual(open({ steps: before, landing }), ["steps"]);
  assert.deepEqual(open({ steps: [] }), []);
  assert.deepEqual(open({ kind: "answer", steps: before }), ["steps"]);
  assert.deepEqual(open({ kind: "mechanic", steps: before }), ["steps"]);
});

test("the Build tab draws no pull request: the Land tab owns them", () => {
  const steps = [{ title: "Build it", owner: "claude", state: "done", proof: "seen" }];
  const opened = taskSchema.parse({ opened: [pull("api")], steps });
  const shown = sectionsOf(TASK_SECTIONS, opened);
  assert.deepEqual(ids([...shown.open, ...shown.fold]), ["steps", "diff", "sources"]);
  assert.deepEqual(shown, sectionsOf(TASK_SECTIONS, taskSchema.parse({ steps })));
  assert.deepEqual(ids(sectionsOf(PULLS_SECTIONS, opened).open), ["opened"]);
});

test("the diff folds in the Build tab until a report exists, and a task that is only being grilled shows no section", () => {
  const sized = taskSchema.parse({ steps: [{ title: "Build it", owner: "claude" }] });
  assert.deepEqual(ids(sectionsOf(TASK_SECTIONS, sized).fold), ["diff", "sources"]);
  const reported = taskSchema.parse({ steps: [{ title: "Build it", owner: "claude", state: "done", proof: "seen" }], built: { kind: "built", version: 1, status: "waiting", body: { outcome: "x", changes: [{ text: "x" }], visible: false } } });
  assert.deepEqual(ids(sectionsOf(TASK_SECTIONS, reported).fold), ["sources"]);
  const grilled = taskSchema.parse({ interview: { ask: "Add an export", branches: [{ id: "format", question: "Which format?", take: "CSV." }] } });
  assert.deepEqual(sectionsOf(TASK_SECTIONS, grilled), { open: [], fold: [] });
  const planned = taskSchema.parse({ kind: "answer", plan: { kind: "plan", version: 1, status: "approved", body: { intent: "x", context: [{ text: "x" }], approach: [{ text: "x" }], changesData: false, renames: [], realSystems: [], steps: [{ title: "Read it", owner: "claude" }], risk: { reversible: true, undo: "x", reach: "x" }, stakes: { approachOpen: false, wideReach: false } } } });
  assert.deepEqual(ids(sectionsOf(TASK_SECTIONS, planned).fold), ["sources"]);
});

test("the Intent tab opens the brief, the criteria and every answer so far, and once agreed how the work is judged done", () => {
  const brief = { problem: "No export exists.", build: "An export.", where: { epic: null, screen: null, before: [], after: [] }, words: [], links: [], version: 1, revision: null, at: 1 };
  const interview = {
    ask: "Add an export",
    criteria: [{ line: "A month exports.", key: "SHOP-1", quote: "export a month" }],
    branches: [{ id: "format", question: "Which format?", take: "CSV.", state: "answered", answer: "CSV" }],
    understanding: { purpose: "The user exports a month as CSV.", done: ["The file downloads."] },
    statedAt: 2,
  };
  const steps = [{ title: "Build it", owner: "claude" }];
  // Stated and not agreed yet: the ask to agree holds the intent's parts.
  const stated = sectionsOf(INTENT_SECTIONS, taskSchema.parse({ brief, interview }));
  assert.deepEqual([ids(stated.open), ids(stated.fold)], [["brief", "criteria", "questions"], []]);
  assert.equal(stated.open[2]?.label, "Questions and answers, 1");
  const agreed = sectionsOf(INTENT_SECTIONS, taskSchema.parse({ brief, interview: { ...interview, agreed: { quote: "Yes", at: 3 } }, steps }));
  assert.deepEqual([ids(agreed.open), ids(agreed.fold)], [["brief", "criteria", "judged", "questions"], []]);
  // How the work is judged done carries its own labels (Done when, Not wanted), so it gets no heading over them.
  assert.equal(agreed.open[2]?.bare, true);
  // While a question waits, the brief and the grounding fold under it.
  const grounding = { sources: [{ id: "s", kind: "file", ref: "/a.ts", seen: "x" }], consumers: [{ id: "u", who: "x", via: "x", sources: ["s"] }], facts: [{ id: "f", text: "x", sources: ["s"] }], end: { who: "x", today: "x", after: "x", sources: ["s"] }, at: 1 };
  const asking = sectionsOf(INTENT_SECTIONS, taskSchema.parse({ brief, grounding, interview: { ask: "Add an export", branches: [{ id: "format", question: "Which format?", take: "CSV." }] } }));
  assert.deepEqual([ids(asking.open), ids(asking.fold)], [[], ["brief", "grounding"]]);
  // None of it stays on the Build tab, which keeps its steps and a withdrawn question.
  const withdrawn = { id: "q1", question: "Zip it?", options: [{ label: "Yes", effect: "x" }, { label: "No", effect: "y" }], status: "withdrawn", why: "The file is small.", askedAt: 1 };
  const task = sectionsOf(TASK_SECTIONS, taskSchema.parse({ brief, interview: { ...interview, agreed: { quote: "Yes", at: 3 } }, steps, decisions: [withdrawn] }));
  assert.deepEqual([ids(task.open), ids(task.fold)], [["steps"], ["diff", "withdrawn", "sources"]]);
  assert.equal(task.fold[1]?.label, "Withdrawn questions, 1");
});

// ── The Build tab ────────────────────────────────────────────────────────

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

test("the Build tab of a plain plan opens how it goes about it, its steps and its risk, and folds what it rests on", () => {
  const shown = sectionsOf(PLAN_SECTIONS, plan());
  assert.deepEqual([ids(shown.open), ids(shown.fold)], [["approach", "steps", "risk"], ["context"]]);
});

test("the Build tab opens the plan itself in every state, and folds the same reference (a revision says itself in the status line)", () => {
  const structure = [
    {
      level: "container",
      scope: "price list",
      elements: [
        { id: "page", name: "Price page", kind: "container", does: "Shows prices.", change: "added" },
        { id: "api", name: "Shop API", kind: "container", does: "Serves prices.", change: "untouched" },
      ],
    },
  ];
  const doubts = [
    { claim: "The export fits in memory.", holds: true, reason: "A month holds a few hundred rows." },
    { claim: "No client reads the old file.", holds: false, reason: "The mobile app's code was not read." },
  ];
  const full = { structure, changesData: true, renames: [], realSystems: [], er: { entities: [{ name: "links", change: "added" }] }, notDoing: ["No PDF export."], doubts };
  const revision = [{ version: 2, why: "The user asked for an import too.", at: 5 }];
  const states: [string, ReturnType<typeof plan>][] = [
    ["waiting", plan(full)],
    ["approved", plan(full, [], "approved")],
    ["approved by the plugin", planArtifactSchema.parse({ ...plan(full, [], "approved"), by: "plugin" })],
    ["sent back", plan(full, [], "sent-back")],
    ["revised", plan(full, revision, "approved")],
  ];
  for (const [state, each] of states) {
    const shown = sectionsOf(PLAN_SECTIONS, each);
    assert.deepEqual(ids(shown.open), ["approach", "steps", "notDoing", "risk", "diagrams"], state);
    assert.deepEqual(ids(shown.fold), ["context", "doubts"], state);
  }
});

test("a file a rename keeps opens Leaves out with nothing else left out", () => {
  const kept = [{ name: "Build tab", left: [{ path: "notes/", why: "Old notes keep the name." }] }];
  assert.deepEqual(ids(sectionsOf(PLAN_SECTIONS, plan({ renames: kept })).open), ["approach", "steps", "notDoing", "risk"]);
});

test("How it flows is one of the diagrams, and a plan that says it changes data with no diagram draws none", () => {
  const shown = sectionsOf(PLAN_SECTIONS, plan({ diagram: "sequenceDiagram\n  A->>B: calls" }));
  assert.deepEqual([ids(shown.open), ids(shown.fold)], [["approach", "steps", "risk", "diagrams"], ["context"]]);
  // The tool refuses such a plan.
  assert.deepEqual(ids(sectionsOf(PLAN_SECTIONS, plan({ changesData: true, renames: [], realSystems: [] })).open), ["approach", "steps", "risk"]);
});

test("every doubt folds in its own section, out of Risk, and its label counts those that do not hold", () => {
  const doubts = [
    { claim: "The export fits in memory.", holds: true, reason: "A month holds a few hundred rows." },
    { claim: "No client reads the old file.", holds: false, reason: "The mobile app's code was not read." },
  ];
  const shown = sectionsOf(PLAN_SECTIONS, plan({ doubts }));
  assert.deepEqual([ids(shown.open), ids(shown.fold)], [["approach", "steps", "risk"], ["context", "doubts"]]);
  assert.equal(shown.fold[1]?.label, "Doubts, 2, 1 not holding");
  assert.deepEqual(failingDoubts(plan({ doubts })).map((doubt) => doubt.claim), ["No client reads the old file."]);
  // Risk draws the risk and the real-system changes; the doubts are the doubts section's.
  assert.deepEqual(PLAN_SECTIONS.find((row) => row.id === "risk")?.fields, ["body.risk", "body.realSystems"]);
  // With every doubt holding, the label counts them alone; with none, nothing folds for them.
  assert.equal(sectionsOf(PLAN_SECTIONS, plan({ doubts: [doubts[0]] })).fold[1]?.label, "Doubts, 1");
  assert.deepEqual(ids(sectionsOf(PLAN_SECTIONS, plan({ doubts: [] })).fold), ["context"]);
});

test("the status line says why this version changed, and only earlier revisions fold for reference", () => {
  const twice = [{ version: 2, why: "The user asked for an import too.", at: 5 }, { version: 3, why: "The import reads CSV only.", at: 6 }];
  const revised = plan({}, twice, "approved");
  assert.deepEqual(planStateLines(revised), ["Changed in v3: The import reads CSV only."]);
  assert.deepEqual(sectionsOf(PLAN_SECTIONS, revised).fold.at(-1), { id: "revisions", label: "1 earlier revision" });
  // The first revision is the latest: nothing earlier folds.
  const once = plan({}, [twice[0]], "approved");
  assert.deepEqual([planStateLines(once), ids(sectionsOf(PLAN_SECTIONS, once).fold)], [["Changed in v2: The user asked for an import too."], ["context"]]);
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
const RAN = { repo: "shop", command: "npm test", commit: "4a333ad0", exit: 0, output: "ok", at: 1 };

test("a Built report needs no account of the checks its session ran", () => {
  assert.deepEqual(built().body.checks, []);
});

test("the Evaluate tab opens one Checks list, the plugin's run and what the session ran beyond it, and folds how to try it and the diff", () => {
  const shown = sectionsOf(BUILT_SECTIONS, built({}, [RAN]));
  assert.deepEqual([ids(shown.open), ids(shown.fold)], [["checks"], ["tryIt", "diff"]]);
  // A project that named no check yet shows none; a check the session ran beyond it still opens the list.
  assert.deepEqual(ids(sectionsOf(BUILT_SECTIONS, built()).open), []);
  assert.deepEqual(ids(sectionsOf(BUILT_SECTIONS, built({ checks: [{ command: "npm run e2e", passed: true, saw: "3 pass." }] })).open), ["checks"]);
  // A check that only repeats a done-when line's test is drawn on that line, not again in Checks.
  const repeated = { checks: [{ command: "npm test", passed: true, saw: "9 pass." }], doneWhen: [{ line: 1, met: true, proof: "It passed.", evidence: [{ kind: "test", command: " npm test", output: "9 pass." }] }] };
  assert.deepEqual(ownChecks(built(repeated).body), []);
  // A failed check stays, as the line's test shows no outcome.
  const failed = { ...repeated, checks: [{ command: "npm test", passed: false, saw: "1 fails." }] };
  assert.deepEqual(ownChecks(built(failed).body).map((check) => check.passed), [false]);
  assert.deepEqual(ids(sectionsOf(BUILT_SECTIONS, built(repeated)).open), ["doneWhen"]);
});

test("under Accept, the Evaluate tab opens the done-when answers, the checks, what is not verified, not done or for later, and every picture, and keeps the rest for reference", () => {
  const full = built(
    {
      doneWhen: [{ line: 1, met: true, proof: "The export ran.", evidence: [{ kind: "seen", file: "proof/export.png" }] }],
      media: [{ file: "proof/export.png", caption: "The exported file." }],
      visible: true,
      notDone: ["No PDF export."],
      unverified: ["The export on a phone."],
      followUps: ["A PDF export."],
      reviewedBy: [
        { agent: "verification-skeptic", verdict: "Every step is met." },
        { agent: "correctness-critic", verdict: "No fault found." },
      ],
    },
    [RAN],
  );
  const shown = sectionsOf(BUILT_SECTIONS, full);
  // A picture a line cites still shows open under Seen working: the line's press holds only its name.
  assert.deepEqual([ids(shown.open), ids(shown.fold)], [["doneWhen", "checks", "unverified", "notDone", "seen"], ["followUps", "tryIt", "diff", "reviewed"]]);
  assert.equal(shown.fold.find((each) => each.id === "reviewed")?.label, "2 reviews");
});

test("the Evaluate tab opens the drifts after the done-when answers and folds the internal choices, and hides each when empty", () => {
  const choice = { text: "The export also names the month in the file.", why: "Two exports of one day clashed." };
  const internal = { text: "The writer lives in export/csv.ts.", why: "The plan named no file." };
  const doneWhen = [{ line: 1, met: true, proof: "The export ran.", evidence: [{ kind: "cannot", why: "It needs the bank." }] }];
  const shown = sectionsOf(BUILT_SECTIONS, built({ doneWhen, drifts: [choice], internals: [internal] }));
  assert.deepEqual([ids(shown.open), ids(shown.fold)], [["doneWhen", "drifts"], ["internals", "tryIt", "diff"]]);
  const empty = sectionsOf(BUILT_SECTIONS, built({ doneWhen }));
  assert.deepEqual([ids(empty.open), ids(empty.fold)], [["doneWhen"], ["tryIt", "diff"]]);
});

test("the Evaluate tab draws the code outline as built with the C4 diagrams, in one section", () => {
  const outline = { units: [{ id: "share", name: "ShareService", kind: "service", change: "added" }] };
  const shown = sectionsOf(BUILT_SECTIONS, built({ outline }, [RAN]));
  assert.deepEqual(ids(shown.open), ["checks", "diagrams"]);
});

// ── The Land tab ───────────────────────────────────────────────

const draft = (repo: string, more: Record<string, unknown> = {}) => ({
  repo,
  title: `feat: add the export to ${repo}`,
  why: "The accountant needs the month as a file.",
  changes: ["A command writes the CSV.", "A test compares it to an expected file."],
  risk: { reversible: true, undo: "A revert removes the command.", reach: "The shop repo only." },
  ...more,
});
const pulls = (drafts: unknown[], more: Record<string, unknown> = {}) =>
  taskSchema.parse({ pulls: { kind: "pulls", version: 1, status: "waiting", body: { pulls: drafts } }, ...more });

test("a draft leaves the Land tab once its pull request is open, and what the drafts change is under For reference until then", () => {
  const waiting = pulls([draft("api"), draft("web")]);
  assert.deepEqual([ids(sectionsOf(PULLS_SECTIONS, waiting).open), ids(sectionsOf(PULLS_SECTIONS, waiting).fold)], [["drafts"], ["changes"]]);
  assert.equal(sectionsOf(PULLS_SECTIONS, waiting).fold[0]?.label, "What it changes");
  const one = pulls([draft("api"), draft("web")], { opened: [{ ...pull("api"), draftVersion: 1 }] });
  assert.deepEqual([ids(sectionsOf(PULLS_SECTIONS, one).open), draftsLeft(one).map((each) => each.repo)], [["opened", "drafts"], ["web"]]);
  const both = pulls([draft("api"), draft("web")], { opened: [{ ...pull("api"), draftVersion: 1 }, { ...pull("web"), draftVersion: 1 }] });
  assert.deepEqual([ids(sectionsOf(PULLS_SECTIONS, both).open), ids(sectionsOf(PULLS_SECTIONS, both).fold)], [["opened"], []]);
});

test("a new draft of an open pull request shows in the Land tab until the user approves it, and one of a merged pull request never does", () => {
  const second = (status: string, state = "open") => pulls([draft("api")], { opened: [{ ...pull("api"), state, draftVersion: 1 }], pulls: { kind: "pulls", version: 2, status, body: { pulls: [draft("api")] } } });
  assert.deepEqual([second("waiting"), second("sent-back"), second("approved"), second("waiting", "merged")].map((task) => draftsLeft(task).length), [1, 1, 0, 0]);
});

test("the replies to a review show under the pull requests they answer", () => {
  const reply = { thread: "t1", where: "src/export.ts:12", comment: "Why a stream?", reply: "A month can hold many rows." };
  const task = pulls([draft("api")], { opened: [{ ...pull("api"), draftVersion: 1 }], replies: { kind: "replies", version: 1, status: "waiting", body: { repo: "api", replies: [reply] } } });
  const shown = sectionsOf(PULLS_SECTIONS, task);
  assert.deepEqual(ids(shown.open), ["opened", "replies"]);
  assert.equal(shown.open[1]?.label, "Replies to the review on api");
  const alone = pulls([draft("api")], { opened: [pull("api")], replies: { kind: "replies", version: 1, status: "waiting", body: { repo: "api", replies: [], description: [{ was: "It retries.", now: "It runs once." }] } } });
  assert.equal(sectionsOf(PULLS_SECTIONS, alone).open[1]?.label, "Correction of the description on api");
});

test("a draft opens who reviews it and the body that goes out, which holds what changed and the QA plan, folds why, and names a danger only when one-way", () => {
  const templated = { template: ".github/PULL_REQUEST_TEMPLATE.md", body: "### Context\n\nWhy.\n" };
  const plain = sectionsOf(DRAFT_SECTIONS, keptDraftSchema.parse(draft("api", { qa: ["Run the export.", "Open the file."], reviewers: ["octocat"], ...templated })));
  assert.deepEqual([ids(plain.open), plain.fold.map((each) => each.label)], [["reviewers", "body"], ["Why"]]);
  assert.equal(plain.open.at(-1)?.label, "Body, in .github/PULL_REQUEST_TEMPLATE.md");
  const oneWay = sectionsOf(DRAFT_SECTIONS, keptDraftSchema.parse(draft("api", { risk: { reversible: false, undo: "The migration stays.", reach: "Every client." }, ...templated })));
  // Nothing to test by hand is not said: the QA plan is simply absent.
  assert.deepEqual([ids(oneWay.open), ids(oneWay.fold)], [["danger", "body"], ["why"]]);
});

test("a repo with no template says so before Open, and its body takes no template's name", () => {
  const bare = sectionsOf(DRAFT_SECTIONS, keptDraftSchema.parse(draft("api", { template: null, body: "## Why\n\nWhy.\n" })));
  assert.deepEqual([ids(bare.open), bare.open.at(-1)?.label, ids(bare.fold)], [["template", "body"], "Body", ["why"]]);
  // A draft kept from before bodies followed the template has no body to show, and says nothing of a template.
  const old = sectionsOf(DRAFT_SECTIONS, keptDraftSchema.parse(draft("api")));
  assert.deepEqual([ids(old.open), ids(old.fold)], [[], ["why", "changes"]]);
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

test("an answer opens what decides Agree, and folds what Claude read; an answer task's Build tab has no diff", () => {
  const answer = (body: Record<string, unknown>) =>
    answerArtifactSchema.parse({ kind: "answer", version: 1, status: "waiting", body: { answer: "Both apps sign in by code.", read: ["The login code."], ...body } });
  const full = answer({
    doneWhen: [{ line: 1, met: true, proof: "Login.swift:4 read." }],
    findings: [{ text: "iOS signs in by code.", source: "Login.swift:4" }],
    document: "drafts.md",
    unknowns: ["Whether Android keeps the password."],
  });
  const shown = sectionsOf(ANSWER_SECTIONS, full);
  assert.deepEqual([ids(shown.open), ids(shown.fold)], [["doneWhen", "findings", "document", "unknowns"], ["read"]]);
  const short = sectionsOf(ANSWER_SECTIONS, answer({ findings: [{ text: "iOS signs in by code.", source: "Login.swift:4" }] }));
  assert.deepEqual([ids(short.open), ids(short.fold)], [["findings"], ["read"]]);
  // Its mockups and pictures open first, above every line.
  const pictured = sectionsOf(ANSWER_SECTIONS, answer({ ...full.body, mockups: [{ file: "mockups/index.html", caption: "The board, two columns." }] }));
  assert.deepEqual([ids(pictured.open), ids(pictured.fold)], [["shown", "doneWhen", "findings", "document", "unknowns"], ["read"]]);
  const photo = sectionsOf(ANSWER_SECTIONS, answer({ ...full.body, media: [{ file: "shots/now.png", caption: "The board today." }] }));
  assert.equal(photo.open[0]?.id, "shown");
  const steps = [{ title: "Read the login", owner: "claude", state: "doing" }];
  assert.ok(ids(sectionsOf(TASK_SECTIONS, taskSchema.parse({ steps })).fold).includes("diff"));
  assert.ok(!ids(sectionsOf(TASK_SECTIONS, taskSchema.parse({ kind: "answer", steps })).fold).includes("diff"));
});

test("a light plan with no context or approach still opens its steps and its risk, and nothing empty shows", () => {
  const shown = sectionsOf(PLAN_SECTIONS, plan({ context: [], approach: [] }, [], "approved"));
  assert.deepEqual([ids(shown.open), ids(shown.fold)], [["steps", "risk"], []]);
});

test("the Intent tab never draws what the task was started on", () => {
  const interview = { ask: "Fix the typo", asStated: true };
  const brief = { problem: "A word is misspelled.", build: "The right word.", where: { epic: null, screen: null, before: [], after: [] }, words: [], links: [], version: 1, revision: null, at: 1 };
  for (const asked of [null, { quote: "Corrige la faute", ask: "Fix the typo" }, { quote: null, ask: "Fix the typo" }]) {
    const shown = sectionsOf(INTENT_SECTIONS, taskSchema.parse({ intent: "The typo is gone.", interview, asked, brief }));
    assert.deepEqual([ids(shown.open), ids(shown.fold)], [["brief"], []]);
  }
});

test("the Intent tab's questions count each question Claude dropped of the user's, as its list draws them", () => {
  const branches = [
    { id: "format", question: "Which format?", take: "CSV.", state: "answered", answer: "CSV" },
    { id: "zip", question: "Zip it?", take: "No.", state: "dropped", answer: "The file is small.", whose: "user" },
    { id: "size", question: "How big?", take: "Small.", state: "dropped", answer: "Not needed.", whose: "session" },
  ];
  const shown = sectionsOf(INTENT_SECTIONS, taskSchema.parse({ interview: { ask: "Add an export", branches } }));
  // No brief: its row hides.
  assert.deepEqual(ids(shown.open), ["questions"]);
  assert.equal(shown.open[0]?.label, "Questions and answers, 2");
});


test("a withdrawn artifact's status line says why, and one that waits says nothing of it", () => {
  const why = "The intent was asked again after this was written: the session writes it again from the new state.";
  assert.equal(withdrawnLine({ status: "withdrawn", note: why }), `Withdrawn: ${why}`);
  assert.equal(withdrawnLine({ status: "waiting", note: null }), null);
});
