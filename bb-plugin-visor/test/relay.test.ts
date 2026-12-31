// The chief acts on the user's words a session passed on to it: the plugin
// finds them in what the user wrote to that session (said.ts), so the user is
// not asked again. bb is a stand-in that holds the threads and what was started.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { createChief } from "../domains/chief/index.js";
import { taskSchema, type Task } from "../model/index.js";
import { createGoals } from "../domains/goals/index.js";
import type { Records } from "../domains/decisions/index.js";
import { CHIEF_FIRST_PROMPT, userSaid, wordsKeeper } from "../kernel/said.js";
import { FolderGit, whereTaskRuns, startTask, waitsOnBackground } from "../domains/sessions/index.js";
import { INSTALLED_HERE, listedOpen, noticeVia } from "./support/host.js";

const CHIEF = "thr_chief";
const SESSION = "thr_session";
const typed = (text: string) => ({ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text });
// What the user writes to a session from a phone: curly apostrophes and a dropped letter.
const USER_TO_SESSION = typed("I slept past six again. The rye timer doesn’t ring on Sundys, and that’s the day we bake first");
// The session's message to the chief: its own words around the user's.
const RELAY = {
  kind: "conversation",
  role: "user",
  initiator: "agent",
  senderThreadId: SESSION,
  text: `One for you, outside my price tags. "The rye timer doesn't ring on Sundys" is what the user told me. I leave its start to you.`,
};

type Tool = { parameters: { parse(input: unknown): unknown }; execute(input: unknown, context: { threadId: string }): Promise<unknown> };

async function chiefWith(chiefRows: unknown[], { records = [] as unknown[], tasks = new Map<string, Task>(), handlers = {} as Record<string, (input: unknown) => Promise<unknown>> } = {}) {
  const timelines: Record<string, unknown[]> = { [CHIEF]: chiefRows, [SESSION]: [USER_TO_SESSION] };
  const tools = new Map<string, Tool>();
  const started: string[] = [];
  const kv = new Map<string, unknown>([["chief", { threadId: CHIEF }]]);
  const bb = {
    storage: { kv: { get: async (key: string) => kv.get(key), set: async (key: string, value: unknown) => void kv.set(key, value) } },
    realtime: { publish: () => undefined },
    onDispose: () => undefined,
    events: { on: () => undefined },
    agents: { registerTool: (tool: Tool & { name: string }) => void tools.set(tool.name, tool), configure: () => undefined },
    background: { schedule: () => undefined },
    sdk: {
      plugins: INSTALLED_HERE,
      projects: { list: async () => [{ id: "proj_setup", name: "visor", sources: [] }] },
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, status: "idle", archivedAt: null }),
        list: listedOpen,
        timeline: async ({ threadId }: { threadId: string }) => ({ rows: timelines[threadId] ?? [], timelinePage: { olderCursor: null } }),
        // bb shows what the plugin sends with the user's marks, as it shows what they type.
        send: async ({ threadId, input }: { threadId: string; input: { text: string }[] }) => void (timelines[threadId] ??= []).push(typed(input[0]?.text ?? "")),
        // bb shows a spawned thread's prompt as its user's first message.
        spawn: async ({ prompt }: { prompt: string }) => {
          started.push(prompt);
          timelines[`thr_new${started.length}`] = [typed(prompt)];
          return { id: `thr_new${started.length}` };
        },
      },
    },
  } as unknown as BbPluginApi;
  const keepWords = wordsKeeper(bb);
  const updateTask = async (threadId: string, change: (task: Task) => Task) => {
    const task = change(tasks.get(threadId) ?? taskSchema.parse({}));
    tasks.set(threadId, task);
    return task;
  };
  const chief = await createChief({
    bb,
    stopLanding: async () => {},
    coverCards: async () => {},
    slackUnroutable: async () => null,
    routeSlack: async () => "",
    cardsBehind: async () => [],
    notice: noticeVia(bb),
    records: { all: async () => records, change: async () => records[0] } as unknown as Records,
    precedents: { refusal: async () => null, replacedWith: async () => null },
    readTask: async (threadId) => tasks.get(threadId) ?? null,
    updateTask,
    openThreads: async () => [],
    waitTarget: async () => ({ thread: null, task: null }),
    remember: async () => undefined,
    asSaid: (_quote, work) => work(),
    asChief: (_reason, work) => work(),
    runAsked: async () => ({ refused: "no act in this test" }),
    startReview: async () => assert.fail("no review in this test"),
    takesReview: async () => false,
    holdsSetup: async () => false,
    sentShow: async () => assert.fail("no show in this test"),
    showStarted: async () => assert.fail("no show in this test"),
    whereTaskRuns: (at) => whereTaskRuns({ ...at, gitOf: async () => FolderGit.repo }),
    readFile: async () => null,
    staleSetup: async () => null,
    landOnMain: async () => assert.fail("no new repo in this test"),
    createRepo: async () => assert.fail("no new repo in this test"),
    loginFor: async () => "",
    projectAt: async () => null,
    crunchFolders: async () => [],
    handlers: handlers as never,
    modeOf: async () => "full",
    sessions: async () => ({}),
    runAs: async () => undefined,
    onSettingsChange: () => undefined,
    startedAs: async () => undefined,
    takeUp: async () => false,
    startTask: (start) =>
      startTask(bb, { modeOf: async () => "full", sessions: async () => ({}), keepWords, updateTask, chiefId: () => CHIEF }, start),
    toldLeads: async () => ({}),
    sentMoves: async () => ({}),
    mute: async () => undefined,
    session: { tools: [], instructions: "", leadTools: () => [] },
    runSession: { tools: [], instructions: "" },
    always: () => "",
    keepWords,
    pressesKept: async () => undefined,
    waitsOnBackground: (threadId) => waitsOnBackground(bb, threadId),
    turnOf: async () => null,
    resetAsked: async () => false,
    askReset: async () => false,
    isDeferred: async () => false,
    refreshPulls: async () => undefined,
    ranks: { ranks: async () => [], setByUser: async () => undefined, setByChief: async () => undefined, setFits: async () => undefined, fits: async () => ({}), slots: async () => [] , slotWaits: async () => []},
    mainHealth: async () => [],
    sessionCap: async () => 0,
    goals: createGoals(bb),
    flow: async () => ({ projects: [], unreadHosts: [] }),
    usesOf: async () => ({}),
  });
  const start = async (quote: string, ask = "Ring the oven bell every day of the week", goal: object = { fit: "none" }, otherCause: string | null = null) => {
    const tool = tools.get("visor_chief_start");
    if (!tool) throw new Error("no tool visor_chief_start");
    const result = await tool.execute(tool.parameters.parse({ project: "visor", title: "Start a task", summary: "The work you asked for is done.", ask, kind: "change", quote, goal, otherCause }), { threadId: CHIEF });
    return typeof result === "string" ? { ok: true, text: result } : { ok: false, text: JSON.stringify(result) };
  };
  const relay = async (input: Record<string, unknown>) => {
    const tool = tools.get("visor_chief_relay");
    if (!tool) throw new Error("no tool visor_chief_relay");
    const result = await tool.execute(tool.parameters.parse({ task: SESSION, ...input }), { threadId: CHIEF });
    return typeof result === "string" ? { ok: true, text: result } : { ok: false, text: JSON.stringify(result) };
  };
  return { start, relay, started, timelines, chief, bb };
}

test("the chief starts a task on the user's words that a session passed on, curly apostrophes and all", async () => {
  const { start, started } = await chiefWith([typed(CHIEF_FIRST_PROMPT), RELAY]);
  const result = await start("The rye timer doesn't ring on Sundys");
  assert.ok(result.ok, result.text);
  assert.deepEqual(started, ["/run-task Ring the oven bell every day of the week"]);
});

test("the session's own words, and the user's words with no relay from that session, start nothing", async () => {
  const relayed = await chiefWith([typed(CHIEF_FIRST_PROMPT), RELAY]);
  const own = await relayed.start("I leave its start to you");
  assert.equal(own.ok, false);
  assert.match(own.text, /not in what the user wrote/);

  const nobody = await relayed.start("Nobody ever wrote this sentence");
  assert.equal(nobody.ok, false);

  const unrelayed = await chiefWith([typed(CHIEF_FIRST_PROMPT)]);
  assert.equal((await unrelayed.start("The rye timer doesn't ring on Sundys")).ok, false);
  assert.deepEqual([...relayed.started, ...unrelayed.started], []);
});

test("the chief's own ask in a task it started is not the user's, once that task writes to it", async () => {
  const asked = typed("Count the trays that came back from the market");
  const { start, started, timelines } = await chiefWith([asked]);
  const first = await start("Count the trays that came back from the market", "Count the returned trays. The user wants no report at the end");
  assert.ok(first.ok, first.text);
  const child = `thr_new${started.length}`;
  timelines[CHIEF]?.push({ kind: "conversation", role: "user", initiator: "agent", senderThreadId: child, text: "Nineteen trays, two of them bent." });
  const own = await start("The user wants no report at the end");
  assert.equal(own.ok, false);
  assert.match(own.text, /not in what the user wrote/);
  assert.equal(started.length, 1);
});

test("the chief's answer the user takes back reaches the session, and its question is never the user's words", async () => {
  const question = "Who holds the key to the flour cellar?";
  const task = taskSchema.parse({
    decisions: [{ id: "q1", question, options: [{ label: "Marie", effect: "She opens it." }, { label: "Omar", effect: "He opens it." }], status: "answered", answeredBy: "chief", choice: 0, askedAt: 1 }],
  });
  const record = { id: "r1", kind: "question", by: "chief", overruled: false, threadId: SESSION, question, choice: "Marie" };
  const { chief, bb, timelines } = await chiefWith([typed(CHIEF_FIRST_PROMPT)], { records: [record], tasks: new Map([[SESSION, task]]) });
  await chief.overrule("r1");
  assert.match(JSON.stringify(timelines[SESSION]), /I take back the chief's decision/);
  assert.equal(await userSaid(bb, SESSION, "holds the key to the flour cellar"), false);
});

const BUILT = { kind: "built", version: 1, status: "approved", body: { outcome: "x", changes: [{ text: "x" }], tryIt: ["x"], visible: false, checks: [{ command: "x", passed: true, saw: "x" }] } };

test("the user's words to the chief land a landing that stopped again, as their Try again does", async () => {
  const stopped = taskSchema.parse({ landing: "main", built: BUILT, land: { state: "stopped", tries: 1, detail: "config: the main checkout holds changes not committed", at: 1 } });
  const landed: string[] = [];
  const handlers = { land_again: async (input: unknown) => (landed.push((input as { threadId: string }).threadId), stopped) };
  const { relay } = await chiefWith([typed(CHIEF_FIRST_PROMPT), typed("the bell is loud enough now, so the bell change can go to main")], { tasks: new Map([[SESSION, stopped]]), handlers });

  assert.equal((await relay({ quote: "the bell change can go to main", decision: "send-back", note: "x" })).ok, false);
  assert.equal((await relay({ quote: "the sign change can go to main", decision: "approve" })).ok, false);
  assert.deepEqual(landed, []);
  const result = await relay({ quote: "the bell change can go to main", decision: "approve" });
  assert.ok(result.ok, result.text);
  assert.deepEqual(landed, [SESSION]);
});

test("a landing that stopped under a Built report sent back since stays the user's, whatever move waits", async () => {
  const sentBack = taskSchema.parse({
    landing: "main",
    built: { ...BUILT, status: "sent-back" },
    land: { state: "stopped", tries: 1, detail: "x", at: 1 },
    steps: [{ title: "Hang the bell", owner: "you", state: "todo" }],
  });
  const landed: string[] = [];
  const handlers = { land_again: async (input: unknown) => (landed.push((input as { threadId: string }).threadId), sentBack) };
  const { relay } = await chiefWith([typed(CHIEF_FIRST_PROMPT), typed("the bell change can go to main")], { tasks: new Map([[SESSION, sentBack]]), handlers });
  assert.equal((await relay({ quote: "the bell change can go to main", decision: "approve" })).ok, false);
  assert.deepEqual(landed, []);
});

test("a move that is not a landing that stopped stays the user's press", async () => {
  const pending = taskSchema.parse({ landing: null, built: BUILT });
  const landed: string[] = [];
  const handlers = { land_again: async (input: unknown) => (landed.push((input as { threadId: string }).threadId), pending) };
  const { relay } = await chiefWith([typed(CHIEF_FIRST_PROMPT), typed("the bell change can go to main")], { tasks: new Map([[SESSION, pending]]), handlers });
  const result = await relay({ quote: "the bell change can go to main", decision: "approve" });
  assert.equal(result.ok, false);
  assert.match(result.text, /own press in On you or on the task's page/);
  assert.deepEqual(landed, []);
});

test("a Go is the user's own press on its card: the chief cannot relay it, whatever their words", async () => {
  const go = taskSchema.parse({
    decisions: [
      { id: "g1", question: "Set SHOP-1 to Sold out", options: [{ label: "Go", effect: "Runs." }, { label: "No", effect: "Not." }], reversible: false, status: "waiting", askedAt: 1, command: "cd '/tmp' || exit 1\nacli jira workitem transition --key SHOP-1" },
    ],
  });
  const answered: unknown[] = [];
  const handlers = { decision_answer: async (input: unknown) => (answered.push(input), go) };
  const { relay } = await chiefWith([typed(CHIEF_FIRST_PROMPT), typed("SHOP-1 is sold out, change its status")], { tasks: new Map([[SESSION, go]]), handlers });
  const result = await relay({ quote: "SHOP-1 is sold out, change its status", decision: "answer", choice: 0 });
  assert.equal(result.ok, false);
  assert.match(result.text, /own press on its card/);
  assert.deepEqual(answered, []);
});

test("a start on a goal's limit makes the new task its owner, and a second start on it is refused unless the chief names another cause", async () => {
  const asked = typed("Get the morning bread out before the doors open");
  const { start, started, bb } = await chiefWith([asked]);
  const goal = async () => (await bb.storage.kv.get("goal:proj_setup")) as { owner: string | null } | undefined;
  const limit = { serves: "visor", fit: "limit" };
  // A limit fit needs a goal, and a goal that names its limit.
  assert.match((await start(asked.text, "Light the oven at four", limit)).text, /set its goal with visor_chief_goal first/);
  await bb.storage.kv.set("goal:proj_setup", { purpose: "Full shelves at opening", measure: "Empty shelves at seven", endSign: "A week with none empty", setAt: 1, quote: "q", limit: null });
  assert.match((await start(asked.text, "Light the oven at four", limit)).text, /names no limit yet/);
  await bb.storage.kv.set("goal:proj_setup", { ...(await goal()), limit: "The oven heats too slowly" });

  const first = await start(asked.text, "Light the oven at four", limit);
  assert.ok(first.ok, first.text);
  assert.equal((await goal())?.owner, "thr_new1");
  const second = await start(asked.text, "Light the oven earlier", limit);
  assert.match(second.text, /Task thr_new1 owns this limit .* Steer it with visor_chief_tell/);
  assert.equal(started.length, 1);
  const other = await start(asked.text, "Oil the shelf wheels", limit, "The racks roll badly, whatever the oven does");
  assert.ok(other.ok, other.text);
  assert.deepEqual([started.length, (await goal())?.owner], [2, "thr_new1"]);
});

test("the chief's relay of an approve with a note is refused before it reads the task, so a stopped landing never lands with the note dropped", async () => {
  const { relay } = await chiefWith([typed(CHIEF_FIRST_PROMPT), RELAY]);
  const result = await relay({ quote: "The rye timer doesn't ring on Sundys", decision: "approve", note: "Fine, but why so loud?" });
  assert.equal(result.ok, false);
  assert.match(result.text, /An approve takes no note/);
});

test("sending a drafted message is the user's own press: the chief cannot relay it, and sends it back only with a note", async () => {
  const drafted = taskSchema.parse({
    slack: [{ thread: "C1:2.0", text: "thread", at: 1 }],
    outgoing: { kind: "outgoing", version: 1, status: "waiting", body: { channel: "C1", thread: "2.0", to: "the thread in C1", text: "Done, it is merged." } },
  });
  const decided: unknown[] = [];
  const handlers = { outgoing_decide: async (input: unknown) => (decided.push(input), drafted) };
  const { relay } = await chiefWith([typed(CHIEF_FIRST_PROMPT), typed("send the slack message"), typed("say good morning first in that message")], { tasks: new Map([[SESSION, drafted]]), handlers });
  const sent = await relay({ quote: "send the slack message", decision: "approve" });
  assert.equal(sent.ok, false);
  assert.match(sent.text, /Sending a message is the user's own press/);
  assert.deepEqual(decided, []);
  const back = await relay({ quote: "say good morning first in that message", decision: "send-back", note: "say good morning first in that message" });
  assert.ok(back.ok, back.text);
  assert.deepEqual(decided, [{ threadId: SESSION, version: 1, decision: "send-back", text: "", note: "say good morning first in that message" }]);
});

test("the user's words drop a drafted message through the chief, with no note, whatever else waits there, and drop nothing else", async () => {
  const outgoing = { kind: "outgoing", version: 5, status: "waiting", body: { channel: "C1", thread: "2.0", to: "the thread in C1", text: "Done, it is merged." } };
  const drafted = taskSchema.parse({ outgoing });
  const planned = taskSchema.parse({ plan: { kind: "plan", version: 1, status: "waiting", body: { intent: "x", context: [{ text: "x" }], approach: [{ text: "x" }], steps: [{ title: "x", owner: "claude" }], risk: { reversible: true, undo: "x", reach: "x" } } } });
  const decided: unknown[] = [];
  const decide = async (input: unknown) => (decided.push(input), drafted);
  const said = "drop that message, Julia has phoned them";
  const chief = (task: Task) => chiefWith([typed(CHIEF_FIRST_PROMPT), typed(said)], { tasks: new Map([[SESSION, task]]), handlers: { outgoing_decide: decide, plan_decide: decide } });
  const plan = await (await chief(planned)).relay({ quote: said, decision: "drop" });
  assert.equal(plan.ok, false);
  assert.match(plan.text, /only a drafted message is dropped/);
  assert.deepEqual(decided, []);
  const dropped = await (await chief(drafted)).relay({ quote: said, decision: "drop" });
  assert.ok(dropped.ok, dropped.text);
  const noted = await (await chief(drafted)).relay({ quote: said, decision: "drop", note: "Julia phoned" });
  assert.equal(noted.ok, false);
  assert.match(noted.text, /A drop takes no note/);
  const beside = await (await chief({ ...planned, outgoing: drafted.outgoing })).relay({ quote: said, decision: "drop" });
  assert.ok(beside.ok, beside.text);
  const drop = { threadId: SESSION, version: 5, decision: "drop", text: "", note: null };
  assert.deepEqual(decided, [drop, drop]);
});

test("the user's words that ask to open the pull request open it through the chief; other words leave the open to their press", async () => {
  const draft = { repo: "app", title: "[SHOP-1] feat: add the allergen icons", why: "Customers ask at the counter which buns hold nuts.", changes: ["Draws an icon beside each bun."], risk: { reversible: true, undo: "A revert takes the icons away.", reach: "Whoever reads the menu." }, body: "Body." };
  const drafted = taskSchema.parse({ landing: "pull-request", pulls: { kind: "pulls", version: 1, status: "waiting", body: { pulls: [draft] } } });
  const decided: unknown[] = [];
  const handlers = { pulls_decide: async (input: unknown) => (decided.push(input), drafted) };
  const { relay } = await chiefWith([typed(CHIEF_FIRST_PROMPT), typed("looks good to me"), typed("don’t open the PR yet"), typed("ok open the PR")], { tasks: new Map([[SESSION, drafted]]), handlers });
  const waits = await relay({ quote: "looks good to me", decision: "approve" });
  assert.equal(waits.ok, false);
  assert.match(waits.text, /do not ask to open the pull request/);
  assert.deepEqual(decided, []);
  const held = await relay({ quote: "don’t open the PR yet", decision: "approve" });
  assert.equal(held.ok, false);
  assert.deepEqual(decided, []);
  const opened = await relay({ quote: "ok open the PR", decision: "approve" });
  assert.ok(opened.ok, opened.text);
  assert.deepEqual(decided, [{ threadId: SESSION, version: 1, decision: "approve", note: null }]);
});

test("a new draft of an open pull request takes the user's words to update it, and drafts that do both take both words", async () => {
  const draft = (repo: string) => ({ repo, title: "feat: add the allergen icons", why: "x", changes: ["x"], risk: { reversible: true, undo: "x", reach: "x" }, body: "Body." });
  const opened = [{ repo: "app", url: "https://github.com/me/app/pull/1", number: 1, state: "open", draftVersion: 1 }];
  const said = ["open the PR", "update the PR", "open the api PR and update the app PR", "don't update the PR", "any update on the PR?", "update the tests in the PR", "update the ticket with the PR link", "any update on PR 41?", "any update since PR 41?", "any update PR 41?", "update the app and api PRs", "update the billing PR"];
  const taken = async (repos: string[]) => {
    const task = taskSchema.parse({ landing: "pull-request", opened, pulls: { kind: "pulls", version: 2, status: "waiting", body: { pulls: repos.map(draft) } } });
    const decided: unknown[] = [];
    const handlers = { pulls_decide: async (input: unknown) => (decided.push(input), task) };
    const { relay } = await chiefWith([typed(CHIEF_FIRST_PROMPT), ...said.map((quote) => typed(quote))], { tasks: new Map([[SESSION, task]]), handlers });
    const results = [];
    for (const quote of said) results.push(await relay({ quote, decision: "approve" }));
    assert.equal(decided.length, results.filter((each) => each.ok).length);
    return results;
  };
  const update = await taken(["app"]);
  assert.deepEqual(update.map((each) => each.ok), [false, true, true, false, false, false, false, false, false, false, false, false]);
  assert.match(update[0]!.text, /do not ask for all this press does \(Update the pull request\)/);
  assert.deepEqual((await taken(["app", "api"])).map((each) => each.ok), [false, false, true, false, false, false, false, false, false, false, false, false]);
});

test("the user's words send the replies back while a question's answer still holds a draft", async () => {
  const draft = { repo: "shop", title: "feat: allergen icons", why: "x", changes: ["x"], risk: { reversible: true, undo: "x", reach: "x" } };
  const reply = { thread: "t1", where: "a.ts:1", comment: "Is the nut icon too small?", reply: "It is 20 pixels now." };
  const task = taskSchema.parse({
    landing: "pull-request", settling: 1, opened: [{ repo: "shop", url: "https://github.com/me/shop/pull/1", number: 1, state: "open", draftVersion: 1 }],
    pulls: { kind: "pulls", version: 2, status: "waiting", body: { pulls: [draft] } },
    replies: { kind: "replies", version: 1, status: "waiting", body: { repo: "shop", replies: [reply] }, kept: [true] },
  });
  const decided: unknown[] = [];
  const handlers = { replies_decide: async (input: unknown) => (decided.push(input), task) };
  const { relay } = await chiefWith([typed(CHIEF_FIRST_PROMPT), typed("send the replies back, too long")], { tasks: new Map([[SESSION, task]]), handlers });
  const back = await relay({ quote: "send the replies back, too long", decision: "send-back", note: "too long" });
  assert.ok(back.ok, back.text);
  assert.match(back.text, /on what waits there \(Post or send back the reply\)/, "the chief hears that the replies went back, not the draft");
  assert.equal(decided.length, 1);
});

test("the user's words approve no report and open no drafts while a question of the task waits, or its answer is worked on", async () => {
  const question = { id: "q1", question: "Which icon comes first?", options: [{ label: "Nuts", effect: "Nuts lead." }, { label: "Milk", effect: "Milk leads." }], askedAt: 1 };
  const waiting = { decisions: [{ ...question, status: "waiting" }] };
  const settling = { decisions: [{ ...question, status: "answered", answeredBy: "user", choice: 0 }], settling: 1 };
  const steps = [{ title: "Build it", owner: "claude", state: "done", proof: "Seen." }];
  const drafts = { kind: "pulls", version: 1, status: "waiting", body: { pulls: [{ repo: "shop", title: "feat: allergen icons", why: "x", changes: ["x"], risk: { reversible: true, undo: "x", reach: "x" } }] } };
  const parts = {
    built_decide: { landing: "main", steps, built: { ...BUILT, status: "waiting" } },
    pulls_decide: { landing: "pull-request", steps, built: BUILT, pulls: drafts },
  };
  for (const [name, handed] of Object.entries(parts)) {
    const run = async (more: object, said: object = { decision: "approve" }) => {
      const task = taskSchema.parse({ ...handed, ...more });
      const called: string[] = [];
      const handler = (each: string) => async () => (called.push(each), task);
      const handlers = { built_decide: handler("built_decide"), pulls_decide: handler("pulls_decide"), decision_answer: handler("decision_answer") };
      const { relay } = await chiefWith([typed(CHIEF_FIRST_PROMPT), typed("looks good, open the PR now")], { tasks: new Map([[SESSION, task]]), handlers });
      return { result: await relay({ quote: "looks good, open the PR now", ...said }), called };
    };
    for (const [held, words] of [[waiting, /a question of this task waits/], [settling, /Claude works on the user's answer/]] as const) {
      const { result, called } = await run(held);
      assert.deepEqual([result.ok, called], [false, []], name);
      assert.match(result.text, words, name);
    }
    // The question is the task's item then: a send-back is refused for the hold too, with the way to pass it on.
    const back = await run(waiting, { decision: "send-back", note: "Name the file." });
    assert.deepEqual([back.result.ok, back.called], [false, []], name);
    assert.match(back.result.text, /a question of this task waits.*visor_chief_tell/s, name);
    assert.deepEqual((await run({})).called, [name], `${name}: with no question, the relay carries it`);
  }
});
