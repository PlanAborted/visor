// The Decisions page's facts: each record under one kind of ask, who decides a kind, the chief's guesses, and what a view lists.
import { test } from "node:test";
import assert from "node:assert/strict";
import { recordSchema, taskSchema, type DecisionRecord } from "../model/index.js";
import { ASK_LIST } from "../read/asks.js";
import { answersOf, askedSaid, BY_CHIEF, daysOf, decidesSaid, guessedOf, isRealChoice, KINDS_OF_ASK, missed, whoDecides } from "../read/decided.js";
import { overrules } from "../read/takeback.js";
import { seedTask } from "./support/seeds.js";

const HOUR = 3_600_000;
const NOW = new Date(2026, 11, 24, 15, 42).getTime();
let made = 0;
const record = (over: object = {}): DecisionRecord => recordSchema.parse({ id: `r${++made}`, at: NOW - made * HOUR, kind: "question", question: "Which words?", choice: "No tip", ...over });
const kind = (id: string) => KINDS_OF_ASK.find((each) => each.id === id)!;

test("each record falls under exactly one kind of ask", () => {
  const records = [
    ...recordSchema.shape.kind.options.map((each) => record({ kind: each })),
    ...[true, false, null].map((reversible) => record({ reversible })),
    ...[true, false, null].map((reversible) => record({ reversible, options: ["Go", "No"] })),
  ];
  for (const each of records) assert.equal(KINDS_OF_ASK.filter((of) => of.holds(each)).length, 1, `${each.kind} ${each.reversible} ${each.options}`);
  assert.equal(KINDS_OF_ASK.find((of) => of.holds(record({ reversible: false, options: ["Go", "No"] })))?.id, "outward");
});

test("a routine yes is no real choice, unless the user added words the plugin did not write", () => {
  assert.equal(isRealChoice(record()), true);
  assert.equal(isRealChoice(record({ kind: "built", choice: "Accepted" })), false);
  assert.equal(isRealChoice(record({ kind: "built", choice: "Sent back", note: "Name the bay." })), true);
  assert.equal(isRealChoice(record({ kind: "answer", choice: "Build this", note: "Started the change task thr_new." })), false);
  assert.equal(isRealChoice(record({ choice: "Build this" })), true);
});

test("who decides a kind follows the closed list of asks: what a revert does not undo is always the user's", () => {
  assert.deepEqual(KINDS_OF_ASK.map((each) => whoDecides(each, true)), ["chief", "chief", "chief", "chief", "chief", "always", "always", "always", "always"]);
  assert.deepEqual(KINDS_OF_ASK.map((each) => whoDecides(each, false)), ["you", "you", "you", "you", "you", "always", "always", "always", "always"]);
  // The kind that holds four asks stays the user's for each of them.
  for (const ask of ["go", "open", "post", "send"]) assert.equal(ASK_LIST.find((each) => each.kind === ask)?.automatic, false, ask);
  assert.equal(decidesSaid(kind("plans"), true), "The chief decides. One that changes your settings stays yours.");
  assert.equal(decidesSaid(kind("plans"), false), "You decide.");
});

test("a guess counts only on the user's own answers, and the case of its words does not matter", () => {
  const records = [
    record({ kind: "built", choice: "Accepted", guess: "accepted " }),
    record({ kind: "built", choice: "Sent back", guess: "Accepted" }),
    record({ kind: "built", choice: "Accepted" }),
    record({ kind: "built", choice: "Accepted", guess: "Accepted", by: "chief" }),
    record({ kind: "plan", choice: "Approved", guess: "Approved" }),
  ];
  assert.deepEqual(guessedOf(records, kind("work")), { right: 1, of: 2 });
  assert.deepEqual(records.map(missed), [null, "Accepted", null, null, null]);
});

test("the list holds the answers that stand alone, newest first; a kind or a search also holds what goes with them", () => {
  const plan = record({ kind: "plan", question: "Approve the plan?" });
  const choice = record({ kind: "plan-choice", question: "Who pays the bakery?" });
  const byChief = record({ by: "chief", reason: "You said so of the bakery", at: NOW });
  const records = [plan, choice, byChief];
  const ids = (part: string | null, query = "") => answersOf(records, part, query).map((each) => each.id);
  assert.deepEqual(ids(null), [byChief.id, plan.id]);
  assert.deepEqual(ids("plans"), [plan.id, choice.id]);
  assert.deepEqual(ids(BY_CHIEF), [byChief.id]);
  assert.deepEqual(ids(null, "BAKERY pays"), [choice.id]);
  assert.deepEqual(ids(null, "bakery"), [byChief.id, choice.id]);
});

test("the record's reach counts today", () => {
  assert.equal(daysOf([], NOW), 1);
  assert.equal(daysOf([record({ at: NOW - 39.5 * 24 * HOUR })], NOW), 40);
});

test("a report and an intent are said without the record's own words before them", () => {
  assert.equal(askedSaid(record({ question: "Built v12: The page lists each price." })), "The page lists each price.");
  assert.equal(askedSaid(record({ question: "The intent: One list." })), "One list.");
  assert.equal(askedSaid(record({ question: "Which words: these?" })), "Which words: these?");
});

test("the chief's decision can be taken back while its task holds it, and once at most", () => {
  const kept = seedTask("x-chief-kept");
  const task = (over: object = {}) => taskSchema.parse({ ...kept, ...over });
  const accepted = record({ kind: "built", by: "chief", choice: "Accepted", item: "built:1", threadId: "thr_a" });
  assert.equal(overrules(task(), accepted), true);
  assert.equal(overrules(task(), { ...accepted, overruled: true }), false);
  assert.equal(overrules(task(), { ...accepted, by: "user" }), false);
  assert.equal(overrules(task(), { ...accepted, item: "built:2" }), false);
  assert.equal(overrules(task({ finished: { at: 1, report: "Ended" } }), accepted), false);
  assert.equal(overrules(null, accepted), false);
});
