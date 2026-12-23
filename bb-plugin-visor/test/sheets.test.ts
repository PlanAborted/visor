// What the sheets of the intent and of an answer read from the record (read/sheets.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { branchSchema, groundingSchema, interviewSchema, taskSchema } from "../model/index.js";
import { answerWords } from "../read/presses.js";
import { askedOf, decidedOf, picksOf, questionPosition, TAKE_LABEL, uncheckedRests } from "../read/sheets.js";

const branch = (id: string, more: object = {}) => branchSchema.parse({ id, question: `Exact ${id}?`, take: "Both of them.", ...more });
const interview = (branches: object[]) => interviewSchema.parse({ ask: "Add an export", branches });

test("the row that is Claude's take sends a yes, and every other row sends its own words", () => {
  const picks = picksOf(branch("format", { changes: [{ answer: "CSV", effect: "Opens in a sheet.", rests: ["mock-a"] }, { answer: "Both", effect: "Two files.", isTake: true }] }));
  assert.deepEqual(picks.map((pick) => [pick.label, pick.words, pick.rests]), [["CSV", "CSV", ["mock-a"]], ["Both", null, []]]);
});

test("a take no answer gives is a pick of its own, after the others, with the take's words under it", () => {
  const rows = [{ answer: "CSV", effect: "Opens in a sheet." }, { answer: "PDF", effect: "Prints." }];
  assert.deepEqual(picksOf(branch("format", { changes: rows })).map((pick) => [pick.label, pick.effect, pick.words]), [["CSV", "Opens in a sheet.", "CSV"], ["PDF", "Prints.", "PDF"], [TAKE_LABEL, "Both of them.", null]]);
  // A question mapped before its answers were rows says what changes in a sentence, or nothing.
  for (const changes of ["It decides the file.", null]) assert.deepEqual(picksOf(branch("format", { changes })).map((pick) => pick.label), [TAKE_LABEL]);
});

test("details typed with Claude's own answer are sent under what it says, never under its label", () => {
  assert.deepEqual(answerWords(picksOf(branch("format"))[0]!, "Only in May"), { words: "Both of them.\nOnly in May" });
});

test("what was decided names who decided it, and leaves out what is open and a fact Claude dropped", () => {
  const rows = decidedOf(interview([
    branch("mine", { title: "Mine", state: "answered", answer: "CSV", answeredBy: "user" }),
    branch("before-actors", { state: "answered", answer: "Old" }),
    branch("theirs", { plain: "Who gets it?", state: "answered", answer: "All", answeredBy: "chief" }),
    branch("fact", { whose: "session", state: "settled", answer: "In src/a.ts" }),
    branch("gone", { state: "dropped", answer: "No longer asked" }),
    branch("gone-fact", { whose: "session", state: "dropped", answer: "Unused" }),
    branch("open"),
  ]));
  assert.deepEqual(rows.map((row) => [row.title, row.by]), [["Mine", "user"], ["Exact before-actors?", "user"], ["Who gets it?", "chief"], ["Exact fact?", "code"], ["Exact gone?", "dropped"]]);
});

test("a question counts itself among the user's own, never among the facts Claude finds", () => {
  const tree = interview([branch("one", { state: "answered", answer: "x" }), branch("fact", { whose: "session" }), branch("two"), branch("three", { dependsOn: ["two"] })]);
  assert.equal(questionPosition(tree), "Question 2 of 3");
});

const asked = (ask: string, more: object = {}) => askedOf(taskSchema.parse({ kind: "answer", interview: { ask }, ...more }));

test("a short ask is the question whole, with nothing left to unfold", () => {
  assert.deepEqual(asked("Which flour is cheaper per bake?"), { question: "Which flour is cheaper per bake?", whole: null });
});

test("a long ask gives its first question, and keeps every word", () => {
  const ask = `${"We pay a lot for flour at both shops. ".repeat(6)}Read v1.2 of the list. Which flour is cheaper per bake? And why?`;
  assert.deepEqual(asked(ask), { question: "Which flour is cheaper per bake?", whole: ask });
});

test("a long ask with no question of a readable length falls back on what the user agreed, then on the intent", () => {
  const ask = "Compare the flours by cost, by taste and by what each does to the crust. ".repeat(4).trim();
  const purpose = "You know which flour costs less.";
  assert.equal(asked(ask, { interview: { ask, understanding: { purpose, done: ["x"] } }, intent: "Flour costs" }).question, purpose);
  assert.equal(asked(ask, { intent: "Flour costs" }).question, "Flour costs");
  assert.equal(asked(`${ask.replaceAll(".", ",")}?`, { intent: "Flour costs" }).question, "Flour costs");
  assert.equal(asked(ask).whole, ask);
});

test("a question says when it names no fact, and when a fact it names is gone", () => {
  const cites = ["code"];
  const grounding = groundingSchema.parse({
    at: 1,
    sources: [{ id: "code", kind: "file", ref: "/a.ts", seen: "x" }],
    consumers: [{ id: "user", who: "x", via: "x", sources: cites }],
    facts: [{ id: "fact", text: "x", sources: cites }],
    end: { who: "x", today: "x", after: "x", sources: cites },
  });
  assert.match(uncheckedRests(grounding, []) ?? "", /named no fact/);
  assert.match(uncheckedRests(grounding, ["fact", "gone"]) ?? "", /1 fact behind/);
  assert.equal(uncheckedRests(grounding, ["fact", "user", "code"]), null);
});
