// visor_question: a question the user answered in the thread, not in the pane, or one that no longer
// applies. Without it the card stays waiting on the Build sheet and in the chief's queue.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { taskSchema, type DecisionRecord, type Task } from "../model/index.js";
import { asksOf } from "../read/asks.js";
import { moveOf } from "../read/move.js";
import { queueOf } from "../read/queue.js";
import plugin from "../server.js";
import { GO, REASONS, briefed, call as callTool, workHost } from "./support/host.js";

const TASK = "thr_task";
const QUESTION = "Which candle colour does a birthday cake get when the form names none?";
const OPTIONS = [
  { label: "White", effect: "Every cake looks the same." },
  { label: "The colour of the icing", effect: "The baker matches it by eye." },
];
const ANSWER = "white. Marie buys them by the hundred and they suit any icing";
const QUOTE = "Marie buys them by the hundred and they suit any icing";

type Row = { kind: string; role: string; initiator: string; senderThreadId: string | null; text: string; createdAt: number };

async function host(t: TestContext, stored: Record<string, unknown> = {}) {
  const rows: Row[] = [];
  /** The text of each message the plugin sent. */
  const sent: string[] = [];
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId }),
        update: async () => ({}),
        list: async () => [],
        send: async ({ input }: { input: { text?: string }[] }) => (sent.push(input.map((each) => each.text ?? "").join("\n")), {}),
        timeline: async () => ({ rows, timelinePage: { olderCursor: null } }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [] },
    } as never,
  });
  for (const [key, value] of Object.entries(stored)) await bb.storage.kv.set(key, value);
  await plugin(bb);
  await briefed(harness, TASK);
  const call = async (tool: string, given: Record<string, unknown>) => {
    const result = await harness.callAgentTool(tool, given, { threadId: TASK });
    return typeof result === "string"
      ? { refused: false, text: result }
      : { refused: (result as { isError?: boolean }).isError === true, text: (result as { content: { text?: string }[] }).content.map((part) => part.text ?? "").join("") };
  };
  /** A set-up call the test needs answered: a refusal fails the test. */
  const setUp = (tool: string, given: Record<string, unknown>) => callTool(harness, tool, given, { threadId: TASK });
  const userWrites = (text: string, senderThreadId: string | null = null) =>
    void rows.push({ kind: "conversation", role: "user", initiator: "user", senderThreadId, text, createdAt: Date.now() });
  const taskNow = async () => (await harness.callRpc("task_get", { threadId: TASK })) as Task;
  const recordsNow = async () => (await harness.callRpc("records_all", null)) as DecisionRecord[];
  const ask = async () => {
    await setUp("visor_ask", { ...REASONS, plain: "What colour are the candles when nobody chose one?", question: QUESTION, options: OPTIONS, reversible: true, rests: ["today"] });
    const asked = (await taskNow()).decisions.at(-1);
    assert.ok(asked);
    return asked.id;
  };
  /** The questions the chief's queue holds for the task, as the On you list reads it. */
  const queued = async () => {
    const task = await taskNow();
    const move = moveOf(task, { working: false, pending: false });
    return queueOf([{ thread: { id: TASK, parentThreadId: null, hasPendingInteraction: false, status: "idle" }, task, move }], null).map((each) => each.item.key).filter((key) => key.startsWith("question:"));
  };
  return { call, setUp, userWrites, taskNow, recordsNow, ask, queued, harness, sent };
}

test("the user's answer typed in the thread closes the question everywhere, with their words in the record", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const { call, userWrites, taskNow, recordsNow, ask, queued } = await host(t);
  const id = await ask();
  assert.deepEqual(await queued(), [`question:${id}`]);
  t.mock.timers.tick(1000);
  userWrites(ANSWER);
  t.mock.timers.tick(1000);
  const done = await call("visor_question", { id, answer: { quote: QUOTE, choice: 0, note: null } });
  assert.equal(done.refused, false, done.text);
  const closed = (await taskNow()).decisions.find((each) => each.id === id);
  assert.equal(closed?.status, "answered");
  assert.equal(closed?.answeredBy, "user");
  assert.equal(closed?.choice, 0);
  assert.equal(closed?.quote, QUOTE);
  assert.deepEqual(asksOf(await taskNow()), []);
  assert.deepEqual(await queued(), []);
  const [record] = await recordsNow();
  assert.equal(record?.by, "user");
  assert.equal(record?.choice, OPTIONS[0]?.label);
  assert.equal(record?.note, QUOTE);
  assert.equal(record?.recommended, true);
  // Answered once, it stays answered: the session cannot answer it again or take it back.
  assert.match((await call("visor_question", { id, answer: { quote: QUOTE, choice: 1, note: null } })).text, /answered question .* already/);
  assert.match((await call("visor_question", { id, withdraw: "The form asks for it." })).text, /answered question .* already/);
});

test("the user's answer of over 5000 characters closes the question with their words whole", async (t) => {
  // Past the 600 characters visor_question once capped a quote at.
  const long = `${ANSWER} ${"A box of a hundred lasts us from one spring to the next. ".repeat(95)}`.trim();
  assert.ok(long.length > 5000);
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const { call, userWrites, taskNow, ask } = await host(t);
  const id = await ask();
  t.mock.timers.tick(1000);
  userWrites(long);
  t.mock.timers.tick(1000);
  const done = await call("visor_question", { id, answer: { quote: long, choice: 0, note: null } });
  assert.equal(done.refused, false, done.text);
  assert.equal((await taskNow()).decisions.find((each) => each.id === id)?.quote, long);
});

test("only the user's own words in this thread, typed after the question, answer it", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const { call, userWrites, taskNow, ask } = await host(t);
  userWrites("Any colour is fine as long as they burn slowly");
  t.mock.timers.tick(1000);
  const id = await ask();
  t.mock.timers.tick(1000);
  // Typed before the question, sent from another thread, or the session's own reading: none answers it.
  userWrites("match them to the icing", "thr_chief");
  t.mock.timers.tick(1000);
  for (const quote of ["Any colour is fine as long as they burn slowly", "match them to the icing", "the user settled on white candles"]) {
    const refused = await call("visor_question", { id, answer: { quote, choice: 0, note: null } });
    assert.ok(refused.refused, quote);
    assert.match(refused.text, /not in what the user typed/);
  }
  assert.equal((await taskNow()).decisions[0]?.status, "waiting");
});

test("an answer names an option or says what the user's words say, never neither", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const { call, userWrites, taskNow, recordsNow, ask } = await host(t);
  const id = await ask();
  t.mock.timers.tick(1000);
  userWrites("no candles at all then, put a paper flag on top");
  t.mock.timers.tick(1000);
  assert.match((await call("visor_question", { id, answer: { quote: "put a paper flag on top", choice: null, note: null } })).text, /as choice, or what they say as note/);
  assert.match((await call("visor_question", { id, answer: { quote: "put a paper flag on top", choice: 2, note: null } })).text, /no option 2/);
  assert.match((await call("visor_question", { id, answer: { quote: "a paper flag", choice: null, note: null }, withdraw: "Moot." })).text, /one of them/);
  assert.match((await call("visor_question", { id })).text, /one of them/);
  const done = await call("visor_question", { id, answer: { quote: "no candles at all then", choice: null, note: "A paper flag, and no candle." } });
  assert.equal(done.refused, false, done.text);
  const closed = (await taskNow()).decisions[0];
  assert.equal(closed?.choice, null);
  assert.equal(closed?.note, "A paper flag, and no candle.");
  const [record] = await recordsNow();
  assert.equal(record?.choice, "A paper flag, and no candle.");
  assert.equal(record?.recommended, null);
});

test("a question that no longer applies is withdrawn with a reason the Build sheet shows, and leaves the queue", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const { call, taskNow, recordsNow, ask, queued, harness } = await host(t);
  const id = await ask();
  const done = await call("visor_question", { id, withdraw: "The form now makes the customer pick a colour." });
  assert.equal(done.refused, false, done.text);
  const task = await taskNow();
  const withdrawn = task.decisions[0];
  assert.equal(withdrawn?.status, "withdrawn");
  assert.equal(withdrawn?.why, "The form now makes the customer pick a colour.");
  assert.equal(withdrawn?.answeredBy, null);
  assert.deepEqual(asksOf(task), []);
  assert.deepEqual(await queued(), []);
  // The user decided nothing: the record keeps no answer of theirs.
  assert.deepEqual(await recordsNow(), []);
  // A pane still showing the card, and the session again, find it withdrawn.
  await assert.rejects(harness.callRpc("decision_answer", { threadId: TASK, id, choice: 0, note: null }), /withdrew that question/);
  assert.match((await call("visor_question", { id, withdraw: "Again." })).text, /withdrawn already/);
});

test("a go card takes only the user's Go press, and can be withdrawn", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const { call, setUp, userWrites, taskNow } = await host(t);
  await setUp("visor_go", { ...GO, command: "aws s3 rm s3://bucket/key --profile prod", folder: "/repo", why: "Delete the key on the prod bucket." });
  const id = (await taskNow()).decisions[0]?.id;
  t.mock.timers.tick(1000);
  userWrites("go ahead, run it");
  t.mock.timers.tick(1000);
  assert.match((await call("visor_question", { id, answer: { quote: "go ahead, run it", choice: 0, note: null } })).text, /only the user's Go press/);
  assert.equal((await taskNow()).decisions[0]?.status, "waiting");
  assert.equal((await call("visor_question", { id, withdraw: "The key is gone already." })).refused, false);
  assert.equal((await taskNow()).decisions[0]?.status, "withdrawn");
});

test("an answer typed in the thread that changes an earlier decision takes its place", async (t) => {
  const old = { id: "r1", at: 1, threadId: "thr_other", task: "Cakes", kind: "question", question: QUESTION, options: [], choice: "No candles" };
  const { call, setUp, userWrites, taskNow, recordsNow } = await host(t, { records: [old] });
  await setUp("visor_ask", { ...REASONS, plain: "What colour are the candles when nobody chose one?", question: QUESTION, options: OPTIONS.map((each, index) => ({ ...each, replaces: index === 0 })), reversible: true, rests: ["today"], precedent: "r1" });
  await new Promise((resolve) => setTimeout(resolve, 2));
  userWrites(ANSWER);
  const done = await call("visor_question", { id: (await taskNow()).decisions[0]!.id, answer: { quote: QUOTE, choice: 0, note: null } });
  assert.equal(done.refused, false, done.text);
  assert.equal((await recordsNow()).find((each) => each.threadId === TASK)?.replaces, "r1");
  assert.match((await call("visor_decisions", { ids: ["nothing"] })).text, /No decision nothing in the record/);
  assert.match((await call("visor_decisions", {})).text, /Give query/);
});

test("the user's own answer replaces one the chief gave in their place, and the chief's record no longer stands", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const asked = { id: "q1", question: QUESTION, options: OPTIONS, reversible: true, status: "answered", answeredBy: "chief", choice: 1, askedAt: 999_000, answeredAt: 999_500 };
  const chiefs = { id: "r1", at: 999_500, threadId: TASK, task: TASK, kind: "question", question: QUESTION, options: OPTIONS.map((each) => each.label), choice: OPTIONS[1]?.label, by: "chief", precedent: "r0" };
  const { call, userWrites, taskNow, recordsNow } = await host(t, { [`task:${TASK}`]: taskSchema.parse({ decisions: [asked] }), records: [chiefs] });
  userWrites(ANSWER);
  t.mock.timers.tick(1000);
  // A question the chief answered waits on no one: there is nothing to withdraw.
  assert.match((await call("visor_question", { id: "q1", withdraw: "Moot." })).text, /chief answered question q1 already/);
  const done = await call("visor_question", { id: "q1", answer: { quote: QUOTE, choice: 0, note: null } });
  assert.equal(done.refused, false, done.text);
  assert.match(done.text, /replaces the chief's/);
  const closed = (await taskNow()).decisions[0];
  assert.equal(closed?.answeredBy, "user");
  assert.equal(closed?.choice, 0);
  const records = await recordsNow();
  assert.equal(records.find((each) => each.id === "r1")?.overruled, true);
  assert.equal(records.find((each) => each.by === "user")?.choice, OPTIONS[0]?.label);
});

test("an unknown question is refused", async (t) => {
  const { call } = await host(t);
  assert.match((await call("visor_question", { id: "nope", withdraw: "Moot." })).text, /No question nope/);
});

test("a question carries the phase the task stood in when it was asked, for a step back to withdraw it", async (t) => {
  const { taskNow, ask } = await host(t);
  const id = await ask();
  // Briefed, with no plan yet: the task stands in its plan phase.
  assert.equal((await taskNow()).decisions.find((each) => each.id === id)?.phase, "plan");
});

test("an answer in the user's own words reaches the session as theirs, with no option picked, and the record keeps it", async (t) => {
  const { ask, taskNow, recordsNow, queued, harness, sent } = await host(t);
  const id = await ask();
  const press = (choice: number | null, note: string | null) => harness.callRpc("decision_answer", { threadId: TASK, id, choice, note });
  await assert.rejects(press(null, null), /Write your answer, or pick an option/);
  await assert.rejects(press(null, "  "), /Write your answer, or pick an option/);
  assert.equal((await taskNow()).decisions.at(-1)?.status, "waiting");
  await press(null, "A paper flag, with no candle.");
  const answered = (await taskNow()).decisions.at(-1);
  assert.deepEqual([answered?.status, answered?.answeredBy, answered?.choice, answered?.note, answered?.quote], ["answered", "user", null, "A paper flag, with no candle.", "A paper flag, with no candle."]);
  assert.ok(sent.some((text) => /The answer, in the user's own words, with no option picked: A paper flag, with no candle\./.test(text)), sent.join("\n---\n"));
  const [record] = await recordsNow();
  assert.deepEqual([record?.choice, record?.recommended, record?.note], ["A paper flag, with no candle.", null, null]);
  assert.deepEqual(await queued(), []);
});

test("a command and a switch take one of their options, never words alone", async (t) => {
  const { setUp, taskNow, harness } = await host(t);
  await setUp("visor_go", { ...GO, command: "aws s3 rm s3://bucket/key --profile prod", folder: "/repo", why: "Delete the key on the prod bucket?" });
  const id = (await taskNow()).decisions.at(-1)?.id;
  await assert.rejects(harness.callRpc("decision_answer", { threadId: TASK, id, choice: null, note: "Go ahead" }), /Pick one of the options/);
  assert.equal((await taskNow()).decisions.at(-1)?.status, "waiting");
  const asked = await taskNow();
  const { harness: switching } = await host(t, { [`task:${TASK}`]: { ...asked, brief: null, decisions: [{ ...asked.decisions.at(-1), id: "s1", command: null, go: null, toChange: "Build it." }] } });
  await assert.rejects(switching.callRpc("decision_answer", { threadId: TASK, id: "s1", choice: null, note: "Go ahead" }), /Pick one of the options/);
});
