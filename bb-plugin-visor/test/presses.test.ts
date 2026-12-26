// The words on a plan's sheet (read/presses.ts): its question, the step a revert does not undo, what holds Approve,
// and what follows it. The yes to an intent, on each kind of task.
import { test } from "node:test";
import assert from "node:assert/strict";
import { planSchema, stepSchema, taskKindSchema } from "../model/index.js";
import { mechanicRefusal } from "../read/mechanic.js";
import { choicesLeft, draftFollows, intentYes, planFollows, planLabel, planQuestion, planUndo, systemProof } from "../read/presses.js";

const planOf = (steps: object[], more: object = {}) =>
  planSchema.parse({
    intent: "A cancelled bake is refunded.",
    steps: steps.map((step, index) => ({ title: `Part ${index + 1}`, owner: "claude", ...step })),
    risk: { reversible: !steps.some((step) => "oneWay" in step), undo: "Money sent stays sent.", reach: "Every customer." },
    ...more,
  });

test("Approve waits for every choice, the first option included, and says how many are left", () => {
  assert.deepEqual([[null, null], [0, null], [0, 1], []].map((picks) => planLabel(choicesLeft(picks))), ["2 choices left", "1 choice left", "Approve the plan", "Approve the plan"]);
});

test("the question says what the plan is for, and a plan that gives no purpose still asks", () => {
  assert.equal(planQuestion({ purpose: "refund a cancelled bake" }), "Approve the plan to refund a cancelled bake?");
  assert.equal(planQuestion({ purpose: "refund a cancelled bake?" }), "Approve the plan to refund a cancelled bake?");
  assert.equal(planQuestion({ purpose: null }), "Approve this plan?");
});

test("the plan names each step a revert does not undo, and an older plan says that some of it stays", () => {
  assert.equal(planUndo(planOf([{}, { oneWay: true }])), "Step 2 cannot be undone");
  assert.equal(planUndo(planOf([{ oneWay: true }, {}, { oneWay: true }])), "Steps 1 and 3 cannot be undone");
  assert.equal(planUndo(planOf([{}])), null);
  assert.equal(planUndo(planOf([{}], { risk: { reversible: false, undo: "Rows stay.", reach: "All." } })), "A revert does not undo all of it");
});

test("the bar says a one-way step asks again only when that step puts its change on a card", () => {
  const steps = [{}, { oneWay: true }];
  const card = { system: "Stripe", change: "One bake is refunded." };
  assert.equal(planFollows(planOf(steps, { realSystems: [{ ...card, step: 2 }] }), []), "Claude starts on step 1. Step 2 asks you first.");
  assert.equal(planFollows(planOf(steps, { realSystems: [{ ...card, step: 1 }] }), []), "Claude starts on step 1. Step 2 cannot be undone, and the plan names no card that asks you first.");
});

test("a plan proposed again names the first step that is still to do", () => {
  const held = [stepSchema.parse({ title: "Part 1", owner: "claude", state: "done", proof: "Seen." })];
  assert.equal(planFollows(planOf([{}, {}]), held), "Claude goes on with step 2.");
  assert.equal(planFollows(planOf([{}, { afterLanding: true }]), held), "Claude goes on with the plan.");
});

test("a step of the user's own is named as theirs, and never as one that asks them again", () => {
  const paid = [{ owner: "you", inPerson: "payment", oneWay: true }, {}];
  assert.equal(planFollows(planOf(paid, { realSystems: [{ system: "Bank", change: "The supplier is paid.", step: 1 }] }), []), "Step 1 is yours, and comes first.");
});

test("a one-way step that is done asks nothing again", () => {
  const card = { system: "Stripe", change: "One bake is refunded.", step: 1, why: null };
  const plan = planOf([{ oneWay: true }, {}], { realSystems: [card] });
  const held = [stepSchema.parse({ title: "Part 1", owner: "claude", state: "done", proof: "Seen." })];
  assert.equal(planFollows(plan, held), "Claude goes on with step 2.");
  assert.deepEqual([systemProof(plan, card, held), systemProof(plan, card, [])], ["Step 1 is done.", "Step 1 asks you before it runs."]);
});

test("several one-way steps are named together", () => {
  const card = { system: "Stripe", change: "One bake is refunded." };
  const plan = planOf([{ oneWay: true }, { oneWay: true }, { oneWay: true }], { realSystems: [1, 2, 3].map((step) => ({ ...card, step })) });
  assert.equal(planUndo(plan), "Steps 1, 2 and 3 cannot be undone");
  assert.equal(planFollows(plan, []), "Claude starts on step 1. Steps 1, 2 and 3 ask you first.");
});

/** The kinds whose session may record an intent: the ones that reach a sheet asking for the yes. */
const KINDS_WITH_INTENT = taskKindSchema.options.filter((kind) => mechanicRefusal({ kind }) === null);

test("the yes to an intent says what it does on each kind of task that asks for it", () => {
  assert.deepEqual(KINDS_WITH_INTENT, ["change", "answer"]);
  assert.deepEqual(KINDS_WITH_INTENT.map((kind) => intentYes(kind).why), [
    "Is this what you want? Everything is built and judged from this page.",
    "Is this what you want? Your yes sets what the answer is judged on. It builds nothing.",
  ]);
  assert.deepEqual(KINDS_WITH_INTENT.map((kind) => intentYes(kind).press), ["Yes, build this", "Yes, answer this"]);
});

test("on an answer task, nothing beside the yes promises a build", () => {
  const { why, takesUp, ...words } = intentYes("answer");
  assert.match(why, /It builds nothing\.$/);
  for (const text of [...Object.values(words), takesUp(1), takesUp(2)]) assert.doesNotMatch(text, /\b(build|built|plans)\b/i);
});

test("what follows a yes to a draft counts the points still open, and names what Claude does with them", () => {
  assert.deepEqual([0, 1, 2].map((open) => draftFollows("change", open)), ["Claude plans it and starts.", "1 point still open. Claude proposes it in the plan.", "2 points still open. Claude proposes them in the plan."]);
  assert.deepEqual([0, 1, 2].map((open) => draftFollows("answer", open)), ["Claude looks into it and answers.", "1 point still open. Claude looks into it and answers.", "2 points still open. Claude looks into them and answers."]);
});
