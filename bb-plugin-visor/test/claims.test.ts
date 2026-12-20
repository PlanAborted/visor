// The chief's three replies of 2026-12-19 that stated a task's state by hand, each cut to the part about the task:
// the reply check names what each says by hand, and passes the same reply written with ::task lines.
import { test } from "node:test";
import assert from "node:assert/strict";
import { claimsIn, proseOf, STATE_PHRASES, StateKind, type NamedTask } from "../read/claims.js";

const SHARE: NamedTask = { id: "thr_a5wuziqwwd", keys: [], title: "Share the bb setup" };
const GALLERY: NamedTask = { id: "thr_yjh2bvm89w", keys: [], title: "Fix the gallery's seed pass" };
const TICKETED: NamedTask = { id: "thr_ticketed01", keys: ["SHOP-12"], title: "SHOP-12 Refund a bake" };
const TASKS = [SHARE, GALLERY, TICKETED];

/** Seq 63844: the Go was pressed 4 minutes before, and step 16 ran. */
const REPLY_63844 =
  "I approved version 5 of the share-setup plan (@thread:thr_a5wuziqwwd). It adds the change you asked for: the plugin's tools are renamed from `work_` to `visor_`.\n\nDeleting the old bb-core repo still waits for your Go.";
/** Seq 63717: the user had answered the rename question, and the chief wrote the step from an older read. */
const REPLY_63717 =
  "1. **Share-setup, renaming the plugin from \"work\" to \"visor\" (@thread:thr_a5wuziqwwd):** you had already answered this one before I reached it. You chose to do the rename inside this task. The session is now on step 16: deleting the old bb-core repo on your Go.";
/** Seq 63245: the wait came from the chief's own note, and the task's record held none. */
const REPLY_63245 =
  "Nothing new here: the gallery fix task waits for you to copy `~/.config/.client-words` from the old laptop to this one (@thread:thr_yjh2bvm89w). When the file is in place, tell me or the task, and it runs the check and reports.";

test("case 1 (seq 63844): the reply names the share task and states its wait and its decision by hand", () => {
  const claims = claimsIn(REPLY_63844, TASKS);
  assert.deepEqual(claims.named, [{ id: SHARE.id, by: SHARE.id, how: "thread" }]);
  assert.deepEqual(claims.stated.map((each) => each.kind), ["waitsOnUser", "decision"]);
  assert.match(claims.stated[0]!.words, /waits for your/);
});

test("case 2 (seq 63717): the reply states the answer and the step by hand", () => {
  const claims = claimsIn(REPLY_63717, TASKS);
  assert.deepEqual(claims.named, [{ id: SHARE.id, by: SHARE.id, how: "thread" }]);
  assert.deepEqual([...new Set(claims.stated.map((each) => each.kind))], ["step", "decision"]);
});

test("case 3 (seq 63245): the reply states a wait on the user that the record never held", () => {
  const claims = claimsIn(REPLY_63245, TASKS);
  assert.deepEqual(claims.named, [{ id: GALLERY.id, by: GALLERY.id, how: "thread" }]);
  assert.deepEqual(claims.stated.map((each) => each.kind), ["waitsOnUser"]);
});

test("the same replies written with ::task lines, the chief's reasons only in prose, pass", () => {
  for (const reply of [
    "The plugin's tools are renamed from `work_` to `visor_`, as you asked. The plugin's id and the `bb visor` command keep their names, so no stored task moves.\n\n::task{id=\"thr_a5wuziqwwd\" decision=\"615eda94\"}",
    "The rename is done inside the share task. It touches about 1,500 places.\n\n::task{id=\"thr_a5wuziqwwd\" decision=\"da5fe32f\"}",
    "Nothing new here.\n\n::task{id=\"thr_yjh2bvm89w\"}\n\n::on-you",
  ]) {
    assert.deepEqual(claimsIn(reply, TASKS), { named: [], stated: [] });
  }
});

test("a task is named by its ticket key or its exact title too, and never inside code, a quote or a directive", () => {
  assert.deepEqual(claimsIn("SHOP-12 needs a look.", TASKS).named, [{ id: TICKETED.id, by: "SHOP-12", how: "key" }]);
  assert.deepEqual(claimsIn("About Fix the gallery's seed pass: nothing new.", TASKS).named, [{ id: GALLERY.id, by: GALLERY.title, how: "title" }]);
  assert.deepEqual(claimsIn("Run `bb visor show thr_yjh2bvm89w`.\n> waits for your Go\n```\nstep 3\n```\n::task{id=\"thr_yjh2bvm89w\"}", TASKS), { named: [], stated: [] });
  // A key inside a longer key, or a thread id inside another, names no task; nor does a link's target or a URL.
  assert.deepEqual(claimsIn("SHOP-123 and thr_ticketed012 are other things.", TASKS).named, []);
  assert.deepEqual(claimsIn("See [the ticket](https://x.atlassian.net/browse/SHOP-12) and https://example.com/SHOP-12.", TASKS).named, []);
});

test("each kind of state a record holds has its phrasings, and each phrasing finds a sentence the chief wrote", () => {
  // One sentence per phrasing, in its order in STATE_PHRASES: a phrasing taken out turns its sentence's check red.
  const samples: Record<StateKind, readonly string[]> = {
    waitsOnUser: ["It still waits for your Go.", "It is waiting on your answer.", "It sits in your queue.", "It needs your call.", "The merge is yours now."],
    step: ["Step 3 runs.", "The fix is in progress.", "The session is now on step four."],
    decision: ["You had already answered this one.", "The plan was approved by the chief.", "That one is already answered."],
    landing: ["It landed this morning.", "The landing runs.", "The pull request merged.", "The fix is on main."],
    hold: ["The task is paused.", "The user put it off."],
  };
  for (const kind of Object.keys(StateKind) as StateKind[]) {
    assert.equal(STATE_PHRASES[kind].length, samples[kind].length, `${kind}: one sample per phrasing`);
    STATE_PHRASES[kind].forEach((phrase, index) => assert.match(samples[kind][index]!, phrase, `${kind} #${index}`));
    for (const sample of samples[kind]) assert.ok(claimsIn(sample, []).stated.some((each) => each.kind === kind), sample);
  }
  // A stop of something other than the task is no hold.
  assert.deepEqual(claimsIn("The landing was stopped by a flaky check.", [], ["hold"]).stated, []);
  // Only the kinds asked for are read.
  assert.deepEqual(claimsIn("It needs your call, on step 3.", [], ["step"]).stated.map((each) => each.kind), ["step"]);
});

test("words the reply only quotes claim nothing, and the prose around them still does", () => {
  // The chief quoted a notice's title on 2026-12-19, and the hook sent that reply back.
  assert.deepEqual(claimsIn('The notice "SHOP-12 waits on you" is handled.', TASKS), { named: [], stated: [] });
  assert.deepEqual(claimsIn("Its title, \u201cstep 3 landed\u201d, is old.", TASKS), { named: [], stated: [] });
  assert.deepEqual(claimsIn('The notice "about the gallery" is handled. SHOP-12 waits on you.', TASKS), {
    named: [{ id: TICKETED.id, by: "SHOP-12", how: "key" }],
    stated: [{ kind: "waitsOnUser", words: "waits on you" }],
  });
});

test("prose keeps the words around a directive line and drops the line", () => {
  assert.equal(proseOf("Before.\n::task{id=\"thr_x\"}\nAfter."), "Before.\n\nAfter.");
  // A line that starts as a directive and goes on in prose stays prose.
  assert.match(proseOf("::task{id=\"thr_x\"} still waits for your {Go}"), /still waits/);
});
