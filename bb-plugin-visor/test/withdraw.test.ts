// A step back to an earlier phase withdraws every waiting ask of a later one (read/withdraw.ts), on every store write.
// The Video workflow ideas task (thr_ztatimmkt6) is the case: its intent was asked again while plan v1 waited, and the
// plan kept waiting through the new interview and after the user agreed the revised intent. Replayed from its record
// (test/replay/, plan v1 set back as it stood, the interview as visor_intent opened it again).
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createStore } from "../domains/tasks/store.js";
import { reopened } from "../domains/tasks/reopen.js";
import { taskSchema, type AskPhase, type Decision, type Task } from "../model/index.js";
import { asksOf } from "../read/asks.js";
import { moveOf, stageInHand } from "../read/move.js";
import { queueOf } from "../read/queue.js";
import { laterRefusal, phaseInHand, withdrawLater, writeAgain } from "../read/withdraw.js";
import { workflowOf } from "../read/workflow.js";
import { stepRefusal } from "../domains/tasks/index.js";
import plugin from "../server.js";
import { workHost } from "./support/host.js";

const REST = { working: false, pending: false };
const THREAD = "thr_ztatimmkt6";
const record = taskSchema.parse(JSON.parse(readFileSync(new URL("./replay/thr_ztatimmkt6.json", import.meta.url), "utf8")));
const kinds = (task: Task) => asksOf(task).map((ask) => ask.entry.kind);
const chiefQueue = (task: Task) => queueOf([{ thread: { id: THREAD, parentThreadId: null, hasPendingInteraction: false, status: "idle" }, task, move: moveOf(task, REST) }], null).map((each) => each.item.kind);

/** The replayed task as it stood before the step back: its intent agreed, plan v1 waiting. */
const beforeBack: Task = {
  ...record,
  interview: {
    ...record.interview!,
    branches: record.interview!.branches.map((branch) => ({ ...branch, state: "answered", answer: "Only departures that change what someone sees" })),
    statedAt: record.interview!.changedAt + 1,
    agreed: { quote: "Agreed with the user's press", at: record.interview!.changedAt + 2 },
  },
};

test("thr_ztatimmkt6: before the step back, plan v1 waits on the user and reaches the chief", () => {
  assert.equal(phaseInHand(beforeBack).phase, "plan");
  assert.equal(withdrawLater(beforeBack), beforeBack, "a plan waiting in its own phase stays");
  assert.ok(kinds(beforeBack).includes("plan"));
  assert.ok(chiefQueue(beforeBack).includes("plan"));
});

test("thr_ztatimmkt6: the intent asked again withdraws plan v1, and nothing of it waits after the user agrees again", () => {
  // The record holds the interview as visor_intent opened it again, plan v1 still waiting.
  assert.ok(kinds(record).includes("plan"));
  const back = withdrawLater(record);
  assert.equal(back.plan?.status, "withdrawn");
  assert.equal(back.plan?.note, "The intent was asked again after this was written: the session writes it again from the new state.");
  assert.ok(!kinds(back).includes("plan"));
  assert.ok(!chiefQueue(back).includes("plan"), "the chief is offered no withdrawn plan");
  const agreed: Task = { ...back, interview: beforeBack.interview };
  assert.equal(withdrawLater(agreed), agreed);
  assert.ok(!kinds(agreed).includes("plan"));
});

test("thr_ztatimmkt6 through the store: an interview write that opens the intent again withdraws the waiting plan", async (t) => {
  mock.timers.enable({ apis: ["Date"], now: 1_000 });
  t.after(() => mock.timers.reset());
  const { bb } = workHost(t);
  const store = createStore(bb, {
    projectOf: async () => ({ landing: "main" }) as never,
    runAs: async () => undefined,
    waitFactsChanged: async () => undefined,
    keysChanged: async () => undefined,
    notifier: () => ({ mute: async () => undefined, schedule: () => undefined }) as never,
    changed: () => undefined,
  });
  await store.replaceTask(THREAD, { ...beforeBack, interview: null });
  await store.updateInterview(THREAD, () => ({ interview: beforeBack.interview, out: null }));
  assert.equal((await store.readTask(THREAD))?.plan?.status, "waiting");
  await store.updateInterview(THREAD, () => ({ interview: record.interview, out: null }));
  const held = await store.readTask(THREAD);
  assert.equal(held?.plan?.status, "withdrawn");
  assert.ok(!kinds(held!).includes("plan"));
});

// ── Each step back, on a task built for it ───────────────────────────────

const decision = (id: string, phase: AskPhase | null): Decision =>
  taskSchema.parse({ decisions: [{ id, question: `Question ${id}?`, options: [{ label: "A", effect: "a" }, { label: "B", effect: "b" }], status: "waiting", askedAt: 1, phase }] }).decisions[0]!;
const artifact = (status: string) => ({ version: 1, status, note: null });
const built = (status: string) => ({ ...beforeBack, plan: { ...beforeBack.plan!, status: "approved" }, built: { ...artifact(status), kind: "built" } }) as never as Task;
/** The replayed task's plan in force with its build done, as a report or an answer finds it. */
const buildDone: Task = { ...beforeBack, plan: { ...beforeBack.plan!, status: "approved" }, steps: beforeBack.steps.map((step) => ({ ...step, state: "done" })) };
const waitingOf = (task: Task) => task.decisions.filter((each) => each.status === "waiting").map((each) => each.id);

test("a plan waiting again withdraws a waiting report and the build's questions, and keeps the plan's own", () => {
  const report = taskSchema.parse(JSON.parse(readFileSync(new URL("./replay/thr_qba2i944v7.json", import.meta.url), "utf8"))).built!;
  const evaluating: Task = { ...buildDone, built: { ...report, status: "waiting" }, decisions: [decision("p", "plan"), decision("b", "build"), decision("e", "evaluate"), decision("old", null)] };
  assert.equal(withdrawLater(evaluating), evaluating, "going forward withdraws nothing");
  for (const status of ["waiting", "sent-back"] as const) {
    const back = withdrawLater({ ...evaluating, plan: { ...evaluating.plan!, version: 2, status } });
    assert.equal(back.built?.status, "withdrawn", status);
    assert.match(back.built?.note ?? "", new RegExp(`^Plan v2 ${status === "waiting" ? "waits for a decision" : "was sent back"} after this was written`));
    assert.deepEqual(waitingOf(back), ["p", "old"], status);
    assert.match(back.decisions.find((each) => each.id === "b")?.why ?? "", /^Plan v2/);
    assert.ok(!kinds(back).includes("built"));
  }
});

test("a report sent back withdraws the questions asked while it waited, and keeps the build's", () => {
  const task = { ...built("sent-back"), decisions: [decision("b", "build"), decision("e", "evaluate"), decision("l", "land")] };
  const back = withdrawLater(task);
  assert.equal(phaseInHand(task).phase, "build");
  assert.deepEqual(waitingOf(back), ["b"]);
  assert.match(back.decisions.find((each) => each.id === "e")?.why ?? "", /^Report v1 was sent back after this was written/);
});

test("an answer sent back withdraws the questions asked on it", () => {
  const task = { ...beforeBack, kind: "answer", answer: { ...artifact("sent-back"), kind: "answer" }, decisions: [decision("e", "evaluate")] } as never as Task;
  assert.deepEqual(waitingOf(withdrawLater(task)), []);
});

test("a task opened again withdraws the replies and the land's questions still waiting", () => {
  const landed = taskSchema.parse(JSON.parse(readFileSync(new URL("./replay/thr_qba2i944v7.json", import.meta.url), "utf8")));
  const replies = { version: 1, status: "waiting", note: null, body: { replies: [] }, kept: [] };
  const waiting: Task = { ...landed, replies: replies as never, decisions: [decision("l", "land"), decision("b", "build")] };
  assert.equal(withdrawLater(waiting), waiting, "a landed task withdraws nothing");
  const open = withdrawLater(reopened(waiting, { quote: "change it", reason: null }, 1));
  assert.equal(open.replies?.status, "withdrawn");
  assert.match(open.replies?.note ?? "", /^The task was opened again after this was written/);
  assert.deepEqual(waitingOf(open), ["b"]);
  assert.ok(!kinds(open).includes("post"));
});

// ── What the session hears, to write again what was withdrawn ────────────

test("thr_ztatimmkt6: once the intent is agreed again, the move asks for the plan again, never a step of the old one", () => {
  const agreed: Task = { ...withdrawLater(record), interview: beforeBack.interview };
  assert.match(writeAgain(agreed, null) ?? "", /plan v1, to propose again with visor_propose_plan/);
  const move = moveOf(agreed, REST);
  assert.deepEqual([move.group, move.text], ["needs-you", "Ask for the plan again"]);
  assert.match(move.action?.message ?? "", /withdrew plan v1.*visor_propose_plan/);
  assert.equal(moveOf(beforeBack, REST).text, "Approve or send back the plan");
});

const PLAN_BODY = {
  intent: "The shop exports its entries.",
  context: [{ text: "No export exists." }],
  approach: [{ text: "Add an export." }],
  steps: [{ title: "Build the export", owner: "claude", state: "done", proof: "seen" }],
  risk: { reversible: true, undo: "A revert undoes it.", reach: "The shop only." },
};
const BUILT_BODY = {
  outcome: "It exports.",
  approach: ["The page reads the prices from the shop."],
  changes: [{ text: "An export." }],
  tryIt: ["Export a month."],
  visible: false,
  doneWhen: [{ line: 1, met: true, proof: "The page listed each price.", evidence: [{ kind: "run", command: "curl -s localhost:3000/prices", output: "coffee 2.00" }] }],
  reviewedBy: [{ agent: "verification-skeptic", verdict: "Holds." }],
};
const ANSWER_BODY = { answer: "Both apps sign in by email code.", findings: [{ text: "iOS signs in by code.", source: "Login.swift:4" }], read: ["The login code."] };

test("a send-back names each question it withdrew, for the session to ask again", async (t) => {
  const waiting = { version: 1, status: "waiting" };
  const asked = (id: string, phase: AskPhase) => ({ id, question: `Question ${id}?`, options: [{ label: "Yes", effect: "It goes." }, { label: "No", effect: "It stays." }], status: "waiting", askedAt: 1, phase });
  const approved = { kind: "plan", version: 1, status: "approved", body: PLAN_BODY };
  const tasks = {
    built: { plan: approved, steps: PLAN_BODY.steps, built: { kind: "built", ...waiting, body: BUILT_BODY }, decisions: [asked("e1", "evaluate"), asked("b1", "build")] },
    answer: { kind: "answer", plan: approved, steps: PLAN_BODY.steps, answer: { kind: "answer", ...waiting, body: ANSWER_BODY }, decisions: [asked("e2", "evaluate")] },
    plan: { plan: { ...approved, version: 2, status: "waiting" }, steps: PLAN_BODY.steps, decisions: [asked("b3", "build")] },
  };
  const sent: { thread: string; text: string }[] = [];
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_shop", environmentId: "env_1", title: threadId, status: "idle", archivedAt: null }),
        update: async () => ({}),
        list: async () => [],
        send: async ({ threadId, input }: { threadId: string; input: { text: string }[] }) => void sent.push({ thread: threadId, text: input[0]?.text ?? "" }),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
      },
    } as never,
  });
  for (const [id, task] of Object.entries(tasks)) await bb.storage.kv.set(`task:${id}`, taskSchema.parse(task));
  await bb.storage.kv.set("index", Object.keys(tasks));
  await plugin(bb);
  const back = { decision: "send-back", note: "Not this way.", version: 1 };
  await harness.callRpc("built_decide", { threadId: "built", ...back, drifts: [] } as never);
  await harness.callRpc("answer_decide", { threadId: "answer", ...back } as never);
  await harness.callRpc("plan_decide", { threadId: "plan", ...back, version: 2, choices: [] } as never);
  const told = (thread: string) => sent.filter((each) => each.thread === thread).map((each) => each.text).join("\n");
  assert.match(told("built"), /A step back withdrew what was written before it: question e1 \(Question e1\?\), to ask again with visor_ask/);
  assert.doesNotMatch(told("built"), /question b1/);
  assert.match(told("answer"), /question e2 \(Question e2\?\)/);
  assert.match(told("plan"), /question b3 \(Question b3\?\)/);
  const built = (await harness.callRpc("task_get", { threadId: "built" } as never)) as Task;
  assert.deepEqual(waitingOf(built), ["b1"]);
});

test("a withdrawn Go card or switch card is asked again with its own tool, and a withdrawn answer is written again, not read as a reply", () => {
  const card = (id: string, more: Partial<Decision>) => ({ ...decision(id, "evaluate"), ...more });
  const before = { ...built("sent-back"), decisions: [card("g", { command: "aws s3 ls" }), card("s", { toChange: "Build the export" }), card("q", {})] } as Task;
  const said = writeAgain(withdrawLater(before), before) ?? "";
  assert.match(said, /question g \(Question g\?\), to ask again with visor_go/);
  assert.match(said, /question s \(Question s\?\), to ask again with visor_switch/);
  assert.match(said, /question q \(Question q\?\), to ask again with visor_ask/);
  const answer = taskSchema.parse({ kind: "answer", steps: [{ title: "Read it", owner: "claude", state: "done", proof: "read" }], answer: { kind: "answer", version: 2, status: "withdrawn", note: "why", body: ANSWER_BODY } });
  assert.match(moveOf(answer, REST).action?.message ?? "", /^A step back withdrew answer v2/);
});

// ── Every later ask, every line the session hears, every move and row that follows ──

test("a plan waiting again withdraws a waiting answer, PR drafts and replies, and the session hears each, by its tool", () => {
  const drafts = { kind: "pulls", version: 3, status: "waiting", note: null, left: [], body: { pulls: [{ repo: "shop" }] } };
  const replies = { version: 2, status: "waiting", note: null, kept: [], body: { repo: "shop", replies: [] } };
  const report = taskSchema.parse(JSON.parse(readFileSync(new URL("./replay/thr_qba2i944v7.json", import.meta.url), "utf8"))).built!;
  const landing: Task = { ...buildDone, built: { ...report, status: "approved" }, pulls: drafts as never, replies: replies as never };
  assert.equal(withdrawLater(landing), landing);
  const back = withdrawLater({ ...landing, plan: { ...landing.plan!, version: 2, status: "waiting" } });
  assert.deepEqual([back.pulls?.status, back.replies?.status], ["withdrawn", "withdrawn"]);
  const said = writeAgain(back, landing) ?? "";
  assert.match(said, /PR drafts v3, to draft again with visor_propose_pulls; replies v2, to draft again with visor_propose_replies/);
  // Once every pull request they are for merged, no session is told to draft them again: nothing would take them.
  const merged = withdrawLater({ ...landing, opened: [{ repo: "shop", state: "merged" }] as never });
  assert.equal(merged.pulls?.status, "withdrawn");
  assert.doesNotMatch(writeAgain(merged, landing) ?? "", /PR drafts/);
  // One the user's press already wrote is approved, though the other's pull request merged before its own write.
  const both = { ...drafts, body: { pulls: [{ repo: "shop" }, { repo: "api" }] } };
  const partly = withdrawLater({ ...landing, pulls: both as never, opened: [{ repo: "shop", state: "open", draftVersion: 3 }, { repo: "api", state: "merged", draftVersion: 2 }] as never });
  assert.deepEqual([partly.pulls?.status, partly.pulls?.note], ["approved", null]);
  const answering = { ...beforeBack, kind: "answer", plan: { ...beforeBack.plan!, status: "approved" }, answer: { kind: "answer", version: 4, status: "waiting", note: null, body: ANSWER_BODY } } as never as Task;
  const answerBack = withdrawLater({ ...answering, plan: { ...answering.plan!, version: 2, status: "sent-back" } });
  assert.equal(answerBack.answer?.status, "withdrawn");
  assert.match(writeAgain(answerBack, answering) ?? "", /answer v4, to report again with visor_report_answer/);
  const reporting: Task = { ...landing, pulls: null, replies: null, built: { ...report, version: 5, status: "waiting" } };
  assert.match(writeAgain(withdrawLater({ ...reporting, plan: { ...reporting.plan!, status: "waiting" } }), reporting) ?? "", /Built report v5, to report again with visor_report_built/);
});

test("a report waiting again over drafted pull requests, as the chief's Accept taken back leaves it, withdraws the drafts", () => {
  const report = taskSchema.parse(JSON.parse(readFileSync(new URL("./replay/thr_qba2i944v7.json", import.meta.url), "utf8"))).built!;
  const drafts = { kind: "pulls", version: 1, status: "waiting", note: null, body: { pulls: [] } };
  const task: Task = { ...beforeBack, plan: { ...beforeBack.plan!, status: "approved" }, built: { ...report, status: "waiting" }, pulls: drafts as never };
  assert.deepEqual(phaseInHand(task), { phase: "evaluate", back: `Report v${report.version} waits for a decision again` });
  assert.equal(withdrawLater(task).pulls?.status, "withdrawn");
  assert.ok(!kinds(withdrawLater(task)).includes("open"));
});

test("a later ask is refused while the task stands back in a phase it does not end, and taken where it ends the step back", () => {
  assert.match(laterRefusal(record, "evaluate") ?? "", /^The intent was asked again: .* First find the intent with visor_intent/);
  assert.match(laterRefusal({ ...beforeBack }, "land") ?? "", /First propose the plan again/);
  const sentBack = built("sent-back");
  assert.equal(laterRefusal(sentBack, "evaluate"), null, "a report sent back is reported again");
  assert.match(laterRefusal(sentBack, "land") ?? "", /First report what was built with visor_report_built/);
  assert.equal(laterRefusal(reopened(built("approved"), { quote: "change it", reason: null }, 1), "evaluate"), null, "a task opened again reports again");
  assert.equal(laterRefusal(built("approved"), "land"), null);
});

test("a withdrawn report, PR draft or plan sends Claude on to write it again, and no step of a withdrawn plan starts", () => {
  const report = taskSchema.parse(JSON.parse(readFileSync(new URL("./replay/thr_qba2i944v7.json", import.meta.url), "utf8"))).built!;
  const done = taskSchema.parse({ steps: [{ title: "Build it", owner: "claude", state: "done", proof: "seen" }] }).steps;
  const approved = { ...beforeBack, plan: { ...beforeBack.plan!, status: "approved" as const }, steps: done };
  assert.equal(moveOf({ ...approved, built: { ...report, status: "withdrawn" } }, REST).text, "Ask for what was built");
  const pr: Task = { ...approved, landing: "pull-request", built: { ...report, status: "approved", ahead: ["shop"] }, pulls: { kind: "pulls", version: 1, status: "withdrawn", note: "why", body: { pulls: [] } } as never };
  assert.equal(moveOf(pr, REST).text, "Ask for the PR draft");
  const withdrawn: Task = { ...beforeBack, plan: { ...beforeBack.plan!, status: "withdrawn", note: "why" }, steps: record.steps };
  const step = withdrawn.steps[0]!;
  assert.match(stepRefusal(withdrawn, step, { threadId: THREAD, number: 1, state: "doing", note: null, proof: null, waitsOn: null, quote: null, onUser: null, heard: true, openKeys: {} }) ?? "", /^Plan v1 was withdrawn: why Propose the plan again/);
});

test("the list draws a withdrawn plan, report and answer with why, and a plan waiting again over drafts is the build's again", () => {
  const rows = (task: Task) => workflowOf(task, { ...REST, archived: false }, Date.now());
  const row = (task: Task, key: string) => rows(task).find((each) => each.key === key);
  const asked = { ...withdrawLater(record) };
  assert.match(row(asked, "build")?.about ?? "", /^Plan v1 withdrawn: it is proposed again once the intent is agreed/);
  const report = taskSchema.parse(JSON.parse(readFileSync(new URL("./replay/thr_qba2i944v7.json", import.meta.url), "utf8"))).built!;
  const reportBack: Task = { ...beforeBack, plan: { ...beforeBack.plan!, version: 2 }, built: { ...report, status: "withdrawn", note: "Plan v2 waits for a decision after this was written." } };
  assert.match(row(reportBack, "built")?.about ?? "", new RegExp(`^Report v${report.version} withdrawn: plan v2 waits`));
  const answerBack = { ...beforeBack, kind: "answer", answer: { kind: "answer", version: 1, status: "withdrawn", note: "Plan v1 waits for a decision after this was written.", body: ANSWER_BODY } } as never as Task;
  assert.match(row(answerBack, "answer")?.about ?? "", /^Answer v1 withdrawn: plan v1 waits/);
  const drafted: Task = { ...beforeBack, plan: { ...beforeBack.plan!, version: 2 }, built: { ...report, status: "approved" }, pulls: { kind: "pulls", version: 1, status: "withdrawn", note: "why", body: { pulls: [] } } as never };
  assert.equal(stageInHand(drafted, false), 1, "a plan waiting again puts the build in hand, over its drafts");
});

/** Task thr_tjgnb893xv as message v5 stood in it: two threads of one DM, both answered by the user's one plain post there. */
const DM = "D0A0NFKH68K";
const COLLEAGUE = "U01NZS4B265";
const OWN_POST = "1798038498.743949";
const answeredNote = (root: string, mine = true) => ({ thread: `${DM}:${root}`, kind: "im", authors: [COLLEAGUE], text: "thread", at: 1, last: { author: mine ? "the user (you)" : "Alex", text: null, mine, ts: mine ? OWN_POST : root } });
const v5 = (more: object = {}, slack: object[] = [answeredNote("1798033644.832869"), answeredNote("1798038487.418779")]) =>
  taskSchema.parse({ slack, outgoing: { kind: "outgoing", version: 5, status: "waiting", body: { channel: DM, thread: "1798038487.418779", to: "the DM", text: "Non, pas besoin." }, ...more } });

test("a waiting message the user already answered is withdrawn with when they wrote, and leaves what waits on them", () => {
  const after = withdrawLater(v5());
  assert.equal(after.outgoing?.status, "withdrawn");
  assert.equal(after.outgoing?.note, "The user already wrote there themselves, at 2026-12-23 15:08 UTC.");
  assert.deepEqual([kinds(v5()), kinds(after)], [["send"], []]);
  // A new DM to the same person would reach the same conversation.
  assert.equal(withdrawLater(v5({ body: { channel: null, thread: null, person: COLLEAGUE, to: "a new DM", text: "Hi" } })).outgoing?.status, "withdrawn");
});

test("a message stays while no post of the user's came after it was drafted where it goes", () => {
  const stays = (task: Task) => assert.equal(withdrawLater(task), task);
  stays(v5({ seen: OWN_POST, adds: "The review link." }));
  // The user answered the DM's other thread alone, and the colleague's post is the last of this one.
  stays(v5({}, [answeredNote("1798033644.832869"), answeredNote("1798038487.418779", false)]));
  // A new message in a channel answers no post of it.
  stays(v5({ body: { channel: "C1", thread: null, to: "channel C1", text: "Deployed." } }, [{ ...answeredNote("1.0"), thread: "C1:1.0", kind: "channel" }]));
});
