// What asks the user is one closed list (asks.ts): a heavy plan, the one-way
// acts, and a question of theirs. Fixture tasks raise each kind, and a task
// runs from its begin to an opened pull request with only the listed presses.
import { test } from "node:test";
import assert from "node:assert/strict";

import { acceptConfirm, ASK_LIST, asksOf, planConfirm } from "../read/asks.js";
import { queueOf } from "../read/queue.js";
import { ticketProblems } from "../read/tickets.js";
import { repliesArtifactSchema, taskSchema, WaitsOn, type Task } from "../model/index.js";
import { alreadySent, moveOf, pullName, pullStateOf, pullWaitOf, rowHint, sentKeyOf, ThreadTurn, threadTurnOf } from "../read/move.js";
import plugin from "../server.js";
import { BRIEF, DRAWN, GROUNDING, workHost } from "./support/host.js";
import { threadsOf } from "./support/threads.js";

const kinds = (task: Task, working = false) => asksOf(task, working).map((each) => each.entry.kind);
const question = (id: string, command: string | null = null) => ({
  id,
  question: `Question ${id}?`,
  options: [{ label: "Yes", effect: "It goes." }, { label: "No", effect: "It stays." }],
  reversible: true,
  status: "waiting",
  askedAt: 1,
  command,
});
const PLAN_BODY = {
  intent: "The shop exports its entries.",
  context: [{ text: "No export exists." }],
  approach: [{ text: "Add an export." }],
  steps: [{ title: "Build the export", owner: "claude" }],
  ...DRAWN, risk: { reversible: true, undo: "A revert undoes it.", reach: "The shop only." },
};
const BUILT_BODY = {
  ...DRAWN, drafts: [], outcome: "It exports.",
  approach: ["The page reads the prices from the shop."],
  changes: [{ text: "An export." }],
  tryIt: ["Export a month."],
  visible: false,
  doneWhen: [{ line: 1, met: true, proof: "The page listed each price.", evidence: [{ kind: "run", command: "curl -s localhost:3000/prices", output: "coffee 2.00" }] }],
  reviewedBy: [{ agent: "verification-skeptic", verdict: "Holds." }],
};
const ANSWER_BODY = { answer: "Both apps sign in by email code.", findings: [{ text: "iOS signs in by code.", source: "Login.swift:4" }], read: ["The login code."] };
const PULL = { repo: "shop", url: "https://github.com/me/shop/pull/1", state: "open" };
const BUDGET = { who: "the GitHub Actions budget", evidence: "The job was not started because the spending limit was reached: https://github.com/me/shop/actions/runs/1", run: "abc\nrun-1", at: 5 };
/** Failing checks a session recorded as waiting on someone outside the task, on the run that still fails. */
const OUTSIDE = { checks: "failing", failedRun: "abc\nrun-1", outside: BUDGET };

test("the list holds only what the closed list names, and a one-way act in the user's name takes two presses", () => {
  for (const entry of ASK_LIST) {
    assert.ok(["a question of yours", "a heavy plan", "a one-way act", "an answer of yours"].includes(entry.is), entry.kind);
  }
  const twoPresses = ASK_LIST.filter((entry) => entry.presses === 2).map((entry) => entry.kind);
  assert.deepEqual(twoPresses, ["question", "go", "plan", "built", "open", "post", "send", "merge"]);
  // Under Automatic the chief takes what a revert undoes, and the Accept that lands on main, which the user let it take:
  // never a Go, an open, a post, a message, a merge, nor an answer task's answer. The plugin pushes a session's fix itself.
  assert.deepEqual(ASK_LIST.filter((entry) => entry.automatic).map((entry) => entry.kind), ["question", "answer", "plan", "built"]);
});

test("fixture tasks raise each kind of ask, in the order the user takes them", () => {
  const cases: [string, unknown, string[]][] = [
    ["a question", { decisions: [question("q1")] }, ["question"]],
    ["a go card", { decisions: [question("g1", "npm run migrate")] }, ["go"]],
    ["a waiting plan", { plan: { kind: "plan", version: 1, status: "waiting", body: PLAN_BODY } }, ["plan"]],
    ["a plan in force", { plan: { kind: "plan", version: 1, status: "approved", by: "plugin", body: PLAN_BODY } }, []],
    ["a report to accept", { built: { kind: "built", version: 1, status: "waiting", body: BUILT_BODY } }, ["built"]],
    ["a report that proceeded", { built: { kind: "built", version: 1, status: "approved", by: "plugin", body: BUILT_BODY } }, []],
    ["an answer to agree with", { kind: "answer", answer: { kind: "answer", version: 1, status: "waiting", body: ANSWER_BODY } }, ["agree"]],
    ["an answer replied to", { kind: "answer", answer: { kind: "answer", version: 1, status: "sent-back", note: "x", body: ANSWER_BODY } }, []],
    ["drafts to open", { pulls: { kind: "pulls", version: 1, status: "waiting", body: { pulls: [{ repo: "shop", title: "feat: export", why: "x", changes: ["x"], ...DRAWN, risk: { reversible: true, undo: "x", reach: "x" } }] } } }, ["open"]],
    ["replies to post", { replies: { kind: "replies", version: 1, status: "waiting", body: { repo: "shop", replies: [{ thread: "t1", where: "a.ts:1", comment: "x", reply: "Done." }] } } }, ["post"]],
    ["a correction alone to post", { replies: { kind: "replies", version: 1, status: "waiting", body: { repo: "shop", replies: [], description: [{ was: "x", now: "y" }] } } }, ["post"]],
    ["an approved pull request", { opened: [{ ...PULL, review: "approved", checks: "passing" }] }, ["merge"]],
    ["an approved one whose text differs from its draft", { opened: [{ ...PULL, review: "approved", checks: "passing", differs: { title: "Older", body: null, reviewers: [], refused: null } }] }, ["merge"]],
    ["an approved draft pull request", { opened: [{ ...PULL, state: "draft", review: "approved", checks: "passing" }] }, []],
    ["one a branch rule blocks", { opened: [{ ...PULL, review: "approved", checks: "passing", blocked: true }] }, []],
    ["one with an unanswered comment", { opened: [{ ...PULL, review: "approved", checks: "passing", comments: threadsOf(1) }] }, []],
    ["one that conflicts with its base", { opened: [{ ...PULL, review: "approved", checks: "passing", conflict: true }] }, []],
    ["one a reviewer asked to change", { opened: [{ ...PULL, review: "approved", checks: "passing", changesAsked: true }] }, []],
    ["one with commits to push, the plugin's", { opened: [{ ...PULL, review: "approved", checks: "passing", conflict: true, push: { from: "a", to: "b", forced: true } }] }, []],
    ["a question and a plan", { decisions: [question("q1")], plan: { kind: "plan", version: 1, status: "waiting", body: PLAN_BODY } }, ["question", "plan"]],
  ];
  for (const [what, fixture, expected] of cases) assert.deepEqual(kinds(taskSchema.parse(fixture)), expected, what);
});

test("a merge waits until the session rests; the other asks show while it works", () => {
  const task = taskSchema.parse({ decisions: [question("q1")], opened: [{ ...PULL, review: "approved", checks: "passing" }] });
  assert.deepEqual(kinds(task), ["question", "merge"]);
  assert.deepEqual(kinds(task, true), ["question"]);
});

test("a plan, a report, an answer or an intent written back leaves On you while its session works, and comes back at its rest", () => {
  const stated = { ask: "Add an export", branches: [], changedAt: 2, understanding: { purpose: "Export as CSV.", done: ["A CSV downloads."] }, statedAt: 3 };
  const waiting = {
    plan: taskSchema.parse({ plan: { kind: "plan", version: 1, status: "waiting", body: PLAN_BODY } }),
    built: taskSchema.parse({ built: { kind: "built", version: 1, status: "waiting", body: BUILT_BODY } }),
    agree: taskSchema.parse({ kind: "answer", answer: { kind: "answer", version: 1, status: "waiting", body: { answer: "The shop exports nothing yet.", findings: [{ text: "No export route exists.", source: "routes.ts:4" }], read: ["The export page."] } } }),
    intent: taskSchema.parse({ interview: stated }),
  };
  for (const [name, task] of Object.entries(waiting)) {
    assert.equal(moveOf(task, { working: true, pending: false }).group, "working", name);
    assert.equal(moveOf(task, { working: false, pending: false }).group, "needs-you", name);
  }
  // A Go beside a waiting report: the Go is an act of its own in On you, and the report joins it only at the rest.
  const both = taskSchema.parse({ decisions: [question("g1", "git push")], built: waiting.built.built });
  const items = (status: string, working: boolean) =>
    queueOf([{ thread: { id: "thr_t", parentThreadId: null, hasPendingInteraction: false, status }, task: both, move: moveOf(both, { working, pending: false }) }], null).map((each) => each.item.key);
  assert.deepEqual(items("active", true), ["question:g1"]);
  assert.deepEqual(items("idle", false), ["question:g1", "built:1"]);
});

test("the move is the first ask, in its pane", () => {
  const task = taskSchema.parse({ opened: [{ ...PULL, review: "approved", checks: "passing" }] });
  const move = moveOf(task, { working: false, pending: false });
  assert.deepEqual([move.group, move.text, move.tab], ["needs-you", "Merge shop", "pulls"]);
  assert.equal(moveOf(task, { working: true, pending: false }).group, "working");
});

test("a conflict sends the session to rebase on its base, and to push nothing: the plugin pushes it", () => {
  const task = taskSchema.parse({ opened: [{ ...PULL, review: "approved", checks: "running", conflict: true, base: "develop", comments: threadsOf(1) }] });
  const move = moveOf(task, { working: false, pending: false });
  assert.deepEqual([move.group, move.text], ["needs-you", "Rebase shop on develop"]);
  assert.match(move.action?.message ?? "", /rebase the branch on origin\/develop, resolve each conflict/);
  assert.match(move.action?.message ?? "", /Push nothing: the plugin pushes the rebase, with a lease, once you rest/);
});

test("a change request with no comment and no commit after it sends the session on; one answered by a commit waits", () => {
  const asked = taskSchema.parse({ opened: [{ ...PULL, review: "changes", checks: "passing", changesAsked: true }] });
  const move = moveOf(asked, { working: false, pending: false });
  assert.deepEqual([move.group, move.text], ["needs-you", "Answer the change request on shop"]);
  assert.match(move.action?.message ?? "", /Post nothing: the plugin pushes your commits once you rest/);
  const answered = taskSchema.parse({ opened: [{ ...PULL, review: "changes", checks: "passing" }] });
  assert.deepEqual(moveOf(answered, { working: false, pending: false }).text, "Review: reviewer looks again");
});

test("each open pull request's wait is its row's, and the task's move names the Land tab for it", () => {
  const cases: [string, Record<string, unknown>, string | null, string | null][] = [
    ["checks running", { checks: "running" }, "checks", "Checks: running"],
    ["approved, checks running, a branch rule", { review: "approved", checks: "running", blocked: true }, "checks", "Checks: running"],
    ["approved, a branch rule", { review: "approved", checks: "passing", blocked: true }, "blocked", "Merge: a branch rule blocks shop"],
    ["changes asked and answered", { review: "changes", checks: "passing" }, "again", "Review: reviewer looks again"],
    ["review asked", { review: "waiting", checks: "passing" }, "review", "Review: reviewer's turn"],
    ["no review asked", { review: "none", checks: "none" }, null, "Merge: no review asked"],
    ["approved, nothing holds it", { review: "approved", checks: "passing" }, null, "Merge shop"],
    ["approved, its text differs from its draft", { review: "approved", checks: "passing", differs: { title: "Older", body: null, reviewers: [], refused: null } }, null, "Settle the text of shop, then merge"],
    ["checks failing", { review: "waiting", checks: "failing" }, null, "Fix the checks on shop"],
    ["checks failing, waiting outside the task", { review: "waiting", ...OUTSIDE }, "outside", "Checks: GitHub Actions…"],
    ["checks failing on a new run since the wait", { review: "waiting", ...OUTSIDE, failedRun: "abc\nrun-2" }, null, "Fix the checks on shop"],
    ["checks failing on a new commit since the wait", { review: "waiting", ...OUTSIDE, failedRun: "def\nrun-1" }, null, "Fix the checks on shop"],
    ["one of the failed checks passing on a re-run", { review: "waiting", ...OUTSIDE, outside: { ...BUDGET, run: "abc\nrun-0\nrun-1" } }, "outside", "Checks: GitHub Actions…"],
    ["a wait whose who repeats the word", { review: "waiting", ...OUTSIDE, outside: { ...BUDGET, who: "Waits on the DevOps team" } }, "outside", "Checks: the DevOps team"],
    ["checks passing after the wait", { review: "waiting", ...OUTSIDE, checks: "passing", failedRun: null }, "review", "Review: reviewer's turn"],
    ["a conflict while the checks wait outside", { review: "waiting", ...OUTSIDE, conflict: true }, null, "Rebase shop on main"],
    ["a conflict", { review: "waiting", checks: "running", conflict: true }, null, "Rebase shop on main"],
    ["a comment", { review: "waiting", checks: "running", comments: threadsOf(1) }, null, "Answer 1 review comment on shop"],
    ["a change request", { review: "changes", checks: "running", changesAsked: true }, null, "Answer the change request on shop"],
    ["commits to push", { review: "waiting", checks: "running", push: { from: "a", to: "b", forced: false } }, "checks", "The plugin pushes shop"],
    ["merged", { state: "merged", review: "waiting", checks: "running" }, null, null],
  ];
  for (const [what, fields, wait, text] of cases) {
    const task = taskSchema.parse({ opened: [{ ...PULL, ...fields }] });
    assert.equal(pullWaitOf(task.opened[0]!), wait, what);
    const move = moveOf(task, { working: false, pending: false });
    if (text !== null) assert.equal(move.text, text, what);
  }
});

test("a wait outside the task holds the move from its record's time, and the merge stays refused", () => {
  const task = taskSchema.parse({ opened: [{ ...PULL, review: "approved", ...OUTSIDE }] });
  const move = moveOf(task, { working: false, pending: false });
  assert.deepEqual([move.group, move.since, move.action], ["waiting", BUDGET.at, null]);
  assert.deepEqual(kinds(task), []);
});

test("several open pull requests: the row names the stage of the one furthest behind, and the wait of a pull request in it", () => {
  const text = (...fields: Record<string, unknown>[]) =>
    moveOf(taskSchema.parse({ opened: fields.map((each, index) => ({ ...PULL, repo: `r${index}`, ...each })) }), { working: false, pending: false }).text;
  assert.equal(text({ review: "changes" }, { checks: "running" }), "Checks: running");
  assert.equal(text({ review: "waiting" }, { review: "changes" }), "Review: reviewer looks again");
  assert.equal(text({ checks: "running" }, { review: "approved", blocked: true }), "Checks: running", "the branch rule waits ahead, in Merge");
  assert.equal(text({ review: "approved", blocked: true }, { review: "approved", blocked: true, repo: "r9" }), "Merge: a branch rule blocks r0");
});

test("each open review conversation reads the reviewer's turn, Claude drafting, or the user's to post the drafted reply", () => {
  const [answered] = threadsOf(1, WaitsOn.reviewer);
  const [first, second] = threadsOf(2);
  const reply = (thread: string) => ({ thread, where: "src/shop.ts:1", comment: "Name it.", reply: "Named it.", reviewer: null });
  const replies = (status: string, repo = "shop") =>
    repliesArtifactSchema.parse({ kind: "replies", version: 1, status, body: { repo, replies: [reply(first!.thread)] } });
  assert.equal(threadTurnOf(answered!, "shop", replies("waiting")), ThreadTurn.reviewer);
  assert.equal(threadTurnOf(first!, "shop", null), ThreadTurn.drafting);
  assert.equal(threadTurnOf(first!, "shop", replies("waiting")), ThreadTurn.post);
  assert.equal(threadTurnOf(second!, "shop", replies("waiting")), ThreadTurn.drafting, "no reply drafted for it");
  assert.equal(threadTurnOf(first!, "kit", replies("waiting", "kit")), ThreadTurn.post);
  assert.equal(threadTurnOf(first!, "shop", replies("waiting", "kit")), ThreadTurn.drafting, "the replies answer another repo");
  assert.equal(threadTurnOf(first!, "shop", replies("sent-back")), ThreadTurn.drafting, "the user sent the replies back");
});

test("a pull request's row names it once and says each fact of its state once", () => {
  const row = (fields: Record<string, unknown>) => {
    const pull = taskSchema.parse({ opened: [{ ...PULL, number: 7, ...fields }] }).opened[0]!;
    return [pullName(pull), pullStateOf(pull).group, pullStateOf(pull).text, rowHint(pull)];
  };
  const cases: [string, Record<string, unknown>, (string | null)[]][] = [
    ["merged", { state: "merged", review: "approved" }, ["shop #7", "resting", "Merged", null]],
    ["closed", { state: "closed" }, ["shop #7", "resting", "Closed", null]],
    ["checks fail", { checks: "failing", review: "waiting" }, ["shop #7", "needs-you", "Checks fail", null]],
    ["checks fail, waiting outside the task", { ...OUTSIDE, review: "waiting" },
      ["shop #7", "waiting", "Checks fail, waits on the GitHub Actions budget", BUDGET.evidence]],
    ["checks fail and conflict while the wait holds", { ...OUTSIDE, conflict: true, review: "waiting" }, ["shop #7", "needs-you", "Checks fail, conflicts with its base", null]],
    ["checks fail on a new run since the wait", { ...OUTSIDE, failedRun: "abc\nrun-2", review: "waiting" }, ["shop #7", "needs-you", "Checks fail", null]],
    ["several of the user's facts", { checks: "failing", conflict: true, comments: threadsOf(2), changesAsked: true, review: "changes" },
      ["shop #7", "needs-you", "Checks fail, conflicts with its base, 2 unresolved comments, a reviewer asked for changes", null]],
    ["a draft waiting on review", { state: "draft", checks: "passing", review: "waiting" }, ["shop #7", "waiting", "Draft, waits on the reviewer", null]],
    ["changes asked and answered", { checks: "passing", review: "changes" }, ["shop #7", "waiting", "Waits on the reviewer to look again", null]],
    ["checks running", { checks: "running", review: "waiting" }, ["shop #7", "waiting", "Waits on the checks", null]],
    ["a branch rule", { checks: "passing", review: "approved", blocked: true },
      ["shop #7", "waiting", "A branch rule blocks the merge", "Its page on GitHub names the rule, often a conversation left unresolved."]],
    ["a branch rule before any review", { checks: "passing", review: "none", blocked: true },
      ["shop #7", "resting", "No review asked", "A branch rule blocks the merge. Its page on GitHub names the rule, often a conversation left unresolved."]],
    ["a branch rule while the checks run", { checks: "running", review: "approved", blocked: true }, ["shop #7", "waiting", "Waits on the checks", null]],
    ["one comment", { checks: "passing", review: "waiting", comments: threadsOf(1) }, ["shop #7", "needs-you", "1 unresolved comment", null]],
    ["comments the user answered, one waiting on them", { checks: "passing", review: "waiting", comments: [...threadsOf(2, WaitsOn.reviewer), ...threadsOf(1)] },
      ["shop #7", "needs-you", "3 unresolved comments", null]],
    ["comments the user answered, waiting on the reviewer", { checks: "passing", review: "waiting", comments: threadsOf(2, WaitsOn.reviewer) }, ["shop #7", "waiting", "Waits on the reviewer", null]],
    ["approved", { checks: "passing", review: "approved" }, ["shop #7", "resting", "Approved", null]],
    ["no review asked", { checks: "passing", review: "none" }, ["shop #7", "resting", "No review asked", null]],
    ["commits to push", { checks: "passing", review: "waiting", push: { from: "a", to: "b", forced: false } }, ["shop #7", "waiting", "Waits on the reviewer", null]],
    ["no number yet", { number: null, review: "waiting" }, ["shop pull request", "waiting", "Waits on the reviewer", null]],
  ];
  for (const [what, fields, expected] of cases) assert.deepEqual(row(fields), expected, what);
});

// ── A task from its begin to an opened pull request ─────────────────────

const TASK = "thr_task";

test("a task runs from its begin to an opened pull request, and the only press on the way is Open", async (t) => {
  const { bb, harness } = workHost(t, {
    settings: { projects: JSON.stringify({ "/code/shop": { landing: "pull-request", check: "npm test" } }) },
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_shop", environmentId: "env_1", title: threadId, status: "idle", archivedAt: null }),
        update: async () => ({}),
        list: async () => [],
        send: async () => ({}),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: "/worktrees/task", managed: true, isWorktree: true, defaultBranch: "main" }) },
      projects: { list: async () => [{ id: "proj_shop", name: "shop", sources: [{ type: "local_path", hostId: "host_1", path: "/code/shop" }] }] },
    } as never,
    experimental_callHostRpc: ({ method }: { method: string }) => {
      if (method === "repoRoot") return { root: "/worktrees/task", checkout: "/code/shop", name: "shop", branch: "task" };
      if (method === "checkStart") return { files: 0, commit: "abc1234", job: { state: "ended", exit: 0, output: "12 pass" } };
      if (method === "checkWait") return { state: "ended", exit: 0, output: "12 pass" };
      if (method === "readFiles") return { files: [] };
      if (method === "pullTemplate") return null;
      if (method === "remoteOf") return { origin: "https://github.com/me/shop.git" };
      if (method === "openPull") return { url: "https://github.com/me/shop/pull/1", number: 1, adopted: false, differs: null };
      if (method === "pullStatus") return { url: "https://github.com/me/shop/pull/1", number: 1, state: "open", checks: "running", review: "none", comments: [], blocked: false };
      throw new Error(`no host method ${method} in this test`);
    },
  } as never);
  await plugin(bb);
  const presses: string[] = [];
  const call = async (tool: string, input: Record<string, unknown>) => {
    const result = await harness.callAgentTool(tool, input, { threadId: TASK });
    assert.equal(typeof result, "string", `${tool}: ${JSON.stringify(result)}`);
    const task = (await harness.callRpc("task_get", { threadId: TASK } as never)) as Task;
    presses.push(...kinds(task));
    return task;
  };
  await call("visor_begin", { title: "Export the entries" });
  await call("visor_ground", GROUNDING);
  await call("visor_brief", BRIEF);
  await call("visor_intent", { ask: "Export the time entries as CSV", asStated: true });
  await call("visor_propose_plan", { ...PLAN_BODY, stakes: { approachOpen: false, wideReach: false }, changesData: false, renames: [], realSystems: [] });
  await call("visor_step", { number: 1, state: "doing" });
  await call("visor_step", { number: 1, state: "done", proof: "The export test passed." });
  await call("visor_report_built", BUILT_BODY);
  const drafted = await call("visor_propose_pulls", {
    pulls: [{ repo: "shop", title: "feat: export the time entries", why: "The accountant needs them.", changes: ["A CSV export."], ...DRAWN, risk: { reversible: true, undo: "A revert undoes it.", reach: "The shop only." } }],
  });
  assert.deepEqual(presses, ["open"]);
  assert.equal(ASK_LIST.find((entry) => entry.kind === "open")?.presses, 2);
  // The user's Open: the pull request opens, and nothing more waits on them.
  const opened = (await harness.callRpc("pulls_decide", { threadId: TASK, version: drafted.pulls?.version ?? 0, decision: "approve", note: null } as never)) as Task;
  assert.deepEqual(opened.opened.map((pull) => pull.url), ["https://github.com/me/shop/pull/1"]);
  assert.deepEqual(kinds(opened), []);
});

test("a plan's Approve takes a second press when the plan is heavy or a revert does not undo it, whatever its tier", () => {
  const decision = { plain: "Who sends the money back?", question: "Who refunds?", options: [{ label: "A manager", effect: "It waits." }, { label: "Anyone", effect: "It runs." }] };
  const reversible = { reversible: true, undo: "A revert undoes it.", reach: "The shop.", unverified: [] };
  const oneWay = { ...reversible, reversible: false };
  assert.equal(planConfirm({ decisions: [decision], risk: reversible }, "light"), null);
  assert.equal(planConfirm({ decisions: [decision], risk: reversible }, "medium"), null);
  assert.equal(planConfirm({ decisions: [decision, decision], risk: reversible }, "heavy"), "Press Confirm to approve this plan with the 2 options you picked.");
  assert.equal(planConfirm({ decisions: [decision], risk: reversible }, "heavy"), "Press Confirm to approve this plan with the option you picked.");
  assert.equal(planConfirm({ decisions: [], risk: oneWay }, "light"), "Press Confirm to approve this plan.");
});

test("Accept takes a second press when it lands on main, met or not, and when it accepts a line not met", () => {
  assert.equal(acceptConfirm(false, 0), null);
  assert.equal(acceptConfirm(true, 0), "Press Confirm to land on main: once pushed, a revert does not undo it.");
  assert.equal(acceptConfirm(false, 1), "1 done-when line is not met. Press Confirm to accept it as it is.");
  assert.equal(acceptConfirm(true, 2), "2 done-when lines are not met. Press Confirm to land on main: once pushed, a revert does not undo it.");
});

test("a ticket problem shows once, with the tickets it reached only when it did not reach them all", () => {
  const ticket = (key: string, problem: string | null, notTaken: string | null = null) =>
    ({ key, summary: "", status: "", text: "", url: null, problem, notTaken, readAt: null, links: [], comments: [], attachments: [] });
  const gap = "Not read: no tracker named.";
  assert.deepEqual(ticketProblems([ticket("SHOP-1", gap), ticket("SHOP-2", gap), ticket("SHOP-3", gap)], null), [{ text: gap, keys: [] }]);
  assert.deepEqual(ticketProblems([ticket("SHOP-1", gap), ticket("SHOP-2", null, "Not taken: assigned to Sam.")], null), [
    { text: gap, keys: ["SHOP-1"] },
    { text: "Not taken: assigned to Sam.", keys: ["SHOP-2"] },
  ]);
  assert.deepEqual(ticketProblems([ticket("SHOP-1", null)], null), []);
  // The own card's description problem names its card, and comes after the tickets' own.
  const kept = "SHOP-1 holds a description the plugin did not write, so the plugin left it as it is.";
  assert.deepEqual(ticketProblems([ticket("SHOP-1", gap), ticket("SHOP-2", null)], { key: "SHOP-1", text: "", problem: kept }), [
    { text: gap, keys: ["SHOP-1"] },
    { text: kept, keys: [] },
  ]);
  assert.deepEqual(ticketProblems([ticket("SHOP-1", null)], { key: "SHOP-1", text: "Built.", problem: null }), []);
});

test("an approve that carries a note is refused on every pane, and what it decides stays waiting", async (t) => {
  const waiting = { version: 1, status: "waiting" };
  const pull = { repo: "shop", title: "feat: export", why: "x", changes: ["x"], ...DRAWN, risk: { reversible: true, undo: "x", reach: "x" } };
  const reply = { thread: "t1", where: "a.ts:1", comment: "x", reply: "Done." };
  const panes = [
    ["plan_decide", "plan", { kind: "plan", ...waiting, body: PLAN_BODY }, { choices: [] }],
    ["built_decide", "built", { kind: "built", ...waiting, body: BUILT_BODY }, { drifts: [] }],
    ["answer_decide", "answer", { kind: "answer", ...waiting, body: ANSWER_BODY }, {}],
    ["pulls_decide", "pulls", { kind: "pulls", ...waiting, body: { pulls: [pull] } }, {}],
    ["replies_decide", "replies", { kind: "replies", ...waiting, body: { repo: "shop", replies: [reply] } }, { kept: [] }],
  ] as const;
  const sent: string[] = [];
  const closed: string[] = [];
  const hostCalls: string[] = [];
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_shop", environmentId: "env_1", title: threadId, status: "idle", archivedAt: null }),
        update: async () => ({}),
        list: async () => [],
        send: async ({ input }: { input: { text: string }[] }) => void sent.push(input[0]?.text ?? ""),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
        archive: async ({ threadId }: { threadId: string }) => (closed.push(threadId), { archivedThreadIds: [threadId] }),
      },
    } as never,
    experimental_callHostRpc: ({ method }: { method: string }) => {
      hostCalls.push(method);
      throw new Error(`no host method ${method} in this test`);
    },
  } as never);
  for (const [, kind, artifact] of panes) await bb.storage.kv.set(`task:${kind}`, taskSchema.parse({ title: kind, [kind]: artifact }));
  await bb.storage.kv.set("index", panes.map(([, kind]) => kind));
  await plugin(bb);
  for (const [method, kind, , extra] of panes) {
    const press = harness.callRpc(method, { threadId: kind, version: 1, decision: "approve", note: "Why this way?", ...extra } as never);
    await assert.rejects(press, /A note goes back to the session with Send back or Reply/, method);
    const task = (await harness.callRpc("task_get", { threadId: kind } as never)) as Task;
    assert.equal(task[kind]?.status, "waiting", kind);
  }
  assert.deepEqual(closed, []);
  assert.deepEqual(sent, []);
  assert.deepEqual(hostCalls, []);
});

test("a move on a pull request's break is keyed by what broke it: a new run, head or comment is a new move to send", () => {
  const keyOf = (fields: Record<string, unknown>) => sentKeyOf(moveOf(taskSchema.parse({ opened: [{ ...PULL, ...fields }] }), { working: false, pending: false }));
  const failing = { review: "waiting", checks: "failing", head: "a", failedRun: "a\nrun-1" };
  assert.notEqual(keyOf(failing), keyOf({ ...failing, head: "b", failedRun: "b\nrun-2" }));
  assert.equal(keyOf(failing), keyOf({ ...failing }));
  assert.notEqual(keyOf({ review: "waiting", comments: threadsOf(1) }), keyOf({ review: "waiting", comments: threadsOf(2) }));
  assert.notEqual(keyOf({ conflict: true, head: "a" }), keyOf({ conflict: true, head: "b" }));
  assert.notEqual(keyOf({ review: "changes", changesAsked: true, head: "a" }), keyOf({ review: "changes", changesAsked: true, head: "b" }));
  assert.equal(alreadySent(keyOf(failing), moveOf(taskSchema.parse({ opened: [{ ...PULL, ...failing }] }), { working: false, pending: false })), true);
});
