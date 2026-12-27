// Chief replies that state a task's state by hand: the reply check names what each says by hand, and passes a reply
// written with ::task lines.
import { test } from "node:test";
import assert from "node:assert/strict";
import { claimsIn, proseOf, STATE_PHRASES, StateKind, type NamedTask } from "../read/claims.js";

const CLASS: NamedTask = { id: "thr_class00001", keys: [], title: "Take bookings for the bread class" };
const LABELS: NamedTask = { id: "thr_labels0001", keys: [], title: "Colour the shelf labels by day" };
const TICKETED: NamedTask = { id: "thr_ticketed01", keys: ["SHOP-12"], title: "SHOP-12 Sell bread by the half" };
const TASKS = [CLASS, LABELS, TICKETED];


const REPLY_WAITS =
  "Nine people get an invitation to the first evening. The text of it waits for your eye, in @thread:thr_class00001.\n\nI accepted the page with the seats this morning.";
const REPLY_ANSWERED =
  "Seats, then invitations, then the waiting list: thr_class00001 does them in that order. It reached step 3 at noon. The waiting list needs nothing more, as you chose it on Tuesday.";
const REPLY_NOTE =
  "Violet or green for Sunday? The colours in @thread:thr_labels0001 need you for that one, and the printer is warm.";

test("a reply that names a task by its thread states its wait and its decision by hand", () => {
  const claims = claimsIn(REPLY_WAITS, TASKS);
  assert.deepEqual(claims.named, [{ id: CLASS.id, by: CLASS.id, how: "thread" }]);
  assert.deepEqual(claims.stated.map((each) => each.kind), ["waitsOnUser", "decision"]);
  assert.match(claims.stated[0]!.words, /waits for your/);
});

test("a reply states a step and an answer by hand", () => {
  const claims = claimsIn(REPLY_ANSWERED, TASKS);
  assert.deepEqual(claims.named, [{ id: CLASS.id, by: CLASS.id, how: "thread" }]);
  assert.deepEqual([...new Set(claims.stated.map((each) => each.kind))], ["step", "decision"]);
});

test("a reply states only a wait on the user", () => {
  const claims = claimsIn(REPLY_NOTE, TASKS);
  assert.deepEqual(claims.named, [{ id: LABELS.id, by: LABELS.id, how: "thread" }]);
  assert.deepEqual(claims.stated.map((each) => each.kind), ["waitsOnUser"]);
});

test("replies written with ::task lines, the chief's reasons only in prose, pass", () => {
  for (const reply of [
    "The invitation names the hour, the price and what to bring.\n\n::task{id=\"thr_class00001\" decision=\"33cc44dd\"}",
    "A waiting list is fairer than a closed door, and it costs one more email.\n\n::task{id=\"thr_class00001\" decision=\"44dd55ee\"}",
    "The labels are quiet today.\n\n::task{id=\"thr_labels0001\"}\n\n::on-you",
  ]) {
    assert.deepEqual(claimsIn(reply, TASKS), { named: [], stated: [] });
  }
});

test("a task is named by its ticket key or its exact title too, and never inside code, a quote or a directive", () => {
  assert.deepEqual(claimsIn("SHOP-12 needs a look.", TASKS).named, [{ id: TICKETED.id, by: "SHOP-12", how: "key" }]);
  assert.deepEqual(claimsIn("About Colour the shelf labels by day: the violet roll arrived.", TASKS).named, [{ id: LABELS.id, by: LABELS.title, how: "title" }]);
  assert.deepEqual(claimsIn("Run `bb visor show thr_labels0001`.\n> waits for your taste\n```\nstep 3\n```\n::task{id=\"thr_labels0001\"}", TASKS), { named: [], stated: [] });
  // A key inside a longer key, or a thread id inside another, names no task; nor does a link's target or a URL.
  assert.deepEqual(claimsIn("SHOP-123 and thr_ticketed012 are other things.", TASKS).named, []);
  assert.deepEqual(claimsIn("See [the ticket](https://x.atlassian.net/browse/SHOP-12) and https://example.com/SHOP-12.", TASKS).named, []);
});

test("each kind of state a record holds has its phrasings, and each phrasing finds its sentence", () => {
  // One sentence per phrasing, in its order in STATE_PHRASES: a phrasing taken out turns its sentence's check red.
  const samples: Record<StateKind, readonly string[]> = {
    waitsOnUser: ["The dough waits for your thumb.", "Omar is waiting on your recipe.", "Two cakes sit in your queue.", "The icing needs your eye.", "The last bun is yours."],
    step: ["Step 7 is the glaze.", "The second bake is in progress.", "Julia is on the last step."],
    decision: ["You chose the round tin.", "The recipe was accepted by Marie.", "The sugar question is already answered."],
    landing: ["The new menu landed.", "Its landing took a minute.", "Both branches merged.", "The oven page is on main."],
    hold: ["That task was deferred.", "Sam put it off."],
  };
  for (const kind of Object.keys(StateKind) as StateKind[]) {
    assert.equal(STATE_PHRASES[kind].length, samples[kind].length, `${kind}: one sample per phrasing`);
    STATE_PHRASES[kind].forEach((phrase, index) => assert.match(samples[kind][index]!, phrase, `${kind} #${index}`));
    for (const sample of samples[kind]) assert.ok(claimsIn(sample, []).stated.some((each) => each.kind === kind), sample);
  }
  // A stop of something other than the task is no hold.
  assert.deepEqual(claimsIn("The mixer was stopped by a spoon.", [], ["hold"]).stated, []);
  // Only the kinds asked for are read.
  assert.deepEqual(claimsIn("The icing needs your eye, on step 7.", [], ["step"]).stated.map((each) => each.kind), ["step"]);
});

test("words the reply only quotes claim nothing, and the prose around them still does", () => {
  assert.deepEqual(claimsIn('The notice "SHOP-12 waits on you" is handled.', TASKS), { named: [], stated: [] });
  assert.deepEqual(claimsIn("Its title, \u201cstep 3 landed\u201d, is old.", TASKS), { named: [], stated: [] });
  assert.deepEqual(claimsIn('The notice "about the labels" is handled. SHOP-12 waits on you.', TASKS), {
    named: [{ id: TICKETED.id, by: "SHOP-12", how: "key" }],
    stated: [{ kind: "waitsOnUser", words: "waits on you" }],
  });
});

test("prose keeps the words around a directive line and drops the line", () => {
  assert.equal(proseOf("Before.\n::task{id=\"thr_x\"}\nAfter."), "Before.\n\nAfter.");
  // A line that starts as a directive and goes on in prose stays prose.
  assert.match(proseOf("::task{id=\"thr_x\"} still waits for your {Go}"), /still waits/);
});
