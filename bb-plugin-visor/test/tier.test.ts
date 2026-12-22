// The tier rule and the moves that follow from it: pure functions, no bb.
import { test } from "node:test";
import assert from "node:assert/strict";
import { storedTaskSchema, taskSchema } from "../model/index.js";
import { moveOf } from "../read/move.js";
import { needsLastPass, raised, repoCount, reviewAgents, tierOf, planCovers } from "../read/tier.js";

const calm = { approachOpen: false, wideReach: false, named: false };
const own = { reversible: true, work: false } as const;

test("one repo that a revert undoes is light, at any number of steps", () => {
  assert.equal(tierOf({ repos: 1, ...own, stakes: calm }).level, "light");
});

test("a second repo makes it medium", () => {
  assert.equal(tierOf({ repos: 2, ...own, stakes: calm }).level, "medium");
});

test("a one-way door, an open approach or a wide reach makes it heavy", () => {
  assert.equal(tierOf({ repos: 1, reversible: false, work: false, stakes: calm }).level, "heavy");
  assert.equal(tierOf({ repos: 1, ...own, stakes: { ...calm, approachOpen: true } }).level, "heavy");
  assert.equal(tierOf({ repos: 1, ...own, stakes: { ...calm, wideReach: true } }).level, "heavy");
});

test("a named change in one repo of the user's own projects is quick, and a work folder's is light", () => {
  const named = { ...calm, named: true };
  assert.equal(tierOf({ repos: 1, ...own, stakes: named }).level, "quick");
  assert.equal(tierOf({ repos: 1, ...own, stakes: calm }).level, "light");
  assert.equal(tierOf({ repos: 1, reversible: true, work: true, stakes: named }).level, "light");
  // A project setting that cannot be read is not one of the user's own projects.
  assert.equal(tierOf({ repos: 1, reversible: true, work: null, stakes: named }).level, "light");
  assert.equal(tierOf({ repos: 2, ...own, stakes: named }).level, "medium");
  assert.equal(tierOf({ repos: 1, reversible: false, work: false, stakes: named }).level, "heavy");
});

test("a quick task that proves larger rises to light", () => {
  assert.equal(raised({ level: "quick", why: "held" }, { level: "light", why: "new" }).level, "light");
  assert.equal(raised({ level: "light", why: "held" }, { level: "quick", why: "new" }).level, "light");
});

test("a tier only rises", () => {
  const heavy = { level: "heavy" as const, why: "held" };
  assert.equal(raised(heavy, { level: "light", why: "new" }), heavy);
  assert.equal(raised({ level: "light", why: "held" }, { level: "medium", why: "new" }).level, "medium");
});

test("repos count the named ones, or the thread's own and the linked ones", () => {
  assert.equal(repoCount([null, null], 0), 1);
  assert.equal(repoCount(["a", "b", "a"], 0), 2);
  assert.equal(repoCount([null], 2), 3);
});

test("a raised task with no approved plan asks for one", () => {
  const task = taskSchema.parse({ tier: { level: "medium", why: "it changes 2 repos" }, steps: [{ title: "Edit", owner: "claude" }] });
  const move = moveOf(task, { working: false, pending: false });
  assert.equal(move.group, "needs-you");
  assert.match(move.action?.message ?? "", /visor_propose_plan/);
});

test("a landing that stopped is the user's, and one that landed rests", () => {
  const base = { landing: "main", built: { kind: "built", version: 1, status: "approved", body: { outcome: "x", changes: [{ text: "x" }], tryIt: ["x"], visible: false, checks: [{ command: "x", passed: true, saw: "x" }] } } };
  const stopped = taskSchema.parse({ ...base, land: { state: "stopped", tries: 3, detail: "shop: the rebase on main conflicts", at: 1 } });
  assert.equal(moveOf(stopped, { working: false, pending: false }).group, "needs-you");
  const landed = taskSchema.parse({ ...base, land: { state: "landed", tries: 1, detail: null, at: 1 } });
  assert.equal(moveOf(landed, { working: false, pending: false }).group, "resting");
});

test("an unread reply alone rests", () => {
  assert.equal(moveOf(null, { working: false, pending: false }).group, "resting");
});

test("a report a review thread held reads back as waiting on the user", () => {
  const stored = storedTaskSchema.parse({
    built: { kind: "built", version: 2, status: "reviewing", body: { outcome: "x", changes: [{ text: "x" }], tryIt: ["x"], visible: false, checks: [{ command: "x", passed: true, saw: "x" }] } },
  });
  assert.equal(stored.built?.status, "waiting");
});

test("every tier needs verification-skeptic, and a change on a screen or in a work project needs correctness-critic", () => {
  assert.deepEqual(reviewAgents("light", { visible: false, work: false }), ["verification-skeptic"]);
  assert.deepEqual(reviewAgents("light", { visible: true, work: false }), ["verification-skeptic", "correctness-critic"]);
  assert.deepEqual(reviewAgents("light", { visible: false, work: true }), ["verification-skeptic", "correctness-critic"]);
  assert.deepEqual(reviewAgents("light", { visible: false, work: null }), ["verification-skeptic", "correctness-critic"]);
  assert.deepEqual(reviewAgents("medium", { visible: true, work: true }), ["verification-skeptic", "correctness-critic"]);
  assert.deepEqual(reviewAgents("heavy", { visible: true, work: true }), ["verification-skeptic", "correctness-critic", "security-reviewer"]);
});

test("only a heavy task needs a last pass on its finished code", () => {
  assert.deepEqual((["quick", "light", "medium", "heavy"] as const).filter(needsLastPass), ["heavy"]);
});

test("a quick change runs verification-skeptic alone, on a screen too, and builds with no plan of its tier", () => {
  assert.deepEqual(reviewAgents("quick", { visible: false, work: false }), ["verification-skeptic"]);
  assert.deepEqual(reviewAgents("quick", { visible: true, work: false }), ["verification-skeptic"]);
  assert.equal(planCovers({ tier: { level: "quick", why: "named" }, plan: null }), true);
});

test("a light plan in force does not cover a task that rose, and a plan at its tier does", () => {
  const plan = (tier: "light" | "medium" | null) =>
    ({ status: "approved", tier }) as unknown as NonNullable<Parameters<typeof planCovers>[0]["plan"]>;
  const medium = { level: "medium", why: "it changes 2 repos" } as const;
  assert.equal(planCovers({ tier: medium, plan: plan("light") }), false);
  assert.equal(planCovers({ tier: medium, plan: plan("medium") }), true);
  // A plan from before plans kept their tier was proposed at the task's tier.
  assert.equal(planCovers({ tier: medium, plan: plan(null) }), true);
  assert.equal(planCovers({ tier: medium, plan: null }), false);
  assert.equal(planCovers({ tier: { level: "light", why: "one repo" }, plan: null }), true);
});

test("a task that rose above its light plan asks for the plan again", () => {
  const body = { intent: "x", steps: [{ title: "Edit", owner: "claude" }], risk: { reversible: true, undo: "x", reach: "x" } };
  const task = (tier: "light" | "medium") =>
    taskSchema.parse({ tier: { level: "medium", why: "it changes 2 repos" }, steps: [{ title: "Edit", owner: "claude" }], plan: { kind: "plan", version: 1, status: "approved", tier, body } });
  assert.equal(moveOf(task("light"), { working: false, pending: false }).text, "Ask for a plan");
  assert.equal(moveOf(task("medium"), { working: false, pending: false }).text, "Start step 1");
});
