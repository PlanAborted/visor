import { test } from "node:test";
import assert from "node:assert/strict";
import { askedOf, CHIEF_STARTED, userWordsOf, YOUR_WORDS } from "../read/asked.js";
import { interviewSchema } from "../model/index.js";

const SHORT = "Two people bit into a hazelnut today, put a mark on those buns";

test("the user's words head the list, with the chief's ask one press away", () => {
  assert.deepEqual(askedOf({ quote: SHORT, ask: "Set the shop's tagline to the given text." }), {
    label: YOUR_WORDS,
    words: SHORT,
    folds: false,
    ask: "Set the shop's tagline to the given text.",
  });
});

test("an ask that says the same as the user's words is not repeated", () => {
  assert.equal(askedOf({ quote: SHORT, ask: ` ${SHORT}\n` })?.ask, null);
});

test("a long quote folds, by its length or by its lines", () => {
  assert.equal(askedOf({ quote: "m".repeat(240), ask: "x" })?.folds, false);
  assert.equal(askedOf({ quote: "m".repeat(241), ask: "x" })?.folds, true);
  assert.equal(askedOf({ quote: "a\nb\nc\nd\ne", ask: "x" })?.folds, true);
  assert.equal(askedOf({ quote: "a\nb\nc\nd", ask: "x" })?.folds, false);
});

test("a fault the chief found says the chief started it and shows its ask", () => {
  assert.deepEqual(askedOf({ quote: null, ask: "Fix the page that drops a loaf's price." }), {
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
  assert.equal(userWordsOf({ asked: { quote: SHORT, ask: "Set the description." }, interview }), SHORT);
  assert.equal(userWordsOf({ asked: { quote: null, ask: "Fix the hook." }, interview }), null);
  assert.equal(userWordsOf({ asked: null, interview }), "Show the price on the bread page.");
});
