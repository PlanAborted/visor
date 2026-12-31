// The earlier decision a question names: a tool that takes a question hands back the closest earlier decisions
// before the question reaches the user, and the session names one, or none. bb is the SDK's fake host.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { recordSchema, type DecisionRecord, type Task } from "../model/index.js";
import { createPrecedents } from "../domains/decisions/precedents.js";
import plugin from "../server.js";
import { stands } from "../read/stands.js";
import { DRAWN, REASONS, briefed, call, refusal, workHost } from "./support/host.js";

const TASK = "thr_task";
const ON = { threadId: TASK };
const NIGHT = "Should the export run every night or every hour?";

const record = (fields: Partial<DecisionRecord> & Pick<DecisionRecord, "id">) => ({
  at: 1_000,
  threadId: "thr_other",
  task: "Nightly export",
  kind: "question",
  question: NIGHT,
  options: ["Every night", "Every hour"],
  choice: "Every night",
  ...fields,
});

const CARD = {
  ...REASONS,
  plain: "When does the refund export run?",
  question: "Does the refund export run at night?",
  options: [
    { label: "At night", effect: "The file is there in the morning." },
    { label: "At noon", effect: "The file is there after lunch." },
  ],
  reversible: true,
  rests: ["today"],
};

async function host(t: TestContext, records: unknown[]) {
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId }),
        update: async () => ({}),
        list: async () => [],
        send: async () => ({}),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [] },
    } as never,
  });
  await bb.storage.kv.set("records", records);
  await plugin(bb);
  await briefed(harness, TASK);
  const taskNow = async () => (await harness.callRpc("task_get", ON)) as Task;
  return { harness, taskNow };
}

test("a question that names no earlier decision comes back with the closest ones, and is put once it names one", async (t) => {
  const { harness, taskNow } = await host(t, [record({ id: "r1", note: "Partners read it in the morning.", by: "chief" }), record({ id: "r2", task: "Land button", question: "Which colour is the button?", options: ["Green", "Blue"], choice: "Green" })]);
  const back = await refusal(harness, "visor_ask", CARD, ON);
  assert.match(back, /Nothing is on the page yet/);
  assert.match(back, /^\[r1\] 1970-01-01 chief: Should the export run every night or every hour\? => Every night$/m);
  assert.doesNotMatch(back, /\[r2\]/);
  assert.deepEqual((await taskNow()).decisions, []);
  await call(harness, "visor_ask", { ...CARD, precedent: "r1" }, ON);
  assert.equal((await taskNow()).decisions[0]?.precedent, "r1");
});

test("none is taken only once the closest decisions were handed back for that question, and the question then names nothing", async (t) => {
  const { harness, taskNow } = await host(t, [record({ id: "r1" })]);
  assert.match(await refusal(harness, "visor_ask", { ...CARD, precedent: "none" }, ON), /^\[r1\] /m);
  await call(harness, "visor_ask", { ...CARD, precedent: "none" }, ON);
  assert.equal((await taskNow()).decisions[0]?.precedent, null);
  assert.match(await refusal(harness, "visor_ask", { ...CARD, question: "Does the invoice export run at night?", precedent: "none" }, ON), /^\[r1\] /m);
});

test("a decision the record lacks, or one taken back, is refused as precedent", async (t) => {
  const { harness, taskNow } = await host(t, [record({ id: "r1", by: "chief", overruled: true })]);
  assert.match(await refusal(harness, "visor_ask", { ...CARD, precedent: "r9" }, ON), /No decision r9 in the record/);
  assert.match(await refusal(harness, "visor_ask", { ...CARD, precedent: "r1" }, ON), /r1 no longer stands/);
  assert.deepEqual((await taskNow()).decisions, []);
});

test("a question goes straight to the page when only this task, a Go or a decision taken back shares its words", async (t) => {
  const { harness, taskNow } = await host(t, [
    record({ id: "own", threadId: TASK }),
    record({ id: "go", options: ["Go", "No"], choice: "Go" }),
    record({ id: "back", by: "chief", overruled: true }),
  ]);
  await call(harness, "visor_ask", CARD, ON);
  assert.equal((await taskNow()).decisions.length, 1);
});

test("the interview's questions of the user's come back the same way, each named, and a fact of the session's does not", async (t) => {
  const { harness, taskNow } = await host(t, [record({ id: "r1" })]);
  const branch = {
    id: "when",
    title: "When it runs",
    plain: "When does the refund export run?",
    question: "Does the refund export run at night?",
    why: "It decides when the file is there.",
    changes: [
      { answer: "At night", effect: "The file is there in the morning." },
      { answer: "At noon", effect: "The file is there after lunch." },
    ],
    take: "At night.",
    rests: ["today"],
  };
  const fact = { id: "today-runs", title: "Today", question: "When does the export run today?", why: "It shows the change.", take: "At night.", whose: "session" };
  const map = (branches: unknown[]) => ({ ask: "Export the refunds", branches });
  const back = await refusal(harness, "visor_intent", map([branch, fact]), ON);
  assert.match(back, /- Does the refund export run at night\?\n {2}closest first: r1/);
  assert.doesNotMatch(back, /- When does the export run today\?/);
  assert.equal((await taskNow()).interview, null);
  await call(harness, "visor_intent", map([{ ...branch, precedent: "r1" }, fact]), ON);
  assert.deepEqual((await taskNow()).interview?.branches.map((each) => each.precedent), ["r1", null]);
  await call(harness, "visor_intent", { branches: [{ ...branch, take: "At noon.", precedent: "none" }] }, ON);
  assert.equal((await taskNow()).interview?.branches[0]?.precedent, null);
});

test("an answer the user changed since, or a choice whose plan was replaced, is neither handed back nor taken", async (t) => {
  const { harness, taskNow } = await host(t, [
    record({ id: "old", item: "branch:when", choice: "Every hour" }),
    record({ id: "new", at: 2_000, item: "branch:when" }),
    record({ id: "plan1", at: 3_000, threadId: "thr_plan", kind: "plan", question: "The first plan", options: [], choice: "Approved" }),
    record({ id: "gone", at: 3_001, threadId: "thr_plan", kind: "plan-choice" }),
    record({ id: "plan2", at: 4_000, threadId: "thr_plan", kind: "plan", question: "The second plan", options: [], choice: "Approved" }),
  ]);
  const back = await refusal(harness, "visor_ask", CARD, ON);
  assert.match(back, /closest first: new\n/);
  for (const id of ["old", "gone"]) assert.match(await refusal(harness, "visor_ask", { ...CARD, precedent: id }, ON), new RegExp(`${id} no longer stands`));
  assert.deepEqual((await taskNow()).decisions, []);
});

test("the 50 closest come back and no more, one short line each, and the options' words count as the question's do", async (t) => {
  const { harness } = await host(t, [
    ...Array.from({ length: 51 }, (_, index) => record({ id: `r${index}`, at: 1_000 + index, choice: `Every night, ${"as before ".repeat(100)}` })),
    record({ id: "noon", task: "Lunch", question: "Who opens the till at noon?", options: ["Marie", "Sam"], choice: "Marie" }),
  ]);
  const back = await refusal(harness, "visor_ask", CARD, ON);
  const ids = /closest first: (.*)/.exec(back)?.[1]?.split(", ") ?? [];
  assert.equal(ids.length, 50);
  assert.equal(ids[0], "noon");
  const lines = back.split("\n").filter((line) => line.startsWith("["));
  assert.equal(lines.length, 50);
  assert.ok(lines.every((line) => line.length < 350));
});

test("a routine yes is not handed back, and what the user wrote on one is", async (t) => {
  const { harness } = await host(t, [
    record({ id: "yes", kind: "plan", question: `${NIGHT} v1`, options: [], choice: "Approved" }),
    record({ id: "noted", kind: "built", question: `${NIGHT} v2`, options: [], choice: "Sent back", note: "Run it at night." }),
    record({ id: "chiefs", kind: "built", question: `${NIGHT} v3`, options: [], choice: "Sent back", note: "Run it at noon.", by: "chief" }),
    record({ id: "agreed", kind: "intent", question: `The intent: ${NIGHT}`, options: [], choice: "Agreed" }),
    record({ id: "answer", kind: "intent" }),
    record({ id: "typedgo", options: [], choice: "Go" }),
  ]);
  const back = await refusal(harness, "visor_ask", CARD, ON);
  const ids = /closest first: (.*)/.exec(back)?.[1]?.split(", ") ?? [];
  assert.deepEqual(ids.sort(), ["answer", "noted"]);
});

test("each look is logged once it is answered, with the decision it named or none", async (t) => {
  const { harness } = await host(t, [record({ id: "r1" })]);
  const looks = async () => (JSON.parse((await harness.runCli(["looks"])).stdout ?? "") as { threadId: string; act: string; about: string; named: string | null }[]).map(({ threadId, act, about, named }) => ({ threadId, act, about, named }));
  await refusal(harness, "visor_ask", CARD, ON);
  assert.deepEqual(await looks(), []);
  await call(harness, "visor_ask", { ...CARD, precedent: "none" }, ON);
  assert.deepEqual(await looks(), [{ threadId: TASK, act: "question", about: CARD.question, named: null }]);
  const other = { ...CARD, question: "Does the invoice export run at night?" };
  await refusal(harness, "visor_ask", other, ON);
  await call(harness, "visor_ask", { ...other, precedent: "r1" }, ON);
  assert.deepEqual((await looks()).find((look) => look.about === other.question), { threadId: TASK, act: "question", about: other.question, named: "r1" });
});

test("a first plan comes back with the closest earlier choices, and a revision of the plan in force does not", async (t) => {
  const { harness, taskNow } = await host(t, [record({ id: "r1" })]);
  await call(harness, "visor_intent", { ask: "Run the export every night", asStated: true }, ON);
  const plan = {
    intent: "The export runs every night.",
    context: [{ text: "No export runs.", source: "README.md:1" }],
    approach: [{ text: "Add a nightly run." }],
    steps: [{ title: "Add the nightly run", owner: "claude", check: "It runs." , serves: [1] }],
    risk: { reversible: true, undo: "A revert undoes it.", reach: "The shop repo only." },
    stakes: { approachOpen: false, wideReach: false },
    changesData: false,
    renames: [],
    realSystems: [],
    ...DRAWN,
  };
  assert.match(await refusal(harness, "visor_propose_plan", plan, ON), /The plan is not proposed yet[^]*^\[r1\] /m);
  assert.equal((await taskNow()).plan, null);
  await call(harness, "visor_propose_plan", { ...plan, precedent: "none" }, ON);
  assert.equal((await taskNow()).plan?.version, 1);
  await call(harness, "visor_propose_plan", { ...plan, intent: "The export runs every night at two.", revision: "The hour is known now." }, ON);
  assert.equal((await taskNow()).plan?.version, 2);
});

const REPLACING = { ...CARD, options: [CARD.options[0]!, { ...CARD.options[1]!, replaces: true }] };

test("the press on an answer that replaces puts the new decision in the old one's place, and taking it back makes the old one stand again", async (t) => {
  const { harness, taskNow } = await host(t, [record({ id: "r1" })]);
  const records = async () => (await harness.callRpc("records_all", null)) as DecisionRecord[];
  const found = async () => (JSON.parse(await call(harness, "visor_decisions", { query: NIGHT }, ON)) as { id: string }[]).map((each) => each.id);
  await call(harness, "visor_ask", { ...REPLACING, precedent: "r1" }, ON);
  await harness.callRpc("decision_answer", { ...ON, id: (await taskNow()).decisions[0]!.id, choice: 1, note: null });
  const taken = (await records()).find((each) => each.threadId === TASK)!;
  assert.equal(taken.replaces, "r1");
  assert.deepEqual(await found(), [taken.id]);
  assert.match(await refusal(harness, "visor_ask", { ...CARD, question: "Is the export daily?", precedent: "r1" }, ON), /r1 no longer stands/);
  await harness.callRpc("decision_take_back", { recordId: taken.id });
  assert.deepEqual(await found(), ["r1"]);
});

test("the press on an answer that keeps the old decision replaces nothing", async (t) => {
  const { harness, taskNow } = await host(t, [record({ id: "r1" })]);
  await call(harness, "visor_ask", { ...REPLACING, precedent: "r1" }, ON);
  await harness.callRpc("decision_answer", { ...ON, id: (await taskNow()).decisions[0]!.id, choice: 0, note: null });
  const taken = ((await harness.callRpc("records_all", null)) as DecisionRecord[]).find((each) => each.threadId === TASK);
  assert.equal(taken?.replaces, null);
});

test("a press replaces the decision that holds now, where a newer one took the named one's place while the question waited", async (t) => {
  const { harness, taskNow } = await host(t, [record({ id: "r1" })]);
  const records = async () => (await harness.callRpc("records_all", null)) as DecisionRecord[];
  await call(harness, "visor_ask", { ...REPLACING, precedent: "r1" }, ON);
  await call(harness, "visor_ask", { ...REPLACING, question: "Does the refund export run once a day?", precedent: "r1" }, ON);
  const [first, second] = (await taskNow()).decisions;
  await harness.callRpc("decision_answer", { ...ON, id: second!.id, choice: 1, note: null });
  await harness.callRpc("decision_answer", { ...ON, id: first!.id, choice: 1, note: null });
  const all = await records();
  const [one, two] = [first!, second!].map(({ id }) => all.find((each) => each.item === `question:${id}`)!);
  assert.equal(one!.replaces, two!.id);
  assert.deepEqual(all.filter((each) => stands(each, all)).map((each) => each.id), [one!.id]);
});

test("a question answered again replaces what took the place of its first answer, and never that answer itself", async () => {
  const each = (id: string, at: number, more = {}) => recordSchema.parse({ id, at, threadId: "thr_other", kind: "question", question: NIGHT, choice: id, by: "user", ...more });
  const mine = { threadId: TASK, item: "question:q1" };
  const first = { ...mine, replaces: "r1" };
  for (const [kept, wants] of [
    [[each("r1", 1), each("x", 2, first)], "r1"],
    [[each("r1", 1), each("x", 2, { ...first, overruled: true }), each("y", 3, { replaces: "x" })], "y"],
  ] as const) {
    const { replacedWith } = createPrecedents({ all: async () => [...kept] }, { keep: () => {} });
    assert.equal(await replacedWith({ answer: { replaces: true }, precedent: "r1", by: "user", ...mine }), wants);
  }
});

test("an answer that says replaces is refused on a question that names no earlier decision", async (t) => {
  const { harness, taskNow } = await host(t, []);
  assert.match(await refusal(harness, "visor_ask", REPLACING, ON), /says replaces, and the question names no earlier decision/);
  assert.deepEqual((await taskNow()).decisions, []);
});

test("an interview's answer that replaces takes the old decision's place, by its name or with details", async (t) => {
  for (const words of [null, "At noon\nOn weekdays only."]) {
    const { harness } = await host(t, [record({ id: "r1" })]);
    const branch = {
      id: "when",
      title: "When it runs",
      plain: "When does the refund export run?",
      question: "Does the refund export run at night?",
      why: "It decides when the file is there.",
      changes: [
        { answer: "At night", effect: "The file is there in the morning." },
        { answer: "At noon", effect: "The file is there after lunch.", replaces: true, isTake: true },
      ],
      take: "At noon",
      rests: ["today"],
      precedent: "r1",
    };
    await call(harness, "visor_intent", { ask: "Export the refunds", branches: [branch] }, ON);
    await harness.callRpc("intent_answer", { ...ON, id: "when", words });
    const taken = ((await harness.callRpc("records_all", null)) as DecisionRecord[]).find((each) => each.threadId === TASK);
    assert.equal(taken?.replaces, "r1");
  }
});
