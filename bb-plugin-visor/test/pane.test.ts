// Each pane of a task shows from the start of its stage, Intent, then Plan, then Task, and which pane the side panel
// turns to when something new waits on the user (app/panel.tsx).
import { test } from "node:test";
import assert from "node:assert/strict";
import { taskSchema } from "../model/index.js";
import { runningGoTerminal } from "../read/goes.js";
import { homeOf, moveOf, panesOf, taskPaneShows, terminalsToOpen, waitingKey, waitingPanes } from "../read/move.js";
import { createStore } from "../domains/tasks/store.js";
import { workHost } from "./support/host.js";

const brief = { problem: "x", build: "x", where: { epic: null, screen: null, before: [], after: [] }, words: [], links: [], version: 1, revision: null, at: 1 };
const plan = { kind: "plan", version: 1, status: "waiting", body: { intent: "x", changesData: false, renames: [], realSystems: [], steps: [{ title: "Build it", owner: "claude" }], risk: { reversible: true, undo: "x", reach: "x" } } };
const approved = { ...plan, status: "approved" };
const question = (id: string) => ({ id, question: "Which format?", options: [{ label: "CSV", effect: "x" }, { label: "JSON", effect: "y" }], status: "waiting", askedAt: 1 });
const go = (id: string) => ({ ...question(id), command: "aws s3 ls" });
const branch = { id: "format", question: "Which format?", take: "CSV." };
const step = (state: string) => ({ title: "Build it", owner: "claude", state });
const rests = { working: false, pending: false };

test("the Build sheet shows only once a step starts, or from the start on a mechanic task", () => {
  assert.equal(taskPaneShows(null), false);
  assert.equal(taskPaneShows(taskSchema.parse({})), false);
  assert.equal(taskPaneShows(taskSchema.parse({ interview: { ask: "Add an export", branches: [branch] } })), false);
  assert.equal(taskPaneShows(taskSchema.parse({ decisions: [question("q1")] })), false);
  assert.equal(taskPaneShows(taskSchema.parse({ plan })), false);
  assert.equal(taskPaneShows(taskSchema.parse({ plan: approved, steps: [step("todo")] })), false);
  assert.equal(taskPaneShows(taskSchema.parse({ plan: approved, steps: [step("doing")] })), true);
  assert.equal(taskPaneShows(taskSchema.parse({ plan: approved, steps: [step("waiting")] })), true);
  assert.equal(taskPaneShows(taskSchema.parse({ kind: "mechanic" })), true);
  // A task handed over keeps its Build sheet even when it records no started step.
  const handed = { kind: "built", version: 1, status: "waiting", body: { outcome: "o", changes: [{ text: "c" }], tryIt: ["t"], visible: false, checks: [] } };
  assert.equal(taskPaneShows(taskSchema.parse({ plan: approved, steps: [step("todo")], built: handed })), true);
});

test("a change task's strip grows Intent, then Plan, then Task, as each stage starts", () => {
  assert.deepEqual(panesOf(taskSchema.parse({})), ["intent"]);
  assert.deepEqual(panesOf(taskSchema.parse({ brief, interview: { ask: "Add an export", branches: [branch] } })), ["intent"]);
  assert.deepEqual(panesOf(taskSchema.parse({ brief, decisions: [question("q1")] })), ["intent"]);
  assert.deepEqual(panesOf(taskSchema.parse({ brief, plan })), ["intent", "plan"]);
  assert.deepEqual(panesOf(taskSchema.parse({ brief, plan: approved, steps: [step("todo")] })), ["intent", "plan"]);
  assert.deepEqual(panesOf(taskSchema.parse({ brief, plan: approved, steps: [step("doing")] })), ["intent", "plan", "task"]);
});

test("an answer task's strip grows the same way, and a mechanic task has only its Build tab", () => {
  assert.deepEqual(panesOf(taskSchema.parse({ kind: "answer" })), ["intent"]);
  assert.deepEqual(panesOf(taskSchema.parse({ kind: "answer", plan })), ["intent", "plan"]);
  assert.deepEqual(panesOf(taskSchema.parse({ kind: "answer", plan: approved, steps: [step("doing")] })), ["intent", "plan", "task"]);
  assert.deepEqual(panesOf(taskSchema.parse({ kind: "mechanic", brief })), ["task"]);
});

test("a task's thread opens on the pane of its stage", () => {
  assert.equal(homeOf(taskSchema.parse({})), "intent");
  assert.equal(homeOf(taskSchema.parse({ brief, plan })), "plan");
  assert.equal(homeOf(taskSchema.parse({ brief, plan: approved, steps: [step("todo")] })), "plan");
  assert.equal(homeOf(taskSchema.parse({ brief, plan: approved, steps: [step("doing")] })), "task");
  assert.equal(homeOf(taskSchema.parse({ kind: "mechanic" })), "task");
});

test("a move or an ask of the Build sheet is taken on the stage's pane while the Build sheet is not there yet", () => {
  // The first step's start is the Build sheet's act: the Build sheet joins once it started.
  assert.equal(moveOf(taskSchema.parse({ brief, plan: approved, steps: [step("todo")] }), rests).tab, "plan");
  assert.equal(moveOf(taskSchema.parse({ brief, plan: approved, steps: [step("doing")] }), rests).tab, "task");
  // A Go before any plan is taken on Intent, and a question beside a plan on Plan.
  assert.equal(moveOf(taskSchema.parse({ brief, decisions: [go("g1")] }), rests).tab, "intent");
  assert.equal(moveOf(taskSchema.parse({ brief, plan, decisions: [question("q1")] }), rests).tab, "plan");
  assert.equal(moveOf(taskSchema.parse({ kind: "mechanic", decisions: [question("q1")] }), rests).tab, "task");
  // bb's own card in the thread before the first step names the stage's pane, which draws it with no button of its own.
  assert.equal(moveOf(taskSchema.parse({ brief }), { working: false, pending: true }).tab, "intent");
  assert.equal(moveOf(taskSchema.parse({ brief, plan: approved, steps: [step("todo")] }), { working: false, pending: true }).tab, "plan");
});

test("a new question turns the panel to the pane of the task's stage, and each new one brings it forward again", () => {
  const planWaits = taskSchema.parse({ plan });
  assert.equal(waitingPanes(planWaits, rests)[0], "plan");
  const asked = taskSchema.parse({ plan, decisions: [question("q1")] });
  assert.equal(waitingPanes(asked, rests)[0], "plan");
  assert.equal(waitingPanes(taskSchema.parse({ decisions: [question("q1")] }), rests)[0], "intent");
  assert.equal(waitingPanes(taskSchema.parse({ plan: approved, steps: [step("doing")], decisions: [question("q1")] }), rests)[0], "task");
  // The key the panel watches changes with each new question, so a second one brings the pane forward again.
  assert.notEqual(waitingKey(asked), waitingKey(planWaits));
  assert.notEqual(waitingKey(taskSchema.parse({ plan, decisions: [question("q2")] })), waitingKey(asked));
});

test("a task where nothing waits turns the panel nowhere", () => {
  assert.equal(waitingKey(taskSchema.parse({})), "");
});

test("a question of the interview or the intent to agree turns the panel to the Intent tab, and each new one brings it forward again", () => {
  const branch = (id: string, at = 1) => ({ id, question: `What about ${id}?`, take: "Yes.", at });
  const asking = taskSchema.parse({ interview: { ask: "Add an export", branches: [branch("format")] } });
  assert.equal(waitingPanes(asking, rests)[0], "intent");
  const reworded = taskSchema.parse({ interview: { ask: "Add an export", branches: [branch("format", 2)] } });
  assert.notEqual(waitingKey(reworded), waitingKey(asking));
  const stated = taskSchema.parse({ interview: { ask: "a", branches: [{ ...branch("format"), state: "answered", answer: "Yes" }], understanding: { purpose: "x", done: ["y"] }, statedAt: 2 } });
  assert.equal(waitingPanes(stated, rests)[0], "intent");
  // A question of the session's own comes first, on the stage's pane.
  assert.equal(waitingPanes(taskSchema.parse({ ...asking, decisions: [question("q1")] }), rests)[0], "intent");
  // Once agreed, nothing of the intent waits.
  assert.equal(waitingKey(taskSchema.parse({ ...stated, interview: { ...stated.interview, agreed: { quote: "yes", at: 3 } } })), "");
});

test("the Build sheet stays once shown, when its only started step goes back to todo", async (t) => {
  const { bb } = workHost(t);
  const store = createStore(bb, {
    projectOf: async () => null,
    runAs: async () => undefined,
    waitFactsChanged: async () => undefined,
    keysChanged: async () => undefined,
    notifier: () => ({ mute: async () => undefined, schedule: () => undefined }) as never,
    changed: () => undefined,
  });
  const thread = "thr_task";
  const planned = taskSchema.parse({ plan: approved, steps: [step("todo")] });
  await store.updateTask(thread, (task) => ({ ...task, plan: planned.plan, steps: planned.steps }));
  assert.equal(taskPaneShows((await store.readTask(thread)) ?? null), false);
  await store.updateTask(thread, (task) => ({ ...task, steps: task.steps.map((each) => ({ ...each, state: "waiting" as const })) }));
  // A wait that ends puts the step back to todo, as the sessions domain's settle does.
  await store.updateTask(thread, (task) => ({ ...task, steps: task.steps.map((each) => ({ ...each, state: "todo" as const })) }));
  assert.equal(taskPaneShows((await store.readTask(thread)) ?? null), true);
});

test("each pane that holds something On you lists is a waiting pane, and an ask of the Build sheet counts on the stage's pane", () => {
  const pull = { repo: "shop", url: "https://github.com/me/shop/pull/1", state: "open", review: "approved", checks: "passing" };
  const works = { working: true, pending: false };
  assert.deepEqual(waitingPanes(taskSchema.parse({ brief, plan, decisions: [question("q1")] }), rests), ["plan"]);
  const questionAndMerge = taskSchema.parse({ brief, plan: approved, steps: [step("done")], decisions: [question("q1")], opened: [pull] });
  assert.deepEqual(waitingPanes(questionAndMerge, rests), ["task", "pulls"]);
  // A merge waits only once the session rests.
  assert.deepEqual(waitingPanes(questionAndMerge, works), ["task"]);
  assert.deepEqual(waitingPanes(taskSchema.parse({ brief, plan: approved, steps: [step("doing")], decisions: [question("q1")] }), rests), ["task"]);
  // A move on the user that is no ask: a card of bb's own in the thread, a landing stopped.
  const doing = taskSchema.parse({ brief, plan: approved, steps: [step("doing")] });
  assert.deepEqual(waitingPanes(doing, { working: false, pending: true }), ["task"]);
  const accepted = { kind: "built", version: 1, status: "approved", body: { outcome: "o", changes: [{ text: "c" }], tryIt: ["t"], visible: false, checks: [] } };
  const stopped = { state: "stopped", tries: 3, detail: "x", at: 1 };
  assert.deepEqual(waitingPanes(taskSchema.parse({ brief, plan: approved, steps: [step("done")], built: accepted, landing: "main", land: stopped }), rests), ["built"]);
  assert.deepEqual(waitingPanes(doing, works), []);
  assert.deepEqual(waitingPanes(null, rests), []);
});

test("the side panel brings forward the terminal of the user's last Go whose command still runs, however long ago they pressed", () => {
  const pressed = (id: string, terminal: string, answeredAt: number, goEnd: number | "closed" | null) => ({ ...go(id), status: "answered", choice: 0, answeredAt, terminal, goEnd });
  assert.equal(runningGoTerminal(null), null);
  assert.equal(runningGoTerminal(taskSchema.parse({ decisions: [go("g1")] })), null, "a Go not pressed has no terminal");
  // Pressed a day ago and still waiting on the user's answer: it still comes forward.
  assert.equal(runningGoTerminal(taskSchema.parse({ decisions: [pressed("g1", "term_old", 1, null)] })), "term_old");
  assert.equal(runningGoTerminal(taskSchema.parse({ decisions: [pressed("g1", "term_old", 1, 0)] })), null, "an ended Go stays where the user left it");
  assert.equal(runningGoTerminal(taskSchema.parse({ decisions: [pressed("g2", "term_new", 2, null), pressed("g1", "term_old", 1, 0)] })), "term_new");
  assert.equal(runningGoTerminal(taskSchema.parse({ decisions: [pressed("g2", "term_new", 2, "closed"), pressed("g1", "term_old", 1, null)] })), "term_old", "a later Go that ended leaves the running one forward");
  assert.equal(runningGoTerminal(taskSchema.parse({ decisions: [pressed("g1", "term_old", 1, null), pressed("g2", "term_new", 2, null)] })), "term_new", "of two running, the last pressed");
});

test("the task page opens each running terminal it has not opened yet, a Go's last, and on a phone only while the panel is open", () => {
  const desk = { compact: false, panelOpen: false };
  const phoneShut = { compact: true, panelOpen: false };
  const phoneOpen = { compact: true, panelOpen: true };
  // A terminal that starts after the page opened is opened on the next read, and one already opened is not opened again.
  assert.deepEqual(terminalsToOpen(["term_a"], new Set(), null, desk), ["term_a"]);
  assert.deepEqual(terminalsToOpen(["term_a", "term_b"], new Set(["term_a"]), null, desk), ["term_b"]);
  // A Go's terminal comes last, so it lands in front, and before bb lists it.
  assert.deepEqual(terminalsToOpen(["term_go", "term_a"], new Set(), "term_go", desk), ["term_a", "term_go"]);
  assert.deepEqual(terminalsToOpen([], new Set(), "term_go", desk), ["term_go"]);
  // A terminal that starts while the Go runs opens behind it: the Go's comes to the front again.
  assert.deepEqual(terminalsToOpen(["term_go", "term_a", "term_b"], new Set(["term_go", "term_a"]), "term_go", desk), ["term_b", "term_go"]);
  assert.deepEqual(terminalsToOpen(["term_go", "term_a"], new Set(["term_go", "term_a"]), "term_go", desk), []);
  // On a phone the panel covers the page: nothing opens until the user opens it.
  assert.deepEqual(terminalsToOpen(["term_a"], new Set(), "term_go", phoneShut), []);
  assert.deepEqual(terminalsToOpen(["term_a"], new Set(), "term_go", phoneOpen), ["term_a", "term_go"]);
});
