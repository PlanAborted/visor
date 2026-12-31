// What a report or a plan that came back says is new: read against the version the user decided, line by line.
import assert from "node:assert/strict";
import { test } from "node:test";
import { decidedBuilt, decidedPlan, openRows, planChange, reportChange } from "../read/changed.js";
import { doneLines } from "../read/interview.js";
import { SHAPED } from "./support/host.js";
import { seedTask } from "./support/seeds.js";

const report = seedTask("x-built-back");
const plan = seedTask("x-plan-back").plan!;

test("a report that came back counts the lines that read otherwise, and keeps the others as they were", () => {
  const change = reportChange(report.built!, doneLines(report))!;
  assert.deepEqual(change.rows.changed.map((row) => row.kind === "requirement" && row.answer.line), [3]);
  assert.deepEqual([change.count, change.rows.same.length, change.drifts.same.length, change.note], [2, 2, 1, "Draw both days, and check Safari"]);
});

test("what a command printed at another run is no change; what the report says of it is", () => {
  const { before, body } = report.built!;
  const rerun = { ...body, result: before!.body.result, doneWhen: before!.body.doneWhen.map((line) => ({ ...line, evidence: line.evidence.map((each) => (each.kind === "run" ? { ...each, output: "another run" } : each)) })), unverified: before!.body.unverified };
  assert.equal(reportChange({ ...report.built!, body: rerun }, doneLines(report))?.count, 0);
});

test("a result row that reads otherwise counts as changed, and none does against a report that held no result", () => {
  const { before, body } = report.built!;
  const [first, ...rest] = before!.body.result;
  const now = { ...report.built!, body: { ...body, result: [{ ...first!, now: "Refused at once" }, ...rest] } };
  const change = reportChange(now, doneLines(report))!;
  assert.deepEqual([change.result.map((row) => row.now), change.count], [["Refused at once"], 2]);
  assert.deepEqual(reportChange({ ...now, before: { ...before!, body: { ...before!.body, result: [] } } }, doneLines(report))?.result, []);
});

test("a changed outcome and a result row that is gone count as changed", () => {
  const { before, body } = report.built!;
  const shorter = { ...report.built!, body: { ...before!.body, outcome: "A clash is refused.", result: body.result.slice(1, 2) } };
  const change = reportChange(shorter, doneLines(report))!;
  assert.deepEqual([change.gone.map((row) => row.what), change.result, change.count], [["A second booking at 23:30"], [], 2]);
});

test("a line not met, or not checked, stays in sight though it is as it was", () => {
  const { before } = report.built!;
  const same = reportChange({ ...report.built!, body: { ...before!.body, drifts: [] } }, doneLines(report))!;
  assert.deepEqual(openRows(same.rows.same).map((row) => row.state), ["unmet", "unchecked"]);
});

test("a first report, and one with no line as it was, is read whole", () => {
  const { body } = report.built!;
  assert.equal(reportChange({ ...report.built!, before: null }, doneLines(report)), null);
  const other = { ...body, drifts: [], doneWhen: body.doneWhen.map((line) => ({ ...line, proof: `${line.proof} Again.` })) };
  assert.equal(reportChange({ ...report.built!, body: other }, doneLines(report)), null);
});

test("a plan names the steps that changed by their place, and those that are gone", () => {
  assert.deepEqual([planChange(plan)?.steps, planChange(plan)?.gone, planChange(plan)?.sameReach], [{ changed: [2], same: [0, 1, 3] }, [], true]);
  assert.deepEqual([planChange(plan)?.sameDesign, planChange({ ...plan, body: { ...plan.body, design: SHAPED.design } })?.sameDesign], [true, false]);
  const shorter = planChange({ ...plan, body: { ...plan.body, steps: plan.body.steps.slice(0, 2), notDoing: ["No partial refund."] } })!;
  assert.deepEqual([shorter.steps.changed, shorter.gone.length, shorter.count, shorter.sameLeftOut], [[], 2, 2, false]);
});

test("a version is kept to read the next one against once the user decided it, never while it waited or when another did", () => {
  const sent = { ...plan, status: "sent-back" as const, note: "Say why" };
  assert.deepEqual([decidedPlan(sent)?.version, decidedPlan(sent)?.note], [2, "Say why"]);
  assert.equal(decidedPlan(plan)?.version, 1, "one that waited passes on the version it was read against");
  assert.equal(decidedPlan({ ...sent, by: "chief" })?.version, 1);
  assert.equal(decidedBuilt({ ...report.built!, status: "approved" })?.version, 2);
  assert.equal(decidedBuilt(null), null);
});
