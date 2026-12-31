// The interview that finds a task's intent: its rules in code (domains/intent/rules.ts), and
// visor_intent, the pane's presses and the gate in the real plugin, on the
// SDK's fake host. The session keeps the tree; the user answers in the pane,
// one question after the other, with no turn of the session in between.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { taskSchema, type Interview, type Task } from "../model/index.js";
import {
  agreeInPane,
  answerInPane,
  applyIntent,
  type IntentInput,
} from "../domains/intent/index.js";
import {
  awaitsAgreement,
  checkingOf,
  currentOf,
  editRefusal,
  frontierOf,
  interviewCounts,
  isAgreed,
  sizingRefusal,
  statedOf,
  takeIsStale,
} from "../read/interview.js";
import { NOTICE_SIGN } from "../kernel/notice.js";
import { answerWords } from "../read/presses.js";
import plugin from "../server.js";
import { REASONS, briefed, call as callTool, DRAWN, workHost } from "./support/host.js";

const input = (given: Partial<IntentInput>): IntentInput => ({
  ask: null,
  criteria: null,
  asStated: false,
  branches: [],
  keep: [],
  drop: [],
  settled: [],
  answers: [],
  understanding: null,
  agreed: null,
  ...given,
});
const branch = (id: string, dependsOn: string[] = [], whose: "user" | "session" = "user") => ({
  id,
  title: `The ${id}`,
  plain: whose === "user" ? `Which ${id} do you want?` : null,
  question: `What about ${id}?`,
  why: `It decides the ${id}.`,
  changes: whose === "user" ? [{ answer: "Yes", effect: `The app's users get the ${id} you pick.`, rests: [], isTake: false, replaces: false }, { answer: "No", effect: `The app's users keep today's ${id}.`, rests: [], isTake: false, replaces: false }] : null,
  take: `Yes for ${id}.`,
  dependsOn,
  precedent: null,
  // A question of the user's rests on a fact of the grounding every test task records (GROUNDING).
  rests: whose === "user" ? ["today"] : [],
  whose,
  tried: [],
  whyNot: null,
});
const UNDERSTANDING = {
  purpose: "The user exports a month of time entries as one CSV file.",
  done: ["A file with one row per entry downloads from the month view."],
  notWanted: ["No PDF export."],
  touches: ["The accountant, who reads the file."],
};
/** The session's calls one after the other, at times 1, 2, 3...; a refused call fails the test. */
function after(...calls: Partial<IntentInput>[]): Interview {
  let interview: Interview | null = null;
  for (const [index, call] of calls.entries()) {
    const applied = applyIntent(interview, input(call), index + 1);
    assert.equal(applied.refusal, null);
    interview = applied.interview;
  }
  assert.ok(interview);
  return interview;
}
/** The user's presses in the pane, one after the other, from time 100. */
function pressed(interview: Interview, ...answers: [string, string | null][]): Interview {
  let at = 100;
  for (const [id, words] of answers) {
    const applied = answerInPane(interview, id, words, (at += 1));
    assert.equal(applied.refusal, null, applied.refusal ?? "");
    interview = applied.interview;
  }
  return interview;
}
const ids = (branches: { id: string }[]) => branches.map((each) => each.id);
const MAP = { ask: "Add an export", branches: [branch("format"), branch("who"), branch("columns", ["format"]), branch("limit", [], "session")] };
/** Every decision answered and the fact found: the tree waits on the intent written back. */
const grilled = () => pressed(after(MAP, { settled: [{ id: "limit", answer: "No limit, export.ts:4" }] }), ["format", null], ["who", "Admins only"], ["columns", "All of them"]);
const withInterview = (interview: Interview | null, more: Record<string, unknown> = {}): Task => taskSchema.parse({ interview, ...more });

// ── The queue the pane walks ─────────────────────────────────────────────

test("the pane shows the first question the user can answer now, in the order mapped, and moves on at a press", () => {
  const mapped = after(MAP);
  assert.deepEqual(ids(frontierOf(mapped)), ["format", "who", "limit"]);
  assert.equal(currentOf(mapped)?.id, "format");
  // A yes takes the session's take as the answer, and the next question is there at once.
  const one = pressed(mapped, ["format", null]);
  assert.deepEqual([one.branches[0]?.state, one.branches[0]?.answer], ["answered", "Yes for format."]);
  assert.equal(currentOf(one)?.id, "who");
  // An answer in the user's own words is kept as they wrote it.
  assert.equal(pressed(mapped, ["who", "Only admins, and the accountant"]).branches[1]?.answer, "Only admins, and the accountant");
});

test("a yes to the take upstream is what the takes downstream assumed: they stay, and the next yes is open at once", () => {
  const one = pressed(after(MAP), ["format", null]);
  const columns = one.branches.find((each) => each.id === "columns");
  assert.ok(columns);
  assert.equal(takeIsStale(one, columns), false);
  assert.equal(answerInPane(one, "columns", null, 200).refusal, null);
});

test("a take the session keeps after an answer in the user's own words is open to a yes again", () => {
  const one = pressed(after(MAP), ["format", "PDF"]);
  const kept = applyIntent(one, input({ keep: ["columns"] }), 150).interview;
  assert.ok(kept);
  assert.equal(answerInPane(kept, "columns", null, 200).refusal, null);
  assert.match(applyIntent(one, input({ keep: ["format"] }), 150).refusal ?? "", /format is answered/);
});

test("a question whose prerequisite was answered in the user's own words after its take was written waits for a new take, and takes no answer until then", () => {
  const one = pressed(after(MAP), ["format", "PDF"]);
  const columns = one.branches.find((each) => each.id === "columns");
  assert.ok(columns);
  assert.equal(takeIsStale(one, columns), true);
  // Its take was written before the user's answer: neither a yes nor their own words answer it yet.
  assert.match(answerInPane(one, "columns", null, 200).refusal ?? "", /Claude checks this question/);
  assert.match(answerInPane(one, "columns", "Date and hours", 200).refusal ?? "", /Claude checks this question/);
  // Once the session writes the take again, a yes is open again.
  const rewritten = applyIntent(one, input({ branches: [branch("columns", ["format"])] }), 150).interview;
  assert.ok(rewritten);
  const fresh = rewritten.branches.find((each) => each.id === "columns");
  assert.ok(fresh);
  assert.equal(takeIsStale(rewritten, fresh), false);
});

test("a question that rests on an answer Claude has not read goes after the others, and comes back in its place once Claude keeps it", () => {
  const ordered = after({ ask: "Add an export", branches: [branch("format"), branch("columns", ["format"]), branch("who")] });
  const one = pressed(ordered, ["format", "PDF"]);
  // The user goes on with a question their answer cannot change.
  assert.equal(currentOf(one)?.id, "who");
  // Once nothing else is left, no question waits on the user: the one Claude checks is off until Claude keeps or rewrites it.
  const two = pressed(one, ["who", null]);
  assert.equal(currentOf(two), null);
  assert.deepEqual(ids(checkingOf(two)), ["columns"]);
  assert.match(answerInPane(two, "columns", "Date and hours", 200).refusal ?? "", /Claude checks this question/);
  const kept = applyIntent(one, input({ keep: ["columns"] }), 150).interview;
  assert.ok(kept);
  assert.equal(currentOf(kept)?.id, "columns");
  // A yes to the take changes no question after it: the order stays as mapped.
  assert.equal(currentOf(pressed(ordered, ["format", null]))?.id, "columns");
});

test("an Intent answer sends the pick alone, the pick with its details, or the details as the user's own words", () => {
  const take = { answer: "Yes for format.", words: null };
  const row = { answer: "PDF", words: "PDF" };
  assert.deepEqual(answerWords(take, ""), { words: null });
  assert.deepEqual(answerWords(take, " only admins "), { words: "Yes for format.\nonly admins" });
  assert.deepEqual(answerWords(row, ""), { words: "PDF" });
  assert.deepEqual(answerWords(row, "only admins"), { words: "PDF\nonly admins" });
  assert.deepEqual(answerWords(null, "XLSX"), { words: "XLSX" });
  assert.equal(answerWords(null, "  "), null);
});

test("the pane answers only a question of the user's that can be asked now", () => {
  const mapped = after(MAP);
  assert.match(answerInPane(mapped, "columns", "All", 5).refusal ?? "", /waits on another answer/);
  assert.match(answerInPane(mapped, "limit", "None", 5).refusal ?? "", /a fact Claude finds/);
  assert.match(answerInPane(mapped, "ghost", "x", 5).refusal ?? "", /no longer in the interview/);
  const dropped = after(MAP, { drop: [{ id: "who", why: "Only admins see the month view." }] });
  assert.match(answerInPane(dropped, "who", null, 5).refusal ?? "", /Claude dropped that question: Only admins/);
});

test("the user can change an answer in their own words, never with a yes", () => {
  const answered = pressed(after(MAP), ["format", null], ["columns", "All"]);
  assert.match(answerInPane(answered, "format", null, 300).refusal ?? "", /own words/);
  assert.equal(answerInPane(answered, "format", "XLSX", 300).interview?.branches[0]?.answer, "XLSX");
});

test("a changed answer reopens the answers given on top of it, and their takes read as out of date", () => {
  const answered = pressed(after(MAP), ["format", null], ["columns", "All"]);
  const changed = answerInPane(answered, "format", "PDF", 900).interview;
  assert.ok(changed);
  const columns = changed.branches.find((each) => each.id === "columns");
  assert.ok(columns);
  assert.deepEqual([columns.state, columns.answer], ["open", null]);
  assert.equal(takeIsStale(changed, columns), true);
  // The same answer again reopens nothing.
  assert.equal(answerInPane(answered, "format", "Yes for format.", 900).interview?.branches.find((each) => each.id === "columns")?.state, "answered");
});

test("the counts and what a question rests on, as the pane shows them", () => {
  const one = pressed(after(MAP, { settled: [{ id: "limit", answer: "None, export.ts:4" }] }), ["format", "CSV"]);
  // The columns rest on an answer Claude has not read: they wait, and only who is ready.
  assert.deepEqual(interviewCounts(one), { answered: 1, ready: 1, waiting: 1 });
  assert.deepEqual(interviewCounts(after(MAP)), { answered: 0, ready: 2, waiting: 1 });
});

// ── What the session may write ───────────────────────────────────────────

test("the session adds, rewrites and drops questions while the user answers, and never answers its own", () => {
  const mapped = after(MAP);
  // Only the user settles a decision of theirs, and no path turns it into a fact.
  assert.match(applyIntent(mapped, input({ settled: [{ id: "who", answer: "Admins, roles.ts:12" }] }), 5).refusal ?? "", /only they answer it/);
  assert.match(applyIntent(mapped, input({ branches: [branch("who", [], "session")], settled: [{ id: "who", answer: "Admins" }] }), 5).refusal ?? "", /it stays theirs/);
  const answered = pressed(mapped, ["who", "Admins"]);
  assert.match(applyIntent(answered, input({ branches: [branch("who"), branch("who", [], "session")] }), 200).refusal ?? "", /it stays theirs/);
  // The user's answer is never dropped.
  assert.match(applyIntent(answered, input({ drop: [{ id: "who", why: "No need." }] }), 200).refusal ?? "", /their answer stays/);
  // A dropped question frees the questions that waited on it.
  const dropped = after(MAP, { drop: [{ id: "format", why: "Only CSV exists." }] });
  assert.deepEqual(ids(frontierOf(dropped)), ["who", "columns", "limit"]);
  // A rewritten question is asked again, even one the user answered.
  assert.equal(applyIntent(answered, input({ branches: [branch("who")] }), 200).interview?.branches.find((each) => each.id === "who")?.state, "open");
});

test("an answer the user typed in the thread is recorded by the session only for a question they could answer", () => {
  const mapped = after(MAP);
  // An answer the user gave stays theirs: thread words never replace it.
  assert.match(applyIntent(pressed(mapped, ["format", "CSV"]), input({ answers: [{ id: "format", answer: "PDF" }] }), 200).refusal ?? "", /stays theirs to change on the sheet/);
  assert.match(applyIntent(mapped, input({ answers: [{ id: "columns", answer: "All" }] }), 5).refusal ?? "", /columns waits on format/);
  assert.match(applyIntent(mapped, input({ answers: [{ id: "limit", answer: "None" }] }), 5).refusal ?? "", /a fact for you to find/);
  assert.equal(applyIntent(mapped, input({ answers: [{ id: "format", answer: "CSV" }] }), 5).interview?.branches[0]?.state, "answered");
});

test("a branch that depends on an unknown branch, or on itself, is refused, and an ask taken as stated holds none", () => {
  assert.match(applyIntent(null, input({ ask: "a", branches: [branch("a", ["ghost"])] }), 1).refusal ?? "", /a on ghost/);
  assert.match(applyIntent(null, input({ ask: "a", branches: [branch("a", ["b"]), branch("b", ["a"])] }), 1).refusal ?? "", /depends on itself/);
  assert.match(applyIntent(null, input({ asStated: true }), 1).refusal ?? "", /Give the ask first/);
  assert.match(applyIntent(null, input({ ask: "a", asStated: true, branches: [branch("a")] }), 1).refusal ?? "", /holds no branch/);
  assert.equal(after({ ask: "a", asStated: true }, { branches: [branch("a")] }).asStated, false);
});

// ── The intent written back, and the user's yes ──────────────────────────

test("an understanding written before the last answer stands for nothing, and one written after it waits on the user's yes", () => {
  // Drafted before the last answers: they changed the tree, so it is out of date.
  const early = pressed(after(MAP, { settled: [{ id: "limit", answer: "None" }] }, { understanding: UNDERSTANDING }), ["format", null], ["who", null], ["columns", "All"]);
  assert.equal(statedOf(early), null);
  assert.match(sizingRefusal(withInterview(early)) ?? "", /write the intent back/);
  // Written after them: it stands, and waits on the user's yes.
  const stated = applyIntent(grilled(), input({ understanding: UNDERSTANDING }), 200).interview;
  assert.ok(stated);
  assert.deepEqual([statedOf(stated)?.purpose, awaitsAgreement(stated)], [UNDERSTANDING.purpose, true]);
  assert.match(sizingRefusal(withInterview(stated)) ?? "", /did not agree the intent yet/);
});

test("the user's yes in the pane agrees the intent they read, and a yes to an older one or a second yes agrees nothing", () => {
  const stated = applyIntent(grilled(), input({ understanding: UNDERSTANDING }), 200).interview;
  assert.ok(stated);
  assert.match(agreeInPane(stated, 199, 201).refusal ?? "", /changed since you read it/);
  const agreed = agreeInPane(stated, 200, 201).interview;
  assert.equal(isAgreed(agreed), true);
  assert.match(agreeInPane(agreed, 200, 202).refusal ?? "", /already agreed/);
  assert.equal(sizingRefusal(withInterview(agreed)), null);
});

test("whatever changes the ask or the tree ends the agreement, by any path", () => {
  const stated = applyIntent(grilled(), input({ understanding: UNDERSTANDING }), 200).interview;
  const agreed = agreeInPane(stated, 200, 201).interview;
  assert.equal(isAgreed(agreed), true);
  const ended = [
    applyIntent(agreed, input({ settled: [{ id: "limit", answer: "1000 rows, export.ts:9" }] }), 300).interview,
    applyIntent(agreed, input({ ask: "Add an export and an import" }), 300).interview,
    applyIntent(agreed, input({ branches: [branch("late")] }), 300).interview,
    answerInPane(agreed, "who", "Everyone", 300).interview,
  ];
  assert.deepEqual(ended.map((each) => isAgreed(each)), [false, false, false, false]);
  // A call that changes nothing keeps it.
  assert.equal(isAgreed(applyIntent(agreed, input({}), 300).interview), true);
});

test("the session records a yes only for an understanding that stands", () => {
  assert.match(applyIntent(grilled(), input({ agreed: "yes" }), 200).refusal ?? "", /No understanding stands/);
  assert.match(applyIntent(grilled(), input({ understanding: UNDERSTANDING, agreed: "yes" }), 200).refusal ?? "", /after they read it/);
});

test("a task is sized only once its intent is found, and one sized before interviews keeps going", () => {
  assert.match(sizingRefusal(null) ?? "", /Record the intent first/);
  assert.match(sizingRefusal(withInterview(null)) ?? "", /Record the intent first/);
  assert.equal(sizingRefusal(withInterview(after({ ask: "Fix the typo", asStated: true }))), null);
  assert.match(sizingRefusal(withInterview(after({ ask: "Fix the typo" }))) ?? "", /map the branches that make it unclear, or record it as stated/);
  assert.match(sizingRefusal(withInterview(after(MAP))) ?? "", /branches format, who, columns, limit still open/);
  assert.equal(sizingRefusal(withInterview(null, { steps: [{ title: "Add the rule", owner: "claude" }] })), null);
});

// ── In the real plugin ───────────────────────────────────────────────────

const TASK = "thr_task";
const CHIEF = "thr_chief";
type Row = { kind: string; role: string; initiator: string; senderThreadId: string | null; text: string; createdAt: number };

async function host(t: TestContext, stored: Record<string, unknown> = {}) {
  const rows: Record<string, Row[]> = { [TASK]: [], [CHIEF]: [] };
  const sent: { mode: string; text: string }[] = [];
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId }),
        update: async () => ({}),
        list: async () => [],
        send: async (given: { mode: string; input: { text: string }[] }) => void sent.push({ mode: given.mode, text: given.input[0]?.text ?? "" }),
        timeline: async ({ threadId }: { threadId: string }) => ({ rows: rows[threadId] ?? [], timelinePage: { olderCursor: null } }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [] },
    } as never,
  });
  // What an older plugin left in the store.
  for (const [key, value] of Object.entries(stored)) await bb.storage.kv.set(key, value);
  await plugin(bb);
  await briefed(harness, TASK);
  const call = async (tool: string, given: Record<string, unknown>) => {
    const result = await harness.callAgentTool(tool, given, { threadId: TASK });
    return typeof result === "string"
      ? { refused: false, text: result }
      : { refused: (result as { isError?: boolean }).isError === true, text: (result as { content: { text?: string }[] }).content.map((part) => part.text ?? "").join("") };
  };
  const press = (method: "intent_answer" | "intent_agree" | "plan_decide", given: Record<string, unknown>) => harness.callRpc(method, { threadId: TASK, ...given } as never) as Promise<Task>;
  const userWrites = (text: string, thread = TASK) =>
    void rows[thread]?.push({ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text, createdAt: Date.now() });
  const shown = async () => JSON.parse((await call("visor_show", {})).text) as { intent: string | null; interview: Interview };
  /** A set-up call the test needs answered: a refusal fails the test. */
  const setUp = (tool: string, given: Record<string, unknown>) => callTool(harness, tool, given, { threadId: TASK });
  return { call, setUp, press, sent, userWrites, shown };
}

const STEPS = { intent: "The typo is gone.", steps: [{ title: "Fix the typo", owner: "claude", check: "grep finds none" }], changesData: false, renames: [], realSystems: [], ...DRAWN, risk: { reversible: true, undo: "A revert undoes it.", reach: "One page." }, stakes: { approachOpen: false, wideReach: false } };
const PLAN = {
  intent: "The shop exports its time entries.",
  context: [{ text: "No export exists.", source: "README.md:1" }],
  approach: [{ text: "Add an export command." }],
  steps: [
    { title: "Build the export", owner: "claude", check: "The test passes.", serves: [1] },
    { title: "Document the export", owner: "claude", check: "The README names it.", serves: [1] },
  ],
  ...DRAWN, risk: { reversible: true, undo: "A revert undoes it.", reach: "The shop repo only." },
  stakes: { approachOpen: false, wideReach: false },
  changesData: false, renames: [], realSystems: [],
};

test("an answer typed in the thread to a question where one answer changes an old decision names its row, or says it picks none", async (t) => {
  const old = { id: "r1", at: 1, threadId: "thr_other", task: "Export", kind: "question", question: "Does the refund export run at night?", options: [], choice: "At night" };
  for (const [given, replaces] of [[{ answer: "At noon" }, "r1"], [{ answer: "At dawn.", ownWords: true }, null]] as const) {
    const { call, setUp, userWrites } = await host(t, { records: [old] });
    const branch = {
      id: "when", title: "When it runs", plain: "When does the refund export run?", why: "It decides when the file is there.", rests: ["today"], question: "Does the refund export run at night?", take: "At night", precedent: "r1",
      changes: [{ answer: "At night", effect: "The file is there in the morning.", isTake: true }, { answer: "At noon", effect: "The file is there after lunch.", replaces: true }],
    };
    await setUp("visor_intent", { ask: "Export the refunds", branches: [branch] });
    await new Promise((resolve) => setTimeout(resolve, 2));
    userWrites("make it noon, please");
    const quoted = { id: "when", quote: "make it noon, please" };
    assert.match((await call("visor_intent", { answers: [{ ...quoted, answer: "At noon." }] })).text, /yours is no row's[^]*"At night" or "At noon"/);
    await setUp("visor_intent", { answers: [{ ...quoted, ...given }] });
    const records = JSON.parse((await call("visor_decisions", { query: "refund export" })).text) as { task: string; replaces: string | null }[];
    assert.equal(records.find((each) => each.task !== "Export")?.replaces, replaces);
  }
});

test("a light plan is refused until the intent is recorded, and a clear ask proceeds", async (t) => {
  const { call } = await host(t);
  const early = await call("visor_propose_plan", STEPS);
  assert.ok(early.refused, early.text);
  assert.match(early.text, /Record the intent first/);
  assert.match((await call("visor_intent", { ask: "Fix the typo in the README", asStated: true })).text, /taken as stated/);
  assert.equal((await call("visor_propose_plan", STEPS)).refused, false);
});

test("the user answers in the pane with no turn of the session, and the session hears each answer in its running turn", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const later = () => t.mock.timers.tick(1000);
  const { call, press, sent, shown } = await host(t);
  assert.match((await call("visor_intent", MAP)).text, /2 questions are ready in the Intent stage/);
  later();
  const task = await press("intent_answer", { id: "format", words: null });
  assert.equal(currentOf(task.interview)?.id, "who");
  assert.deepEqual(sent.at(-1), {
    mode: "steer-if-active",
    text: [
      "**The user answered: The format**",
      "The answer: Yes for format.",
      "**Next:** It bears on `columns` (open): keep, rewrite or drop each, and ask again an answer it changes.",
      `*${NOTICE_SIGN}*`,
    ].join("\n\n"),
  });
  later();
  await press("intent_answer", { id: "who", words: "Only admins" });
  assert.equal((await shown()).interview.branches[1]?.answer, "Only admins");
});

test("an answer to a question Claude rewrote since the user read it is refused, and the question still waits", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const { setUp, press, shown } = await host(t);
  await setUp("visor_intent", { ask: "Add an export", branches: [branch("format")] });
  const read = (await shown()).interview.branches[0]!.at;
  await assert.rejects(press("intent_answer", { id: "format", at: read - 1, words: null }), /rewrote this question since you read it/);
  assert.equal((await shown()).interview.branches[0]?.answer, null);
  await press("intent_answer", { id: "format", at: read, words: null });
  assert.equal((await shown()).interview.branches[0]?.answer, "Yes for format.");
});

test("a pane answer names the questions that rest on it, so the session keeps or rewrites them", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const later = () => t.mock.timers.tick(1000);
  const { setUp, press, sent } = await host(t);
  await setUp("visor_intent", { ask: "Add an export", branches: [branch("format"), branch("columns", ["format"])] });
  later();
  await press("intent_answer", { id: "format", words: "PDF, not CSV" });
  assert.match(sent.at(-1)?.text ?? "", /It bears on `columns` \(open\): keep, rewrite or drop each/);
});

test("the pane's answers and the session's calls never overwrite each other", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const { call, setUp, press, shown } = await host(t);
  await setUp("visor_intent", MAP);
  t.mock.timers.tick(1000);
  // The user presses while the session maps a new question and finds a fact.
  await Promise.all([
    press("intent_answer", { id: "format", words: "CSV" }),
    call("visor_intent", { branches: [branch("period")], settled: [{ id: "limit", answer: "None, export.ts:4" }] }),
    press("intent_answer", { id: "who", words: "Admins" }),
  ]);
  const branches = (await shown()).interview.branches;
  assert.deepEqual(
    branches.map((each) => [each.id, each.state]),
    [["format", "answered"], ["who", "answered"], ["columns", "open"], ["limit", "settled"], ["period", "open"]],
  );
});

test("an answer typed in the thread counts only from the task's own thread, after the question was written", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const later = () => t.mock.timers.tick(1000);
  const { call, setUp, userWrites } = await host(t);
  userWrites("CSV please");
  later();
  await setUp("visor_intent", MAP);
  later();
  // Before the question was written, and to the chief: neither answers it.
  const early = await call("visor_intent", { answers: [{ id: "format", answer: "CSV", quote: "CSV please" }] });
  assert.ok(early.refused, early.text);
  userWrites("yes", CHIEF);
  later();
  assert.ok((await call("visor_intent", { answers: [{ id: "format", answer: "Yes", quote: "yes" }] })).refused);
  userWrites("CSV, with a header row");
  later();
  assert.equal((await call("visor_intent", { answers: [{ id: "format", answer: "CSV, with a header row", quote: "CSV, with a header row" }] })).refused, false);
});

test("the user's words of over 5000 characters reach the interview and a step's proof whole", async (t) => {
  // Past every cap visor_intent and visor_step ever had on the user's words (600), and the proof's old cut (269).
  const answer = `CSV, and here is why. ${"Each row holds one entry of the month. ".repeat(140)}`.trim();
  const yes = `Yes, that is it. ${"The accountant reads the file each month. ".repeat(130)}`.trim();
  const tried = `I tried it on the phone. ${"The file opens and every entry is there. ".repeat(130)}`.trim();
  assert.ok([answer, yes, tried].every((words) => words.length > 5000));
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const later = () => t.mock.timers.tick(1000);
  const { call, setUp, userWrites, shown } = await host(t, { [`task:${TASK}`]: { steps: [{ title: "Try it", owner: "you" }] } });
  await setUp("visor_intent", { ask: "Add an export", branches: [branch("format")] });
  later();
  userWrites(answer);
  later();
  await setUp("visor_intent", { answers: [{ id: "format", answer: "CSV", quote: answer }] });
  later();
  await setUp("visor_intent", { understanding: UNDERSTANDING });
  later();
  userWrites(yes);
  later();
  await setUp("visor_intent", { agreed: yes });
  assert.equal((await shown()).interview.agreed?.quote, yes);
  userWrites(tried);
  later();
  await setUp("visor_step", { number: 1, state: "done", quote: tried });
  const { steps } = JSON.parse((await call("visor_show", {})).text) as { steps: { proof: string | null }[] };
  assert.equal(steps[0]?.proof, `Done on your words: "${tried}"`);
});

test("sizing waits for the user's yes to the intent that stands, and the agreed purpose stays the task's intent", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const later = () => t.mock.timers.tick(1000);
  const { call, setUp, press, sent, userWrites, shown } = await host(t);
  assert.match((await call("visor_propose_plan", PLAN)).text, /Record the intent first/);
  await setUp("visor_intent", { ask: "Add an export", branches: [branch("format")] });
  later();
  await press("intent_answer", { id: "format", words: null });
  later();
  await setUp("visor_intent", { understanding: UNDERSTANDING });
  assert.match((await call("visor_propose_plan", PLAN)).text, /did not agree the intent yet/);
  // A yes to the chief agrees nothing here.
  userWrites("yes", CHIEF);
  later();
  assert.ok((await call("visor_intent", { agreed: "yes" })).refused);
  const { interview } = await shown();
  later();
  await press("intent_agree", { statedAt: interview.statedAt });
  assert.match(sent.at(-1)?.text ?? "", /The user agreed the intent\*\*/);
  assert.equal((await call("visor_propose_plan", PLAN)).refused, false);
  assert.equal((await shown()).intent, UNDERSTANDING.purpose);
});

test("the session never records an answer to a question written in the same call, or written again in it", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const later = () => t.mock.timers.tick(1000);
  const { call, setUp, userWrites } = await host(t);
  await setUp("visor_intent", MAP);
  later();
  userWrites("anything at all");
  later();
  const fresh = await call("visor_intent", { branches: [branch("period")], answers: [{ id: "period", answer: "A month", quote: "anything at all" }] });
  assert.ok(fresh.refused, fresh.text);
  assert.match(fresh.text, /was not written before this call/);
  const rewritten = await call("visor_intent", { branches: [branch("format")], answers: [{ id: "format", answer: "CSV", quote: "anything at all" }] });
  assert.ok(rewritten.refused, rewritten.text);
});

test("an interview kept inside the task by an older plugin survives the first write of the task", async (t) => {
  const interview = after(MAP);
  const { call, setUp, shown } = await host(t, { [`task:${TASK}`]: { interview, steps: [{ title: "Build it", owner: "claude" }] }, index: [TASK] });
  // A step that the open questions hold back: the refusal writes nothing, and a waiting step writes the task.
  await setUp("visor_step", { number: 1, state: "waiting", note: "the interview", onUser: false });
  assert.deepEqual((await shown()).interview.branches.map((each) => each.id), ["format", "who", "columns", "limit"]);
  const step = await call("visor_step", { number: 1, state: "doing" });
  assert.ok(step.refused, step.text);
  assert.match(step.text, /not agreed again/);
});

test("a question carried over from an older plugin is answered in the pane, never from the thread", async (t) => {
  const interview = { ask: "Add an export", branches: [{ id: "format", question: "Which format?", take: "CSV." }] };
  const { call, userWrites } = await host(t, { [`task:${TASK}`]: { interview }, index: [TASK] });
  userWrites("CSV of course");
  const answered = await call("visor_intent", { answers: [{ id: "format", answer: "CSV", quote: "CSV of course" }] });
  assert.ok(answered.refused, answered.text);
  assert.match(answered.text, /was not written before this call/);
});

test("no step of Claude's starts or ends on an intent that is not agreed, and the user's own step still ends on their word", async (t) => {
  const interview = after(MAP);
  const { call } = await host(t, {
    [`interview:${TASK}`]: interview,
    [`task:${TASK}`]: { steps: [{ title: "Build it", owner: "claude", state: "doing" }, { title: "Try it", owner: "you" }] },
    index: [TASK],
  });
  const done = await call("visor_step", { number: 1, state: "done", proof: "It works." });
  assert.ok(done.refused, done.text);
  assert.match(done.text, /not agreed again/);
  assert.doesNotMatch((await call("visor_step", { number: 2, state: "done", quote: "I tried it, it works" })).text, /not agreed again/);
});

test("a change of the question while its answer is recorded refuses the answer", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const later = () => t.mock.timers.tick(1000);
  const { call, setUp, userWrites } = await host(t);
  await setUp("visor_intent", MAP);
  later();
  userWrites("CSV, with a header row");
  later();
  // The quote is checked on one reading; the question is written again before the answer is recorded.
  const [answered, rewritten] = await Promise.all([
    call("visor_intent", { answers: [{ id: "format", answer: "CSV", quote: "CSV, with a header row" }] }),
    call("visor_intent", { branches: [branch("format")] }),
  ]);
  assert.equal(rewritten.refused, false);
  assert.ok(answered.refused, answered.text);
  assert.match(answered.text, /changed while you recorded its answer/);
});

test("visor_intent asks for a title and a why on each branch it maps", async (t) => {
  const { call } = await host(t);
  const bare = { id: "format", question: "Which format?", take: "CSV." };
  const result = await call("visor_intent", { ask: "Add an export", branches: [bare] }).catch((cause: unknown) => ({ refused: true, text: String(cause) }));
  assert.ok(result.refused, result.text);
  assert.match(result.text, /title|why/);
});

test("a yes the user types after the intent is written agrees it; one typed before agrees nothing", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const later = () => t.mock.timers.tick(1000);
  const { call, setUp, press, userWrites, shown } = await host(t);
  await setUp("visor_intent", { ask: "Add an export", branches: [branch("format")] });
  later();
  await press("intent_answer", { id: "format", words: null });
  later();
  userWrites("yes, that is it");
  later();
  await setUp("visor_intent", { understanding: UNDERSTANDING });
  later();
  // Typed before the intent was written back: it agrees nothing.
  assert.ok((await call("visor_intent", { agreed: "yes, that is it" })).refused);
  userWrites("yes, that is it");
  later();
  assert.equal((await call("visor_intent", { agreed: "yes, that is it" })).refused, false);
  assert.ok((await shown()).interview.agreed);
});

test("once the intent is agreed, the plan and the report tools refuse what skips a done-when line or the data's ER diagram", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const later = () => t.mock.timers.tick(1000);
  const { call, setUp, press, shown } = await host(t);
  await setUp("visor_intent", { ask: "Add an export", branches: [branch("format")] });
  later();
  await press("intent_answer", { id: "format", words: null });
  later();
  await setUp("visor_intent", { understanding: UNDERSTANDING });
  later();
  await press("intent_agree", { statedAt: (await shown()).interview.statedAt });
  later();
  const unserved = { ...PLAN, steps: PLAN.steps.map((step) => ({ ...step, serves: [] })) };
  assert.match((await call("visor_propose_plan", unserved)).text, /Step 1 names no done-when line/);
  assert.match((await call("visor_propose_plan", { ...PLAN, changesData: true, renames: [], realSystems: [] })).text, /give er/);
  // A plan with three faults names all three in one refusal.
  const faulty = { ...PLAN, changesData: true, steps: [{ ...PLAN.steps[0], title: "Pick the export format", owner: "you", check: "The format is named." }, { ...PLAN.steps[1], serves: [] }] };
  const planFaults = (await call("visor_propose_plan", faulty)).text;
  assert.match(planFaults, /^3 problems; fix every one/);
  assert.match(planFaults, /give er/);
  assert.match(planFaults, /Step 1, "Pick the export format", is the user's and gives no inPerson/);
  assert.match(planFaults, /Step 2 names no done-when line/);
  // The agreed intent stands for the plan's approval: a medium plan with no decision of the user's proceeds.
  assert.match((await call("visor_propose_plan", PLAN)).text, /proceeds/);
  later();
  for (const number of [1, 2]) {
    assert.equal((await call("visor_step", { number, state: "done", proof: "The test passed." })).refused, false);
  }
  const report = { ...DRAWN, drafts: [], outcome: "A manager exports a month as CSV.", result: [{ what: "The page", now: "It shows each price", was: "No page" }], approach: ["A command writes the month."], changes: [{ text: "An export command." }], tryIt: ["Export a month."], visible: false };
  assert.match((await call("visor_report_built", report)).text, /Answer done-when line 1 once/);
  // The specs passed and nothing ran the real path: the report is refused until a run, a picture or a reason backs the line.
  const specsOnly = { line: 1, met: true, proof: "The specs pass.", evidence: [{ kind: "test", command: "npm test", output: "12 pass" }] };
  assert.match((await call("visor_report_built", { ...report, doneWhen: [specsOnly] })).text, /line 1 is met on a test alone/);
  // A report with three faults names all three in one refusal.
  const beyond = { line: 2, met: false, proof: "Not yet.", evidence: [] };
  const reportFaults = (await call("visor_report_built", { ...report, visible: true, doneWhen: [specsOnly, beyond] })).text;
  assert.match(reportFaults, /^3 problems; fix every one/);
  assert.match(reportFaults, /answers line 2/);
  assert.match(reportFaults, /line 1 is met on a test alone/);
  assert.match(reportFaults, /shows on a screen/);
});

test("an intent agreed again with a new done-when line stops the steps until the plan serves it", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const later = () => t.mock.timers.tick(1000);
  const { call, setUp, press, shown } = await host(t);
  await setUp("visor_intent", { ask: "Add an export", branches: [branch("format")] });
  later();
  await press("intent_answer", { id: "format", words: null });
  later();
  await setUp("visor_intent", { understanding: UNDERSTANDING });
  later();
  await press("intent_agree", { statedAt: (await shown()).interview.statedAt });
  later();
  assert.match((await call("visor_propose_plan", PLAN)).text, /proceeds/);
  // The user widens the intent: a second done-when line, agreed again.
  await setUp("visor_intent", { understanding: { ...UNDERSTANDING, done: [...UNDERSTANDING.done, "The accountant opens it in a spreadsheet."] } });
  later();
  await press("intent_agree", { statedAt: (await shown()).interview.statedAt });
  later();
  const step = await call("visor_step", { number: 1, state: "doing" });
  assert.ok(step.refused, step.text);
  assert.match(step.text, /The agreed intent changed since plan v1: No step serves done-when line 2/);
  const serving = { ...PLAN, steps: PLAN.steps.map((each, index) => ({ ...each, serves: index === 0 ? [1, 2] : [1] })) };
  assert.match((await call("visor_propose_plan", { ...serving, revision: "The export also opens in a spreadsheet." })).text, /Plan v2 applies now/);
  assert.equal((await call("visor_step", { number: 1, state: "doing" })).refused, false);
});

test("a change task edits no repo until its intent is found and its steps are in force", () => {
  const steps = [{ title: "Build it", owner: "claude" }];
  const stated = { ask: "Add an export", branches: [], changedAt: 1, asStated: true };
  const asked = { ask: "Add an export", branches: [{ id: "format", question: "Which format?", take: "CSV.", state: "open", answer: null, dependsOn: [], at: 1 }], changedAt: 1 };
  // Only the plan's status counts here: a heavy plan waits with no steps in force.
  const waitingPlan = { ...taskSchema.parse({ interview: stated }), plan: { status: "waiting", body: { steps: [] } } } as unknown as Task;
  const cases: [string, Task, boolean][] = [
    ["begun, nothing recorded", taskSchema.parse({}), false],
    ["a question open", taskSchema.parse({ interview: asked }), false],
    ["the intent found, not sized", taskSchema.parse({ interview: stated }), false],
    ["a heavy plan waiting for the user", waitingPlan, false],
    ["a question opened again while it builds", taskSchema.parse({ interview: asked, steps }), false],
    ["sized, with steps", taskSchema.parse({ interview: stated, steps }), true],
    ["sized before interviews", taskSchema.parse({ steps }), true],
  ];
  for (const [name, task, may] of cases) assert.equal(editRefusal(task) === null, may, name);
  assert.match(editRefusal(waitingPlan) ?? "", /approves its plan/);
});

// ── Criteria: each restated acceptance criterion held to its ticket's own words ──

/** A ticket whose second criterion asks for the bread, which its example message and its scope line leave out. */
const SHOP_2208 = [
  "Why",
  "The oven alarm rings in the back room, and nobody at the counter hears it.",
  "Example message",
  "{ \"oven\": 2, \"shelf\": \"middle\", \"minutesLeft\": 3 }",
  "The message carries the oven, the shelf and the minutes left.",
  "",
  "Must hold",
  "- The counter screen flashes shortly before a batch is ready.",
  "- The flash says the oven, the shelf, the bread and the minutes left.",
  "- One tap on the screen stops the flash for everyone.",
  "Not now",
  "A sound at the counter, or a second screen in the yard.",
].join("\n");
const ticketOf = (key: string, text: string) => ({ key, summary: "", status: "", text, url: null, problem: null, notTaken: null, readAt: 1, links: [], comments: [], attachments: [] });
const AC = (n: number) => SHOP_2208.split("\n").filter((each) => each.startsWith("- "))[n - 1]!;
/** The ask as a session restates it, each criterion quoting the ticket. */
const REPLAY = [
  { line: "The counter sees a flash before a batch is ready.", key: "SHOP-2208", quote: AC(1), terms: [] },
  { line: "The flash tells which bread is ready, in which oven and on which shelf, and how soon.", key: "SHOP-2208", quote: AC(2), terms: ["oven", "shelf", "bread", "minutes left"] },
  { line: "Anyone can stop the flash with one tap.", key: "SHOP-2208", quote: AC(3), terms: [] },
];
const SHOP = [ticketOf("SHOP-2208", SHOP_2208)];
const ASK = "Warn the counter before the bread burns.";

test("the restated criteria flag bread, which the ticket's payload and scope leave out, and none of its siblings", () => {
  const applied = applyIntent(null, input({ ask: ASK, criteria: REPLAY }), 1, SHOP);
  assert.match(applied.refusal ?? "", /asks for "bread"/);
  assert.match(applied.refusal ?? "", /id conflict-bread\.$/);
  assert.doesNotMatch(applied.refusal ?? "", /"(oven|shelf|minutes left)"/);
});

test("a conflict mapped as the user's question lets the criteria stand, and the interview keeps them", () => {
  const conflict = { ...branch("conflict-bread"), title: "The bread or not" };
  const applied = applyIntent(null, input({ ask: ASK, criteria: REPLAY, branches: [conflict] }), 1, SHOP);
  assert.equal(applied.refusal, null);
  assert.deepEqual(applied.interview?.criteria.map((each) => each.key), ["SHOP-2208", "SHOP-2208", "SHOP-2208"]);
  assert.match(applyIntent(null, input({ ask: ASK, criteria: REPLAY, branches: [{ ...conflict, whose: "session", plain: null, changes: null }] }), 1, SHOP).refusal ?? "", /conflict-bread/);
});

test("a line the ticket does not hold, from grooming or a sibling ticket, is no criterion", () => {
  const grooming = { line: "The flash names the baker.", key: "SHOP-2208", quote: "baker: whoever is first on the shift list", terms: ["baker"] };
  assert.match(applyIntent(null, input({ ask: ASK, criteria: [grooming] }), 1, SHOP).refusal ?? "", /is not in SHOP-2208 as read/);
  assert.match(applyIntent(null, input({ ask: ASK, criteria: [{ ...REPLAY[0]!, key: "BAKE-61" }] }), 1, SHOP).refusal ?? "", /not a ticket of this task/);
});

test("a quote matches whatever its case, punctuation or spacing", () => {
  const loose = { ...REPLAY[2]!, quote: "one tap on the SCREEN   stops the flash, for everyone" };
  assert.equal(applyIntent(null, input({ ask: ASK, criteria: [loose] }), 1, SHOP).refusal, null);
});

test("an ask on a ticket comes with its criteria; one with no ticket needs none", () => {
  assert.match(applyIntent(null, input({ ask: ASK }), 1, SHOP).refusal ?? "", /Give criteria with the ask/);
  assert.equal(applyIntent(null, input({ ask: ASK, asStated: true }), 1, []).refusal, null);
});

test("a conflict's question stays mapped while the criteria hold: dropping it later is refused", () => {
  const conflict = { ...branch("conflict-bread"), title: "The bread or not" };
  const mapped = applyIntent(null, input({ ask: ASK, criteria: REPLAY, branches: [conflict] }), 1, SHOP).interview;
  assert.ok(mapped);
  const dropped = applyIntent(mapped, input({ drop: [{ id: "conflict-bread", why: "The message is an early sketch." }] }), 2, SHOP);
  assert.match(dropped.refusal ?? "", /asks for "bread"/);
});

test("a quote of fewer than three words, or a term of no word, is refused: either matches by chance", () => {
  for (const quote of ["--", "ov", "oven shelf"]) {
    assert.match(applyIntent(null, input({ ask: ASK, criteria: [{ ...REPLAY[1]!, quote }] }), 1, SHOP).refusal ?? "", /must hold at least 3 words/, quote);
  }
  assert.match(applyIntent(null, input({ ask: ASK, criteria: [{ ...REPLAY[1]!, terms: ["oven", "€"] }] }), 1, SHOP).refusal ?? "", /"€" .* holds no word/);
});

test("a quote matches whole words only, and a short honest quote still leaves the payload to compare", () => {
  assert.match(applyIntent(null, input({ ask: ASK, criteria: [{ ...REPLAY[1]!, quote: "helf, the bread and the min" }] }), 1, SHOP).refusal ?? "", /not in SHOP-2208 as read/);
  const short = { ...REPLAY[1]!, quote: "the bread and the minutes left" };
  assert.match(applyIntent(null, input({ ask: ASK, criteria: [short] }), 1, SHOP).refusal ?? "", /asks for "bread"/);
});

test("a one-word line of a nested payload stays in the rest of the ticket", () => {
  const text = ["Each label prints the weight and the date.", "Example label", "{", "\"weight\": 750,", "\"date\": {", "\"baked\": \"Monday\"", "}", "}"].join("\n");
  const criterion = { line: "A label holds the weight and the date.", key: "SHOP-1", quote: "Each label prints the weight and the date.", terms: ["weight", "date"] };
  assert.equal(applyIntent(null, input({ ask: ASK, criteria: [criterion] }), 1, [ticketOf("SHOP-1", text)]).refusal, null);
});

test("criteria held stay when a call leaves them out, and changed criteria end the agreement", () => {
  const conflict = { ...branch("conflict-bread"), title: "The bread or not" };
  const first = applyIntent(null, input({ ask: ASK, criteria: REPLAY, branches: [conflict] }), 1, SHOP).interview;
  assert.ok(first);
  const kept = applyIntent(first, input({}), 10, SHOP).interview;
  assert.equal(kept?.criteria.length, 3);
  const changed = applyIntent(first, input({ criteria: REPLAY.slice(0, 2) }), 10, SHOP).interview;
  assert.equal(changed?.changedAt, 10);
  assert.notEqual(kept?.changedAt, 10);
});


test("the user's answer and agreement in the pane go into the decision record, which visor_decisions finds", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const later = () => t.mock.timers.tick(1000);
  const { call, setUp, press, shown } = await host(t);
  await setUp("visor_intent", { ask: "Add an export", branches: [branch("format")] });
  later();
  await press("intent_answer", { id: "format", words: "PDF, not CSV" });
  later();
  await setUp("visor_intent", { understanding: UNDERSTANDING });
  later();
  await press("intent_agree", { statedAt: (await shown()).interview.statedAt });
  const found = async (query: string) => JSON.parse((await call("visor_decisions", { query, kind: "intent" })).text) as { kind: string; question: string; choice: string; by: string }[];
  const [answer] = await found("What about format?");
  assert.deepEqual([answer?.kind, answer?.question, answer?.choice, answer?.by], ["intent", "What about format?", "PDF, not CSV", "user"]);
  const [agreed] = await found(UNDERSTANDING.purpose);
  assert.deepEqual([agreed?.kind, agreed?.question, agreed?.choice, agreed?.by], ["intent", `The intent: ${UNDERSTANDING.purpose}`, "Agreed", "user"]);
});

test("the user's answer and yes typed in the thread go into the decision record, with their words", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const later = () => t.mock.timers.tick(1000);
  const { call, setUp, userWrites } = await host(t);
  await setUp("visor_intent", { ask: "Add an export", branches: [branch("format")] });
  later();
  userWrites("PDF, not CSV");
  later();
  await setUp("visor_intent", { answers: [{ id: "format", answer: "PDF, not CSV", quote: "PDF, not CSV" }] });
  later();
  await setUp("visor_intent", { understanding: UNDERSTANDING });
  later();
  userWrites("yes, that is it");
  later();
  await setUp("visor_intent", { agreed: "yes, that is it" });
  type Found = { question: string; choice: string; by: string }[];
  const found = async (query: string) => JSON.parse((await call("visor_decisions", { query, kind: "intent" })).text) as Found;
  const [answer] = await found("What about format?");
  assert.deepEqual([answer?.question, answer?.choice, answer?.by], ["What about format?", "PDF, not CSV", "user"]);
  const [agreed] = await found(UNDERSTANDING.purpose);
  assert.deepEqual([agreed?.question, agreed?.choice, agreed?.by], [`The intent: ${UNDERSTANDING.purpose}`, "Agreed", "user"]);
});

test("an intent asked again withdraws the waiting plan and the plan's questions, and its agreement asks for both again", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const later = () => t.mock.timers.tick(1000);
  const { call, setUp, press, sent, shown } = await host(t);
  await setUp("visor_intent", { ask: "Add an export", branches: [branch("format")] });
  later();
  await press("intent_answer", { id: "format", words: null });
  later();
  await setUp("visor_intent", { understanding: UNDERSTANDING });
  later();
  await press("intent_agree", { statedAt: (await shown()).interview.statedAt });
  later();
  const decision = { plain: "Which file do you want?", question: "Which file does the export write?", options: [{ label: "CSV", effect: "One CSV file." }, { label: "XLSX", effect: "One workbook." }] };
  assert.match((await call("visor_propose_plan", { ...PLAN, decisions: [decision] })).text, /waiting for the decision/);
  await setUp("visor_ask", { ...REASONS, plain: "Does the export run at night?", question: "Does the export run at night?", options: decision.options, reversible: true, rests: ["today"] });
  const task = () => harnessTask(call);
  const [asked] = (await task()).openDecisions;
  assert.ok(asked);
  later();
  // The user steers: the session asks a new question, and the intent stands open again.
  const reopened = await call("visor_intent", { branches: [branch("period")] });
  assert.equal(reopened.refused, false, reopened.text);
  assert.match(reopened.text, new RegExp(`plan v1, to propose again with visor_propose_plan; question ${asked.id} \\(Does the export run at night\\?\\), to ask again with visor_ask`));
  assert.equal((await task()).plan?.status, "withdrawn");
  later();
  await press("intent_answer", { id: "period", words: null });
  later();
  await setUp("visor_intent", { understanding: UNDERSTANDING });
  later();
  await press("intent_agree", { statedAt: (await shown()).interview.statedAt });
  const told = sent.at(-1)?.text ?? "";
  assert.match(told, /The user agreed the intent/);
  assert.match(told, /plan v1, to propose again with visor_propose_plan/);
  assert.doesNotMatch(told, /Go on with the work/);
  assert.match((await call("visor_propose_plan", { ...PLAN, decisions: [decision] })).text, /waiting for the decision/);
  assert.deepEqual([(await task()).plan?.version, (await task()).plan?.status], [2, "waiting"]);
});

async function harnessTask(call: (tool: string, given: Record<string, unknown>) => Promise<{ text: string }>): Promise<{ plan: { version: number; status: string } | null; openDecisions: { id: string }[] }> {
  return JSON.parse((await call("visor_show", {})).text);
}
