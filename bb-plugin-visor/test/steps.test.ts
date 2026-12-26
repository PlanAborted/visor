// A step of the user's: done on their press, or on their own words, which the
// plugin finds in what they wrote to the session or to the chief (said.ts).
// bb is the SDK's fake host; each thread's timeline is the rows given here.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import type { Task } from "../model/index.js";
import { CHIEF_FIRST_PROMPT, NOTICE_LABEL } from "../kernel/said.js";
import plugin from "../server.js";
import { BRIEF, DRAWN, GROUNDING, REASONS, call, workHost } from "./support/host.js";

const TASK = "thr_task";
const CHIEF = "thr_chief";
const typed = (text: string) => ({ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text });
const LONG = `The Belgian list is uploaded. ${"Every price is checked against the shop. ".repeat(10)}`.trim();
const SESSION_SAID = [
  typed("/run-task Check the price lists"),
  typed("I signed the till in, it’s done on my side"),
  typed(LONG),
  { kind: "conversation", role: "assistant", text: "I think the French list is uploaded" },
];
const CHIEF_PASSED_ON = { kind: "conversation", role: "user", initiator: "agent", senderThreadId: CHIEF, text: "The chief passes on the user's own words." };
const CHIEF_SAID = [typed(CHIEF_FIRST_PROMPT), typed("Tell the price task: the French list is uploaded")];

async function taskWithAStepOfTheUser(t: TestContext, sessionRows: unknown[]) {
  const timelines: Record<string, unknown[]> = { [TASK]: sessionRows, [CHIEF]: CHIEF_SAID };
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        interactions: { list: async () => [] },
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId }),
        update: async () => ({}),
        list: async () => [],
        // bb shows what the plugin sends with the user's marks, as it shows what they type.
        send: async ({ threadId, senderThreadId, input }: { threadId: string; senderThreadId?: string; input: { text: string }[] }) => {
          (timelines[threadId] ??= []).push({ kind: "conversation", role: "user", initiator: senderThreadId ? "agent" : "user", senderThreadId: senderThreadId ?? null, text: input[0]?.text ?? "" });
          return {};
        },
        timeline: async ({ threadId }: { threadId: string }) => ({ rows: timelines[threadId] ?? [], timelinePage: { olderCursor: null } }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [] },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await plugin(bb);
  await call(harness, "visor_begin", { title: "Check the price lists" }, { threadId: TASK });
  await call(harness, "visor_ground", GROUNDING, { threadId: TASK });
  await call(harness, "visor_brief", BRIEF, { threadId: TASK });
  await call(harness, "visor_intent", { ask: "Check both price lists", asStated: true }, { threadId: TASK });
  const set = await harness.callAgentTool(
    "visor_propose_plan",
    {
      intent: "The shop shows both price lists.",
      steps: [
        { title: "Check the French list", owner: "claude", check: "The list loads." },
        { title: "Upload the Belgian list", owner: "you", inPerson: "sign-in" },
      ],
      changesData: false, renames: [], realSystems: [],
      ...DRAWN, risk: { reversible: true, undo: "A revert undoes it.", reach: "One page." },
      stakes: { approachOpen: false, wideReach: false },
    },
    { threadId: TASK },
  );
  assert.equal(typeof set, "string", JSON.stringify(set));
  const markTheirs = async (quote: string | null) => {
    const result = await harness.callAgentTool("visor_step", { number: 2, state: "done", quote }, { threadId: TASK });
    return typeof result === "string" ? { ok: true, text: result } : { ok: false, text: result.content.map((part) => ("text" in part ? part.text : "")).join("") };
  };
  const taskNow = async () => (await harness.callRpc("task_get", { threadId: TASK })) as Task;
  const stepOfTheUser = async () => (await taskNow()).steps[1];
  return { harness, markTheirs, stepOfTheUser, taskNow, timelines };
}

test("a step of the user's is done on their words in the session's chat, and its proof names them", async (t) => {
  const { markTheirs, stepOfTheUser } = await taskWithAStepOfTheUser(t, SESSION_SAID);
  // The user's curly apostrophe matches the session's straight one.
  const result = await markTheirs("it's done on my side");
  assert.ok(result.ok, result.text);
  assert.equal((await stepOfTheUser())?.state, "done");
  assert.equal((await stepOfTheUser())?.proof, `Done on your words: "it's done on my side"`);
});

test("words the user wrote to the chief count once the chief's message reached the session", async (t) => {
  const without = await taskWithAStepOfTheUser(t, SESSION_SAID);
  assert.equal((await without.markTheirs("the French list is uploaded")).ok, false);

  const passedOn = await taskWithAStepOfTheUser(t, [...SESSION_SAID, CHIEF_PASSED_ON]);
  const result = await passedOn.markTheirs("the French list is uploaded");
  assert.ok(result.ok, result.text);
  assert.equal((await passedOn.stepOfTheUser())?.proof, `Done on your words: "the French list is uploaded"`);
});

test("the user's words in the task's ask count before the chief wrote to the session, and the chief's words around them do not", async (t) => {
  const { harness, markTheirs, stepOfTheUser, taskNow } = await taskWithAStepOfTheUser(t, SESSION_SAID);
  const asked = { quote: "Check the price lists", ask: 'The user wrote: "the French list is uploaded". Start with the Belgian one.' };
  assert.equal((await harness.runCli(["set", TASK, JSON.stringify({ ...(await taskNow()), asked })])).exitCode, 0);
  assert.equal((await markTheirs("Start with the Belgian one")).ok, false);
  const result = await markTheirs("the French list is uploaded");
  assert.ok(result.ok, result.text);
  assert.equal((await stepOfTheUser())?.state, "done");
});

test("no quote, the session's own words, the chief's words and its first prompt leave the step the user's", async (t) => {
  const { markTheirs, stepOfTheUser } = await taskWithAStepOfTheUser(t, [...SESSION_SAID, CHIEF_PASSED_ON]);
  const noQuote = await markTheirs(null);
  assert.equal(noQuote.ok, false);
  assert.match(noQuote.text, /Step 2 is the user's/);
  for (const quote of ["I think the French list is uploaded", "The chief passes on the user's own words", "Read the tasks with visor_chief_tasks"]) {
    const result = await markTheirs(quote);
    assert.equal(result.ok, false, quote);
    assert.match(result.text, /not in what the user wrote/);
  }
  assert.equal((await stepOfTheUser())?.state, "todo");
});

test("a long quote stays whole in the proof, and the task stays readable", async (t) => {
  const { markTheirs, stepOfTheUser } = await taskWithAStepOfTheUser(t, SESSION_SAID);
  assert.ok(LONG.length > 300);
  const result = await markTheirs(LONG);
  assert.ok(result.ok, result.text);
  assert.equal((await stepOfTheUser())?.proof, `Done on your words: "${LONG}"`);
});

test("the user's tick on the Build sheet still reads as their press", async (t) => {
  const { harness, stepOfTheUser } = await taskWithAStepOfTheUser(t, SESSION_SAID);
  await harness.callRpc("step_set", { threadId: TASK, index: 1, state: "done" });
  assert.equal((await stepOfTheUser())?.proof, "Marked done by you.");
});

test("what the plugin sends as if typed is not the user's words: a notice, and a press in a pane", async (t) => {
  const notice = typed(`${NOTICE_LABEL}\nCarry out step 1: Check that the Dutch list is uploaded.`);
  const { harness, markTheirs, stepOfTheUser, taskNow } = await taskWithAStepOfTheUser(t, [...SESSION_SAID, notice]);
  await call(
    harness,
    "visor_ask",
    { ...REASONS, plain: "Did you upload the Dutch prices?", question: "Is the Dutch price list uploaded on your side?", options: [{ label: "Yes", effect: "The step is done." }, { label: "No", effect: "The step waits." }], rests: ["today"] },
    { threadId: TASK },
  );
  const question = (await taskNow()).decisions[0];
  assert.ok(question);
  // The pane's answer reaches the thread as the plugin's notice, which names the session's question.
  await harness.callRpc("decision_answer", { threadId: TASK, id: question.id, choice: 0, note: null });
  for (const quote of ["the Dutch list is uploaded", "the Dutch price list uploaded on your side"]) {
    const result = await markTheirs(quote);
    assert.equal(result.ok, false, quote);
    assert.match(result.text, /not in what the user wrote/);
  }
  assert.equal((await stepOfTheUser())?.state, "todo");
});

test("a card answer reaches the session as the plugin's notice, and the user's note on the card stays theirs to quote", async (t) => {
  const { harness, markTheirs, stepOfTheUser, taskNow, timelines } = await taskWithAStepOfTheUser(t, SESSION_SAID);
  await call(
    harness,
    "visor_ask",
    { ...REASONS, plain: "Did you upload the Belgian prices?", question: "Is the Belgian price list uploaded on your side?", options: [{ label: "Yes", effect: "The step is done." }, { label: "No", effect: "The step waits." }], rests: ["today"] },
    { threadId: TASK },
  );
  const question = (await taskNow()).decisions[0];
  assert.ok(question);
  const before = timelines[TASK]?.length ?? 0;
  await harness.callRpc("decision_answer", { threadId: TASK, id: question.id, choice: 0, note: "Uploaded the Belgian file on Tuesday morning" });
  const told = (timelines[TASK] ?? []).slice(before) as { senderThreadId: string | null; text: string }[];
  assert.equal(told.length, 1, JSON.stringify(told));
  assert.ok(told[0]?.senderThreadId, "a notice comes from the plugin's sender thread, not in the user's name");
  assert.match(told[0]?.text ?? "", /^\*\*The user answered: Is the Belgian price list uploaded on your side\?\*\*/);
  assert.match(told[0]?.text ?? "", /The answer: Yes\.\nThe user's note: Uploaded the Belgian file on Tuesday morning/);
  assert.doesNotMatch(told[0]?.text ?? "", /You asked|My answer/);
  // The session's own words about the card are not the user's: only the note they typed is.
  assert.equal((await markTheirs("the Belgian price list uploaded on your side")).ok, false);
  const result = await markTheirs("uploaded the Belgian file on Tuesday");
  assert.ok(result.ok, result.text);
  assert.equal((await stepOfTheUser())?.proof, `Done on your words: "uploaded the Belgian file on Tuesday"`);
});

test("a step of Claude's is done only with its proof", async (t) => {
  const { harness, taskNow } = await taskWithAStepOfTheUser(t, SESSION_SAID);
  const result = await harness.callAgentTool("visor_step", { number: 1, state: "done" }, { threadId: TASK });
  assert.notEqual(typeof result, "string");
  assert.equal((await taskNow()).steps[0]?.state, "todo");
});
