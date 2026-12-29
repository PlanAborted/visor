// The ::task lines of a chief reply against the task's record: which are found, which are wrong, and what the chief is
// told of each.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { taskSchema } from "../model/index.js";
import { sendBackOf, taskLinesOf, taskRef, wrongLine } from "../read/lines.js";

const CLASS = taskSchema.parse(JSON.parse(readFileSync(new URL("./replay/go-answered.json", import.meta.url), "utf8")));
const ID = "thr_class00001";
/** The Go on the invitation, one of the task's questions. */
const INVITE_GO = "33cc44dd";
const lineOf = (reply: string) => taskLinesOf(reply)[0]!;

test("a reply's task lines are found behind a list or quote mark, each once, and never in a code block or in prose", () => {
  const reply = [taskRef(ID), "", `- ${taskRef(ID, INVITE_GO)}`, `> ${taskRef("thr_labels0001")}`, taskRef(ID), "```", taskRef("thr_code"), "```", `Write ${taskRef("thr_prose")} here.`, "::on-you"].join("\n");
  assert.deepEqual(taskLinesOf(reply), [
    { text: taskRef(ID), id: ID, decision: null },
    { text: taskRef(ID, INVITE_GO), id: ID, decision: INVITE_GO },
    { text: taskRef("thr_labels0001"), id: "thr_labels0001", decision: null },
  ]);
  assert.deepEqual(lineOf("::task{decision='built:1' id=thr_shop}"), { text: "::task{decision='built:1' id=thr_shop}", id: "thr_shop", decision: "built:1" });
  assert.equal(lineOf("::task").id, null);
  assert.equal(lineOf(`${taskRef(ID, "built:1")} I accepted it.`).decision, "built:1");
  assert.deepEqual(taskLinesOf('::tasks{id="thr_shop"}'), []);
});

test("a line for the task or one of its questions is right, and any other decision or no task is wrong", () => {
  for (const right of [taskRef(ID), taskRef(ID, INVITE_GO)]) assert.equal(wrongLine(lineOf(right), CLASS), null, right);
  for (const decision of ["built:1", "approve", "send-back", "00000000"]) {
    const wrong = wrongLine(lineOf(taskRef(ID, decision)), CLASS);
    assert.deepEqual(wrong?.right.map(({ line }) => line), [taskRef(ID), ...CLASS.decisions.map(({ id }) => taskRef(ID, id))], decision);
  }
  for (const none of [taskRef("thr_nothing"), "::task"]) assert.deepEqual(wrongLine(lineOf(none), null)?.right, [], none);
});

test("the chief is told each wrong line with its right ones, and nothing when every line is right", () => {
  assert.equal(sendBackOf([]), null);
  const told = sendBackOf([wrongLine(lineOf(taskRef(ID, "built:1")), CLASS)!, wrongLine(lineOf(taskRef("thr_nothing")), null)!]) ?? "";
  assert.ok(told.includes(`- ${taskRef(ID, INVITE_GO)} draws its question "${CLASS.decisions.find(({ id }) => id === INVITE_GO)!.question}"`), told);
  assert.ok(told.includes(`${taskRef("thr_nothing")} is wrong. It names no task`), told);
  assert.match(told, /visor_chief_ask/);
  const twice = sendBackOf(["built:1", "approve"].map((decision) => wrongLine(lineOf(taskRef(ID, decision)), CLASS)!)) ?? "";
  assert.equal(twice.split(`- ${taskRef(ID, INVITE_GO)} draws`).length, 2, twice);
});
