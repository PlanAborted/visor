// The decision record as a session and the user reach it: visor_decisions searches what the user decided,
// and chief_overrule takes back a decision the chief took in the user's place. bb is the SDK's fake host.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";

import { recordSchema, taskSchema, type DecisionRecord, type Task } from "../model/index.js";
import { reopen } from "../read/takeback.js";
import plugin from "../server.js";
import { workHost } from "./support/host.js";
import { until } from "./support/until.js";

const TASK = "thr_task";
const QUESTION = "Should the export run every night or every hour?";

const record = (fields: Partial<DecisionRecord> & Pick<DecisionRecord, "id" | "question" | "choice">) => ({
  at: 1_000,
  threadId: TASK,
  task: "Nightly export",
  kind: "question",
  options: ["Every night", "Every hour"],
  ...fields,
});

/** `delivers` holds a message on its way to a session until it settles. */
async function host(t: TestContext, stored: Record<string, unknown>, delivers: (text: string) => Promise<void> = async () => undefined) {
  const sent: string[] = [];
  const sentTo: { threadId: string; text: string }[] = [];
  const pushed: { title: string; body: string; threadId?: string }[] = [];
  const rows: unknown[] = [];
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId }),
        update: async () => ({}),
        list: async () => [],
        send: async ({ threadId, input }: { threadId: string; input: { text: string }[] }) => {
          const text = input.map((part) => part.text).join("");
          await delivers(text);
          sent.push(text);
          sentTo.push({ threadId, text });
        },
        timeline: async () => ({ rows, timelinePage: { olderCursor: null } }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [] },
      plugins: {
        callRpc: async ({ pluginId, method, input }: { pluginId: string; method: string; input: { title: string; body: string } }) => {
          assert.deepEqual([pluginId, method], ["push-notifications", "notifications.send"]);
          pushed.push(input);
          return { ok: true, channels: ["mobile"] };
        },
      },
    } as never,
  });
  for (const [key, value] of Object.entries(stored)) await bb.storage.kv.set(key, value);
  await plugin(bb);
  const search = async (given: Record<string, unknown>) => {
    const result = await harness.callAgentTool("visor_decisions", given, { threadId: TASK });
    assert.equal(typeof result, "string");
    return result as string;
  };
  const recordsNow = async () => (await harness.callRpc("records_all", null)) as DecisionRecord[];
  const taskNow = async () => (await harness.callRpc("task_get", { threadId: TASK })) as Task;
  const userWrites = (text: string) => void rows.push({ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text, createdAt: Date.now() });
  return { bb, harness, search, recordsNow, taskNow, sent, sentTo, pushed, userWrites };
}

test("visor_decisions finds the user's decisions that match, best match first, and leaves out a taken-back one", async (t) => {
  const { search } = await host(t, {
    records: [
      record({ id: "r1", at: 1_000, question: QUESTION, choice: "Every night", note: "Partners read it in the morning." }),
      record({ id: "r2", at: 2_000, question: "Should the export run at night?", options: ["Yes", "No"], choice: "Yes" }),
      record({ id: "r3", at: 3_000, question: QUESTION, choice: "Every hour", by: "chief", overruled: true }),
      record({ id: "r4", at: 4_000, task: "Land button", question: "Which colour is the Land button?", options: ["Green", "Blue"], choice: "Green" }),
    ],
  });
  const found = JSON.parse(await search({ query: "how often does the export run, every night or every hour?" })) as Record<string, unknown>[];
  assert.deepEqual(found.map((each) => each.id), ["r1", "r2"]);
  assert.deepEqual(found[0], {
    id: "r1",
    date: "1970-01-01",
    task: "Nightly export",
    kind: "question",
    question: QUESTION,
    options: ["Every night", "Every hour"],
    choice: "Every night",
    note: "Partners read it in the morning.",
    by: "user",
    replaces: null,
    reversible: null,
  });
});

test("visor_decisions keeps to the kind and the limit it is given", async (t) => {
  const { search } = await host(t, {
    records: [
      record({ id: "r1", at: 1_000, question: QUESTION, choice: "Every night" }),
      record({ id: "r2", at: 2_000, kind: "plan", question: QUESTION, choice: "Approved" }),
      record({ id: "r3", at: 3_000, question: QUESTION, choice: "Every hour" }),
    ],
  });
  const ids = async (given: Record<string, unknown>) => (JSON.parse(await search({ query: QUESTION, ...given })) as { id: string }[]).map((each) => each.id);
  assert.deepEqual(await ids({ kind: "plan" }), ["r2"]);
  assert.deepEqual(await ids({ limit: 1 }), ["r3"]);
});

test("visor_decisions leaves a routine yes and an answer given again out, and reads decisions whole by their ids", async (t) => {
  const { search } = await host(t, {
    records: [
      record({ id: "yes", at: 1_000, kind: "plan", question: QUESTION, choice: "Approved" }),
      record({ id: "old", at: 2_000, question: QUESTION, choice: "Every night", item: "question:q1", threadId: "thr_other" }),
      record({ id: "new", at: 3_000, question: QUESTION, choice: "Every hour", item: "question:q1", threadId: "thr_other" }),
    ],
  });
  const read = async (given: Record<string, unknown>) => (JSON.parse(await search(given)) as { id: string; stands?: boolean }[]).map(({ id, stands }) => ({ id, stands }));
  assert.deepEqual(await read({ query: QUESTION }), [{ id: "new", stands: undefined }]);
  assert.deepEqual(await read({ ids: ["yes", "old"] }), [{ id: "yes", stands: true }, { id: "old", stands: false }]);
});

test("visor_decisions brings the decision that shares a rare word before one that shares more words every decision holds", async (t) => {
  const { search } = await host(t, {
    records: [
      record({ id: "rare", at: 1_000, question: "What does the refund print?", options: ["The code", "Nothing"], choice: "The code" }),
      ...["r1", "r2", "r3", "r4"].map((id, index) => record({ id, at: 2_000 + index, question: "Should the export run every night?", choice: "Every night" })),
    ],
  });
  const found = JSON.parse(await search({ query: "Should every export run at night after a refund?" })) as { id: string }[];
  assert.equal(found[0]?.id, "rare");
});

test("visor_decisions says the question is new when nothing matches", async (t) => {
  const { search } = await host(t, { records: [record({ id: "r1", question: QUESTION, choice: "Every night" })] });
  assert.match(await search({ query: "Which colour is the Land button?" }), /No earlier decision matches/);
});

test("chief_overrule takes back the chief's answer: the question waits on the user again and the session is told", async (t) => {
  const asked = { id: "q1", question: QUESTION, options: [{ label: "Every night", effect: "One run." }, { label: "Every hour", effect: "24 runs." }], reversible: true, status: "answered", answeredBy: "chief", choice: 1, askedAt: 900, answeredAt: 1_000 };
  const { harness, recordsNow, taskNow, sent } = await host(t, {
    [`task:${TASK}`]: taskSchema.parse({ decisions: [asked] }),
    records: [record({ id: "r1", question: QUESTION, choice: "Every hour", by: "chief", reason: "Precedent r0.", item: "question:q1" })],
  });
  assert.deepEqual(await harness.callRpc("chief_overrule", { recordId: "r1" }), { ok: true });
  assert.equal((await recordsNow()).find((each) => each.id === "r1")?.overruled, true);
  const reopened = (await taskNow()).decisions[0];
  assert.equal(reopened?.status, "waiting");
  assert.equal(reopened?.answeredBy, null);
  assert.equal(reopened?.choice, null);
  assert.ok(sent.some((text) => text.includes(`I take back the chief's decision: ${QUESTION}`)), sent.join("\n"));
});

const planned = (status: string) => ({ kind: "plan", version: 1, status, by: "user", tier: "medium", choices: [], note: null, body: { intent: "Export the entries", steps: [{ title: "Write it", owner: "claude" }], risk: { reach: "The export", reversible: true, undo: "Revert it" } } });

test("the user takes back a press of their own: the plan waits on them again, and the session hears it in its turn", async (t) => {
  const { harness, recordsNow, taskNow, sent } = await host(t, {
    [`task:${TASK}`]: taskSchema.parse({ plan: planned("approved"), steps: [{ title: "Write it", owner: "claude" }] }),
    records: [record({ id: "r1", kind: "plan", question: "Plan v1: Export the entries", choice: "Approved", item: "plan:1" })],
  });
  assert.deepEqual(await harness.callRpc("decision_take_back", { recordId: "r1" }), { ok: true });
  assert.equal((await taskNow()).plan?.status, "waiting");
  assert.equal((await recordsNow())[0]?.overruled, true);
  assert.ok(sent.some((text) => text.includes("I take back what I decided: Plan v1: Export the entries") && text.includes("Stop what depends on it")), sent.join("\n"));
});

const settled = { id: "b1", question: QUESTION, whose: "user", state: "answered", answer: "Every night", answeredBy: "user", at: 1, settledAt: 2, take: "Every night", why: "x", options: [], after: [] };
const agreedInterview = { ask: "Export", branches: [settled], changedAt: 2, understanding: { purpose: "Export the entries.", done: ["A file downloads."] }, statedAt: 3, agreed: { quote: "yes", at: 4 } };

for (const [what, given, state] of [
  ["their yes to the intent", { item: "intent", choice: "Agreed" }, "answered"],
  ["an answer of the interview", { item: "branch:b1", choice: "Every night" }, "open"],
] as const) {
  test(`the user takes back ${what}: the interview kept apart from the task holds it no more`, async (t) => {
    const { harness, taskNow } = await host(t, {
      [`task:${TASK}`]: taskSchema.parse({}),
      [`interview:${TASK}`]: agreedInterview,
      records: [record({ id: "r1", kind: "intent", question: "The intent", ...given })],
    });
    assert.notEqual((await taskNow()).interview?.agreed, null);
    assert.deepEqual(await harness.callRpc("decision_take_back", { recordId: "r1" }), { ok: true });
    const { interview } = await taskNow();
    assert.deepEqual([interview?.agreed, interview?.branches[0]?.state], [null, state]);
  });
}

const asksNightly = { id: "q1", question: QUESTION, options: [{ label: "Every night", effect: "One run." }, { label: "Every hour", effect: "24 runs." }], reversible: true, status: "waiting", askedAt: 900 };
for (const [what, stored, older, answer, waitsAgain] of [
  [
    "a question's",
    { [`task:${TASK}`]: taskSchema.parse({ decisions: [asksNightly] }) },
    { kind: "question", item: "question:q1" },
    ["decision_answer", { threadId: TASK, id: "q1", choice: 0, note: null }],
    ({ decisions }: Task) => decisions[0]?.status === "waiting",
  ],
  [
    "an interview's",
    { [`task:${TASK}`]: taskSchema.parse({}), [`interview:${TASK}`]: { ...agreedInterview, agreed: null, branches: [{ ...settled, state: "open", answer: null, answeredBy: null, settledAt: null }] } },
    { kind: "intent", item: "branch:b1" },
    ["intent_answer", { threadId: TASK, id: "b1", words: null }],
    ({ interview }: Task) => interview?.branches[0]?.state === "open",
  ],
] as const) {
  test(`${what} answer is taken back while its message is on its way: it waits again, though the page still names an older answer`, async (t) => {
    let arrive = () => {};
    const onItsWay = new Promise<void>((resolve) => (arrive = resolve));
    let leaves = () => {};
    const left = new Promise<void>((resolve) => (leaves = resolve));
    const { harness, recordsNow, taskNow, sentTo } = await host(
      t,
      { ...stored, records: [record({ id: "r1", question: QUESTION, choice: "Every hour", ...older })] },
      (text) => (text.includes("Every night") && !text.includes("take back") ? (leaves(), onItsWay) : Promise.resolve()),
    );
    const answered = harness.callRpc(answer[0], answer[1]);
    await left;
    const taken = harness.callRpc("decision_take_back", { recordId: "r1" });
    // The take-back is refused or done by now, were it not to wait for the answer.
    await Promise.race([taken.catch(() => undefined), new Promise((resolve) => setTimeout(resolve, 50))]);
    arrive();
    await answered;
    assert.deepEqual(await taken, { ok: true });
    assert.ok(waitsAgain(await taskNow()));
    assert.deepEqual((await recordsNow()).map(({ choice, overruled }) => [choice, overruled]), [["Every night", true], ["Every hour", false]]);
    const toSession = sentTo.filter(({ threadId, text }) => threadId === TASK && text.includes("Every night"));
    assert.equal(toSession.length, 2);
    assert.match(toSession[1]!.text, /I take back what I decided/, "the session hears the answer first, then that it no longer stands");
  });
}

test("an answer's record is kept while its message is on its way, so the page can take it back, and a late second take-back leaves the next answer", async (t) => {
  let arrive = () => {};
  const onItsWay = new Promise<void>((resolve) => (arrive = resolve));
  let leaves = () => {};
  const left = new Promise<void>((resolve) => (leaves = resolve));
  const { harness, recordsNow, taskNow } = await host(t, { [`task:${TASK}`]: taskSchema.parse({ decisions: [asksNightly] }) }, (text) => (text.includes("The answer: Every night") ? (leaves(), onItsWay) : Promise.resolve()));
  const answer = (choice: number) => harness.callRpc("decision_answer", { threadId: TASK, id: "q1", choice, note: null });
  const answered = answer(0);
  await left;
  assert.equal(((await answered) as Task).decisions[0]?.choice, 0, "the page is answered before the message arrives");
  const [first] = await recordsNow();
  assert.equal(first?.choice, "Every night");
  arrive();
  assert.deepEqual(await harness.callRpc("decision_take_back", { recordId: first!.id }), { ok: true });
  await answer(1);
  await harness.callRpc("decision_take_back", { recordId: first!.id });
  assert.equal((await taskNow()).decisions[0]?.choice, 1);
  assert.deepEqual((await recordsNow()).map(({ choice, overruled }) => [choice, overruled]).sort(), [["Every hour", false], ["Every night", true]]);
});

test("an answer whose message fails stands, and the user is told that its session did not hear it", async (t) => {
  const { harness, taskNow, pushed } = await host(t, { [`task:${TASK}`]: taskSchema.parse({ decisions: [asksNightly] }) }, async (text) => {
    if (text.includes("The answer: Every night")) throw new Error("fetch failed");
  });
  await harness.callRpc("decision_answer", { threadId: TASK, id: "q1", choice: 0, note: null });
  await until(() => pushed, (all) => all.length > 0, "the push that names the missed answer");
  assert.match(pushed[0]!.body, /is kept, but its session was not told of it: fetch failed/);
  assert.equal((await taskNow()).decisions[0]?.status, "answered");
});

test("an answer whose last write fails after its message arrived says that the session was told", async (t) => {
  let arrived = false;
  const { bb, harness, pushed } = await host(t, { [`task:${TASK}`]: taskSchema.parse({ decisions: [asksNightly] }) }, async (text) => void (arrived ||= text.includes("The answer: Every night")));
  const { kv } = bb.storage;
  const set = kv.set.bind(kv);
  kv.set = async (key: string, value: unknown) => {
    if (arrived && key === `task:${TASK}`) throw new Error("the disk is full");
    return set(key, value);
  };
  await harness.callRpc("decision_answer", { threadId: TASK, id: "q1", choice: 0, note: null });
  await until(() => pushed, (all) => all.length > 0, "the push that names the unfinished answer");
  assert.match(pushed[0]!.body, /is kept and its session was told, but the plugin did not finish what follows: .*the disk is full/);
});

test("a press is taken back only while what it set off runs, and never one confirmed as not undone, nor a command", async (t) => {
  const answered = { id: "q1", question: QUESTION, options: [{ label: "Every night", effect: "One run." }, { label: "Every hour", effect: "24 runs." }], reversible: false, status: "answered", answeredBy: "user", choice: 0, askedAt: 900, answeredAt: 1_000 };
  const { harness, recordsNow, taskNow } = await host(t, {
    [`task:${TASK}`]: taskSchema.parse({ decisions: [answered, { ...answered, id: "q2", reversible: true, command: "npm run export" }], plan: planned("approved"), opened: [{ repo: "shop", url: "https://github.com/acme/shop/pull/1", state: "open" }] }),
    records: [
      record({ id: "r1", question: QUESTION, choice: "Every night", item: "question:q1", reversible: false }),
      record({ id: "r2", question: QUESTION, choice: "Every night", item: "question:q2" }),
      record({ id: "r3", kind: "plan", question: "Plan v1: x", choice: "Approved", item: "plan:1" }),
      record({ id: "r4", kind: "plan", question: "Plan v1: x", choice: "Approved", item: "plan:1", by: "chief" }),
    ],
  });
  const back = (recordId: string) => harness.callRpc("decision_take_back", { recordId });
  await assert.rejects(back("r1"), /cannot be undone/);
  await assert.rejects(back("r3"), /finished what it set off/);
  await assert.rejects(back("r4"), /not a decision of yours/);
  assert.equal(reopen(taskSchema.parse({ decisions: [{ ...answered, id: "q2", command: "npm run export" }] }), recordSchema.parse({ ...record({ id: "r2", question: QUESTION, choice: "Every night", item: "question:q2" }) })).task, null);
  assert.deepEqual((await recordsNow()).map((each) => each.overruled), [false, false, false, false]);
  assert.equal((await taskNow()).plan?.status, "approved");
});

test("chief_overrule refuses a decision the user took, and changes nothing", async (t) => {
  const { harness, recordsNow } = await host(t, { records: [record({ id: "r1", question: QUESTION, choice: "Every night" })] });
  await assert.rejects(harness.callRpc("chief_overrule", { recordId: "r1" }), /not a decision of the chief/);
  assert.equal((await recordsNow())[0]?.overruled, false);
});

test("the record copies what the kv value held into the plugin database and keeps the kv value", async (t) => {
  const held = [record({ id: "r1", at: 1_000, question: QUESTION, choice: "Every night" }), record({ id: "r2", at: 2_000, question: "Which colour?", choice: "Green" })];
  const { bb, recordsNow } = await host(t, { records: held });
  assert.deepEqual((await recordsNow()).map((each) => each.id), ["r2", "r1"]);
  const rows = bb.storage.database().prepare("SELECT id, at, thread_id AS threadId, kind FROM decision_records ORDER BY at").all();
  assert.deepEqual(rows, [
    { id: "r1", at: 1_000, threadId: TASK, kind: "question" },
    { id: "r2", at: 2_000, threadId: TASK, kind: "question" },
  ]);
  assert.equal(((await bb.storage.kv.get<unknown[]>("records")) ?? []).length, 2);
});

test("a decision added past the kv value's 256KB limit is kept and found", async (t) => {
  const note = "x".repeat(1_000);
  const held = Array.from({ length: 200 }, (_, index) => record({ id: `r${index}`, at: index, question: `Old question ${index}?`, choice: "Yes", note }));
  const { harness, search, recordsNow } = await host(t, { records: held });
  const added = [{ at: 1_000_000, task: "Nightly export", kind: "question", question: QUESTION, options: ["Every night", "Every hour"], choice: "Every hour", note: "y".repeat(40_000) }];
  assert.deepEqual(await harness.runCli(["record-import", JSON.stringify(added)]), { exitCode: 0, stdout: "Added 1 of 1.", stderr: "" });
  const all = await recordsNow();
  assert.equal(all.length, 201);
  assert.ok(Buffer.byteLength(JSON.stringify(all)) > 256 * 1024);
  const found = JSON.parse(await search({ query: QUESTION })) as { choice: string }[];
  assert.equal(found[0]?.choice, "Every hour");
});

test("a stored step that waited on a typed word is answered by a press, which its session hears and the store keeps", async (t) => {
  const { bb, harness, taskNow, sentTo } = await host(t, {
    [`task:${TASK}`]: taskSchema.parse({ steps: [{ title: "Read the page", owner: "claude", state: "waiting", note: "the page reads right", onUser: true, since: 900 }] }),
  });
  const [asked] = (await taskNow()).decisions;
  await harness.callRpc("decision_answer", { threadId: TASK, id: asked!.id, choice: 0, note: null });
  const stored = (await bb.storage.kv.get(`task:${TASK}`)) as Task;
  assert.deepEqual([stored.steps[0]?.state, stored.steps[0]?.onUser, stored.decisions.map((each) => [each.status, each.choice])], ["doing", null, [["answered", 0]]]);
  assert.match(sentTo.find((each) => each.threadId === TASK)?.text ?? "", /the page reads right[^]*Go on/);
});

test("a decision the record fails to save still lands, and reaches the chief and the phone once with what was lost", async (t) => {
  const asked = { id: "q1", question: QUESTION, options: [{ label: "Every night", effect: "One run." }, { label: "Every hour", effect: "24 runs." }], reversible: true, status: "waiting", askedAt: 900 };
  const { bb, harness, recordsNow, taskNow, sentTo, pushed } = await host(t, {
    chief: { threadId: "thr_chief" },
    [`task:${TASK}`]: taskSchema.parse({ decisions: [asked] }),
  });
  await recordsNow();
  bb.storage.database().exec("DROP TABLE decision_records");
  await harness.callRpc("decision_answer", { threadId: TASK, id: "q1", choice: 0, note: null });
  assert.equal((await taskNow()).decisions[0]?.status, "answered");
  const faults = sentTo.filter((each) => each.threadId === "thr_chief" && each.text.includes("The decision record did not save on task"));
  assert.equal(faults.length, 1, sentTo.map((each) => each.text).join("\n"));
  assert.match(faults[0]!.text, new RegExp(`${QUESTION.replace(/\?/g, "\\?")} -> Every night`));
  assert.equal(pushed.length, 1);
  assert.equal(pushed[0]?.title, "Decision record not saved");
  assert.match(pushed[0]!.body, /no such table: decision_records/);
});

test("a take-back of the chief's answer that the record fails still lands the user's answer, and reaches the chief and the phone", async (t) => {
  const asked = { id: "q1", question: QUESTION, options: [{ label: "Every night", effect: "One run." }, { label: "Every hour", effect: "24 runs." }], reversible: true, status: "answered", answeredBy: "chief", choice: 1, askedAt: 900, answeredAt: 1_000 };
  const { bb, harness, recordsNow, taskNow, sentTo, pushed, userWrites } = await host(t, {
    chief: { threadId: "thr_chief" },
    [`task:${TASK}`]: taskSchema.parse({ decisions: [asked] }),
  });
  await recordsNow();
  userWrites("Every night, please");
  bb.storage.database().exec("DROP TABLE decision_records");
  const said = await harness.callAgentTool("visor_question", { id: "q1", answer: { quote: "Every night, please", choice: 0, note: null } }, { threadId: TASK });
  assert.equal(typeof said, "string", JSON.stringify(said));
  const answered = (await taskNow()).decisions[0];
  assert.deepEqual([answered?.answeredBy, answered?.choice], ["user", 0]);
  assert.ok(sentTo.some((each) => each.threadId === "thr_chief" && each.text.includes(`The chief's answer stands, not taken back: ${QUESTION}`)), sentTo.map((each) => each.text).join("\n"));
  assert.equal(pushed.length, 2);
});
