// A task whose report or plan was sent back is Claude's to fix, never Done, even with every step done and the session
// resting. The Fix answered list UI task (thr_tjz2xc2863) read Done in the sidebar after the chief sent built v1 back.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { taskSchema, type Task } from "../model/index.js";
import { moveOf } from "../read/move.js";

const REST = { working: false, pending: false };
const WORKING = { working: true, pending: false };
const record = taskSchema.parse(JSON.parse(readFileSync(new URL("./replay/thr_ztatimmkt6.json", import.meta.url), "utf8")));
const report = taskSchema.parse(JSON.parse(readFileSync(new URL("./replay/thr_qba2i944v7.json", import.meta.url), "utf8"))).built!;
const steps = taskSchema.parse({ steps: [{ title: "Build it", owner: "claude", state: "done", proof: "seen" }] }).steps;
const done: Task = { ...record, interview: null, tier: null, plan: { ...record.plan!, status: "approved" }, steps };

test("a report sent back at rest sends Claude on to fix it, and reads as Claude's work while it runs", () => {
  const task: Task = { ...done, built: { ...report, status: "sent-back", note: "the list overflows" } };
  const atRest = moveOf(task, REST);
  assert.notEqual(atRest.text, "Done");
  assert.equal(atRest.group, "needs-you");
  assert.match(atRest.action?.message ?? "", /sent back: the list overflows\. Fix it, then report again with visor_report_built/);
  assert.deepEqual([moveOf(task, WORKING).group, moveOf(task, WORKING).text], ["working", "Claude fixes what you sent back"]);
});

test("a plan sent back at rest sends Claude on to revise it, never Done", () => {
  const task: Task = { ...done, plan: { ...done.plan!, status: "sent-back", note: "split step 2" } };
  const atRest = moveOf(task, REST);
  assert.notEqual(atRest.text, "Done");
  assert.match(atRest.action?.message ?? "", /was sent back: split step 2\. Revise it/);
  assert.equal(moveOf(task, WORKING).text, "Claude revises the plan");
});

test("an answer sent back at rest is asked for again, never Done", () => {
  const task: Task = { ...done, kind: "answer", answer: { ...report, kind: "answer", status: "sent-back" } as never };
  assert.equal(moveOf(task, REST).text, "Ask for the answer again");
});
