import { test } from "node:test";
import assert from "node:assert/strict";
import { headOf, recordOf } from "../read/asked.js";
import { taskSchema } from "../model/index.js";

const SHORT = "Lance une session pour mettre la description du repo.";

// ── The head of the list ──

const SUMMARY = "The repo page says what the repo is for.";
const INTENT = "A visitor reads on the repo page what the repo is for.";
const BUILDS = "A description on the repo page.";
const ASKED = { quote: SHORT, ask: "Set the repo's description to the given text.", summary: SUMMARY };
const brief = { problem: "The page is blank.", build: BUILDS, where: { epic: null, screen: null, before: [], after: [] }, words: [], links: [], version: 1, revision: null, at: 1 };
const understanding = { purpose: INTENT, done: ["The page shows it."] };
/** An interview with one question, its understanding stated at 2 and agreed at 3. */
const agreed = { ask: SHORT, branches: [{ id: "text", question: "Which text?", take: "The first.", state: "answered", answer: "The first." }], understanding, changedAt: 1, statedAt: 2, agreed: { by: "user", quote: "yes", at: 3 } };

test("a task the chief started opens on its summary, with or without the user's words, and never on the words or the ask", () => {
  assert.equal(headOf(taskSchema.parse({ asked: ASKED })), SUMMARY);
  assert.equal(headOf(taskSchema.parse({ asked: { ...ASKED, quote: null } })), SUMMARY);
  // The summary is written for the user from the start: a brief written later does not replace it.
  assert.equal(headOf(taskSchema.parse({ asked: ASKED, brief })), SUMMARY);
});

test("a task with no summary, started by the user or before summaries, says what its brief builds, and nothing before its brief", () => {
  const { summary: _none, ...old } = ASKED;
  for (const asked of [null, old]) {
    assert.equal(headOf(taskSchema.parse({ asked, interview: { ask: SHORT } })), null);
    assert.equal(headOf(taskSchema.parse({ asked, interview: { ask: SHORT }, brief })), BUILDS);
  }
});

test("the intent in force heads the task, and one asked again gives the head back to the summary until it is agreed", () => {
  const task = taskSchema.parse({ asked: ASKED, brief, intent: INTENT, interview: agreed });
  assert.equal(headOf(task), INTENT);
  const again = taskSchema.parse({ asked: ASKED, brief, intent: INTENT, interview: { ...agreed, changedAt: 4 } });
  assert.equal(headOf(again), SUMMARY);
  // An ask taken as stated has no question: the intent the session wrote is in force.
  assert.equal(headOf(taskSchema.parse({ asked: ASKED, intent: INTENT, interview: { ask: SHORT, asStated: true } })), INTENT);
});

test("a change task that came from research never opens on the research's summary", () => {
  const answer = { kind: "answer", version: 1, status: "approved", body: { answer: "The page is blank.", read: ["The repo page."], findings: [{ text: "No description is set.", source: "The repo page" }] } };
  const change = taskSchema.parse({ asked: ASKED, replaced: { answer, intent: null, done: [] }, brief });
  assert.equal(headOf(change), BUILDS);
  assert.equal(headOf({ ...change, replaced: null }), SUMMARY);
});

// ── The record of what was asked ──

test("the record keeps the user's words and the chief's ask, and says an ask once when both are the same", () => {
  assert.deepEqual(recordOf(taskSchema.parse({ asked: ASKED })), { words: SHORT, ask: ASKED.ask });
  assert.deepEqual(recordOf(taskSchema.parse({ asked: { ...ASKED, ask: ` ${SHORT}\n` } })), { words: SHORT, ask: null });
});

test("the record of a task the chief started on its own holds its ask, and no words of the user's", () => {
  // The session's interview restates the ask: it is the chief's, never the user's words.
  assert.deepEqual(recordOf(taskSchema.parse({ asked: { ...ASKED, quote: null }, interview: { ask: SHORT } })), { words: null, ask: ASKED.ask });
});

test("the record of a task the user started holds the words its interview kept, and nothing before them", () => {
  assert.deepEqual(recordOf(taskSchema.parse({ interview: { ask: SHORT } })), { words: SHORT, ask: null });
  assert.equal(recordOf(taskSchema.parse({})), null);
});
