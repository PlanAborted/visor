// A landing's line on the sidebar row and the task's list says its stage and how long it has run, in its words: the
// move's text leaves the time out, so it stays the same from one minute to the next, and its timed parts place it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pullSchema, taskSchema } from "../model/index.js";
import { moveOf, timedText, WHO_MAX } from "../read/move.js";
import { workflowOf } from "../read/workflow.js";

const AT_REST = { working: false, pending: false };
const built = { kind: "built", version: 1, status: "approved", body: { outcome: "The api lists prices.", visible: false } };
const onMain = (land: Record<string, unknown>, stages: string[]) =>
  taskSchema.parse({
    landing: "main",
    built,
    land: { tries: 1, detail: null, at: 1_000, ...land },
    landTrail: stages.map((stage, index) => ({ stage, at: 1_000 + index * 60_000 })),
  });
const read = (task: ReturnType<typeof taskSchema.parse>) => {
  const move = moveOf(task, AT_REST);
  return { text: move.text, since: move.since, shown: timedText(move, "3 min") };
};

test("a running stage says its time after its name", () => {
  const task = onMain({ state: "landing" }, ["rest", "turn", "rebase", "check"]);
  assert.deepEqual(read(task), { text: "Landing: check", since: 181_000, shown: "Landing: check, 3 min" });
});

test("a wait behind another task names it, cut to a wait line's room, with its time at the end", () => {
  const task = onMain({ state: "landing", ahead: { threadId: "thr_other", title: "Export prices" } }, ["rest", "turn"]);
  assert.deepEqual(read(task), { text: "Lands after Export prices", since: 61_000, shown: "Lands after Export prices, 3 min" });
  const long = onMain({ state: "landing", ahead: { threadId: "thr_other", title: "Bake time on receipts" } }, ["rest", "turn"]);
  assert.ok(moveOf(long, AT_REST).text.length <= "Waits on ".length + WHO_MAX);
});

test("a wait behind another task's landing waits on that task, while a stage of its own works", () => {
  const behind = onMain({ state: "landing", ahead: { threadId: "thr_other", title: "Export prices" } }, ["rest", "turn"]);
  assert.equal(moveOf(behind, AT_REST).group, "waiting");
  assert.equal(workflowOf(behind, AT_REST).find((row) => row.key === "land")?.state, "other");
  assert.equal(moveOf(onMain({ state: "landing" }, ["rest", "turn", "rebase"]), AT_REST).group, "working");
});

test("a stop names the stage it stopped in, with its time since the stop", () => {
  const task = onMain({ state: "stopped", tries: 3, detail: "A check failed.", at: 500_000 }, ["rest", "turn", "rebase", "check"]);
  const move = moveOf(task, AT_REST);
  assert.equal(move.group, "needs-you");
  assert.deepEqual(read(task), { text: "Landing stopped: check", since: 500_000, shown: "Landing stopped: check, 3 min" });
});

test("a landing through pull requests names its stage and what it waits on, with the time the stage has run", () => {
  const task = taskSchema.parse({
    landing: "pull-request",
    built,
    opened: [pullSchema.parse({ repo: "shop", url: "https://github.com/o/shop/pull/1", checks: "running" })],
    landTrail: [{ stage: "drafted", at: 1_000 }, { stage: "pr-checks", at: 4_000 }],
  });
  assert.deepEqual(read(task), { text: "Checks: running", since: 4_000, shown: "Checks: running, 3 min" });
});

test("a line with no kept start says no time", () => {
  const task = taskSchema.parse({ landing: "pull-request", built, opened: [pullSchema.parse({ repo: "shop", url: "https://github.com/o/shop/pull/1", checks: "running" })] });
  assert.deepEqual(read(task), { text: "Checks: running", since: null, shown: "Checks: running" });
});

test("a pull request in review reads its stage, its wait and the time since the review stage started again", () => {
  const task = taskSchema.parse({
    landing: "pull-request",
    built,
    opened: [pullSchema.parse({ repo: "shop", url: "https://github.com/o/shop/pull/1", checks: "passing", review: "waiting" })],
    landTrail: [{ stage: "drafted", at: 1_000 }, { stage: "pr-checks", at: 2_000 }, { stage: "review", at: 3_000 }, { stage: "pr-checks", at: 3_500 }, { stage: "review", at: 4_000 }],
  });
  assert.deepEqual(read(task), { text: "Review: reviewer's turn", since: 4_000, shown: "Review: reviewer's turn, 3 min" });
});
