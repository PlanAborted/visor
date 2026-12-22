// What a question holds (held.ts): a report, an answer or pull request drafts ask for no approval while a question
// waits on the user, or while the session works on its answer. The rule is read on fixture tasks, then pressed through
// the whole plugin on the SDK's fake host.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import { asksOf } from "../read/asks.js";
import { heldBy, HeldBy, heldLine, questionHoldRefusal, settlingOf } from "../read/held.js";
import { itemOf, moveOf, stageInHand, STAGES, waitingKey, type ThreadState } from "../read/move.js";
import { DRIFTS_KEY, workflowOf, type StepRow } from "../read/workflow.js";
import { withdrawLater } from "../read/withdraw.js";
import { taskSchema, type Task } from "../model/index.js";
import plugin from "../server.js";
import { BRIEF, call, DRAWN, refusal, workHost } from "./support/host.js";
import { until } from "./support/until.js";

const TASK = "thr_task";
const NOW = 10_000;
const REST: ThreadState = { working: false, pending: false };
const WORKS: ThreadState = { working: true, pending: false };
const OPTIONS = [{ label: "Yes", effect: "Both fixes ship." }, { label: "No", effect: "One ships." }];
const QUESTION = { id: "q1", question: "Do both fixes ship?", options: OPTIONS, status: "waiting", askedAt: 1, command: null };
const ANSWERED = { ...QUESTION, status: "answered", answeredBy: "user", choice: 0, answeredAt: 2 };
const GO = { ...QUESTION, id: "g1", question: "Run the backfill?", command: "aws s3 ls" };
const SWITCH = { ...QUESTION, id: "s1", question: "Build it?", toChange: "Add the export." };
const draftOf = (repo: string) => ({ repo, title: "feat: export the entries", why: "The accountant needs them.", changes: ["A CSV export."], body: "The accountant needs them.", ...DRAWN, risk: { reversible: true, undo: "A revert.", reach: "The shop." } });
const pullsOf = (...repos: string[]) => ({ kind: "pulls", version: 1, status: "waiting", body: { pulls: repos.map(draftOf) } });
const BUILT_BODY = {
  ...DRAWN, drafts: [], outcome: "It exports.", approach: ["The page reads the shop."], changes: [{ text: "An export." }], tryIt: ["Export a month."], visible: false,
  doneWhen: [{ line: 1, met: true, proof: "The page listed each price.", evidence: [{ kind: "run", command: "curl -s localhost:3000/prices", output: "coffee 2.00" }] }],
  reviewedBy: [{ agent: "verification-skeptic", verdict: "Holds." }],
};
const reportIn = (status: string) => ({ kind: "built", version: 1, status, body: BUILT_BODY });
const DONE = [{ title: "Build it", owner: "claude", state: "done", proof: "Seen." }];
const OPENED = { repo: "api", url: "https://github.com/me/api/pull/1", number: 1, state: "open", review: "waiting", checks: "passing", draftVersion: 1 };

/** A task of each kind of thing a question holds, by its name, and the row of the list that says it. */
const HANDED: Record<string, { parts: object; row: string; lead: string }> = {
  report: { parts: { landing: "main", built: reportIn("waiting") }, row: "built", lead: "Report drafted." },
  answer: { parts: { kind: "answer", answer: { kind: "answer", version: 1, status: "waiting", body: { answer: "By code.", findings: [{ text: "By code.", source: "Login.swift:4" }], read: ["The login."] } } }, row: "answer", lead: "Drafted." },
  "one draft": { parts: { landing: "pull-request", built: reportIn("approved"), pulls: pullsOf("shop") }, row: "land", lead: "Drafted." },
  "several drafts": { parts: { landing: "pull-request", built: reportIn("approved"), pulls: pullsOf("shop", "api") }, row: "land", lead: "2 pull requests drafted." },
  "one opened and one draft": { parts: { landing: "pull-request", built: reportIn("approved"), pulls: pullsOf("shop", "api"), opened: [OPENED] }, row: "land", lead: "Drafted." },
  "a new draft of an open one": { parts: { landing: "pull-request", built: reportIn("approved"), pulls: { ...pullsOf("api"), version: 2 }, opened: [OPENED] }, row: "land", lead: "Redrafted." },
};
const taskWith = (parts: object, more: object = {}): Task => taskSchema.parse({ steps: DONE, ...parts, ...more });
const flat = (rows: readonly StepRow[]): StepRow[] => rows.flatMap((row) => [row, ...flat(row.rows ?? [])]);
/** The kinds of ask that approve what a question holds. */
const APPROVALS = new Set(["built", "agree", "open"]);
const approvalsOf = (task: Task) => asksOf(task).filter((each) => APPROVALS.has(each.entry.kind));

test("a question, then its answer, holds each thing handed over, and it asks again at the session's rest", () => {
  for (const [name, { parts, row, lead }] of Object.entries(HANDED)) {
    const free = taskWith(parts);
    const asked = taskWith(parts, { decisions: [QUESTION] });
    const settling = taskWith(parts, { decisions: [ANSWERED], settling: 2 });
    assert.deepEqual([heldBy(free), heldBy(asked), heldBy(settling)], [null, HeldBy.question, HeldBy.answer], name);
    assert.deepEqual([approvalsOf(free).length, approvalsOf(asked).length, approvalsOf(settling).length], [1, 0, 0], name);
    assert.equal(waitingKey(asked), "question:q1", `${name}: only the question waits`);
    assert.equal(waitingKey(settling), "", name);
    assert.notEqual(waitingKey(free), "", name);

    const saysOf = (task: Task, thread: ThreadState) => flat([workflowOf(task, thread, NOW).find((each) => each.key === row)!]);
    const says = (rows: StepRow[], text: string) => rows.some((each) => `${each.lead ?? ""} ${each.about ?? ""}`.includes(text));
    const pressed = (rows: StepRow[]) => rows.filter((each) => /See the (report|answer|drafts?)$/.test(each.cta ?? ""));
    assert.equal(pressed(saysOf(free, REST)).length, 1, `${name}: free, one press opens it`);
    for (const [held, thread] of [[asked, REST], [settling, WORKS]] as const) {
      const rows = saysOf(held, thread);
      assert.ok(says(rows, lead), `${name}: ${JSON.stringify(rows)}`);
      assert.equal(pressed(rows).length, 0, `${name}: held, no press asks for it`);
    }
    assert.ok(says(saysOf(asked, REST), "Waits on your answer in"), name);
    assert.equal(moveOf(asked, REST).text, "Decide: Do both fixes ship?", name);
    assert.equal(moveOf(settling, WORKS).text, "Claude works on your answer", name);
    // A session that stopped before it rested on the answer is sent on: the thing it handed over still asks nothing.
    assert.equal(moveOf(settling, REST).text, "Go on with your answer", name);
  }
});

test("the item the chief reads first is the question, before a Go asked earlier and before what the question holds", () => {
  for (const [name, { parts }] of Object.entries(HANDED)) {
    const both = taskWith(parts, { decisions: [GO, QUESTION] });
    assert.equal(itemOf(both, moveOf(both, REST))?.key, "question:q1", name);
  }
});

test("a Go and a switch card hold nothing, and a question with nothing handed over holds nothing", () => {
  for (const { parts } of Object.values(HANDED)) {
    for (const card of [GO, SWITCH]) {
      const task = taskWith(parts, { decisions: [card] });
      assert.equal(heldBy(task), null);
      assert.equal(settlingOf(task, { ...task, decisions: [] }, NOW), null);
    }
  }
  assert.equal(heldBy(taskWith({}, { decisions: [QUESTION], settling: 2 })), null);
  assert.equal(heldBy(taskWith({ built: reportIn("sent-back") }, { decisions: [QUESTION] })), null);
});

test("the hold on an answer starts when a question stops waiting, and a new version of what it held ends it", () => {
  const { parts } = HANDED.report!;
  const asked = taskWith(parts, { decisions: [QUESTION] });
  const answered = taskWith(parts, { decisions: [ANSWERED] });
  assert.equal(settlingOf(asked, answered, NOW), NOW);
  assert.equal(settlingOf(asked, { ...asked, decisions: [] }, NOW), NOW, "a question withdrawn may have changed the work too");
  // The user's own answer takes the place of the chief's: the session works on another answer than the one it rested on.
  const chiefs = taskWith(parts, { decisions: [{ ...ANSWERED, answeredBy: "chief" }] });
  assert.equal(settlingOf(chiefs, answered, NOW), NOW);
  assert.equal(settlingOf(chiefs, taskWith(parts, { decisions: [{ ...ANSWERED, answeredBy: "chief", choice: 1 }] }), NOW), NOW);
  const settling = { ...answered, settling: NOW };
  assert.equal(settlingOf(settling, settling, NOW + 1), NOW, "another write keeps it");
  assert.equal(settlingOf(settling, { ...settling, built: { ...settling.built!, version: 2 } }, NOW + 1), null);
  assert.equal(settlingOf(settling, { ...settling, built: { ...settling.built!, status: "sent-back" } }, NOW + 1), null);
});

// ── The presses, through the whole plugin ──

/** The plugin on a task that rests with the parts given, with bb's own state of its thread to change. */
async function pluginOn(t: TestContext, landing: "main" | "pull-request", parts: object) {
  const thread = { status: "idle", background: 0, beforeSend: async (): Promise<void> => undefined };
  const opens: string[] = [];
  const threadNow = (id: string) => ({ id, projectId: "proj_shop", environmentId: "env_1", title: id, status: thread.status, archivedAt: null, activity: { activeBackgroundCommandCount: thread.background, activeBackgroundAgentCount: 0 } });
  const { bb, harness } = workHost(t, {
    settings: { projects: JSON.stringify({ "/code/shop": { landing, check: "npm test" } }) },
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => threadNow(threadId),
        update: async () => ({}),
        list: async ({ threadIds = [] }: { threadIds?: string[] }) => threadIds.map(threadNow),
        send: async () => (await thread.beforeSend(), {}),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
        context: async () => ({ usage: null }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: "/worktrees/task", managed: true, isWorktree: true, defaultBranch: "main" }) },
      projects: { list: async () => [{ id: "proj_shop", name: "shop", sources: [{ type: "local_path", hostId: "host_1", path: "/code/shop" }] }] },
    } as never,
    experimental_callHostRpc: ({ method }: { method: string }) => {
      if (method === "repoRoot") return { root: "/worktrees/task", checkout: "/code/shop", name: "shop", branch: "task" };
      if (method === "readFiles") return { files: [] };
      if (method === "remoteOf") return { origin: "https://github.com/me/shop.git" };
      if (method === "openPull") return opens.push("shop"), { url: "https://github.com/me/shop/pull/1", number: 1, adopted: false, differs: null };
      if (method === "pullStatus") return { url: "https://github.com/me/shop/pull/1", number: 1, state: "open", checks: "running", review: "none", comments: [], blocked: false };
      throw new Error(`no host method ${method} in this test`);
    },
  } as never);
  await bb.storage.kv.set(`task:${TASK}`, taskSchema.parse({ steps: DONE, ...parts }));
  await bb.storage.kv.set("index", [TASK]);
  await plugin(bb);
  const task = () => harness.callRpc("task_get", { threadId: TASK } as never) as Promise<Task>;
  const press = (name: string, input: object) => harness.callRpc(name, { threadId: TASK, ...input } as never) as Promise<Task>;
  const rest = () => harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: TASK }) } as never);
  /** The idle handler ran to its end: every turn of the event loop its reads take. */
  const quiet = async () => {
    for (let turn = 0; turn < 200; turn += 1) await new Promise((resolve) => setImmediate(resolve));
  };
  const settledNow = () => until(task, (each) => each.settling === null, "the hold's end");
  return { bb, harness, thread, opens, task, press, rest, quiet, settledNow };
}

const APPROVE = { version: 1, decision: "approve", note: null };
const ANSWER = { id: "q1", choice: 0, note: null };
const refusedBy = (by: HeldBy) => (error: Error) => error.message.includes(by === HeldBy.question ? "a question of this task waits" : "Claude works on the user's answer");

test("the Open press is refused on a question and on its answer, and opens once the session rested", async (t) => {
  const on = await pluginOn(t, "pull-request", { ...HANDED["one draft"]!.parts, decisions: [QUESTION] });
  await assert.rejects(on.press("pulls_decide", APPROVE), refusedBy(HeldBy.question));
  await on.press("decision_answer", ANSWER);
  assert.notEqual((await on.task()).settling, null);
  await assert.rejects(on.press("pulls_decide", APPROVE), refusedBy(HeldBy.answer));
  assert.deepEqual(on.opens, []);
  await on.rest();
  await on.settledNow();
  const opened = await on.press("pulls_decide", APPROVE);
  assert.deepEqual([on.opens, opened.opened.map((pull) => pull.repo)], [["shop"], ["shop"]]);
});

test("the Accept press is refused on a question and on its answer, and a send-back passes", async (t) => {
  const on = await pluginOn(t, "main", { ...HANDED.report!.parts, decisions: [QUESTION] });
  await assert.rejects(on.press("built_decide", APPROVE), refusedBy(HeldBy.question));
  await on.press("decision_answer", ANSWER);
  await assert.rejects(on.press("built_decide", APPROVE), refusedBy(HeldBy.answer));
  assert.equal((await on.task()).built?.status, "waiting");
  const back = await on.press("built_decide", { version: 1, decision: "send-back", note: "Name the file." });
  assert.equal(back.built?.status, "sent-back");
});

test("an idle keeps the hold while the thread works, runs a background command, or is held", async (t) => {
  const on = await pluginOn(t, "main", { ...HANDED.report!.parts, decisions: [ANSWERED], settling: 2 });
  const keeps = async (what: string) => {
    await on.rest();
    await on.quiet();
    assert.equal((await on.task()).settling, 2, what);
  };
  on.thread.status = "active";
  await keeps("the thread works again");
  on.thread.status = "idle";
  on.thread.background = 1;
  await keeps("a background command runs");
  on.thread.background = 0;
  const stored = await on.bb.storage.kv.get<object>(`task:${TASK}`);
  await on.bb.storage.kv.set(`task:${TASK}`, { ...stored, hold: { how: "paused", by: "user", why: "Later", at: 1, resumes: "user", quote: null } });
  await keeps("the task is held");
  await on.bb.storage.kv.set(`task:${TASK}`, stored);
  await on.rest();
  await on.settledNow();
});

test("a rest between the answer's write and its notice ends no hold", async (t) => {
  const on = await pluginOn(t, "main", { ...HANDED.report!.parts, decisions: [QUESTION] });
  on.thread.beforeSend = async () => {
    on.thread.beforeSend = async () => undefined;
    await on.rest();
    await on.settledNow();
  };
  await on.press("decision_answer", ANSWER);
  assert.notEqual((await on.task()).settling, null);
  await assert.rejects(on.press("built_decide", APPROVE), refusedBy(HeldBy.answer));
});

test("a step of the user's still to do withdraws nothing, and one of Claude's withdraws each thing handed over", () => {
  const left = (owner: string) => [...DONE, { title: "Ring the shop", owner }];
  for (const [name, { parts }] of Object.entries(HANDED)) {
    const theirs = taskWith(parts, { steps: left("you") });
    assert.equal(withdrawLater(theirs), theirs, name);
    assert.equal(approvalsOf(withdrawLater(taskWith(parts, { steps: left("claude") }))).length, 0, name);
  }
});

test("a rest from before the answer keeps the hold", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: NOW });
  const on = await pluginOn(t, "main", { ...HANDED.report!.parts, decisions: [ANSWERED], settling: NOW + 1 });
  await on.rest();
  await on.quiet();
  assert.equal((await on.task()).settling, NOW + 1);
  t.mock.timers.setTime(NOW + 1);
  await on.rest();
  await on.quiet();
  assert.equal((await on.task()).settling, null);
});

test("a question asked beside what was handed over tells the session that it is held", async (t) => {
  const asked = { plain: "Does the export hold both fixes?", question: "Do both fixes ship?", options: OPTIONS };
  const said = async (parts: object) => {
    const on = await pluginOn(t, "main", { ...parts, brief: { ...BRIEF, version: 1, at: 1 } });
    return call(on.harness, "visor_ask", asked, { threadId: TASK });
  };
  assert.match(await said(HANDED.report!.parts), /asks for no approval until you rest on the answer/);
  assert.doesNotMatch(await said({}), /asks for no approval/);
});

test("the list says what a hold, a withdrawn draft and a refused check leave of the report's row", () => {
  const rowsOf = (parts: object, more: object) => flat(workflowOf(taskWith(parts, more), REST, NOW));
  const drifted = { landing: "main", built: { ...reportIn("waiting"), body: { ...BUILT_BODY, drifts: [{ text: "It writes two files.", why: "The shop reads two." }] } } };
  const drift = (more: object) => rowsOf(drifted, more).find((row) => row.key === DRIFTS_KEY)?.state;
  assert.deepEqual([drift({}), drift({ decisions: [QUESTION] })], ["you", "other"], "a held report's departures ask for nothing");

  // The build gained a step after the report was accepted and the drafts were withdrawn: the build is in hand again.
  const regained = { ...HANDED["one draft"]!.parts, pulls: { ...pullsOf("shop"), status: "withdrawn", note: "The build gained work" }, steps: [...DONE, { title: "Add the second fix", owner: "claude" }] };
  const task = taskWith({}, regained);
  assert.equal(STAGES[stageInHand(task, false)], "Build");
  assert.equal(workflowOf(task, REST, NOW).find((row) => row.key === "built")?.about, "Report v1 accepted before the change.");
  const theirs = { ...task, steps: task.steps.map((step, index) => (index === 1 ? { ...step, owner: "you" as const } : step)) };
  assert.notEqual(STAGES[stageInHand(theirs, false)], "Build", "a step of the user's withdraws no draft, so it takes no stage back");

  const refused = { landing: "main", checking: { state: "refused", at: 1, endedAt: 2, outcome: "lint failed", body: BUILT_BODY } };
  const checkRow = (more: object) => workflowOf(taskWith(refused, more), REST, NOW).find((row) => row.key === "built")!;
  assert.equal(checkRow({}).state, "you");
  assert.equal(checkRow({ decisions: [QUESTION] }).state, "other", "the question comes first, on its own row");
});

test("a step opened again withdraws the drafts and tells the session, which can draft none until it is done", async (t) => {
  const on = await pluginOn(t, "pull-request", { ...HANDED["one draft"]!.parts, decisions: [ANSWERED], settling: 2 });
  const said = await call(on.harness, "visor_step", { number: 1, state: "doing" }, { threadId: TASK });
  assert.match(said, /PR drafts v1, to draft again with visor_propose_pulls/);
  const after = await on.task();
  assert.deepEqual([after.pulls?.status, after.settling], ["withdrawn", null]);
  assert.match(after.pulls?.note ?? "", /^The build gained work after this was written/);
  // What the tool takes: the plugin writes the body.
  const { body: _body, ...handed } = draftOf("shop");
  assert.match(await refusal(on.harness, "visor_propose_pulls", { pulls: [handed] }, { threadId: TASK }), /Step 1 is not done/);
});

test("the pane and the refusal give each reason its own words", () => {
  const { parts } = HANDED.report!;
  const settling = taskWith(parts, { settling: 1 });
  assert.match(heldLine(settling, HeldBy.question), /your answer to a question/);
  assert.match(heldLine(settling, HeldBy.answer), /while Claude works/);
  assert.match(questionHoldRefusal(taskWith(parts, { decisions: [QUESTION] }))!, /Answer it first/);
  assert.match(questionHoldRefusal(settling)!, /once Claude rests/);
  assert.equal(questionHoldRefusal(taskWith(parts)), null);
  // On a task set aside Claude works on nothing: only its resume ends the wait.
  const paused = taskWith(parts, { settling: 1, hold: { how: "paused", by: "user", why: "Later", at: 1, resumes: "user", quote: null } });
  assert.match(heldLine(paused, HeldBy.answer), /resume it first/);
  assert.match(questionHoldRefusal(paused)!, /once the task resumes/);
});
