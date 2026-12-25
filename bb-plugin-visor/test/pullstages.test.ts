// The stages of a landing through pull requests, from one list: each pull request's facts name the stage it is in,
// the landing is in the stage of the one furthest behind, and the task records each stage it enters with its time.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pullSchema, taskSchema, type Task } from "../model/index.js";
import { PULL_STAGES, PullStage, pullStageOf, stageOfPull, withLandTrail } from "../read/landing.js";
import { workflowOf, type StepRow } from "../read/workflow.js";
import { pullCardLine } from "../read/move.js";

const built = { kind: "built", version: 1, status: "approved", body: { outcome: "The api lists prices.", visible: false } };
const pull = (repo: string, facts: Record<string, unknown> = {}) => pullSchema.parse({ repo, url: `https://github.com/o/${repo}/pull/1`, ...facts });
const draft = (repo: string) => ({ repo, title: `${repo} lists prices`, why: "Prices.", changes: ["Lists prices."], risk: { reversible: true, undo: "All of it.", reach: "The price list." } });
const drafts = (...repos: string[]) => ({ kind: "pulls", version: 1, status: "approved", body: { pulls: repos.map(draft) } });
const landing = (fields: Record<string, unknown>): Task => taskSchema.parse({ landing: "pull-request", built, keys: ["SHOP-1"], ...fields });

test("the stages are Open, Checks, Review, Merge, then Tickets and QA plan", () => {
  assert.deepEqual(PULL_STAGES.map((each) => each.label), ["Open", "Checks", "Review", "Merge", "Tickets and QA plan"]);
});

test("every pull request state maps to its stage", () => {
  const cases: [Record<string, unknown>, string][] = [
    [{ checks: "running" }, PullStage.checks],
    [{ checks: "failing" }, PullStage.checks],
    [{ checks: "failing", push: { from: "a", to: "b", forced: false } }, PullStage.checks],
    [{ checks: "passing", review: "waiting" }, PullStage.review],
    [{ checks: "none", review: "changes" }, PullStage.review],
    [{ checks: "passing", review: "approved", changesAsked: true }, PullStage.review],
    [{ checks: "passing", comments: [{ thread: "t1", where: "a.ts:1", url: "u", author: "r", waitsOn: "user" }] }, PullStage.review],
    [{ checks: "passing", review: "approved" }, PullStage.merge],
    [{ checks: "none", review: "none" }, PullStage.merge],
    [{ checks: "passing", review: "approved", blocked: true }, PullStage.merge],
    [{ checks: "failing", conflict: true }, PullStage.merge],
    [{ state: "merged" }, PullStage.tickets],
    [{ state: "closed", checks: "passing", review: "waiting" }, PullStage.review],
  ];
  for (const [facts, stage] of cases) assert.equal(stageOfPull(pull("shop", facts)), stage, JSON.stringify(facts));
});

test("a landing is in the stage of the pull request furthest behind, and Open while a draft waits for its press", () => {
  const ahead = pull("shop", { checks: "passing", review: "approved" });
  const behind = pull("api", { checks: "passing", review: "waiting" });
  assert.equal(pullStageOf(landing({ pulls: drafts("shop", "api"), opened: [ahead, behind] })), PullStage.review);
  assert.equal(pullStageOf(landing({ pulls: drafts("shop", "api"), opened: [ahead] })), PullStage.open, "the api draft waits for its press");
  assert.equal(pullStageOf(landing({ pulls: drafts("shop", "api"), opened: [pull("shop", { state: "merged" }), behind] })), PullStage.review, "a merged one is past");
  assert.equal(pullStageOf(landing({ pulls: drafts("shop"), opened: [pull("shop", { state: "merged" })] })), PullStage.tickets);
  assert.equal(pullStageOf(landing({ pulls: drafts("shop"), opened: [pull("shop", { state: "merged" })], mergeHandled: true })), PullStage.handled);
  assert.equal(pullStageOf(landing({ pulls: drafts("shop"), opened: [pull("shop", { state: "merged" })], keys: [] })), PullStage.handled, "no ticket: the landing ends at the merge");
  assert.equal(pullStageOf(landing({ pulls: drafts("shop"), opened: [pull("shop", { state: "closed" })] })), null, "every pull request closed: no stage");
  assert.equal(pullStageOf(landing({})), null, "no stage before the drafts");
  assert.equal(pullStageOf(taskSchema.parse({ landing: "main", built })), null, "a landing on main has none of these");
});

test("the trail records each stage change with its time, and a push after review moves the landing back to Checks", () => {
  const steps: [number, Record<string, unknown>][] = [
    [1_000, { opened: [] }],
    [2_000, { opened: [pull("shop", { checks: "running" })] }],
    [3_000, { opened: [pull("shop", { checks: "passing", review: "waiting" })] }],
    [3_500, { opened: [pull("shop", { checks: "passing", review: "waiting" })] }],
    [4_000, { opened: [pull("shop", { checks: "running", review: "waiting" })] }],
    [5_000, { opened: [pull("shop", { checks: "passing", review: "approved" })] }],
    [6_000, { opened: [pull("shop", { state: "merged" })] }],
    [7_000, { opened: [pull("shop", { state: "merged" })], mergeHandled: true }],
  ];
  let task = landing({ pulls: drafts("shop") });
  for (const [at, facts] of steps) task = withLandTrail({ ...task, ...landing({ pulls: drafts("shop"), ...facts }), landTrail: task.landTrail }, at);
  assert.deepEqual(
    task.landTrail.map((entry) => [entry.stage, entry.at]),
    [
      [PullStage.open, 1_000],
      [PullStage.checks, 2_000],
      [PullStage.review, 3_000],
      [PullStage.checks, 4_000],
      [PullStage.merge, 5_000],
      [PullStage.tickets, 6_000],
      [PullStage.handled, 7_000],
    ],
  );
});

const IDLE = { working: false, pending: false };
const MIN = 60_000;
const NOW = 100 * MIN;
/** The Land row's stage rows of a task in its landing, each as its label, state and time. */
function landOf(fields: Record<string, unknown>): readonly StepRow[] {
  const task = landing({ steps: [{ title: "Build it", owner: "claude", state: "done", proof: "seen" }], pulls: drafts("shop"), ...fields });
  return workflowOf(task, IDLE, NOW).find((row) => row.key === "land")!.rows!;
}
const states = (rows: readonly StepRow[]) => rows.map((row) => [row.title, row.state, row.trailing ?? null]);

test("one pull request in review lists the stages it passed with their times, the one it is in since when, and those to come", () => {
  const rows = landOf({
    opened: [pull("shop", { checks: "passing", review: "waiting" })],
    landTrail: [{ stage: PullStage.open, at: 10 * MIN }, { stage: PullStage.checks, at: 70 * MIN }, { stage: PullStage.review, at: 82 * MIN }],
  });
  assert.deepEqual(states(rows), [
    ["Open", "done", "1 h"],
    ["Checks", "done", "12 min"],
    ["Review", "other", "18 min"],
    ["Merge", "todo", null],
    ["Tickets and QA plan", "todo", null],
  ]);
  assert.equal(rows[2]!.link?.url, "https://github.com/o/shop/pull/1", "the stage in hand carries its one pull request's link");
});

test("several pull requests: the landing is in the stage of the one furthest behind, each listed under its stage", () => {
  const rows = landOf({
    pulls: drafts("shop", "kit", "staff"),
    opened: [pull("shop", { number: 151, checks: "passing", review: "changes" }), pull("kit", { number: 33, checks: "passing", review: "waiting" }), pull("staff", { number: 60, checks: "passing", review: "approved" })],
    landTrail: [{ stage: PullStage.open, at: 10 * MIN }, { stage: PullStage.checks, at: 70 * MIN }, { stage: PullStage.review, at: 82 * MIN }],
  });
  const review = rows.find((row) => row.title === "Review")!;
  assert.equal(review.state, "other");
  assert.deepEqual(review.rows?.map((row) => row.title), ["shop #151", "kit #33"]);
  assert.ok(review.rows?.every((row) => row.linkTitle), "each is named by its link");
  assert.equal(rows.find((row) => row.title === "Merge")?.about, "Here already: staff #60: approved.");
});

test("a send-back after review puts the landing back in Checks, Review to come, and Checks sums its spans once done", () => {
  const trail = [{ stage: PullStage.open, at: 10 * MIN }, { stage: PullStage.checks, at: 20 * MIN }, { stage: PullStage.review, at: 30 * MIN }, { stage: PullStage.checks, at: 90 * MIN }];
  assert.deepEqual(states(landOf({ opened: [pull("shop", { checks: "running", review: "waiting" })], landTrail: trail })).slice(1, 3), [
    ["Checks", "other", "10 min"],
    ["Review", "todo", null],
  ]);
  const again = [...trail, { stage: PullStage.review, at: 95 * MIN }];
  assert.deepEqual(states(landOf({ opened: [pull("shop", { checks: "passing", review: "waiting" })], landTrail: again })).slice(1, 3), [
    ["Checks", "done", "15 min"],
    ["Review", "other", "5 min"],
  ]);
});

test("a closed pull request is named under the stage it left, and a stage never entered is skipped", () => {
  const rows = landOf({
    pulls: drafts("shop", "kit"),
    opened: [pull("shop", { number: 1, checks: "none", review: "none" }), pull("kit", { number: 2, state: "closed", checks: "failing" })],
    landTrail: [{ stage: PullStage.open, at: 10 * MIN }, { stage: PullStage.merge, at: 20 * MIN }],
  });
  assert.deepEqual(states(rows).slice(0, 4), [
    ["Open", "done", "10 min"],
    ["Checks", "skipped", null],
    ["Review", "skipped", null],
    // Nobody was asked to review the open one: it waits on the user.
    ["Merge", "you", "1 h"],
  ]);
  assert.equal(rows[1]!.about, "kit #2: closed.");
});

test("a pull request's card on the Land sheet starts its state line with the stage it is in; a merged or closed one does not", () => {
  assert.equal(pullCardLine(pull("shop", { checks: "passing", review: "waiting" })).text, "Review: waits on the reviewer");
  assert.equal(pullCardLine(pull("shop", { checks: "failing" })).text, "Checks: checks fail");
  assert.equal(pullCardLine(pull("shop", { checks: "passing", review: "approved", blocked: true })).text, "Merge: a branch rule blocks the merge");
  assert.equal(pullCardLine(pull("shop", { state: "draft", checks: "running" })).text, "Checks: draft, waits on the checks");
  const approved = { checks: "passing", review: "approved" };
  const differs = { title: null, body: null, reviewers: ["bo"], refused: null };
  assert.deepEqual(pullCardLine(pull("shop", approved)), { group: "needs-you", text: "Approved: ready for you to merge" });
  assert.equal(pullCardLine(pull("shop", { ...approved, differs })).text, "Approved: ready for you to merge", "an approval needs no more reviewers");
  assert.deepEqual(pullCardLine(pull("shop", { ...approved, differs: { ...differs, title: "Older" } })), { group: "needs-you", text: "Approved: settle its text, then merge" });
  assert.deepEqual(pullCardLine(pull("shop", { ...approved, state: "draft" })), { group: "resting", text: "Merge: draft, approved" });
  assert.equal(pullCardLine(pull("shop", { state: "merged" })).text, "Merged");
  assert.equal(pullCardLine(pull("shop", { state: "closed" })).text, "Closed");
});

test("an approved pull request's row says whether its text is settled before the merge", () => {
  const lead = (fields: Record<string, unknown>) =>
    JSON.stringify(workflowOf(landing({ steps: [{ title: "Build it", owner: "claude", state: "done", proof: "seen" }], pulls: drafts("shop"), opened: [pull("shop", { checks: "passing", review: "approved", ...fields })] }), IDLE, NOW));
  assert.match(lead({}), /"Approved, for you to merge\."/);
  assert.match(lead({ differs: { title: "Older", body: null, reviewers: [], refused: null } }), /"Approved, for you to settle its text, then merge\."/);
});

test("every pull request closed: the Land row asks nothing and lists no stage", () => {
  const land = workflowOf(landing({ steps: [{ title: "Build it", owner: "claude", state: "done", proof: "seen" }], pulls: drafts("shop"), opened: [pull("shop", { state: "closed" })] }), IDLE, NOW).find((row) => row.key === "land")!;
  assert.equal(land.cta, undefined);
  assert.ok(!(land.rows ?? []).some((row) => row.cta), "no press waits under it");
});
