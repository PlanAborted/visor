// The earlier decision a question names: a tool that takes a question hands back the closest earlier decisions
// before the question reaches the user, and the session names one, or none. bb is the SDK's fake host.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import type { DecisionRecord, Task } from "../model/index.js";
import plugin from "../server.js";
import { REASONS, briefed, call, refusal, workHost } from "./support/host.js";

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
  assert.match(back, /"id":"r1".*"choice":"Every night","note":"Partners read it in the morning\.","by":"chief"/);
  assert.doesNotMatch(back, /"id":"r2"/);
  assert.deepEqual((await taskNow()).decisions, []);
  await call(harness, "visor_ask", { ...CARD, precedent: "r1" }, ON);
  assert.equal((await taskNow()).decisions[0]?.precedent, "r1");
});

test("none is taken only once the closest decisions were handed back for that question, and the question then names nothing", async (t) => {
  const { harness, taskNow } = await host(t, [record({ id: "r1" })]);
  assert.match(await refusal(harness, "visor_ask", { ...CARD, precedent: "none" }, ON), /"id":"r1"/);
  await call(harness, "visor_ask", { ...CARD, precedent: "none" }, ON);
  assert.equal((await taskNow()).decisions[0]?.precedent, null);
  assert.match(await refusal(harness, "visor_ask", { ...CARD, question: "Does the invoice export run at night?", precedent: "none" }, ON), /"id":"r1"/);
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
  assert.match(back, /closest first: new, plan2, plan1\n/);
  for (const id of ["old", "gone"]) assert.match(await refusal(harness, "visor_ask", { ...CARD, precedent: id }, ON), new RegExp(`${id} no longer stands`));
  assert.deepEqual((await taskNow()).decisions, []);
});

test("the 15 closest come back and no more, and the options' words count as the question's do", async (t) => {
  const { harness } = await host(t, [
    ...Array.from({ length: 16 }, (_, index) => record({ id: `r${index}`, at: 1_000 + index })),
    record({ id: "noon", task: "Lunch", question: "Who opens the till at noon?", options: ["Marie", "Sam"], choice: "Marie" }),
  ]);
  const back = await refusal(harness, "visor_ask", CARD, ON);
  const ids = /closest first: (.*)/.exec(back)?.[1]?.split(", ") ?? [];
  assert.equal(ids.length, 15);
  assert.equal(ids[0], "noon");
});
