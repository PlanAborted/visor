// The status line drawn from a task's record (test/replay/, the fields the line reads) says what stands: a Go already
// pressed, a question already answered, and a landed task that waits for nobody.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { taskSchema } from "../model/index.js";
import { moveOf } from "../read/move.js";
import { statusLine, statusWords } from "../read/statusline.js";

const replay = (file: string) => taskSchema.parse(JSON.parse(readFileSync(new URL(`./replay/${file}.json`, import.meta.url), "utf8")));
const CLASS = replay("go-answered");
const LABELS = replay("landed-labels");
const RESTING = { working: false, pending: false };
const INVITE_STEP = 3;
/** The steps before its landing: one more runs after it, and is not counted until then. */
const STEPS = 4;
/** The Go on the invitation, which the user pressed. */
const INVITE_GO = "33cc44dd";
/** The question of what a full class shows, which the user answered. */
const FULL_CLASS = "44dd55ee";
const day = (at: number) => new Date(at).toISOString().slice(0, "YYYY-MM-DD".length);

test("a line shows the step the task stands on, and its Go already pressed by the user", () => {
  // The line's move asks the user for no Go, whether the session works or rests on the step.
  for (const thread of [{ working: true, pending: false }, RESTING]) assert.notEqual(moveOf(CLASS, thread).ask, "decide");
  const line = statusLine(CLASS, INVITE_GO);
  assert.deepEqual(line.step && [line.step.number, line.step.total, line.step.state], [INVITE_STEP, STEPS, "doing"]);
  assert.deepEqual(line.decision, { id: INVITE_GO, question: CLASS.decisions[1]!.question, status: "answered", answeredBy: "user", choice: "Go" });
  assert.deepEqual(statusWords(line, day), [`Step 3 of 4: ${CLASS.steps[INVITE_STEP - 1]!.title}`, `Answered by you, Go: ${CLASS.decisions[1]!.question}`]);
});

test("an answered question's line shows the user's own answer", () => {
  const { decision } = statusLine(CLASS, FULL_CLASS);
  assert.ok(decision && "answeredBy" in decision);
  assert.deepEqual([decision.status, decision.answeredBy, decision.choice], ["answered", "user", CLASS.decisions[0]!.options[2]!.label]);
});

test("a landed task's line states no step and no wait, and a question it withdrew reads withdrawn", () => {
  assert.equal(moveOf(LABELS, RESTING).text, "Landed on main");
  assert.deepEqual(statusLine(LABELS), { step: null, landing: null, hold: null, asideUntil: null, decision: null });
  assert.deepEqual(statusWords(statusLine(LABELS, "11aa22bb"), day), [`Withdrawn: ${LABELS.decisions[1]!.question}`]);
});

test("a landing that runs says its stage; a question the record does not hold reads unknown, never as one that waits", () => {
  const landing = taskSchema.parse({ ...LABELS, land: { state: "blocked", tries: 1, detail: "the check failed", at: 1 } });
  assert.match(statusLine(landing).landing ?? "", /Claude fixes what stopped the landing/);
  assert.deepEqual(statusLine(LABELS, "00000000").decision, { id: "00000000", status: "unknown" });
});

test("a held task's line says who held it and how, and one set aside says until when", () => {
  const held = taskSchema.parse({ steps: [{ title: "Build", owner: "claude", state: "waiting", note: "Waits on the API team" }], hold: { how: "paused", by: "chief", why: "slot", at: 1 } });
  const until = Date.UTC(2027, 0, 4);
  assert.deepEqual(statusWords(statusLine(held, "gone", until), day), [
    "Step 1 of 1, waiting: Build (waits on the API team)",
    "Paused by the chief",
    "Set aside: 2027-01-04",
    "Question gone: not in this task's record",
  ]);
});

test("a session that works on a step its record still holds as todo: the step line says no state that contradicts the move", () => {
  const task = taskSchema.parse({ steps: [{ title: "Build", owner: "claude", state: "todo" }, { title: "Ship", owner: "claude", state: "todo" }] });
  assert.equal(moveOf(task, { working: true, pending: false }).text, "Claude works on step 1");
  assert.deepEqual(statusWords(statusLine(task), day), ["Step 1 of 2: Build"]);
});

test("a step that waits with no note says only that it waits", () => {
  const waiting = taskSchema.parse({ steps: [{ title: "Build", owner: "claude", state: "waiting" }] });
  assert.deepEqual(statusWords(statusLine(waiting), day), ["Step 1 of 1, waiting: Build"]);
});
