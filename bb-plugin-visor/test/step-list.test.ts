// The task's one list (read/workflow.ts) on every task the UI gallery seeds (ui-gallery/seed/seeds.py): its stages,
// what is yellow, where each press goes, and how long it grows. Each seed is a task as bb's `work set` takes it.
import { test } from "node:test";
import { brainstormRuns } from "../read/brainstorm.js";
import assert from "node:assert/strict";
import { outgoingArtifactSchema, taskSchema, type Task } from "../model/index.js";
import { asksOf } from "../read/asks.js";
import { isDeferredHold, moveOf, shownPane, stageInHand, STAGES, type ThreadState } from "../read/move.js";
import { BRIEF_KEY, checkKey, decidedTabs, doneWhenKey, DRIFTS_KEY, MESSAGE_KEY, messageStage, staysOnTab, STEPS_SHOWN, tabOfPane, waitsIn, workflowOf, type StepRow } from "../read/workflow.js";
import { SEEDS, seedTask } from "./support/seeds.js";

const NOW = Date.now();

/** A seed's task and its thread, as the gallery sets them. */
function seeded(name: string): { task: Task; thread: ThreadState } {
  const seed = SEEDS[name]!;
  return { task: seedTask(name), thread: { working: seed.working === true, pending: false, archived: seed.archive === true } };
}

const rowsOf = (name: string) => {
  const { task, thread } = seeded(name);
  return workflowOf(task, thread, NOW);
};
/** Every row of a list, its stages' rows after each stage. */
const flat = (rows: readonly StepRow[]): StepRow[] => rows.flatMap((row) => [row, ...flat(row.rows ?? [])]);
const stage = (name: string, title: string) => rowsOf(name).find((row) => row.title === title)!;

test("the gallery holds the seeds these tests name", () => {
  for (const name of ["interview", "understanding", "heavy-plan", "question", "working", "built", "replies", "merged", "pulls", "land-stopped", "answer", "mechanic", "x-steps-40q"]) assert.ok(SEEDS[name], name);
});

test("a task's list is its four stages in order, an answer task's three, a mechanic task's acts then its report and what it left undone", () => {
  for (const name of Object.keys(SEEDS)) {
    const { task } = seeded(name);
    const titles = rowsOf(name).map((row) => row.title);
    if (task.kind === "mechanic") assert.equal(titles.at(-1 - (task.finished?.left.length ?? 0)), "Report", name);
    else assert.deepEqual(titles, [brainstormRuns(task.interview) ? "Brainstorm" : "Intent", ...(task.kind === "answer" ? ["Research", "Answer"] : ["Build", "Evaluate", "Land"])], name);
  }
});

test("a row is yellow exactly when the move is the user's, or set aside with the press that resumes it", () => {
  for (const name of Object.keys(SEEDS)) {
    const { task, thread } = seeded(name);
    if (thread.archived) continue;
    const yours = flat(rowsOf(name)).some((row) => row.state === "you" || (row.state === "held" && row.acts === "resume"));
    assert.equal(yours, moveOf(task, thread).group === "needs-you", name);
  }
});

test("every See press opens a tab, and only a press that acts in place opens none", () => {
  for (const name of Object.keys(SEEDS)) {
    for (const row of flat(rowsOf(name))) {
      if (!row.cta) continue;
      if (row.acts) assert.ok(["Send Claude on", "Resume", "Bring it back"].includes(row.cta), `${name}: ${row.cta}`);
      else assert.ok(row.opens, `${name}: ${row.key} "${row.cta}" opens no tab`);
    }
  }
});

test("a stage that is over is one line, with only its rows not done under it and no version", () => {
  let folded = 0;
  for (const name of Object.keys(SEEDS)) {
    const { task, thread } = seeded(name);
    if (task.kind === "mechanic") continue;
    const at = stageInHand(task, thread.archived === true);
    rowsOf(name).forEach((row, index) => {
      if (index >= at) return;
      folded += 1;
      assert.equal(row.trailing, undefined, `${name}: ${row.title}`);
      for (const sub of row.rows ?? []) assert.ok(sub.state !== "done" && sub.state !== "skipped", `${name}: ${row.title} lists ${sub.title}`);
    });
  }
  assert.ok(folded > 0);
  // A report the user accepted keeps the done-when line it did not meet.
  const seed = seedTask("built");
  const built = taskSchema.parse({ ...seed, built: { ...seed.built!, status: "approved", by: "user" } });
  const evaluate = workflowOf(built, { working: false, pending: false }, NOW).find((row) => row.title === "Evaluate")!;
  assert.deepEqual(evaluate.rows?.map((row) => row.state), ["stopped"]);
});

test("a finished Build says how many steps wait after the landing, which Land lists", () => {
  assert.equal(stage("built", "Build").about, "2 steps done, 1 more after the landing.");
  // A step still running under a finished Build is counted as not done.
  const { task, thread } = seeded("x-built-go");
  assert.equal(workflowOf({ ...task, decisions: [] }, thread, NOW).find((row) => row.title === "Build")!.about, "1 of 2 steps done.");
});

test("the Intent row says no intent once its stage is over: the head of the list says it", () => {
  assert.ok(seedTask("built").intent);
  const row = stage("built", "Intent");
  assert.deepEqual([row.state, row.about], ["done", undefined]);
});

test("a step that waits on another task names it by the wait's name, never its thread id", () => {
  const task = taskSchema.parse({ steps: [{ title: "Land", owner: "claude", state: "waiting", note: "the fix lands", waitsOn: "thr_fix", waitsOnName: "SHOP-12" }] });
  const step = flat(workflowOf(task, { working: false, pending: false }, NOW)).find((row) => row.title === "Land")!;
  assert.equal(step.about, "Waits on SHOP-12.");
});
test("a stage lists at most its folded steps, whatever the build holds", () => {
  for (const name of Object.keys(SEEDS)) {
    for (const row of rowsOf(name)) assert.ok((row.rows?.length ?? 0) <= STEPS_SHOWN + 3, `${name}: ${row.title} lists ${row.rows?.length}`);
  }
  // However the steps stand, past the first open one: a waiting first step before eleven done ones still folds.
  const scattered = taskSchema.parse({ steps: Array.from({ length: 12 }, (_, index) => ({ title: `Step ${index + 1}`, owner: "claude", state: index === 0 ? "waiting" : "done", note: "the API team" })) });
  const rows = workflowOf(scattered, { working: false, pending: false }, NOW).find((row) => row.title === "Build")!.rows!;
  assert.ok(rows.length <= STEPS_SHOWN + 3, `${rows.length} rows`);
  assert.match(rows.at(-1)!.title, /^\d+ more steps?$/);
  const build = stage("x-steps-40q", "Build");
  assert.match(build.rows![0]!.title, /^\d+ steps done$/);
  assert.match(build.rows!.at(-1)!.title, /^\d+ more steps$/);
});

test("a new draft of an open pull request asks for its press on that pull request's row, whatever stage the landing is in", () => {
  const draft = (repo: string) => ({ repo, title: "feat: export", why: "x", changes: ["x"], risk: { reversible: true, undo: "x", reach: "x" } });
  const pull = (repo: string, more: object) => ({ repo, url: `https://github.com/me/${repo}/pull/1`, number: 1, state: "open", draftVersion: 1, ...more });
  const running = { checks: "running" };
  const inReview = { checks: "passing", review: "waiting" };
  const land = (repos: string[], opened: object[], status = "waiting", more: object = {}) =>
    workflowOf(taskSchema.parse({
      landing: "pull-request", steps: [{ title: "Build it", owner: "claude", state: "done", proof: "Seen." }], built: { ...seedTask("pulls").built, status: "approved" }, opened,
      pulls: { kind: "pulls", version: 2, status, body: { pulls: repos.map(draft) } }, ...more,
    }), { working: false, pending: false }, NOW).find((row) => row.key === "land")!;
  const asks = (row: StepRow) => flat([row]).filter((each) => each.lead === "Redrafted, for you to update." && each.cta === "See the draft").length;
  for (const [name, row] of Object.entries({
    "one, its checks running": land(["api"], [pull("api", running)]),
    "past the stage in hand": land(["api"], [pull("web", running), pull("api", inReview)]),
    "beside a draft to open": land(["api", "web"], [pull("api", inReview)]),
  })) {
    assert.deepEqual([row.state, asks(row)], ["you", 1], `${name}: ${JSON.stringify(row)}`);
  }
  const replies = { kind: "replies", version: 1, status: "waiting", body: { repo: "api", replies: [{ thread: "t1", where: "a.ts:1", comment: "Why?", reply: "So." }] }, kept: [true] };
  assert.match(flat([land(["api"], [pull("api", running)], "waiting", { replies })]).find((row) => row.cta === "See the draft")?.about ?? "", /^1 reply drafted too, for you to post\.$/, "the replies that wait on the same pull request are said too");
  const correction = { ...replies, body: { repo: "api", replies: [], description: [{ was: "Old.", now: "New." }] }, kept: [] };
  assert.match(flat([land(["api"], [pull("api", running)], "waiting", { replies: correction })]).find((row) => row.cta === "See the draft")?.about ?? "", /^A correction of its description is drafted too, for you to post\.$/, "a correction with no reply is said as one");
  assert.equal(asks(land(["api"], [pull("api", running)], "sent-back")), 0, "a draft sent back is Claude's to write again");
});

test("a question, a draft and a report each wait on their stage, with the press that opens its tab", () => {
  assert.match(stage("interview", "Intent").lead!, /^Question \d+ of \d+, for you to answer\.$/);
  assert.equal(stage("interview", "Intent").opens, "intent");
  assert.deepEqual([stage("understanding", "Intent").lead, stage("understanding", "Intent").cta], ["Drafted, for you to agree.", "See the intent"]);
  const plan = stage("heavy-plan", "Build");
  assert.deepEqual([plan.state, plan.cta, plan.opens], ["you", "See the plan", "build"]);
  // The plan is the build's draft: its steps are listed, none started.
  assert.ok(plan.rows!.length > 0 && plan.rows!.every((row) => row.state === "todo"));
  assert.deepEqual([stage("built", "Evaluate").lead, stage("built", "Evaluate").opens], ["Report drafted, for you to accept.", "built"]);
  assert.deepEqual([stage("answer", "Answer").cta, stage("answer", "Answer").opens], ["See the answer", "answer"]);
});

test("a question of the session's says so on its stage's row, whose press opens the tab that draws it", () => {
  const row = flat(rowsOf("question")).find((each) => each.lead === "Question, for you to decide.")!;
  assert.ok(row, "the question shows");
  assert.equal(row.cta, "See the question");
  assert.equal(row.opens, "build");
});

test("a landing shows on Land: a pull request's link and its replies, a stopped landing on main", () => {
  // The stage the landing is in carries its one pull request's press and link, under the Land row.
  const replies = stage("replies", "Land").rows!.find((row) => row.state === "you")!;
  assert.equal(replies.cta, "See the replies");
  const correction = stage("x-correction-alone", "Land").rows!.find((row) => row.state === "you")!;
  assert.deepEqual([correction.lead, correction.cta], ["A correction of its description is drafted, for you to post.", "See the correction"]);
  assert.ok(replies.link?.url.startsWith("https://"), "the pull request's link");
  assert.equal(stage("pulls", "Land").opens, "land");
  const stopped = stage("land-stopped", "Land");
  assert.match(stopped.lead!, /^Stopped at .+, for you to decide\.$/);
  assert.deepEqual([stopped.cta, stopped.opens], ["See why it stopped", "land"]);
});

test("while Claude works, nothing is yellow and the stage in hand says it works", () => {
  const rows = flat(rowsOf("working"));
  assert.ok(!rows.some((row) => row.state === "you"));
  assert.ok(rows.some((row) => row.state === "working"));
});

test("a tab waits while a See press opens it to a decision, and not on a card in the chat or a list with nothing of the user's", () => {
  const { task, thread } = seeded("heavy-plan");
  assert.equal(waitsIn(workflowOf(task, thread, NOW), "build"), true);
  // A card of bb's own in the thread takes the stage's row, and is answered in the chat: the Build tab no longer waits.
  assert.equal(waitsIn(workflowOf(task, { ...thread, pending: true }, NOW), "build"), false);
  const working = seeded("working");
  for (const tab of ["intent", "build", "built", "land", "answer"] as const) assert.equal(waitsIn(workflowOf(working.task, working.thread, NOW), tab), false, tab);
});

test("a tab closes once the decision it waited on is taken anywhere, and a tab opened only to read stays", () => {
  const replies = rowsOf("replies");
  const { waiting } = decidedTabs([], replies, seeded("replies").task);
  assert.deepEqual(waiting, ["land"]);
  // The replies were posted and the pull request merged, from the tab or from the chief's card: the Land tab closes.
  assert.deepEqual(decidedTabs(waiting, rowsOf("merged"), seeded("merged").task).decided, ["land"]);
  // A decision still waits in it: the tab stays.
  assert.deepEqual(decidedTabs(waiting, replies, seeded("replies").task).decided, []);
  // On every seed, a tab that still waits never closes, and only a tab that waited can: one opened to read stays.
  for (const name of Object.keys(SEEDS)) {
    const { task } = seeded(name);
    const { decided, waiting: now } = decidedTabs(["intent", "land"], rowsOf(name), task);
    assert.ok(decided.every((tab) => !now.includes(tab) && ["intent", "land"].includes(tab)), name);
    assert.deepEqual(decidedTabs(now, rowsOf(name), task).decided, [], name);
  }
});

test("a new wait keeps the user on their tab only when all that waits is decided there", () => {
  assert.equal(staysOnTab("intent", ["intent"]), true);
  // The Build tab holds the plan and the steps.
  assert.equal(staysOnTab("build", ["plan"]), true);
  // Replies arrive on Land while the user reads Evaluate: the list comes forward.
  assert.equal(staysOnTab("built", ["built", "pulls"]), false);
  assert.equal(staysOnTab("task", ["intent"]), false);
  assert.equal(staysOnTab(null, ["intent"]), false);
  assert.equal(staysOnTab("intent", []), false);
});

test("the Intent tab stays open from one question to the next, and closes once the user agrees the intent", () => {
  const { task, thread } = seeded("interview");
  // Claude maps the next question: none is ready, and the row no longer waits on the user.
  const mapping = { ...task, interview: { ...task.interview!, branches: task.interview!.branches.map((branch) => ({ ...branch, state: "answered" as const, answer: branch.take, settledAt: NOW })) } };
  assert.equal(waitsIn(workflowOf(mapping, thread, NOW), "intent"), false);
  assert.deepEqual(decidedTabs(["intent"], workflowOf(mapping, thread, NOW), mapping).decided, []);
  const agreed = seeded("x-plan-approved");
  assert.deepEqual(decidedTabs(["intent"], workflowOf(agreed.task, agreed.thread, NOW), agreed.task).decided, ["intent"]);
});

test("only the pull request the move names carries Send Claude on: its message is about that one", () => {
  const pull = (repo: string, more: object) => ({ repo, url: `https://github.com/me/${repo}/pull/1`, state: "open", review: "waiting", checks: "passing", ...more });
  const task = taskSchema.parse({ steps: [{ title: "Build it", owner: "claude", state: "done", proof: "seen" }], built: undefined, opened: [pull("api", { checks: "failing" }), pull("web", { conflict: true })] });
  // The api pull request holds the landing in Checks, and its stage row carries the press; web waits on Merge, named under it.
  const rows = flat(workflowOf(task, { working: false, pending: false }, NOW));
  const sends = rows.filter((row) => row.acts === "send").map((row) => [row.key, row.link?.url]);
  assert.deepEqual(sends, [["pull-https://github.com/me/api/pull/1", "https://github.com/me/api/pull/1"]]);
  assert.equal(rows.find((row) => row.key === "land-merge")?.about, "Here already: web pull request: conflicts with its base.");
  assert.match(moveOf(task, { working: false, pending: false }).action?.message ?? "", /api pull request/);
});

test("a plan a step back withdrew reads withdrawn, with why, and its row sends Claude on to propose it again", () => {
  const build = stage("x-plan-withdrawn", "Build");
  assert.equal(build.state, "you");
  assert.match(build.about ?? "", /^Send it on to propose the plan again\. Plan v1 withdrawn: the intent was asked again after this was written/);
  assert.ok(!flat(rowsOf("x-plan-withdrawn")).some((row) => /approve/i.test(`${row.lead ?? ""} ${row.cta ?? ""}`)), "no row asks to approve it");
  assert.equal(moveOf(seeded("x-plan-withdrawn").task, seeded("x-plan-withdrawn").thread).text, "Ask for the plan again");
});

test("a landed task lists only what is left after the landing, keyed after the build's steps, and no two rows share a key", () => {
  for (const name of ["x-landed-after", "landed", "merged"]) assert.equal(stage(name, "Build").rows, undefined, `${name}: Build lists its done steps`);
  assert.equal(stage("landed", "Land").rows, undefined);
  assert.deepEqual(stage("merged", "Land").rows?.map((row) => row.key), ["land-merged"]);
  const { task } = seeded("x-landed-after");
  const first = task.steps.findIndex((step) => step.afterLanding);
  assert.ok(first > 0);
  assert.deepEqual(stage("x-landed-after", "Land").rows?.map((row) => row.key), [`step-${first}`]);
  for (const name of Object.keys(SEEDS)) {
    const keys = flat(rowsOf(name)).map((row) => row.key);
    assert.equal(new Set(keys).size, keys.length, `${name}: ${keys.join(", ")}`);
  }
});

test("a task merged with a step left after it lists only what is left under Land, as one landed on main does", () => {
  const pull = { repo: "shop", url: "https://github.com/me/shop/pull/1", state: "merged", review: "approved", checks: "passing" };
  const task = taskSchema.parse({ steps: [{ title: "Build it", owner: "claude", state: "done", proof: "seen" }, { title: "Clean up", owner: "claude", state: "todo", afterLanding: true }], opened: [pull] });
  const land = workflowOf(task, { working: false, pending: false }, NOW).find((row) => row.title === "Land")!;
  assert.ok(land.rows!.some((row) => row.key === "step-1"), "Land lists the step after the landing");
  for (const row of land.rows!) assert.ok(row.state !== "done" && row.state !== "skipped", `Land lists ${row.title}`);
});

test("Intent lists the brief, each question, asked or to come, and the intent written back, each keyed to its item", () => {
  const { task, thread } = seeded("interview-briefed");
  const rows = workflowOf(task, thread, NOW).find((row) => row.key === "intent")!.rows!;
  const asked = task.interview!.branches.filter((branch) => branch.whose === "user" && (branch.state === "answered" || branch.state === "open"));
  assert.equal(rows[0]!.key, BRIEF_KEY);
  const questions = rows.filter((row) => row.key.startsWith("question-"));
  assert.equal(questions.length, asked.length, "a question to come has its row, not begun");
  assert.ok(questions.some((row) => row.state === "todo"));
  assert.equal(questions.filter((row) => row.state === "you").length, 1);
  assert.ok(questions.filter((row) => row.state === "done").every((row) => row.about));
  const dropped = { ...task, interview: { ...task.interview!, branches: task.interview!.branches.map((branch) => (branch.state === "answered" ? { ...branch, state: "dropped" as const } : branch)) } };
  assert.ok(!workflowOf(dropped, thread, NOW).find((row) => row.key === "intent")!.rows!.some((row) => row.state === "done" && row.key.startsWith("question-")), "a dropped question has no row");
});

test("Evaluate lists each done-when line, the departures and the check of the report that holds now, and none once it is sent back", () => {
  const { task, thread } = seeded("built");
  const rows = workflowOf(task, thread, NOW).find((row) => row.key === "built")!.rows!;
  const lines = task.built!.body.doneWhen;
  assert.deepEqual(rows.filter((row) => row.key.startsWith("done-when-")).map((row) => row.key), [...lines].sort((a, b) => a.line - b.line).map((line) => doneWhenKey(line.line)));
  for (const line of lines) assert.equal(rows.find((row) => row.key === doneWhenKey(line.line))!.state, line.met ? "done" : "stopped");
  assert.equal(rows.find((row) => row.key === DRIFTS_KEY)!.state, "you");
  assert.equal(rows.find((row) => row.key === checkKey(0))!.state, task.built!.ran[0]!.exit === 0 ? "done" : "stopped");
  // A check crunch mode skipped has a row; a project that names none has none.
  const checkOf = (command: string) => workflowOf({ ...task, built: { ...task.built!, ran: [{ ...task.built!.ran[0]!, command, exit: null }] } }, thread, NOW).find((row) => row.key === "built")!.rows!.find((row) => row.key === checkKey(0))?.state;
  assert.deepEqual([checkOf("crunch"), checkOf("none")], ["skipped", undefined]);
  const sentBack = { ...task, built: { ...task.built!, status: "sent-back" as const } };
  assert.equal(workflowOf(sentBack, thread, NOW).find((row) => row.key === "built")!.rows, undefined);
});

test("a fold holds the steps it stands for, in their order", () => {
  const { task, thread } = seeded("x-steps-40q");
  const steps = workflowOf(task, thread, NOW).find((row) => row.key === "build")!.rows!;
  const opened = steps.flatMap((row) => row.folded ?? [row]);
  assert.ok(steps.some((row) => row.folded), "the seed's steps fold");
  assert.deepEqual(opened.map((row) => row.key), task.steps.map((_, index) => `step-${index}`));
});

test("a stage at work opens its own view even before it holds anything to read, where what works on it now shows", () => {
  // The working seed's session builds; with its report not yet written, Evaluate at work still opens.
  const { task, thread } = seeded("working");
  const building = workflowOf(task, thread, NOW).filter((row) => row.state === "working");
  assert.ok(building.length > 0);
  for (const row of building) assert.equal(row.opens, row.key);
  const writing = { ...task, steps: task.steps.map((step) => ({ ...step, state: "done" as const })) };
  const evaluate = workflowOf(writing, thread, NOW).find((row) => row.key === "built")!;
  assert.equal(evaluate.state, "working");
  assert.equal(evaluate.opens, "built");
});

test("a drafted message waits under the stage in hand on every kind of task, with its own row that opens it", () => {
  const under = { "x-message-intent": "Intent", "x-message-plan": "Build", message: "Build", "x-message-built": "Evaluate", "x-message-answer": "Answer" } as const;
  for (const [name, title] of Object.entries(under)) {
    const { task } = seeded(name);
    const rows = rowsOf(name);
    const holder = rows.find((row) => row.rows?.some((each) => each.key === MESSAGE_KEY));
    assert.equal(holder?.title, title, name);
    assert.equal(messageStage(task), title, name);
    const message = holder!.rows!.find((each) => each.key === MESSAGE_KEY)!;
    assert.deepEqual([message.state, message.opens, message.title], ["you", "message", "The message"], name);
    // The stage's row says so: after its own ask when it has one, alone when it asks nothing itself.
    assert.equal(holder!.state, "you", name);
    assert.match(holder!.lead ?? "", holder!.cta ? / A message waits too\.$/ : /^Message drafted, for you to send\.$/, name);
    // Only one row in the list opens the message.
    assert.equal(flat(rows).filter((row) => row.opens === "message").length, 1, name);
  }
  // An answer that waits keeps its own press, and the message waits beside it.
  assert.deepEqual([stage("x-message-answer", "Answer").lead, stage("x-message-answer", "Answer").cta], [`${stage("answer", "Answer").lead} A message waits too.`, "See the answer"]);
  // A mechanic task has no stages: the message is a row of its own, before the report.
  const mechanic = rowsOf("x-message-mechanic");
  assert.equal(messageStage(seeded("x-message-mechanic").task), null);
  const at = mechanic.findIndex((row) => row.key === MESSAGE_KEY);
  assert.ok(at >= 0 && mechanic[at]!.opens === "message" && mechanic[at + 1]!.title === "Report");
});

test("a message that no longer waits (sent, sent back, withdrawn, dropped) or is deferred has no row, one on a paused or stopped task keeps it, and a task without one lists none", () => {
  for (const name of Object.keys(SEEDS)) {
    const { task } = seeded(name);
    if (task.outgoing?.status !== "waiting") assert.ok(!flat(rowsOf(name)).some((row) => row.opens === "message"), name);
  }
  const { task, thread } = seeded("message");
  const over = outgoingArtifactSchema.shape.status.options.filter((status) => status !== "waiting");
  assert.ok(over.length > 0);
  for (const status of over) {
    const settled = taskSchema.parse({ ...task, outgoing: { ...task.outgoing!, status } });
    assert.ok(!flat(workflowOf(settled, thread, NOW)).some((row) => row.opens === "message"), status);
  }
  const hold = { by: "user" as const, why: "Later.", at: NOW, resumes: "user" as const, quote: null };
  for (const how of ["paused", "stopped"] as const) assert.equal(flat(workflowOf(taskSchema.parse({ ...task, hold: { ...hold, how } }), thread, NOW)).filter((row) => row.opens === "message").length, 1, how);
  const deferred = { ...task, hold: { ...hold, how: "deferred" as const } };
  assert.ok(!flat(workflowOf(taskSchema.parse(deferred), thread, NOW)).some((row) => row.opens === "message"));
});

test("a drafted message waits under the last stage once every stage is over, and a closed task lists none", () => {
  for (const [name, title] of [["merged", "Land"], ["landed", "Land"], ["x-answer-agreed", "Answer"], ["x-answer-built", "Answer"]] as const) {
    const { task, thread } = seeded(name);
    const drafted = taskSchema.parse({ ...task, outgoing: seedTask("message").outgoing });
    const rows = workflowOf(drafted, thread, NOW);
    const holder = rows.find((row) => row.rows?.some((each) => each.key === MESSAGE_KEY));
    assert.equal(holder?.title, title, name);
    assert.equal(messageStage(drafted), title, name);
    assert.deepEqual([holder!.state, holder!.lead], ["you", "Message drafted, for you to send."], name);
    assert.ok(!flat(workflowOf(drafted, { ...thread, archived: true }, NOW)).some((row) => row.opens === "message"), `${name}: closed`);
  }
});

test("a drafted message brings the list forward, whatever tab the user is on", () => {
  assert.equal(staysOnTab("build", ["task"], true), false);
  assert.equal(staysOnTab("build", ["task"]), true);
});

// ── One rule places a question: the row that says it, the pane that draws it and the press that opens it ──

const QUESTION = { id: "ask", question: "Do both fixes ship?", options: [{ label: "Yes", effect: "Both." }, { label: "No", effect: "One." }], status: "waiting", askedAt: 1, command: null };
const GO = { ...QUESTION, id: "go", question: "Run the backfill?", command: "aws s3 ls" };
test("a question or a Go is said on the row of the stage whose pane draws it, in every stage and kind of task, and on no other", () => {
  const stages = new Set<string>();
  for (const name of Object.keys(SEEDS)) {
    const { task: seed, thread } = seeded(name);
    if (thread.archived || seed.kind === "mechanic" || isDeferredHold(seed.hold)) continue;
    for (const asked of [[QUESTION], [GO], [GO, QUESTION], [QUESTION, { ...QUESTION, id: "ask2" }]]) {
      for (const state of [thread, { ...thread, working: true }, { ...thread, working: false, pending: true }]) {
        const task = taskSchema.parse({ ...seed, decisions: asked });
        const says = `${name}: ${asked.map((each) => each.id).join("+")}`;
        const rows = workflowOf(task, state, NOW);
        const holder = rows.filter((row) => row.asks);
        assert.equal(holder.length, 1, says);
        const [drawn] = asksOf(task, state.working).filter(({ entry }) => entry.kind === "question" || entry.kind === "go");
        assert.ok(drawn, `${says}: a stage draws it`);
        assert.equal(holder[0]!.opens, tabOfPane(shownPane(task, drawn.entry.pane)), `${says}: its press opens the stage that draws it`);
        assert.notEqual(holder[0]!.state, "done", says);
        assert.match(holder[0]!.lead!, asked.some((each) => each.command === null) ? /[Qq]uestion/ : /Go/, says);
        // The question comes before a Go on the row and in the pane alike.
        assert.equal(drawn.entry.kind, asked.some((each) => each.id === "ask") ? "question" : "go", says);
        assert.ok(!rows.some((row) => !row.asks && /Do both fixes|Run the backfill/.test(`${row.lead} ${row.about}`)), `${says}: no other row repeats it`);
        assert.equal(waitsIn(rows, holder[0]!.opens!), true, says);
        stages.add(`${STAGES[stageInHand(task, false)] ?? "over"}>${holder[0]!.key}`);
      }
    }
  }
  // The seeds reach a question before the plan, and one on Build with each later stage in hand or every stage over.
  for (const each of ["Intent>intent", "Build>build", "Evaluate>build", "Land>build", "over>build"]) assert.ok(stages.has(each), `${each} in ${[...stages].join(", ")}`);
});

test("a held task that a question waits on keeps its Resume press and says the question waits too", () => {
  const { task, thread } = seeded("question");
  const held = { ...task, hold: { by: "user" as const, how: "paused" as const, why: "Later.", at: NOW, resumes: "user" as const, quote: null } };
  const build = workflowOf(held, thread, NOW).find((row) => row.key === "build")!;
  assert.deepEqual([build.acts, build.cta], ["resume", "Resume"]);
  assert.match(build.lead!, / A question waits too\.$/);
});

test("a merge that waits while the build is in hand again is said on Land", () => {
  const pull = { repo: "shop", url: "https://github.com/me/shop/pull/1", state: "open", review: "approved", checks: "passing" };
  const task = taskSchema.parse({ steps: [{ title: "Build it", owner: "claude", state: "done", proof: "seen" }], opened: [pull], reopened: { at: 1, why: "A change." } });
  const land = workflowOf(task, { working: false, pending: false }, NOW).find((row) => row.key === "land")!;
  assert.ok(stageInHand(task, false) < 3, "an earlier stage is in hand");
  assert.deepEqual([land.state, land.lead, land.cta, land.opens], ["you", "Merge shop.", "See the pull request", "land"]);
});
