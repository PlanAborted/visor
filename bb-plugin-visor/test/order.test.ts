// The one order of what waits on the user, why the first item is first, and which tasks stand under an ask.
import { test } from "node:test";
import assert from "node:assert/strict";
import { taskSchema, type ChiefState, type Task } from "../model/index.js";
import { moveOf } from "../read/move.js";
import { heldByAsk, whyFirst, whyFirstText, type Levels } from "../read/order.js";
import { queueOf, type QueueRow } from "../read/queue.js";
import { TASK_STATES } from "./support/states.js";

const chief: ChiefState = { threadId: "thr_chief", brought: [], asks: [], carry: [], sent: {}, handed: {}, automatic: false, crunch: [] };
const HOUR = 3_600_000;
const state = (name: string): Task => TASK_STATES.find((each) => each.name === name)!.task!;
const row = (id: string, task: Task, parentThreadId: string | null = null): QueueRow => ({
  thread: { id, parentThreadId, hasPendingInteraction: false, status: "idle" },
  task: { ...task, work: false },
  move: moveOf(task, { working: false, pending: false }),
});
/** A task on the user since an hour. */
const since = (task: Task, hour: number): Task => ({ ...task, phases: [{ phase: "user", at: hour * HOUR }] }) as Task;
const plan = (hour: number) => since(state("ask: the plan"), hour);
const report = (hour: number) => since(state("ask: the report, lands on main"), hour);
const question = (hour: number, id = "q1") => {
  const task = state("ask: one question");
  // One the chief may not answer: what it still may comes last, whatever its wait.
  return { ...task, decisions: [{ ...task.decisions[0]!, id, reversible: false, askedAt: hour * HOUR }] };
};
const stopped = (hour: number) => {
  const task = state("on main: stopped");
  return { ...task, land: { ...task.land!, at: hour * HOUR } };
};
const waitsOn = (id: string) => taskSchema.parse({ steps: [{ title: "Go on", owner: "claude", state: "waiting", note: "it", waitsOn: id, waitsOnName: "It", onUser: false }] });
const level = (id: string, rule: "user" | "chief" | "blocks"): Levels => new Map([[id, { level: "urgent", rule }]]);
const ids = (rows: QueueRow[], levels: Levels = null) => queueOf(rows, chief, levels).map((each) => each.thread.id);
const why = (rows: QueueRow[], levels: Levels = null) => {
  const first = whyFirst(queueOf(rows, chief, levels), rows, levels);
  return first && whyFirstText(first, (id) => `<${id}>`);
};

test("an urgent plan stands before an older report, and the reason names who marked it", () => {
  const rows = [row("thr_report", report(1)), row("thr_plan", plan(9))];
  assert.deepEqual(ids(rows), ["thr_report", "thr_plan"]);
  assert.equal(why(rows), "First because it waits the longest");
  assert.deepEqual(ids(rows, level("thr_plan", "user")), ["thr_plan", "thr_report"]);
  assert.equal(why(rows, level("thr_plan", "user")), "First because you marked it urgent");
  assert.equal(why(rows, level("thr_plan", "chief")), "First because the chief marked it urgent");
});

test("a stop stands before an older question", () => {
  const rows = [row("thr_question", question(1)), row("thr_stop", stopped(9))];
  assert.deepEqual(ids(rows), ["thr_stop", "thr_question"]);
  assert.equal(why(rows), "First because it stopped");
});

test("an ask another task waits on stands before an older one, after a stop, and the reason names that task", () => {
  const rows = [row("thr_old", question(1)), row("thr_blocker", question(9)), row("thr_blocked", waitsOn("thr_blocker"))];
  assert.deepEqual(ids(rows), ["thr_blocker", "thr_old"]);
  assert.equal(why(rows), "First because it blocks <thr_blocked>");
  // The plugin makes a blocker urgent for its own queues: the reason stays that it blocks.
  assert.equal(why(rows, level("thr_blocker", "blocks")), "First because it blocks <thr_blocked>");
  assert.deepEqual(ids([...rows, row("thr_stop", stopped(10))]), ["thr_stop", "thr_blocker", "thr_old"]);
  // A task the user put off waits on no one.
  const putOff = { ...waitsOn("thr_blocker"), hold: { how: "deferred", by: "user", why: "later", at: 1, resumes: "user", quote: null } } as Task;
  assert.deepEqual(ids([rows[0]!, rows[1]!, row("thr_blocked", putOff)]), ["thr_old", "thr_blocker"]);
});

test("with nothing else between them the longest wait is first, and a wait no record dates comes last", () => {
  const undated = { ...state("ask: the plan"), phases: [] } as Task;
  assert.deepEqual(ids([row("thr_undated", undated), row("thr_new", question(5)), row("thr_old", report(2))]), ["thr_old", "thr_new", "thr_undated"]);
});

test("one task alone gives no reason, whatever it holds", () => {
  const both = { ...question(1), decisions: [...question(1).decisions, { ...question(2).decisions[0]!, id: "g1", command: "cd /tmp && run" }] };
  assert.equal(queueOf([row("thr_one", both)], chief).length, 2);
  assert.equal(why([row("thr_one", both)]), null);
});

test("a waiting task names the first ask of the user it waits on, and one that asks, works or is held says that instead", () => {
  const twice = { ...waitsOn("thr_a"), waits: [{ on: "thr_b", onName: "B", until: "lands", step: null, holds: null, reason: "x", since: 1 }] } as Task;
  const asks = { ...waitsOn("thr_a"), ...question(3), steps: waitsOn("thr_a").steps } as Task;
  const working = { ...row("thr_works", waitsOn("thr_a")), move: moveOf(waitsOn("thr_a"), { working: true, pending: false }) };
  const held = { ...waitsOn("thr_a"), hold: { how: "paused", by: "chief", why: "later", at: 1, resumes: "chief", quote: null } } as Task;
  const rows = [row("thr_a", question(1)), row("thr_b", question(2)), row("thr_twice", twice), row("thr_asks", asks), working, row("thr_held", held), row("thr_else", waitsOn("thr_far"))];
  assert.deepEqual([...heldByAsk(queueOf(rows, chief), rows)], [["thr_twice", "thr_a"]]);
});

test("a question the chief may still answer comes last until the chief brings it, with its task's acts after it", () => {
  const may = question(1);
  const open = { ...may, decisions: [{ ...may.decisions[0]!, reversible: true }, { ...may.decisions[0]!, id: "g1", command: "cd /tmp && run", askedAt: 1 }] };
  const rows = [row("thr_may", open, "thr_chief"), row("thr_new", report(9))];
  const keys = (on: ChiefState) => queueOf(rows, on).map((each) => `${each.thread.id} ${each.item.key}`);
  assert.deepEqual(keys(chief), ["thr_new built:1", "thr_may question:q1", "thr_may question:g1"]);
  const brought = { ...chief, brought: [{ threadId: "thr_may", item: "question:q1", guess: null, why: "Yours", at: 1 }] };
  assert.deepEqual(keys(brought), ["thr_may question:q1", "thr_may question:g1", "thr_new built:1"]);
});
