// Where a task stands on its four-stage track (move.ts, stageOf): the Track draws it in the sidebar
// and the chief's queue, at the same width for any number of steps.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pullSchema, taskSchema, type Task } from "../model/index.js";
import { STAGES, stageOf, whoseStage } from "../read/move.js";

const blank = taskSchema.parse({});
const step = { title: "Add the field", owner: "claude", state: "todo" };
// stageOf reads only whether an artifact is there, so its body stands in as an empty one.
const artifact = {} as NonNullable<Task["plan"]>;
const with_ = (fields: Partial<Record<keyof Task, unknown>>) => ({ ...blank, ...fields }) as Task;
const pull = (state: "open" | "merged" | "closed") => pullSchema.parse({ repo: "shop", url: "https://example.invalid/pull/1", state });

test("a task passes Intent, Build, Evaluate and Land, in that order: a plan is the Build stage's draft", () => {
  assert.deepEqual(STAGES, ["Intent", "Build", "Evaluate", "Land"]);
  assert.equal(stageOf(null), 0);
  assert.equal(stageOf(blank), 0);
  assert.equal(stageOf(with_({ plan: artifact })), 1);
  assert.equal(stageOf(with_({ plan: artifact, steps: [step] })), 1);
  assert.equal(stageOf(with_({ steps: [step], built: artifact })), 2);
  assert.equal(stageOf(with_({ steps: [step], answer: artifact })), 2);
  assert.equal(stageOf(with_({ built: artifact, pulls: artifact })), 3);
  assert.equal(stageOf(with_({ built: artifact, opened: [pull("open")] })), 3);
  assert.equal(stageOf(with_({ built: artifact, land: { state: "landing" } })), 3);
});

test("a task is finished where moveOf ends it: landed, merged, no repo changed, answer agreed, or closed", () => {
  assert.equal(stageOf(with_({ land: { state: "landed" } })), STAGES.length);
  assert.equal(stageOf(with_({ opened: [pull("merged"), pull("merged")] })), STAGES.length);
  assert.equal(stageOf(with_({ built: { status: "approved", ahead: [] }, landing: "pull-request" })), STAGES.length);
  assert.equal(stageOf(with_({ answer: { status: "approved" } })), STAGES.length);
  assert.equal(stageOf(with_({ steps: [step] }), true), STAGES.length);
});

test("a pull request closed without a merge, or one still open, leaves the task on Land", () => {
  assert.equal(stageOf(with_({ opened: [pull("merged"), pull("closed")] })), 3);
  assert.equal(stageOf(with_({ opened: [pull("merged"), pull("open")] })), 3);
  assert.equal(stageOf(with_({ built: { status: "approved", ahead: ["shop"] }, landing: "pull-request" })), 2);
  assert.equal(stageOf(with_({ answer: { status: "waiting" } })), 2);
});

test("the stage in hand is the user's, Claude's or someone else's, by whose move it is", () => {
  assert.equal(whoseStage({ group: "needs-you" }), "you");
  assert.equal(whoseStage({ group: "working" }), "claude");
  assert.equal(whoseStage({ group: "waiting" }), "other");
  assert.equal(whoseStage({ group: "resting" }), "other");
});
