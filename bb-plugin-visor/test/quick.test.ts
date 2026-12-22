// The quick tier from the chief's start: an ask that names its change in the user's own projects starts quick, with
// no grounding or brief, and a work folder's ask keeps the whole flow. bb is the SDK's fake host.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { taskSchema } from "../model/index.js";
import { panesOf } from "../read/move.js";
import plugin from "../server.js";
import { BRIEF, DRAWN, GROUNDING, call, refusal, workHost } from "./support/host.js";

const CHIEF = "thr_chief";
const TASK = "thr_new1";
const SETUP = "/code/setup";
const ASK = "Make the ticket key in the thread list plain text";

async function host(t: TestContext, projects = "{}") {
  const spawned: { environment: unknown; prompt?: string; title?: string }[] = [];
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, projectId: "proj_setup", parentThreadId: CHIEF, status: "idle", archivedAt: null }),
        timeline: async () => ({ rows: [{ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text: ASK, createdAt: 1 }], timelinePage: { olderCursor: null } }),
        list: async () => [],
        update: async () => ({}),
        spawn: async (args: { environment: unknown; prompt?: string; title?: string }) => (spawned.push(args), { id: `thr_new${spawned.length}` }),
        send: async () => ({}),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [{ id: "proj_setup", name: "setup", sources: [{ type: "local_path", hostId: "host_1", path: SETUP, isDefault: true }] }] },
    } as never,
    settings: { projects },
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await plugin(bb);
  // The task as the panes read it: the interview is kept under its own key.
  const task = async () => taskSchema.parse({ ...(await bb.storage.kv.get<object>(`task:${TASK}`)), interview: (await bb.storage.kv.get(`interview:${TASK}`)) ?? null });
  return { harness, spawned, task };
}

test("a change the chief flags quick starts at the quick tier, and sizes with no grounding or brief", async (t) => {
  const { harness, task } = await host(t);
  assert.match(await call(harness, "visor_chief_start", { goal: { fit: "none" }, project: "setup", title: "Start a task", summary: "The work you asked for is done.", ask: ASK, kind: "change", quote: ASK, quick: true }, { threadId: CHIEF }), /Started a change task at the quick tier/);
  assert.equal((await task()).tier?.level, "quick");
  assert.match(await call(harness, "visor_begin", { title: "Plain ticket keys" }, { threadId: TASK }), /stages\/quick\.md/);
  await call(harness, "visor_intent", { ask: ASK, asStated: true }, { threadId: TASK });
  const plan = {
    intent: "The thread list shows each ticket key as plain text.",
    steps: [{ title: "Make the key plain text", owner: "claude", check: "The sidebar shows the key as text." }],
    ...DRAWN, risk: { reversible: true, undo: "A revert undoes it.", reach: "The thread list only." },
    stakes: { approachOpen: false, wideReach: false, named: true },
    changesData: false,
    renames: [], realSystems: [],
  };
  assert.match(await call(harness, "visor_propose_plan", plan, { threadId: TASK }), /Plan v1 \(quick\) proceeds/);
  const sized = await task();
  assert.equal(sized.tier?.level, "quick");
  assert.deepEqual(panesOf(sized), ["intent", "plan"]);
});

test("a long ask starts its task whole: the /run-task prompt and the recorded intent hold every character", async (t) => {
  const { harness, spawned, task } = await host(t);
  const long = `${ASK}. ${"Keep the key at /code/setup/app/Sidebar.tsx, as the user decided on 2026-11-28. ".repeat(80)}`.trim();
  assert.ok(long.length > 5000);
  assert.match(await call(harness, "visor_chief_start", { goal: { fit: "none" }, project: "setup", title: "Start a task", summary: "The work you asked for is done.", ask: long, kind: "change", quote: ASK, quick: true }, { threadId: CHIEF }), /Started a change task/);
  assert.equal(spawned[0]?.prompt, `/run-task ${long}`);
  await call(harness, "visor_begin", { title: "Plain ticket keys" }, { threadId: TASK });
  await call(harness, "visor_intent", { ask: long, asStated: true }, { threadId: TASK });
  assert.equal((await task()).interview?.ask, long);
});

test("a task the chief starts carries the chief's few words as its title from its start, and a title too wide for the sidebar is refused", async (t) => {
  const { harness, spawned } = await host(t);
  const start = { goal: { fit: "none" }, project: "setup", summary: "The work you asked for is done.", ask: ASK, kind: "change", quote: ASK };
  assert.match(await refusal(harness, "visor_chief_start", { ...start, title: "Make the ticket key in the thread list plain text everywhere" }, { threadId: CHIEF }), /fit on one line of the sidebar/);
  assert.equal(spawned.length, 0);
  assert.match(await call(harness, "visor_chief_start", { ...start, title: "Plain ticket keys" }, { threadId: CHIEF }), /Started a change task/);
  assert.equal(spawned[0]?.title, "Plain ticket keys");
});

test("a quick task whose plan does not name its change grounds and writes its brief, then rises to light", async (t) => {
  const { harness, task } = await host(t);
  await call(harness, "visor_chief_start", { goal: { fit: "none" }, project: "setup", title: "Start a task", summary: "The work you asked for is done.", ask: ASK, kind: "change", quote: ASK, quick: true }, { threadId: CHIEF });
  await call(harness, "visor_begin", { title: "Plain ticket keys" }, { threadId: TASK });
  await call(harness, "visor_intent", { ask: ASK, asStated: true }, { threadId: TASK });
  const unnamed = {
    intent: "The thread list shows each ticket key as plain text.",
    steps: [{ title: "Make the key plain text", owner: "claude", check: "The sidebar shows the key as text." }],
    ...DRAWN, risk: { reversible: true, undo: "A revert undoes it.", reach: "The thread list only." },
    stakes: { approachOpen: false, wideReach: false, named: false },
    changesData: false,
    renames: [], realSystems: [],
  };
  assert.match(await refusal(harness, "visor_propose_plan", unnamed, { threadId: TASK }), /This task is light, not quick.*write its brief/);
  assert.equal((await task()).tier?.level, "quick");
  await call(harness, "visor_ground", GROUNDING, { threadId: TASK });
  await call(harness, "visor_brief", BRIEF, { threadId: TASK });
  await call(harness, "visor_propose_plan", unnamed, { threadId: TASK });
  assert.equal((await task()).tier?.level, "light");
});

test("the chief cannot flag quick in a work folder, nor on a task that is not a change", async (t) => {
  const work = await host(t, JSON.stringify({ [SETUP]: { work: true } }));
  assert.match(await refusal(work.harness, "visor_chief_start", { goal: { fit: "none" }, project: "setup", title: "Start a task", summary: "The work you asked for is done.", ask: ASK, kind: "change", quote: ASK, quick: true }, { threadId: CHIEF }), /is a work folder/);
  assert.equal(work.spawned.length, 0);
  // Without the flag, the work folder's task starts with no tier, and keeps the whole flow.
  await call(work.harness, "visor_chief_start", { goal: { fit: "none" }, project: "setup", title: "Start a task", summary: "The work you asked for is done.", ask: ASK, kind: "change", quote: ASK }, { threadId: CHIEF });
  assert.equal((await work.task()).tier, null);
  const own = await host(t);
  assert.match(await refusal(own.harness, "visor_chief_start", { goal: { fit: "none" }, project: "setup", title: "Start a task", summary: "The work you asked for is done.", ask: ASK, kind: "answer", quote: ASK, quick: true }, { threadId: CHIEF }), /quick flags only a change task/);
});
