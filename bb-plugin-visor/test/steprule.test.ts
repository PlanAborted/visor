// What visor_step refuses, as a rule over the task and the call
// (domains/tasks/rules.ts), with no host: the tool reads the user's words and
// passes the answer in as heard.
import { test } from "node:test";
import assert from "node:assert/strict";
import { taskSchema, type Step, type Task } from "../model/index.js";
import { stepRefusal, type StepMove } from "../domains/tasks/index.js";

const THREAD = "thr_task";
const OTHER = "thr_other";

const task = (given: Partial<Record<keyof Task, unknown>> = {}): Task =>
  taskSchema.parse({ steps: [{ title: "Add the list", owner: "claude" }, { title: "Upload the list", owner: "you" }], ...given });
const claudes = (of: Task): Step => of.steps[0]!;
const users = (of: Task): Step => of.steps[1]!;
const move = (given: Partial<StepMove>): StepMove => ({
  threadId: THREAD,
  number: 1,
  state: "doing",
  note: null,
  proof: null,
  waitsOn: null,
  quote: null,
  onUser: null,
  heard: true,
  openKeys: { "CS-126": OTHER },
  ...given,
});

test("a step that starts or is done waits for the intent to be agreed again once it changed", () => {
  const changed = task({ interview: { ask: "Check the lists", branches: [{ id: "scope", question: "Which lists?", take: "Both" }] } });
  for (const state of ["doing", "done"] as const) {
    assert.match(stepRefusal(changed, claudes(changed), move({ state, proof: "seen" })) ?? "", /intent changed and is not agreed again/);
  }
  assert.equal(stepRefusal(changed, claudes(changed), move({ state: "waiting", note: "the user", onUser: false })), null);
});

test("a step starts only on a plan in force at the task's tier", () => {
  const medium = task({ tier: { level: "medium", why: "two repos" } });
  assert.match(stepRefusal(medium, claudes(medium), move({})) ?? "", /^This task is medium: two repos\./);
  const light = task({ tier: { level: "light", why: "one repo" } });
  assert.equal(stepRefusal(light, claudes(light), move({})), null);
});

test("a step of the user's is done only on their words, heard in what they wrote", () => {
  const current = task();
  const done = move({ number: 2, state: "done" });
  assert.match(stepRefusal(current, users(current), done) ?? "", /^Step 2 is the user's: it is done when they say so/);
  assert.match(stepRefusal(current, users(current), { ...done, quote: "it is uploaded", heard: false }) ?? "", /not in what the user wrote/);
  assert.equal(stepRefusal(current, users(current), { ...done, quote: "it is uploaded" }), null);
});

test("a step of Claude's is done only with its proof", () => {
  const current = task();
  assert.match(stepRefusal(current, claudes(current), move({ state: "done" })) ?? "", /only with its proof/);
  assert.equal(stepRefusal(current, claudes(current), move({ state: "done", proof: "npm test passed" })), null);
});

test("a waiting step names what it waits on, and says whether the user's word is it", () => {
  const current = task();
  assert.match(stepRefusal(current, claudes(current), move({ state: "waiting", onUser: false })) ?? "", /names who or what it waits on/);
  assert.match(stepRefusal(current, claudes(current), move({ state: "waiting", note: "the deploy" })) ?? "", /says in onUser/);
  assert.match(stepRefusal(current, claudes(current), move({ onUser: false })) ?? "", /onUser goes only with state waiting/);
});

test("a step that waits on another thread waits on that thread, never on the user's word", () => {
  const current = task();
  const waiting = move({ state: "waiting", note: "the other task" });
  assert.match(stepRefusal(current, claudes(current), { ...waiting, waitsOn: OTHER, onUser: true }) ?? "", /onUser is false/);
  assert.match(
    stepRefusal(current, claudes(current), { ...waiting, note: `the merge of ${OTHER}`, onUser: true }) ?? "",
    new RegExp(`names thread ${OTHER}: .* Give waitsOn ${OTHER} with onUser false`),
  );
  assert.equal(stepRefusal(current, claudes(current), { ...waiting, waitsOn: OTHER, onUser: false }), null);
});

// The waits that stalled thr_7rmjvh9nxh, thr_m894bfd5rz and thr_bivqmcmbnn named the other task only in their note.
test("a waiting note that names another task, by its thread or its ticket key, is refused without waitsOn", () => {
  const current = task();
  for (const note of [`Waits on ${OTHER} landing its fix.`, "Waits on CS-126's landing."]) {
    assert.match(
      stepRefusal(current, claudes(current), move({ state: "waiting", note, onUser: false })) ?? "",
      new RegExp(`Give waitsOn ${OTHER} with onUser false`),
      note,
    );
    assert.equal(stepRefusal(current, claudes(current), move({ state: "waiting", note, onUser: false, waitsOn: OTHER })), null, note);
  }
  // A key no open task carries names no task: the step waits on someone or something else.
  for (const note of ["Waits on SHOP-412 (backend).", "Waits on UTF-8 fix.", `Waits on ${THREAD} itself.`]) {
    assert.equal(stepRefusal(current, claudes(current), move({ state: "waiting", note, onUser: false })), null, note);
  }
});

test("a step of the user's never waits on the user's word", () => {
  const current = task();
  assert.match(stepRefusal(current, users(current), move({ number: 2, state: "waiting", note: "their yes", onUser: true })) ?? "", /^Step 2 is the user's: while it waits on them/);
});

test("waitsOn goes only with a waiting step, and names another thread", () => {
  const current = task();
  assert.match(stepRefusal(current, claudes(current), move({ waitsOn: OTHER })) ?? "", /waitsOn goes with state waiting/);
  assert.match(
    stepRefusal(current, claudes(current), move({ state: "waiting", note: "itself", onUser: false, waitsOn: THREAD })) ?? "",
    /names another thread/,
  );
});

test("a step never waits on its own task's landing, and an after-landing step stays todo until the task landed", () => {
  const current = task();
  // The two notes that stalled thr_tnc3rkauyc and thr_bwihm8bcg7.
  const notes = [
    "Waits on this branch landing and bb loading the plugin, which creates decision_records; then apply on the user's Go.",
    "Its Nov 23 check runs on the daily bb once this task lands (step 5), per the chief's answer.",
  ];
  for (const note of notes) {
    assert.match(stepRefusal(current, claudes(current), move({ state: "waiting", note, onUser: false })) ?? "", /would wait on this task's own landing/);
    // Another task's landing is a wait the plugin wakes the session from.
    assert.equal(stepRefusal(current, claudes(current), move({ state: "waiting", note, onUser: false, waitsOn: OTHER })), null);
  }
  for (const note of ["Waits for the PR to merge.", "Waits until it lands.", "Waits for the merge.", "Waits on the user to merge the pull request."]) {
    assert.match(stepRefusal(current, claudes(current), move({ state: "waiting", note, onUser: false })) ?? "", /would wait on this task's own landing/, note);
  }
  // Someone else's merge or landing names it, and is a wait like any other.
  for (const note of ["Waits on the user to merge acme/infra#12.", "The SDK fix landing upstream.", "Waits on https://github.com/acme/infra/pull/12 to merge.", "Waits on the landing page copy from design.", "The merge conflict in their checkout."]) {
    assert.doesNotMatch(stepRefusal(current, claudes(current), move({ state: "waiting", note, onUser: false })) ?? "", /own landing/, note);
  }
  // A note that names the other thread is no wait on the task's own landing: it waits on that thread, through waitsOn.
  assert.equal(stepRefusal(current, claudes(current), move({ state: "waiting", note: `Waits on this branch landing after ${OTHER}.`, onUser: false, waitsOn: OTHER })), null);
  const later = task({ steps: [{ title: "Apply on the daily bb", owner: "claude", afterLanding: true }] });
  assert.match(stepRefusal(later, claudes(later), move({})) ?? "", /^Step 1 runs after this task lands: leave it todo/);
  const landed = task({ steps: later.steps, land: { state: "landed", tries: 1, detail: null, at: 1 } });
  assert.equal(stepRefusal(landed, claudes(landed), move({})), null);
  // Once landed, an after-landing step may wait on what follows the landing.
  assert.equal(stepRefusal(landed, claudes(landed), move({ state: "waiting", note: "Waits on landing on bb.", onUser: false })), null);
});

test("a wait note names only who or what, in a few words, unless the step links the thread it waits on", () => {
  const current = task();
  const long = "Waits on SHOP-3026 and SHOP-3027 reaching production, then the first revamp purchase.";
  assert.match(stepRefusal(current, claudes(current), move({ state: "waiting", note: long, onUser: false })) ?? "", /names only who or what the step waits on/);
  assert.equal(stepRefusal(current, claudes(current), move({ state: "waiting", note: "Waits on SHOP-3026.", onUser: false })), null);
  // The sidebar names a linked thread by its own task, so the note there is the record alone.
  assert.equal(stepRefusal(current, claudes(current), move({ state: "waiting", note: long, onUser: false, waitsOn: OTHER })), null);
});

test("a step an open visor_wait holds may name in its note the task it waits on, or that task's landing, in a few words", () => {
  const held = { on: OTHER, onName: "CS-126", until: "lands", holds: "Add the list", reason: "add it", since: 1 };
  const wait = (note: string, waits: object[]) => {
    const current = task({ waits });
    return stepRefusal(current, claudes(current), move({ state: "waiting", note, onUser: false }));
  };
  assert.equal(wait("CS-126", [held]), null);
  assert.equal(wait("the API landing", [held]), null);
  assert.match(wait("CS-126", [{ ...held, holds: null }]) ?? "", /The note names task CS-126/);
  assert.match(wait("the API landing", [{ ...held, holds: "Upload the list" }]) ?? "", /own landing/);
  assert.match(wait("CS-126", [{ ...held, on: "thr_third" }]) ?? "", /The note names task CS-126/, "a wait on another thread does not end what the note names");
  // The sidebar draws the note, so its length still holds.
  assert.match(wait("the partner's signed key for the shop", [held]) ?? "", /names only who or what/);
});
