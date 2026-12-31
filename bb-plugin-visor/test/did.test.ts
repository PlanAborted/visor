// What a sheet says once the user pressed: read from the task alone, with the record for its time, and what the session
// did since for when Claude took it up.
import assert from "node:assert/strict";
import { test } from "node:test";
import { nowSchema, recordSchema, taskSchema, type Task } from "../model/index.js";
import { askedItem, didOf, Pressed, readAt, recordOfPress, takesBack, wordAhead } from "../read/did.js";
import { seedTask } from "./support/seeds.js";

const with_ = (task: Task, change: object): Task => taskSchema.parse({ ...task, ...change });
const RISK = { reach: "The shop", reversible: true, undo: "Revert it" };
const plan = (status: string, more: object = {}) => ({ kind: "plan", version: 2, status, tier: "medium", body: { intent: "Export", steps: [{ title: "Write it", owner: "claude" }, { title: "Read it", owner: "claude" }], risk: RISK }, ...more });
const asked = (more: object = {}) => ({ id: "q1", question: "Which night?", options: [{ label: "Friday", effect: "One run." }, { label: "Sunday", effect: "Two runs." }], reversible: true, status: "waiting", askedAt: 1, ...more });

test("an ask is named by the key the record keeps its press under, and by none once nothing waits", () => {
  assert.equal(askedItem(taskSchema.parse({ plan: plan("waiting") }), "plan"), "plan:2");
  assert.equal(askedItem(taskSchema.parse({ plan: plan("approved") }), "plan"), null);
  const both = taskSchema.parse({ decisions: [asked({ id: "go", command: "ls" }), asked()] });
  assert.deepEqual([askedItem(both, "question"), askedItem(both, "go")], ["question:q1", "question:go"]);
});

test("a plan sent back says so with the user's words; an approved one names the step Claude starts on", () => {
  const sent = didOf(taskSchema.parse({ plan: plan("sent-back", { note: "Drop step 2" }) }), "plan:2");
  assert.deepEqual([sent?.how, sent?.verb, sent?.answer, sent?.words?.text], [Pressed.back, "Sent back", "Not yet.", "Drop step 2"]);
  const approved = taskSchema.parse({ plan: plan("approved"), steps: [{ title: "Write it", owner: "claude" }] });
  assert.equal(didOf(approved, "plan:2")?.follows, "Claude starts on step 1.");
});

test("what still waits, a newer version, what was withdrawn and what the chief decided are no press of the user's", () => {
  for (const [status, more] of [["waiting", {}], ["withdrawn", {}], ["approved", { by: "chief" }], ["approved", { version: 3 }]] as const) {
    assert.equal(didOf(taskSchema.parse({ plan: plan(status, more) }), "plan:2"), null, `${status} ${JSON.stringify(more)}`);
  }
  assert.equal(didOf(taskSchema.parse({ decisions: [asked({ status: "answered", answeredBy: "chief", choice: 0 })] }), "question:q1"), null);
});

test("an option picked is left to its row, and the user's own words stand under the question, whole", () => {
  const answer = (more: object) => didOf(taskSchema.parse({ decisions: [asked({ status: "answered", answeredBy: "user", ...more })] }), "question:q1");
  const shown = (more: object) => [answer(more)?.answer, answer(more)?.words];
  assert.deepEqual([answer({ choice: 1 })?.pick, answer({ choice: null, note: "Ask them" })?.pick], [1, null]);
  assert.deepEqual(shown({ choice: 1 }), [null, null]);
  assert.deepEqual(shown({ choice: 1, note: "At 2" }), [null, { label: "You added", text: "At 2" }]);
  assert.deepEqual(shown({ choice: null, note: "Ask them" }), [null, { label: "You answered", text: "Ask them" }]);
});

test("an answer of the interview is told as the pick it was, whatever words it was kept in", () => {
  const changes = [{ answer: "Friday", effect: "One run." }, { answer: "Sunday", effect: "Two runs.", isTake: true }];
  const branch = { id: "night", title: "Night", question: "Which night?", why: "It sets the run.", take: "Sunday: the shops are closed", changes, whose: "user", state: "answered", answeredBy: "user" };
  const answer = (text: string) => {
    const did = didOf(taskSchema.parse({ interview: { ask: "Export", branches: [{ ...branch, answer: text }] } }), "branch:night");
    return [did?.pick, did?.words];
  };
  // A pick of Claude's take is kept as the take, whose words are not its row's.
  assert.deepEqual(answer("Sunday: the shops are closed"), [1, null]);
  assert.deepEqual(answer("Friday"), [0, null]);
  assert.deepEqual(answer("Friday\nAt 2"), [0, { label: "You added", text: "At 2" }]);
  assert.deepEqual(answer("Ask them"), [null, { label: "You answered", text: "Ask them" }]);
});

test("a question holds the room of the longest word it can end with, and only where it takes one", () => {
  const sent = (kind: "built" | "pulls" | "replies", seed: string) => {
    const task = seedTask(seed);
    return with_(task, { [kind]: { ...task[kind], status: "sent-back", note: "Again", by: "user" } });
  };
  const ends = [
    [didOf(taskSchema.parse({ plan: plan("approved") }), "plan:2"), "plan"],
    [didOf(taskSchema.parse({ plan: plan("sent-back", { note: "Drop step 2" }) }), "plan:2"), "plan"],
    [didOf(taskSchema.parse({ decisions: [asked({ command: "ls", status: "answered", answeredBy: "user", choice: 1 })] }), "question:q1"), "go"],
    [didOf(sent("built", "built"), "built:1"), "built"],
    [didOf(sent("pulls", "pulls"), "pulls:1"), "open"],
    [didOf(sent("replies", "replies"), "replies:1"), "post"],
  ] as const;
  for (const [did, kind] of ends) assert.ok(did?.answer && did.answer.length <= (wordAhead(kind)?.length ?? 0), kind);
  assert.deepEqual([wordAhead("question"), wordAhead("merge"), wordAhead("send")], [null, "Yes.", "Not yet."]);
});

test("a press can be taken back until the work moved on, and never a command or a Slack message", () => {
  const could = (task: Task, item: string) => takesBack(task, item, didOf(task, item)!);
  const approved = taskSchema.parse({ plan: plan("approved") });
  assert.equal(could(approved, "plan:2"), true);
  assert.equal(could(with_(approved, { finished: { report: "Done", left: [], at: 1 } }), "plan:2"), false);
  assert.equal(could(taskSchema.parse({ decisions: [asked({ command: "ls", status: "answered", answeredBy: "user", choice: 1 })] }), "question:q1"), false);
  // An answer the user agreed to ended its task: only a reply to it is taken back.
  const { answer } = seedTask("answer");
  const agreed = (status: string) => with_(seedTask("answer"), { answer: { ...answer, status } });
  assert.deepEqual([could(agreed("approved"), "answer:1"), could(agreed("sent-back"), "answer:1")], [false, true]);
});

test("the record of the press is the user's last one that still stands", () => {
  const kept = (id: string, at: number, more: object = {}) => recordSchema.parse({ id, at, threadId: "thr_1", kind: "plan", question: "Plan v2", choice: "Approved", item: "plan:2", ...more });
  const records = [kept("a", 3, { overruled: true }), kept("b", 1), kept("c", 2), kept("d", 9, { by: "chief" }), kept("e", 9, { threadId: "thr_2" })];
  assert.equal(recordOfPress(records, "thr_1", "plan:2")?.id, "c");
});

test("Claude read the press at its first line or act after it, and what ran before proves nothing", () => {
  const now = (more: object) => nowSchema.parse({ turn: "running", turnId: "t1", since: null, said: null, doing: null, thought: null, jobs: [], earlier: [], ...more });
  const runs = (since: number) => ({ id: "c1", background: false, what: "command", label: "Tests", code: null, since });
  assert.equal(readAt(now({ doing: runs(5) }), 10), null);
  assert.deepEqual(readAt(now({ said: { text: "On it", at: 30, messageSeq: null }, earlier: [{ text: "I read it", at: 12, messageSeq: null }, { text: "Before", at: 8, messageSeq: null }] }), 10), { at: 12, works: true });
  assert.equal(readAt(null, 10), null);
});
