// The task page's address, and the view it opens on (read/page.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { taskSchema } from "../model/index.js";
import { DRAWN } from "./support/host.js";
import { partsOf } from "../read/parts.js";
import { SEEDS, seedTask } from "./support/seeds.js";
import { FACT_STATES, NOW, TASK_STATES } from "./support/states.js";
import type { ThreadState } from "../read/move.js";
import { pageAsks, pageThreadOf, TASK_PAGE_PATH, taskPageHref, threadOfPage, pagePath, partOfPage, changePath, fileOfPage, namesMessage, readsReplaced, stageNow, viewOf } from "../read/page.js";

const brief = { problem: "x", build: "x", where: { epic: null, screen: null, before: [], after: [] }, words: [], links: [], version: 1, revision: null, at: 1 };
const planBody = { intent: "x", changesData: false, renames: [], realSystems: [], steps: [{ title: "Build it", owner: "claude" }], risk: { reversible: true, undo: "x", reach: "x" } };
const plan = (version: number, status = "waiting") => ({ kind: "plan", version, status, body: planBody });
const question = (id: string) => ({ id, question: `Which ${id}?`, options: [{ label: "CSV", effect: "x" }, { label: "JSON", effect: "y" }], status: "waiting", askedAt: 1 });
const built = { kind: "built", version: 1, status: "waiting", body: { outcome: "o", changes: [{ text: "c" }], tryIt: ["t"], visible: false, checks: [] } };
const rests: ThreadState = { working: false, pending: false };
type Given = Parameters<typeof taskSchema.parse>[0];
/** What waits on the page of a task of these fields. */
const asksOn = (given: Given, thread: ThreadState = rests) => {
  const task = taskSchema.parse(given);
  return pageAsks(task, thread);
};
const keysOf = (given: Given) => asksOn(given).map((ask) => ask.key);
/** The view a press on a task of these fields opens. */
const opensOn = (given: Given, thread: ThreadState = rests) => stageNow(taskSchema.parse(given), thread);

test("a task page's address names its thread, and reads back to it", () => {
  assert.equal(taskPageHref("thr_abc"), `/plugins/visor/${TASK_PAGE_PATH}/thr_abc`);
  assert.equal(threadOfPage("thr_abc"), "thr_abc");
  assert.equal(threadOfPage("thr%20a/more"), "thr a");
  assert.equal(threadOfPage(""), "");
});

test("bb's route names a thread only on the visor plugin's task page", () => {
  assert.equal(pageThreadOf({ pluginId: "visor", path: TASK_PAGE_PATH, subPath: "thr_abc" }), "thr_abc");
  assert.equal(pageThreadOf({ pluginId: "visor", path: "reviews", subPath: "thr_abc" }), null);
  assert.equal(pageThreadOf({ pluginId: "notes", path: TASK_PAGE_PATH, subPath: "thr_abc" }), null);
  assert.equal(pageThreadOf({ pluginId: "visor", path: TASK_PAGE_PATH, subPath: "" }), null);
  assert.equal(pageThreadOf(null), null);
});

test("a thread view opens at a message from a message link or from bb's search, and from nothing else", () => {
  assert.equal(namesMessage("#msg=42", null), true);
  assert.equal(namesMessage("", { usr: { searchMessageSeq: 42, searchThreadId: "thr_abc" }, key: "k", idx: 3 }), true);
  for (const hash of ["", "#notes", "#msg=", "#msg=abc"]) assert.equal(namesMessage(hash, null), false);
  assert.equal(namesMessage("", { usr: null, key: "k", idx: 3 }), false);
});

test("a change made from research keeps the research's answer to read, and an answer task has its own", () => {
  const replaced = seedTask("x-answer-replaced").replaced;
  assert.ok(replaced);
  assert.equal(readsReplaced({ kind: "change", replaced }), true);
  assert.equal(readsReplaced({ kind: "answer", replaced }), false);
  assert.equal(readsReplaced({ kind: "change", replaced: null }), false);
});

test("the page shows the stage kept for a task while the task has it, else the stage in hand", () => {
  const stages = ["intent", "build", "built", "land"] as const;
  assert.equal(viewOf(null, stages, "build"), "build");
  assert.equal(viewOf("intent", stages, "build"), "intent");
  // A drafted message that went, or a value the page never wrote, falls back.
  assert.equal(viewOf("message", stages, "build"), "build");
  assert.equal(viewOf("junk", stages, "build"), "build");
});

test("the address names the part of the page it shows", () => {
  assert.equal(partOfPage("thr_1"), null);
  assert.equal(partOfPage("thr_1/chat"), "chat");
  assert.equal(partOfPage("thr_1/about"), "about");
  assert.equal(partOfPage("thr_1/change/web/src/a.ts"), "change");
  assert.equal(partOfPage("thr_1/junk"), null);
  assert.equal(threadOfPage(pagePath("thr_1", "chat")), "thr_1");
});

/** The view each state's press opens: the stage its row speaks of. */
const OPENS: Record<string, string[]> = {
  intent: [
    "saved for later, never begun", "ask: an interview question", "ask: the intent written back", "the intent written back, the session works",
    "brainstorm: round one is drawn", "brainstorm: the session rests before round one", "ask: a round of a brainstorm", "a round of a brainstorm waits, the session works",
    "brainstorm: the next round is drawn", "brainstorm: the session rests before the next round", "ask: the draft of a brainstorm, alone",
    "interview: the next question is prepared", "interview: the session stopped",
  ],
  built: [
    "deferred, the session still works", "deferred", "a card of bb's own waits in the chat", "ask: the report, lands by pull request", "ask: the report, lands on main",
    "a report waits, the session works", "the check of a report runs", "the check refused the report, the session rests", "every step done, no report",
  ],
  answer: ["ask: an answer", "the answer is agreed", "the answer is not written"],
  land: [
    "thread closed, never landed", "thread closed, landed", "ask: one pull request draft", "ask: a reply to post", "ask: a merge",
    "on main: waits for Claude to rest", "on main: behind another task", "on main: the check runs", "on main: blocked, the session at work", "on main: blocked, the session rests",
    "on main: stopped", "on main: stopped, waits on a fix", "on main: landed",
    "PR: the plugin pushes", "PR: checks fail", "PR: conflict", "PR: a review comment", "PR: changes asked", "PR: failed checks wait on someone outside", "PR: a branch rule blocks it",
    "PR: checks run", "PR: the review waits", "PR: no review asked", "PR: closed without a merge", "PR: merged",
    "accepted, no repo changed", "accepted, no way to land named", "accepted, no draft yet",
  ],
  // The plan and the steps are both the Build stage's; each fact beside the stages is told on a task at work on its step.
  build: [
    "bb could not set up the workspace", "ask: one question", "ask: two questions", "ask: a command", "ask: the plan", "held by the user", "held by the chief",
    "mechanic task, not finished", "mechanic task, stopped short", "mechanic task, finished",
    "the plan was withdrawn, the session works", "the plan was withdrawn, the session rests", "the plan was sent back, the session works", "the plan was sent back, the session rests",
    "the intent is found, no step yet, at rest", "the intent is found, no step yet, at work", "a tier above light with no plan in force",
    "at work on step 1", "a background command runs after the turn", "the run waits for a slot", "the session told the plugin what it waits on", "the plugin reads tickets for it",
    "a stored step waited on your word", "the next step waits on someone, linked", "the next step waits on someone, no link", "the next step waits for a time",
    "the next step is yours", "the next step is in doing, the session rests", "the next step is to start", "the report was sent back, at rest",
    ...FACT_STATES.filter(({ task }) => task).map(({ name }) => name),
  ],
};

test("a press on a task opens where its work stands, in every state the model lists", () => {
  const states = [...TASK_STATES, ...FACT_STATES].filter(({ task }) => task);
  const opened = Object.fromEntries(states.map(({ name, task, thread }) => [name, stageNow(task!, thread)]));
  assert.deepEqual(opened, Object.fromEntries(states.map(({ name }) => [name, Object.keys(OPENS).find((stage) => OPENS[stage]!.includes(name))])));
});

test("a press opens the stage that says the task's row, in every state and every sample of the gallery", () => {
  const samples = Object.entries(SEEDS).map(([name, { working = false, archive = false }]) => ({ name, task: seedTask(name), thread: { working, pending: false, archived: archive } }));
  for (const { name, task, thread } of [...TASK_STATES, ...FACT_STATES, ...samples]) {
    if (!task) continue;
    const opens = stageNow(task, thread);
    const parts = partsOf(task, thread, NOW);
    const inHand = parts.find((part) => part.mark === "stop") ?? parts.find((part) => !["past", "todo"].includes(part.mark)) ?? parts.filter((part) => part.mark === "past").at(-1);
    // A drafted message has a view of its own, which its stage lists under it.
    if (opens === "message") assert.equal(pageAsks(task, thread)[0]?.opens, "message", name);
    else assert.equal(opens, inHand?.opens, name);
  }
});

test("a task opens on the plan or the report that waits, and on the stage at work where nothing does", () => {
  const steps = (state: string) => [{ title: "Build it", owner: "claude", state }];
  assert.equal(opensOn({ brief, plan: plan(1) }), "build");
  assert.equal(opensOn({ brief, plan: plan(1, "approved"), steps: steps("done"), built }), "built");
  assert.equal(opensOn({ brief, plan: plan(1, "approved"), steps: steps("doing") }, { ...rests, working: true }), "build");
});

test("the first thing that waits on the user leads, and a card of bb's own keeps the stage in hand", () => {
  assert.equal(opensOn({ brief, plan: plan(1), outgoing }), "build");
  assert.equal(opensOn({ ...doing, outgoing }), "message");
  assert.equal(opensOn({ ...doing, outgoing }, { working: false, pending: true }), "build");
});

test("a new version of the plan is a new ask, and so is a third question", () => {
  assert.notDeepEqual(keysOf({ brief, plan: plan(2) }), keysOf({ brief, plan: plan(1) }));
  const before = keysOf({ brief, decisions: [question("format"), question("place")] });
  assert.equal(before.length, 2);
  assert.deepEqual(keysOf({ brief, decisions: [question("place"), question("name")] }).filter((key) => !before.includes(key)), ["question:name"]);
});

const pull = { repo: "shop", url: "https://github.com/me/shop/pull/1", state: "open", review: "approved", checks: "passing", head: "a" };
const draft = { repo: "shop", title: "feat: export", why: "x", changes: ["x"], ...DRAWN, risk: planBody.risk };
const reply = { thread: "t1", where: "a.ts:1", comment: "x", reply: "Done." };
const waits = { version: 1, status: "waiting" };
const answerBody = { answer: "Yes.", findings: [{ text: "x", source: "y" }], read: ["z"] };
const format = { id: "format", question: "Which format?", take: "CSV." };
const command = { ...question("g1"), command: "npm run migrate" };

test("each kind of ask is named once, and opens the view and the row it is decided in", () => {
  const replies = { kind: "replies", ...waits, body: { repo: "shop", replies: [reply] } };
  const cases: [string, Given, [string, string, string]][] = [
    ["a question", { brief, decisions: [question("q1")] }, ["question:q1", "intent", "intent"]],
    ["a command", { brief, decisions: [command] }, ["question:g1", "intent", "intent"]],
    ["the interview", { interview: { ask: "Add an export", branches: [format] } }, ["move:Answer: Which format?@0", "intent", "intent"]],
    ["the intent written back", { interview: { ask: "Add an export", statedAt: 1, understanding: { purpose: "p", done: ["d"] }, branches: [{ ...format, state: "answered", answer: "CSV." }] } }, ["move:Agree or correct the intent@1", "intent", "intent"]],
    ["a plan", { brief, plan: plan(1) }, ["plan:1", "build", "build"]],
    ["a report", { brief, plan: plan(1, "approved"), built }, ["built:1", "built", "built"]],
    ["an answer", { kind: "answer", answer: { kind: "answer", ...waits, body: answerBody } }, ["answer:1", "answer", "answer"]],
    ["a pull request draft", { pulls: { kind: "pulls", ...waits, body: { pulls: [draft] } } }, ["pulls:1", "land", "land"]],
    ["replies", { opened: [{ ...pull, review: "none" }], replies }, ["replies:1", "land", `pull-${pull.url}`]],
    ["a merge", { opened: [pull] }, [`move:Merge shop@${pull.url}@a`, "land", `pull-${pull.url}`]],
  ];
  for (const [what, given, [key, opens, row]] of cases) assert.deepEqual(asksOn(given), [{ key, opens, row }], what);
});

test("a question and a command are each named once, and a merge beside running checks still opens Land", () => {
  assert.deepEqual(asksOn({ brief, decisions: [question("q1"), command] }).map((ask) => ask.key), ["question:q1", "question:g1"]);
  const running = { ...pull, repo: "api", url: "https://github.com/me/api/pull/2", review: "none", checks: "running" };
  assert.deepEqual(asksOn({ opened: [running, pull] }).map((ask) => [ask.opens, ask.row]), [["land", "land"]]);
});

test("a landing that stops is an ask, and a second stop in the same words is a new one", () => {
  const stopped = (at: number) => ({ brief, landing: "main", plan: plan(1, "approved"), steps: [{ title: "Build it", owner: "claude", state: "done" }], built: { ...built, status: "approved" }, land: { state: "stopped", tries: 2, detail: "A check failed.", at } });
  assert.deepEqual(asksOn(stopped(1)).map((ask) => ask.opens), ["land"]);
  assert.notDeepEqual(keysOf(stopped(2)), keysOf(stopped(1)));
  // One that waits on another task's fix is not the user's.
  assert.deepEqual(asksOn({ ...stopped(1), waits: [{ on: "thr_fix", onName: "Fix the check", until: "lands", reason: "the check", since: 1 }] }), []);
  // A question hides no stop.
  assert.deepEqual(asksOn({ ...stopped(1), decisions: [question("q1")] }).map((ask) => ask.opens), ["build", "land"]);
});

const outgoing = { kind: "outgoing", version: 1, status: "waiting", note: null, body: { channel: "C1", thread: "1.0", to: "the thread", text: "Hi" } };
const doing = { brief, plan: plan(1, "approved"), steps: [{ title: "Build it", owner: "claude", state: "doing" }] };
const paused = { how: "paused", by: "user", why: "x", at: 1 };

test("a drafted message opens its own view, named by its version, whatever stage is in hand", () => {
  const message = { key: "outgoing:1", opens: "message", row: "message" };
  assert.deepEqual(asksOn({ ...doing, outgoing }), [message]);
  assert.deepEqual(asksOn({ brief, plan: plan(1), outgoing }).map((ask) => ask.opens), ["build", "message"]);
  assert.deepEqual(asksOn({ ...doing, outgoing: { ...outgoing, version: 2 } }), [{ ...message, key: "outgoing:2" }]);
});

test("what is decided in the chat opens no view: a pause, bb's own card", () => {
  assert.deepEqual(asksOn({ ...doing, hold: paused }), []);
  assert.deepEqual(asksOn(doing, { working: false, pending: true }), []);
});

test("a message, a pause or bb's card beside an ask neither hides it nor renames it", () => {
  const yourStep = { brief, plan: plan(1, "approved"), steps: [{ title: "Sign in", owner: "you", state: "todo" }] };
  for (const given of [{ brief, plan: plan(1) }, yourStep]) {
    const alone = asksOn(given);
    assert.equal(alone.length, 1);
    assert.deepEqual(asksOn({ ...given, outgoing }).filter((ask) => ask.opens !== "message"), alone);
    assert.deepEqual(asksOn({ ...given, hold: paused }), alone);
    assert.deepEqual(asksOn(given, { working: false, pending: true }), alone);
  }
});

test("a closed task and a deferred one ask nothing, whatever they hold", () => {
  assert.deepEqual(asksOn({ brief, plan: plan(1) }, { ...rests, archived: true }), []);
  assert.deepEqual(asksOn({ brief, plan: plan(1), hold: { ...paused, how: "deferred" } }), []);
});

test("a merge that waits again on a later commit is a new ask", () => {
  const ready = (head: string) => ({ opened: [{ ...pull, head }] });
  assert.notDeepEqual(keysOf(ready("b")), keysOf(ready("a")));
});

test("a step of the user's own is an ask beside a question, and another step in its place is a new one", () => {
  const yours = (title: string) => ({ brief, plan: plan(1, "approved"), steps: [{ title: "Build it", owner: "claude", state: "done" }, { title, owner: "you", state: "todo" }] });
  assert.equal(asksOn({ ...yours("Sign in"), decisions: [question("q1")] })[1]?.row, "step-1");
  assert.notDeepEqual(keysOf(yours("Pay the bill")), keysOf(yours("Sign in")));
});

test("the address of a changed file gives back its repo and its path, whatever its letters", () => {
  const file = { repo: "web", path: "src/[id]/a file #1.ts" };
  const encoded = changePath("thr_1", file).split("/").map(encodeURIComponent).join("/");
  assert.deepEqual(fileOfPage(encoded), file);
  assert.equal(fileOfPage(changePath("thr_1")), null);
  assert.equal(fileOfPage("thr_1/chat/web/a.ts"), null);
});
