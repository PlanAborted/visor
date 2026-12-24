// What is on the user: a step that waits on their word is theirs, a step that
// waits on anyone else is not. visor_step runs in the real plugin, on a bb
// stand-in that keeps the store and the tools and answers anything else.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { taskSchema, type ChiefState, type Task } from "../model/index.js";
import { CORRECT_MOVE } from "../read/asks.js";
import { alreadySent, ASKS, HELD, homeOf, itemOf, LANDING_UNSET, moveOf, retold, timedText, waitingPanes, whoseStage } from "../read/move.js";
import { stageShownOf } from "../read/stage.js";
import { draftsEffect, draftsPress } from "../read/asks.js";
import { askOf, byTask, CHIEF_DECIDES, CHIEF_STEERS, sidebarLineOf, chiefSendsOn, chiefSteers, chiefTakes, placeIn, queueOf, SENT_ON, shownMoveOf, type QueueRow } from "../read/queue.js";
import { isAside, sidebarGroupsOf } from "../read/sidebar.js";
import plugin from "../server.js";
import { askNaming } from "./support/host.js";

const idle = { working: false, pending: false };
const THREAD = "thr_task";

const waitingOn = (onUser: boolean | null, note: string | null = "whether to start the orbit task") =>
  taskSchema.parse({
    steps: [
      { title: "Plan the move", owner: "claude", state: "done", proof: "seen" },
      { title: "Land a orbit branch", owner: "claude", state: "waiting", note, onUser, since: 1_000 },
    ],
  });

test("a step that waits on the user's word is the user's to do: tell the chief", () => {
  const move = moveOf(waitingOn(true), idle);
  assert.deepEqual([move.group, move.ask, move.text], ["needs-you", "do", "Tell the chief the word step 2 waits on"]);
});

test("a step that waits on anyone else is not on the user, and says on whom and since when", () => {
  const move = moveOf(waitingOn(false, "Stefan"), idle);
  assert.deepEqual([move.group, move.text, move.since], ["waiting", "Waits on Stefan", 1_000]);
  // A step with no note, or a blank one, waits on someone else.
  assert.equal(moveOf(waitingOn(false, null), idle).text, "Waits on someone else");
  assert.equal(moveOf(waitingOn(false, "  "), idle).text, "Waits on someone else");
  // A note that starts with the words itself says them once.
  assert.equal(moveOf(waitingOn(false, "Waits on Marie."), idle).text, "Waits on Marie");
  // A long note stored before notes were held short says only who: the keys it names, else its first clause, else its first words.
  const shop = "Waits on SHOP-3026 and SHOP-3027 reaching production, then the first revamp purchase through POST /bakery/purchase.";
  assert.equal(moveOf(waitingOn(false, shop), idle).text, "Waits on SHOP-3026 +1");
  assert.equal(moveOf(waitingOn(false, "Waits on Marie for the reviewed French copy."), idle).text, "Waits on Marie");
  assert.equal(moveOf(waitingOn(false, "the partner's security team signing off the new key rotation"), idle).text, "Waits on partner's…");
  // A step linked to another thread names it by that thread's task keys or title, not by the note's prose.
  const linked = taskSchema.parse({ steps: [{ title: "A", owner: "claude", state: "done", proof: "p" }, { title: "B", owner: "claude", state: "waiting", note: "its fix on main, then a rerun", onUser: false, waitsOn: "thr_other", waitsOnName: "SHOP-3026" }] });
  assert.equal(moveOf(linked, idle).text, "Waits on SHOP-3026");
  // A step stored before onUser existed reads as waiting on others: every such step in the live store did.
  assert.equal(moveOf(waitingOn(null, "AWS"), idle).group, "waiting");
});

test("a step of the user's is theirs to do until it waits on someone else", () => {
  const step = { title: "Run the bootstrap on prod", owner: "you" };
  const todo = moveOf(taskSchema.parse({ steps: [step] }), idle);
  assert.deepEqual([todo.group, todo.ask, todo.text], ["needs-you", "do", "Do your step 1"]);
  const blocked = moveOf(taskSchema.parse({ steps: [{ ...step, state: "waiting", note: "prod's deploy", onUser: false }] }), idle);
  assert.deepEqual([blocked.group, blocked.text], ["waiting", "Waits on prod's deploy"]);
});

const built = (version = 1) =>
  taskSchema.parse({
    built: { kind: "built", version, status: "waiting", body: { outcome: "o", changes: [{ text: "c" }], tryIt: ["t"], visible: false, checks: [{ command: "x", passed: true, saw: "y" }] } },
  });
const question = (reversible: boolean) =>
  taskSchema.parse({
    decisions: [{ id: "q1", question: "Which copy?", options: [{ label: "A", effect: "a" }, { label: "B", effect: "b" }], reversible, status: "waiting", askedAt: 1 }],
  });
const yourStep = () => taskSchema.parse({ steps: [{ title: "Run the report once on the other laptop", owner: "you" }] });
/** A row of a personal task: the store reads its project's work flag as false. */
const row = (id: string, task: Task): QueueRow => ({
  thread: { id, parentThreadId: "thr_chief", hasPendingInteraction: false, status: "idle" },
  task: { ...task, work: false },
  move: moveOf(task, idle),
});
const chief: ChiefState = { threadId: "thr_chief", brought: [], carry: [], sent: {}, automatic: false, crunch: [] };

test("a decision names its press, and asks a decide", () => {
  const move = moveOf(built(), idle);
  assert.deepEqual([move.ask, move.text], ["decide", "Accept or send back what was built"]);
  assert.equal(moveOf({ ...built(), landing: "main" }, idle).text, "Accept and merge, or send back what was built");
  // moveOf reads only an artifact's status and how many drafts or replies it holds.
  const waits = (artifact: Record<string, unknown>) => ({ ...taskSchema.parse({}), ...artifact }) as unknown as Task;
  const plan = waits({ plan: { status: "waiting", body: { steps: [] } } });
  const pulls = waits({ pulls: { status: "waiting", left: [], body: { pulls: [{}, {}] } } });
  const replies = waits({ replies: { status: "waiting", body: { replies: [{}] } } });
  const decisions = [moveOf(plan, idle), moveOf(pulls, idle), moveOf(replies, idle), moveOf(undefined, { ...idle, pending: true })];
  assert.deepEqual(
    decisions.map((each) => [each.ask, each.text]),
    [
      ["decide", "Approve or send back the plan"],
      ["decide", "Open or send back 2 PR drafts"],
      ["decide", "Post or send back the reply"],
      ["decide", "Answer the card in the thread"],
    ],
  );
  assert.equal(moveOf(yourStep(), idle).ask, "do");
  assert.equal(moveOf(waitingOn(true), idle).ask, "do");
  assert.equal(moveOf(waitingOn(false), idle).ask, null);
});

test("On you holds decisions first, then the user's acts, a word for the chief among them", () => {
  const rows = [
    row("thr_step", yourStep()),
    row("thr_word", waitingOn(true)),
    row("thr_may", question(true)),
    row("thr_built", built()),
    row("thr_stefan", waitingOn(false, "Stefan")),
  ];
  const order = queueOf(rows, chief).map((each) => each.thread.id);
  // A question the chief may still answer comes last of the decisions. A task that waits on Stefan is not on the user.
  assert.deepEqual(order, ["thr_built", "thr_may", "thr_step", "thr_word"]);
  // On you groups what it holds as Decide, Answer and Do: no word for the chief forms a group of its own.
  assert.deepEqual([...ASKS], ["decide", "answer", "do"]);
});

const go = (id: string, question: string) => ({
  id,
  question,
  options: [{ label: "Go", effect: "Runs." }, { label: "No", effect: "Not." }],
  reversible: false,
  status: "waiting",
  askedAt: 1,
  command: `cd '/tmp' || exit 1\n${id}`,
});

test("each Go waits in On you as its own item, after the task's question and before anything else it asks", () => {
  const twoGos = taskSchema.parse({ decisions: [go("g1", "Move SHOP-1 to Blocked"), go("g2", "Post the comment on SHOP-1")] });
  const queue = queueOf([row("thr_gos", twoGos)], chief);
  assert.deepEqual(
    queue.map((each) => [each.item.key, each.move.text, each.may, askOf(each)]),
    [
      ["question:g1", "Go or no: Move SHOP-1 to Blocked", "bring", "decide"],
      ["question:g2", "Go or no: Post the comment on SHOP-1", "bring", "decide"],
    ],
  );
  // Each item carries the whole task, for the panes it opens.
  assert.equal(queue[0]?.task?.decisions.length, 2);
  // A question of the task's own is one more item, before each Go: its answer may change what the Go is for.
  const withQuestion = taskSchema.parse({ decisions: [go("g1", "Move SHOP-1 to Blocked"), ...question(true).decisions, go("g2", "Post the comment")] });
  assert.deepEqual(
    queueOf([row("thr_mixed", withQuestion)], chief).map((each) => each.item.key),
    ["question:q1", "question:g1", "question:g2"],
  );
  // A plan waiting behind a Go is its own item too.
  const withPlan = { ...taskSchema.parse({ decisions: [go("g1", "Move SHOP-1 to Blocked")] }), plan: { status: "waiting", version: 2, body: { steps: [] } } } as unknown as Task;
  assert.deepEqual(queueOf([row("thr_plan", withPlan)], chief).map((each) => each.item.key), ["question:g1", "plan:2"]);
  // Before the first step a Go is taken on the pane of the task's stage, as the Build tab is not there yet.
  assert.deepEqual(queue.map((each) => each.move.tab), ["intent", "intent"]);
  assert.deepEqual(queueOf([row("thr_plan", withPlan)], chief).map((each) => each.move.tab), ["plan", "plan"]);
});

test("an open, a post and a merge each wait in On you as their own item, and a question holds the open and comes first", () => {
  const waits = (artifact: Record<string, unknown>) => ({ ...taskSchema.parse({ decisions: [go("g1", "Move SHOP-1 to Blocked"), ...question(true).decisions] }), ...artifact }) as unknown as Task;
  const both = waits({ pulls: { status: "waiting", version: 3, left: [], body: { pulls: [{}] } }, replies: { status: "waiting", version: 2, body: { replies: [{}, {}] } } });
  const queue = queueOf([row("thr_acts", both)], chief);
  assert.deepEqual(
    queue.map((each) => [each.item.key, each.move.text, each.move.tab, each.may]),
    [
      ["question:q1", "Decide: Which copy?", "task", "decide"],
      ["question:g1", "Go or no: Move SHOP-1 to Blocked", "task", "bring"],
      ["replies:2", "Post or send back 2 replies", "pulls", "bring"],
    ],
  );
  // With the question answered, the open waits as its own item again.
  assert.deepEqual(
    queueOf([row("thr_acts", { ...both, decisions: both.decisions.filter((each) => each.command !== null) })], chief).map((each) => [each.item.key, each.move.text]),
    [["question:g1", "Go or no: Move SHOP-1 to Blocked"], ["pulls:3", "Open or send back the PR draft"], ["replies:2", "Post or send back 2 replies"]],
  );
  // The question ranks as it did among other tasks: one the chief may still answer comes last, and its task's acts with it.
  assert.deepEqual(queueOf([row("thr_acts", both), row("thr_built", built())], chief).map((each) => each.thread.id), ["thr_built", "thr_acts", "thr_acts", "thr_acts"]);
  // Once the chief brought it, it leads with its acts behind it, whenever each was brought.
  const broughtBoth = { ...chief, brought: [{ threadId: "thr_acts", item: "question:g1", guess: null, why: "Yours", at: 1 }, { threadId: "thr_acts", item: "question:q1", guess: null, why: "Yours", at: 2 }] };
  assert.deepEqual(queueOf([row("thr_built", built()), row("thr_acts", both)], broughtBoth).map((each) => each.item.key).slice(0, 2), ["question:q1", "question:g1"]);
  // What is left after the acts is read without them: the interview's question behind an open is its own item, never the open again.
  const branch = { id: "who", question: "Who exports?", take: "Staff.", state: "open", answer: null, dependsOn: [], at: 1 };
  const openAndAsk = { ...taskSchema.parse({ interview: { ask: "Export", branches: [branch], changedAt: 1 } }), pulls: { status: "waiting", version: 3, left: [], body: { pulls: [{}] } } } as unknown as Task;
  assert.deepEqual(queueOf([row("thr_open_ask", openAndAsk)], chief).map((each) => each.item.key), ["pulls:3", "move:Answer: Who exports?@1"]);
  // A merge splits off when it is the move itself, and keeps its place among what is to do.
  const approved = taskSchema.parse({ opened: [{ repo: "kit", url: "u", number: 1, state: "open", checks: "passing", review: "approved", comments: [] }] });
  const merge = queueOf([row("thr_merge", approved)], chief);
  assert.deepEqual(merge.map((each) => [each.item.key, askOf(each), each.may]), [["move:Merge kit", "do", "bring"]]);
  // A fix to push is the plugin's: no item waits on anyone for it.
  const pushed = taskSchema.parse({ opened: [{ repo: "kit", url: "u", number: 1, state: "open", checks: "passing", review: "waiting", comments: [], push: { from: "a1", to: "b2", forced: false } }] });
  assert.deepEqual(queueOf([row("thr_push", pushed)], chief), []);
});

test("the sidebar lists a task once, naming everything that waits on it, in the group of its first item", () => {
  const all = {
    ...taskSchema.parse({ decisions: [go("g1", "Move SHOP-1 to Blocked"), ...question(true).decisions, go("g2", "Post the comment")] }),
    pulls: { status: "waiting", version: 3, left: [], body: { pulls: [{}, {}] } },
    replies: { status: "waiting", version: 2, body: { replies: [{}] } },
  } as unknown as Task;
  const queue = queueOf([row("thr_all", all), row("thr_built", built())], chief);
  // The chief pane keeps a card per item.
  assert.equal(queue.length, 5);
  assert.deepEqual(
    byTask(queue).map((each) => [each.thread.id, askOf(each), each.item.key, each.move.tab, each.move.text]),
    [
      ["thr_built", "decide", "built:1", "built", "Accept the work"],
      ["thr_all", "decide", "question:q1", "task", "Decide 1 question +3"],
    ],
  );
  // A Go and a question: the question leads, and the Go is counted.
  const goAndQuestion = taskSchema.parse({ decisions: [go("g1", "Move SHOP-1 to Blocked"), ...question(true).decisions] });
  assert.deepEqual(byTask(queueOf([row("thr_two", goAndQuestion)], chief)).map((each) => each.move.text), ["Decide 1 question +1"]);
  // An open leads with its own move, and the interview's question behind it is counted.
  const branch = { id: "who", question: "Who exports?", take: "Staff.", state: "open", answer: null, dependsOn: [], at: 1 };
  const openAndAsk = { ...taskSchema.parse({ interview: { ask: "Export", branches: [branch], changedAt: 1 } }), pulls: { status: "waiting", version: 3, left: [], body: { pulls: [{}] } } } as unknown as Task;
  assert.deepEqual(byTask(queueOf([row("thr_open_ask", openAndAsk)], chief)).map((each) => each.move.text), ["Open the PR draft +1"]);
});

test("a row's head says its first item's act in a few words, and the tail counts only the rest", () => {
  const text = (task: Task, on = chief) => byTask(queueOf([row("thr_t", task)], on)).map((each) => each.move.text);
  const bring = (item: string) => ({ ...chief, brought: [{ threadId: "thr_t", item, guess: null, why: "Yours", at: 1 }] });
  // An open names every draft it holds, and the post's replies are counted after it.
  const acts = { ...taskSchema.parse({}), pulls: { status: "waiting", version: 3, left: [], body: { pulls: [{}, {}] } }, replies: { status: "waiting", version: 2, body: { replies: [{}, {}] } } } as unknown as Task;
  assert.deepEqual(text(acts), ["Open 2 PR drafts +2"]);
  const corrects = { ...acts, replies: { status: "waiting", version: 2, body: { replies: [] } } } as unknown as Task;
  assert.deepEqual(text(corrects), ["Open 2 PR drafts +1"], "a post of a correction alone still counts");
  // A brought question that leads counts every question the task holds, and the Go after it as one more.
  const questions = taskSchema.parse({ decisions: [go("g1", "Move SHOP-1 to Blocked"), ...question(true).decisions, { ...question(true).decisions[0]!, id: "q2" }] });
  const queue = queueOf([row("thr_t", questions)], chief);
  const asked = queue.find((each) => each.kind === "question")!.item.key;
  assert.deepEqual(text(questions, bring(asked)), ["Decide 2 questions +1"]);
  // The interview's question counts as a question behind a Go.
  const branch = { id: "who", question: "Who exports?", take: "Staff.", state: "open", answer: null, dependsOn: [], at: 1 };
  const interviewAndGo = taskSchema.parse({ interview: { ask: "Export", branches: [branch], changedAt: 1 }, decisions: [go("g1", "Move SHOP-1 to Blocked")] });
  assert.deepEqual(text(interviewAndGo), ["Go or no on 1 command +1"]);
  // The intent written back behind a Go is counted as one more.
  const answered = { ...branch, state: "answered", answer: "Staff." };
  const stated = taskSchema.parse({
    interview: { ask: "Export", branches: [answered], understanding: { purpose: "Staff export.", done: ["A CSV downloads."] }, statedAt: 5, changedAt: 2 },
    decisions: [go("g1", "Move SHOP-1 to Blocked")],
  });
  assert.deepEqual(text(stated), ["Go or no on 1 command +1"]);
});

test("the sidebar's line says a question's act in a few words, and the pane's item keeps the whole question", () => {
  const one = (task: Task) => queueOf([row("thr_t", task)], chief);
  const branch = { id: "who", question: "Who exports the price list for the lobby?", take: "Staff.", state: "open", answer: null, dependsOn: [], at: 1 };
  const cases: [Task, string, string][] = [
    [taskSchema.parse({ interview: { ask: "Export", branches: [branch], changedAt: 1 } }), "Answer 1 question", "Answer: Who exports the price list for the lobby?"],
    [question(true), "Decide 1 question", "Decide: Which copy?"],
    [taskSchema.parse({ decisions: [go("g1", "Move SHOP-1 to Blocked")] }), "Go or no on 1 command", "Go or no: Move SHOP-1 to Blocked"],
  ];
  for (const [task, line, whole] of cases) {
    assert.deepEqual(byTask(one(task)).map((each) => [each.move.text, each.counted]), [[line, true]]);
    // The item the chief's pane and the task's pane read still holds the question's whole text.
    assert.deepEqual(one(task).map((each) => each.move.text), [whole]);
  }
  // The intent written back is the interview's too, and keeps its own words: it asks no question.
  const stated = taskSchema.parse({
    interview: { ask: "Export", branches: [{ ...branch, state: "answered", answer: "Staff." }], understanding: { purpose: "Staff export.", done: ["A CSV downloads."] }, statedAt: 5, changedAt: 2 },
  });
  assert.deepEqual(byTask(one(stated)).map((each) => [each.move.text, each.counted]), [["Agree the intent", false]]);
});

test("the sidebar says each long move of the user's as a verb and its object, and a short one as it is", () => {
  const lines: [string, string][] = [
    [LANDING_UNSET, "Set how it lands"],
    [HELD, "Resume the task"],
    ["Accept and merge, or send back what was built", "Accept and merge the work"],
    ["Open or send back 3 PR drafts", "Open 3 PR drafts"],
    ["Update the pull request, or send back the draft", "Update the PR"],
    ["Update 2 pull requests, or send back the drafts", "Update 2 PRs"],
    ["Open 1 and update 2 pull requests, or send back the drafts", "Open 1, update 2 PRs"],
    ["Post or send back 2 replies", "Post 2 replies"],
    [CORRECT_MOVE, "Correct the PR description"],
    ["Fix the checks on staff-app", "Fix the checks"],
    ["Rebase shop on main", "Rebase the branch"],
    ["Answer 1 review comment on kit", "Answer 1 comment"],
    ["Answer 3 review comments on kit", "Answer 3 comments"],
    ["Tell the chief the word step 4 waits on", "Unblock step 4"],
    ["Do your step 6", "Do your step 6"],
  ];
  assert.deepEqual(lines.map(([full]) => sidebarLineOf(full)), lines.map(([, line]) => line));
});

test("the drafts' ask and its press say what they do: open, update with a new draft, or both", () => {
  const draft = (repo: string) => ({ repo, title: "feat: export", why: "x", changes: ["x"], risk: { reversible: true, undo: "x", reach: "x" } });
  const pull = (repo: string, state = "open") => ({ repo, url: `https://github.com/me/${repo}/pull/1`, number: 1, state, checks: "running", draftVersion: 1 });
  const task = (repos: string[], opened: object[]) => taskSchema.parse({ landing: "pull-request", opened, pulls: { kind: "pulls", version: 2, status: "waiting", body: { pulls: repos.map(draft) } } });
  const cases: [Task, string, string, string][] = [
    [task(["api"], []), "Open the pull request", "Open or send back the PR draft", "Open the PR draft"],
    [task(["api"], [pull("api")]), "Update the pull request", "Update the pull request, or send back the draft", "Update the PR"],
    [task(["api", "web"], [pull("api"), pull("web")]), "Update 2 pull requests", "Update 2 pull requests, or send back the drafts", "Update 2 PRs"],
    [task(["api", "web"], [pull("api")]), "Open 1 and update 1 pull request", "Open 1 and update 1 pull request, or send back the drafts", "Open 1, update 1 PR"],
  ];
  for (const [each, press, ask, line] of cases) {
    const [item] = queueOf([row("thr_t", each)], chief);
    // The words under what it opens on name each other write on GitHub, and only those.
    const effect = draftsEffect(each, " Moves it.");
    assert.deepEqual([/Writes the new .*what others added there/.test(effect), / Moves it\./.test(effect)], [/pdate/.test(press), press.startsWith("Open")], effect);
    assert.deepEqual([draftsPress(each), item?.kind, item?.move.text, sidebarLineOf(item?.move.text ?? "")], [press, "open", ask, line]);
  }
});

test("a task that waits on anyone else, a thread or the checks is not in On you", () => {
  const checks = taskSchema.parse({ opened: [{ repo: "visor", url: "u", number: 1, state: "open", checks: "running", review: "none", comments: [] }] });
  const rows = [row("thr_stefan", waitingOn(false, "Stefan")), row("thr_old", waitingOn(null, "AWS")), row("thr_checks", checks)];
  assert.deepEqual(rows.map((each) => each.move.group), ["waiting", "waiting", "waiting"]);
  assert.deepEqual(queueOf(rows, chief), []);
});

test("what the chief brought comes first within its own kind, never before a decision", () => {
  const brought = { ...chief, brought: [{ threadId: "thr_step", item: "move:Do your step 1", guess: null, why: "Yours", at: 1 }] };
  const order = queueOf([row("thr_other", yourStep()), row("thr_step", yourStep()), row("thr_built", built())], brought).map((each) => each.thread.id);
  assert.deepEqual(order, ["thr_built", "thr_step", "thr_other"]);
});

test("the chief's pane and the sidebar hold one queue: every open task, a helper's included, ranked", () => {
  const helper = { ...row("thr_helper", yourStep()), thread: { id: "thr_helper", parentThreadId: "thr_step", hasPendingInteraction: false, status: "idle" } };
  const closed = { ...row("thr_closed", built()), move: moveOf(built(), { ...idle, archived: true }) };
  // In the order bb lists the threads: the step first, the built report after it.
  const rows = [row("thr_step", yourStep()), helper, closed, row("thr_built", built())];
  const queue = queueOf(rows, chief);
  assert.deepEqual(queue.map((each) => each.thread.id), ["thr_built", "thr_step", "thr_helper"]);
  // The sidebar's groups follow the queue's rank: each group holds its items in the queue's order.
  assert.deepEqual(queue.map(askOf), ["decide", "do", "do"]);
});

test("the queue keeps the user's place: a decided item gives its place to the next, never back to the first", () => {
  const keys = ["a", "b", "c", "d", "e"];
  // The user stands on the third item and decides it: it leaves, and the fourth takes its place.
  assert.equal(placeIn(["a", "b", "d", "e"], { key: "c", index: 2 }), 2);
  // An item before it leaves: the item in view stays in view.
  assert.equal(placeIn(["b", "c", "d", "e"], { key: "c", index: 2 }), 1);
  // The last item decided: the new last one shows; an empty queue stands on nothing.
  assert.equal(placeIn(["a", "b", "c", "d"], { key: "e", index: 4 }), 3);
  assert.equal(placeIn([], { key: "a", index: 0 }), 0);
  assert.equal(placeIn(keys, null), 0);
});

test("with Automatic On, what the chief takes leaves On you until it brings it, and every one-way act stays", () => {
  const waits = (artifact: Record<string, unknown>) => ({ ...taskSchema.parse({}), ...artifact }) as unknown as Task;
  const go = taskSchema.parse({
    decisions: [{ id: "g1", question: "Run the backfill?", options: [{ label: "Go", effect: "a" }, { label: "No", effect: "b" }], reversible: false, status: "waiting", askedAt: 1, command: "npm run backfill" }],
  });
  const meaning = taskSchema.parse({
    decisions: [{ id: "q1", question: "Which copy?", options: [{ label: "A", effect: "a" }, { label: "B", effect: "b" }], reversible: null, status: "waiting", askedAt: 1 }],
  });
  const rows = [
    row("thr_plan", waits({ plan: { status: "waiting", version: 1, body: { steps: [] } } })),
    row("thr_built", built()),
    row("thr_may", question(true)),
    row("thr_meaning", meaning),
    row("thr_oneway", question(false)),
    row("thr_go", go),
    row("thr_open", waits({ pulls: { status: "waiting", version: 1, left: [], body: { pulls: [{}] } } })),
    row("thr_post", waits({ replies: { status: "waiting", version: 1, body: { replies: [{}] } } })),
    row("thr_agree", waits({ kind: "answer", answer: { status: "waiting", version: 1, body: { change: null } } })),
  ];
  const off = queueOf(rows, chief).map((each) => [each.thread.id, each.may]);
  assert.deepEqual(off, [
    ["thr_plan", "bring"],
    ["thr_built", "bring"],
    ["thr_meaning", "bring"],
    ["thr_oneway", "bring"],
    ["thr_go", "bring"],
    ["thr_open", "bring"],
    ["thr_post", "bring"],
    ["thr_agree", "bring"],
    ["thr_may", "decide"],
  ]);
  const on = queueOf(rows, { ...chief, automatic: true }).map((each) => each.thread.id);
  assert.deepEqual(on, ["thr_oneway", "thr_go", "thr_open", "thr_post", "thr_agree"]);
  // A task that is not the chief's child never wakes it: its decision stays the user's.
  const stranger = { ...row("thr_stranger", built()), thread: { id: "thr_stranger", parentThreadId: null, hasPendingInteraction: false, status: "idle" } };
  assert.deepEqual(queueOf([stranger], { ...chief, automatic: true }).map((each) => each.thread.id), ["thr_stranger"]);
  // What the chief brings is the user's again, in On you.
  const brought = { ...chief, automatic: true, brought: [{ threadId: "thr_plan", item: "plan:1", guess: null, why: "Unclear", at: 1 }] };
  assert.equal(queueOf(rows, brought)[0]?.thread.id, "thr_plan");
});

type Tool = { name: string; parameters: { parse(input: unknown): unknown }; execute(input: unknown, context: { threadId: string }): Promise<unknown> };

/** Anything bb does that the test does not look at: callable, readable, and never a promise. */
function anything(): unknown {
  const self: unknown = new Proxy(function () {}, { get: (_target, key) => (key === "then" ? undefined : self), apply: () => self });
  return self;
}
const over = (known: Record<string, unknown>) =>
  new Proxy(known, { get: (target, key) => (typeof key === "string" && key in target ? target[key] : anything()) });

/** The settings the stand-in reads: a readable contextFiles, anything for the rest, and never a thenable. */
const settingsRead: unknown = new Proxy({ contextFiles: "{}" } as Record<string, unknown>, {
  get: (target, key) => (key === "then" ? undefined : typeof key === "string" && key in target ? target[key] : anything()),
});

/** The plugin with one task on THREAD, a child of the chief unless parent says otherwise. */
async function workStep(task: Task, parent: string | null = "thr_chief") {
  const kv = new Map<string, unknown>([[`task:${THREAD}`, task], ["chief", { threadId: "thr_chief" }]]);
  const tools = new Map<string, Tool>();
  const updates: Record<string, unknown>[] = [];
  const bb = over({
    storage: over({ kv: { get: async (key: string) => kv.get(key), set: async (key: string, value: unknown) => void kv.set(key, value) } }),
    agents: over({ registerTool: (tool: Tool) => void tools.set(tool.name, tool) }),
    // A readable contextFiles: an unreadable one refuses visor_begin (gates.test.ts).
    settings: over({ define: () => over({ get: async () => settingsRead }) }),
    sdk: over({
      threads: over({
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, parentThreadId: parent, status: "idle", archivedAt: null }),
        list: async ({ threadIds = [] }: { threadIds?: string[] }) => threadIds.map((id) => ({ id, status: "idle", archivedAt: null })),
        update: async (input: Record<string, unknown>) => void updates.push(input),
        timeline: askNaming("/run-task CS-92"),
      }),
    }),
  }) as unknown as BbPluginApi;
  await plugin(bb);
  const tool = tools.get("visor_step");
  const begin = tools.get("visor_begin");
  if (!tool || !begin) throw new Error("visor_step or visor_begin is not registered");
  return {
    begin: (input: Record<string, unknown>) => begin.execute(begin.parameters.parse(input), { threadId: THREAD }),
    updates,
    call: async (input: Record<string, unknown>) => {
      const result = (await tool.execute(tool.parameters.parse(input), { threadId: THREAD })) as string | { isError?: boolean; content: { text: string }[] };
      return typeof result === "string" ? { refused: false, text: result } : { refused: result.isError === true, text: result.content[0]?.text ?? "" };
    },
    stored: () => taskSchema.parse(kv.get(`task:${THREAD}`)),
    kv,
  };
}

const twoSteps = () =>
  taskSchema.parse({ steps: [{ title: "Plan the move", owner: "claude" }, { title: "Land it", owner: "claude" }] });

test("visor_step refuses a waiting step that does not say whether it waits on the user's word", async () => {
  const { call, stored } = await workStep(twoSteps());
  const refused = await call({ number: 1, state: "waiting", note: "the user's go" });
  assert.equal(refused.refused, true);
  assert.match(refused.text, /onUser/);
  assert.equal(stored().steps[0]?.state, "todo");
});

test("visor_step keeps onUser on a waiting step, and clears it when the step goes on", async () => {
  const { call, stored } = await workStep(twoSteps());
  assert.equal((await call({ number: 1, state: "waiting", note: "whether to start the task", onUser: true })).refused, false);
  assert.equal(stored().steps[0]?.onUser, true);
  assert.equal(moveOf(stored(), idle).text, "Tell the chief the word step 1 waits on");
  assert.equal((await call({ number: 1, state: "todo" })).refused, false);
  assert.equal(stored().steps[0]?.onUser, null);
});

test("visor_step keeps when a wait began across a new note, and forgets it when the step goes on", async () => {
  const { call, stored } = await workStep(twoSteps());
  const before = Date.now();
  await call({ number: 1, state: "waiting", note: "Marie's review", onUser: false });
  const since = stored().steps[0]?.since ?? 0;
  assert.ok(since >= before, `since ${since} is not the moment the wait began`);
  await new Promise((resolve) => setTimeout(resolve, 5));
  await call({ number: 1, state: "waiting", note: "Marie's second review", onUser: false });
  assert.equal(stored().steps[0]?.since, since);
  await call({ number: 1, state: "doing" });
  assert.equal(stored().steps[0]?.since, null);
});

test("visor_step refuses onUser on a step that does not wait, or that waits on another thread", async () => {
  const { call } = await workStep(twoSteps());
  assert.equal((await call({ number: 1, state: "todo", onUser: true })).refused, true);
  const thread = await call({ number: 1, state: "waiting", note: "the other task", waitsOn: "thr_other", onUser: true });
  assert.equal(thread.refused, true);
  assert.match(thread.text, /waits on others/);
});

test("visor_step waits on a resting thread that holds a task, refuses one that holds none, and refuses the user's word for a named thread", async () => {
  const { call, stored, kv } = await workStep(twoSteps());
  // Every thread of the fake rests. One with no task has nothing left to wait for.
  assert.match((await call({ number: 1, state: "waiting", note: "the tasks move", waitsOn: "thr_other", onUser: false })).text, /already moved: it now rests/);
  // One whose task waits on the user's accept has not landed: the step waits on it.
  kv.set("task:thr_other", twoSteps());
  assert.equal((await call({ number: 1, state: "waiting", note: "the tasks move", waitsOn: "thr_other", onUser: false })).refused, false);
  assert.deepEqual([stored().steps[0]?.waitsOn, moveOf(stored(), idle).group], ["thr_other", "waiting"]);
  // A note that names the thread is that thread's wait, never the user's word.
  const refused = await call({ number: 1, state: "waiting", note: "The tasks move (thr_other) is not on master yet", onUser: true });
  assert.equal(refused.refused, true);
  assert.match(refused.text, /waitsOn thr_other/);
});

test("visor_step never marks a step of the user's as waiting on the user", async () => {
  const { call, stored } = await workStep(taskSchema.parse({ steps: [{ title: "Run two git commands", owner: "you" }] }));
  const refused = await call({ number: 1, state: "waiting", note: "the user runs them", onUser: true });
  assert.equal(refused.refused, true);
  assert.match(refused.text, /theirs to do/);
  assert.equal(stored().steps[0]?.state, "todo");
  assert.equal((await call({ number: 1, state: "waiting", note: "prod's deploy", onUser: false })).refused, false);
});

test("visor_step refuses a word to the chief on a task that is not the chief's", async () => {
  const { call, stored } = await workStep(twoSteps(), null);
  const refused = await call({ number: 1, state: "waiting", note: "whether to start the task", onUser: true });
  assert.equal(refused.refused, true);
  assert.match(refused.text, /visor_ask/);
  assert.equal(stored().steps[0]?.state, "todo");
  // Waiting on anyone else needs no chief.
  assert.equal((await call({ number: 1, state: "waiting", note: "Stefan", onUser: false })).refused, false);
});

test("visor_begin puts a task with no parent under the chief, so the chief is woken when it can act on it", async () => {
  const orphan = await workStep(twoSteps(), null);
  await orphan.begin({ keys: ["CS-92"], title: "Set up the dev box" });
  assert.ok(orphan.updates.some((update) => update.parentThreadId === "thr_chief"));
  const child = await workStep(twoSteps(), "thr_other");
  await child.begin({ title: "Set up the dev box" });
  assert.ok(!child.updates.some((update) => "parentThreadId" in update), "a thread with a parent keeps it");
});

test("a landed task whose session works is in Working, not Done", () => {
  const landed = taskSchema.parse({
    ...built(),
    built: { ...built().built, status: "approved" },
    landing: "main",
    land: { state: "landed", tries: 1, detail: null, at: 1 },
  });
  assert.equal(moveOf(landed, idle).group, "resting");
  assert.equal(moveOf(landed, { working: true, pending: false }).group, "working");
});

test("a button the chief may press stays off On you, until the plugin already sent that move", () => {
  const start = taskSchema.parse({ steps: [{ title: "Build the thing", owner: "claude" }] });
  const rows = [row("thr_start", start)];
  assert.equal(rows[0]?.move.action?.label, "Start step 1");
  assert.deepEqual(queueOf(rows, chief), []);
  const sent = { ...chief, sent: { thr_start: rows[0]?.move.text ?? "" } };
  assert.deepEqual(queueOf(rows, sent).map((each) => each.thread.id), ["thr_start"]);
});

test("a move the plugin sends on reads as Claude's in the task's list and the Track, until the session stops on it again", () => {
  const start = row("thr_start", taskSchema.parse({ steps: [{ title: "Build the thing", owner: "claude" }] }));
  for (const automatic of [false, true]) {
    const on = { ...chief, automatic };
    const shown = shownMoveOf(start, on);
    assert.deepEqual([chiefSendsOn(start, on), shown.group, shown.text, shown.ask, whoseStage(shown)], [true, "working", SENT_ON, null, "claude"]);
    const sent = { ...on, sent: { thr_start: start.move.text } };
    // Once sent, the move is the user's, but under Automatic, where the chief steers it.
    const stopped = automatic ? { ...start.move, group: "working", text: CHIEF_STEERS, ask: null } : start.move;
    assert.deepEqual([chiefSendsOn(start, sent), shownMoveOf(start, sent)], [false, stopped]);
  }
  // A task the chief did not start is the user's to send on: the chief neither steers nor brings it.
  const own = { ...start, thread: { ...start.thread, parentThreadId: null } };
  assert.deepEqual([chiefSendsOn(own, chief), whoseStage(shownMoveOf(own, chief))], [false, "you"]);
});

test("under Automatic a move the session stopped on again is the chief's to steer, out of On you until the chief brings it; with Automatic Off it is the user's", () => {
  const start = row("thr_start", taskSchema.parse({ steps: [{ title: "Build the thing", owner: "claude" }] }));
  const sent = { ...chief, sent: { thr_start: start.move.text } };
  const on = { ...sent, automatic: true };
  const shown = shownMoveOf(start, on);
  assert.deepEqual([chiefSteers(start, on), queueOf([start], on), shown.group, shown.text, whoseStage(shown)], [true, [], "working", CHIEF_STEERS, "claude"]);
  assert.deepEqual([chiefSteers(start, sent), queueOf([start], sent).map((each) => each.thread.id), shownMoveOf(start, sent)], [false, ["thr_start"], start.move]);
  const brought = { ...on, brought: [{ threadId: "thr_start", item: itemOf(start.task!, start.move)!.key, guess: null, why: "The session needs your call.", at: 1 }] };
  assert.deepEqual([chiefSteers(start, brought), queueOf([start], brought).map((each) => each.thread.id), shownMoveOf(start, brought)], [false, ["thr_start"], start.move]);
});

test("under Automatic a decision the chief takes reads as Claude's, and with Automatic Off it stays the user's", () => {
  const plan = row("thr_built", built());
  assert.deepEqual([chiefTakes(plan, chief), whoseStage(shownMoveOf(plan, chief))], [false, "you"]);
  const on = { ...chief, automatic: true };
  const shown = shownMoveOf(plan, on);
  assert.deepEqual([chiefTakes(plan, on), shown.group, shown.text, whoseStage(shown)], [true, "working", CHIEF_DECIDES, "claude"]);
  // Once the chief brought it, it is the user's again.
  const brought = { ...on, brought: [{ threadId: "thr_built", item: "built:1", why: "Yours", at: 1, guess: null }] };
  assert.equal(shownMoveOf(plan, brought).group, "needs-you");
});

test("a move said in other words drops the time its old line placed, wherever the queue or the sidebar says it", () => {
  // A line that places a time, as a landing's does, on a move the chief takes.
  const timed = { since: 1, timed: { before: "Landing stopped: check,", after: "" } };
  const plan = row("thr_built", built());
  const placed = { ...plan, move: { ...plan.move, ...timed } };
  assert.equal(timedText(shownMoveOf(placed, { ...chief, automatic: true }), "3 min"), CHIEF_DECIDES);
  // The same words keep the place of the time.
  assert.equal(retold(placed.move, placed.move.text), placed.move);
  assert.equal(timedText(retold(placed.move, "Set aside until Monday"), "3 min"), "Set aside until Monday");
});

test("a session whose background command still runs is Claude's at work, never a send-on or the user's", () => {
  const start = taskSchema.parse({ steps: [{ title: "Build the thing", owner: "claude" }] });
  const running = moveOf(start, { ...idle, background: true });
  assert.deepEqual([running.group, running.text, running.ask, running.action], ["working", "Claude runs a check on step 1", null, null]);
  assert.equal(moveOf(start, idle).text, "Start step 1");
  // A decision stays the user's while a check runs: only a send-on waits on it.
  assert.equal(moveOf(built(), { ...idle, background: true }).group, "needs-you");
  // With no step yet, the move names no step.
  assert.equal(moveOf(taskSchema.parse({}), { ...idle, background: true }).text, "Claude runs a check");
});

test("a session whose run waits for a heavy-suite slot waits on the slot's holder, with the wait's clock, unless the user has something to take", () => {
  const start = taskSchema.parse({ steps: [{ title: "Build the thing", owner: "claude", state: "doing" }] });
  const slotWait = { holder: "Show Built pictures in the pane", since: 1_000 };
  const waiting = moveOf(start, { ...idle, working: true, slotWait });
  assert.deepEqual([waiting.group, waiting.text, waiting.since, waiting.ask], ["waiting", "Slot held by Show Built…", 1_000, null]);
  // A background run that waits reads the same; with no wait, the session works on its step.
  assert.equal(moveOf(start, { ...idle, background: true, slotWait }).text, "Slot held by Show Built…");
  assert.equal(moveOf(start, { ...idle, working: true }).text, "Claude works on step 1");
  // A question of the user's stays theirs while the run waits.
  assert.equal(moveOf(question(false), { ...idle, working: true, slotWait }).group, "needs-you");
  // A thread with no task reads as Claude at work: the row of a task alone names a slot.
  assert.equal(moveOf(null, { ...idle, working: true, slotWait }).text, "Claude is working");
  // A session at rest waits on no slot: its wait is over, or it ran outside the session.
  assert.notEqual(moveOf(start, { ...idle, slotWait }).group, "waiting");
});

test("a step already in doing is gone on with, never started again", () => {
  const doing = taskSchema.parse({ steps: [{ title: "Plan", owner: "claude", state: "done", proof: "seen" }, { title: "Build the thing", owner: "claude", state: "doing" }] });
  const move = moveOf(doing, idle);
  assert.deepEqual([move.group, move.text, move.action?.label], ["needs-you", "Go on with step 2", "Go on with step 2"]);
  assert.match(move.action?.message ?? "", /^Go on with step 2: Build the thing\./);
});

test("a step the plugin sent the session to start, and the session left in doing, is not sent on again", () => {
  const doing = row("thr_doing", taskSchema.parse({ steps: [{ title: "Build the thing", owner: "claude", state: "doing" }] }));
  assert.equal(doing.move.text, "Go on with step 1");
  assert.deepEqual([alreadySent("Start step 1", { text: "Go on with step 1" }), alreadySent("Start step 1", { text: "Start step 1" }), alreadySent("Start step 2", { text: "Go on with step 1" }), alreadySent(undefined, { text: "Go on with step 1" })], [true, true, false, false]);
  // Sent to start it, it stopped in it: the move is the user's, and the chief steers it or brings it.
  assert.equal(chiefSendsOn(doing, { ...chief, sent: { thr_doing: "Start step 1" } }), false);
  assert.equal(chiefSendsOn(doing, chief), true);
});

// ── The interview: a question ready in the pane is the user's ────────────

const branchOf = (id: string, state: "open" | "answered" = "open", dependsOn: string[] = []) => ({ id, question: `What about ${id}?`, take: "Yes.", state, answer: state === "open" ? null : "Yes", dependsOn, at: 1 });
const interviewWith = (...branches: ReturnType<typeof branchOf>[]) => taskSchema.parse({ interview: { ask: "Add an export", branches, changedAt: 1 } });
const UNDERSTANDING = { purpose: "The user exports a month as CSV.", done: ["The file downloads."] };

test("a question ready in the pane is the user's, even while the session works, and the move names it", () => {
  const ready = interviewWith(branchOf("format"), branchOf("who"));
  const move = moveOf(ready, idle);
  assert.deepEqual([move.group, move.ask, move.text, move.action, move.tab], ["needs-you", "answer", "Answer: What about format?", null, "intent"]);
  // The session keeps the tree right behind the user: they answer while it works.
  assert.equal(moveOf(ready, { working: true, pending: false }).text, "Answer: What about format?");
});

test("with nothing to answer, the session prepares the next question, and one that stopped is sent on", () => {
  const waiting = interviewWith(branchOf("format", "answered"), branchOf("columns", "open", ["limit"]), { ...branchOf("limit"), whose: "session" } as never);
  assert.deepEqual([moveOf(waiting, { working: true, pending: false }).group, moveOf(waiting, { working: true, pending: false }).text], ["working", "Claude prepares the next question"]);
  assert.equal(moveOf(waiting, idle).action?.label, "Go on with the intent");
});

test("an intent written back waits on the user's yes, and an agreed one does not", () => {
  const stated = taskSchema.parse({ interview: { ask: "a", branches: [branchOf("format", "answered")], changedAt: 1, understanding: UNDERSTANDING, statedAt: 2 } });
  assert.deepEqual([moveOf(stated, idle).ask, moveOf(stated, idle).text, moveOf(stated, idle).tab], ["answer", "Agree or correct the intent", "intent"]);
  const agreed = taskSchema.parse({ interview: { ...stated.interview, agreed: { quote: "yes", at: 3 } }, steps: [{ title: "Build it", owner: "claude" }] });
  assert.equal(moveOf(agreed, idle).text, "Start step 1");
});

test("On you lists a question after the decisions, and the chief neither brings nor answers it", () => {
  const rows = [row("thr_step", yourStep()), row("thr_word", waitingOn(true)), row("thr_asking", interviewWith(branchOf("format"))), row("thr_built", built())];
  const queue = queueOf(rows, chief);
  assert.deepEqual(queue.map((each) => each.thread.id), ["thr_built", "thr_asking", "thr_step", "thr_word"]);
  assert.equal(queue[1]?.may, null);
  // Its item opens the Intent tab, where the question is answered.
  assert.equal(queue[1]?.move.tab, "intent");
});

test("a task with no step and no plan never reads done: it is sent on to find its intent, or to size it", () => {
  const begun = taskSchema.parse({});
  const asStated = taskSchema.parse({ interview: { ask: "Add an export", branches: [], changedAt: 1, asStated: true } });
  const mapped = taskSchema.parse({ interview: { ask: "Add an export", branches: [], changedAt: 1 } });
  const agreed = taskSchema.parse({
    interview: { ask: "a", branches: [branchOf("format", "answered")], changedAt: 1, understanding: UNDERSTANDING, statedAt: 2, agreed: { quote: "yes", at: 3 } },
  });
  const finds = "Claude reads the ticket and the code";
  const drafts = "Claude drafts the plan";
  for (const [task, label, working] of [[begun, "Go on with the intent", finds], [mapped, "Go on with the intent", finds], [asStated, "Size the task", drafts], [agreed, "Size the task", drafts]] as const) {
    const idleMove = moveOf(task, idle);
    assert.deepEqual([idleMove.group, idleMove.action?.label], ["needs-you", label]);
    const workingMove = moveOf(task, { working: true, pending: false });
    assert.deepEqual([workingMove.group, workingMove.text], ["working", working]);
  }
});

test("a held task reads Held in On you, stopped or paused, asks the user's word to the chief, and has no button to send it on", () => {
  const steps = [{ title: "Build it", owner: "claude" }];
  for (const how of ["stopped", "paused"] as const) {
    const held = taskSchema.parse({ steps, hold: { how, by: "chief", why: "Wrong repo", at: 1 } });
    const idleMove = moveOf(held, idle);
    assert.deepEqual([idleMove.group, idleMove.ask, idleMove.action, idleMove.text], ["needs-you", "do", null, HELD]);
    // A session the user's word resumed works, whatever the record says yet.
    assert.equal(moveOf(held, { working: true, pending: false }).group, "working");
    assert.equal(queueOf([row("thr_held", held)], chief)[0]?.may, "bring");
  }
  // A hold the chief took under Automatic is the chief's to resume: it waits, and never reaches the user's On you.
  const queued = taskSchema.parse({ steps, hold: { how: "paused", by: "chief", why: "Queued behind the tasks move", at: 1, resumes: "chief" } });
  assert.deepEqual([moveOf(queued, idle).group, moveOf(queued, idle).ask, moveOf(queued, idle).since], ["waiting", null, 1]);
  assert.equal(queueOf([row("thr_queued", queued)], { ...chief, automatic: true }).length, 0);
  // A question that waits on the user still shows first: their answer resumes the task.
  const asking = taskSchema.parse({ steps, hold: { how: "stopped", by: "user", why: "x", at: 1 }, decisions: [question(true).decisions[0]] });
  assert.equal(moveOf(asking, idle).ask, "decide");
});

test("a thread with no task never joins a task group or the queue: it has its own sidebar group", () => {
  const thread = (id: string, parentThreadId: string | null = null, hasPendingInteraction = false) => ({ id, parentThreadId, hasPendingInteraction, status: "idle" });
  const step = taskSchema.parse({ steps: [{ title: "Build it", owner: "claude" }] });
  const rows = [
    { thread: thread("thr_chief"), task: undefined, move: moveOf(undefined, { working: false, pending: false }) },
    { thread: thread("thr_task", "thr_chief"), task: step, move: moveOf(step, idle) },
    // A routine at work, a one-off session waiting on its own card, and one at rest.
    { thread: thread("thr_routine"), task: undefined, move: moveOf(undefined, { working: true, pending: false }) },
    { thread: thread("thr_asking", null, true), task: undefined, move: moveOf(undefined, { working: false, pending: true }) },
    { thread: thread("thr_plain"), task: undefined, move: moveOf(undefined, idle) },
    { thread: thread("thr_helper", "thr_task"), task: undefined, move: moveOf(undefined, { working: true, pending: false }) },
  ];
  const groups = sidebarGroupsOf(rows, "thr_chief");
  const ids = (list: readonly { thread: { id: string } }[]) => list.map((each) => each.thread.id);
  assert.deepEqual(ids(groups.tasks), ["thr_task"]);
  assert.deepEqual([ids(groups.onYou), ids(groups.working), ids(groups.waiting), ids(groups.done)], [["thr_task"], [], [], []]);
  assert.deepEqual(ids(groups.other), ["thr_routine", "thr_asking", "thr_plain"]);
  assert.deepEqual(ids(groups.helpers), ["thr_helper"]);
  // The chief's pane reads the queue: no thread without a task is in it, even one with a card.
  assert.deepEqual(ids(queueOf(rows, chief)), []);
});

test("a thread set aside sits in Deferred, soonest back first, and returns to its group once its date passes", () => {
  const thread = (id: string, parentThreadId: string | null = null) => ({ id, parentThreadId, hasPendingInteraction: false, status: "idle" });
  const step = taskSchema.parse({ steps: [{ title: "Build it", owner: "claude" }] });
  const rows = [
    { thread: thread("thr_chief"), task: undefined, move: moveOf(undefined, idle) },
    { thread: thread("thr_later", "thr_chief"), task: step, move: moveOf(step, idle) },
    { thread: thread("thr_sooner", "thr_chief"), task: step, move: moveOf(step, idle) },
    { thread: thread("thr_plain"), task: undefined, move: moveOf(undefined, idle) },
    { thread: thread("thr_helper", "thr_sooner"), task: undefined, move: moveOf(undefined, idle) },
  ];
  const deferrals = { thr_later: { until: 300, ownLevel: null, at: null }, thr_sooner: { until: 200, ownLevel: null, at: null }, thr_plain: { until: 200, ownLevel: "inherit", at: null } };
  const ids = (list: readonly { thread: { id: string } }[]) => list.map((each) => each.thread.id);

  const aside = sidebarGroupsOf(rows, "thr_chief", 0, { deferrals, now: 100 });
  assert.deepEqual(ids(aside.deferred), ["thr_sooner", "thr_plain", "thr_later"]);
  assert.deepEqual([ids(aside.tasks), ids(aside.onYou), ids(aside.other)], [[], [], []]);
  // A helper goes aside with the thread that started it.
  assert.deepEqual(rows.filter((row) => isAside(row.thread, { deferrals, now: 100 })).map((row) => row.thread.id), ["thr_later", "thr_sooner", "thr_plain", "thr_helper"]);

  // A deferral on the chief's thread, which the server refuses, sets its children aside with it and breaks no group.
  const underChief = sidebarGroupsOf(rows, "thr_chief", 0, { deferrals: { thr_chief: { until: 400, ownLevel: null, at: null } }, now: 100 });
  assert.deepEqual(ids(underChief.deferred), ["thr_later", "thr_sooner"]);

  const back = sidebarGroupsOf(rows, "thr_chief", 0, { deferrals, now: 200 });
  assert.deepEqual([ids(back.deferred), ids(back.onYou), ids(back.other)], [["thr_later"], ["thr_sooner"], ["thr_plain"]]);
});

test("a task the user deferred until their word sits in Deferred once it rests, after the dated ones, and its stage pane asks nothing", () => {
  const thread = (id: string) => ({ id, parentThreadId: "thr_chief", hasPendingInteraction: false, status: "idle" });
  const asking = taskSchema.parse({
    steps: [{ title: "Build it", owner: "claude" }],
    decisions: [{ id: "q1", question: "Which copy?", options: [{ label: "A", effect: "a" }, { label: "B", effect: "b" }], reversible: false, status: "waiting", askedAt: 1 }],
  });
  const deferred = (at: number): Task => ({ ...asking, hold: { how: "deferred", by: "user", why: "You deferred it.", at, resumes: "user", quote: null } });
  const rows = [
    { thread: thread("thr_held_late"), task: deferred(20), move: moveOf(deferred(20), idle) },
    { thread: thread("thr_held_early"), task: deferred(10), move: moveOf(deferred(10), idle) },
    { thread: thread("thr_dated"), task: asking, move: moveOf(asking, idle) },
    { thread: thread("thr_asking"), task: asking, move: moveOf(asking, idle) },
    // A deferred session still at work stays in Working until it rests.
    { thread: thread("thr_winding"), task: deferred(5), move: moveOf(deferred(5), { ...idle, working: true }) },
  ];
  const ids = (list: readonly { thread: { id: string } }[]) => list.map((each) => each.thread.id);
  const groups = sidebarGroupsOf(rows, "thr_chief", 0, { deferrals: { thr_dated: { until: 300, ownLevel: null, at: null } }, now: 100 });
  assert.deepEqual(ids(groups.deferred), ["thr_dated", "thr_held_early", "thr_held_late"]);
  assert.deepEqual([ids(groups.onYou), ids(groups.working)], [["thr_asking"], ["thr_winding"]]);
  // Its stage pane asks nothing: no question, no act. The task's list says it is deferred.
  assert.deepEqual(stageShownOf(deferred(10), rows[1]!.move, homeOf(deferred(10)), false, false), { decision: null, act: false, attention: false });
  assert.deepEqual(waitingPanes(deferred(10), idle), []);
  // A card of bb's own in its thread does not bring it back to On you.
  const carded = { thread: { ...thread("thr_carded"), hasPendingInteraction: true }, task: deferred(10), move: moveOf(deferred(10), { ...idle, pending: true }) };
  assert.equal(carded.move.text, "Deferred");
  assert.deepEqual(queueOf([carded], null), []);
});

test("Done lists every task by the moment it became done, newest first, open and closed together", () => {
  const thread = (id: string, archivedAt: number | null) => ({ id, parentThreadId: "thr_chief", archivedAt, hasPendingInteraction: false, status: "idle" });
  const rest = (id: string, archivedAt: number | null, task: Task) => ({ thread: thread(id, archivedAt), task, move: { ...moveOf(task, idle), group: "resting" as const } });
  const built = { kind: "built", version: 1, status: "approved", body: {}, ran: [], drifts: [] };
  const landed = (at: number) => ({ ...taskSchema.parse({}), built, landing: "main", land: { state: "landed", tries: 1, detail: null, commits: [], ranBy: null, at } }) as unknown as Task;
  const pull = (readAt: number) => ({ repo: "api", url: `https://github.com/o/api/pull/${readAt}`, state: "merged", readAt });
  // Each way a task rests, listed oldest first as bb's thread order may hold them.
  const rows = [
    rest("thr_no_moment", null, taskSchema.parse({ steps: [{ title: "Build it", owner: "claude", state: "done", proof: "seen" }] })),
    // Stored before phases, it got its one phase at a later write: that write is not when it became done.
    rest("thr_stamped", null, taskSchema.parse({ phases: [{ phase: "building", at: 2000 }] })),
    // Merged days ago and closed after the newest landing: the close is when it became done.
    rest("thr_merged", 1100, taskSchema.parse({ opened: [pull(200), pull(300)] })),
    rest("thr_closed", 600, taskSchema.parse({ phases: [{ phase: "building", at: 100 }] })),
    rest("thr_finished", 950, taskSchema.parse({ kind: "mechanic", finished: { report: "Moved", at: 700 } })),
    rest("thr_agreed", null, taskSchema.parse({ phases: [{ phase: "user", at: 50 }, { phase: "building", at: 800 }] })),
    rest("thr_landed_open", null, landed(900)),
    rest("thr_landed_closed", 1005, landed(1000)),
  ];
  const groups = sidebarGroupsOf(rows, "thr_chief");
  assert.deepEqual(
    groups.done.map((row) => row.thread.id),
    ["thr_merged", "thr_landed_closed", "thr_finished", "thr_landed_open", "thr_agreed", "thr_closed", "thr_no_moment", "thr_stamped"],
  );
});

test("Done lists a task by the last moment it came to rest: an after-landing step done after its merge or landing puts it above a task that rested between", () => {
  const thread = (id: string, archivedAt: number | null) => ({ id, parentThreadId: "thr_chief", archivedAt, hasPendingInteraction: false, status: "idle" });
  const rest = (id: string, archivedAt: number | null, task: Task) => ({ thread: thread(id, archivedAt), task, move: { ...moveOf(task, idle), group: "resting" as const } });
  const built = { kind: "built", version: 1, status: "approved", body: {}, ran: [], drifts: [] };
  const landed = (at: number, phases: { phase: string; at: number }[] = []) =>
    ({ ...taskSchema.parse({ phases }), built, landing: "main", land: { state: "landed", tries: 1, detail: null, commits: [], ranBy: null, at } }) as unknown as Task;
  const merged = (readAt: number, phases: { phase: string; at: number }[] = []) =>
    taskSchema.parse({ phases, opened: [{ repo: "api", url: "https://github.com/o/api/pull/1", state: "merged", readAt }] });
  // Its last step waited on the user's word after the merge, and its end at 500 changed its phase back.
  const lateStep = [{ phase: "landed", at: 100 }, { phase: "user", at: 150 }, { phase: "landed", at: 500 }];
  const rows = [
    rest("thr_merged_between", null, merged(300)),
    rest("thr_merged_late_step", null, merged(100, lateStep)),
    rest("thr_landed_between", null, landed(300)),
    rest("thr_landed_late_step", null, landed(100, lateStep)),
    // Its last step closed it at 600, with no change of phase.
    rest("thr_landed_closed_late", 600, landed(100)),
  ];
  assert.deepEqual(
    sidebarGroupsOf(rows, "thr_chief").done.map((row) => row.thread.id),
    ["thr_landed_closed_late", "thr_merged_late_step", "thr_landed_late_step", "thr_merged_between", "thr_landed_between"],
  );
});

test("an open task with every step done and nothing left to send on reads Done, the word a closed task's end shares", () => {
  const accepted = { ...built().built, status: "approved" as const };
  const drafted = { ...taskSchema.parse({ steps: [{ title: "Build it", owner: "claude", state: "done", proof: "seen" }], built: accepted, landing: "pull-request" }), pulls: { status: "approved", body: { pulls: [] } } } as unknown as Task;
  assert.deepEqual([moveOf(drafted, idle).group, moveOf(drafted, idle).text], ["resting", "Done"]);
});

test("a closed task shows its final move: landed on main, merged, or closed", () => {
  const closed = { working: false, pending: false, archived: true };
  const pull = (state: "merged" | "closed") => ({ repo: "api", url: "https://github.com/o/api/pull/1", state });
  const landed = taskSchema.parse({ steps: [], land: { state: "landed", tries: 1, detail: null, at: 1 } });
  const merged = taskSchema.parse({ steps: [], opened: [pull("merged"), pull("merged")] });
  const partly = taskSchema.parse({ steps: [], opened: [pull("merged"), pull("closed")] });
  const pressed = taskSchema.parse({ steps: [{ title: "Build it", owner: "claude" }] });
  const read = (task: Task | undefined) => [moveOf(task, closed).group, moveOf(task, closed).text];
  assert.deepEqual(read(landed), ["resting", "Landed on main"]);
  assert.deepEqual(read(merged), ["resting", "Merged"]);
  // A pull request closed unmerged, a Close press mid-work, or a thread with no task record ends on a close.
  assert.deepEqual(read(partly), ["resting", "Closed"]);
  assert.deepEqual(read(pressed), ["resting", "Closed"]);
  assert.deepEqual(read(undefined), ["resting", "Closed"]);
});

test("Done lists the tasks closed within its reach, newest first: an archived thread with no task record is not drawn", () => {
  const closed = { working: false, pending: false, archived: true };
  const thread = (id: string, parentThreadId: string | null, archivedAt: number | null) => ({ id, parentThreadId, archivedAt, hasPendingInteraction: false, status: "idle" });
  const merged = taskSchema.parse({ steps: [], opened: [{ repo: "api", url: "https://github.com/o/api/pull/1", state: "merged" }] });
  const resting = taskSchema.parse({ steps: [{ title: "Build it", owner: "claude", state: "done", proof: "seen" }], built: null });
  const rows = [
    { thread: thread("thr_open", "thr_chief", null), task: resting, move: { ...moveOf(resting, idle), group: "resting" as const } },
    { thread: thread("thr_older", "thr_chief", 200), task: merged, move: moveOf(merged, closed) },
    { thread: thread("thr_newer", null, 300), task: merged, move: moveOf(merged, closed) },
    { thread: thread("thr_beyond", "thr_chief", 50), task: merged, move: moveOf(merged, closed) },
    // An archived session with no task record, and an archived helper of a closed task.
    { thread: thread("thr_plain", null, 300), task: undefined, move: moveOf(undefined, closed) },
    { thread: thread("thr_helper", "thr_newer", 300), task: undefined, move: moveOf(undefined, closed) },
  ];
  const groups = sidebarGroupsOf(rows, "thr_chief", 100);
  const ids = (list: readonly { thread: { id: string } }[]) => list.map((each) => each.thread.id);
  // The open task records no moment it rested at: it goes after every task that records one.
  assert.deepEqual(ids(groups.done), ["thr_newer", "thr_older", "thr_open"]);
  assert.deepEqual(groups.done.slice(0, 2).map((row) => row.move.text), ["Merged", "Merged"]);
  assert.deepEqual([ids(groups.tasks), ids(groups.other), ids(groups.helpers)], [["thr_open"], [], []]);
  // A closed task is never on the user: the chief's queue reads the open tasks alone.
  assert.deepEqual(ids(queueOf(groups.tasks, chief)), []);
});

test("under Automatic, a work folder's question, plan and Built report stay in On you as the user's, and its interview waits on their words", () => {
  const plan = { ...taskSchema.parse({}), plan: { kind: "plan", version: 1, status: "waiting", body: { steps: [] } } } as unknown as Task;
  const interview = taskSchema.parse({ interview: { ask: "Add an export", branches: [{ id: "format", question: "Which format?", take: "CSV." }] } });
  const on = { ...chief, automatic: true };
  for (const work of [true, null]) {
    const rows = [row("thr_may", question(true)), row("thr_plan", plan), row("thr_built", built()), row("thr_interview", interview)].map((each) => ({ ...each, task: { ...each.task, work } as Task }));
    assert.deepEqual(rows.map((each) => chiefTakes(each, on)), [false, false, false, false]);
    assert.deepEqual(
      queueOf(rows, on).map((each) => [each.thread.id, each.may]),
      [["thr_may", "bring"], ["thr_plan", "bring"], ["thr_built", "bring"], ["thr_interview", null]],
    );
  }
});
