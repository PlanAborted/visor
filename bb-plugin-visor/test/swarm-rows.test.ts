// What the task list draws for a swarm: the lead's count, and a row for each part, from its start to the swarm's landing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { taskSchema, type Task } from "../model/index.js";
import { moveOf } from "../read/move.js";
import { partsOf } from "../read/parts.js";
import { partsToStart, planLabel, planQuestion } from "../read/presses.js";
import { questionFollows } from "../read/follows.js";
import { rowSaid, type RowSaid } from "../read/row.js";
import { isSwarming, partStands, RecordRead, withoutParts, withPartsIn } from "../read/swarm.js";

const idle = { working: false, pending: false };
const part = (name: string, needs: string[] = []) => ({ name, builds: `It builds the ${name}.`, repo: null, owns: [`src/${name}`], needs: needs.map((other) => ({ part: other, step: "Serve it" })) });
const SPLIT = [part("prices"), part("page", ["prices"]), part("receipt", ["prices"]), part("till", ["page"])];
const PLAN = { kind: "plan", version: 1, status: "approved", body: { purpose: "read one price", intent: "One price.", context: [], approach: [], diagram: null, steps: [{ title: "Bring the parts together", owner: "claude", check: "It runs.", serves: [1] }], risk: { reversible: true, undo: "A revert.", reach: "One page.", unverified: [] }, notDoing: [], stakes: { approachOpen: false, wideReach: false }, split: SPLIT } };
function leadWith(swarm: object, more: object = {}): Task & { swarm: NonNullable<Task["swarm"]> } {
  const task = taskSchema.parse({ plan: PLAN, steps: [{ title: "Bring the parts together", owner: "claude", state: "todo" }], swarm: { branch: "swarm/x", split: SPLIT, threads: { prices: "thr_1", page: "thr_2", receipt: "thr_3" }, landed: ["prices"], ...swarm }, ...more });
  assert.ok(isSwarming(task));
  return task;
}
const READ = () => RecordRead.read;
const WORKS: RowSaid = { mark: "work", say: "Step 2 of 3", fact: "step 2 of 3", at: null };

test("a part that is in keeps its row, below those that work and those to come, whether its thread closed or not", () => {
  const rows = partStands(leadWith({}), (id) => (id === "thr_1" ? null : WORKS), READ);
  assert.deepEqual(rows.map((row) => [row.name, row.said.mark, row.said.fact, row.thread]), [
    ["page", "work", "step 2 of 3", "thr_2"],
    ["receipt", "work", "step 2 of 3", "thr_3"],
    ["till", "todo", "after page", null],
    ["prices", "past", "done", "thr_1"],
  ]);
});

test("the question a lead asks for a part marks that part's row, first in the list, until it is answered", () => {
  const ask = (status: string) => ({ decisions: [{ id: "q", question: "Which tax?", options: [{ label: "With", effect: "a" }, { label: "Without", effect: "b" }], status, askedAt: 1, part: "receipt" }] });
  assert.deepEqual(partStands(leadWith({}, ask("waiting")), () => WORKS, READ).slice(0, 2).map((row) => [row.name, row.said.fact]), [["receipt", "asks you"], ["page", "step 2 of 3"]]);
  assert.equal(partStands(leadWith({}, ask("answered")), () => WORKS, READ)[1]?.said.fact, "step 2 of 3");
});

test("a part that closed before its work was in says so", () => {
  assert.deepEqual(partStands(leadWith({}), (id) => (id === "thr_2" ? null : WORKS), READ).map((row) => row.said.fact), ["closed", "step 2 of 3", "after page", "done"]);
});

test("a closed part whose own record says it landed is in, before its lead's record holds it, and one not read yet is no fault", () => {
  const landed = taskSchema.parse({ land: { state: "landed", tries: 1, detail: null, at: 9 } });
  const lead = (task: Task | undefined) => withPartsIn(leadWith({}), (id) => (id === "thr_2" ? task : taskSchema.parse({}))) as ReturnType<typeof leadWith>;
  const rows = (task: Task | undefined) => partStands(lead(task), (id) => (id === "thr_2" ? null : WORKS), () => (task ? RecordRead.read : RecordRead.reading));
  const page = (task: Task | undefined) => rows(task).find((row) => row.name === "page")!.said;
  assert.deepEqual([page(landed).mark, page(landed).fact], ["past", "done"]);
  assert.equal(moveOf(lead(landed), idle).text, "2 of 4 parts are done", "the lead's count says what its rows do");
  assert.equal(rows(landed).find((row) => row.name === "till")!.said.fact, "starts soon", "the part after it waits for it no more");
  assert.equal(page(taskSchema.parse({})).mark, "stop");
  assert.notEqual(page(undefined).mark, "stop");
  const failed = partStands(leadWith({}), (id) => (id === "thr_2" ? null : WORKS), () => RecordRead.failed).find((row) => row.name === "page")!;
  assert.equal(failed.said.fact, "not read", "a read that failed says so");
});

test("a lead whose parts build goes on without the user, and its row counts the parts that are in", () => {
  const lead = leadWith({ startedAt: 5 });
  const move = moveOf(lead, idle);
  assert.deepEqual([move.group, move.text, move.since], ["working", "1 of 4 parts are done", 5]);
  assert.equal(rowSaid({ task: lead, move }).fact, "1 of 4 done");
  const all = moveOf(leadWith({ landed: SPLIT.map((each) => each.name) }), idle);
  assert.equal(all.group, "needs-you", "once all are in, the plugin sends the lead on");
  assert.match(all.action!.message, /Every part is in/);
});

test("a lead whose own step waits on a part reads as at work, as its swarm is, and waits once every part is in", () => {
  const waits = { startedAt: 5 };
  const step = { steps: [{ title: "Bring the parts together", owner: "claude", state: "waiting", onUser: false, since: 9, note: "the page", waitsOn: "thr_2", waitsOnName: "Page" }] };
  const move = moveOf(leadWith(waits, step), idle);
  assert.deepEqual([move.group, move.text, move.since], ["working", "1 of 4 parts are done", 5]);
  assert.equal(moveOf(leadWith({ ...waits, landed: SPLIT.map((each) => each.name) }, step), idle).group, "waiting");
  const hold = { how: "paused", by: "chief", why: "The cap", at: 1, resumes: "chief", quote: null };
  assert.equal(moveOf(leadWith(waits, { ...step, hold }), idle).group, "waiting", "a held lead waits on the word that resumes it");
});

test("the open tasks hold a swarm once, as its lead, beside a row whose task is not read yet", () => {
  const page = taskSchema.parse({ part: { lead: "thr_gone", branch: "swarm/x", name: "page", builds: null, repo: null, owns: [], gives: [], needs: [] } });
  const rows = [{ id: "lead", task: leadWith({}) }, { id: "page", task: page }, { id: "alone", task: taskSchema.parse({}) }, { id: "unread", task: undefined }];
  assert.deepEqual(withoutParts(rows).map((row) => row.id), ["lead", "alone", "unread"]);
});

test("a part's own row says that its work is in, and never that it is on main", () => {
  const task = taskSchema.parse({ part: { lead: "thr_lead", branch: "swarm/x", name: "page", repo: null, owns: ["src/page"], gives: [], needs: [] }, land: { state: "landed", tries: 1, detail: null, at: 9 } });
  assert.deepEqual(rowSaid({ task, move: moveOf(task, { ...idle, archived: true }) }), { mark: "past", say: "Done, in the swarm's branch", fact: "done", at: null });
});

test("the lead's page lists its parts under Build, and its own steps after them until all are in", () => {
  const lead = leadWith({});
  const build = (task: Task) => partsOf(task, idle, 10, null, [], partStands(leadWith({}), () => WORKS, READ)).find((part) => part.key === "build")!;
  const part = build(lead);
  assert.equal(part.say, "1 of 4 parts are done");
  assert.deepEqual(part.subs.map((row) => [row.key, row.mark, row.text]), [
    ["part-page", "work", "page, step 2 of 3"],
    ["part-receipt", "work", "receipt, step 2 of 3"],
    ["part-till", "todo", "till, after page"],
    ["part-prices", "past", "prices, done"],
    ["to-come-lead", "todo", "1 step after them"],
  ]);
  assert.deepEqual(part.subs.at(-1)?.folded?.map((row) => [row.mark, row.text]), [["todo", "Bring the parts together"]]);
  const all = build(leadWith({ landed: SPLIT.map((each) => each.name) }));
  assert.equal(all.say, "Goes on by itself");
  assert.ok(all.subs.every((row) => !row.key.startsWith("part-")), "its own steps are the work then");
});

test("only the approval of a first split says that it starts the parts", () => {
  const first = leadWith({});
  first.swarm.split = [];
  const parts = partsToStart(first);
  assert.deepEqual([planQuestion(first.plan!.body, parts), planLabel(0, parts), planLabel(2, parts)], ["Start these 4 parts?", "Start the 4 parts", "2 choices left"]);
  assert.equal(partsToStart(leadWith({})), 0, "a later split changes parts that run");
});

test("the answer to a question of a part goes on in that part", () => {
  assert.equal(questionFollows(leadWith({}), { id: "q", part: "receipt" }), "receipt goes on with it.");
  assert.equal(questionFollows(leadWith({}), { id: "q", part: null }), "Claude goes on with your answer.");
});
