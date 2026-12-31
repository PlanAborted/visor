// visor_chief_tell: the chief reaches a child's session at any time, the user's
// quoted words apart from its own, and the task's record keeps each message.
// bb is a stand-in that holds the store, the threads and what was sent.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { comingSaid } from "../read/time.js";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { peerReviewSchema, taskSchema, type DecisionRecord, type MainHealth, type PeerReview, type Task } from "../model/index.js";
import { BB_INSTRUCTIONS_LIMIT, CHIEF_INSTRUCTIONS_BUDGET, chiefContext, numbered } from "../domains/chief/instructions.js";
import { Speaker } from "../kernel/said.js";
import { CHIEF_INSTRUCTIONS, createChief, FAULT_ASK, FAULT_TITLE, LEFT_BY_CHIEF, type ChiefDeps } from "../domains/chief/index.js";
import { LOOK_AGAIN_MS } from "../domains/chief/wake.js";
import { reopen } from "../read/takeback.js";
import { stands } from "../read/stands.js";
import { AGREED_BY_CHIEF } from "../read/interview.js";
import { broughtSchema, recordSchema, TAKEN_BACK } from "../model/index.js";
import { wordsKeeper } from "../kernel/said.js";
import { FolderGit, whereTaskRuns, sentOnKey, startTask, waitsOnBackground } from "../domains/sessions/index.js";
import { onYouItem } from "../domains/tasks/notify.js";
import { ON_YOU_REF } from "../domains/chief/tools/tasks.js";
import { ASK_LIST, asksOf } from "../read/asks.js";
import { moveOf, sentKeyOf, SETUP_REFUSAL } from "../read/move.js";
import { openMove, queueOf, saidOf, sentFor, shownMoveOf } from "../read/queue.js";
import type { ChiefState } from "../model/index.js";
import { FACT_STATES, TASK_STATES } from "./support/states.js";
import type { Records } from "../domains/decisions/index.js";
import type { Look } from "../domains/decisions/looks.js";
import { createPrecedents } from "../domains/decisions/precedents.js";
import { createRanks } from "../domains/ranks/index.js";
import { createGoals } from "../domains/goals/index.js";
import type { Flow } from "../domains/flow/index.js";
import { GROUNDING, INSTALLED_HERE, noticeVia, WORK_PLUGIN_THREAD } from "./support/host.js";
import { threadsOf } from "./support/threads.js";
import { NOTICE_SIGN } from "../kernel/notice.js";
import { until } from "./support/until.js";
import { AT_ONCE, RETRY_MS } from "../kernel/index.js";

/** A tick past the longest wait visor_chief_tell takes before it tries a message again. */
const RETRY_TICK_MS = Math.max(...RETRY_MS);

const CHIEF = "thr_chief";
const CHILD = "thr_child";
const STRANGER = "thr_stranger";
const NOTE = "From Monday the school takes forty rolls, sliced and without seeds";
const PROJECT_ID = "proj_orbit";
// Words past every cap the chief's tools ever had on a quote (600, 2000) and a steer (1000).
const LONG_QUOTE = `Here is every detail of the change. ${"The pane keeps each line of what I wrote. ".repeat(130)}`.trim();
const LONG_STEER = `Read the whole ask first. ${"Each fact, path and decision goes to the session. ".repeat(110)}`.trim();

type Tool = {
  description: string;
  parameters: { parse(input: unknown): unknown };
  execute(input: unknown, context: { threadId: string }): Promise<unknown>;
};

async function setUp({
  working = true,
  handlers = {} as ChiefDeps["handlers"],
  kept = [] as DecisionRecord[],
  statuses = [] as string[],
  work = false as boolean | null,
  files = {} as Record<string, string>,
  folder = null as string | null,
}: { working?: boolean; handlers?: ChiefDeps["handlers"]; kept?: DecisionRecord[]; statuses?: string[]; work?: boolean | null; files?: Record<string, string>; folder?: string | null } = {}) {
  const kv = new Map<string, unknown>([["chief", { threadId: CHIEF }]]);
  const tools = new Map<string, Tool>();
  const sent: { threadId: string; mode: string; senderThreadId?: string; text: string; visibility?: string }[] = [];
  // What each start asked bb to spawn.
  const spawned: unknown[] = [];
  const updates: { threadId: string; parentNotifications?: string }[] = [];
  const threads: Record<string, { status: string; parentThreadId: string | null; archivedAt: number | null; parentNotifications?: string }> = {
    [CHILD]: { status: statuses[0] ?? (working ? "active" : "idle"), parentThreadId: CHIEF, archivedAt: null, parentNotifications: "auto" },
    [STRANGER]: { status: "idle", parentThreadId: null, archivedAt: null },
    [CHIEF]: { status: "idle", parentThreadId: null, archivedAt: null },
  };
  // The background commands and agents each thread's session runs, as bb counts them in a thread's activity.
  const background = new Map<string, number>();
  // A message bb holds queued behind a thread's running turn, as its queuedWork says.
  const queued = new Map<string, string>();
  // What the main health domain last read of each repo.
  const mainHealth: MainHealth[] = [];
  // The child's statuses as bb sets it up, the next one on each read; and the status each stop found.
  const later = statuses.slice(1);
  const stops: string[] = [];
  // The threads whose session holds a card for the user.
  const carded = new Set<string>();
  // The user's always file, as the chief's instructions end with it.
  let alwaysNow = "";
  // What bb does before it takes a sent message: a test holds it, or throws to fail the send.
  let beforeSend: (threadId: string) => Promise<void> = async () => undefined;
  // What bb does before it keeps a value: a test presses something in between.
  let beforeKeep: (key: string) => Promise<void> = async () => undefined;
  let beforeWrite: () => Promise<void> = async () => undefined;
  // What the log and the phone were told of a fault.
  const faults: string[] = [];
  const pushed: string[] = [];
  let capNow = 0;
  const userSaid = [
    { kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text: NOTE, createdAt: 1 },
    { kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text: LONG_QUOTE, createdAt: 2 },
  ];
  const bb = {
    storage: {
      kv: {
        get: async (key: string) => kv.get(key),
        set: async (key: string, value: unknown) => {
          await beforeKeep(key);
          kv.set(key, value);
        },
        delete: async (key: string) => void kv.delete(key),
        list: async (prefix: string) => [...kv.keys()].filter((key) => key.startsWith(prefix)),
      },
    },
    realtime: { publish: () => undefined },
    onDispose: () => undefined,
    events: { on: () => undefined },
    log: { info: () => undefined, warn: () => undefined, error: (text: string) => void faults.push(text) },
    agents: { registerTool: (tool: Tool & { name: string }) => void tools.set(tool.name, tool), configure: () => undefined },
    background: { schedule: () => undefined },
    sdk: {
      plugins: { ...INSTALLED_HERE, callRpc: async ({ input }: { input: { body: string } }) => (pushed.push(input.body), { ok: true, channels: ["mobile"] }) },
      projects: { list: async () => [{ id: PROJECT_ID, name: "Orbit", sources: folder ? [{ type: "local_path", hostId: "host_1", path: folder }] : [] }] },
      threads: {
        interactions: { list: async ({ threadId }: { threadId: string }) => (carded.has(threadId) ? [{ status: "pending" }] : []) },
        get: async ({ threadId }: { threadId: string }) => {
          const thread = threads[threadId];
          if (!thread) throw new Error(`Thread ${threadId} not found`);
          const reply = { id: threadId, title: threadId, ...thread };
          if (threadId === CHILD && later.length > 0) thread.status = later.shift() ?? thread.status;
          return reply;
        },
        timeline: async ({ threadId }: { threadId: string }) => ({
          rows: threadId === CHIEF ? userSaid : sent.filter((each) => each.threadId === threadId).map(() => ({ kind: "conversation", role: "user", createdAt: Date.now() + 1 })),
          timelinePage: { olderCursor: null },
        }),
        send: async (input: { threadId: string; mode: string; senderThreadId?: string; input: { text: string; visibility?: string }[] }) => {
          await beforeSend(input.threadId);
          sent.push({ threadId: input.threadId, mode: input.mode, senderThreadId: input.senderThreadId, text: input.input[0]?.text ?? "", visibility: input.input[0]?.visibility });
        },
        stop: async ({ threadId }: { threadId: string }) => {
          const thread = threads[threadId];
          if (thread) stops.push(thread.status);
          if (thread) thread.status = "idle";
        },
        archive: async ({ threadId }: { threadId: string }) => ({ archivedThreadIds: [threadId] }),
        spawn: async (input: unknown) => {
          spawned.push(input);
          threads.thr_started = { status: "active", parentThreadId: CHIEF, archivedAt: null };
          return { id: "thr_started" };
        },
        update: async (input: { threadId: string; parentNotifications?: string }) => void updates.push(input),
        list: async ({ threadIds = [] }: { threadIds?: string[] }) =>
          threadIds.map((id) => ({ id, queuedWork: queued.get(id) ?? "none", activity: { activeBackgroundCommandCount: background.get(id) ?? 0, activeBackgroundAgentCount: 0 } })),
      },
    },
  } as unknown as BbPluginApi;
  const github = new Map<string, Partial<Task["opened"][number]>>();
  const tasks = new Map<string, Task>([
    [CHILD, taskSchema.parse({ intent: "One drawer for the recipe cards" })],
    [STRANGER, taskSchema.parse({ intent: "Someone else's" })],
  ]);
  const deferred = new Set<string>();
  // Each task whose pull requests were read from GitHub, once per read.
  const refreshed: string[] = [];
  // What GitHub's read waits on: a test holds it.
  let refreshHeld: Promise<void> = Promise.resolve();
  const holdRefresh = () => {
    let release = () => {};
    refreshHeld = new Promise((resolve) => (release = resolve));
    return () => release();
  };
  // What the flow domain reads: each test sets it.
  let flowNow: Flow = { projects: [], unreadHosts: [] };
  // The tokens each thread used: each test sets them.
  let usesNow: Record<string, number> = {};
  // The folders in crunch mode: each test sets it.
  let crunchNow: string[] = [];
  // Each task whose landing a hold stopped.
  const landingsStopped: string[] = [];
  // Each task the notifier was asked to look at again.
  const broughtTo: string[] = [];
  // Each covered task whose cards an archive moved, with the task that covered it.
  const covered: [string, string][] = [];
  // Whether the host fails each landing stop: a test sets it.
  let stopFails = false;
  // Each Slack message a start routed, with the task it went to.
  const routedSlack: [string, string][] = [];
  // Each pull request a review started on, with the project its number is in; and what the reviews domain answers.
  const reviewsStarted: [string, string | null][] = [];
  // Each pull request a task's start weighed as a peer review, and whether the reviews domain takes it.
  const reviewsWeighed: [string, string][] = [];
  let takesReview: (pull: string) => boolean = () => false;
  let startReview: (pull: string) => PeerReview = () => assert.fail("no review in this test");
  /** Each look at the earlier decisions the chief answered. */
  const looks: Look[] = [];
  const deps: ChiefDeps = {
    bb,
    stopLanding: async (threadId) => {
      if (stopFails) throw new Error("the host is down");
      landingsStopped.push(threadId);
    },
    coverCards: async (threadId, coveredBy) => void covered.push([threadId, coveredBy]),
    cardsBehind: async () => [],
    notice: noticeVia(bb),
    records: {
      all: async () => kept,
      add: async (entries: readonly Partial<DecisionRecord>[]) => {
        const made = entries.map((each, index) => recordSchema.parse({ id: `r${kept.length + index}`, at: 20 + kept.length, ...each }));
        kept.push(...made);
        return made;
      },
      change: async (id: string, patch: Partial<DecisionRecord>) => Object.assign(kept.find((each) => each.id === id) ?? {}, patch),
    } as unknown as Records,
    precedents: createPrecedents({ all: async () => kept }, { keep: (each) => void looks.push(...each) }),
    // The store reads whether the task's project is a work folder each time it reads the task.
    readTask: async (threadId) => {
      const task = tasks.get(threadId);
      return task ? { ...task, work } : null;
    },
    updateTask: async (threadId, change) => {
      await beforeWrite();
      const task = change(tasks.get(threadId) ?? taskSchema.parse({}));
      tasks.set(threadId, task);
      return task;
    },
    openThreads: async () => [...tasks.keys()],
    waitTarget: async (threadId) => ({ thread: threads[threadId] ?? null, task: tasks.get(threadId) ?? null }),
    remember: async () => undefined,
    asSaid: (_quote, work) => work(),
    asChief: (_reason, work) => work(),
    runAsked: async () => ({ refused: "no act in this test" }),
    startReview: async (pull, projectId) => (reviewsStarted.push([pull, projectId]), startReview(pull)),
    takesReview: async (pull, projectId) => (reviewsWeighed.push([pull, projectId]), takesReview(pull)),
    holdsSetup: async () => false,
    sentShow: async () => assert.fail("no show in this test"),
    showStarted: async () => assert.fail("no show in this test"),
    whereTaskRuns: (at) => whereTaskRuns({ ...at, gitOf: async () => FolderGit.repo }),
    readFile: async (path) => files[path] ?? null,
    staleSetup: async () => null,
    landOnMain: async () => assert.fail("no new repo in this test"),
    createRepo: async () => assert.fail("no new repo in this test"),
    loginFor: async () => "",
    projectAt: async () => null,
    crunchFolders: async () => crunchNow,
    handlers,
    modeOf: async () => "full",
    sessions: async () => ({}),
    runAs: async () => undefined,
    onSettingsChange: () => undefined,
    startedAs: async () => undefined,
    takeUp: async () => false,
    startTask: (start) => startTask(bb, { ...deps, chiefId: () => CHIEF }, start),
    slackUnroutable: async () => null,
    routeSlack: async (message, threadId) => (routedSlack.push([message, threadId]), `Routed ${message} to ${threadId}.`),
    // As the sessions domain reads it: each task's sent-on key that holds a move.
    toldLeads: async () => ({}),
    sentMoves: async () => Object.fromEntries([...tasks.keys()].flatMap((id) => (kv.get(sentOnKey(id)) ? [[id, kv.get(sentOnKey(id)) as string]] : []))),
    mute: async () => undefined,
    brought: (threadId) => void broughtTo.push(threadId),
    session: { tools: [], instructions: "", leadTools: () => [] },
    runSession: { tools: [], instructions: "" },
    always: () => alwaysNow,
    keepWords: wordsKeeper(bb),
    pressesKept: async () => undefined,
    waitsOnBackground: (threadId) => waitsOnBackground(bb, threadId),
    turnOf: async () => null,
    resetAsked: async () => false,
    askReset: async () => false,
    isDeferred: async (threadId) => deferred.has(threadId),
    ranks: createRanks(bb, { readTask: async (threadId) => tasks.get(threadId) ?? null, openThreads: async () => [...tasks.keys()], chiefId: () => CHIEF, mainWaits: async () => new Map(), host: { call: async () => ({ written: 0, runs: [] }) } as never, heavySuite: async () => "heavy-suite", foldersOf: async () => [], changed: () => undefined, notifyChief: async () => undefined }),
    mainHealth: async () => mainHealth,
    sessionCap: async () => capNow,
    goals: createGoals(bb),
    flow: async () => flowNow,
    usesOf: async (threadIds) => Object.fromEntries(threadIds.map((id) => [id, usesNow[id] ?? null])),
    // GitHub's read of the task's pull requests at the wake: what each test sets in github, by url.
    refreshPulls: async (threadId) => {
      refreshed.push(threadId);
      await refreshHeld;
      const task = tasks.get(threadId);
      if (task) tasks.set(threadId, { ...task, opened: task.opened.map((pull) => ({ ...pull, ...github.get(pull.url) })) });
    },
  };
  const chief = await createChief(deps);
  const call = async (name: string, input: unknown, threadId = CHIEF) => {
    const tool = tools.get(name);
    if (!tool) throw new Error(`no tool ${name}`);
    const result = await tool.execute(tool.parameters.parse(input), { threadId });
    return typeof result === "string" ? { ok: true, text: result } : { ok: false, text: JSON.stringify(result) };
  };
  // The plugin loads again, as after a reload or a restart of bb: it reads only the store.
  const reload = () => createChief(deps);
  return { looks, faults, pushed, onKeep: (hook: typeof beforeKeep) => void (beforeKeep = hook), onWrite: (hook: typeof beforeWrite) => void (beforeWrite = hook), setCap: (cap: number) => void (capNow = cap), holdRefresh, broughtTo, spawned, routedSlack, reviewsStarted, reviewsWeighed, onWeigh: (answer: typeof takesReview) => void (takesReview = answer), onReview: (answer: typeof startReview) => void (startReview = answer), call, carded, sent, tasks, chief, reload, kv, updates, background, stops, threads, github, refreshed, deferred, tools, queued, mainHealth, landingsStopped, covered, failStops: () => void (stopFails = true), goals: deps.goals, setFlow: (given: Flow) => void (flowNow = given), setUses: (uses: typeof usesNow) => void (usesNow = uses), setCrunch: (folders: string[]) => void (crunchNow = folders), userSaid, onSend: (hook: typeof beforeSend) => void (beforeSend = hook), setAlways: (text: string) => void (alwaysNow = text) };
}

test("the user's quoted words reach a working child in its running turn, and the record keeps them as theirs", async () => {
  const { call, sent, tasks } = await setUp();
  const result = await call("visor_chief_tell", { goal: { fit: "none" }, task: CHILD, quote: NOTE });
  assert.equal(result.ok, true, result.text);
  await until(() => tasks.get(CHILD)?.messages.length ?? 0, (count) => count === 1, "the record keeps the message");
  assert.equal(sent.length, 1);
  assert.equal(sent[0]?.mode, "steer-if-active");
  assert.equal(sent[0]?.senderThreadId, CHIEF);
  assert.match(sent[0]?.text ?? "", /the user's own words: "From Monday the school takes forty rolls/);
  assert.deepEqual(tasks.get(CHILD)?.messages.map((each) => [each.by, each.text]), [["user", NOTE]]);
});

test("a peer review the user asks for starts on the Reviews page, with their quoted words, and is no task", async () => {
  const { call, reviewsStarted, onReview, threads } = await setUp();
  const LINK = "https://github.com/acme/api/pull/64";
  onReview(() => peerReviewSchema.parse({ url: LINK, repo: "acme/api", number: 64, title: "Change 64", author: "colleague", source: { gh: "gh", cwd: "", login: "me" } }));
  const started = await call("visor_chief_review", { pull: LINK, quote: NOTE });
  assert.equal(started.ok, true, started.text);
  assert.match(started.text, /acme\/api #64 is on the user's Reviews page/);
  assert.equal((await call("visor_chief_review", { pull: "#64", project: "orbit", quote: NOTE })).ok, true);
  assert.deepEqual(reviewsStarted, [[LINK, null], ["64", PROJECT_ID]]);
  assert.equal(threads.thr_started, undefined);

  assert.match((await call("visor_chief_review", { pull: LINK, quote: "Review everything" })).text, /not in what the user wrote/);
  assert.match((await call("visor_chief_review", { pull: "64", quote: NOTE })).text, /Name the bb project/);
  assert.match((await call("visor_chief_review", { pull: "the coupons one", quote: NOTE })).text, /GitHub link/);
  assert.match((await call("visor_chief_review", { pull: LINK, quote: NOTE }, CHILD)).text, /Only the chief/);
  assert.equal(reviewsStarted.length, 2);
  onReview(() => { throw new Error("it is merged or closed"); });
  assert.match((await call("visor_chief_review", { pull: LINK, quote: NOTE })).text, /No review started: it is merged or closed/);
});

test("a peer review is refused as a task, and sent to the Reviews page", async () => {
  const { call, reviewsWeighed, onWeigh, threads } = await setUp({ folder: "/code/orbit" });
  const LINK = "https://github.com/acme/api/pull/64";
  const ASK = `Review a colleague's pull request for the user: ${LINK}, "feat: coupons", base main.`;
  const start = (ask: string, kind = "answer") =>
    call("visor_chief_start", { goal: { fit: "none" }, project: "Orbit", title: "Review the coupons", summary: "The work you asked for is done.", ask, kind, quote: NOTE });
  onWeigh(() => true);
  for (const kind of ["answer", "mechanic"]) {
    const refused = await start(ASK, kind);
    assert.equal(refused.ok, false, kind);
    assert.match(refused.text, /is no task: call visor_chief_review with https:/);
  }
  onWeigh(() => { throw new Error("gh: timeout"); });
  assert.match((await start(ASK)).text, /cannot be read: gh: timeout/);
  assert.equal(threads.thr_started, undefined);
  assert.deepEqual(reviewsWeighed, Array.from({ length: 3 }, () => [LINK, PROJECT_ID]));

  // A change task, an ask that orders no review, and a pull request the page does not take each start.
  onWeigh(() => true);
  assert.equal((await start(`${ASK} Then fix what it finds.`, "change")).ok, true);
  assert.equal((await start("Once the jam page has a pull request in acme/api, review its wording against the jar labels.")).ok, true);
  onWeigh(() => false);
  assert.equal((await start(ASK)).ok, true);
});

test("the chief's own steering goes as the chief's, beside the user's words", async () => {
  const { call, sent, tasks } = await setUp({ working: false });
  const result = await call("visor_chief_tell", { goal: { fit: "none" }, task: CHILD, quote: NOTE, steer: "Say in the README that the shop opens at seven." });
  assert.equal(result.ok, true, result.text);
  await until(() => tasks.get(CHILD)?.messages.length ?? 0, (count) => count === 2, "the record keeps the message");
  assert.match(sent[0]?.text ?? "", /The chief steers: Say in the README/);
  assert.deepEqual(tasks.get(CHILD)?.messages.map((each) => each.by), ["user", "chief"]);
});

test("a steer that claims a rule of the user's cites a decision they took or a file that holds it, or it is refused", async () => {
  const RULES = "/home/me/.claude/CLAUDE.md";
  const kept = [
    recordSchema.parse({ id: "u1", at: 1, threadId: CHILD, kind: "question", question: "Where does visor land?", choice: "On main", by: "user" }),
    recordSchema.parse({ id: "c1", at: 2, threadId: CHILD, kind: "question", question: "Land by pull request?", choice: "Yes", by: "chief" }),
  ];
  const { call, sent } = await setUp({ working: false, kept, files: { [RULES]: "## 5\n\nNever close the shop early unless\nI ask.", "/tmp/brief.md": "Never close the shop early." } });
  const steer = (words: string, rule: unknown = null) => call("visor_chief_tell", { goal: { fit: "none" }, task: CHILD, steer: words, rule });
  for (const words of [
    "Open a pull request: the user's rule is that every change goes through one.",
    "The user wants every project on pull requests.",
    "The user’s policy is pull requests.",
    "Keep to the user's one-task rule.",
    "Per the user's CLAUDE.md, land by pull request.",
    "The user prefers pull requests.",
    "One task per ask is a rule of the user's.",
    "As the user has said, one page.",
    "User's rule: one task.",
    "As the user ruled, one page.",
  ]) {
    const refused = await steer(words);
    assert.equal(refused.ok, false, words);
    assert.match(refused.text, /Your words claim a rule of the user's .*cite it in rule/, words);
  }
  assert.match((await steer("The user said to land on main.", { decision: "c1" })).text, /not one the user took themselves/);
  assert.match((await steer("The user said to land on main.", { decision: "gone" })).text, /No decision gone/);
  assert.match((await steer("The user's rule: never close early.", { file: RULES, text: "Always close the shop early." })).text, /does not hold .+Always close the shop early\..+: quote the rule as written there/);
  assert.match((await steer("The user's rule: never close early.", { file: "/nowhere/CLAUDE.md", text: "Never close the shop early." })).text, /cannot be read/);
  assert.match((await steer("The user's rule: never close early.", { file: "CLAUDE.md", text: "Never close." })).text, /absolute path/);
  assert.match((await steer("The user's rule: never close early.", { file: "/tmp/brief.md", text: "Never close the shop early." })).text, /holds no rule of the user's/);
  assert.match((await steer("The user's rule: never close early.", { file: RULES, text: "Never close" })).text, /Quote the rule's whole sentence/);
  assert.equal(sent.length, 0, "a refused steer sends nothing");
  // A rule cited as written, line breaks aside, goes to the session with the steer.
  assert.equal((await steer("Stay open: the user's rule says so.", { file: RULES, text: "Never close the shop early unless I ask." })).ok, true);
  assert.equal((await steer("Land on main, as the user said.", { decision: "u1" })).ok, true);
  // Words that claim no rule, and a steer beside the user's own quoted words, need none.
  assert.equal((await steer("Add a test for the empty list.")).ok, true);
  assert.equal((await call("visor_chief_tell", { goal: { fit: "none" }, task: CHILD, quote: NOTE, steer: "The user said the shop opens at seven." })).ok, true);
  // The user's quoted words back what they said, never a standing rule the steer claims beside them.
  const ruleBesideQuote = await call("visor_chief_tell", { goal: { fit: "none" }, task: CHILD, quote: NOTE, steer: "The user's one-task rule holds here too." });
  assert.match(ruleBesideQuote.text, /Your words claim a rule of the user's .*cite it in rule/);
  await until(() => sent.length, (count) => count === 4, "each steer that passed is sent");
  assert.ok(sent.some((each) => each.text.includes(`(The user's rule in ${RULES}: "Never close the shop early unless I ask.")`)));
  assert.ok(sent.some((each) => each.text.includes("(The user's decision u1: Where does visor land? On main.)")));
});

/** A card the user answered with a press, as the decision record keeps it. */
const press = (given: Partial<DecisionRecord> = {}) =>
  recordSchema.parse({ id: "p1", at: 10, threadId: STRANGER, kind: "question", item: "question:q1", question: "What does the swarm do on Monday?", options: ["Clean three ovens", "Paint the window sign", "Label the flour bins"], choice: "Paint the window sign", by: "user", ...given });
/** The approved plan a plan's choice was recorded with, just before it. */
const PLAN = press({ id: "plan1", at: 9, kind: "plan", item: "plan:1", question: "Plan v1", options: [], choice: "Approved" });
const START = { goal: { fit: "none" }, project: "Orbit", title: "Paint the sign", summary: "The work you asked for is done.", kind: "change", ask: "Paint the window\nsign: letters first, then the frame." };

test("the user's press on a card starts the work it names, a swarm included, with no typed words", async () => {
  // The chief names it by the decision's id, or by the question's own id on its task.
  for (const id of ["p1", "q1"]) {
    const { call, tasks } = await setUp({ folder: "/code/orbit", kept: [press({ note: "Use the green paint" })] });
    const started = await call("visor_chief_start", { ...START, press: id, swarm: true });
    assert.equal(started.ok, true, started.text);
    assert.match(started.text, /leads a swarm on thread thr_started\./, "it is no start of the chief's own");
    // The record keeps the user's word, so the task never counts as one the chief started on its own.
    assert.equal(tasks.get("thr_started")?.asked?.quote, 'On the card "What does the swarm do on Monday?" the user chose "Paint the window sign", with the note "Use the green paint" (decision p1).');
  }
});

const CARD = {
  question: "Does the menu reprint go out this week?",
  short: "Reprint the menu?",
  options: [{ label: "Reprint the menu", effect: "Fifty new cards by Friday." }, { label: "Later", effect: "The old cards stay out." }],
  whyNow: "The soup price changed.",
  reason: "The printer has a free day.",
};

test("the user's press on Later saves the work the card names, and a press that turns it down saves none", async () => {
  const card = (choice: string) => press({ question: "Does the menu reprint go out this week?", options: ["Start it", choice], choice });
  const start = { ...START, ask: "Print the menu with the new soup price.", press: "p1" };
  const { call, tasks } = await setUp({ folder: "/code/orbit", kept: [card("Later")] });
  assert.match((await call("visor_chief_start", start)).text, /that starts no work/);
  const saved = await call("visor_chief_start", { ...start, later: {} });
  assert.equal(saved.ok, true, saved.text);
  assert.equal(tasks.get("thr_started")?.hold?.saved, true);
  const no = await setUp({ folder: "/code/orbit", kept: [card("No thanks")] });
  assert.match((await no.call("visor_chief_start", { ...start, later: {} })).text, /that puts no work off/);
});

test("the chief's own card waits in its state, and the user's press on it reaches the chief and starts the work it names", async () => {
  const { call, chief, sent, tasks } = await setUp({ folder: "/code/orbit" });
  const put = await call("visor_chief_ask", CARD);
  assert.equal(put.ok, true, put.text);
  const [card] = (await chief.state()).asks;
  assert.ok(put.text.endsWith(`::ask{id="${card!.id}"}`), put.text);
  assert.deepEqual([card!.status, card!.question], ["waiting", CARD.question]);
  // No press yet: the card's id is no word of the user's.
  assert.match((await call("visor_chief_start", { ...START, press: card!.id })).text, /No decision/);
  await chief.handlers.chief_answer({ id: card!.id, choice: 0, note: null });
  assert.deepEqual((await chief.state()).asks.map((each) => [each.status, each.choice]), [["answered", 0]]);
  assert.equal(sent[0]?.threadId, CHIEF);
  assert.match(sent[0]?.text ?? "", new RegExp(`The user answered: Does the menu reprint go out this week\\?[^]*Reprint the menu[^]*${card!.id} as press`));
  const started = await call("visor_chief_start", { ...START, ask: "Reprint the menu: the soup costs less now.", press: card!.id });
  assert.equal(started.ok, true, started.text);
  assert.match(tasks.get("thr_started")?.asked?.quote ?? "", /On the card "Does the menu reprint go out this week\?" the user chose "Reprint the menu"/);
  // A second press, from another device, answers nothing.
  await assert.rejects(chief.handlers.chief_answer({ id: card!.id, choice: 1, note: null }), /already answered/);
  assert.equal(sent.length, 1 + sent.slice(1).filter((each) => each.threadId !== CHIEF).length);
});

test("a press whose notice bb refuses is kept: the chief reads the answer in its tasks until it was told", async () => {
  const { call, chief, onSend } = await setUp();
  await call("visor_chief_ask", CARD);
  await call("visor_chief_ask", { ...CARD, question: "Is the phase over?" });
  const [card, open] = (await chief.state()).asks;
  onSend(async () => { throw new Error("bb is busy"); });
  await chief.handlers.chief_answer({ id: card!.id, choice: 1, note: null });
  const read = JSON.parse((await call("visor_chief_tasks", {})).text) as { yourCards: { id: string; answer: string | null }[]; onYou: { first: { name: string; asks: string } } };
  assert.deepEqual(read.yourCards.map((each) => [each.id, each.answer]), [[card!.id, "Later"], [open!.id, null]]);
  assert.deepEqual([read.onYou.first.name, read.onYou.first.asks], ["The chief", "decide"]);
  onSend(async () => undefined);
  await chief.handlers.chief_answer({ id: open!.id, choice: 0, note: null });
  assert.deepEqual((await chief.state()).asks.map((each) => each.told), [false, true]);
});

test("the user's press on the chief's card sets a project's goal, and no press of another kind does", async () => {
  const { call, chief, goals } = await setUp();
  await call("visor_chief_ask", { ...CARD, question: "What does Orbit chase this spring?", options: [{ label: "Take cake orders by phone and web", effect: "The goal changes to it." }, { label: "Stay with bread", effect: "Nothing changes." }] });
  const [card] = (await chief.state()).asks;
  const goal = { project: "Orbit", purpose: "Take cake orders by phone and web", measure: "Cakes booked a week", endSign: "Forty cakes in one week" };
  assert.match((await call("visor_chief_goal", { ...goal, press: card!.id })).text, /No decision/);
  await chief.handlers.chief_answer({ id: card!.id, choice: 0, note: null });
  assert.match((await call("visor_chief_goal", { ...goal, press: card!.id, quote: NOTE })).text, /not both/);
  const set = await call("visor_chief_goal", { ...goal, press: card!.id });
  assert.equal(set.ok, true, set.text);
  assert.match(Object.values(await goals.all())[0]?.quote ?? "", /the user chose "Take cake orders by phone and web"/);
});

test("the user answers the chief's card in their own words, and one the chief closed takes no answer", async () => {
  const { call, chief, sent } = await setUp();
  await call("visor_chief_ask", CARD);
  await call("visor_chief_ask", { ...CARD, question: "Is the phase over?", short: "Is the phase over?" });
  const [first, second] = (await chief.state()).asks;
  await assert.rejects(chief.handlers.chief_answer({ id: first!.id, choice: null, note: null }), /Write your answer/);
  await chief.handlers.chief_answer({ id: first!.id, choice: null, note: "Only the soup page" });
  assert.match(sent[0]?.text ?? "", /in the user's own words, with no option picked: Only the soup page/);
  assert.equal((await call("visor_chief_ask", { close: { id: second!.id, why: "You said so in the chat." } })).ok, true);
  await assert.rejects(chief.handlers.chief_answer({ id: second!.id, choice: 0, note: null }), /The chief closed that question: You said so in the chat\./);
  // A session never asks as the chief, and a card names all it needs.
  assert.equal((await call("visor_chief_ask", CARD, CHILD)).ok, false);
  assert.match((await call("visor_chief_ask", { question: "Go?" })).text, /needs question, short, options/);
  assert.match((await call("visor_chief_ask", { ...CARD, close: { id: "x", why: "y" } })).text, /close goes alone/);
});

test("a start on a press gives the session the question and the choice as the plugin wrote them", async () => {
  const { call, spawned } = await setUp({ folder: "/code/orbit", kept: [press()] });
  assert.equal((await call("visor_chief_start", { ...START, press: "p1" })).ok, true);
  assert.match(JSON.stringify(spawned[0]), /On the card .+What does the swarm do on Monday\?.+ the user chose .+Paint the window sign.+ \(decision p1\)\. Their press asks for that choice alone\./);
});

test("the user's press reaches a task's session as their choice, and the record keeps it as theirs", async () => {
  const { call, sent, tasks } = await setUp({ working: false, kept: [press()] });
  const told = await call("visor_chief_tell", { task: CHILD, press: "p1", steer: "The user wanted the sign done before the fair: start with the letters.", goal: { fit: "none" } });
  assert.equal(told.ok, true, told.text);
  await until(() => tasks.get(CHILD)?.messages.length ?? 0, (count) => count > 0, "the record keeps the message");
  assert.match(sent[0]?.text ?? "", /The chief passes on the user's press\. On the card "What does the swarm .+" the user chose "Paint the window sign" \(decision p1\)\. It covers that choice alone\./);
  assert.match(sent[0]?.text ?? "", /change of intent/);
  assert.deepEqual(tasks.get(CHILD)?.messages.map((each) => each.by), ["user", "chief"]);
  // Alone, it needs no goal.
  assert.equal((await call("visor_chief_tell", { task: CHILD, press: "p1" })).ok, true);
});

test("an interview answer and a plan's choice the user pressed count as their press", async () => {
  for (const given of [{ kind: "intent", item: "branch:b1", options: [] }, { kind: "plan-choice", item: null }] as const) {
    const { call } = await setUp({ kept: [PLAN, press(given as Partial<DecisionRecord>)] });
    const told = await call("visor_chief_tell", { task: CHILD, press: "p1" });
    assert.equal(told.ok, true, `${given.kind}: ${told.text}`);
  }
});

test("a decision that is not a standing press of the user's starts nothing and reaches no session", async () => {
  const cases: [string, DecisionRecord[], RegExp][] = [
    ["an unknown id", [], /No decision p1/],
    ["the chief's decision", [press({ by: "chief" })], /the chief's, not a press/],
    ["a lead's decision", [press({ by: "lead" })], /the lead's, not a press/],
    ["one taken back", [press({ overruled: true })], /took decision p1 back/],
    ["an answer passed on from typed words", [press({ source: 'Said to the chief: "the first"' })], /recorded from words/],
    ["one carried over from before bb", [press({ threadId: null })], /recorded from words/],
    ["a report's approval", [press({ kind: "built", item: "built:1" })], /approves or sends back/],
    ["the yes to an intent", [press({ kind: "intent", item: "intent" })], /approves or sends back/],
    ["a Go", [press({ options: ["Go", "Do not run it"], choice: "Go" })], /Go card/],
    ["a switch card", [press({ options: ["Make it a change task", "Keep it an answer task"], choice: "Make it a change task" })], /switch card/],
    ["a choice of a plan taken back", [{ ...PLAN, overruled: true }, press({ kind: "plan-choice", item: null })], /went with its plan/],
    ["a choice of a plan a later one replaced", [PLAN, press({ kind: "plan-choice", item: null }), { ...PLAN, id: "plan2", at: 20, item: "plan:2" }], /went with its plan/],
    ["one answered again since", [press(), press({ id: "p2", at: 11, choice: "Clean three ovens" })], /answered again since/],
    ["one a newer decision replaced", [press(), press({ id: "p2", at: 11, threadId: "thr_later", item: "question:q9", replaces: "p1" })], /Decision p2 took the place of decision p1/],
  ];
  for (const [what, kept, why] of cases) {
    const { call, sent, threads } = await setUp({ folder: "/code/orbit", kept });
    const started = await call("visor_chief_start", { ...START, ask: `${START.ask} Go. Make it a change task.`, press: "p1" });
    assert.equal(started.ok, false, what);
    assert.match(started.text, why, what);
    const told = await call("visor_chief_tell", { task: CHILD, press: "p1" });
    assert.equal(told.ok, false, what);
    assert.match(told.text, why, what);
    assert.equal(threads.thr_started, undefined, what);
    assert.equal(sent.length, 0, what);
  }
});

test("a press covers only what its card says: another ask, a choice that starts nothing and a swarm it does not name are refused", async () => {
  const start = async (given: Partial<DecisionRecord>, input: Record<string, unknown>) => {
    const { call, threads } = await setUp({ folder: "/code/orbit", kept: [press(given)] });
    const started = await call("visor_chief_start", { ...START, press: "p1", ...input });
    assert.equal(threads.thr_started !== undefined, started.ok);
    return started;
  };
  assert.match((await start({}, { ask: "Clean three ovens." })).text, /does not hold what the user chose/);
  // A choice is found as whole words, never inside another.
  assert.match((await start({ choice: "Tart" }, { ask: "Ring the bell at the start." })).text, /does not hold what the user chose/);
  for (const choice of ["No, leave it", "Not now", "Don't build it", "Do not build it", "Later", "Wait for the release"]) {
    assert.match((await start({ choice }, { ask: `${choice}: build it.` })).text, /starts no work/, choice);
  }
  const plain = { question: "What fills the top shelf?", options: ["Long loaves", "Round loaves"], choice: "Round loaves" };
  assert.match((await start(plain, { ask: "Put round loaves up there.", swarm: true })).text, /asks for no swarm/);
  assert.equal((await start(plain, { ask: "Put round loaves up there." })).ok, true);
  // The card offered a swarm, and the user chose the other option.
  const other = { question: "A swarm, or one session?", options: ["A swarm", "One session"], choice: "One session" };
  assert.match((await start(other, { ask: "Build it in one session.", swarm: true })).text, /asks for no swarm/);
  // A card whose other option names no swarm, and a choice that names one to turn it down.
  for (const [question, options] of [
    ["Does a swarm build this?", ["Yes", "Keep it in one session"]],
    ["Should a swarm build it?", ["Yes", "One session"]],
    ["How is it built?", ["Several sessions", "One session, not a swarm"]],
    ["How is it built?", ["Several sessions", "All at once, without a swarm"]],
  ] as const) {
    assert.match((await start({ question, options: [...options], choice: options[1] }, { ask: `${options[1]}: build it.`, swarm: true })).text, /asks for no swarm/, options[1]);
  }
  assert.equal((await start({ question: "Does a swarm build this?", options: ["Yes, start it", "Keep it in one session"], choice: "Yes, start it" }, { ask: "Yes, start it: the parts.", swarm: true })).ok, true);
  // A choice that opens with such a word and names work starts it.
  for (const choice of ["Skip the glaze on every second tray", "No chairs outside, a long bench by the door"]) {
    assert.equal((await start({ choice }, { ask: `Build it: ${choice}.` })).ok, true, choice);
  }
  // A new repo still takes the user's typed words.
  assert.match((await start({}, { project: undefined, newRepo: { path: "/code/fresh" } })).text, /only on the user's quoted ask/);
});

test("quote and press are never given together, and a refused quote names press", async () => {
  const { call, sent } = await setUp({ folder: "/code/orbit", kept: [press()] });
  assert.match((await call("visor_chief_start", { ...START, press: "p1", quote: NOTE })).text, /not both/);
  assert.match((await call("visor_chief_tell", { task: CHILD, press: "p1", quote: NOTE })).text, /not both/);
  assert.match((await call("visor_chief_tell", { task: CHILD, quote: "Paint the window sign" })).text, /name it in press, with its decision id/);
  assert.equal(sent.length, 0);
});

test("a press ends no hold or deferral of the user's, and goes with a hold the chief took under Automatic", async () => {
  const { call, tasks, kv, sent } = await setUp({ working: false, kept: [press()] });
  kv.set("automatic", true);
  const held = (how: "paused" | "deferred", resumes: "user" | "chief") =>
    tasks.set(CHILD, taskSchema.parse({ hold: { how, by: "chief", why: "Later", at: 5, resumes, quote: null } }));
  held("paused", "user");
  assert.match((await call("visor_chief_tell", { task: CHILD, press: "p1" })).text, /This task is held/);
  held("deferred", "user");
  assert.match((await call("visor_chief_tell", { task: CHILD, press: "p1" })).text, /deferred this task/);
  assert.equal(sent.length, 0);
  assert.equal(tasks.get(CHILD)?.hold?.how, "deferred");
  held("paused", "chief");
  assert.equal((await call("visor_chief_tell", { task: CHILD, press: "p1" })).ok, true);
  assert.equal(tasks.get(CHILD)?.hold, null);
});

test("what a press left undone in a task that stopped short is not started again on the same press", async () => {
  const { call, tasks } = await setUp({ folder: "/code/orbit", kept: [press()] });
  assert.equal((await call("visor_chief_start", { ...START, press: "p1" })).ok, true);
  const task = tasks.get("thr_started")!;
  tasks.set("thr_started", { ...task, finished: { at: 1, left: ["The second part"] } as unknown as Task["finished"] });
  assert.match((await call("visor_chief_start", { ...START, press: "p1" })).text, /stopped short/);
});

test("a quote and a steer of over 5000 characters each reach the session and the record whole", async () => {
  assert.ok(LONG_QUOTE.length > 5000 && LONG_STEER.length > 5000);
  const { call, sent, tasks } = await setUp();
  const result = await call("visor_chief_tell", { goal: { fit: "none" }, task: CHILD, quote: LONG_QUOTE, steer: LONG_STEER });
  assert.equal(result.ok, true, result.text);
  await until(() => tasks.get(CHILD)?.messages.length ?? 0, (count) => count === 2, "the record keeps the message");
  assert.ok(sent[0]?.text.includes(`"${LONG_QUOTE}"`));
  assert.ok(sent[0]?.text.includes(`The chief steers: ${LONG_STEER} (Goal:`));
  const told = tasks.get(CHILD)?.messages ?? [];
  assert.equal(told.find((each) => each.by === "user")?.text, LONG_QUOTE);
  assert.ok(told.find((each) => each.by === "chief")?.text.startsWith(`${LONG_STEER} (Goal:`));
});

test("visor_chief_tell answers before bb takes the message, and the record keeps it once bb did", async () => {
  const { call, sent, tasks, onSend } = await setUp();
  let release = () => undefined as void;
  const taken = new Promise<void>((resolve) => void (release = resolve));
  onSend(async (threadId) => (threadId === CHILD ? taken : undefined));
  const result = await call("visor_chief_tell", { task: CHILD, quote: NOTE });
  assert.equal(result.ok, true, result.text);
  assert.equal(sent.length, 0);
  assert.equal(tasks.get(CHILD)?.messages.length, 0);
  release();
  await until(() => tasks.get(CHILD)?.messages.length ?? 0, (count) => count === 1, "the record keeps the message");
  assert.equal(sent.length, 1);
});

test("a message bb fails to take twice reaches the session on the next try, and the record keeps it once", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { call, sent, tasks, onSend } = await setUp();
  let failures = 2;
  onSend(async (threadId) => {
    if (threadId === CHILD && failures-- > 0) throw new Error("fetch failed");
  });
  assert.equal((await call("visor_chief_tell", { task: CHILD, quote: NOTE })).ok, true);
  await until(
    () => {
      t.mock.timers.tick(RETRY_TICK_MS);
      return tasks.get(CHILD)?.messages.length ?? 0;
    },
    (count) => count > 0,
    "the record keeps the message",
  );
  assert.deepEqual(sent.map((each) => each.threadId), [CHILD]);
  assert.deepEqual(tasks.get(CHILD)?.messages.map((each) => each.text), [NOTE]);
});

test("a message bb never takes reaches the chief as a notice with its text, and the record keeps nothing", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { call, sent, tasks, onSend } = await setUp();
  onSend(async (threadId) => {
    if (threadId === CHILD) throw new Error("Server session is not open");
  });
  assert.equal((await call("visor_chief_tell", { task: CHILD, quote: NOTE })).ok, true);
  const [notice] = await until(
    () => {
      t.mock.timers.tick(RETRY_TICK_MS);
      return sent.filter((each) => each.threadId === CHIEF);
    },
    (notices) => notices.length > 0,
    "the chief hears the message did not arrive",
  );
  assert.equal(notice?.senderThreadId, CHILD);
  assert.match(notice?.text ?? "", /did not reach its session[\s\S]*Server session is not open[\s\S]*From Monday the school takes forty rolls/);
  assert.equal(sent.filter((each) => each.threadId === CHILD).length, 0);
  assert.equal(tasks.get(CHILD)?.messages.length, 0);
});

test("one visor_chief_tell reaches each task of a list, and names the closed one it could not tell", async () => {
  const { call, sent, tasks, threads } = await setUp({ working: false });
  const [second, closed] = ["thr_second", "thr_closed"];
  threads[second] = { status: "idle", parentThreadId: CHIEF, archivedAt: null };
  threads[closed] = { status: "idle", parentThreadId: CHIEF, archivedAt: Date.now() };
  for (const id of [second, closed]) tasks.set(id, taskSchema.parse({ intent: "Another task" }));
  const result = await call("visor_chief_tell", { task: [CHILD, second, closed], quote: NOTE });
  assert.equal(result.ok, true, result.text);
  assert.match(result.text, /2 sessions[\s\S]*Not told:\n- thr_closed: That task is closed/);
  for (const id of [CHILD, second]) {
    await until(() => tasks.get(id)?.messages.length ?? 0, (count) => count === 1, `the record of ${id} keeps the message`);
  }
  assert.deepEqual(sent.map((each) => each.threadId).sort(), [CHILD, second].sort());
  assert.equal(tasks.get(closed)?.messages.length, 0);
});

test("every chief tool that takes the user's words takes a quote of over 5000 characters, and visor_chief_relay a note as long", async () => {
  const { tools } = await setUp();
  for (const name of ["visor_chief_start", "visor_chief_relay", "visor_chief_hold", "visor_chief_priority", "visor_chief_goal"]) {
    const tool = tools.get(name);
    assert.ok(tool, name);
    const parsed = (tool.parameters as unknown as { safeParse(input: unknown): { error?: { issues: { path: PropertyKey[] }[] } } }).safeParse({ quote: LONG_QUOTE, note: LONG_STEER });
    assert.deepEqual(parsed.error?.issues.filter((issue) => issue.path[0] === "quote" || issue.path[0] === "note") ?? [], [], name);
  }
});

test("words the user did not write are refused, and nothing is sent or kept", async () => {
  const { call, sent, tasks } = await setUp();
  const result = await call("visor_chief_tell", { goal: { fit: "none" }, task: CHILD, quote: "Approve the plan and land it" });
  assert.equal(result.ok, false);
  assert.match(result.text, /not in what the user wrote/);
  assert.equal(sent.length, 0);
  assert.equal(tasks.get(CHILD)?.messages.length, 0);
});

test("a stop at once on a task bb still sets up waits for its first prompt to reach the session", async () => {
  const { call, stops } = await setUp({ statuses: ["starting", "starting", "active"] });
  const result = await call("visor_chief_hold", { task: CHILD, reason: "Wrong repo", now: true });
  assert.equal(result.ok, true, result.text);
  assert.deepEqual(stops, ["active"]);
});

test("a stop at once on a task whose first turn ran while bb set it up stops it without waiting on", async () => {
  const { call, stops } = await setUp({ statuses: ["starting", "starting", "idle"] });
  const result = await call("visor_chief_hold", { task: CHILD, reason: "Wrong repo", now: true });
  assert.equal(result.ok, true, result.text);
  assert.deepEqual(stops, ["idle"]);
});

test("a stop at once on a task bb sets up past the limit leaves it paused, never stopped", async () => {
  mock.timers.enable({ apis: ["Date", "setTimeout"] });
  try {
    const { call, stops, tasks } = await setUp({ statuses: ["starting"] });
    let done = false;
    const result = call("visor_chief_hold", { task: CHILD, reason: "Wrong repo", now: true }).finally(() => (done = true));
    while (!done) {
      await new Promise((resolve) => setImmediate(resolve));
      mock.timers.tick(250);
    }
    assert.match((await result).text, /still being set up, so it was not stopped/);
    assert.deepEqual(stops, []);
    assert.equal(tasks.get(CHILD)?.hold?.how, "paused");
  } finally {
    mock.timers.reset();
  }
});

test("a stop at once that archives a task bb still sets up does not wait for its first prompt", async () => {
  const { call, stops } = await setUp({ statuses: ["starting", "starting", "active"] });
  const result = await call("visor_chief_hold", { task: CHILD, reason: "Drop it", now: true, archive: true, quote: NOTE });
  assert.equal(result.ok, true, result.text);
  assert.deepEqual(stops, ["starting"]);
});

test("under Automatic, the chief archives a held task a landed task covers, with no words of the user's", async () => {
  const { call, tasks, kv, covered } = await setUp({ working: false });
  const COVERING = "thr_covering";
  const covering = (state: "landing" | "landed") =>
    taskSchema.parse({ landing: "main", land: { state, tries: 1, detail: null, commits: [], ranBy: null, at: 1 } });
  tasks.set(COVERING, covering("landing"));
  const archive = () => call("visor_chief_hold", { task: CHILD, reason: `${COVERING} landed its scope`, now: true, archive: true, coveredBy: COVERING });
  assert.match((await archive()).text, /Automatic Off/);
  kv.set("automatic", true);
  assert.match((await archive()).text, /Only a held task/);
  assert.equal((await call("visor_chief_hold", { task: CHILD, reason: "Covered by another task" })).ok, true);
  assert.match((await archive()).text, /has not landed/);
  tasks.set(COVERING, covering("landed"));
  const archived = await archive();
  assert.equal(archived.ok, true, archived.text);
  assert.match(archived.text, new RegExp(`::task\\{id="${COVERING}"\\} of the task that landed its whole scope`));
  assert.deepEqual(covered, [[CHILD, COVERING]], "the archive moved the covered task's cards once, after the covering task landed");
});

test("a task the chief stopped takes no steering of the chief's, and the user's words resume it", async () => {
  const { call, sent, tasks } = await setUp();
  assert.equal((await call("visor_chief_hold", { task: CHILD, reason: "Wrong repo", now: true })).ok, true);
  assert.deepEqual([tasks.get(CHILD)?.hold?.how, tasks.get(CHILD)?.hold?.by], ["stopped", "chief"]);
  const steered = await call("visor_chief_tell", { goal: { fit: "none" }, task: CHILD, steer: "Go on" });
  assert.equal(steered.ok, false);
  assert.match(steered.text, /This task is held/);
  assert.equal(sent.length, 0);
  // visor_chief_tasks with a task reads its summary.
  const read = await call("visor_chief_tasks", { task: CHILD });
  assert.equal(read.ok, true, read.text);
  assert.equal(JSON.parse(read.text).steps.length, tasks.get(CHILD)?.steps.length);
  // The user's word resumes it: the hold is gone before the session hears it.
  assert.equal((await call("visor_chief_tell", { goal: { fit: "none" }, task: CHILD, quote: NOTE })).ok, true);
  assert.equal(sent.length, 1);
  assert.equal(tasks.get(CHILD)?.hold, null);
});

test("visor_chief_tasks with a task gives a summary without the grounding, the interview or an artifact's body, and full true gives the whole record", async () => {
  const { call, tasks } = await setUp();
  const option = (label: string) => ({ label, effect: `${label} it.` });
  const question = (id: string, status: string) => ({ id, question: `Ship ${id}?`, options: [option("Yes"), option("No")], status, askedAt: 1 });
  tasks.set(
    CHILD,
    taskSchema.parse({
      intent: "One drawer for the recipe cards",
      grounding: { ...GROUNDING, at: 1 },
      steps: [{ title: "Build it", owner: "claude", state: "done", proof: "Ran the tests and saw 12 pass." }],
      decisions: [question("open", "waiting"), question("settled", "answered")],
      plan: { kind: "plan", version: 2, status: "approved", note: "Keep it small.", body: { intent: "Every recipe card sits in one drawer.", context: [{ text: "PLAN BODY" }], approach: [{ text: "Sort by flour." }], steps: [{ title: "Build it", owner: "claude" }], risk: { reversible: true, undo: "A revert.", reach: "Whoever bakes." } } },
      built: { kind: "built", version: 1, status: "waiting", body: { outcome: "Every recipe card sits in one drawer.", result: [{ what: "The cards", now: "One drawer", was: "Three drawers" }], visible: false, drifts: [{ text: "Renamed a file.", why: "Its name lied." }], unverified: ["A card with a torn corner."] } },
      land: { state: "stopped", tries: 2, detail: "A check failed.", at: 1 },
      messages: ["one", "two", "three", "four"].map((text, at) => ({ by: "chief", text, at })),
    }),
  );
  const summary = JSON.parse((await call("visor_chief_tasks", { task: CHILD })).text);
  for (const left of ["grounding", "questions", "slack"]) assert.equal(summary[left], undefined, left);
  assert.doesNotMatch(JSON.stringify(summary), /PLAN BODY|export-code/);
  assert.deepEqual(summary.steps, [{ number: 1, title: "Build it", owner: "claude", state: "done", note: null, proof: "Ran the tests and saw 12 pass.", waitsOn: null, afterLanding: false }]);
  // The line the chief copies for the task, and for each question that waits.
  assert.deepEqual([summary.ref, ...summary.openQuestions.map((each: { ref: string }) => each.ref)], [`::task{id="${CHILD}"}`, `::task{id="${CHILD}" decision="open"}`]);
  assert.deepEqual(summary.plan, { version: 2, status: "approved", note: "Keep it small." });
  assert.deepEqual(summary.built, { version: 1, status: "waiting", note: null, outcome: "Every recipe card sits in one drawer.", result: [{ what: "The cards", now: "One drawer", was: "Three drawers" }], document: null, drifts: [{ text: "Renamed a file.", why: "Its name lied." }], internals: [], unverified: ["A card with a torn corner."], notDone: [], followUps: [] });
  assert.deepEqual(summary.land, { state: "stopped", tries: 2, detail: "A check failed.", ranBy: null });
  assert.deepEqual([summary.told.count, summary.told.latest.map((each: { text: string }) => each.text)], [4, ["two", "three", "four"]]);
  const full = JSON.parse((await call("visor_chief_tasks", { task: CHILD, full: true })).text);
  assert.equal(full.grounding.sources[0].id, "export-code");
  assert.equal(full.plan.body.context[0].text, "PLAN BODY");
  assert.equal(full.questions.length, 2);
  assert.equal(full.told.length, 4);
});

test("the chief holds a working session at a safe point, and can still cut it: the task reads held, and only the user's word resumes it", async () => {
  const { call, sent, tasks } = await setUp();
  const paused = await call("visor_chief_hold", { task: CHILD, reason: "The user keeps their usage for the work task" });
  assert.equal(paused.ok, true, paused.text);
  assert.deepEqual([tasks.get(CHILD)?.hold?.how, tasks.get(CHILD)?.hold?.by], ["paused", "chief"]);
  assert.equal(sent.length, 1);
  assert.equal(sent[0]?.senderThreadId, CHIEF);
  assert.match(sent[0]?.text ?? "", /safe point/);
  assert.match(sent[0]?.text ?? "", /end your turn/);
  assert.equal((await call("visor_chief_hold", { task: CHILD, reason: "Again" })).ok, false);
  assert.match((await call("visor_chief_hold", { task: CHILD, reason: "Archive it", archive: true })).text, /now true/);
  // Archiving removes worktrees: only on the user's own quoted words.
  assert.match((await call("visor_chief_hold", { task: CHILD, reason: "Drop it", now: true, archive: true })).text, /only on the user's ask/);
  assert.match((await call("visor_chief_hold", { task: CHILD, reason: "Drop it", now: true, archive: true, quote: "Archive this task please" })).text, /not in what the user wrote/);
  // A session that ignores the pause can still be cut: now holds a task already held.
  assert.equal((await call("visor_chief_hold", { task: CHILD, reason: "It goes wrong", now: true })).ok, true);
  assert.equal(tasks.get(CHILD)?.hold?.how, "stopped");
  assert.equal((await call("visor_chief_tell", { goal: { fit: "none" }, task: CHILD, steer: "Go on" })).ok, false);
  assert.equal((await call("visor_chief_tell", { goal: { fit: "none" }, task: CHILD, quote: NOTE })).ok, true);
  assert.equal(tasks.get(CHILD)?.hold, null);
});

test("under Automatic, a hold the chief took stays off the user's On you, the chief's steer resumes it, and Automatic Off hands it to the user", async () => {
  const { call, sent, tasks, kv, chief } = await setUp({ working: false });
  kv.set("automatic", true);
  assert.equal((await call("visor_chief_hold", { task: CHILD, reason: "Queued behind the tasks move" })).ok, true);
  assert.equal(tasks.get(CHILD)?.hold?.resumes, "chief");
  const steered = await call("visor_chief_tell", { goal: { fit: "none" }, task: CHILD, steer: "The tasks move landed: go on" });
  assert.equal(steered.ok, true, steered.text);
  assert.equal(tasks.get(CHILD)?.hold, null);
  assert.equal(sent.length, 1);
  // Held again, then Automatic turned Off: the hold is the user's, and the chief's steer no longer resumes it.
  assert.equal((await call("visor_chief_hold", { task: CHILD, reason: "Queued again", now: true })).ok, true);
  await chief.setAutomatic(false);
  assert.equal(tasks.get(CHILD)?.hold?.resumes, "user");
  assert.match((await call("visor_chief_tell", { goal: { fit: "none" }, task: CHILD, steer: "Go on" })).text, /This task is held/);
});

test("a hold whose landing stop fails still tells the working session to end its turn", async () => {
  const { call, sent, tasks, failStops } = await setUp({ working: true });
  failStops();
  await assert.rejects(Promise.resolve().then(() => call("visor_chief_hold", { task: CHILD, reason: "Hold it for now" })), /the host is down/);
  assert.equal(tasks.get(CHILD)?.hold?.how, "paused");
  assert.ok(sent.some((each) => each.threadId === CHILD && each.text.includes("The chief holds this task")), JSON.stringify(sent));
});

test("each hold of the chief stops the task's landing, and its resume stops none", async () => {
  const { call, tasks, landingsStopped } = await setUp({ working: false });
  assert.equal((await call("visor_chief_hold", { task: CHILD, reason: "Hold it for now" })).ok, true);
  assert.deepEqual(landingsStopped, [CHILD]);
  assert.equal((await call("visor_chief_tell", { goal: { fit: "none" }, task: CHILD, quote: NOTE })).ok, true);
  assert.equal(tasks.get(CHILD)?.hold, null);
  assert.deepEqual(landingsStopped, [CHILD]);
  assert.equal((await call("visor_chief_hold", { task: CHILD, reason: "It goes wrong", now: true })).ok, true);
  assert.deepEqual(landingsStopped, [CHILD, CHILD]);
});

test("a resting session is held with no message, and a thread not the chief's child is refused", async () => {
  const { call, sent, tasks } = await setUp({ working: false });
  assert.equal((await call("visor_chief_hold", { task: CHILD, reason: "Hold it for now" })).ok, true);
  assert.equal(tasks.get(CHILD)?.hold?.how, "paused");
  assert.equal(sent.length, 0);
  assert.match((await call("visor_chief_hold", { task: STRANGER, reason: "Hold it" })).text, /not your child/);
});

test("the plugin wakes the chief once for a question it may answer, and never for the user's move", async () => {
  const { sent, tasks, chief } = await setUp({ working: false });
  const ask = (reversible: boolean) =>
    taskSchema.parse({
      steps: [{ title: "Build it", owner: "claude" }],
      decisions: [{ id: "q1", question: "Which copy?", options: [{ label: "A", effect: "a" }, { label: "B", effect: "b" }], reversible, status: "waiting", askedAt: 1 }],
    });
  // A question a revert does not undo is the user's: it goes to their On you, and the chief sleeps.
  tasks.set(CHILD, ask(false));
  assert.equal(await chief.wakeFor(CHILD), false);
  assert.equal(sent.length, 0);
  // One the chief may answer from a precedent wakes it with one notice, once.
  tasks.set(CHILD, ask(true));
  assert.equal(await chief.wakeFor(CHILD), true);
  assert.equal(await chief.wakeFor(CHILD), false);
  assert.equal(sent.length, 1);
  assert.equal(sent[0]?.threadId, CHIEF);
  // Sent as from the task, the notice holds the task's reference and why the chief is woken, never its move: the chief
  // reads the move in visor_chief_tasks.
  assert.equal(sent[0]?.senderThreadId, CHILD);
  assert.equal(sent[0]?.text, `**A task waits on you**\n\n\`${CHILD}\`: a question you may answer from an earlier decision of the user.\n\n*${NOTICE_SIGN}*`);
  // A held task wakes nobody.
  tasks.set(CHILD, { ...ask(true), decisions: [{ ...ask(true).decisions[0]!, id: "q2" }], hold: { how: "paused", by: "chief", why: "x", at: 1, resumes: "user", quote: null } });
  assert.equal(await chief.wakeFor(CHILD), false);
});

test("a Built report that is the user's wakes the chief once to bring it, Automatic Off and On", async () => {
  const built = (notDone: string[]) =>
    taskSchema.parse({
      steps: [{ title: "Build it", owner: "claude", state: "done", proof: "seen" }],
      built: { kind: "built", version: 1, status: "waiting", body: { outcome: "o", changes: [{ text: "c" }], tryIt: ["t"], visible: false, checks: [{ command: "x", passed: true, saw: "y" }], notDone } },
    });
  for (const automatic of [false, true]) {
    const { sent, tasks, chief } = await setUp({ working: false });
    if (automatic) await chief.setAutomatic(true);
    tasks.set(CHILD, built(["The new sign is painted but not up: Sam has to borrow a ladder."]));
    assert.equal(await chief.wakeFor(CHILD), true, String(automatic));
    assert.equal(await chief.wakeFor(CHILD), false, String(automatic));
    assert.deepEqual(
      sent.map((each) => each.text),
      [`**A task waits on you**\n\n\`${CHILD}\`: a Built report that is the user's: bring it with visor_chief_bring and your guess.\n\n*${NOTICE_SIGN}*`],
      String(automatic),
    );
  }
});

test("a Built report the chief brought with Automatic Off is its own to decide once the user turns Automatic On", async () => {
  const { sent, tasks, chief } = await setUp({ working: false });
  tasks.set(CHILD, taskSchema.parse({
    steps: [{ title: "Build it", owner: "claude", state: "done", proof: "seen" }],
    built: { kind: "built", version: 1, status: "waiting", body: { outcome: "o", changes: [{ text: "c" }], tryIt: ["t"], visible: false, checks: [{ command: "x", passed: true, saw: "y" }] } },
  }));
  assert.equal(await chief.wakeFor(CHILD), true);
  // The chief's turn ends with the report left: it reaches the user's On you.
  await chief.turnEnded("thread.idle");
  assert.deepEqual((await chief.brought()).map((each) => each.item), ["built:1"]);
  await chief.setAutomatic(true);
  assert.deepEqual(await chief.brought(), []);
  assert.equal(sent.length, 2);
  assert.match(sent[1]?.text ?? "", /a move you take in the user's place under their Automatic switch/);
});

test("a report brought with Automatic Off goes back to the chief at On while its session works, and one brought under On stays the user's", async () => {
  const report = taskSchema.parse({
    steps: [{ title: "Build it", owner: "claude", state: "done", proof: "seen" }],
    built: { kind: "built", version: 1, status: "waiting", body: { outcome: "o", changes: [{ text: "c" }], tryIt: ["t"], visible: false, checks: [{ command: "x", passed: true, saw: "y" }] } },
  });
  // Brought under Off, then the session works when the user turns Automatic On: the chief takes it back.
  const off = await setUp({ working: false });
  off.tasks.set(CHILD, report);
  assert.equal((await off.call("visor_chief_bring", { task: CHILD, why: "The report waits on the user.", guess: "Accept" })).ok, true);
  off.threads[CHILD]!.status = "active";
  await off.chief.setAutomatic(true);
  assert.deepEqual(await off.chief.brought(), []);
  // Brought under On: Off and On again leave it the user's.
  const on = await setUp({ working: false });
  on.tasks.set(CHILD, report);
  await on.chief.setAutomatic(true);
  assert.equal((await on.call("visor_chief_bring", { task: CHILD, why: "The chief leaves this report to the user.", guess: "Accept" })).ok, true);
  await on.chief.setAutomatic(false);
  await on.chief.setAutomatic(true);
  assert.deepEqual((await on.chief.brought()).map((each) => each.item), ["built:1"]);
});

test("a task set aside wakes no chief until it returns, and then once", async () => {
  const { sent, tasks, chief, deferred } = await setUp({ working: false });
  tasks.set(CHILD, taskSchema.parse({
    steps: [{ title: "Build it", owner: "claude" }],
    decisions: [{ id: "q1", question: "Which copy?", options: [{ label: "A", effect: "a" }, { label: "B", effect: "b" }], reversible: true, status: "waiting", askedAt: 1 }],
  }));
  deferred.add(CHILD);
  assert.equal(await chief.wakeFor(CHILD), false);
  assert.equal(sent.length, 0);
  deferred.delete(CHILD);
  assert.equal(await chief.wakeFor(CHILD), true);
  assert.equal(sent.length, 1);
  // Set aside again after that wake, before the chief's turn: Defer forgets the wake, and the return wakes it once more.
  deferred.add(CHILD);
  await chief.forgetWake(CHILD);
  assert.equal(await chief.wakeFor(CHILD), false);
  deferred.delete(CHILD);
  assert.equal(await chief.wakeFor(CHILD), true);
  assert.equal(sent.length, 2);
});

test("a session that stopped again on a move the plugin sent wakes the chief; a move not sent yet, a background command or a working task does not", async () => {
  const { call, sent, tasks, chief, kv, background } = await setUp({ working: false });
  tasks.set(CHILD, taskSchema.parse({ steps: [{ title: "Build it", owner: "claude" }] }));
  assert.equal(await chief.wakeFor(CHILD), false);
  // visor_chief_tasks names a move steer only once the plugin sent it: before, the plugin's own send is pending.
  // Its onWhom follows On you: the move is Claude's until the plugin sent it, then the user's.
  const rowNow = async () =>
    (JSON.parse((await call("visor_chief_tasks", {})).text) as { tasks: { task: string; may: string | null; onWhom: string }[] }).tasks.find((each) => each.task === CHILD);
  assert.deepEqual(await rowNow().then((row) => [row?.may, row?.onWhom]), [null, "working"]);
  kv.set("sent-on:thr_child", "Start step 1");
  assert.deepEqual(await rowNow().then((row) => [row?.may, row?.onWhom]), ["steer", "the user"]);
  // A session that rests on its own background command waits for it: Claude Code starts its next turn when it ends.
  background.set(CHILD, 1);
  assert.equal(await chief.wakeFor(CHILD), false);
  assert.equal(sent.length, 0);
  background.set(CHILD, 0);
  assert.equal(await chief.wakeFor(CHILD), true);
  assert.match(sent[0]?.text ?? "", /rests again on the move the plugin already sent it on with, and gave no reason/);
  assert.doesNotMatch(sent[0]?.text ?? "", /Start step 1/);
  const working = await setUp({ working: true });
  working.tasks.set(CHILD, taskSchema.parse({ steps: [{ title: "Build it", owner: "claude" }] }));
  working.kv.set("sent-on:thr_child", "Start step 1");
  assert.equal(await working.chief.wakeFor(CHILD), false);
});

test("a resting child whose step waits with no waitsOn link wakes the chief once, and a linked step does not", async () => {
  const { sent, tasks, chief } = await setUp({ working: false });
  const waitingOn = (step: Record<string, unknown>) => taskSchema.parse({ steps: [{ title: "Build it", owner: "claude", state: "waiting", since: 1, ...step }] });
  // A step linked to the thread that makes its fact true is woken by that thread: the chief sleeps.
  tasks.set(CHILD, waitingOn({ note: "the API task", waitsOn: STRANGER }));
  assert.equal(await chief.wakeFor(CHILD), false);
  assert.equal(sent.length, 0);
  // A step that waits on something no link names: nothing wakes it, so the chief is woken once.
  tasks.set(CHILD, waitingOn({ note: "the API task" }));
  assert.equal(await chief.wakeFor(CHILD), true);
  assert.equal(await chief.wakeFor(CHILD), false);
  assert.equal(sent.length, 1);
  assert.equal(sent[0]?.senderThreadId, CHILD);
  assert.match(sent[0]?.text ?? "", /rests on a step that waits with no waitsOn link/);
  assert.doesNotMatch(sent[0]?.text ?? "", /API task/);
  // While the command of a Go runs, the wait is on that command, whatever its note says: the chief sleeps.
  const go = { id: "g", question: "Run it?", options: [{ label: "Go", effect: "Runs." }, { label: "No", effect: "Not." }], status: "answered", choice: 0, askedAt: 1, answeredAt: 2, terminal: "term_1", goEnd: null, command: "sleep 9" };
  tasks.set(CHILD, taskSchema.parse({ ...waitingOn({ note: "two exit codes" }), decisions: [go] }));
  assert.equal(await chief.wakeFor(CHILD), false);
  // Held by an open visor_wait, the step wakes no chief; once that wait ended with the step still waiting, it does again.
  const heldBy = { on: STRANGER, onName: "API", until: "lands", holds: "Build it", reason: "build on the API", since: 1 };
  tasks.set(CHILD, taskSchema.parse({ ...waitingOn({ note: "the API task" }), waits: [heldBy] }));
  assert.equal(await chief.wakeFor(CHILD), false);
  tasks.set(CHILD, waitingOn({ note: "the API task" }));
  assert.equal(await chief.wakeFor(CHILD), true);
  sent.pop();
  // Held by a wait on a time, it wakes no chief either.
  tasks.set(CHILD, taskSchema.parse({ ...waitingOn({ note: "tonight's run" }), waits: [{ until: "time", at: 9, holds: "Build it", reason: "read the run", since: 1 }] }));
  assert.equal(await chief.wakeFor(CHILD), false);
  // A wait that names no step covers none.
  tasks.set(CHILD, taskSchema.parse({ ...waitingOn({ note: "the API landing" }), waits: [{ ...heldBy, holds: null }] }));
  assert.equal(await chief.wakeFor(CHILD), true);
  sent.pop();
  // Its turn's end brings nothing to the user: the wait is no move of theirs.
  await chief.turnEnded("thread.idle");
  assert.deepEqual(await chief.brought(), []);
  // The same step waiting on something else is a new wait: the chief is woken once more.
  tasks.set(CHILD, waitingOn({ note: "the vendor's reply" }));
  assert.equal(await chief.wakeFor(CHILD), true);
  assert.equal(sent.length, 2);
});

test("under Automatic a steer the chief was woken for and left wakes it once more, then reaches the user; with Automatic Off it reaches the user at once", async () => {
  for (const automatic of [true, false]) {
    const { sent, tasks, chief, kv } = await setUp({ working: false });
    await chief.setAutomatic(automatic);
    tasks.set(CHILD, taskSchema.parse({ steps: [{ title: "Build it", owner: "claude" }] }));
    kv.set(sentOnKey(CHILD), "Start step 1");
    assert.equal(await chief.wakeFor(CHILD), true);
    await chief.turnEnded("thread.idle");
    const brought = async () => (await chief.brought()).map((each) => [each.item, each.why]);
    if (!automatic) {
      assert.deepEqual(await brought(), [["move:Start step 1", LEFT_BY_CHIEF]], "Automatic Off");
      continue;
    }
    // The chief's turn ended with no steer to it: the chief is woken once more, and the user gets nothing yet.
    assert.deepEqual(await brought(), []);
    assert.equal(sent.length, 2);
    assert.match(sent[1]?.text ?? "", /your turn ended with no visor_chief_tell to it/);
    // The wake again names the task and why, never its move: the chief reads the move in visor_chief_tasks.
    assert.match(sent[1]?.text ?? "", /^\*\*A task waits on you\*\*/);
    assert.doesNotMatch(sent[1]?.text ?? "", /Start step 1/);
    // A rest of the session in between wakes it no third time.
    assert.equal(await chief.wakeFor(CHILD), false);
    assert.equal(sent.length, 2);
    // Its next turn ends with no steer either: the steer reaches the user's On you.
    await chief.turnEnded("thread.idle");
    assert.deepEqual(await brought(), [["move:Start step 1", LEFT_BY_CHIEF]]);
    assert.equal(sent.length, 2);
  }
});

test("under Automatic a steer the chief brought in its turn wakes it no more at the turn's end", async () => {
  const { call, sent, tasks, chief, kv } = await setUp({ working: false });
  await chief.setAutomatic(true);
  tasks.set(CHILD, taskSchema.parse({ steps: [{ title: "Build it", owner: "claude" }] }));
  kv.set(sentOnKey(CHILD), "Start step 1");
  assert.equal(await chief.wakeFor(CHILD), true);
  assert.equal((await call("visor_chief_bring", { task: CHILD, why: "The session stops again after a steer.", needs: "A look at the export" })).ok, true);
  const wakes = sent.length;
  await chief.turnEnded("thread.idle");
  assert.equal(sent.length, wakes);
});

test("under Automatic a session that waits on the plugin's ticket reads wakes no chief and reaches no On you", async () => {
  const { sent, tasks, chief } = await setUp({ working: false });
  await chief.setAutomatic(true);
  tasks.set(CHILD, taskSchema.parse({ steps: [{ title: "Build it", owner: "claude" }], reads: { keys: ["SHOP-1"], since: 1 } }));
  assert.equal(await chief.wakeFor(CHILD), false);
  await chief.turnEnded("thread.idle");
  assert.equal(sent.length, 0);
  assert.deepEqual(await chief.brought(), []);
});

test("under Automatic a session the chief steered that stops again on the same move wakes the chief again, and reaches the user only through visor_chief_bring", async () => {
  const { call, sent, tasks, chief, kv } = await setUp({ working: false });
  await chief.setAutomatic(true);
  tasks.set(CHILD, taskSchema.parse({ steps: [{ title: "Build it", owner: "claude" }] }));
  kv.set(sentOnKey(CHILD), "Start step 1");
  assert.equal(await chief.wakeFor(CHILD), true);
  assert.equal(await chief.wakeFor(CHILD), false);
  assert.equal((await call("visor_chief_tell", { goal: { fit: "none" }, task: CHILD, steer: "The tickets are read: go on with step 1" })).ok, true);
  await until(() => kv.has("woke:thr_child"), (woke) => !woke, "the chief's wake forgotten once its steer arrived");
  // The session stops again on the same move: the chief is woken again, and the user gets nothing.
  const wakes = sent.length;
  assert.equal(await chief.wakeFor(CHILD), true);
  assert.ok(sent.length > wakes);
  await chief.turnEnded("thread.idle");
  assert.deepEqual(await chief.brought(), []);
  assert.equal((await call("visor_chief_bring", { task: CHILD, why: "The session stops again after two steers.", needs: "A look at the export" })).ok, true);
  assert.deepEqual((await chief.brought()).map((each) => each.item), ["move:A look at the export"]);
});

test("the chief's reason is the row: a task it brings shows what it needs, and its tool names one state for who has it and what it waits on", async () => {
  const { call, tasks, chief, kv } = await setUp({ working: false });
  await chief.setAutomatic(true);
  tasks.set(CHILD, taskSchema.parse({ steps: [{ title: "Build it", owner: "claude", state: "doing" }] }));
  kv.set(sentOnKey(CHILD), "Go on with step 1");
  const bring = (more: object) => call("visor_chief_bring", { task: CHILD, why: "Round two is on its page, and only you can react to it.", ...more });
  const listed = async () => {
    const { onWhom, says, asks, move, rest, brought } = JSON.parse((await call("visor_chief_tasks", {})).text).tasks[0];
    return { onWhom, says, asks, move, rest: rest?.needs ?? null, brought };
  };
  // With no reason in the record, a bring says what it needs of the user, in the row's few words.
  assert.match((await bring({})).text, /Say in needs what it needs of them/);
  assert.match((await bring({ needs: "Your reaction to everything in round two" })).text, /at most 32 characters/);
  assert.match((await bring({ needs: "Your reaction to round two" })).text, /Its row says: Your reaction to round two\./);
  assert.deepEqual(await listed(), { onWhom: "the user", says: "Your reaction to round two", asks: "do", move: "Your reaction to round two", rest: "Your reaction to round two", brought: true });
  // A record that says what it asks takes no reason beside it.
  assert.match((await bring({ needs: "Your reaction to round three" })).text, /leave needs out/);
});

test("the chief's tool says every state in the row's words, and who has it from the same row", async () => {
  const { call, tasks, kv, threads, carded } = await setUp({ working: false });
  for (const { name, task: record, thread } of [...TASK_STATES, ...FACT_STATES]) {
    if (!record || thread.archived || thread.turn || thread.settling || thread.slotWait || thread.background) continue;
    const task = { ...record, work: false };
    tasks.set(CHILD, task);
    threads[CHILD]!.status = thread.working ? "active" : "idle";
    if (thread.pending) carded.add(CHILD); else carded.delete(CHILD);
    const move = moveOf(task, thread);
    if (move.action) kv.set(sentOnKey(CHILD), sentKeyOf(move)); else kv.delete(sentOnKey(CHILD));
    const chief: ChiefState = { threadId: CHIEF, brought: [], asks: [], carry: [], sent: move.action ? { [CHILD]: sentKeyOf(move) } : {}, handed: {}, automatic: false, crunch: [] };
    const row = { thread: { id: CHILD, parentThreadId: CHIEF, hasPendingInteraction: thread.pending, status: threads[CHILD]!.status }, task, move };
    const listed = (JSON.parse((await call("visor_chief_tasks", {})).text).tasks as { task: string; says: string; onWhom: string }[]).find((each) => each.task === CHILD)!;
    const group = shownMoveOf(row, chief).group;
    assert.deepEqual([listed.says, listed.onWhom], [saidOf(row, chief).say, group === "needs-you" ? "the user" : group], name);
  }
});

test("a session that rests for the chief's word wakes the chief once, on no send-on before it, and never the user", async () => {
  const { call, sent, tasks, chief } = await setUp({ working: false });
  const at: Record<string, number> = { user: 5, chief: 6, other: 7 };
  const rest = (on: string) => ({ on, needs: "A steer on the scope", why: "The export could hold the prices too.", by: "session", at: at[on], move: "Go on with step 1" });
  const task = (on: string) => taskSchema.parse({ steps: [{ title: "Build it", owner: "claude", state: "doing" }], rest: rest(on) });
  tasks.set(CHILD, task("user"));
  assert.equal(await chief.wakeFor(CHILD), false, "what the user has is theirs");
  tasks.set(CHILD, task("chief"));
  assert.equal(await chief.wakeFor(CHILD), true);
  assert.match(sent.at(-1)!.text, /rests until you answer it/);
  const [listed] = JSON.parse((await call("visor_chief_tasks", {})).text).tasks;
  assert.deepEqual([listed.onWhom, listed.says, listed.may, listed.rest.on], ["waiting", "The chief: a steer on the scope", "steer", "chief"]);
  tasks.set(CHILD, task("other"));
  assert.equal(await chief.wakeFor(CHILD), true);
  assert.match(sent.at(-1)!.text, /no link ends/);
  assert.equal(await chief.wakeFor(CHILD), false);
});

test("a rest for the chief's word that the chief leaves becomes the user's, with its reason, and a deferred one wakes nobody", async () => {
  for (const automatic of [false, true]) {
    const { sent, tasks, chief, deferred } = await setUp({ working: false });
    await chief.setAutomatic(automatic);
    tasks.set(CHILD, taskSchema.parse({ steps: [{ title: "Build it", owner: "claude", state: "doing" }], rest: { on: "chief", needs: "A steer on the scope", why: "The export could hold the prices too.", by: "session", at: 6, move: "Go on with step 1" } }));
    deferred.add(CHILD);
    assert.equal(await chief.wakeFor(CHILD), false);
    deferred.delete(CHILD);
    assert.equal(await chief.wakeFor(CHILD), true);
    const told = sent.length;
    await chief.turnEnded("thread.idle");
    // Under Automatic it is the chief's once more, as a steer it left is.
    if (automatic) {
      assert.deepEqual([sent.length, tasks.get(CHILD)!.rest!.on], [told + 1, "chief"]);
      await chief.turnEnded("thread.idle");
    }
    assert.equal(tasks.get(CHILD)!.rest!.on, "user");
    assert.deepEqual((await chief.brought()).map((each) => each.item), ["move:A steer on the scope"]);
  }
});

test("replies posted before the stored read caught up wake no chief; comments still open on GitHub do", async () => {
  // The plugin sent the session on with the review, the user posted its replies, and the session rested right
  // after, before the post's own read of GitHub was written. Once with 1 comment, once with 2.
  const URL = "https://github.com/example-org/shop-api/pull/7";
  for (const count of [1, 2]) {
    const { sent, tasks, chief, kv, github } = await setUp({ working: false });
    const task = taskSchema.parse({
      steps: [{ title: "Build it", owner: "claude", state: "done" }],
      opened: [{ repo: "shop-api", url: URL, number: 7, checks: "passing", review: "waiting", comments: threadsOf(count) }],
    });
    tasks.set(CHILD, task);
    const move = moveOf(task, { working: false, pending: false });
    assert.equal(move.text, `Answer ${count} review ${count === 1 ? "comment" : "comments"} on shop-api`);
    kv.set(sentOnKey(CHILD), sentKeyOf(move));
    // GitHub shows every comment answered: the task's move is the review's wait, and the chief sleeps.
    github.set(URL, { comments: [] });
    assert.equal(await chief.wakeFor(CHILD), false, `${count} posted`);
    assert.equal(sent.length, 0);
    assert.equal(moveOf(tasks.get(CHILD)!, { working: false, pending: false }).text, "Review: reviewer's turn");
    // A session that stopped with the comments still open on GitHub wakes the chief, as before.
    tasks.set(CHILD, task);
    github.set(URL, { comments: threadsOf(count) });
    assert.equal(await chief.wakeFor(CHILD), true, `${count} open`);
    assert.match(sent[0]?.text ?? "", /rests again on the move the plugin already sent it on with, and gave no reason/);
  }
});

test("a chief turn's end reads no pull request from GitHub for an item the chief was already woken for", async () => {
  const URL = "https://github.com/example-org/shop-api/pull/7";
  const { tasks, chief, kv, github, refreshed } = await setUp({ working: false });
  const task = taskSchema.parse({
    steps: [{ title: "Build it", owner: "claude", state: "done" }],
    opened: [{ repo: "shop-api", url: URL, number: 7, checks: "passing", review: "waiting", comments: threadsOf(1) }],
  });
  tasks.set(CHILD, task);
  kv.set(sentOnKey(CHILD), sentKeyOf(moveOf(task, { working: false, pending: false })));
  github.set(URL, { comments: threadsOf(1) });
  assert.equal(await chief.wakeFor(CHILD), true);
  assert.deepEqual(refreshed, [CHILD]);
  await chief.turnEnded("the plugin's start");
  assert.deepEqual(refreshed, [CHILD]);
});

test("children bb woke at every turn's end are moved to stuck notifications", async () => {
  const { chief, updates } = await setUp();
  await chief.quietChildren();
  assert.deepEqual(updates, [{ threadId: CHILD, parentNotifications: "stuck" }]);
});

test("only the chief tells, and only its own child", async () => {
  const { call, sent } = await setUp();
  const fromSession = await call("visor_chief_tell", { goal: { fit: "none" }, task: CHILD, steer: "Go on" }, CHILD);
  assert.match(fromSession.text, /Only the chief's thread/);
  const toStranger = await call("visor_chief_tell", { goal: { fit: "none" }, task: STRANGER, steer: "Go on" });
  assert.match(toStranger.text, /not your child/);
  const empty = await call("visor_chief_tell", { goal: { fit: "none" }, task: CHILD });
  assert.match(empty.text, /quote, their press as press, your own words as steer/);
  assert.equal(sent.length, 0);
});

// visor_chief_carry_over: the chief keeps what the user told it for after its reset.
const KEPT_IN = [
  { note: "The user is at the mill, so the shelf labels rest.", until: "the user's next message", holdsWork: false },
  { note: "The yeast bill is due that day.", until: "2026-12-01", holdsWork: false },
];
const KEPT = KEPT_IN.map(({ note, until }) => `${note} (until ${until})`);

test("the chief's notes come back in the instructions of its next context, and in its pane", async () => {
  const { call, chief, reload } = await setUp();
  assert.equal(chief.instructions(), CHIEF_INSTRUCTIONS);
  const result = await call("visor_chief_carry_over", { notes: KEPT_IN });
  assert.ok(result.ok, result.text);
  KEPT.forEach((note, index) => assert.ok(chief.instructions().includes(`${index + 1}. ${note}`)));
  assert.deepEqual((await chief.state()).carry, KEPT);
  // A plugin loaded again reads them from the store.
  const again = await reload();
  assert.equal(again.instructions(), chief.instructions());
  assert.deepEqual((await again.state()).carry, KEPT);
});

test("the chief's fixed instructions stay under their budget, so its notes and its last talk have room", () => {
  assert.ok(
    CHIEF_INSTRUCTIONS.length <= CHIEF_INSTRUCTIONS_BUDGET,
    `CHIEF_INSTRUCTIONS hold ${CHIEF_INSTRUCTIONS.length} characters, past their budget of ${CHIEF_INSTRUCTIONS_BUDGET}: move how a tool is used into that tool's description.`,
  );
});

/** Notes that together pass the room bb's limit leaves in the chief's instructions, each its own text. */
const tooMany = (room: number) => Array.from({ length: Math.ceil(room / 100) + 1 }, (_each, index) => ({ note: `Fact ${index + 1}: ${"x".repeat(100)}`, until: "tomorrow", holdsWork: false }));

test("notes past bb's limit are kept: the oldest leave the chief's instructions, named there and in the answer, and visor_chief_tasks gives them whole", async () => {
  const { call, chief, setAlways } = await setUp();
  setAlways("The user's own rule.");
  const missing = async () => (JSON.parse((await call("visor_chief_tasks", {})).text) as { notesLeftOut: string[] }).notesLeftOut;
  const many = tooMany(BB_INSTRUCTIONS_LIMIT - chief.instructions().length);
  const kept = await call("visor_chief_carry_over", { notes: many });
  assert.equal(kept.ok, true, kept.text);
  const { carry } = await chief.state();
  assert.equal(carry.length, many.length);

  const instructions = chief.instructions();
  assert.ok(instructions.length <= BB_INSTRUCTIONS_LIMIT, String(instructions.length));
  const last = Number(/Missing here: notes 1 to (\d+)\*\*.*`visor_chief_tasks` gives them whole/.exec(instructions)?.[1]);
  assert.ok(last > 1 && last < many.length, String(last));
  assert.match(kept.text, new RegExp(`no room for notes 1 to ${last}, which visor_chief_tasks gives whole in notesLeftOut`));
  // Each note stands whole in one of the two, under its own number, and none in neither.
  const listed = numbered(carry);
  const inInstructions = (note: string) => instructions.includes(`\n${note}\n`);
  assert.deepEqual(listed.filter((note) => !inInstructions(note)), listed.slice(0, last));
  assert.deepEqual(await missing(), listed.slice(0, last));
  assert.ok(instructions.endsWith("# The user's standing principles\n\nThe user's own rule."));

  // Once notes leave, the rest fit, and nothing is named as missing.
  assert.equal((await call("visor_chief_carry_over", { drop: Array.from({ length: last + 1 }, (_each, index) => index + 1) })).ok, true);
  assert.doesNotMatch(chief.instructions(), /Missing here/);
  assert.deepEqual(await missing(), []);
});

test("the chief's instructions never pass bb's limit: the oldest talk leaves first, then the oldest notes, and only the standing principles are cut, under a mark", () => {
  const talk = Array.from({ length: 4 }, (_each, index) => ({ who: Speaker.User, text: `Message ${index} ${"y".repeat(400)}` }));
  const room = BB_INSTRUCTIONS_LIMIT - chiefContext([], [], "").length;
  const fitting = chiefContext(["A note"], talk, "x".repeat(room - 1800));
  assert.ok(fitting.length <= BB_INSTRUCTIONS_LIMIT);
  assert.match(fitting, /It left out the \d oldest/);
  assert.ok(fitting.includes("Message 3") && !fitting.includes("Message 0"));
  assert.ok(fitting.includes("1. A note") && !fitting.includes("Missing here"));
  // One note too many: the oldest is named alone, and the newest stays under its own number.
  const oneOut = chiefContext([`Oldest ${"z".repeat(2000)}`, "Newest"], talk, "x".repeat(room - 1800));
  assert.match(oneOut, /Missing here: note 1\*\*/);
  assert.ok(oneOut.includes("\n2. Newest") && !oneOut.includes("Oldest z"));
  const over = chiefContext(["A note"], talk, "x".repeat(room));
  assert.equal(over.length, BB_INSTRUCTIONS_LIMIT);
  assert.match(over, /Missing here: note 1\*\*/);
  assert.match(over, /\(Cut here: the user's standing principles pass bb's limit of 32768 characters on your instructions by \d+\. Tell the user\.\)$/);
  assert.ok(chiefContext(["A note"], talk.slice(0, 1), "Always.").endsWith("# The user's standing principles\n\nAlways."));
});

test("visor_chief_decide keeps a stopped landing the chief's own until its run stops, and has a fault's cause fixed before the plugin lands it again", async () => {
  const { chief, tools } = await setUp();
  assert.match(chief.instructions(), /`visor_chief_decide`: its description says how you judge it/);
  const rules = tools.get("visor_chief_decide")?.description ?? "";
  assert.match(rules, /A landing that stopped stays yours until a run you start stops again/);
  assert.match(rules, /When its reason is a fault \(a failing check, a conflict, a fault in the setup\), have it fixed first/);
  assert.match(rules, /visor_chief_start a fix task on that cause/);
  assert.match(rules, /unblocks naming every stopped task on that cause/);
  assert.match(rules, /the plugin lands it again once the fix lands, so neither decide nor bring it/);
});

test("the chief's instructions name each moment it holds, archives or leaves a task with no word of the user's", async () => {
  const { chief } = await setUp();
  const rule = chief.instructions().split("## Holding a session")[1]?.split("\n## ")[0] ?? "";
  assert.match(rule, /stop at once a task you started on the wrong target, or one that does harm/);
  assert.match(rule, /With Automatic On,\s+archive a held task whose whole scope a landed task covered/);
  assert.match(rule, /closed by the plugin: never ask the user to close it/);
  assert.match(rule, /`resumes: "chief"`\) is yours: resume it/);
});

test("the chief's instructions send it to each tool's description for the rules of its moment", async () => {
  const { chief, tools } = await setUp();
  assert.match(chief.instructions(), /Each tool's description holds the rules of its moment, as binding as these: load it and read it whole/);
  const moved: [string, RegExp][] = [
    ["visor_chief_tasks", /staleWaits: a step here has no waitsOn or waitsOnTicket link/],
    ["visor_chief_tasks", /a holder that runs far longer than its command needs is stuck/],
    ["visor_chief_start", /must find something first, is never mechanic/],
    ["visor_chief_start", /Read the zoom of each frame a word or a click pointed at/],
    ["visor_chief_act", /A sprint move runs the tool your standing context names for it/],
    ["visor_chief_hold", /You can stop any task whose thread is your child: never tell the user you cannot/],
    ["visor_chief_hold", /Resume it yourself when its reason no longer holds/],
    ["visor_chief_goal", /again only once their answer changed the goal/],
  ];
  for (const [tool, rule] of moved) assert.match(tools.get(tool)?.description ?? "", rule);
});

test("the chief reads the order of On you, and sends the user to no tab or pane that a task's page does not have", async () => {
  const { chief, tools } = await setUp();
  assert.match(tools.get("visor_chief_tasks")?.description ?? "", /On you holds its items in this order: what is urgent, then what stopped, then what another open task waits on, then the longest wait/);
  const texts = [chief.instructions(), ...[...tools.values()].map((tool) => tool.description)];
  for (const text of texts) assert.doesNotMatch(text, /\b(Intent|Build|Evaluate|Land) tab\b|\b(task's own|task's|side|your) pane\b/);
});

test("the chief's instructions start on a setup fault only with evidence of harm", async () => {
  const { chief } = await setUp();
  const rule = chief.instructions().split("## A fault in the setup")[1]?.split("\n## ")[0] ?? "";
  assert.match(rule, /The ask names the\s+fault and its evidence of harm: an incident, a stop, a papercut or the user's correction\./);
  assert.match(rule, /A gap that\s+only could do harm is no fault, as ENGINEERING\.md's \*Evidence before hardening\* says/);
});

test("the chief's instructions turn a correction of how it works into a setup task, never a note", async () => {
  const { chief } = await setUp();
  const rule = chief.instructions().split("## A fault in the setup")[1]?.split("\n## ")[0] ?? "";
  assert.match(rule, /A correction of how you work, or a wish of the user's that always holds, is a fault in your setup/);
  assert.match(rule, /Start a setup task as above, or steer the one that runs/);
  assert.match(rule, /Never keep it only as a note,\s+and never fix only the one case that showed it\./);
});

test("the chief's instructions have it read the priorities on each wake, set them with visor_chief_priority, and leave the pauses to the cap", async () => {
  const { chief } = await setUp();
  const rule = chief.instructions().split("## The order of the tasks")[1]?.split("\n## ")[0] ?? "";
  assert.match(rule, /On each wake, read the priorities/);
  assert.match(rule, /`visor_chief_priority`\s+`levels`/);
  assert.match(rule, /`visor_chief_priority` `set` with their words as `quote`/);
  assert.match(rule, /do not hold or resume a task for\s+order yourself/);
});

test("the chief's instructions have it research a factual question with reads, and leave edits, commits and builds to a task", async () => {
  const { chief } = await setUp();
  const instructions = chief.instructions();
  const writes = instructions.split("## When the user writes to you")[1]?.split("\n## ")[0] ?? "";
  assert.match(writes, /factual question[^]*find the answer yourself before you reply/);
  assert.match(writes, /read-only commands/);
  assert.match(writes, /Say unverified only for what no\s+read settles/);
  assert.match(writes, /Edits, commits and builds stay with a\s+task session, through `visor_chief_start`/);
  assert.match(instructions, /Beside them you keep your reads: web search, file reads and read-only commands\./);
  const never = instructions.split("## What you never do")[1]?.split("\n## ")[0] ?? "";
  assert.match(never, /no command that writes in a task's\s+repo/);
  assert.doesNotMatch(never, /no commands in a task's repo/);
});

test("a call adds notes and loses none, a note leaves only by its number, and only the chief keeps notes", async () => {
  const { call, chief } = await setUp();
  await call("visor_chief_carry_over", { notes: KEPT_IN });
  const refused = await call("visor_chief_carry_over", { notes: [{ note: "A session's own note", until: "tomorrow", holdsWork: false }] }, CHILD);
  assert.equal(refused.ok, false);
  assert.match(refused.text, /Only the chief's thread/);
  // The chief keeps one more thing the user said: the earlier notes stay.
  const added = await call("visor_chief_carry_over", { notes: [{ note: "The walnut loaf goes in before the rye.", until: "it lands", holdsWork: false }] });
  assert.ok(added.ok, added.text);
  assert.deepEqual((await chief.state()).carry, [...KEPT, "The walnut loaf goes in before the rye. (until it lands)"]);
  assert.match(added.text, /3\. The walnut loaf goes in before the rye\. \(until it lands\)/);
  assert.ok(chief.instructions().includes(`1. ${KEPT[0]}`));
  // Only a note named by its number leaves.
  await call("visor_chief_carry_over", { drop: [1] });
  assert.deepEqual((await chief.state()).carry, [KEPT[1], "The walnut loaf goes in before the rye. (until it lands)"]);
  assert.equal((await call("visor_chief_carry_over", { drop: [5] })).ok, false);
  // No cap on their count: notes leave when they no longer hold.
  const many = Array.from({ length: 20 }, (_each, index) => ({ note: `Note ${index + 1} of the user's.`, until: "tomorrow", holdsWork: false }));
  assert.ok((await call("visor_chief_carry_over", { notes: many })).ok);
  assert.equal((await chief.state()).carry.length, 22);
});

test("a chief note with no end is a standing rule, refused and pointed to a setup task, and none of the call is kept", async () => {
  const { call, chief } = await setUp();
  const refused = await call("visor_chief_carry_over", {
    notes: [
      { note: "Fix stopped landings yourself.", until: null, holdsWork: false },
      { note: "Resume the export task.", until: "the user's next message", holdsWork: false },
    ],
  });
  assert.equal(refused.ok, false);
  assert.match(refused.text, /no end is a standing rule: Fix stopped landings yourself\./);
  assert.match(refused.text, /setup task with visor_chief_start/);
  assert.deepEqual((await chief.state()).carry, []);
  // A note that leaves its end out gets the same pointer, not a schema error.
  const unended = await call("visor_chief_carry_over", { notes: [{ note: "Always rank the tasks.", holdsWork: false }] });
  assert.equal(unended.ok, false);
  assert.match(unended.text, /no end is a standing rule: Always rank the tasks\./);
});

test("a chief note that holds work the user gave is refused and pointed to a task saved for later, and none of the call is kept", async () => {
  const { call, chief } = await setUp();
  const later = { note: "Later: the price list as a table.", until: "the new prices are in" };
  const refused = await call("visor_chief_carry_over", { notes: [...KEPT_IN, { ...later, holdsWork: true }] });
  assert.match(refused.text, /cannot see work kept in a note: Later: the price list as a table\..*visor_chief_start and later/);
  // A call that does not say, such as one from a chief whose tool list predates it, is refused with what to say.
  await assert.rejects(call("visor_chief_carry_over", { notes: [later] }), /Say in holdsWork/);
  assert.deepEqual((await chief.state()).carry, []);
});

test("visor_chief_carry_over asks for short-lived state, and sends a correction of how the chief works to a setup task", async () => {
  const { tools } = await setUp();
  const description = tools.get("visor_chief_carry_over")?.description ?? "";
  assert.match(description, /^Keep short-lived state/);
  assert.match(description, /A correction of how you work, or a wish that always holds, is no note/);
  assert.doesNotMatch(description, /wishes, corrections and plans/);
});

test("the chief is told to save work put off as it is given, in its instructions and in each tool it could reach for", async () => {
  const { tools } = await setUp();
  const said = (name: string) => tools.get(name)?.description ?? "";
  assert.match(CHIEF_INSTRUCTIONS, /idea or work for later[^]*`visor_chief_start` with `later` at once/);
  assert.match(said("visor_chief_start"), /later, when the user puts the work off in the same words that give it/);
  assert.match(said("visor_chief_carry_over"), /never a note[^.]*save it with visor_chief_start and later/);
  assert.match(said("visor_chief_hold"), /one visor_chief_start with later, never a start and then a hold/);
});

test("the chief names a task whose session asks the user a question, and cannot bring or guess it", async () => {
  const { call, tasks } = await setUp({ working: false });
  tasks.set(
    CHILD,
    taskSchema.parse({
      interview: { ask: "Add an export", branches: [{ id: "format", question: "Which format?", take: "CSV." }] },
    }),
  );
  const listed = JSON.parse((await call("visor_chief_tasks", {})).text) as { tasks: { task: string; asks: string; move: string; may: string | null }[] };
  const child = listed.tasks.find((each) => each.task === CHILD);
  assert.deepEqual([child?.asks, child?.move, child?.may], ["answer", "Answer: Which format?", null]);
  const brought = await call("visor_chief_bring", { task: CHILD, why: "It asks which format.", guess: "CSV" });
  assert.equal(brought.ok, false);
  assert.match(brought.text, /nothing to bring or guess/);
});

test("visor_chief_tasks names what On you shows first now: a task that closed is no longer named", async () => {
  const { call, carded, tasks, threads } = await setUp({ working: false });
  const asking = (question: string) => taskSchema.parse({ interview: { ask: "Add an export", branches: [{ id: "format", question, take: "CSV." }] } });
  tasks.set(CHILD, asking("Which format?"));
  tasks.set(STRANGER, asking("Which folder?"));
  const onYou = async () => (JSON.parse((await call("visor_chief_tasks", {})).text) as { onYou: { first: { task: string; move: string } | null; waiting: number; ref: string } }).onYou;
  const before = await onYou();
  assert.deepEqual([before.first?.task, before.first?.move, before.waiting, before.ref], [CHILD, "Which format?", 2, ON_YOU_REF]);
  threads[CHILD]!.archivedAt = Date.now();
  const after = await onYou();
  assert.deepEqual([after.first?.task, after.first?.move, after.waiting], [STRANGER, "Which folder?", 1]);
  threads[STRANGER]!.archivedAt = Date.now();
  assert.deepEqual(await onYou(), { first: null, waiting: 0, ref: ON_YOU_REF });
  // A card the session holds in its thread is On you's item, though the task asks nothing.
  threads[STRANGER]!.archivedAt = null;
  tasks.set(STRANGER, taskSchema.parse({ intent: "Someone else's" }));
  carded.add(STRANGER);
  assert.equal((await onYou()).first?.move, "Asks you in its chat");
});

test("visor_chief_tasks gives the chief references to write, never a line of state, and its instructions say the one rule", async () => {
  const { call, tasks, tools } = await setUp({ working: false });
  tasks.set(CHILD, taskSchema.parse({ steps: [{ title: "Build", owner: "claude", state: "doing" }] }));
  const picture = JSON.parse((await call("visor_chief_tasks", {})).text) as { onYou: Record<string, unknown>; tasks: { task: string; ref: string }[] };
  assert.equal(picture.onYou.ref, "::on-you");
  assert.equal("line" in picture.onYou, false);
  assert.equal(picture.tasks.find((row) => row.task === CHILD)?.ref, `::task{id="${CHILD}"}`);
  // A question's own line, in the list and in the whole record.
  const option = (label: string) => ({ label, effect: `${label} it.` });
  tasks.set(CHILD, taskSchema.parse({ decisions: [{ id: "glaze", question: "Which glaze?", options: [option("Sugar"), option("Egg")], status: "waiting", askedAt: 1 }] }));
  const question = `::task{id="${CHILD}" decision="glaze"}`;
  const listed = JSON.parse((await call("visor_chief_tasks", {})).text) as { tasks: { task: string; openQuestions: unknown }[] };
  assert.deepEqual(listed.tasks.find((row) => row.task === CHILD)?.openQuestions, [{ ref: question, asks: "Which glaze?" }]);
  const whole = JSON.parse((await call("visor_chief_tasks", { task: CHILD, full: true })).text) as { questions: { ref: string }[] };
  assert.deepEqual(whole.questions.map(({ ref }) => ref), [question]);
  assert.match(CHIEF_INSTRUCTIONS, /Put a task's `ref` from `visor_chief_tasks`/);
  assert.match(CHIEF_INSTRUCTIONS, /Name a task only by its line/);
  assert.match(CHIEF_INSTRUCTIONS, /Never write a task's state in prose/);
  // bb's own notice of a child shows as a card the user sees: the chief's reply adds no second one.
  assert.match(CHIEF_INSTRUCTIONS, /bb's own notice of a child[\s\S]*never add the task's `::task` line/);
  assert.match(tools.get("visor_chief_tasks")?.description ?? "", /bb draws its status line from its record/);
});

test("visor_chief_bring refuses a why that states the task's state by hand", async () => {
  const { call } = await setUp({ working: false });
  const refused = await call("visor_chief_bring", { task: CHILD, why: "The session is on step 3, and the chief decided the format." });
  assert.equal(refused.ok, false);
  assert.match(refused.text, /states the task's state by hand .*step 3.*the chief decided/);
  // A why says why the item is the user's: that it needs them, or what failed.
  for (const why of ["It needs your call on the API shape.", "This is yours: the landing script failed."]) {
    assert.doesNotMatch((await call("visor_chief_bring", { task: CHILD, why })).text, /state by hand/, why);
  }
});

test("the chief's tasks and state name the folders in crunch mode", async () => {
  const { call, chief, setCrunch } = await setUp({ working: false });
  setCrunch(["/code/shop"]);
  assert.deepEqual((JSON.parse((await call("visor_chief_tasks", {})).text) as { crunch: string[] }).crunch, ["/code/shop"]);
  assert.deepEqual((await chief.state()).crunch, ["/code/shop"]);
});

test("a fault the setup reports reaches the chief as the plugin's notice, never as the user's word", async () => {
  const { chief, sent } = await setUp();
  await chief.fault("the visor plugin's build failed");
  assert.equal(sent.length, 1);
  assert.equal(sent[0]?.threadId, CHIEF);
  assert.equal(sent[0]?.senderThreadId, WORK_PLUGIN_THREAD);
  const text = sent[0]?.text ?? "";
  assert.equal(text.split("\n")[0], `**${FAULT_TITLE}**`);
  assert.match(text, /\n> `the visor plugin's build failed`\n/);
  assert.match(text, new RegExp(`\\*\\*Next:\\*\\* ${FAULT_ASK}`));
});

test("the Automatic switch starts Off, and the user's press is kept across a reload of the plugin", async () => {
  const { chief, reload } = await setUp();
  assert.equal((await chief.state()).automatic, false);
  await chief.setAutomatic(true);
  assert.equal((await (await reload()).state()).automatic, true);
  await chief.setAutomatic(false);
  assert.equal((await (await reload()).state()).automatic, false);
});

const planWaiting = () =>
  ({ ...taskSchema.parse({ steps: [{ title: "Build it", owner: "claude" }] }), plan: { kind: "plan", version: 2, status: "waiting", body: { steps: [{ title: "Build it", owner: "claude", files: [] }] } } }) as unknown as Task;
const card = (reversible: boolean | null, command: string | null = null) =>
  taskSchema.parse({
    steps: [{ title: "Build it", owner: "claude" }],
    decisions: [{ id: "q1", question: "Which copy?", options: [{ label: "A", effect: "a" }, { label: "B", effect: "b" }], reversible, status: "waiting", askedAt: 1, command }],
  });

test("Off, the chief may not approve a plan; On, it approves it through the pane's own decision, as its own", async () => {
  const called: unknown[] = [];
  const handlers = { plan_decide: async (input: unknown) => (called.push(input), taskSchema.parse({})) } as unknown as ChiefDeps["handlers"];
  const { call, tasks, chief } = await setUp({ working: false, handlers });
  tasks.set(CHILD, planWaiting());
  const off = await call("visor_chief_decide", { goal: { fit: "none" }, task: CHILD, decision: "approve", reason: "It serves the agreed intent." });
  assert.equal(off.ok, false);
  assert.match(off.text, /Automatic switch is Off/);
  assert.equal(called.length, 0);
  await chief.setAutomatic(true);
  await call("visor_chief_tasks", { task: CHILD });
  const on = await call("visor_chief_decide", { goal: { fit: "none" }, task: CHILD, decision: "approve", choices: [1], reason: "It serves the agreed intent." });
  assert.equal(on.ok, true, on.text);
  assert.deepEqual(called, [{ threadId: CHILD, version: 2, decision: "approve", choices: [1], note: null }]);
});

test("under Automatic the chief decides nothing on a task whose workspace bb could not set up, and reads bb's reason", async () => {
  const called: unknown[] = [];
  const handlers = { plan_decide: async (input: unknown) => (called.push(input), taskSchema.parse({})) } as unknown as ChiefDeps["handlers"];
  const { call, tasks, chief } = await setUp({ working: false, handlers });
  const reason = "An earlier setup has an unknown outcome. Archive its threads, inspect the workspace, then run bb environment cleanup env_1 --recover.";
  tasks.set(CHILD, { ...planWaiting(), setupFailed: { reason, at: 1, told: true } });
  await chief.setAutomatic(true);
  const decided = await call("visor_chief_decide", { goal: { fit: "none" }, task: CHILD, decision: "approve", choices: [1], reason: "It serves the agreed intent." });
  assert.equal(decided.ok, false);
  assert.ok(decided.text.includes(SETUP_REFUSAL), decided.text);
  assert.equal(called.length, 0);
  assert.ok((await call("visor_chief_tasks", {})).text.includes(reason));
});

test("the chief's approve with a note is refused before it decides anything, so the note is never dropped", async () => {
  const called: unknown[] = [];
  const handlers = { plan_decide: async (input: unknown) => (called.push(input), taskSchema.parse({})), land_again: async (input: unknown) => (called.push(input), taskSchema.parse({})) } as unknown as ChiefDeps["handlers"];
  const { call, tasks, chief } = await setUp({ working: false, handlers });
  tasks.set(CHILD, planWaiting());
  await chief.setAutomatic(true);
  const noted = await call("visor_chief_decide", { goal: { fit: "none" }, task: CHILD, decision: "approve", note: "Why this way?", reason: "It serves the agreed intent." });
  assert.equal(noted.ok, false);
  assert.match(noted.text, /An approve takes no note/);
  assert.equal(called.length, 0);
});

test("the chief's answer to a card reaches the session as the plugin's notice, never as a message in the user's name", async () => {
  const { call, tasks, chief, sent } = await setUp({ working: false });
  tasks.set(CHILD, card(null));
  await chief.setAutomatic(true);
  const before = sent.length;
  assert.equal((await call("visor_chief_decide", { goal: { fit: "none" }, task: CHILD, question: "q1", choice: 0, reason: "The intent says the short copy." })).ok, true);
  const told = sent.slice(before).filter((each) => each.threadId === CHILD);
  assert.equal(told.length, 1, JSON.stringify(told));
  assert.equal(told[0]?.mode, "steer-if-active");
  assert.equal(told[0]?.senderThreadId, WORK_PLUGIN_THREAD);
  assert.match(told[0]?.text ?? "", /^\*\*The chief answered: Which copy\?\*\*/);
  assert.match(told[0]?.text ?? "", /The chief answered in the user's place: A\./);
  assert.doesNotMatch(told[0]?.text ?? "", /You asked/);
});

test("every plugin notice to the chief is the chief's alone, out of the user's view, and a notice to a session stays in view", async () => {
  const { call, tasks, chief, sent } = await setUp({ working: false });
  tasks.set(CHILD, planWaiting());
  await chief.setAutomatic(true);
  await chief.fault("the visor plugin's build failed");
  tasks.set(CHILD, card(null));
  assert.equal(await chief.wakeFor(CHILD), true);
  const toChief = sent.filter((each) => each.threadId === CHIEF);
  assert.deepEqual(
    toChief.map((each) => [each.text.split("\n")[0], each.visibility]),
    [
      ["**These wait on tasks now**", "agent-only"],
      [`**${FAULT_TITLE}**`, "agent-only"],
      ["**A task waits on you**", "agent-only"],
    ],
  );
  assert.equal((await call("visor_chief_decide", { goal: { fit: "none" }, task: CHILD, question: "q1", choice: 0, reason: "The intent says the short copy." })).ok, true);
  const toSession = sent.filter((each) => each.threadId === CHILD);
  assert.equal(toSession.length, 1);
  assert.equal(toSession[0]?.visibility, undefined);
});

test("On, the chief answers a question about meaning with no precedent; a one-way question and a Go stay the user's", async () => {
  const { call, tasks, chief } = await setUp({ working: false });
  tasks.set(CHILD, card(null));
  const off = await call("visor_chief_decide", { goal: { fit: "none" }, task: CHILD, question: "q1", choice: 0, reason: "The intent says the short copy." });
  assert.equal(off.ok, false);
  assert.match(off.text, /meaning or scope/);
  await chief.setAutomatic(true);
  const on = await call("visor_chief_decide", { goal: { fit: "none" }, task: CHILD, question: "q1", choice: 0, reason: "The intent says the short copy." });
  assert.equal(on.ok, true, on.text);
  assert.deepEqual([tasks.get(CHILD)?.decisions[0]?.status, tasks.get(CHILD)?.decisions[0]?.answeredBy], ["answered", "chief"]);
  for (const [task, refusal] of [
    [card(false), /revert does not undo/],
    [card(true, "npm run backfill"), /Go on a real system/],
  ] as const) {
    tasks.set(CHILD, task);
    const result = await call("visor_chief_decide", { goal: { fit: "none" }, task: CHILD, question: "q1", choice: 0, reason: "Any." });
    assert.equal(result.ok, false);
    assert.match(result.text, refusal);
  }
});

test("On, open, post and an answer task's answer stay the user's: the chief cannot take them", async () => {
  const { call, tasks, chief } = await setUp({ working: false });
  await chief.setAutomatic(true);
  const waits = (artifact: Record<string, unknown>) => ({ ...taskSchema.parse({}), ...artifact }) as unknown as Task;
  for (const task of [
    waits({ pulls: { status: "waiting", version: 1, left: [], body: { pulls: [{}] } } }),
    waits({ replies: { status: "waiting", version: 1, body: { replies: [{}] } } }),
    waits({ kind: "answer", answer: { status: "waiting", version: 1, body: { change: null } } }),
  ]) {
    tasks.set(CHILD, task);
    const result = await call("visor_chief_decide", { goal: { fit: "none" }, task: CHILD, decision: "approve", reason: "Any." });
    assert.equal(result.ok, false);
    assert.match(result.text, /the user's: bring it/);
  }
});

test("turning Automatic On wakes the chief once with what already waits, and again only for a new item", async () => {
  const { sent, tasks, chief } = await setUp({ working: false });
  tasks.set(CHILD, planWaiting());
  // Off, a plan is the user's: the chief sleeps.
  assert.equal(await chief.wakeFor(CHILD), false);
  await chief.setAutomatic(true);
  assert.equal(sent.length, 1);
  assert.match(sent[0]?.text ?? "", /turned their Automatic switch On[\s\S]*thr_child[\s\S]*a move you take in the user's place/);
  assert.doesNotMatch(sent[0]?.text ?? "", /Approve or send back the plan/);
  // A closed card shows one short line: the title alone, the switch in the body.
  assert.equal(sent[0]?.text.split("\n")[0], "**These wait on tasks now**");
  assert.equal(await chief.wakeFor(CHILD), false);
  await chief.setAutomatic(false);
  await chief.setAutomatic(true);
  assert.equal(sent.length, 1);
});

const interviewing = (stated: boolean) =>
  taskSchema.parse({
    interview: {
      ask: "Add an export",
      branches: [{ id: "format", title: "Format", question: "Which format?", why: "It sets the file.", take: "CSV.", state: stated ? "answered" : "open", answer: stated ? "CSV." : null, at: 1, takeAt: 1 }],
      understanding: stated ? { purpose: "Export the entries as CSV.", done: ["A CSV downloads."] } : null,
      statedAt: stated ? 5 : null,
      changedAt: 2,
    },
  });

test("On, the chief answers the interview's question and agrees the intent through the pane's own presses; Off, both stay the user's", async () => {
  const called: [string, unknown][] = [];
  const handlers = {
    intent_answer: async (input: unknown) => (called.push(["answer", input]), taskSchema.parse({})),
    intent_agree: async (input: unknown) => (called.push(["agree", input]), taskSchema.parse({})),
  } as unknown as ChiefDeps["handlers"];
  const { call, tasks, chief } = await setUp({ working: false, handlers });
  tasks.set(CHILD, interviewing(false));
  const off = await call("visor_chief_decide", { goal: { fit: "none" }, task: CHILD, branch: "format", reason: "The record keeps CSV." });
  assert.equal(off.ok, false);
  assert.match(off.text, /own words, while their Automatic switch is Off/);
  await chief.setAutomatic(true);
  await call("visor_chief_tasks", { task: CHILD });
  assert.equal((await call("visor_chief_decide", { goal: { fit: "none" }, task: CHILD, branch: "format", reason: "The record keeps CSV." })).ok, true);
  // With no branch named, the answer goes to the one the interview asks now.
  assert.equal((await call("visor_chief_decide", { goal: { fit: "none" }, task: CHILD, words: "CSV, with a header row.", reason: "The user said so." })).ok, true);
  // The intent is not written back yet: there is nothing to agree.
  assert.equal((await call("visor_chief_decide", { goal: { fit: "none" }, task: CHILD, decision: "approve", reason: "It matches the ask." })).ok, false);
  tasks.set(CHILD, interviewing(true));
  await call("visor_chief_tasks", { task: CHILD });
  assert.equal((await call("visor_chief_decide", { goal: { fit: "none" }, task: CHILD, decision: "approve", reason: "It matches the ask." })).ok, true);
  assert.deepEqual(called, [
    ["answer", { threadId: CHILD, id: "format", words: null }],
    ["answer", { threadId: CHILD, id: "format", words: "CSV, with a header row." }],
    ["agree", { threadId: CHILD, statedAt: 5 }],
  ]);
});

test("with Automatic On or Off, the chief neither reacts to a round nor agrees what a brainstorm found, and reads where the round stands", async () => {
  const { call, tasks, chief } = await setUp({ working: false });
  const draft = { purpose: "Bread is warm.", lines: [{ state: "wanted", text: "Warm bread", scene: "Tray", quote: null }] };
  const round = { title: "Warm bread", scenes: [{ name: "Tray", moment: "Tuesday.", picture: "/tmp/a.png", possible: "Warm.", couldFail: "Cold." }], shownAt: 3, draft };
  tasks.set(CHILD, taskSchema.parse({ interview: { ask: "Show me what is possible", brainstorm: { rounds: [round] } } }));
  for (const on of [false, true]) {
    await chief.setAutomatic(on);
    assert.match((await call("visor_chief_tasks", { task: CHILD })).text, /"number":\s*1[\s\S]*"waitsOnUser":\s*true[\s\S]*"draft":\s*"Bread is warm\."/);
    for (const decision of ["answer", "approve"]) {
      const said = await call("visor_chief_decide", { goal: { fit: "none" }, task: CHILD, decision, words: "More of the tray", reason: "They like bread." });
      assert.equal(said.ok, false);
      assert.match(said.text, /comes from a brainstorm: what the user likes, and their yes/);
    }
  }
  tasks.set(CHILD, taskSchema.parse({ interview: { ask: "Show me what is possible", brainstorm: { rounds: [round], endedAt: 4 } } }));
  assert.match((await call("visor_chief_tasks", { task: CHILD })).text, /"waitsOnUser":\s*false/);
});

test("an intent written back again is a new item: the chief wakes for it again", async () => {
  const { sent, tasks, chief } = await setUp({ working: false });
  await chief.setAutomatic(true);
  tasks.set(CHILD, interviewing(true));
  assert.equal(await chief.wakeFor(CHILD), true);
  assert.equal(await chief.wakeFor(CHILD), false);
  // The session corrects the intent on the chief's steer: the same move text, a new statement.
  const rewritten = interviewing(true);
  tasks.set(CHILD, { ...rewritten, interview: { ...rewritten.interview!, statedAt: 1795460981438 } });
  assert.equal(await chief.wakeFor(CHILD), true);
  assert.equal(sent.length, 2);
});

test("a chief turn that ends with the item it was woken for still waiting brings that item to the user", async () => {
  const { call, tasks, chief, threads } = await setUp({ working: false, handlers: { intent_agree: async () => taskSchema.parse({}) } as unknown as ChiefDeps["handlers"] });
  await chief.setAutomatic(true);
  const rewritten = interviewing(true);
  tasks.set(CHILD, { ...rewritten, interview: { ...rewritten.interview!, statedAt: 1795460981438 } });
  assert.equal(await chief.wakeFor(CHILD), true);
  // A turn still running has not read the notice yet: nothing is brought.
  threads[CHIEF]!.status = "active";
  await chief.turnEnded("thread.idle");
  assert.deepEqual(await chief.brought(), []);
  threads[CHIEF]!.status = "idle";
  await chief.turnEnded("thread.idle");
  assert.deepEqual(
    (await chief.brought()).map((each) => [each.threadId, each.item, each.why]),
    [[CHILD, "move:Agree or correct the intent@1795460981438", LEFT_BY_CHIEF]],
  );
  // It is the user's now: the chief may not take it, and no second turn end brings it twice.
  assert.match((await call("visor_chief_decide", { goal: { fit: "none" }, task: CHILD, decision: "approve", reason: "It matches." })).text, /It is theirs/);
  await chief.turnEnded("thread.idle");
  assert.equal((await chief.brought()).length, 1);
});

test("an item the chief left while the plugin was down reaches the user at the plugin's start, with no schedule", async () => {
  const { tasks, chief, threads, reload } = await setUp({ working: false });
  await chief.setAutomatic(true);
  const rewritten = interviewing(true);
  tasks.set(CHILD, { ...rewritten, interview: { ...rewritten.interview!, statedAt: 1795460981438 } });
  assert.equal(await chief.wakeFor(CHILD), true);
  // The chief's turn ends while the plugin is down: no thread.idle reaches it, and nothing is brought.
  threads[CHIEF]!.status = "idle";
  assert.deepEqual(await chief.brought(), []);
  const again = await reload();
  await again.turnEnded("the plugin's start");
  assert.deepEqual(
    (await again.brought()).map((each) => [each.threadId, each.item, each.why]),
    [[CHILD, "move:Agree or correct the intent@1795460981438", LEFT_BY_CHIEF]],
  );
});

test("an ask the chief left reaches the user at its turn's end, also while the session works", async () => {
  const { tasks, chief, threads } = await setUp({ working: false });
  await chief.setAutomatic(true);
  tasks.set(CHILD, interviewing(true));
  assert.equal(await chief.wakeFor(CHILD), true);
  // The chief steers the session and its turn ends while the session works, with the intent undecided.
  threads[CHILD]!.status = "active";
  await tick();
  await chief.turnEnded("thread.idle");
  assert.deepEqual((await chief.brought()).map((each) => each.item), ["move:Agree or correct the intent@5"]);
});

/** A millisecond later: an item told in the very millisecond a turn ended counts as left by it. */
const tick = () => new Promise((resolve) => setTimeout(resolve, 2));
const REPORT = { kind: "built", version: 1, status: "waiting", body: { outcome: "o", changes: [{ text: "c" }], tryIt: ["t"], visible: false, checks: [{ command: "x", passed: true, saw: "y" }] } };
const reported = () => taskSchema.parse({ steps: [{ title: "Build it", owner: "claude", state: "done", proof: "seen" }], built: REPORT });
/** Each ask the chief takes under Automatic, by its item. */
const CHIEFS_ASKS: Record<string, () => Task> = {
  "question:q1": () => card(true),
  "move:Answer: Which format?@1": () => interviewing(false),
  "move:Agree or correct the intent@5": () => interviewing(true),
  "plan:2": () => planWaiting(),
  "built:1": () => reported(),
};

test("an ask the chief may take reaches it as it opens, while the session works on or its background agents run", async () => {
  for (const [item, ask] of Object.entries(CHIEFS_ASKS)) {
    for (const how of ["works", "background"]) {
      const { sent, tasks, chief, background, call } = await setUp({ working: how === "works" });
      await chief.setAutomatic(true);
      if (how === "background") background.set(CHILD, 1);
      tasks.set(CHILD, ask());
      await chief.wakeOnAsk(CHILD);
      assert.deepEqual(sent.map((each) => each.threadId), [CHIEF], `${item}, ${how}`);
      assert.deepEqual((await chief.state()).handed[CHILD], { item, state: "told" }, `${item}, ${how}`);
      // A later write of the task, and the session's rest, tell it no second time, and bring nothing it did not read yet.
      await chief.wakeOnAsk(CHILD);
      await chief.wakeFor(CHILD);
      assert.equal(sent.length, 1, `${item}, ${how}`);
      assert.deepEqual(await chief.brought(), [], `${item}, ${how}`);
      const read = (JSON.parse((await call("visor_chief_tasks", {})).text) as { tasks: { task: string; may: string; waits: string; onWhom: string }[] }).tasks.find((each) => each.task === CHILD);
      assert.deepEqual([read?.waits, read?.may, read?.onWhom], [item, "decide", "working"], `${item}, ${how}`);
    }
  }
});

test("a steer, a stopped landing and a user's ask wait for the session's rest, and with Automatic Off a plan wakes no chief", async () => {
  const { sent, tasks, chief, kv, threads } = await setUp();
  tasks.set(CHILD, planWaiting());
  await chief.wakeOnAsk(CHILD);
  assert.equal(sent.length, 0);
  await chief.setAutomatic(true);
  sent.length = 0;
  threads[CHILD]!.status = "idle";
  // The plugin keeps the move before it sends the session on: a write in between is no second stop.
  tasks.set(CHILD, taskSchema.parse({ steps: [{ title: "Build it", owner: "claude" }] }));
  kv.set(sentOnKey(CHILD), "Start step 1");
  await chief.wakeOnAsk(CHILD);
  tasks.set(CHILD, card(false));
  await chief.wakeOnAsk(CHILD);
  assert.equal(sent.length, 0);
});

test("an ask that opens while the chief works waits for it, and reaches it once its turn ends, the session still at work", async () => {
  const { sent, tasks, chief, threads } = await setUp();
  await chief.setAutomatic(true);
  threads[CHIEF]!.status = "active";
  tasks.set(CHILD, planWaiting());
  await chief.wakeOnAsk(CHILD);
  assert.deepEqual([(await chief.state()).handed[CHILD], sent.length], [{ item: "plan:2", state: "waits" }, 0]);
  threads[CHIEF]!.status = "idle";
  await tick();
  await chief.turnEnded("thread.idle");
  assert.deepEqual([(await chief.state()).handed[CHILD], sent.length], [{ item: "plan:2", state: "told" }, 1]);
  assert.deepEqual(await chief.brought(), []);
});

test("Automatic turned On while the chief works: what waits on it reads so at once, and reaches it once its turn ends", async () => {
  const { sent, tasks, chief, threads } = await setUp();
  tasks.set(CHILD, planWaiting());
  threads[CHIEF]!.status = "active";
  await chief.setAutomatic(true);
  assert.deepEqual([(await chief.state()).handed[CHILD], sent.length], [{ item: "plan:2", state: "waits" }, 0]);
  threads[CHIEF]!.status = "idle";
  await chief.turnEnded("thread.idle");
  assert.equal(sent.length, 1);
});

test("a wake that is not sent leaves the ask to the user, and the next write of the task tells the chief", async () => {
  const { sent, tasks, chief, onSend, broughtTo } = await setUp();
  await chief.setAutomatic(true);
  tasks.set(CHILD, planWaiting());
  onSend(async () => { throw new Error("bb is down"); });
  await assert.rejects(chief.wakeOnAsk(CHILD), /bb is down/);
  const state = await chief.state();
  assert.deepEqual(state.handed[CHILD], { item: "plan:2", state: "unsent" });
  // The session still works, which hides a plan of its own: this one is the user's now, and stays in view.
  const works = { working: true, pending: false };
  const task = { ...planWaiting(), work: false };
  const rowIn = (now: typeof state) => ({ thread: { id: CHILD, parentThreadId: CHIEF, hasPendingInteraction: false, status: "active" }, task, move: openMove(task, CHILD, works, now) });
  assert.equal(onYouItem(rowIn(state), state), "plan:2");
  assert.deepEqual(broughtTo, [CHILD], "the notifier looks at the task again");
  onSend(async () => undefined);
  await chief.wakeOnAsk(CHILD);
  assert.equal(sent.length, 1);
  const told = await chief.state();
  assert.equal(onYouItem(rowIn(told), told), null);
});

test("a chief turn that ended before the chief was told of an ask brings nothing: its next turn reads the notice", async () => {
  const { tasks, chief, threads, onSend } = await setUp();
  await chief.setAutomatic(true);
  tasks.set(CHILD, planWaiting());
  // The older turn's end is read while the notice is on its way.
  let ended: Promise<void> | undefined;
  onSend(async () => {
    ended ??= chief.turnEnded("thread.idle");
    await tick();
  });
  await chief.wakeOnAsk(CHILD);
  await ended;
  assert.deepEqual(await chief.brought(), []);
  threads[CHIEF]!.status = "idle";
  await tick();
  await chief.turnEnded("thread.idle");
  assert.deepEqual((await chief.brought()).map((each) => each.item), ["plan:2"]);
});

/** Let every step under way end, with the timers in the test's hands. */
const settle = async () => {
  for (let step = 0; step < 50; step += 1) await new Promise((resolve) => setImmediate(resolve));
};

test("an ask the chief left reaches the user though bb failed the read at its turn's end, with no other event", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000 });
  const { tasks, chief, threads } = await setUp();
  await chief.setAutomatic(true);
  tasks.set(CHILD, planWaiting());
  await chief.wakeOnAsk(CHILD);
  const child = threads[CHILD]!;
  Object.defineProperty(threads, CHILD, { configurable: true, get: () => { throw new Error("bb is down"); } });
  t.mock.timers.tick(1);
  await chief.turnEnded("thread.idle");
  // Still down at the second look: it looks again until bb answers.
  t.mock.timers.tick(LOOK_AGAIN_MS);
  await settle();
  assert.deepEqual(await chief.brought(), []);
  Object.defineProperty(threads, CHILD, { configurable: true, writable: true, value: child });
  t.mock.timers.tick(LOOK_AGAIN_MS);
  await settle();
  assert.deepEqual((await chief.brought()).map((each) => each.item), ["plan:2"]);
});

test("an ask that waited for a chief at work reaches it though bb fails a read at its turn's end or as the ask opens", async (t) => {
  for (const [name, failing, opensLate] of [["the task's read", CHILD, false], ["the chief's read", CHIEF, false], ["as it opens", CHIEF, true]] as const) {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000 });
    const { sent, tasks, chief, threads } = await setUp();
    await chief.setAutomatic(true);
    tasks.set(CHILD, planWaiting());
    threads[CHIEF]!.status = opensLate ? "idle" : "active";
    if (!opensLate) await chief.wakeOnAsk(CHILD);
    threads[CHIEF]!.status = "idle";
    const thread = threads[failing]!;
    Object.defineProperty(threads, failing, { configurable: true, get: () => { throw new Error("bb is down"); } });
    if (opensLate) await assert.rejects(chief.wakeOnAsk(CHILD), /bb is down/);
    else await chief.turnEnded("thread.idle");
    assert.equal(sent.length, 0, name);
    Object.defineProperty(threads, failing, { configurable: true, writable: true, value: thread });
    t.mock.timers.tick(LOOK_AGAIN_MS);
    await settle();
    assert.deepEqual([(await chief.state()).handed[CHILD], sent.length], [{ item: "plan:2", state: "told" }, 1], name);
    t.mock.timers.reset();
  }
});

test("an ask whose notice bb took only as the chief's turn on it ended reaches the user, and one the chief works on does not", async (t) => {
  for (const works of [false, true]) {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000 });
    const { tasks, chief, threads } = await setUp();
    await chief.setAutomatic(true);
    tasks.set(CHILD, planWaiting());
    await chief.wakeOnAsk(CHILD);
    // The turn ended a millisecond before the send returned.
    await chief.turnEnded("thread.idle", 999);
    assert.deepEqual(await chief.brought(), []);
    threads[CHIEF]!.status = works ? "active" : "idle";
    t.mock.timers.tick(LOOK_AGAIN_MS);
    await settle();
    assert.deepEqual((await chief.brought()).map((each) => each.item), works ? [] : ["plan:2"]);
    t.mock.timers.reset();
  }
});

/** A Go of the task's, which only the user presses. */
const GO_CARD = { id: "g1", question: "Run it?", options: [{ label: "Go", effect: "Runs." }, { label: "No", effect: "Not." }], status: "waiting", askedAt: 1, command: "sleep 9" };

test("an ask behind a Go reaches the chief, and the Go stays the user's", async () => {
  for (const [item, ask] of Object.entries(CHIEFS_ASKS)) {
    const { sent, tasks, chief, call } = await setUp();
    await chief.setAutomatic(true);
    const both: Task = { ...ask(), decisions: [...taskSchema.parse({ decisions: [GO_CARD] }).decisions, ...ask().decisions] };
    tasks.set(CHILD, both);
    await chief.wakeOnAsk(CHILD);
    const state = await chief.state();
    assert.deepEqual([state.handed[CHILD], sent.length], [{ item, state: "told" }, 1], item);
    const queued = (now: typeof state) => {
      const task = { ...both, work: false };
      const row = { thread: { id: CHILD, parentThreadId: CHIEF, hasPendingInteraction: false, status: "active" }, task, move: openMove(task, CHILD, { working: true, pending: false }, now) };
      return queueOf([row], now).map((each) => each.item.key).sort();
    };
    assert.deepEqual(queued(state), ["question:g1"], item);
    // Brought, or not sent, it stands in On you beside the Go, the session still at work.
    assert.deepEqual(queued({ ...state, handed: { [CHILD]: { item, state: "unsent" } } }), [item, "question:g1"].sort(), item);
    assert.equal(JSON.parse((await call("visor_chief_tasks", { task: CHILD })).text).may, "decide", item);
  }
});

test("with Automatic Off, a report that is the user's wakes the chief behind a Go too, and a Go alone wakes nobody", async () => {
  const { sent, tasks, chief } = await setUp({ working: false });
  tasks.set(CHILD, taskSchema.parse({ decisions: [GO_CARD] }));
  assert.equal(await chief.wakeFor(CHILD), false);
  tasks.set(CHILD, taskSchema.parse({ ...reported(), decisions: [GO_CARD] }));
  assert.equal(await chief.wakeFor(CHILD), true);
  assert.match(sent[0]!.text, /a Built report that is the user's/);
});

test("a second wake for a steer that bb does not take brings the steer to the user", async () => {
  const { tasks, chief, kv, onSend } = await setUp({ working: false });
  await chief.setAutomatic(true);
  tasks.set(CHILD, taskSchema.parse({ steps: [{ title: "Build it", owner: "claude" }] }));
  kv.set(sentOnKey(CHILD), "Start step 1");
  assert.equal(await chief.wakeFor(CHILD), true);
  onSend(async () => { throw new Error("bb is down"); });
  await tick();
  await chief.turnEnded("thread.idle");
  assert.deepEqual((await chief.brought()).map((each) => each.item), ["move:Start step 1"]);
});

test("a slow read of GitHub for one task holds up no other task's wake", async () => {
  const { sent, tasks, chief, kv, threads, holdRefresh } = await setUp({ working: false });
  await chief.setAutomatic(true);
  const task = taskSchema.parse({ steps: [{ title: "Build it", owner: "claude", state: "done", proof: "seen" }], opened: [{ repo: "api", url: "https://github.com/acme/api/pull/1", number: 1, title: "t", state: "open", checks: "failing", head: "abc", failedRun: "7" }] });
  tasks.set(CHILD, task);
  kv.set(sentOnKey(CHILD), sentKeyOf(moveOf(task, { working: false, pending: false })));
  const release = holdRefresh();
  const slow = chief.wakeFor(CHILD);
  tasks.set("thr_other", planWaiting());
  threads.thr_other = { status: "active", parentThreadId: CHIEF, archivedAt: null };
  await chief.wakeOnAsk("thr_other");
  const { handed } = await chief.state();
  release();
  await slow;
  assert.deepEqual(handed.thr_other, { item: "plan:2", state: "told" });
  assert.ok(sent.length > 0);
});

test("the open tasks are read a few at a time as the user turns Automatic on", async () => {
  const { tasks, chief, kv, threads, holdRefresh, refreshed } = await setUp({ working: false });
  const ids = Array.from({ length: AT_ONCE * 2 }, (_, index) => `thr_many${index}`);
  for (const id of ids) {
    const task = taskSchema.parse({ steps: [{ title: "Build it", owner: "claude", state: "done", proof: "seen" }], opened: [{ repo: "api", url: "https://github.com/acme/api/pull/1", number: 1, title: "t", state: "open", checks: "failing", head: "abc", failedRun: "7" }] });
    tasks.set(id, task);
    threads[id] = { status: "idle", parentThreadId: CHIEF, archivedAt: null };
    kv.set(sentOnKey(id), sentKeyOf(moveOf(task, { working: false, pending: false })));
  }
  const release = holdRefresh();
  const turned = chief.setAutomatic(true);
  await until(() => refreshed.length, (count) => count >= AT_ONCE, "the first reads begin");
  await tick();
  const atOnce = refreshed.length;
  release();
  await turned;
  assert.equal(atOnce, AT_ONCE);
  assert.deepEqual([...new Set(refreshed)].sort(), [...ids].sort());
});

/** A child whose stop on a pull request is read from GitHub before the wake, so a test can hold the wake of On there. */
async function wakeHeld() {
  const set = await setUp({ working: false });
  const task = taskSchema.parse({ steps: [{ title: "Build it", owner: "claude", state: "done", proof: "seen" }], opened: [{ repo: "api", url: "https://github.com/acme/api/pull/1", number: 1, title: "t", state: "open", checks: "failing", head: "abc", failedRun: "7" }] });
  set.tasks.set(CHILD, task);
  set.kv.set(sentOnKey(CHILD), sentKeyOf(moveOf(task, { working: false, pending: false })));
  const release = set.holdRefresh();
  const press = (on: boolean) => set.chief.handlers.chief_automatic({ on });
  const reading = () => until(() => set.refreshed.length, (count) => count > 0, "the wake of On reads GitHub");
  return { ...set, release, press, reading };
}

test("the switch answers while its wake still runs, and the wake gives the chief what waits once it ends", async () => {
  const { sent, chief, release, press, reading } = await wakeHeld();
  assert.deepEqual(await press(true), { ok: true });
  await reading();
  assert.equal((await chief.state()).automatic, true);
  assert.equal(sent.length, 0);
  release();
  await until(() => sent.length, (count) => count === 1, "the notice of On");
  assert.equal(sent[0]?.threadId, CHIEF);
});

test("Off pressed while the wake of On still reads gives the chief no task", async () => {
  const { sent, chief, release, reading } = await wakeHeld();
  const on = chief.setAutomatic(true);
  await reading();
  await chief.setAutomatic(false);
  release();
  await on;
  assert.equal(sent.length, 0);
  assert.equal((await chief.state()).handed[CHILD], undefined);
});

test("Off pressed right before the notice of On leaves sends none, and what it named is the user's", async () => {
  const { sent, tasks, chief, onKeep, broughtTo } = await setUp({ working: false });
  tasks.set(CHILD, planWaiting());
  let off: Promise<void> | null = null;
  onKeep(async (key) => {
    if (!key.includes(CHILD) || off) return;
    off = chief.setAutomatic(false);
    await off;
  });
  await chief.setAutomatic(true);
  assert.ok(off, "Off was pressed once the task was on its way to the chief");
  assert.equal(sent.length, 0);
  assert.deepEqual(broughtTo, [CHILD]);
  assert.equal((await chief.state()).handed[CHILD]?.state, "unsent");
});

test("On pressed again while its first wake still runs gives the chief what waits once", async () => {
  const { sent, chief, release, reading } = await wakeHeld();
  const first = chief.setAutomatic(true);
  await reading();
  const off = chief.setAutomatic(false);
  const again = chief.setAutomatic(true);
  release();
  await Promise.all([first, off, again]);
  assert.equal(sent.length, 1);
});

/** Three children at work under a cap of 1, with the first pause of the cap held before its hold is written, or on its way to its session. */
async function capHeld(at: "write" | "message") {
  const set = await setUp();
  for (const id of [CHILD, "thr_second", "thr_third"]) {
    set.tasks.set(id, taskSchema.parse({ steps: [{ title: "Build it", owner: "claude" }] }));
    set.threads[id] = { status: "active", parentThreadId: CHIEF, archivedAt: null };
  }
  set.setCap(1);
  let release = () => {};
  const onItsWay = new Promise<void>((resolve) => (release = resolve));
  let pausing = 0;
  const holdIt = async () => {
    pausing += 1;
    await onItsWay;
  };
  if (at === "write") set.onWrite(holdIt);
  else set.onSend((threadId) => (threadId === CHIEF ? Promise.resolve() : holdIt()));
  const on = set.chief.setAutomatic(true);
  await until(() => pausing, (count) => count > 0, "the cap pauses the first one");
  const holds = () => [...set.tasks.values()].flatMap((task) => (task.hold ? [task.hold.resumes] : []));
  return { ...set, release, on, holds };
}

test("Off pressed while the cap of On still pauses stops it, and the hold it took is the user's", async () => {
  for (const at of ["write", "message"] as const) {
    const { chief, release, on, holds } = await capHeld(at);
    const off = chief.setAutomatic(false);
    // Off hands the holds over by now, were it not to wait for the cap.
    await new Promise((resolve) => setTimeout(resolve, 50));
    release();
    await Promise.all([on, off]);
    assert.deepEqual([at, ...holds()], [at, "user"]);
  }
});

test("On pressed again before Off handed the holds over keeps them the chief's, so the cap still resumes them", async () => {
  const { chief, release, on, holds } = await capHeld("message");
  const off = chief.setAutomatic(false);
  const again = chief.setAutomatic(true);
  release();
  await Promise.all([on, off, again]);
  assert.deepEqual(holds(), ["chief", "chief"]);
});

test("Off pressed while the cap resumes tasks stops it, and what it still holds is the user's", async () => {
  const { chief, setCap, onSend, release, on, holds } = await capHeld("message");
  release();
  await on;
  assert.deepEqual(holds(), ["chief", "chief"]);
  setCap(0);
  let resume = () => {};
  const resuming = new Promise<void>((resolve) => (resume = resolve));
  let begun = 0;
  onSend(async (threadId) => {
    if (threadId === CHIEF) return;
    begun += 1;
    await resuming;
  });
  const again = chief.setAutomatic(true);
  await until(() => begun, (count) => count > 0, "the cap resumes the first one");
  const off = chief.setAutomatic(false);
  resume();
  await Promise.all([again, off]);
  assert.deepEqual([begun, ...holds()], [1, "user"]);
});

test("Off pressed after On took a report back from the user brings it to them again, with the chief's guess", async () => {
  const { call, sent, tasks, chief, onKeep } = await setUp({ working: false });
  tasks.set(CHILD, taskSchema.parse({
    steps: [{ title: "Build it", owner: "claude", state: "done", proof: "seen" }],
    built: { kind: "built", version: 1, status: "waiting", body: { outcome: "o", changes: [{ text: "c" }], tryIt: ["t"], visible: false, checks: [{ command: "x", passed: true, saw: "y" }] } },
  }));
  // The chief was told of the report under Off, then brought it.
  assert.equal(await chief.wakeFor(CHILD), true);
  assert.equal((await call("visor_chief_bring", { task: CHILD, why: "The report waits on the user.", guess: "Accept" })).ok, true);
  const [before] = await chief.brought();
  const wakes = sent.length;
  await new Promise((resolve) => setTimeout(resolve, 5));
  let off: Promise<void> | null = null;
  onKeep(async (key) => {
    if (key !== "brought" || off) return;
    off = chief.setAutomatic(false);
    await off;
  });
  await chief.setAutomatic(true);
  assert.ok(off, "Off was pressed as On took the report back");
  assert.equal(sent.length, wakes);
  assert.deepEqual(await chief.brought(), [before]);
});

test("Off pressed right before a turn's end hands the chief a task sends no notice", async () => {
  const { sent, tasks, chief, onKeep } = await setUp({ working: false });
  await chief.setAutomatic(true);
  tasks.set(CHILD, planWaiting());
  let off: Promise<void> | null = null;
  onKeep(async (key) => {
    if (!key.includes(CHILD) || off) return;
    off = chief.setAutomatic(false);
    await off;
  });
  await chief.turnEnded("thread.idle");
  assert.ok(off, "Off was pressed once the task was on its way to the chief");
  assert.equal(sent.length, 0);
});

test("Off pressed right before a notice leaves tells the chief a little later of the session that rests for its word", async (t) => {
  t.after(() => mock.timers.reset());
  const { sent, tasks, chief, threads, onKeep } = await setUp({ working: false });
  await chief.setAutomatic(true);
  tasks.set(CHILD, planWaiting());
  tasks.set("thr_rests", taskSchema.parse({ steps: [{ title: "Build it", owner: "claude", state: "doing" }], rest: { on: "chief", needs: "A steer", why: "It waits for the chief's word.", by: "session", at: 6, move: "Go on with step 1" } }));
  threads.thr_rests = { status: "idle", parentThreadId: CHIEF, archivedAt: null };
  mock.timers.enable({ apis: ["setTimeout"] });
  let off: Promise<void> | null = null;
  onKeep(async (key) => {
    if (!key.includes(CHILD) || off) return;
    off = chief.setAutomatic(false);
    await off;
  });
  await chief.turnEnded("thread.idle");
  assert.equal(sent.length, 0);
  mock.timers.tick(LOOK_AGAIN_MS);
  for (let turn = 0; turn < 300; turn += 1) await new Promise((resolve) => setImmediate(resolve));
  assert.equal(sent.length, 1);
  assert.match(sent[0]!.text, /thr_rests[^]*its session rests until you answer it/);
  assert.doesNotMatch(sent[0]!.text, /thr_child/);
});

test("a wake of On that fails once Off was pressed tells the user nothing of a switch that is Off", async () => {
  const { tasks, chief, onSend, faults, pushed } = await setUp({ working: false });
  tasks.set(CHILD, planWaiting());
  let fail = () => {};
  const failing = new Promise<never>((_, reject) => (fail = () => reject(new Error("bb is busy"))));
  failing.catch(() => undefined);
  let begun = false;
  onSend(() => ((begun = true), failing));
  await chief.handlers.chief_automatic({ on: true });
  await until(() => begun, Boolean, "the notice of On is on its way");
  await chief.handlers.chief_automatic({ on: false });
  fail();
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.deepEqual([pushed, faults], [[], []]);
});

test("a wake of On that fails is told to the log, the chief and the phone, and the cap still holds", async () => {
  const { tasks, chief, threads, sent, onSend, setCap, faults, pushed } = await setUp();
  tasks.set(CHILD, taskSchema.parse({ steps: [{ title: "Build it", owner: "claude" }] }));
  tasks.set("thr_plan", planWaiting());
  threads.thr_plan = { status: "active", parentThreadId: CHIEF, archivedAt: null };
  setCap(1);
  let failed = false;
  onSend(async (threadId) => {
    if (threadId !== CHIEF || failed) return;
    failed = true;
    throw new Error("bb is busy");
  });
  assert.deepEqual(await chief.handlers.chief_automatic({ on: true }), { ok: true });
  await until(() => pushed, (all) => all.length > 0, "the push that names the failed wake");
  assert.match(pushed[0]!, /Automatic is On, but the plugin did not finish giving the chief what already waits on your tasks: bb is busy/);
  assert.deepEqual(faults, pushed);
  assert.ok(sent.some(({ threadId, text }) => threadId === CHIEF && text.includes(FAULT_TITLE)));
  assert.equal([...tasks.values()].filter((task) => task.hold).length, 1);
});

test("at the chief's turn end, a stop on a pull request is read from GitHub before the chief is woken for it", async () => {
  const { sent, tasks, chief, kv, github, refreshed } = await setUp({ working: false });
  const url = "https://github.com/acme/api/pull/1";
  const task = taskSchema.parse({ steps: [{ title: "Build it", owner: "claude", state: "done", proof: "seen" }], opened: [{ repo: "api", url, number: 1, title: "t", state: "open", checks: "failing", head: "abc", failedRun: "7" }] });
  tasks.set(CHILD, task);
  kv.set(sentOnKey(CHILD), sentKeyOf(moveOf(task, { working: false, pending: false })));
  github.set(url, { checks: "passing", failedRun: null });
  await chief.turnEnded("thread.idle");
  assert.deepEqual([refreshed, sent.length], [[CHILD], 0]);
});

test("a hold takes an ask back from the chief, and the hold's end hands it over anew", async () => {
  const { sent, tasks, chief } = await setUp();
  await chief.setAutomatic(true);
  tasks.set(CHILD, planWaiting());
  await chief.wakeOnAsk(CHILD);
  tasks.set(CHILD, { ...planWaiting(), hold: { how: "paused", by: "user", why: "x", at: 1, resumes: "user", quote: null } });
  await chief.wakeOnAsk(CHILD);
  assert.equal((await chief.state()).handed[CHILD], undefined);
  tasks.set(CHILD, planWaiting());
  await chief.wakeOnAsk(CHILD);
  assert.deepEqual([(await chief.state()).handed[CHILD], sent.length], [{ item: "plan:2", state: "told" }, 2]);
});

test("a wake kept in an older shape reads as none, so an item that waits on nobody reaches the chief at the plugin's start", async () => {
  const { sent, tasks, chief, kv } = await setUp();
  await chief.setAutomatic(true);
  tasks.set(CHILD, planWaiting());
  kv.set("woke:thr_child", "plan:2:automatic");
  await chief.turnEnded("the plugin's start");
  assert.deepEqual([(await chief.state()).handed[CHILD], sent.length], [{ item: "plan:2", state: "told" }, 1]);
});

test("a task whose left item cannot be brought stops neither the others nor the wake for what came since", async () => {
  const { sent, tasks, chief, threads } = await setUp({ working: false });
  await chief.setAutomatic(true);
  tasks.set("thr_gone", planWaiting());
  threads.thr_gone = { status: "idle", parentThreadId: CHIEF, archivedAt: null };
  await chief.wakeOnAsk("thr_gone");
  tasks.set(CHILD, planWaiting());
  await chief.wakeOnAsk(CHILD);
  // bb fails its read of the first task alone.
  Object.defineProperty(threads, "thr_gone", { get: () => { throw new Error("bb is down"); } });
  tasks.set(STRANGER, planWaiting());
  threads[STRANGER]!.parentThreadId = CHIEF;
  await tick();
  await chief.turnEnded("thread.idle");
  assert.deepEqual((await chief.brought()).map((each) => each.threadId), [CHILD]);
  assert.match(sent.at(-1)?.text ?? "", /thr_stranger/);
});

test("a question, an intent, a plan or a report its session wrote again after the chief read the task is refused until the chief reads it", async () => {
  const done = async () => taskSchema.parse({});
  const handlers = { intent_answer: done, intent_agree: done, plan_decide: done, built_decide: done } as unknown as ChiefDeps["handlers"];
  const asked = interviewing(false);
  const stated = interviewing(true);
  const rewritten: [string, Task, Task, object][] = [
    ["the interview's question", asked, { ...asked, interview: { ...asked.interview!, branches: [{ ...asked.interview!.branches[0]!, question: "Which file format?", at: 9 }] } }, { branch: "format" }],
    ["the intent", stated, { ...stated, interview: { ...stated.interview!, statedAt: 9 } }, { decision: "approve" }],
    ["the plan", planWaiting(), { ...planWaiting(), plan: { ...planWaiting().plan!, version: 9 } }, { decision: "approve" }],
    ["the report", reported(), { ...reported(), built: { ...reported().built!, version: 9 } }, { decision: "approve" }],
  ];
  for (const [name, first, second, act] of rewritten) {
    const { call, tasks, chief, reload } = await setUp({ handlers });
    await chief.setAutomatic(true);
    const decide = () => call("visor_chief_decide", { goal: { fit: "none" }, task: CHILD, reason: "It serves the intent.", ...act });
    tasks.set(CHILD, first);
    await call("visor_chief_tasks", { task: CHILD });
    tasks.set(CHILD, second);
    assert.match((await decide()).text, /the session wrote it again since/, name);
    await call("visor_chief_tasks", { task: CHILD });
    const read = await decide();
    assert.equal(read.ok, true, `${name}: ${read.text}`);
    // The plugin loads again: what the chief read before is gone with it, so it reads the task once more.
    tasks.set(CHILD, second);
    await reload();
    assert.match((await decide()).text, /You did not read this version/, name);
  }
});

test("a chief turn that fails with the woken item waiting brings it to the user too", async () => {
  const { tasks, chief, threads } = await setUp({ working: false });
  await chief.setAutomatic(true);
  tasks.set(CHILD, interviewing(true));
  assert.equal(await chief.wakeFor(CHILD), true);
  threads[CHIEF]!.status = "error";
  await chief.turnEnded("thread.idle");
  assert.deepEqual((await chief.brought()).map((each) => each.item), ["move:Agree or correct the intent@5"]);
});

test("a chief turn that ends with nothing woken, or with the woken item decided, brings nothing", async () => {
  const { sent, tasks, chief } = await setUp({ working: false });
  await chief.setAutomatic(true);
  tasks.set(CHILD, interviewing(true));
  await chief.turnEnded("thread.idle");
  assert.deepEqual(await chief.brought(), []);
  // The item came to wait while the chief worked: its turn's end wakes it for it.
  assert.deepEqual(sent.map((each) => each.text.split("\n")[0]), ["**These wait on tasks now**"]);
  // The chief agreed the intent: the task moved on, and its item is another.
  tasks.set(CHILD, taskSchema.parse({ steps: [{ title: "Build it", owner: "claude" }] }));
  await chief.turnEnded("thread.idle");
  assert.deepEqual(await chief.brought(), []);
});

// The chief answers the interview's branches one after another in one turn, and each branch the
// session rests on while that turn runs queues a notice that starts a later turn for a branch already answered.
const BRANCHES = ["unknown-sender", "no-open-task", "in-task"];
const interviewAt = (answered: number, stated: boolean) =>
  taskSchema.parse({
    interview: {
      ask: "Route the user's messages",
      branches: BRANCHES.map((id, at) => ({
        id,
        title: id,
        question: `What happens on ${id}?`,
        why: "It sets the route.",
        take: "Drop it.",
        state: at < answered ? "answered" : "open",
        answer: at < answered ? "Drop it." : null,
        at: 1,
        takeAt: 1,
      })),
      understanding: stated ? { purpose: "Route each message.", done: ["Each message reaches its task."] } : null,
      statedAt: stated ? 5 : null,
      changedAt: 2,
    },
  });

test("a chief that answers several branches of one task in one turn is woken after it only for what still waits", async () => {
  let answered = 0;
  const handlers = {
    intent_answer: async () => (answered += 1, tasks.set(CHILD, interviewAt(answered, false)), interviewAt(answered, false)),
  } as unknown as ChiefDeps["handlers"];
  const { call, sent, tasks, chief, threads } = await setUp({ working: false, handlers });
  await chief.setAutomatic(true);
  tasks.set(CHILD, interviewAt(0, false));
  assert.equal(await chief.wakeFor(CHILD), true);
  const first = sent.length;
  // The chief's turn runs: it answers each branch, and the session rests on the next one meanwhile.
  threads[CHIEF]!.status = "active";
  for (const branch of BRANCHES) {
    await call("visor_chief_tasks", { task: CHILD });
    assert.equal((await call("visor_chief_decide", { goal: { fit: "none" }, task: CHILD, branch, reason: "The record drops it." })).ok, true);
    await chief.wakeFor(CHILD);
  }
  // The session wrote the intent back and rested on it before the chief's turn ended.
  tasks.set(CHILD, interviewAt(BRANCHES.length, true));
  await chief.wakeFor(CHILD);
  threads[CHIEF]!.status = "idle";
  await chief.turnEnded("thread.idle");
  const later = sent.slice(first).filter((each) => each.threadId === CHIEF).map((each) => each.text);
  for (const branch of BRANCHES) assert.ok(!later.some((text) => text.includes(branch)), `a notice for the answered branch ${branch}: ${later.join(" | ")}`);
  assert.equal(later.length, 1, later.join(" | "));
  assert.match(later[0] ?? "", /`thr_child`: a move you take in the user's place under their Automatic switch/);
  assert.deepEqual(await chief.brought(), []);
});

test("a notice held while the chief worked reaches it once after the plugin reloads, and only once", async () => {
  const { sent, tasks, chief, threads, reload } = await setUp({ working: false });
  await chief.setAutomatic(true);
  threads[CHIEF]!.status = "active";
  tasks.set(CHILD, interviewing(true));
  assert.equal(await chief.wakeFor(CHILD), false);
  // The chief's turn ends while the plugin is down: no thread.idle reaches it.
  threads[CHIEF]!.status = "idle";
  assert.equal(sent.length, 0);
  const again = await reload();
  await again.turnEnded("the plugin's start");
  assert.deepEqual(sent.map((each) => [each.threadId, each.text.split("\n")[0]]), [[CHIEF, "**These wait on tasks now**"]]);
  await again.turnEnded("the plugin's start");
  assert.equal(sent.length, 1);
});

const chiefRecord = (kind: string, question: string, choice: string, item: string | null = null) =>
  recordSchema.parse({ id: "r1", at: 1, threadId: CHILD, kind, question, choice, item, by: "chief", reason: "From the intent." });

test("Take it back reopens a question, a plan, a report, an interview answer and an agreed intent; a landing stays", () => {
  const question = { ...card(true), decisions: card(true).decisions.map((each) => ({ ...each, status: "answered" as const, answeredBy: "chief" as const, choice: 0 })) };
  assert.equal(reopen(question, chiefRecord("question", "Which copy?", "A")).task?.decisions[0]?.status, "waiting");
  const plan = { ...planWaiting(), plan: { ...planWaiting().plan, status: "approved", by: "chief" } } as unknown as Task;
  assert.deepEqual([reopen(plan, chiefRecord("plan", "Plan v2: x", "Approved", "plan:2")).task?.plan?.status, reopen(plan, chiefRecord("plan", "Plan v2: x", "Approved", "plan:2")).task?.plan?.by], ["waiting", "user"]);
  // A newer plan than the one the chief decided is not reopened by taking the older back.
  assert.equal(reopen(plan, chiefRecord("plan", "Plan v1: x", "Sent back", "plan:1")).task, null);
  const accepted = { ...taskSchema.parse({}), built: { kind: "built", version: 1, status: "approved", by: "chief" } } as unknown as Task;
  assert.equal(reopen(accepted, chiefRecord("built", "Built v1: x", "Accepted", "built:1")).task?.built?.status, "waiting");
  const landed = { ...accepted, land: { state: "landed", tries: 1, detail: null, commits: [], at: 1 } } as unknown as Task;
  assert.match(reopen(landed, chiefRecord("built", "Built v1: x", "Accepted", "built:1")).refusal ?? "", /cannot take a landing back/);
  const agreed = interviewing(true);
  const withYes = { ...agreed, interview: { ...agreed.interview!, agreed: { quote: AGREED_BY_CHIEF, at: 9 } } };
  assert.equal(reopen(withYes, chiefRecord("intent", "The intent: Export the entries as CSV.", "Agreed", "intent")).task?.interview?.agreed, null);
  const byChief = { ...withYes, interview: { ...withYes.interview!, branches: withYes.interview!.branches.map((each) => ({ ...each, answeredBy: "chief" as const })) } };
  const answer = reopen(byChief, chiefRecord("intent", "Which format?", "CSV.", "branch:format")).task?.interview;
  assert.deepEqual([answer?.branches[0]?.state, answer?.agreed], ["open", null]);
  // An answer the user gave since is theirs: taking the chief's back leaves it.
  assert.equal(reopen(withYes, chiefRecord("intent", "Which format?", "CSV.", "branch:format")).task, null);
  // A plan the user approved is not the chief's to give back.
  const yours = { ...plan, plan: { ...plan.plan!, by: "user" } } as Task;
  assert.equal(reopen(yours, chiefRecord("plan", "Plan v2: x", "Approved", "plan:2")).task, null);
});

test("a decision the user took back is brought to them, and the chief may not take it again, Automatic or not", async () => {
  const kept = [chiefRecord("plan", "Plan v2: x", "Approved", "plan:2")];
  const handlers = { plan_decide: async () => taskSchema.parse({}) } as unknown as ChiefDeps["handlers"];
  const { call, tasks, chief, sent } = await setUp({ working: false, handlers, kept });
  await chief.setAutomatic(true);
  tasks.set(CHILD, { ...planWaiting(), plan: { ...planWaiting().plan, status: "approved", by: "chief" } } as unknown as Task);
  await chief.overrule("r1");
  assert.equal(tasks.get(CHILD)?.plan?.status, "waiting");
  assert.equal(kept[0]?.overruled, true);
  assert.match(sent.at(-1)?.text ?? "", /I take back the chief's decision: Plan v2[\s\S]*waits on me again in the Build stage/);
  assert.deepEqual((await chief.brought()).map((each) => [each.threadId, each.item]), [[CHILD, "plan:2"]]);
  const again = await call("visor_chief_decide", { goal: { fit: "none" }, task: CHILD, decision: "approve", reason: "Still matches." });
  assert.equal(again.ok, false);
  assert.match(again.text, /It is theirs/);
  assert.equal(await chief.wakeFor(CHILD), false);
});

test("what the user took back before its words changed is still theirs", () => {
  assert.equal(broughtSchema.parse({ threadId: CHILD, item: "plan:2", why: "You took back the chief's decision", at: 1 }).why, TAKEN_BACK);
});

test("the page calls a session steered as the list does: what the chief brought of the task before does not count", () => {
  const chiefOn = { threadId: "thr_chief", asks: [], carry: [], crunch: [], automatic: true, sent: { [CHILD]: "Start step 3" }, handed: { [CHILD]: { item: "move:Go on with step 3", state: "told" as const } } };
  const brought = (item: string) => [broughtSchema.parse({ threadId: CHILD, item, why: "Unsure.", at: 1 })];
  const child = { id: CHILD, parentThreadId: "thr_chief" };
  assert.equal(sentFor(child, { ...chiefOn, brought: brought("question:q1") }), null);
  assert.equal(sentFor(child, { ...chiefOn, brought: brought("move:Go on with step 3") }), "Start step 3");
  // A stop the chief was not told of is the user's.
  assert.equal(sentFor(child, { ...chiefOn, handed: {}, brought: [] }), "Start step 3");
  // Nor one whose notice bb did not take.
  assert.equal(sentFor(child, { ...chiefOn, handed: { [CHILD]: { item: "move:Start step 3", state: "unsent" } }, brought: [] }), "Start step 3");
});

test("On reaches only the chief's own children: another task's plan stays the user's", async () => {
  const handlers = { plan_decide: async () => taskSchema.parse({}) } as unknown as ChiefDeps["handlers"];
  const { call, tasks, chief } = await setUp({ working: false, handlers });
  await chief.setAutomatic(true);
  tasks.set(STRANGER, planWaiting());
  const result = await call("visor_chief_decide", { goal: { fit: "none" }, task: STRANGER, decision: "approve", reason: "It serves the intent." });
  assert.equal(result.ok, false);
  assert.match(result.text, /not your child/);
});

test("Off, a question the chief brought may still be answered from the user's own earlier decision", async () => {
  const kept = [recordSchema.parse({ id: "p1", at: 1, threadId: "thr_other", kind: "question", question: "Which copy?", choice: "A", by: "user" })];
  const { call, tasks, chief } = await setUp({ working: false, kept });
  tasks.set(CHILD, card(true));
  assert.equal((await call("visor_chief_bring", { task: CHILD, why: "Unsure at first." })).ok, true);
  const answered = await call("visor_chief_decide", { goal: { fit: "none" }, task: CHILD, question: "q1", choice: 0, precedent: "p1", reason: "Same question." });
  assert.equal(answered.ok, true, answered.text);
  assert.equal((await chief.brought()).length, 1);
});

test("Take it back marks the item it reopened, not the first that waits, and refuses a task that moved on", async () => {
  const two = taskSchema.parse({
    steps: [{ title: "Build it", owner: "claude" }],
    decisions: [
      { id: "q1", question: "Which copy?", options: [{ label: "A", effect: "a" }, { label: "B", effect: "b" }], reversible: true, status: "waiting", askedAt: 1 },
      { id: "q2", question: "Which colour?", options: [{ label: "Red", effect: "a" }, { label: "Blue", effect: "b" }], reversible: true, status: "answered", answeredBy: "chief", choice: 0, askedAt: 1 },
    ],
  });
  const kept = [recordSchema.parse({ id: "r2", at: 1, threadId: CHILD, kind: "question", question: "Which colour?", choice: "Red", item: "question:q2", by: "chief" })];
  const { call, tasks, chief } = await setUp({ working: false, kept });
  await chief.setAutomatic(true);
  tasks.set(CHILD, two);
  await chief.overrule("r2");
  assert.deepEqual((await chief.brought()).map((each) => each.item), ["question:q2"]);
  // q1 is still the chief's to answer; q2 is the user's for good.
  assert.equal((await call("visor_chief_decide", { goal: { fit: "none" }, task: CHILD, question: "q2", choice: 1, reason: "Any." })).ok, false);
  assert.equal((await call("visor_chief_decide", { goal: { fit: "none" }, task: CHILD, question: "q1", choice: 0, reason: "Short copy." })).ok, true);
  // Nothing waits there to take back once it moved on: the press says so, and the record stands.
  kept.push(recordSchema.parse({ id: "r3", at: 2, threadId: CHILD, kind: "plan", question: "Plan v1: x", choice: "Approved", item: "plan:1", by: "chief" }));
  await assert.rejects(chief.overrule("r3"), /moved on/);
  assert.equal(kept[1]?.overruled, false);
});

test("Take it back on the chief's interview answer or its yes brings that move to the user, and the chief may not take it again", async () => {
  const answered = interviewing(true);
  const byChief = {
    ...answered,
    interview: { ...answered.interview!, agreed: { quote: AGREED_BY_CHIEF, at: 9 }, branches: answered.interview!.branches.map((each) => ({ ...each, answeredBy: "chief" as const })) },
  };
  const yes = recordSchema.parse({ id: "y1", at: 1, threadId: CHILD, kind: "intent", question: "The intent: Export the entries as CSV.", choice: "Agreed", item: "intent", by: "chief" });
  const answer = recordSchema.parse({ id: "a1", at: 2, threadId: CHILD, kind: "intent", question: "Which format?", choice: "CSV.", item: "branch:format", by: "chief" });
  const handlers = { intent_answer: async () => taskSchema.parse({}), intent_agree: async () => taskSchema.parse({}) } as unknown as ChiefDeps["handlers"];
  const { call, tasks, chief } = await setUp({ working: false, kept: [yes, answer], handlers });
  await chief.setAutomatic(true);
  tasks.set(CHILD, byChief);
  await chief.overrule("y1");
  assert.deepEqual((await chief.brought()).map((each) => each.item), ["move:Agree or correct the intent@5"]);
  const agreeAgain = await call("visor_chief_decide", { goal: { fit: "none" }, task: CHILD, decision: "approve", reason: "Still matches." });
  assert.match(agreeAgain.text, /It is theirs/);
  await chief.overrule("a1");
  assert.ok((await chief.brought()).some((each) => each.item === "move:Answer: Which format?@1"));
  const answerAgain = await call("visor_chief_decide", { goal: { fit: "none" }, task: CHILD, branch: "format", reason: "CSV again." });
  assert.match(answerAgain.text, /It is theirs/);
});

test("under Automatic the chief's list offers another task's plan only to bring", async () => {
  const { call, tasks, chief } = await setUp({ working: false });
  await chief.setAutomatic(true);
  tasks.set(STRANGER, planWaiting());
  const listed = JSON.parse((await call("visor_chief_tasks", {})).text) as { tasks: { task: string; may: string | null }[] };
  assert.equal(listed.tasks.find((each) => each.task === STRANGER)?.may, "bring");
});

test("a task whose read fails is named as an error, and only a thread gone from bb reads as no task", async () => {
  const { call, tasks } = await setUp({ working: false });
  // thr_gone is in the index, but bb no longer holds its thread.
  tasks.set("thr_gone", taskSchema.parse({ intent: "Gone" }));
  const read = tasks.get.bind(tasks);
  tasks.get = (threadId: string) => {
    if (threadId === CHILD) throw new Error("the store is down");
    return read(threadId);
  };
  const listed = JSON.parse((await call("visor_chief_tasks", {})).text) as { tasks: { task: string; error?: string }[] };
  assert.deepEqual(listed.tasks.find((each) => each.task === CHILD)?.error, "This task could not be read: the store is down");
  assert.equal(listed.tasks.some((each) => each.task === "thr_gone"), false);
  await assert.rejects(call("visor_chief_tasks", { task: CHILD }), /the store is down/);
  await assert.rejects(call("visor_chief_bring", { task: CHILD, why: "Yours.", guess: null }), /the store is down/);
  assert.match((await call("visor_chief_tasks", { task: "thr_gone" })).text, /No task on thread thr_gone/);
});

test("a task in a work folder, or one whose folder cannot be read, wakes the chief only to bring its report, and visor_chief_decide refuses it", async () => {
  const built = taskSchema.parse({
    steps: [{ title: "Build it", owner: "claude" }],
    built: { kind: "built", version: 1, status: "waiting", body: { outcome: "o", changes: [{ text: "c" }], tryIt: ["t"], visible: false, checks: [{ command: "x", passed: true, saw: "y" }] } },
  });
  const items = { question: card(true), meaning: card(null), interview: interviewing(false), plan: planWaiting(), built };
  for (const work of [true, null]) {
    for (const [name, task] of Object.entries(items)) {
      const { call, sent, tasks, chief } = await setUp({ working: false, work });
      tasks.set(CHILD, task);
      // A Built report that waits on the user wakes the chief once, to bring it with its guess.
      const brings = name === "built";
      assert.equal(await chief.wakeFor(CHILD), brings, `${name}, Off`);
      // Turning Automatic On wakes the chief with what already waits: a work task's item is not among it.
      await chief.setAutomatic(true);
      assert.equal(await chief.wakeFor(CHILD), false, `${name}, On`);
      assert.equal(sent.length, brings ? 1 : 0, name);
      const decided = await call("visor_chief_decide", { goal: { fit: "none" }, task: CHILD, decision: name === "plan" || name === "built" ? "approve" : "answer", choice: 0, question: "q1", branch: "format", reason: "Any." });
      assert.equal(decided.ok, false, name);
      assert.match(decided.text, /the user's: the task/, name);
    }
  }
  // The same question on a personal task wakes the chief: the rule is the folder's.
  const { tasks, chief } = await setUp({ working: false, work: false });
  tasks.set(CHILD, card(true));
  assert.equal(await chief.wakeFor(CHILD), true);
});

/** What the plugin sent each session on with, as the server adds it to the chief's state. */
const sentOn = (kv: Map<string, unknown>): Record<string, string> => {
  const text = kv.get(sentOnKey(CHILD));
  return typeof text === "string" ? { [CHILD]: text } : {};
};

test("every item kind reaches the chief or the user, Automatic Off and On, and once the chief's turn ends only a steer under Automatic stays the chief's", async () => {
  const built = { kind: "built", version: 1, status: "waiting", body: { outcome: "o", changes: [{ text: "c" }], tryIt: ["t"], visible: false, checks: [{ command: "x", passed: true, saw: "y" }], drifts: [], notDone: [] } };
  const pull = { repo: "kit", url: "u", number: 1, state: "open", checks: "passing", comments: [] };
  const steps = { steps: [{ title: "Build it", owner: "claude" }] };
  const items: Record<string, Task> = {
    "question, a revert undoes": card(true),
    "question, a revert does not undo": card(false),
    "question, its meaning": card(null),
    go: card(false, "git push"),
    react: taskSchema.parse({ interview: { ask: "Show me what is possible", brainstorm: { rounds: [{ title: "Warm bread", scenes: [{ name: "The warm tray", moment: "Tuesday.", picture: "/tmp/tray.png" }], shownAt: 1 }] } } }),
    answer: interviewing(false),
    intent: interviewing(true),
    plan: planWaiting(),
    built: { ...taskSchema.parse(steps), built } as unknown as Task,
    agree: { ...taskSchema.parse({ kind: "answer" }), answer: { status: "waiting", version: 1, body: { change: null } } } as unknown as Task,
    open: { ...taskSchema.parse(steps), pulls: { status: "waiting", version: 1, left: [], body: { pulls: [{}] } } } as unknown as Task,
    post: { ...taskSchema.parse(steps), replies: { status: "waiting", version: 1, body: { replies: [{}] } } } as unknown as Task,
    send: { ...taskSchema.parse(steps), outgoing: { status: "waiting", version: 1, body: { to: "C1" } } } as unknown as Task,
    merge: taskSchema.parse({ opened: [{ ...pull, review: "approved" }] }),
    "a step sent on that stopped again": taskSchema.parse(steps),
    "a step of the user's": taskSchema.parse({ steps: [{ title: "Sign the form", owner: "you" }] }),
  };
  // Every kind of ask the On you knows is walked: a new kind makes this test grow.
  const walked = new Set(Object.values(items).flatMap((task) => asksOf(task).map((each) => each.entry.kind)));
  assert.deepEqual([...walked].sort(), ASK_LIST.map((entry) => entry.kind).sort());
  for (const automatic of [false, true]) {
    for (const [name, task] of Object.entries(items)) {
      const label = `${name}, Automatic ${automatic ? "On" : "Off"}`;
      const { tasks, chief, kv } = await setUp({ working: false });
      if (automatic) await chief.setAutomatic(true);
      tasks.set(CHILD, task);
      const move = moveOf(task, { working: false, pending: false });
      assert.equal(move.group, "needs-you", label);
      if (name === "a step sent on that stopped again") kv.set(sentOnKey(CHILD), move.text);
      const row = async () => onYouItem({ thread: { id: CHILD, parentThreadId: CHIEF, hasPendingInteraction: false, status: "idle" }, task: { ...task, work: false }, move }, { ...(await chief.state()), sent: sentOn(kv) });
      const woke = await chief.wakeFor(CHILD);
      assert.ok(woke || (await row()) !== null, `${label}: neither the chief nor the user`);
      // The chief's turn ends with the item undecided: it is on the user now, but for a steer under Automatic, which
      // stays the chief's until it brings it.
      await chief.turnEnded("thread.idle");
      if (automatic && name === "a step sent on that stopped again") {
        assert.ok(woke, `${label}: the chief is not woken for its steer`);
        assert.equal(await row(), null, `${label}: on the user without the chief's bring`);
        continue;
      }
      assert.notEqual(await row(), null, `${label}: waits on nobody after the chief's turn`);
    }
  }
});

test("visor_chief_tasks lists the tasks first in the order first with their priority and rule, and visor_chief_priority sets one in the user's name on their quoted word only", async () => {
  const { call, tasks } = await setUp({ working: false });
  // The stranger has its steps and the child none yet: nearer to done goes first.
  tasks.set(STRANGER, taskSchema.parse({ steps: [{ title: "Build it", owner: "claude" }] }));
  const listed = async () =>
    (JSON.parse((await call("visor_chief_tasks", {})).text) as { tasks: { task: string; rank: number; priority: string; priorityRule: string }[] }).tasks.map((each) => [
      each.task,
      each.rank,
      each.priority,
      each.priorityRule,
    ]);
  assert.deepEqual(await listed(), [[STRANGER, 1, "normal", "no one set it"], [CHILD, 2, "normal", "no one set it"]]);

  assert.equal((await call("visor_chief_priority", { levels: [{ task: CHILD, level: "urgent" }] })).ok, true);
  assert.deepEqual(await listed(), [[CHILD, 1, "urgent", "your choice"], [STRANGER, 2, "normal", "no one set it"]]);

  // A level in the user's name is their word: refused with no quote or words they did not write, kept with theirs.
  const later = { task: CHILD, level: "later" };
  assert.match((await call("visor_chief_priority", { set: later })).text, /quote/);
  assert.match((await call("visor_chief_priority", { set: later, quote: "Put the cards last" })).text, /not in what the user wrote/);
  assert.equal((await call("visor_chief_priority", { set: later, quote: NOTE })).ok, true);
  assert.deepEqual(await listed(), [[STRANGER, 1, "normal", "no one set it"], [CHILD, 2, "later", "the user's choice"]]);
  // The user's choice wins: the chief's own level after it changes nothing.
  assert.equal((await call("visor_chief_priority", { levels: [{ task: CHILD, level: "urgent" }] })).ok, true);
  assert.deepEqual(await listed(), [[STRANGER, 1, "normal", "no one set it"], [CHILD, 2, "later", "the user's choice"]]);
  assert.match((await call("visor_chief_priority", { levels: [{ task: "thr_gone", level: "later" }] })).text, /No open task/);
  // The chief's level replaces only its level for the tasks it names: setting the stranger leaves the child's.
  assert.equal((await call("visor_chief_priority", { levels: [{ task: STRANGER, level: "later" }] })).ok, true);
  assert.equal((await call("visor_chief_priority", { levels: [{ task: CHILD, level: "normal" }] })).ok, true);
  assert.deepEqual(await listed(), [[STRANGER, 1, "later", "your choice"], [CHILD, 2, "later", "the user's choice"]]);
});

test("a chief turn that ends with the wake's notice still queued behind it brings nothing: the chief reads it next", async () => {
  const { call, sent, tasks, chief, threads, queued } = await setUp({ working: false });
  await chief.setAutomatic(true);
  tasks.set(CHILD, interviewing(true));
  // The child rests on a question while the chief's turn runs: its notice waits for that turn's end.
  threads[CHIEF]!.status = "active";
  assert.equal(await chief.wakeFor(CHILD), false);
  assert.equal(sent.length, 0);
  threads[CHIEF]!.status = "idle";
  await chief.turnEnded("thread.idle");
  assert.equal(sent.length, 1);
  // bb has not started the queued notice yet: the chief reads idle with it still queued, and a turn's end read then
  // neither brings the item nor sends it again.
  queued.set(CHIEF, "waiting");
  await chief.turnEnded("the plugin's start");
  assert.deepEqual(await chief.brought(), []);
  assert.equal(sent.length, 1);
  // The notice's own turn: the item is still the chief's to decide.
  queued.delete(CHIEF);
  assert.doesNotMatch((await call("visor_chief_decide", { goal: { fit: "none" }, task: CHILD, decision: "approve", reason: "It matches." })).text, /It is theirs/);
});

test("under Automatic a stopped landing the chief's own run left is the user's: visor_chief_decide refuses to run it again", async () => {
  const { call, tasks, chief } = await setUp({ working: false });
  await chief.setAutomatic(true);
  const built = { kind: "built", version: 1, status: "approved", body: { outcome: "x", changes: [{ text: "x" }], tryIt: ["x"], visible: false, checks: [{ command: "x", passed: true, saw: "x" }] } };
  const stoppedBy = (ranBy: "user" | "chief" | null) =>
    taskSchema.parse({ landing: "main", built, land: { state: "stopped", tries: 1, detail: "shop: its land command failed", ranBy, at: 1 } });
  // A stop on a run the user or an Accept started is the chief's to run again.
  tasks.set(CHILD, stoppedBy(null));
  assert.doesNotMatch((await call("visor_chief_decide", { goal: { fit: "none" }, task: CHILD, decision: "send-back", reason: "It is fixed." })).text, /stopped again/);
  tasks.set(CHILD, stoppedBy("chief"));
  const refused = await call("visor_chief_decide", { goal: { fit: "none" }, task: CHILD, decision: "approve", reason: "It may pass now." });
  assert.equal(refused.ok, false);
  assert.match(refused.text, /The landing you ran again stopped again: it is the user's/);
});

test("visor_chief_goal sets a project's goal only on the user's words, and its limit and owner task on the chief's read", async () => {
  const { call, kv, threads, goals } = await setUp({ working: false });
  const goal = () => kv.get(`goal:${PROJECT_ID}`) as Record<string, unknown> | undefined;
  const words = { project: "orbit", purpose: "Waste no bread at closing", measure: "Loaves left on the shelf at six", endSign: "Ten evenings with an empty shelf" };

  // What the goal is belongs to the user: no quote, or words they did not write, are refused, and nothing is kept.
  assert.match((await call("visor_chief_goal", words)).text, /their own words/);
  assert.match((await call("visor_chief_goal", { ...words, quote: "Give the old loaves to the ducks" })).text, /not in what the user wrote/);
  assert.equal(goal(), undefined);
  assert.match((await call("visor_chief_goal", { project: "orbit", limit: "The second bake runs too late" })).text, /has no goal yet/);
  assert.match((await call("visor_chief_goal", { ...words, project: "elsewhere", quote: NOTE })).text, /No bb project elsewhere/);

  const set = await call("visor_chief_goal", { ...words, quote: NOTE });
  assert.equal(set.ok, true, set.text);
  assert.deepEqual([goal()?.purpose, goal()?.quote, goal()?.limit, goal()?.owner], [words.purpose, NOTE, null, null]);
  const setAt = goal()?.setAt;

  // The limit and its owner are the chief's read: no quote, and the goal's date stays.
  assert.match((await call("visor_chief_goal", { project: "Orbit", owner: CHILD })).text, /give limit with it/);
  assert.match((await call("visor_chief_goal", { project: "Orbit", limit: "The second bake runs too late", owner: "thr_gone" })).text, /No open task on thr_gone/);
  const owned = await call("visor_chief_goal", { project: "Orbit", limit: "The second bake runs too late", owner: CHILD });
  assert.equal(owned.ok, true, owned.text);
  assert.deepEqual([goal()?.limit, goal()?.owner, goal()?.setAt], ["The second bake runs too late", CHILD, setAt]);
  // bb visor goals prints it under the project's name, with the day it was set.
  const printed = (await goals.commands[0]!.run([], undefined))?.stdout ?? "";
  assert.match(printed, new RegExp(`^Orbit \\(set ${new Date(setAt as number).toISOString().slice(0, 10)}\\)`));
  assert.match(printed, /Purpose: Waste no bread at closing[\s\S]*End sign: Ten evenings with an empty shelf[\s\S]*Limit: The second bake runs too late, owned by thr_child/);

  // An archived task owns nothing; a limit cleared clears its owner.
  threads[CHILD]!.archivedAt = 1;
  assert.match((await call("visor_chief_goal", { project: "Orbit", limit: "The second bake runs too late", owner: CHILD })).text, /No open task/);
  await call("visor_chief_goal", { project: "Orbit", limit: null });
  assert.deepEqual([goal()?.limit, goal()?.owner], [null, null]);

  // The chief records that it asked about the end sign, once.
  await call("visor_chief_goal", { project: "Orbit", endAsked: true });
  assert.equal(typeof goal()?.endAskedAt, "number");
});

test("visor_chief_priority takes the chief's goal fit of a task only against a project with a goal, and the fit then orders it within its level", async () => {
  const { call, tasks } = await setUp({ working: false });
  tasks.set(STRANGER, taskSchema.parse({ steps: [{ title: "Build it", owner: "claude" }] }));
  const listed = async () =>
    (JSON.parse((await call("visor_chief_tasks", {})).text) as { tasks: { task: string; fit: string | null }[] }).tasks.map((each) => [each.task, each.fit]);
  assert.deepEqual(await listed(), [[STRANGER, null], [CHILD, null]]);

  // A limit or a goal fit needs a project with a goal; none and off need none.
  assert.match((await call("visor_chief_priority", { fits: [{ task: CHILD, serves: "Orbit", fit: "limit" }] })).text, /set its goal with visor_chief_goal first/);
  assert.match((await call("visor_chief_priority", { fits: [{ task: CHILD, serves: "elsewhere", fit: "goal" }] })).text, /No bb project elsewhere/);
  assert.match((await call("visor_chief_priority", { fits: [{ task: CHILD, fit: "limit" }] })).text, /set its goal with visor_chief_goal first/);
  const words = { project: "Orbit", purpose: "Waste no bread at closing", measure: "Loaves left at six", endSign: "Ten empty evenings" };
  assert.equal((await call("visor_chief_goal", { ...words, quote: NOTE })).ok, true);

  const fitted = await call("visor_chief_priority", { fits: [{ task: CHILD, serves: "Orbit", fit: "limit" }, { task: STRANGER, fit: "off", why: "The user asked for it" }] });
  assert.equal(fitted.ok, true, fitted.text);
  // The child is less done, but its limit fit puts it first in the level both share.
  assert.deepEqual(await listed(), [[CHILD, "limit"], [STRANGER, "off"]]);
  // A level in the user's name is their word alone: it takes no fits beside it.
  assert.match((await call("visor_chief_priority", { set: { task: CHILD, level: "later" }, quote: NOTE, fits: [{ task: CHILD, fit: "none" }] })).text, /set with quote alone/);
});

test("a steer names the goal it serves, and the session and the record get it; the user's words alone need none", async () => {
  const { call, sent, tasks } = await setUp({ working: false });
  const tell = (input: Record<string, unknown>) => call("visor_chief_tell", { task: CHILD, ...input });
  assert.match((await tell({ steer: "Keep the README short." })).text, /names the goal it serves/);
  assert.match((await tell({ steer: "Keep the README short.", goal: { fit: "off" } })).text, /says why/);
  assert.equal((await tell({ quote: NOTE })).ok, true);
  const steered = await tell({ steer: "Keep the README short.", goal: { fit: "none" } });
  assert.equal(steered.ok, true, steered.text);
  await until(() => tasks.get(CHILD)?.messages.length ?? 0, (count) => count === 2, "the record keeps the message");
  assert.match(sent.at(-1)?.text ?? "", /The chief steers: Keep the README short\. \(Goal: no goal covers it\.\)/);
  assert.deepEqual(tasks.get(CHILD)?.messages.map((each) => each.text), [NOTE, "Keep the README short. (Goal: no goal covers it.)"]);
});

test("visor_chief_tasks opens on the picture: each goal with its limit and owner, the flow per project, and each stale wait, then the tasks with their fit", async () => {
  const { call, tasks, setFlow } = await setUp({ working: false });
  const words = { project: "Orbit", purpose: "Waste no bread at closing", measure: "Loaves left at six", endSign: "Ten empty evenings" };
  assert.equal((await call("visor_chief_goal", { ...words, quote: NOTE })).ok, true);
  assert.equal((await call("visor_chief_goal", { project: "Orbit", limit: "The second bake runs too late", owner: CHILD })).ok, true);
  assert.equal((await call("visor_chief_priority", { fits: [{ task: CHILD, serves: "Orbit", fit: "limit" }] })).ok, true);
  setFlow({
    projects: [{ projectId: PROJECT_ID, tasks: 2, median: 90 * 60_000, parts: { building: 60 * 60_000, user: 30 * 60_000, others: 15 * 60_000, slot: 20 * 60_000, landing: 10 * 60_000, stops: 0 } }],
    unreadHosts: ["host_2"],
  });
  // A step that waits on the other task named only in its note: nothing wakes it.
  tasks.set(STRANGER, taskSchema.parse({ steps: [{ title: "Land after the fix", owner: "claude", state: "waiting", note: "Waits on thr_child landing", onUser: false, since: 5 }] }));

  const read = JSON.parse((await call("visor_chief_tasks", {})).text) as Record<string, unknown> & { tasks: { task: string; fit: string | null; serves: string | null }[] };
  assert.deepEqual(Object.keys(read).slice(0, 6), ["notesLeftOut", "automatic", "crunch", "goals", "flow", "staleWaits"]);
  assert.deepEqual(read.goals, [
    { project: "Orbit", purpose: words.purpose, measure: words.measure, endSign: words.endSign, set: new Date().toISOString().slice(0, 10), limit: "The second bake runs too late", owner: CHILD, ownerName: CHILD, endAsked: null },
  ]);
  assert.deepEqual(read.flow, {
    projects: [{ project: "Orbit", landed: 2, medianMinutes: 90, minutes: { building: 60, user: 30, others: 15, slot: 20, landing: 10, stops: 0 } }],
    slotUnreadOn: ["host_2"],
  });
  assert.deepEqual(read.staleWaits, [{ task: STRANGER, name: STRANGER, step: 1, note: "Waits on thr_child landing", since: new Date(5).toISOString() }]);
  assert.deepEqual(read.tasks.map((each) => [each.task, each.fit, each.serves]), [[CHILD, "limit", "Orbit"], [STRANGER, null, null]]);
});

test("visor_chief_tasks lists every open wait, a step's and one tied with visor_wait, with where its target stands", async () => {
  const { call, tasks } = await setUp({ working: false });
  const stepWait = { title: "Bake from the cards", owner: "claude", state: "waiting", note: "The cards are sorted", onUser: false, waitsOn: CHILD, waitsOnName: "Cards", since: 5 };
  const tied = { on: CHILD, onName: "Cards", until: "step", step: "Sort the cards", holds: "Print the labels", reason: "read the sorted cards", since: 6 };
  const timed = { until: "time", at: 9, holds: "Read the night's run", reason: "read the night's run", since: 7 };
  tasks.set(STRANGER, taskSchema.parse({ steps: [stepWait], waits: [tied, timed] }));
  tasks.set(CHILD, taskSchema.parse({ intent: "One drawer for the recipe cards", hold: { how: "paused", by: "chief", why: "Slot is busy", at: 1, resumes: "chief" } }));
  const read = JSON.parse((await call("visor_chief_tasks", {})).text) as { openWaits: unknown[] };
  assert.deepEqual(read.openWaits, [
    { task: STRANGER, name: STRANGER, step: 1, on: CHILD, onName: "Cards", until: "it lands", reason: "The cards are sorted", since: new Date(5).toISOString(), target: "held" },
    { task: STRANGER, name: STRANGER, step: null, on: CHILD, onName: "Cards", until: 'its step "Sort the cards" is done', holds: "Print the labels", reason: "read the sorted cards", since: new Date(6).toISOString(), target: "held" },
    { task: STRANGER, name: STRANGER, step: null, on: null, onName: null, until: comingSaid(9), at: new Date(9).toISOString(), holds: "Read the night's run", reason: "read the night's run", since: new Date(7).toISOString(), target: null },
  ]);
});

test("visor_chief_tasks lists as stale only the step no open wait holds", async () => {
  const { call, tasks } = await setUp({ working: false });
  const step = (title: string) => ({ title, owner: "claude", state: "waiting", note: "The cards are sorted", onUser: false, since: 5 });
  const held = { on: CHILD, onName: "Cards", until: "lands", holds: "Read the cards", reason: "read them", since: 6 };
  tasks.set(CHILD, taskSchema.parse({ intent: "One drawer for the recipe cards" }));
  const stale = async () => (JSON.parse((await call("visor_chief_tasks", {})).text) as { staleWaits: { step: number }[] }).staleWaits.map((each) => each.step);
  tasks.set(STRANGER, taskSchema.parse({ steps: [step("Read the cards"), step("Print the labels")], waits: [held] }));
  assert.deepEqual(await stale(), [2]);
  tasks.set(STRANGER, taskSchema.parse({ steps: [step("Read the cards"), step("Print the labels")], waits: [{ until: "time", at: 9, holds: "Print the labels", reason: "print them on the good paper", since: 6 }] }));
  assert.deepEqual(await stale(), [1]);
  tasks.set(STRANGER, taskSchema.parse({ steps: [step("Read the cards"), step("Print the labels")] }));
  assert.deepEqual(await stale(), [1, 2]);
});

test("visor_chief_tell refuses a steer that promises to tell the session later, and points at visor_wait", async () => {
  const { call } = await setUp({ working: false });
  const refused = await call("visor_chief_tell", { goal: { fit: "none" }, task: CHILD, steer: "Hold the report. You are told when it lands." });
  assert.equal(refused.ok, false);
  assert.match(refused.text, /visor_wait/);
});

test("a start or a decide with no goal, as from a chief whose tools predate it, is told how to name one", async () => {
  const { tools } = await setUp({ working: false });
  for (const name of ["visor_chief_start", "visor_chief_decide"]) {
    const parsed = tools.get(name)!.parameters as unknown as { safeParse(input: unknown): { success: boolean; error?: { issues: { message: string }[] } } };
    const result = parsed.safeParse(name === "visor_chief_start" ? { project: "x", title: "Start a task", summary: "The work you asked for is done.", ask: "Fix it", kind: "change" } : { task: CHILD, reason: "It fits." });
    assert.equal(result.success, false);
    assert.match(result.error?.issues[0]?.message ?? "", /Name the goal the act serves in goal/, name);
  }
});

test("a start with no summary, as from a chief whose tools predate it, or with one past its limit, is told what a summary holds", async () => {
  const { tools } = await setUp({ working: false });
  const schema = tools.get("visor_chief_start")!.parameters as unknown as { safeParse(input: unknown): { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } } };
  const start = { goal: { fit: "none" }, project: "x", title: "Start a task", ask: "Fix it", kind: "change" };
  const refused = (more: object) => schema.safeParse({ ...start, ...more }).error?.issues.map((issue) => [issue.path[0], issue.message]) ?? [];
  const [missing] = refused({});
  assert.equal(missing?.[0], "summary");
  assert.match(String(missing?.[1]), /One or two plain sentences, at most 240 characters[\s\S]*shows no summary parameter/);
  assert.match(String(refused({ summary: " " })[0]?.[1]), /Say what the task does in summary/);
  assert.match(String(refused({ summary: "It adds a field. It shows it. It tests it." })[0]?.[1]), /summary holds 3 sentences\./);
  assert.match(String(refused({ summary: "m".repeat(241) })[0]?.[1]), /summary holds 241 characters\./);
  assert.deepEqual(refused({ summary: "The list shows live codes only. An ended code hides." }), []);
  assert.deepEqual(refused({ summary: "m".repeat(240) }), []);
});

test("the user's deferral through the chief: the task reads Deferred, off On you, the chief's steer cannot resume it, and the user's word brings it back", async () => {
  const { call, sent, tasks, chief, kv, userSaid, stops, landingsStopped } = await setUp({ working: false });
  // Automatic On: a deferral is still the user's to bring back.
  kv.set("automatic", true);
  // A task that waits on the user: a question a revert does not undo.
  tasks.set(CHILD, taskSchema.parse({
    steps: [{ title: "Build it", owner: "claude" }],
    decisions: [{ id: "q1", question: "Which copy?", options: [{ label: "A", effect: "a" }, { label: "B", effect: "b" }], reversible: false, status: "waiting", askedAt: 1 }],
  }));
  const rest = { working: false, pending: false };
  assert.equal(queueOf([{ thread: { id: CHILD, parentThreadId: CHIEF, hasPendingInteraction: false, status: "idle" }, task: tasks.get(CHILD), move: moveOf(tasks.get(CHILD), rest) }], null).length, 1);
  // Only on the user's own words.
  assert.match((await call("visor_chief_hold", { task: CHILD, reason: "Later", defer: true })).text, /Only the user defers/);
  assert.match((await call("visor_chief_hold", { task: CHILD, reason: "Later", defer: true, quote: "Put it off for now please" })).text, /not in what the user wrote/);
  assert.match((await call("visor_chief_hold", { task: CHILD, reason: "Later", defer: true, now: true, quote: NOTE })).text, /now false/);
  const deferred = await call("visor_chief_hold", { task: CHILD, reason: "The user puts it off", defer: true, quote: NOTE });
  assert.equal(deferred.ok, true, deferred.text);
  assert.deepEqual(landingsStopped, [CHILD], "a deferral stops the landing as a hold does");
  assert.equal(sent.length, 0, "a resting session gets no message");
  assert.deepEqual(
    { how: tasks.get(CHILD)?.hold?.how, resumes: tasks.get(CHILD)?.hold?.resumes, quote: tasks.get(CHILD)?.hold?.quote },
    { how: "deferred", resumes: "user", quote: NOTE },
  );
  // visor_chief_tasks reads it deferred, with when and the user's words, and waiting on nobody's decision.
  const listed = JSON.parse((await call("visor_chief_tasks", {})).text) as { tasks: Record<string, unknown>[] };
  const row = listed.tasks.find((each) => each.task === CHILD)!;
  assert.deepEqual(
    { move: row.move, onWhom: row.onWhom, held: row.held, may: row.may, deferred: row.deferred },
    { move: "Deferred", onWhom: "waiting", held: "deferred", may: null, deferred: { at: new Date(tasks.get(CHILD)!.hold!.at).toISOString(), quote: NOTE, by: "chief" } },
  );
  // Out of On you, and the chief is not woken for it.
  const move = moveOf(tasks.get(CHILD), rest);
  assert.equal(move.group, "waiting");
  assert.deepEqual(queueOf([{ thread: { id: CHILD, parentThreadId: CHIEF, hasPendingInteraction: false, status: "idle" }, task: tasks.get(CHILD), move }], null), []);
  assert.equal(await chief.wakeFor(CHILD), false);
  // The chief's steer, its pause and its stop do not end it, Automatic or not.
  assert.match((await call("visor_chief_tell", { goal: { fit: "none" }, task: CHILD, steer: "Go on" })).text, /deferred this task/);
  assert.match((await call("visor_chief_hold", { task: CHILD, reason: "Pause" })).text, /deferred this task/);
  assert.match((await call("visor_chief_hold", { task: CHILD, reason: "Again", defer: true, quote: NOTE })).text, /deferred this task/);
  // A stop cuts the session's turn and leaves the deferral.
  const stopped = await call("visor_chief_hold", { task: CHILD, reason: "Stop", now: true });
  assert.match(stopped.text, /stays deferred/);
  assert.equal(stops.length, 1);
  assert.equal(tasks.get(CHILD)?.hold?.how, "deferred");
  // Words the user wrote before the deferral, the deferring words included, cannot end it.
  assert.match((await call("visor_chief_tell", { goal: { fit: "none" }, task: CHILD, quote: NOTE })).text, /deferred this task/);
  assert.match((await call("visor_chief_tell", { goal: { fit: "none" }, task: CHILD, quote: LONG_QUOTE })).text, /deferred this task/);
  assert.equal(tasks.get(CHILD)?.hold?.how, "deferred");
  // A short word since, the whole of their latest message, brings it back too.
  const saved = tasks.get(CHILD)!;
  userSaid.push({ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text: "Yes.", createdAt: Date.now() + 500 });
  assert.equal((await call("visor_chief_tell", { goal: { fit: "none" }, task: CHILD, quote: "yes" })).ok, true);
  assert.equal(tasks.get(CHILD)?.hold, null);
  tasks.set(CHILD, saved);
  // Their word since, passed on with visor_chief_tell quote, brings it back: it waits on them again.
  const back = "you can take up the cake boxes again, the ribbon came";
  userSaid.push({ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text: back, createdAt: Date.now() + 1000 });
  assert.equal((await call("visor_chief_tell", { goal: { fit: "none" }, task: CHILD, quote: back })).ok, true);
  assert.equal(tasks.get(CHILD)?.hold, null);
  assert.equal(moveOf(tasks.get(CHILD), rest).group, "needs-you");
});

test("the chief's deferral of a working session asks it to end its turn, and an archive still reaches a deferred task", async () => {
  const { call, sent, tasks } = await setUp();
  const deferred = await call("visor_chief_hold", { task: CHILD, reason: "The user puts it off", defer: true, quote: NOTE });
  assert.match(deferred.text, /Told the session to end its turn/);
  assert.equal(sent.length, 1);
  assert.equal(sent[0]?.senderThreadId, CHIEF);
  assert.match(sent[0]?.text ?? "", /end your turn/);
  assert.equal(tasks.get(CHILD)?.hold?.how, "deferred");
  // A deferral replaces a pause the chief took.
  tasks.set(CHILD, { ...tasks.get(CHILD)!, hold: { how: "paused", by: "chief", why: "x", at: 1, resumes: "chief", quote: null } });
  assert.equal((await call("visor_chief_hold", { task: CHILD, reason: "Put off", defer: true, quote: NOTE })).ok, true);
  assert.equal(tasks.get(CHILD)?.hold?.how, "deferred");
  // On the user's ask, an archive closes a deferred task.
  const archived = await call("visor_chief_hold", { task: CHILD, reason: "Drop it", now: true, archive: true, quote: NOTE });
  assert.match(archived.text, /Stopped thread/);
  // A thread with no task takes no deferral.
  assert.match((await call("visor_chief_hold", { task: STRANGER, reason: "x", defer: true, quote: NOTE })).text, /not your child/);
});

test("a start routes the Slack messages its task answers to the new task, each named once", async () => {
  const { call, routedSlack, userSaid } = await setUp({ folder: "/code/orbit" });
  const ASKED = "answer Alex in his thread";
  userSaid.push({ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text: ASKED, createdAt: Date.now() });
  await assert.rejects(call("visor_chief_start", { goal: { fit: "none" }, project: "Orbit", title: "Answer Alex", summary: "The work you asked for is done.", ask: "Answer Alex's post", kind: "answer", slack: ["D1:2.0", "D1:2.0"] }), /names each message once/);
  const started = await call("visor_chief_start", { goal: { fit: "none" }, project: "Orbit", title: "Answer Alex", summary: "The work you asked for is done.", ask: "Answer Alex's post", kind: "answer", quote: ASKED, slack: ["D1:2.0"] });
  assert.equal(started.ok, true, started.text);
  const child = /on thread (thr_\w+)/.exec(started.text)?.[1];
  assert.deepEqual(routedSlack, [["D1:2.0", child]]);
  assert.match(started.text, /It holds 1 Slack message it answers, and their threads' replies reach it\./);
});

test("visor_chief_tasks gives the tokens of a task that is over, its parts' with them, and none for one at work", async () => {
  const { call, tasks, setUses } = await setUp({ working: false });
  const swarm = { branch: "swarm/x", split: [], threads: { prices: "thr_part", page: "thr_unread" } };
  const built = { kind: "built", version: 1, status: "approved", body: { outcome: "o", changes: [{ text: "c" }], tryIt: ["t"], visible: false, checks: [] } };
  setUses({ [CHILD]: 10_000_000, thr_part: 10_000_000 });
  const useOf = async () => (JSON.parse((await call("visor_chief_tasks", {})).text) as { tasks: { task: string; use: string | null }[] }).tasks.find((each) => each.task === CHILD)!.use;
  tasks.set(CHILD, taskSchema.parse({ intent: "One price list", swarm }));
  assert.equal(await useOf(), null);
  tasks.set(CHILD, taskSchema.parse({ intent: "One price list", swarm, landing: "main", built, land: { state: "landed", tries: 1, detail: null, at: 1 } }));
  assert.equal(await useOf(), "2 of its 3 sessions, as the rest could not be read: 20 million tokens.");
});

test("the chief decides only once it read the closest earlier choices, and each look is logged with what it named", async () => {
  const kept = [
    recordSchema.parse({ id: "p1", at: 1, threadId: "thr_other", kind: "question", question: "Which copy?", choice: "A", by: "user" }),
    recordSchema.parse({ id: "p2", at: 2, threadId: "thr_other", kind: "question", question: "Which copy is short?", choice: "B", by: "chief" }),
    recordSchema.parse({ id: "own", at: 3, threadId: CHILD, kind: "question", question: "Which copy?", choice: "A", by: "user" }),
  ];
  const { call, tasks, chief, looks } = await setUp({ working: false, kept });
  tasks.set(CHILD, card(true));
  await chief.setAutomatic(true);
  const decide = { goal: { fit: "none" }, task: CHILD, question: "q1", choice: 0, reason: "It serves the intent." };
  const first = await call("visor_chief_decide", decide);
  assert.equal(first.ok, false);
  assert.match(first.text, /Nothing is decided yet[^]*\[p1\][^]*\[p2\]|Nothing is decided yet[^]*\[p2\][^]*\[p1\]/);
  assert.doesNotMatch(first.text, /\[own\]/);
  assert.equal(tasks.get(CHILD)?.decisions[0]?.status, "waiting");
  assert.match((await call("visor_chief_decide", { ...decide, precedent: "p2" })).text, /not one the user took themselves/);
  assert.match((await call("visor_chief_decide", { ...decide, precedent: "none", against: "p1" })).text, /goes against decision p1, which the user took/);
  assert.equal(tasks.get(CHILD)?.decisions[0]?.status, "waiting");
  const then = await call("visor_chief_decide", { ...decide, precedent: "none", against: "p2" });
  assert.equal(then.ok, true, then.text);
  assert.deepEqual(looks.at(-1) && { ...looks.at(-1), at: 0 }, { threadId: "thr_chief", act: "decide", task: CHILD, about: tasks.get(CHILD)?.decisions[0]?.question, at: 0, named: null, against: "p2" });
});

test("a task starts only once the chief read the closest earlier choices, and one saved for later starts with no look", async () => {
  const kept = [recordSchema.parse({ id: "p1", at: 1, threadId: "thr_other", kind: "question", question: "Do coupons expire?", choice: "Never", by: "user" })];
  const { call, spawned, looks, userSaid } = await setUp({ working: false, kept });
  userSaid.push({ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text: "Make the coupons expire", createdAt: Date.now() });
  const start = { goal: { fit: "none" }, project: "Orbit", title: "Expire the coupons", summary: "Coupons stop working after a month.", ask: "Make the coupons expire", kind: "change", quote: "Make the coupons expire" };
  const first = await call("visor_chief_start", start);
  assert.match(first.text, /No task is started yet[^]*\[p1\]/);
  assert.equal(spawned.length, 0);
  const then = await call("visor_chief_start", { ...start, precedent: "p1", against: "p1" });
  assert.equal(then.ok, true, then.text);
  assert.equal(spawned.length, 1);
  assert.deepEqual(looks.map(({ act, named, against }) => ({ act, named, against })), [{ act: "start", named: "p1", against: "p1" }]);
  assert.match((await call("visor_chief_start", { ...start, title: "Expire the vouchers", later: {} })).text, /^Saved/);
});

test("the chief never picks an answer that changes a decision of the user's, and picks one that changes its own", async () => {
  for (const by of ["user", "chief"] as const) {
    const kept = [recordSchema.parse({ id: "p1", at: 1, threadId: "thr_other", kind: "question", question: "Which copy?", choice: "B", by })];
    const { call, tasks, chief } = await setUp({ working: false, kept });
    const asked = card(true);
    tasks.set(CHILD, { ...asked, decisions: asked.decisions.map((each) => ({ ...each, precedent: "p1", options: each.options.map((option, index) => ({ ...option, replaces: index === 0 })) })) });
    await chief.setAutomatic(true);
    const decided = await call("visor_chief_decide", { goal: { fit: "none" }, task: CHILD, question: "q1", choice: 0, precedent: "none", reason: "It serves the intent." });
    // The first call hands the closest choices over.
    const again = decided.ok ? decided : await call("visor_chief_decide", { goal: { fit: "none" }, task: CHILD, question: "q1", choice: 0, precedent: "none", reason: "It serves the intent." });
    assert.equal(again.ok, by === "chief", again.text);
    if (by === "user") assert.match(again.text, /only the user changes it/);
    assert.equal(tasks.get(CHILD)?.decisions[0]?.status, by === "user" ? "waiting" : "answered");
  }
});

const typedNow = (text: string) => ({ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text, createdAt: Date.now() });
const KEEP = { question: "How many commits does a task put on main?", quote: "main gets one commit per task", agents: false };

test("the chief keeps a decision the user typed with their exact words and the whole message, once", async () => {
  const kept: DecisionRecord[] = [];
  const { call, userSaid } = await setUp({ working: false, kept });
  assert.match((await call("visor_chief_keep", KEEP)).text, /not in what the user wrote/);
  userSaid.push(typedNow("Good. From now on main gets one commit per task, please."));
  const done = await call("visor_chief_keep", KEEP);
  assert.equal(done.ok, true, done.text);
  const [record] = kept;
  assert.match(done.text, new RegExp(`::kept\\{id="${record!.id}"\\}`));
  assert.deepEqual(
    [record!.kind, record!.by, record!.choice, record!.note, record!.unpressed, record!.replaces],
    ["typed", "user", KEEP.quote, "Good. From now on main gets one commit per task, please.", true, null],
  );
  // The stand-in record dates what it adds long ago: the words were typed before it was kept.
  record!.at = Date.now();
  assert.match((await call("visor_chief_keep", KEEP)).text, /kept these words already/);
  assert.equal(kept.length, 1);
});

test("a decision on how agents work is kept only with the open task that makes it hold", async () => {
  const kept: DecisionRecord[] = [];
  const { call, tasks, userSaid } = await setUp({ working: false, kept });
  userSaid.push(typedNow(KEEP.quote));
  assert.match((await call("visor_chief_keep", { ...KEEP, agents: true })).text, /start a setup task/);
  assert.match((await call("visor_chief_keep", { ...KEEP, agents: true, setup: "thr_nothing" })).text, /holds no open task/);
  tasks.set(CHILD, taskSchema.parse({}));
  assert.equal((await call("visor_chief_keep", { ...KEEP, agents: true, setup: CHILD })).ok, true);
  assert.match(kept[0]?.reason ?? "", /makes it hold/);
});

test("a typed decision takes the place of the one it names, after a look, and Keep the old one brings that one back and tells the chief", async () => {
  const kept = [recordSchema.parse({ id: "p1", at: 1, threadId: "thr_other", kind: "question", question: "How many commits reach main?", choice: "All of them", by: "user" })];
  const { call, chief, sent, userSaid } = await setUp({ working: false, kept });
  userSaid.push(typedNow(KEEP.quote));
  const first = await call("visor_chief_keep", KEEP);
  assert.match(first.text, /Nothing is kept yet[^]*with replaces[^]*\[p1\]/);
  assert.equal(kept.length, 1);
  assert.equal((await call("visor_chief_keep", { ...KEEP, replaces: "p1" })).ok, true);
  const typed = kept[1]!;
  assert.deepEqual([typed.replaces, stands(kept[0]!, kept)], ["p1", false]);
  await chief.handlers.typed_decide({ recordId: typed.id, right: false });
  assert.deepEqual([stands(kept[0]!, kept), stands(kept[1]!, kept)], [true, false]);
  assert.match(sent.at(-1)?.text ?? "", /The older decision p1 stands again/);
  await assert.rejects(chief.handlers.typed_decide({ recordId: typed.id, right: true }), /took it back already/);
});

test("undoing a typed decision says that the older one stands again only when it does", async () => {
  const typed = (id: string, at: number, more = {}) => recordSchema.parse({ id, at, threadId: "thr_chief", kind: "typed", question: "Which copy?", choice: id, by: "user", ...more });
  for (const kept of [
    [typed("a1", 1), typed("b1", 2, { replaces: "a1" }), typed("c1", 3, { replaces: "b1" })],
    [typed("a1", 1, { overruled: true }), typed("b1", 2, { replaces: "a1" })],
  ]) {
    const { chief, sent } = await setUp({ working: false, kept });
    await chief.handlers.typed_decide({ recordId: "b1", right: false });
    assert.deepEqual(kept.map((each) => stands(each, kept)), kept.length === 3 ? [false, false, true] : [false, false]);
    assert.match(sent.at(-1)?.text ?? "", /You kept "b1"/);
    assert.doesNotMatch(sent.at(-1)?.text ?? "", /stands again/);
  }
});

test("the same short words typed again on another question are kept again", async () => {
  const kept: DecisionRecord[] = [recordSchema.parse({ id: "t1", at: Date.now() - 1000, threadId: "thr_chief", kind: "typed", question: "Do coupons expire?", choice: "never", by: "user" })];
  const { call, userSaid } = await setUp({ working: false, kept });
  userSaid.push(typedNow("never"));
  const other = { question: "Does main take a merge commit?", quote: "never", agents: false };
  assert.match((await call("visor_chief_keep", other)).text, /Nothing is kept yet/);
  const done = await call("visor_chief_keep", { ...other, replaces: "none" });
  assert.equal(done.ok, true, done.text);
  assert.equal(kept.length, 2);
});

test("a rule and a precedent rest on no typed decision before Right, and on none that a newer one replaced", async () => {
  const typed = (id: string, at: number, more = {}) => recordSchema.parse({ id, at, threadId: "thr_chief", kind: "typed", question: "Which copy?", choice: id, by: "user", ...more });
  const kept = [typed("old", 1), typed("new", 2, { replaces: "old" }), typed("fresh", 3, { unpressed: true })];
  const { call, tasks, chief } = await setUp({ working: false, kept });
  tasks.set(CHILD, planWaiting());
  await chief.setAutomatic(true);
  await call("visor_chief_tasks", { task: CHILD });
  const sendBack = (decision: string) => call("visor_chief_decide", { goal: { fit: "none" }, task: CHILD, decision: "send-back", note: "Use the old copy.", rule: { decision }, reason: "It breaks a rule." });
  assert.match((await sendBack("fresh")).text, /have not pressed Right on it yet/);
  assert.match((await sendBack("old")).text, /old no longer stands/);
  assert.match((await call("visor_chief_decide", { goal: { fit: "none" }, task: CHILD, decision: "approve", precedent: "old", reason: "Same question." })).text, /no longer stands/);
  const waits = planWaiting();
  tasks.set(CHILD, { ...waits, plan: { ...waits.plan!, body: { ...waits.plan!.body, intent: "Which copy the page shows" } } });
  assert.match((await call("visor_chief_decide", { goal: { fit: "none" }, task: CHILD, decision: "approve", reason: "It serves the intent." })).text, /Nothing is decided yet[^]*\[new\]/);
});

test("the chief decides nothing by a typed decision until the user pressed Right on it", async () => {
  const kept = [recordSchema.parse({ id: "p1", at: 1, threadId: "thr_chief", kind: "typed", question: "Which copy?", choice: "A", by: "user", unpressed: true })];
  const { call, tasks, chief } = await setUp({ working: false, kept });
  tasks.set(CHILD, card(true));
  const decide = () => call("visor_chief_decide", { goal: { fit: "none" }, task: CHILD, question: "q1", choice: 0, precedent: "p1", reason: "Same question." });
  assert.match((await decide()).text, /have not pressed Right on it yet/);
  assert.equal(tasks.get(CHILD)?.decisions[0]?.status, "waiting");
  await chief.handlers.typed_decide({ recordId: "p1", right: true });
  const decided = await decide();
  assert.equal(decided.ok, true, decided.text);
});
