// The three chief messages of 2026-12-19 that stated a task's state wrongly, replayed against the status line drawn
// from each task's record (test/replay/, cut to the fields the line reads). Each message said something waited on
// the user; the line read from the record says what stood instead.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { taskSchema } from "../model/index.js";
import { moveOf } from "../read/move.js";
import { statusLine, statusWords } from "../read/statusline.js";

const replay = (threadId: string) => taskSchema.parse(JSON.parse(readFileSync(new URL(`./replay/${threadId}.json`, import.meta.url), "utf8")));
const SHARE = replay("thr_a5wuziqwwd");
const GALLERY = replay("thr_yjh2bvm89w");
const RESTING = { working: false, pending: false };
const DELETE_STEP = 16;
/** The steps before its landing: one more runs after it, and is not counted until then. */
const STEPS = 17;
/** The Go on deleting the old repo, which the user pressed before the chief's message. */
const DELETE_GO = "615eda94";
/** The question of where the rename goes, which the user answered before the chief tried to. */
const RENAME = "da5fe32f";
const day = (at: number) => new Date(at).toISOString().slice(0, "YYYY-MM-DD".length);

test("case 1: the share task's line shows step 16, the step it stands on, and its Go already pressed by the user", () => {
  // The line's move asks the user for no Go, whether the session works or rests on the step.
  for (const thread of [{ working: true, pending: false }, RESTING]) assert.notEqual(moveOf(SHARE, thread).ask, "decide");
  const line = statusLine(SHARE, DELETE_GO);
  assert.deepEqual(line.step && [line.step.number, line.step.total, line.step.state], [DELETE_STEP, STEPS, "doing"]);
  assert.deepEqual(line.decision, { id: DELETE_GO, question: SHARE.decisions[0]!.question, status: "answered", answeredBy: "user", choice: "Go" });
  assert.deepEqual(statusWords(line, day), [`Step 16 of 17: ${SHARE.steps[DELETE_STEP - 1]!.title}`, `Answered by you, Go: ${SHARE.decisions[0]!.question}`]);
});

test("case 2: the rename question's line shows the user's own answer, which the chief tried to give from an older read", () => {
  const { decision } = statusLine(SHARE, RENAME);
  assert.ok(decision && "answeredBy" in decision);
  assert.deepEqual([decision.status, decision.answeredBy, decision.choice], ["answered", "user", SHARE.decisions[1]!.options[1]!.label]);
});

test("case 3: the gallery task's line says only that it landed, with no wait and no copy the chief's note asked for", () => {
  assert.equal(moveOf(GALLERY, RESTING).text, "Landed on main");
  assert.deepEqual(statusLine(GALLERY), { step: null, landing: null, hold: null, asideUntil: null, decision: null });
  assert.deepEqual(statusWords(statusLine(GALLERY, "879db3e8"), day), [`Withdrawn: ${GALLERY.decisions[0]!.question}`]);
});

test("a landing that runs says its stage; a question the record does not hold reads unknown, never as one that waits", () => {
  const landing = taskSchema.parse({ ...GALLERY, land: { state: "blocked", tries: 1, detail: "the check failed", at: 1 } });
  assert.match(statusLine(landing).landing ?? "", /Claude fixes what stopped the landing/);
  assert.deepEqual(statusLine(GALLERY, "00000000").decision, { id: "00000000", status: "unknown" });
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
