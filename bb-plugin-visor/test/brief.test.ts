// A task's brief: what the task is about, which its session writes once after it reads the ticket. The user reads it
// before any question, so the plugin refuses a question without it; the chief reads it to explain the task.
// bb is the SDK's fake host.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { interviewSchema, type Brief, type Task } from "../model/index.js";
import { briefOpensOf } from "../read/brief.js";
import plugin from "../server.js";
import { GO, REASONS, BRIEF, call, GROUNDING, refusal, workHost } from "./support/host.js";

const CHIEF = "thr_chief";
const TASK = "thr_task";
const ASK = "Add an export of the time entries";
const QUESTION = { ...REASONS, plain: "Which kind of file do you want?", question: "Which format does the export use?", options: [{ label: "CSV", effect: "A spreadsheet opens it." }, { label: "JSON", effect: "A script reads it." }], rests: ["today"] };
const USER_BRANCH = { id: "format", title: "The format", plain: "Which kind of file do you want?", question: "Which format does the export use?", why: "It decides who can open it.", changes: [{ answer: "CSV", effect: "A shop owner opens it in a spreadsheet." }, { answer: "PDF", effect: "A shop owner prints it, and cannot sort it." }], take: "CSV, which a spreadsheet opens.", rests: ["today"] };
const SESSION_BRANCH = { ...USER_BRANCH, id: "today", whose: "session" };

async function host(t: TestContext) {
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        interactions: { list: async () => [] },
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, projectId: "proj_api", parentThreadId: CHIEF, status: "idle", archivedAt: null }),
        timeline: async () => ({ rows: [{ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text: ASK, createdAt: 1 }], timelinePage: { olderCursor: null } }),
        list: async ({ threadIds = [] }: { threadIds?: string[] }) => threadIds.map((id) => ({ id, archivedAt: null, activity: { activeBackgroundCommandCount: 0, activeBackgroundAgentCount: 0 } })),
        update: async () => ({}),
        spawn: async () => ({ id: "thr_mechanic" }),
        send: async () => ({}),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [{ id: "proj_api", name: "api", sources: [{ type: "local_path", hostId: "host_1", path: "/code/api", isDefault: true }] }] },
    } as never,
    settings: { projects: JSON.stringify({}) },
    experimental_callHostRpc: ({ method }) => {
      if (method === "repoRoot") return { root: "/code/api", checkout: "/code/api", name: "api", branch: "main" };
      throw new Error(`no host method ${method} in this test`);
    },
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await plugin(bb);
  return harness;
}

test("the brief comes first: visor_ask and every visor_intent, an ask taken as stated included, are refused before it", async (t) => {
  const harness = await host(t);
  const on = { threadId: TASK };
  // A thread with no task yet has no brief either.
  assert.match(await refusal(harness, "visor_ask", QUESTION, on), /Write the task's brief with visor_brief first/);
  await call(harness, "visor_begin", { title: "Add the export" }, on);
  assert.match(await refusal(harness, "visor_ask", QUESTION, on), /Write the task's brief with visor_brief first/);
  assert.match(await refusal(harness, "visor_intent", { ask: ASK, branches: [USER_BRANCH] }, on), /Write the task's brief with visor_brief first/);
  // Every pane of the task draws the brief, so even an ask taken as stated, or a fact of the session's, waits for it.
  assert.match(await refusal(harness, "visor_intent", { ask: ASK, asStated: true }, on), /Write the task's brief with visor_brief first/);
  assert.match(await refusal(harness, "visor_intent", { ask: ASK, branches: [SESSION_BRANCH] }, on), /Write the task's brief with visor_brief first/);
  assert.match(await refusal(harness, "visor_go", { ...GO, command: "true", folder: process.cwd(), why: "Run the check once." }, on), /Write the task's brief with visor_brief first/);
  await call(harness, "visor_ground", GROUNDING, on);
  await call(harness, "visor_brief", BRIEF, on);
  await call(harness, "visor_intent", { ask: ASK, branches: [SESSION_BRANCH, USER_BRANCH] }, on);
  await call(harness, "visor_ask", QUESTION, on);
});

test("the brief is written once; a second version says why, and visor_show and visor_chief_tasks give it whole", async (t) => {
  const harness = await host(t);
  const on = { threadId: TASK };
  await call(harness, "visor_begin", { title: "Add the export" }, on);
  await call(harness, "visor_ground", GROUNDING, on);
  const where = { epic: "Time tracking", screen: { name: "Month view", figma: "https://www.figma.com/design/abc?node-id=1-2" }, before: [{ key: "SHOP-1", what: "Store the time entries." }], after: [] };
  await call(harness, "visor_brief", { ...BRIEF, where, links: [{ label: "The ticket", url: "https://example.atlassian.net/browse/SHOP-2" }] }, on);
  assert.match(await refusal(harness, "visor_brief", BRIEF, on), /written already \(v1\).*revision/);
  await call(harness, "visor_brief", { ...BRIEF, where, revision: "The ticket now names the month view." }, on);
  const shown = JSON.parse(await call(harness, "visor_show", {}, on)) as { brief: Brief };
  assert.equal(shown.brief.version, 2);
  assert.equal(shown.brief.revision, "The ticket now names the month view.");
  assert.equal(shown.brief.where.screen?.figma, "https://www.figma.com/design/abc?node-id=1-2");
  assert.equal(shown.brief.problem, BRIEF.problem);
  const read = JSON.parse(await call(harness, "visor_chief_tasks", { task: TASK }, { threadId: CHIEF })) as { brief: Brief };
  assert.deepEqual(read.brief, shown.brief);
});

test("a brief of a task with no ticket, epic or screen holds only what the task has", async (t) => {
  const harness = await host(t);
  const on = { threadId: TASK };
  await call(harness, "visor_begin", { title: "Tidy the notes" }, on);
  await call(harness, "visor_ground", GROUNDING, on);
  await call(harness, "visor_brief", { problem: "The notes repeat one rule in three files.", build: "One file holds the rule." }, on);
  const { brief } = JSON.parse(await call(harness, "visor_show", {}, on)) as { brief: Brief };
  assert.deepEqual([brief.where, brief.words, brief.links, brief.revision], [{ epic: null, screen: null, before: [], after: [] }, [], [], null]);
});

test("a mechanic task refuses a brief: it asks no question", async (t) => {
  const harness = await host(t);
  await call(harness, "visor_chief_start", { goal: { fit: "none" }, project: "api", title: "Start a task", summary: "The work you asked for is done.", ask: ASK, kind: "mechanic", quote: ASK }, { threadId: CHIEF });
  assert.match(await refusal(harness, "visor_brief", BRIEF, { threadId: "thr_mechanic" }), /This is a mechanic task/);
});

test("a question of the user's says itself in plain words and what each answer changes; a fact of the session's needs neither", async (t) => {
  const harness = await host(t);
  const on = { threadId: TASK };
  await call(harness, "visor_begin", { title: "Add the export" }, on);
  await call(harness, "visor_ground", GROUNDING, on);
  await call(harness, "visor_brief", BRIEF, on);
  const { plain: _plain, ...technical } = QUESTION;
  await assert.rejects(harness.callAgentTool("visor_ask", technical, on), /plain: Invalid input/);
  // The recommended option says why it is recommended, and the question why it comes now and what its row says.
  for (const field of ["reason", "whyNow", "short"] as const) {
    const { [field]: _left, ...without } = QUESTION;
    await assert.rejects(harness.callAgentTool("visor_ask", without, on), new RegExp(`${field}: Invalid input`));
  }
  const { changes: _changes, ...unchanged } = USER_BRANCH;
  await assert.rejects(harness.callAgentTool("visor_intent", { ask: ASK, branches: [unchanged] }, on), /gives plain .* and changes/);
  // changes compares the answers: one row, or a sentence, compares nothing.
  const oneRow = { ...USER_BRANCH, changes: USER_BRANCH.changes.slice(0, 1) };
  await assert.rejects(harness.callAgentTool("visor_intent", { ask: ASK, branches: [oneRow] }, on), /at least 2/);
  await assert.rejects(harness.callAgentTool("visor_intent", { ask: ASK, branches: [{ ...USER_BRANCH, changes: "A CSV opens in a spreadsheet." }] }, on), /changes/);
  const { plain: _p, changes: _c, ...fact } = SESSION_BRANCH;
  await call(harness, "visor_intent", { ask: ASK, branches: [fact, USER_BRANCH] }, on);
  await call(harness, "visor_ask", QUESTION, on);
  const shown = JSON.parse(await call(harness, "visor_show", {}, on)) as { interview: { branches: { id: string; plain: string | null; changes: unknown }[] }; openDecisions: { plain: string | null }[] };
  const format = shown.interview.branches.find((each) => each.id === "format");
  assert.deepEqual([format?.plain, format?.changes], [USER_BRANCH.plain, USER_BRANCH.changes.map((row) => ({ ...row, rests: [], isTake: false, replaces: false }))]);
  assert.equal(shown.openDecisions[0]?.plain, QUESTION.plain);
  const kept = ((await harness.callRpc("task_get", on)) as Task).decisions[0];
  assert.deepEqual([kept?.whyNow, kept?.reason, kept?.short], [QUESTION.whyNow, QUESTION.reason, QUESTION.short]);
});

test("the brief opens until the intent is settled, and folds once it is agreed or taken as stated", () => {
  const stated = { ask: ASK, asStated: false, branches: [], changedAt: 10, statedAt: 20, understanding: { purpose: "The shop exports.", done: ["A file opens."], notWanted: [], touches: [] } };
  const read = (interview: unknown) => briefOpensOf({ interview: interview === null ? null : interviewSchema.parse(interview) });
  assert.equal(read(null), true, "no interview yet");
  assert.equal(read({ ...stated, agreed: null }), true, "written back, not agreed");
  assert.equal(read({ ...stated, agreed: { quote: "Yes", at: 30 } }), false, "agreed");
  assert.equal(read({ ask: ASK, asStated: true, branches: [], changedAt: 10 }), false, "taken as stated");
  assert.equal(read({ ...stated, changedAt: 40, agreed: { quote: "Yes", at: 30 } }), true, "changed after the yes");
});

test("a question mapped before the rows keeps its sentence of what changes", () => {
  const branch = interviewSchema.parse({ ask: ASK, branches: [{ id: "format", question: "Which format?", take: "CSV.", changes: "A CSV opens in a spreadsheet." }] }).branches[0];
  assert.equal(branch?.changes, "A CSV opens in a spreadsheet.");
});
