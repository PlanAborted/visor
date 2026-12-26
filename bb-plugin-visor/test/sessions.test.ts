// Each kind of session runs on the model and effort the sessions setting names:
// a task starts on its kind's, and takes its tier's from its next turn when the
// tier rises; the chief starts on its own. bb is the SDK's fake host.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { createChief, type ChiefDeps } from "../domains/chief/index.js";
import { readSessions } from "../domains/sessions/index.js";
import plugin from "../server.js";
import { BRIEF, DRAWN, GROUNDING, INSTALLED_HERE, call, workHost } from "./support/host.js";
import { until } from "./support/until.js";

const CHIEF = "thr_chief";
const TASK = "thr_task";
const SESSIONS = {
  chief: { model: "claude-opus-5-6", reasoningLevel: "high" },
  light: { model: "claude-opus-5-6", reasoningLevel: "medium" },
  answer: { model: "claude-opus-5-6", reasoningLevel: "low" },
  heavy: { model: "claude-opus-5-6", reasoningLevel: "max" },
};

type Run = { threadId?: string; model?: string; reasoningLevel?: string };

async function host(t: TestContext) {
  const spawned: Run[] = [];
  const updated: Run[] = [];
  // Each read of the values a thread's next turn runs on, by thread: the plugin reads them before it puts a thread on new ones.
  const asked: string[] = [];
  // The values each thread's next turn runs on, as bb resolves them: what was last written for it.
  const next = new Map<string, Run>();
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, projectId: "proj_code", environmentId: "env_1", parentThreadId: null, status: "idle", archivedAt: null }),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
        list: async () => [],
        send: async () => ({}),
        update: async (args: Run) => {
          if (!args.model && !args.reasoningLevel) return {};
          updated.push(args);
          next.set(args.threadId ?? "", { ...next.get(args.threadId ?? ""), ...runOf(args) });
          return {};
        },
        spawn: async (args: Run) => {
          spawned.push(args);
          const id = `thr_new${spawned.length}`;
          next.set(id, runOf(args));
          return { id };
        },
        defaultExecutionOptions: async ({ threadId }: { threadId: string }) => {
          asked.push(threadId);
          return next.get(threadId) ?? null;
        },
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [{ id: "proj_code", name: "code", sources: [{ type: "local_path", hostId: "host_1", path: "/code", isDefault: true }] }] },
    } as never,
    settings: { sessions: JSON.stringify(SESSIONS) },
    experimental_callHostRpc: ({ method }) => {
      if (method === "readFiles") return { files: [] };
      // The folder reads as the setup's, so the chief starts a task there with no quote.
      if (method === "missingFiles") return { missing: [] };
      if (method === "originAhead") return { base: "main", ahead: 0 };
      if (method === "repoRoot") return { root: "/code", checkout: "/code", name: "code", branch: "main" };
      throw new Error(`no host method ${method} in this test`);
    },
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await bb.storage.kv.set("automatic", true);
  await plugin(bb);
  return { harness, spawned, updated, asked, next, bb };
}
const runOf = ({ model, reasoningLevel }: Run) => ({ model, reasoningLevel });
/** Propose a plan whose stakes make the task heavy. */
async function proposeHeavy(harness: Awaited<ReturnType<typeof host>>["harness"], threadId: string) {
  await call(
    harness,
    "visor_propose_plan",
    {
      intent: "The prices move.",
      context: [{ text: "The prices live in one table." }],
      approach: [{ text: "Move the prices with a migration." }],
      steps: [{ title: "Move the prices", owner: "claude", check: "They moved.", oneWay: true }],
      changesData: false, renames: [], realSystems: [],
      ...DRAWN, risk: { reversible: false, undo: "A revert leaves the moved rows.", reach: "Every price." },
      stakes: { approachOpen: false, wideReach: false },
      doubts: [{ claim: "The move is one migration.", holds: true, reason: "One table holds them." }],
    },
    { threadId },
  );
}

test("a start names the Slack messages its task answers: one the plugin never brought refuses the start, and one routed to no task goes to the new task", async (t) => {
  const { harness, spawned, bb } = await host(t);
  const start = (slack: string[]) => harness.callAgentTool("visor_chief_start", { goal: { fit: "none" }, project: "code", title: "Answer Alex", summary: "The work you asked for is done.", ask: "Answer Alex's post", kind: "answer", slack }, { threadId: CHIEF });
  // No conversation holds this post: the start is refused before any thread is made.
  assert.match(JSON.stringify(await start(["D0ALEX:1797879799.564339"])), /not a Slack message the plugin brought you/);
  assert.equal(spawned.length, 0);
  // The chief routed Alex's post to no task: the start takes it. This test's laptop runs no Slack link, so the route
  // itself fails once the task exists: the start stands, and says so. The route read the new task first: a wrong
  // thread id fails earlier, as "carries no task".
  await bb.storage.kv.set("slack:conversations", { D0ALEX: { kind: "im", roots: { "1797879799.564339": { task: null, how: "none" } } } });
  const started = await start(["D0ALEX:1797879799.564339"]);
  assert.equal(typeof started, "string", JSON.stringify(started));
  assert.equal(spawned.length, 1);
  assert.match(String(started), /Slack message D0ALEX:1797879799\.564339 is not routed to it \(The Slack link has not opened on this laptop/);
});

test("a change task starts on the light values and an answer task on the answer values", async (t) => {
  const { harness, spawned } = await host(t);
  for (const kind of ["change", "answer"]) {
    const started = await harness.callAgentTool("visor_chief_start", { goal: { fit: "none" }, project: "code", title: "Start a task", summary: "The work you asked for is done.", ask: "Fix the quote check", kind }, { threadId: CHIEF });
    assert.equal(typeof started, "string", JSON.stringify(started));
  }
  assert.deepEqual(spawned.map(runOf), [SESSIONS.light, SESSIONS.answer]);
});

test("a task whose tier rises takes its tier's values from its next turn", async (t) => {
  const { harness, updated } = await host(t);
  await call(harness, "visor_begin", { title: "Move the prices" }, { threadId: TASK });
  // A task the user started by hand takes the light values once it has a record.
  assert.deepEqual(updated.filter((each) => each.threadId === TASK).map(runOf), [SESSIONS.light]);
  await call(harness, "visor_ground", GROUNDING, { threadId: TASK });
  await call(harness, "visor_brief", BRIEF, { threadId: TASK });
  await call(harness, "visor_intent", { ask: "Move the prices", asStated: true }, { threadId: TASK });
  const proposed = await harness.callAgentTool(
    "visor_propose_plan",
    {
      intent: "The prices move.",
      context: [{ text: "The prices live in one table." }],
      approach: [{ text: "Move the prices with a migration." }],
      steps: [{ title: "Move the prices", owner: "claude", check: "They moved.", oneWay: true }],
      changesData: false, renames: [], realSystems: [],
      ...DRAWN, risk: { reversible: false, undo: "A revert leaves the moved rows.", reach: "Every price." },
      stakes: { approachOpen: false, wideReach: false },
      doubts: [{ claim: "The move is one migration.", holds: true, reason: "One table holds them." }],
    },
    { threadId: TASK },
  );
  assert.match(JSON.stringify(proposed), /heavy/);
  assert.deepEqual(updated.filter((each) => each.threadId === TASK).map(runOf), [SESSIONS.light, SESSIONS.heavy]);
});

test("the chief starts on the chief's values", async () => {
  const kv = new Map<string, unknown>();
  const spawned: Run[] = [];
  const bb = {
    storage: { kv: { get: async (key: string) => kv.get(key), set: async (key: string, value: unknown) => void kv.set(key, value) } },
    realtime: { publish: () => undefined },
    onDispose: () => undefined,
    events: { on: () => undefined },
    agents: { registerTool: () => undefined, configure: () => undefined },
    background: { schedule: () => undefined },
    sdk: { plugins: INSTALLED_HERE, threads: { spawn: async (args: Run) => (spawned.push(args), { id: CHIEF }) } },
  } as unknown as BbPluginApi;
  const deps = {
    bb,
    modeOf: async () => "full",
    sessions: async () => SESSIONS,
    runAs: async () => undefined,
    onSettingsChange: () => undefined,
    startedAs: async () => undefined,
  } as unknown as ChiefDeps;
  const chief = await createChief(deps);
  await chief.start("proj_code");
  assert.deepEqual(spawned.map(runOf), [SESSIONS.chief]);
});

test("a sessions setting that cannot be read is an error, never no values, a misspelt key included", () => {
  const ignored: string[][] = [];
  const told = (unknown: readonly string[]) => void ignored.push([...unknown]);
  assert.deepEqual(readSessions("{}", told), {});
  assert.throws(() => readSessions("{chief", told), /sessions setting cannot be read/);
  assert.throws(() => readSessions('{"chef":{"reasoningLevel":"high"}}', told), /sessions setting cannot be read/);
  assert.throws(() => readSessions('{"chief":{"effort":"high"}}', told), /sessions setting cannot be read/);
  assert.deepEqual(ignored, [[]]);
});

test("the chief is set to its values once, and again when they change", async (t) => {
  const { harness, updated } = await host(t);
  const chiefRuns = () => updated.filter((each) => each.threadId === CHIEF).map(runOf);
  // The plugin's load puts the chief on its values; no schedule runs.
  await until(chiefRuns, (runs) => runs.length === 1, "the chief put on its values at load");
  assert.deepEqual(chiefRuns(), [SESSIONS.chief]);
  await harness.setSettings({ sessions: JSON.stringify({ ...SESSIONS, chief: { model: "claude-opus-5-6", reasoningLevel: "xhigh" } }) });
  await until(chiefRuns, (runs) => runs.length === 2, "the chief put on the changed values");
  assert.deepEqual(chiefRuns(), [SESSIONS.chief, { model: "claude-opus-5-6", reasoningLevel: "xhigh" }]);
});

test("an effort the user picks for the chief in bb stays through a reload, the check and a setting change", async (t) => {
  const { harness: loaded, updated, asked, next } = await host(t);
  await until(() => updated.filter((each) => each.threadId === CHIEF).length, (count) => count === 1, "the chief put on its values at load");
  next.set(CHIEF, { model: "claude-opus-5-6", reasoningLevel: "max" });
  // A reload disposes the host it replaces and keeps its storage: the replacement removes it.
  const { harness } = await loaded.reload(plugin);
  t.after(() => harness.dispose());
  await harness.setSettings({ sessions: JSON.stringify({ ...SESSIONS, chief: { model: "claude-opus-5-6", reasoningLevel: "xhigh" } }) });
  // The change reads the chief's next values, finds the user's pick there, and keeps it.
  await until(() => asked.filter((id) => id === CHIEF).length, (count) => count === 1, "the chief's next values read on the setting's change");
  assert.deepEqual(updated.filter((each) => each.threadId === CHIEF).map(runOf), [SESSIONS.chief]);
  assert.deepEqual(next.get(CHIEF), { model: "claude-opus-5-6", reasoningLevel: "max" });
});

test("a model the user picks for a task in bb stays when its tier rises", async (t) => {
  const { harness, spawned, updated, next } = await host(t);
  await call(harness, "visor_chief_start", { goal: { fit: "none" }, project: "code", title: "Start a task", summary: "The work you asked for is done.", ask: "Move the prices", kind: "change" }, { threadId: CHIEF });
  const task = `thr_new${spawned.length}`;
  next.set(task, { model: "claude-fable-5-2", reasoningLevel: "medium" });
  await call(harness, "visor_begin", { title: "Move the prices" }, { threadId: task });
  await call(harness, "visor_ground", GROUNDING, { threadId: task });
  await call(harness, "visor_brief", BRIEF, { threadId: task });
  await call(harness, "visor_intent", { ask: "Move the prices", asStated: true }, { threadId: task });
  await proposeHeavy(harness, task);
  assert.deepEqual(updated.filter((each) => each.threadId === task), []);
  assert.deepEqual(next.get(task), { model: "claude-fable-5-2", reasoningLevel: "medium" });
});

test("a setting change reaches a task still on the plugin's values", async (t) => {
  const { harness, spawned, updated, next } = await host(t);
  await call(harness, "visor_chief_start", { goal: { fit: "none" }, project: "code", title: "Start a task", summary: "The work you asked for is done.", ask: "Move the prices", kind: "change" }, { threadId: CHIEF });
  const task = `thr_new${spawned.length}`;
  await call(harness, "visor_begin", { title: "Move the prices" }, { threadId: task });
  await call(harness, "visor_ground", GROUNDING, { threadId: task });
  await call(harness, "visor_brief", BRIEF, { threadId: task });
  await call(harness, "visor_intent", { ask: "Move the prices", asStated: true }, { threadId: task });
  await proposeHeavy(harness, task);
  assert.deepEqual(updated.filter((each) => each.threadId === task).map(runOf), [SESSIONS.heavy]);
  assert.deepEqual(next.get(task), SESSIONS.heavy);
});

test("a task the chief starts on the user's named effort runs on it with no sticky value, and keeps it when its tier rises", async (t) => {
  // One named run differs from the light values, and one equals them: both are the user's, and neither is moved.
  for (const named of [{ model: "claude-opus-5-6", reasoningLevel: "xhigh" }, SESSIONS.light]) await keepsNamed(t, named);
});
async function keepsNamed(t: TestContext, named: Run) {
  const { harness, spawned, updated } = await host(t);
  await call(harness, "visor_chief_start", { goal: { fit: "none" }, project: "code", title: "Start a task", summary: "The work you asked for is done.", ask: "Move the prices", kind: "change", ...named }, { threadId: CHIEF });
  const task = `thr_new${spawned.length}`;
  assert.deepEqual(runOf(spawned.at(-1) ?? {}), named);
  await call(harness, "visor_begin", { title: "Move the prices" }, { threadId: task });
  await call(harness, "visor_ground", GROUNDING, { threadId: task });
  await call(harness, "visor_brief", BRIEF, { threadId: task });
  await call(harness, "visor_intent", { ask: "Move the prices", asStated: true }, { threadId: task });
  await proposeHeavy(harness, task);
  // bb's thread update writes a sticky value that beats the user's later pick on every turn sent with none: the plugin writes none.
  assert.deepEqual(updated.filter((each) => each.threadId === task), []);
}
