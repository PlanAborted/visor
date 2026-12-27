// The task page's address, and the view it opens on (read/page.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { taskSchema } from "../model/index.js";
import { DRAWN } from "./support/host.js";
import { seedTask } from "./support/seeds.js";
import type { ThreadState } from "../read/move.js";
import { openingOf, pageAsks, pageThreadOf, TASK_PAGE_PATH, taskPageHref, threadOfPage, pagePath, partOfPage, changePath, fileOfPage, namesMessage, readsReplaced, viewOf } from "../read/page.js";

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
const seenOf = (given: Given) => new Set(asksOn(given).map((ask) => ask.key));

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

test("a task opens on the plan or the report that waits", () => {
  const planned = asksOn({ brief, plan: plan(1) });
  const done = asksOn({ brief, plan: plan(1, "approved"), steps: [{ title: "Build it", owner: "claude", state: "done" }], built });
  assert.equal(openingOf(planned, new Set())?.opens, "build");
  assert.equal(openingOf(done, new Set())?.opens, "built");
});

test("a task where nothing waits opens where the user left it, and so does a plan the session may be replacing", () => {
  assert.equal(openingOf(asksOn({ brief, plan: plan(1, "approved"), steps: [{ title: "Build it", owner: "claude", state: "doing" }] }, { ...rests, working: true }), new Set()), null);
  assert.equal(openingOf(asksOn({ brief, plan: plan(1) }, { ...rests, working: true }), new Set()), null);
});

test("an ask opens the page once, and a new version of the plan opens it again", () => {
  const seen = seenOf({ brief, plan: plan(1) });
  assert.equal(openingOf(asksOn({ brief, plan: plan(1) }), seen), null);
  assert.equal(openingOf(asksOn({ brief, plan: plan(2) }), seen)?.opens, "build");
});

test("answering one of two questions leaves no new ask, and a third question is one", () => {
  const seen = seenOf({ brief, decisions: [question("format"), question("place")] });
  assert.equal(seen.size, 2);
  assert.equal(openingOf(asksOn({ brief, decisions: [question("place")] }), seen), null);
  assert.equal(openingOf(asksOn({ brief, decisions: [question("place"), question("name")] }), seen)?.opens, "intent");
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

test("a landing that stops opens the page, and a second stop in the same words opens it again", () => {
  const stopped = (at: number) => ({ brief, landing: "main", plan: plan(1, "approved"), steps: [{ title: "Build it", owner: "claude", state: "done" }], built: { ...built, status: "approved" }, land: { state: "stopped", tries: 2, detail: "A check failed.", at } });
  assert.deepEqual(asksOn(stopped(1)).map((ask) => ask.opens), ["land"]);
  assert.equal(openingOf(asksOn(stopped(1)), seenOf(stopped(1))), null);
  assert.notEqual(openingOf(asksOn(stopped(2)), seenOf(stopped(1))), null);
  // One that waits on another task's fix is not the user's.
  assert.deepEqual(asksOn({ ...stopped(1), waits: [{ on: "thr_fix", onName: "Fix the check", until: "lands", reason: "the check", since: 1 }] }), []);
  // A question the user has seen hides no stop.
  const asked = { decisions: [question("q1")] };
  assert.equal(openingOf(asksOn({ ...stopped(1), ...asked }), new Set(["question:q1"]))?.opens, "land");
});

const outgoing = { kind: "outgoing", version: 1, status: "waiting", note: null, body: { channel: "C1", thread: "1.0", to: "the thread", text: "Hi" } };
const doing = { brief, plan: plan(1, "approved"), steps: [{ title: "Build it", owner: "claude", state: "doing" }] };
const paused = { how: "paused", by: "user", why: "x", at: 1 };

test("a drafted message opens its own view, once per version, whatever stage is in hand", () => {
  const message = { key: "outgoing:1", opens: "message", row: "message" };
  assert.deepEqual(asksOn({ ...doing, outgoing }), [message]);
  assert.deepEqual(asksOn({ brief, plan: plan(1), outgoing }).map((ask) => ask.opens), ["build", "message"]);
  assert.equal(openingOf(asksOn({ ...doing, outgoing }), seenOf({ ...doing, outgoing })), null);
  assert.equal(openingOf(asksOn({ ...doing, outgoing: { ...outgoing, version: 2 } }), seenOf({ ...doing, outgoing }))?.opens, "message");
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

test("a closed task and a deferred one open where the user left them, whatever they hold", () => {
  assert.deepEqual(asksOn({ brief, plan: plan(1) }, { ...rests, archived: true }), []);
  assert.deepEqual(asksOn({ brief, plan: plan(1), hold: { ...paused, how: "deferred" } }), []);
});

test("a merge that waits again on a later commit is a new ask", () => {
  const ready = (head: string) => ({ opened: [{ ...pull, head }] });
  assert.equal(openingOf(asksOn(ready("a")), seenOf(ready("a"))), null);
  assert.equal(openingOf(asksOn(ready("b")), seenOf(ready("a")))?.opens, "land");
});

test("a step of the user's own is an ask beside a question, and another step in its place is a new one", () => {
  const yours = (title: string) => ({ brief, plan: plan(1, "approved"), steps: [{ title: "Build it", owner: "claude", state: "done" }, { title, owner: "you", state: "todo" }] });
  assert.equal(openingOf(asksOn({ ...yours("Sign in"), decisions: [question("q1")] }), new Set(["question:q1"]))?.row, "step-1");
  assert.equal(openingOf(asksOn(yours("Sign in")), seenOf(yours("Sign in"))), null);
  assert.equal(openingOf(asksOn(yours("Pay the bill")), seenOf(yours("Sign in")))?.row, "step-1");
});

test("the address of a changed file gives back its repo and its path, whatever its letters", () => {
  const file = { repo: "web", path: "src/[id]/a file #1.ts" };
  const encoded = changePath("thr_1", file).split("/").map(encodeURIComponent).join("/");
  assert.deepEqual(fileOfPage(encoded), file);
  assert.equal(fileOfPage(changePath("thr_1")), null);
  assert.equal(fileOfPage("thr_1/chat/web/a.ts"), null);
});
