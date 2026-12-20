// The Messages page task (thr_qba2i944v7) landed on main, then took more commits on the user's words with no way to
// hand them over. Replayed from its record (test/replay/, cut to the fields the replay reads): visor_reopen's rules
// open it again, its after-landing step runs again, and its session is asked for a new Built report.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { taskSchema, type Task } from "../model/index.js";
import { reopened, reopenRefusal } from "../domains/tasks/reopen.js";
import { stepRefusal } from "../domains/tasks/index.js";
import { hasLanded, moveOf, nothingToLand, progressOf, STAGES, stageOf } from "../read/move.js";

const REST = { working: false, pending: false };
const QUOTE = "it should be a proper workflow, going back on a built task";
const record = taskSchema.parse(JSON.parse(readFileSync(new URL("./replay/thr_qba2i944v7.json", import.meta.url), "utf8")));
const AFTER = record.steps.length;
const HEARD = { quote: QUOTE, reason: null, heard: true };
const REASON = "The after-landing deploy failed on a missing env var that the task's own config omits.";

test("thr_qba2i944v7: landed with its after-landing step waiting, the task refuses a new report", () => {
  assert.equal(hasLanded(record), true);
  assert.equal(record.steps[AFTER - 1]?.afterLanding, true);
  assert.equal(record.steps[AFTER - 1]?.state, "waiting");
  // visor_report_built refuses while a step of Claude's is next: here the waiting after-landing step.
  assert.equal(progressOf(record.steps, hasLanded(record)).next?.number, AFTER);
});

test("thr_qba2i944v7: the user's words open it again, its after-landing step back to todo, and its session is asked for what was built", () => {
  assert.equal(reopenRefusal(record, HEARD, false), null);
  const open = reopened(record, HEARD, 1);
  assert.deepEqual(open.reopened, { quote: QUOTE, reason: null, at: 1 });
  const after = open.steps[AFTER - 1]!;
  assert.deepEqual([after.state, after.note, after.proof, after.waitsOn, after.onUser, after.since], ["todo", null, null, null, null, null]);
  for (const [index, step] of record.steps.slice(0, -1).entries()) assert.deepEqual(open.steps[index], step);

  // The last landing is behind it: the task builds again, and nothing reads it as landed or closes it.
  assert.equal(hasLanded(open), false);
  assert.equal(stageOf(open), STAGES.indexOf("Build"));
  assert.equal(progressOf(open.steps, hasLanded(open)).next, null, "the after-landing step never comes before the report");
  assert.match(stepRefusal(open, after, { threadId: "thr_qba2i944v7", number: AFTER, state: "doing", note: null, proof: null, waitsOn: null, quote: null, onUser: null, heard: true, openKeys: {} }) ?? "", /runs after this task lands/);
  const move = moveOf(open, REST);
  assert.deepEqual([move.group, move.text], ["needs-you", "Ask for what was built"]);
  assert.match(move.action?.message ?? "", /visor_report_built/);
});

test("a task opens again only once it landed, on the user's own words, and never once it closed or its pull requests merged", () => {
  assert.match(reopenRefusal(record, { ...HEARD, heard: false }, false) ?? "", /not in what the user wrote/);
  assert.match(reopenRefusal(reopened(record, HEARD, 1), HEARD, false) ?? "", /already open again/);
  const notLanded: Task = { ...record, land: null };
  assert.match(reopenRefusal(notLanded, HEARD, false) ?? "", /has not landed/);
  const merged: Task = { ...record, landing: "pull-request", land: null, opened: taskSchema.parse({ opened: [{ repo: ".config", url: "https://github.com/o/r/pull/1", state: "merged" }] }).opened };
  assert.equal(hasLanded(merged), true);
  assert.match(reopenRefusal(merged, HEARD, false) ?? "", /new task on the same ticket/);
  assert.match(reopenRefusal(record, HEARD, true) ?? "", /closed, and bb removed its worktree: a change on it is a new task\./);
  assert.match(reopenRefusal({ ...record, kind: "answer" }, HEARD, false) ?? "", /Only a change task/);
});

test("an accepted report that changed no repo opens again, and reads as something to land", () => {
  const unchanged: Task = { ...record, landing: "pull-request", land: null, built: { ...record.built!, ahead: [] } };
  assert.equal(nothingToLand(unchanged), true);
  assert.equal(reopenRefusal(unchanged, HEARD, false), null);
  const open = reopened(unchanged, HEARD, 1);
  assert.equal(nothingToLand(open), false);
  assert.equal(moveOf(open, REST).text, "Ask for what was built");
});

test("a session opens its own landed task on a reason with no words from the user, and the record keeps the reason", () => {
  const ground = { quote: null, reason: REASON, heard: false };
  assert.equal(reopenRefusal(record, ground, false), null);
  const open = reopened(record, ground, 1);
  assert.deepEqual(open.reopened, { quote: null, reason: REASON, at: 1 });
  assert.equal(open.steps[AFTER - 1]?.state, "todo");
  assert.equal(hasLanded(open), false);
  // A reason opens nothing the user's words could not: a closed or merged task stays as it ended.
  assert.match(reopenRefusal(record, ground, true) ?? "", /closed, and bb removed its worktree/);
  const merged: Task = { ...record, landing: "pull-request", land: null, opened: taskSchema.parse({ opened: [{ repo: ".config", url: "https://github.com/o/r/pull/1", state: "merged" }] }).opened };
  assert.match(reopenRefusal(merged, ground, false) ?? "", /new task on the same ticket/);
});

test("a reopening with neither the user's words nor a reason is refused", () => {
  assert.match(reopenRefusal(record, { quote: null, reason: null, heard: false }, false) ?? "", /Give quote.*or reason/);
});

test("a record reopened on the user's words before reasons existed still parses", () => {
  const old = taskSchema.parse({ reopened: { quote: QUOTE, at: 2 } });
  assert.deepEqual(old.reopened, { quote: QUOTE, reason: null, at: 2 });
});
