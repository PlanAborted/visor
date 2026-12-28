// A swarm: one task that several sessions build at once. The chief starts its lead alone, whose plan holds the split:
// the plugin checks it, and the first one waits for approval.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { landsOn, planArtifactSchema, planSchema, storedTaskSchema, taskSchema, type SplitPart, type Swarm, type Task } from "../model/index.js";
import { planWaits } from "../read/asks.js";
import { sessionKindOf } from "../read/tier.js";
import { givesRefusal, splitProblem } from "../read/split.js";
import { readWaitEnd } from "../read/waits.js";
import plugin from "../server.js";
import { BRIEF, call, DRAWN, GROUNDING, listedOpen, refusal, SHAPED, workHost } from "./support/host.js";
import { commit, git } from "./support/repo.js";
import { TASK, taskOnMain } from "./support/task-on-main.js";

const CHIEF = "thr_chief";
const ASK = "Build the price list with a swarm";
const BRANCH = "swarm/thr_lead";
const LEAD = "thr_lead";
const part = (name: string, owns: string[], needs: SplitPart["needs"] = []): SplitPart => ({ name, builds: `The ${name}.`, repo: null, owns, needs });
/** The page takes the store's commits, and the search rests on neither. */
const SPLIT = [part("store", ["src/store"]), part("page", ["src/page"], [{ part: "store", step: "Serve the prices" }]), part("search", ["src/search"])];

test("a split is refused when two parts claim one file with no order between them, and each other fault is named", () => {
  assert.equal(splitProblem(SPLIT), null);
  assert.match(splitProblem([part("store", ["src/store"]), part("page", ["src/store/prices.ts", "src/page"])])!, /store and page both claim src\/store:/);
  assert.match(splitProblem([part("page", ["src/store/prices.ts"]), part("store", ["src/store"])])!, /both claim src\/store\/prices\.ts/);
  assert.equal(splitProblem([part("a", ["src/store"]), part("b", ["src/store-page"])]), null, "a longer name is no folder inside");
  // One that needs the other, through a third, comes after it: they never change the file at once.
  assert.equal(splitProblem([part("a", ["x"]), part("b", ["y"], [{ part: "a", step: "A" }]), part("c", ["x"], [{ part: "b", step: "B" }])]), null);
  assert.match(splitProblem([part("a", ["x"], [{ part: "z", step: "Z" }]), part("b", ["y"])])!, /a needs z, which is no part/);
  assert.match(splitProblem([part("a", ["x"], [{ part: "b", step: "B" }]), part("b", ["y"], [{ part: "a", step: "A" }])])!, /no order builds them/);
  assert.match(splitProblem([part("a", ["x"]), part("a", ["y"])])!, /Two parts are named a/);
  assert.match(splitProblem([part("a", ["x"])])!, /two parts at least/);
  assert.equal(splitProblem([{ ...part("a", ["package.json"]), repo: "api" }, { ...part("b", ["package.json"]), repo: "web" }]), null, "one path in two repos is two files");
});

test("a wait on a part's step holds while that part has no plan, and ends once the step is done", () => {
  const at = (steps: object[]) => ({ thread: { archivedAt: null }, task: taskSchema.parse({ steps }) });
  const wait = { until: "step" as const, step: "Serve the prices" };
  assert.equal(readWaitEnd(wait, at([])), null);
  assert.equal(readWaitEnd(wait, at([{ title: "Serve the prices", owner: "claude", state: "doing" }])), null);
  assert.match(readWaitEnd(wait, at([{ title: "Serve the prices", owner: "claude", state: "done" }]))!, /marked its step/);
  assert.match(readWaitEnd(wait, at([{ title: "Another step", owner: "claude" }]))!, /dropped its step/);
});

const PLAN = {
  intent: "The shop shows its price list.",
  context: [{ text: "The shop shows no price." }],
  approach: [{ text: "A store serves the prices and a page lists them." }],
  steps: [{ title: "Bring the parts together", owner: "claude", check: "The list loads." }],
  changesData: false, renames: [], realSystems: [],
  ...DRAWN, risk: { reversible: true, undo: "A revert undoes it.", reach: "One page." },
  stakes: { approachOpen: false, wideReach: false },
};

test("a swarm's first split waits at every tier, and a later one waits only when it is no longer what was approved", () => {
  const plan = (more: object = {}) => planSchema.parse({ ...PLAN, split: SPLIT, ...more });
  const kept = (status: string, body = plan()) => planArtifactSchema.parse({ kind: "plan", version: 1, status, body });
  const swarm = (split: SplitPart[]): Swarm => ({ branch: BRANCH, split, threads: {}, startedAt: null, landed: [], work: false, failedRuns: [] });
  for (const level of ["light", "medium", "heavy"] as const) {
    assert.match(planWaits(null, plan(), level, swarm([]))!, /first split waits/, level);
    assert.equal(planWaits(kept("approved"), plan({ split: SPLIT.slice(0, 2) }), level, swarm(SPLIT)), null, level);
  }
  assert.match(planWaits(kept("approved"), plan({ intent: "The shop sells online." }), "medium", swarm(SPLIT))!, /changes the intent/);
  assert.match(planWaits(kept("approved"), plan({ risk: { ...PLAN.risk, reversible: false } }), "heavy", swarm(SPLIT))!, /no longer undoes/);
  // Two plans that a revert does not undo: the second adds a one-way step the user never read.
  const oneWay = (...titles: string[]) => plan({ risk: { ...PLAN.risk, reversible: false }, steps: titles.map((title) => ({ title, owner: "claude", check: "It is done.", oneWay: true })) });
  assert.match(planWaits(kept("approved", oneWay("Drop the old column")), oneWay("Drop the old column", "Email every customer"), "medium", swarm(SPLIT))!, /adds a step that a revert does not undo: Email every customer/);
  assert.equal(planWaits(kept("approved", oneWay("Drop the old column")), oneWay("Drop the old column"), "medium", swarm(SPLIT)), null);
  // The change that made a split wait is still in the plan that waits: the same text again does not pass.
  const other = plan({ intent: "The shop sells online." });
  for (const status of ["waiting", "sent-back"]) assert.match(planWaits(kept(status, other), other, "medium", swarm(SPLIT))!, /not approved/, status);
});

/** A chief on a project, and the lead of the swarm its start made. */
async function chiefOn(t: TestContext, project: Record<string, unknown> = {}) {
  const spawned: { prompt: string; reasoningLevel?: string }[] = [];
  const threadOf = (id: string) => ({ id, title: id, projectId: "proj_shop", environmentId: "env_1", parentThreadId: id === CHIEF ? null : CHIEF, status: "idle", archivedAt: null, createdAt: 1 });
  const { bb, harness } = workHost(t, {
    settings: { projects: JSON.stringify({ "/code/shop": { landing: "main", check: "true", quickCheck: "true", ...project }, "/code/site": { landing: "main", check: "true", quickCheck: "true", work: true } }), sessions: JSON.stringify({ lead: { reasoningLevel: "high" }, medium: { reasoningLevel: "medium" } }), resetAt: 0 },
    experimental_callHostRpc: ({ method }: { method: string }) => {
      if (method === "repoRoot") return { root: "/code/shop", checkout: "/code/shop", name: "shop", branch: "main" };
      if (method === "missingFiles") return { missing: ["bb-plugin-visor/package.json"] };
      if (method === "readFiles") return { files: [] };
      throw new Error(`no host method ${method} in this test`);
    },
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => threadOf(threadId),
        list: listedOpen,
        interactions: { list: async () => [] },
        timeline: async () => ({ rows: [{ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text: ASK, createdAt: 1 }], timelinePage: { olderCursor: null } }),
        update: async () => ({}),
        spawn: async (args: { prompt: string }) => (spawned.push(args), { id: LEAD }),
        send: async () => ({}),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: "/code/shop" }) },
      projects: { list: async () => [{ id: "proj_shop", name: "shop", sources: [{ type: "local_path", hostId: "host_1", path: "/code/shop", isDefault: true }] }, { id: "proj_site", name: "site", sources: [{ type: "local_path", hostId: "host_1", path: "/code/site", isDefault: true }] }] },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await plugin(bb);
  const input = (more: object) => ({ goal: { fit: "none" }, project: "shop", title: "Show the price list", summary: "The shop shows its price list.", ask: "Build the price list", kind: "change", quote: ASK, swarm: true, ...more });
  const asChief = { threadId: CHIEF };
  const asLead = { threadId: LEAD };
  const taskNow = async () => (await harness.callRpc("task_get", asLead)) as Task;
  /** The lead's work up to its agreed intent. */
  const agreed = async () => {
    await call(harness, "visor_chief_start", input({}), asChief);
    await call(harness, "visor_begin", { title: "Show the price list" }, asLead);
    await call(harness, "visor_ground", GROUNDING, asLead);
    await call(harness, "visor_brief", BRIEF, asLead);
    await call(harness, "visor_intent", { ask: "Show the price list in the shop", asStated: true }, asLead);
  };
  return {
    harness, spawned, taskNow, agreed,
    start: (more: object = {}) => call(harness, "visor_chief_start", input(more), asChief),
    refusedStart: (more: object) => refusal(harness, "visor_chief_start", input(more), asChief),
    propose: (more: object = {}) => call(harness, "visor_propose_plan", { ...PLAN, ...SHAPED, split: SPLIT, ...more }, asLead),
    refusedPlan: (more: object) => refusal(harness, "visor_propose_plan", { ...PLAN, ...SHAPED, split: SPLIT, ...more }, asLead),
    decide: async () => {
      await harness.callAgentTool("visor_chief_tasks", { task: LEAD }, asChief);
      return harness.callAgentTool("visor_chief_decide", { goal: { fit: "none" }, task: LEAD, decision: "approve", reason: "It serves the agreed intent." }, asChief);
    },
  };
}

test("the chief starts one lead at high effort, on the user's words alone", async (t) => {
  const { start, refusedStart, spawned, taskNow } = await chiefOn(t);
  assert.match(await refusedStart({ quote: null }), /never starts on its own/);
  assert.match(await refusedStart({ quick: true }), /no quick change/);
  assert.match(await refusedStart({ kind: "answer" }), /starts only a change task/);
  assert.equal(spawned.length, 0);
  assert.match(await start(), /that leads a swarm on thread thr_lead/);
  assert.equal(spawned.length, 1);
  assert.equal(spawned[0]!.reasoningLevel, "high");
  assert.match(spawned[0]!.prompt, /You lead a swarm/);
  const task = await taskNow();
  assert.deepEqual([task.swarm, task.part, task.tier?.level, sessionKindOf(task)], [{ branch: BRANCH, split: [], threads: {}, startedAt: null, landed: [], work: false, failedRuns: [] }, null, "medium", "lead"]);
});

test("a lead's split is checked, waits on the user, and a later one with the same intent applies at once", async (t) => {
  const { harness, agreed, propose, refusedPlan, taskNow, decide } = await chiefOn(t);
  await agreed();
  assert.match(await refusedPlan({ split: [] }), /give split/);
  assert.match(await refusedPlan({ split: [part("store", ["src"]), part("page", ["src/page"])] }), /both claim src:/);
  const bare = await refusedPlan({ design: null, doubts: [] });
  assert.match(bare, /splits the work over several sessions, and names no other shape/);
  assert.match(bare, /Several sessions build on this split\. Spawn one doubt-pass agent/);
  assert.match(await propose(), /first split waits/);
  assert.deepEqual([(await taskNow()).plan?.status, (await taskNow()).swarm?.split], ["waiting", []], "no split is in force before it is approved");
  const off = await decide();
  assert.equal(typeof off === "object" && "isError" in off && off.isError, true, "with Automatic Off the split is the user's");
  await harness.callRpc("plan_decide", { threadId: LEAD, version: 1, decision: "approve", choices: [], note: null });
  assert.deepEqual((await taskNow()).swarm?.split, SPLIT);
  const wider = [...SPLIT, part("export", ["src/export"])];
  assert.match(await propose({ split: wider, revision: "The export is work of its own." }), /applies now/);
  assert.deepEqual((await taskNow()).swarm?.split, wider);
  assert.match(await propose({ intent: "The shop sells online.", revision: "The user wants to sell." }), /changes the intent/);
  assert.deepEqual((await taskNow()).swarm?.split, wider, "a split that waits changes nothing in force");
});

test("under Automatic the chief approves a first split, and never one of a work folder", async (t) => {
  for (const work of [false, true]) {
    const { harness, agreed, propose, decide, taskNow } = await chiefOn(t, { work });
    await agreed();
    await harness.callRpc("chief_automatic", { on: true });
    await propose();
    const result = await decide();
    const { plan, swarm } = await taskNow();
    assert.deepEqual([plan?.status, plan?.by, swarm?.split.length], work ? ["waiting", "user", 0] : ["approved", "chief", 3], JSON.stringify(result));
  }
});

test("a split that takes in a repo of a work folder waits on the user, and the chief decides nothing of that swarm from then on", async (t) => {
  const { harness, agreed, propose, decide, taskNow } = await chiefOn(t);
  await agreed();
  await harness.callRpc("chief_automatic", { on: true });
  await propose();
  await decide();
  assert.deepEqual([(await taskNow()).plan?.status, (await taskNow()).work], ["approved", false]);
  assert.match(await propose({ split: [...SPLIT, { ...part("header", ["src/header"]), repo: "site" }], revision: "The site shows the list too." }), /takes in a repo of a work folder/);
  await decide();
  const { plan, swarm, work } = await taskNow();
  assert.deepEqual([plan?.status, swarm?.split.length, swarm?.work, work], ["waiting", 3, true, true]);
});

test("a task that leads no swarm gives no split", async (t) => {
  const { harness } = await taskOnMain(t);
  assert.match(await refusal(harness, "visor_propose_plan", { ...PLAN, split: SPLIT, revision: "Split it." }, { threadId: TASK }), /leads no swarm/);
});

test("a part reports only once each part it needs landed", async (t) => {
  const { worktree, bb, checkout, report } = await taskOnMain(t);
  git(checkout, "branch", BRANCH);
  const stored = (await bb.storage.kv.get(`task:${TASK}`)) as object;
  await bb.storage.kv.set(`task:${TASK}`, { ...stored, part: { lead: LEAD, repo: null, branch: BRANCH, name: "page", owns: ["src/page"], gives: [], needs: [{ part: "store", thread: "thr_store" }] } });
  commit(worktree, "PRICES.md", "a price\n");
  const store = { land: null as unknown };
  await bb.storage.kv.set("task:thr_store", taskSchema.parse(store));
  await assert.rejects(report({ landTitle: null }), /store \(thr_store\), not landed on swarm\/thr_lead yet/);
  await bb.storage.kv.set("task:thr_store", taskSchema.parse({ land: { state: "landed", tries: 1, detail: null, commits: [], ranBy: null, stages: [], ahead: null, line: null, lines: [], at: 1 } }));
  assert.ok((await report({ landTitle: null })) > 0);
});

test("a stored part that cannot be read never reads as a task that lands on main", () => {
  const read = (part: unknown) => storedTaskSchema.shape.part.parse(part);
  assert.equal(read(undefined), null);
  assert.equal(read(null), null);
  assert.equal(landsOn({ part: read({ branch: BRANCH }) }), "visor-unread-part");
});

test("a part's plan is refused until it names the step another part waits on", async (t) => {
  assert.equal(givesRefusal(["Serve the prices"], ["Serve the prices", "Show them"]), null);
  const { harness, bb } = await taskOnMain(t);
  const stored = (await bb.storage.kv.get(`task:${TASK}`)) as Record<string, unknown> & { plan: { body: Record<string, unknown> } };
  await bb.storage.kv.set(`task:${TASK}`, { ...stored, part: { lead: LEAD, repo: null, branch: BRANCH, name: "store", owns: ["src/store"], gives: ["Serve the prices"], needs: [] } });
  const { diagram: _diagram, ...body } = stored.plan.body;
  assert.match(await refusal(harness, "visor_propose_plan", { ...body, revision: "The page waits." }, { threadId: TASK }), /your step "Serve the prices": give the plan a step with exactly that title/);
});
