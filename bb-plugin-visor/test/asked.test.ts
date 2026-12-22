import { test } from "node:test";
import assert from "node:assert/strict";
import { askedOf, CHIEF_STARTED, headOf, userWordsOf, YOUR_WORDS } from "../read/asked.js";
import { interviewSchema, taskSchema } from "../model/index.js";

const SHORT = "Two people bit into a hazelnut today, put a mark on those buns";

test("the user's words head the list, with the chief's ask one press away", () => {
  assert.deepEqual(askedOf({ quote: SHORT, ask: "Set the shop's tagline to the given text.", summary: null }), {
    label: YOUR_WORDS,
    words: SHORT,
    folds: false,
    ask: "Set the shop's tagline to the given text.",
  });
});

test("an ask that says the same as the user's words is not repeated", () => {
  assert.equal(askedOf({ quote: SHORT, ask: ` ${SHORT}\n`, summary: null })?.ask, null);
});

test("a long quote folds, by its length or by its lines", () => {
  assert.equal(askedOf({ quote: "m".repeat(240), ask: "x", summary: null })?.folds, false);
  assert.equal(askedOf({ quote: "m".repeat(241), ask: "x", summary: null })?.folds, true);
  assert.equal(askedOf({ quote: "a\nb\nc\nd\ne", ask: "x", summary: null })?.folds, true);
  assert.equal(askedOf({ quote: "a\nb\nc\nd", ask: "x", summary: null })?.folds, false);
});

test("a fault the chief found says the chief started it and shows its ask", () => {
  assert.deepEqual(askedOf({ quote: null, ask: "Fix the page that drops a loaf's price.", summary: null }), {
    label: CHIEF_STARTED,
    words: "Fix the page that drops a loaf's price.",
    folds: false,
    ask: null,
  });
});

test("a task with no record of its start shows nothing", () => {
  assert.equal(askedOf(null), null);
});

test("the Intent tab's Your words are the user's quote, never the chief's ask", () => {
  const interview = interviewSchema.parse({ ask: "Show the price on the bread page." });
  assert.equal(userWordsOf({ asked: { quote: SHORT, ask: "Set the description.", summary: null }, interview }), SHORT);
  assert.equal(userWordsOf({ asked: { quote: null, ask: "Fix the hook.", summary: null }, interview }), null);
  assert.equal(userWordsOf({ asked: null, interview }), "Show the price on the bread page.");
});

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
