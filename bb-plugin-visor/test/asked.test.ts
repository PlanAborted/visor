import { test } from "node:test";
import assert from "node:assert/strict";
import { headOf, recordOf } from "../read/asked.js";
import { taskSchema } from "../model/index.js";

const SHORT = "Two people bit into a hazelnut today, put a mark on those buns";

// ── The head of the list ──

const SUMMARY = "Each bun with nuts shows a brown dot on the menu.";
const INTENT = "Nobody with a nut allergy orders a nut bun by mistake.";
const BUILDS = "A brown dot, and a line under the menu that explains it.";
const ASKED = { quote: SHORT, ask: "Mark the four buns that hold nuts, on paper and on screen.", summary: SUMMARY };
const brief = { problem: "Nothing on the menu warns of nuts.", build: BUILDS, where: { epic: null, screen: null, before: [], after: [] }, words: [], links: [], version: 1, revision: null, at: 1 };
const understanding = { purpose: INTENT, done: ["Four buns carry the dot.", "The line reads well on a phone."] };
/** An interview with one question, its understanding stated at 2 and agreed at 3. */
const agreed = { ask: SHORT, branches: [{ id: "dot", question: "What colour is the dot?", take: "Brown.", state: "answered", answer: "Brown." }], understanding, changedAt: 1, statedAt: 2, agreed: { by: "user", quote: "yes", at: 3 } };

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
  const answer = { kind: "answer", version: 1, status: "approved", body: { answer: "Four of the 22 buns hold nuts.", read: ["The recipe cards."], findings: [{ text: "The almond twist has two kinds.", source: "Recipe card 9" }] } };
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
