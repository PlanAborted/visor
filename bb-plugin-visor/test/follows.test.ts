// The one sentence of a question's or a command's bar: what follows the press (read/follows.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { decisionSchema, holdSchema, taskSchema } from "../model/index.js";
import { asksAtMac, goFollows, questionFollows } from "../read/follows.js";

const FREE = { hold: null };
const OPTIONS = [{ label: "Yes", effect: "It runs." }, { label: "No", effect: "It waits." }];
const asked = (id: string, more: object = {}) => decisionSchema.parse({ id, question: "Do it?", options: OPTIONS, status: "waiting", askedAt: 1, ...more });
const follows = (more: object) => questionFollows(taskSchema.parse({ decisions: [asked("q1")], ...more }), { id: "q1" });

test("a question's bar names the ask that comes next, a question before a command", () => {
  const go = asked("g1", { command: "true" });
  assert.equal(follows({ decisions: [go, asked("q1"), asked("q2")] }), "The next question of this task opens here.");
  assert.equal(follows({ decisions: [go, asked("q1")] }), "A command of this task then waits here for your press.");
  assert.equal(follows({ decisions: [asked("q1"), asked("q2", { status: "answered" })] }), "Claude goes on with your answer.");
});

test("the last question's bar names the step Claude goes on with, and none that is not Claude's to go on with", () => {
  const done = { title: "Read it", owner: "claude", state: "done", proof: "seen" };
  assert.equal(follows({ steps: [done, { title: "Rename the emails", owner: "claude", state: "doing" }] }), "Claude goes on with step 2: Rename the emails.");
  assert.equal(follows({ steps: [done, { title: "Try it", owner: "you" }] }), "Claude goes on with your answer.");
  assert.equal(follows({ steps: [{ title: "Rename the emails", owner: "claude", state: "waiting", note: "Marie" }] }), "Claude goes on with your answer.");
  const hold = holdSchema.parse({ how: "paused", by: "user", why: "Later.", at: 1 });
  assert.equal(follows({ hold, steps: [{ title: "Rename the emails", owner: "claude" }] }), "Claude works on your answer once you resume the task.");
});

test("a command's bar says how long it takes and where, and sends the user to the Mac for 1Password", () => {
  const go = { target: { name: "the staging database", id: "shop-staging", read: "printenv DB", at: 1 }, changes: "It fills a field.", takes: "about 4 minutes", wayBack: null, checks: [] };
  assert.equal(goFollows(FREE, { command: "node fill.js", go }), "It takes about 4 minutes in this task's terminal, and Claude gets the result.");
  assert.equal(goFollows(FREE, { command: "node fill.js", go: null }), "It runs in this task's terminal, and Claude gets the result.");
  assert.match(goFollows(FREE, { command: "cd '/shop' || exit 1\nop run -- node fill.js", go }), /^Press it at the Mac, where 1Password asks you to allow it\. It takes/);
  const hold = holdSchema.parse({ how: "paused", by: "user", why: "Later.", at: 1 });
  assert.equal(goFollows({ hold }, { command: "node fill.js", go: null }), "It runs in this task's terminal, and Claude gets the result once you resume the task.");
  assert.ok(!asksAtMac("node stop.js"));
});

test("a question and a command stored before these fields were kept still read", () => {
  const { whyNow, reason, go } = asked("old");
  assert.deepEqual([whyNow, reason, go], [null, null, null]);
});
