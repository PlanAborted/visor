// The Automatic switch through the real plugin: the user's press sets it, and the chief's
// decisions under it run the panes' own handlers, recorded as the chief's with its reason,
// never as the user's. bb is the SDK's fake host, with the chief and one child task.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { makeThreadResponse } from "@get-bb/plugin-sdk/testing";

import { taskSchema, type DecisionRecord, type Task } from "../model/index.js";
import { AGREED_BY_CHIEF } from "../read/interview.js";
import plugin from "../server.js";
import { until } from "./support/until.js";
import { briefed, call, DRAWN, listedOpen, workHost } from "./support/host.js";

const CHIEF = "thr_chief";
const TASK = "thr_task";
const SETUP = "/code/visor";
const BUILT = { outcome: "The page lists each price.", approach: ["A page reads the prices."], changes: [{ text: "A price list." }], tryIt: ["Open the page."], visible: false, checks: [{ command: "npm test", passed: true, saw: "9 pass" }] };
const DRIFT = { text: "A second page.", why: "It was quick." };
const LIGHT = { level: "light", why: "one repo that a revert undoes" };
const PLAN = {
  intent: "The page lists each price.",
  context: [{ text: "No list exists." }],
  approach: [{ text: "Add the list." }],
  steps: [{ title: "Add the list", owner: "claude" }],
  ...DRAWN, risk: { reversible: true, undo: "A revert undoes it.", reach: "The shop only." },
  decisions: [{ plain: "Should the cheapest show first?", question: "Sort by price?", options: [{ label: "Yes", effect: "Cheapest first." }, { label: "No", effect: "By name." }] }],
};

/** The host's landing ends in order, each as a wait reads it; once none is left, it lands. */
async function host(t: TestContext, task: Task, project: Record<string, unknown> = {}, projects?: string, landEnds: unknown[] = []) {
  const landed: string[] = [];
  /** What reached the chief's thread, each message as one text. */
  const toChief: string[] = [];
  /** What reached the task's own thread. */
  const toTask: string[] = [];
  /** Each thread's status as bb reads it: idle unless a test sets it. */
  const status: Record<string, string> = {};
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        interactions: { list: async () => [] },
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, projectId: "proj_setup", environmentId: "env_task", parentThreadId: threadId === CHIEF ? null : CHIEF, status: status[threadId] ?? "idle", archivedAt: null }),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
        context: async () => ({ usage: null }),
        list: listedOpen,
        update: async () => ({}),
        send: async ({ threadId, input }: { threadId: string; input: { text: string }[] }) => {
          (threadId === CHIEF ? toChief : toTask).push(input.map((each) => each.text).join("\n"));
          return {};
        },
        archive: async () => ({ archivedThreadIds: [] }),
      },
      projects: { list: async () => [{ id: "proj_setup", name: "visor", sources: [{ type: "local_path", hostId: "host_1", path: SETUP }] }] },
      environments: { get: async () => ({ id: "env_task", hostId: "host_1", path: "/worktrees/task", managed: true, isWorktree: true, defaultBranch: "main" }) },
    } as never,
    settings: { projects: projects ?? JSON.stringify({ [SETUP]: { landing: "main", check: "none", ...project } }) },
    experimental_callHostRpc: ({ method, input }) => {
      if (method === "repoRoot") return { root: "/worktrees/task", checkout: SETUP, name: "visor", branch: "task" };
      if (method === "land") return (landed.push(TASK), { state: "started" });
      if (method === "landWait") return landEnds.shift() ?? { state: "landed", commits: [{ repo: "visor", commit: "abc1234" }] };
      if (method === "readFiles") return { files: [{ path: RULES_FILE, text: (input as { paths: string[] }).paths[0] === RULES_FILE ? "One page per task, always." : null }] };
      if (method === "workLeft") return { branch: "task", base: "main", files: 0, commits: 0 };
      if (method === "checkStart") return { files: 0, commit: "abc1234", job: { state: "ended", exit: 0, output: "ok" } };
      if (method === "checkWait") return { state: "ended", exit: 0, output: "ok" };
      throw new Error(`no host method ${method} in this test`);
    },
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await bb.storage.kv.set("index", [TASK]);
  await bb.storage.kv.set(`task:${TASK}`, task);
  await plugin(bb);
  /** The chief decides a version it read: it reads the task first, as its instructions say. */
  const decide = async (given: Record<string, unknown>) => {
    await harness.callAgentTool("visor_chief_tasks", { task: TASK }, { threadId: CHIEF });
    return harness.callAgentTool("visor_chief_decide", { goal: { fit: "none" }, task: TASK, reason: "It serves the agreed intent.", ...given }, { threadId: CHIEF });
  };
  const taskNow = async () => (await harness.callRpc("task_get", { threadId: TASK })) as Task;
  const records = async () => (await harness.callRpc("records_all", null)) as DecisionRecord[];
  const automatic = (on: boolean) => harness.callRpc("chief_automatic", { on });
  return { harness, decide, taskNow, records, automatic, landed, toChief, toTask, status };
}

/** The user's rule file the host reads in these tests. */
const RULES_FILE = "/home/me/.claude/CLAUDE.md";
const ok = (result: unknown) => assert.equal(typeof result, "string", JSON.stringify(result));

test("the user's press sets Automatic, and the chief's state says so", async (t) => {
  const { harness, automatic } = await host(t, taskSchema.parse({}));
  assert.equal(((await harness.callRpc("chief_get", null)) as { automatic: boolean }).automatic, false);
  await automatic(true);
  assert.equal(((await harness.callRpc("chief_get", null)) as { automatic: boolean }).automatic, true);
});

test("under Automatic the chief's Accept on main lands the task, recorded as the chief's with its reason", async (t) => {
  const { decide, taskNow, records, automatic, landed } = await host(t, 
    taskSchema.parse({ steps: [{ title: "Add the list", owner: "claude", state: "done", proof: "seen" }], built: { kind: "built", version: 1, status: "waiting", body: BUILT } }),
  );
  await automatic(true);
  ok(await decide({ decision: "approve" }));
  await new Promise((resolve) => setImmediate(resolve));
  const task = await taskNow();
  assert.deepEqual([task.built?.status, task.built?.by], ["approved", "chief"]);
  const record = (await records()).find((each) => each.kind === "built");
  assert.deepEqual([record?.by, record?.reason, record?.item], ["chief", "It serves the agreed intent. Goal: no goal covers it.", "built:1"]);
  assert.deepEqual(landed, [TASK]);
});

test("under Automatic the chief sends a report back for a drift it rejects with a note naming it, and not without a note", async (t) => {
  const { harness, decide, taskNow, records, toTask } = await host(t, 
    taskSchema.parse({ tier: LIGHT, built: { kind: "built", version: 1, status: "waiting", body: { ...BUILT, drifts: [DRIFT] } } }),
  );
  await harness.callRpc("chief_automatic", { on: true });
  assert.notEqual(typeof (await decide({ decision: "send-back" })), "string");
  ok(await decide({ decision: "send-back", note: "Drop the second page: the intent asks for one." }));
  const task = await taskNow();
  assert.deepEqual([task.built?.status, task.built?.by, task.built?.note], ["sent-back", "chief", "Drop the second page: the intent asks for one."]);
  assert.match(toTask.join("\n"), /Change: Drop the second page: the intent asks for one\./);
  // A drift is read, never decided one by one: the record holds the report's decision alone.
  assert.deepEqual((await records()).map((each) => each.kind), ["built"]);
});

test("under Automatic a send-back whose note claims a rule of the user's must cite it", async (t) => {
  const { decide, taskNow, automatic } = await host(t, taskSchema.parse({ tier: LIGHT, built: { kind: "built", version: 1, status: "waiting", body: { ...BUILT, drifts: [DRIFT] } } }));
  await automatic(true);
  const note = "Drop the second page: the user's rule is one page per task.";
  assert.match(JSON.stringify(await decide({ decision: "send-back", note })), /Your words claim a rule of the user's/);
  assert.match(JSON.stringify(await decide({ decision: "send-back", note, rule: { file: "/home/me/.claude/rules/gone.md", text: "One page per task." } })), /cannot be read/);
  assert.equal((await taskNow()).built?.status, "waiting");
  // A cited rule rides with the note, so the session reads where it is written.
  ok(await decide({ decision: "send-back", note, rule: { file: RULES_FILE, text: "One page per task, always." } }));
  assert.deepEqual([(await taskNow()).built?.status, (await taskNow()).built?.note], ["sent-back", `${note} (The user's rule in ${RULES_FILE}: "One page per task, always.")`]);
});

test("under Automatic the chief's plan approval carries its choices and is recorded as its own", async (t) => {
  const { decide, taskNow, records, automatic } = await host(t, 
    taskSchema.parse({ plan: { kind: "plan", version: 1, status: "waiting", body: PLAN }, tier: { level: "medium", why: "two repos" } }),
  );
  await automatic(true);
  ok(await decide({ decision: "approve", choices: [1] }));
  const task = await taskNow();
  assert.deepEqual([task.plan?.status, task.plan?.by, task.plan?.choices], ["approved", "chief", [1]]);
  const kept = await records();
  assert.deepEqual(kept.filter((each) => each.by === "chief").map((each) => [each.kind, each.item, each.choice]).sort(), [
    ["plan", "plan:1", "Approved"],
    ["plan-choice", null, "No"],
  ]);
});

test("under Automatic a plan that changes a project's settings or the policy is the user's, and one that changes neither stays the chief's", async (t) => {
  for (const [files, chiefs] of [
    [["settings/local.json"], false],
    [[".config/bb-layer/policy.json"], false],
    [["bb-plugin-visor/domains/plan/index.ts"], true],
  ] as const) {
    const body = { ...PLAN, decisions: [], steps: [{ title: "Add the list", owner: "claude", files: [...files] }] };
    const { harness, decide, taskNow, automatic } = await host(t, taskSchema.parse({ plan: { kind: "plan", version: 1, status: "waiting", body }, tier: { level: "medium", why: "two repos" } }));
    await automatic(true);
    const row = JSON.parse((await harness.callAgentTool("visor_chief_tasks", {}, { threadId: CHIEF })) as string) as { tasks: { may: string | null }[] };
    assert.equal(row.tasks[0]?.may, chiefs ? "decide" : "bring", files[0]);
    const result = await decide({ decision: "approve" });
    if (!chiefs) assert.match(JSON.stringify(result), new RegExp(`The plan is the user's: it changes ${files[0]}`), files[0]);
    assert.equal((await taskNow()).plan?.status, chiefs ? "approved" : "waiting", files[0]);
    await harness.dispose();
  }
});

test("under Automatic the chief's interview answer and its yes to the intent are recorded as its own", async (t) => {
  const branch = { id: "format", title: "Format", question: "Which format?", why: "It sets the file.", take: "CSV.", at: 1, takeAt: 1 };
  const { decide, taskNow, records, automatic, toTask } = await host(t, taskSchema.parse({ interview: { ask: "Add an export", branches: [branch], changedAt: 1 } }));
  await automatic(true);
  ok(await decide({ branch: "format" }));
  // The session hears it as the chief's answer, never the user's.
  const heard = toTask.find((text) => text.startsWith("**The chief answered: Format**")) ?? "";
  assert.match(heard, /The chief answered in the user's place, under their Automatic switch \(.+\)\.\nThe answer: CSV\./, toTask.join("\n---\n"));
  const answered = (await taskNow()).interview?.branches[0];
  assert.deepEqual([answered?.state, answered?.answer, answered?.answeredBy], ["answered", "CSV.", "chief"]);
  const record = (await records()).find((each) => each.kind === "intent");
  assert.deepEqual([record?.by, record?.item, record?.question], ["chief", "branch:format", "Which format?"]);

  // Once the intent is written back, the chief's yes is kept as its own.
  const stated = taskSchema.parse({
    interview: {
      ask: "Add an export",
      branches: [{ ...branch, state: "answered", answer: "CSV.", answeredBy: "chief", settledAt: 2 }],
      changedAt: 2,
      understanding: { purpose: "Export as CSV.", done: ["A CSV downloads."] },
      statedAt: 3,
    },
  });
  const second = await host(t, stated);
  await second.automatic(true);
  ok(await second.decide({ decision: "approve" }));
  const agreed = second.toTask.find((text) => text.startsWith("**The chief agreed the intent**")) ?? "";
  assert.match(agreed, /The chief agreed it in the user's place, under their Automatic switch \(.+\)\./, second.toTask.join("\n---\n"));
  assert.equal((await second.taskNow()).interview?.agreed?.quote, AGREED_BY_CHIEF);
  const yes = (await second.records()).find((each) => each.item === "intent");
  assert.deepEqual([yes?.by, yes?.choice], ["chief", "Agreed"]);
});

test("under Automatic the chief judges a report with drift at every tier, and a work folder's stays the user's", async (t) => {
  const withDrift = (tier: Record<string, unknown> | null) =>
    taskSchema.parse({ tier, built: { kind: "built", version: 1, status: "waiting", body: { ...BUILT, drifts: [DRIFT] } } });
  const cases = [
    { name: "light", task: withDrift(LIGHT), project: {}, chiefs: true },
    { name: "quick", task: withDrift({ level: "quick", why: "a named change" }), project: {}, chiefs: true },
    { name: "heavy", task: withDrift({ level: "heavy", why: "a migration" }), project: {}, chiefs: true },
    { name: "medium", task: withDrift({ level: "medium", why: "two repos" }), project: {}, chiefs: true },
    { name: "no tier", task: withDrift(null), project: {}, chiefs: true },
    { name: "light, in a work folder", task: withDrift(LIGHT), project: { work: true }, chiefs: false },
    { name: "light, its project setting unreadable", task: withDrift(LIGHT), project: {}, projects: "not json", chiefs: false },
  ];
  for (const each of cases) {
    const { harness, decide, taskNow, automatic } = await host(t, each.task, each.project, each.projects);
    // The switch turns On, and its wake for the report that waits fails closed on a setting that cannot be read.
    await automatic(true);
    if (each.projects) await until(() => harness.logEntries.map((entry) => entry.message), (all) => all.some((entry) => /did not finish giving the chief what already waits[^]*projects setting is not JSON/.test(entry)), "the log of the failed wake");
    const result = await decide({ decision: "approve" });
    const task = await taskNow();
    assert.deepEqual([each.name, typeof result === "string", task.built?.status], [each.name, each.chiefs, each.chiefs ? "approved" : "waiting"]);
    const row = JSON.parse((await harness.callAgentTool("visor_chief_tasks", {}, { threadId: CHIEF })) as string) as { tasks: { may: string | null }[] };
    if (!each.chiefs) assert.equal(row.tasks[0]?.may, "bring", each.name);
    await harness.dispose();
  }
});

test("under Automatic a report that leaves a real-system change not made is the user's, and one with nothing left stays the chief's", async (t) => {
  const reported = (notDone: string[]) => taskSchema.parse({ tier: LIGHT, built: { kind: "built", version: 1, status: "waiting", body: { ...BUILT, notDone } } });
  for (const [notDone, chiefs] of [[["BakeBooks: The flour budget is 40. Not made: The user enters it in BakeBooks."], false], [[], true]] as const) {
    const { harness, decide, taskNow, automatic } = await host(t, reported([...notDone]));
    await automatic(true);
    const row = JSON.parse((await harness.callAgentTool("visor_chief_tasks", {}, { threadId: CHIEF })) as string) as { tasks: { may: string | null }[] };
    assert.equal(row.tasks[0]?.may, chiefs ? "decide" : "bring", String(chiefs));
    if (!chiefs) assert.match(JSON.stringify(await decide({ decision: "send-back", note: "Make the BakeBooks change." })), /leaves 1 real-system change not made, which only the user accepts/);
    const result = await decide({ decision: "approve" });
    if (!chiefs) assert.match(JSON.stringify(result), /leaves 1 real-system change not made, which only the user accepts/);
    assert.equal((await taskNow()).built?.status, chiefs ? "approved" : "waiting");
    await harness.dispose();
  }
});

test("visor_chief_tasks with a task reads a stopped landing's state, tries, reason and the land command's last lines", async (t) => {
  const stop = { state: "stopped", repo: "visor", why: "the main checkout /dotfiles holds changes not committed", output: " M alfred/prefs.plist", whose: "user" };
  const { harness, decide, taskNow, automatic } = await host(
    t,
    taskSchema.parse({ steps: [{ title: "Add the list", owner: "claude", state: "done", proof: "seen" }], built: { kind: "built", version: 1, status: "waiting", body: BUILT } }),
    {},
    undefined,
    [stop],
  );
  await automatic(true);
  ok(await decide({ decision: "approve" }));
  for (let wait = 0; wait < 100 && (await taskNow()).land?.state !== "stopped"; wait += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  const read = JSON.parse((await harness.callAgentTool("visor_chief_tasks", { task: TASK }, { threadId: CHIEF })) as string) as { land: { state: string; tries: number; detail: string } | null };
  assert.equal(read.land?.state, "stopped");
  assert.equal(read.land?.tries, 1);
  assert.equal(read.land?.detail, "visor: the main checkout /dotfiles holds changes not committed\n M alfred/prefs.plist");
});

test("under Automatic a stopped landing wakes the chief, its approve lands again, and a second stop is the user's", async (t) => {
  const stop = { state: "stopped", repo: "visor", why: "the host did not answer", output: "", whose: "user" };
  const { decide, taskNow, automatic, landed, toChief } = await host(
    t,
    taskSchema.parse({ steps: [{ title: "Add the list", owner: "claude", state: "done", proof: "seen" }], built: { kind: "built", version: 1, status: "waiting", body: BUILT } }),
    {},
    undefined,
    [stop, stop],
  );
  await automatic(true);
  ok(await decide({ decision: "approve" }));
  const settled = async (state: string, tries: number) => {
    for (let wait = 0; wait < 100; wait += 1) {
      const land = (await taskNow()).land;
      if (land?.state === state && land.tries === tries) return;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.fail(`the landing is not ${state} on try ${tries}`);
  };
  await settled("stopped", 1);
  assert.ok(toChief.some((text) => text.includes(`\`${TASK}\`: a move you take in the user's place`)), toChief.join("\n---\n"));
  const woken = toChief.length;

  ok(await decide({ decision: "approve", reason: "The host went; a second run can land it." }));
  await settled("stopped", 1);
  assert.deepEqual(landed, [TASK, TASK], "the chief's approve ran the landing again");
  // The second stop is the user's: the chief is not woken again, and it may not run it once more.
  assert.equal(toChief.length, woken, toChief.slice(woken).join("\n---\n"));
  assert.match(JSON.stringify(await decide({ decision: "approve" })), /theirs/);
});

test("under Automatic a session the chief steered on a stopped landing wakes the chief again at its rest, and only a stop on the chief's own run reaches the user", async (t) => {
  const stop = { state: "stopped", repo: "visor", why: "its land command failed: node land.mjs", output: "", whose: "user" };
  const { harness, decide, taskNow, automatic, landed, toChief, status } = await host(
    t,
    taskSchema.parse({ steps: [{ title: "Add the list", owner: "claude", state: "done", proof: "seen" }], built: { kind: "built", version: 1, status: "waiting", body: BUILT } }),
    {},
    undefined,
    [stop, stop],
  );
  const until = async (what: string, holds: () => Promise<boolean>) => {
    for (let wait = 0; wait < 100; wait += 1) {
      if (await holds()) return;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.fail(what);
  };
  const brought = async () => ((await harness.callRpc("chief_get", null)) as { brought: { threadId: string }[] }).brought;
  const settle = async () => {
    for (let turn = 0; turn < 200; turn += 1) await new Promise((resolve) => setImmediate(resolve));
  };
  await automatic(true);
  ok(await decide({ decision: "approve" }));
  await until("the Accept's landing did not stop", async () => (await taskNow()).land?.state === "stopped");
  await until("the stop did not wake the chief", async () => toChief.some((text) => text.includes(`\`${TASK}\`: a move you take in the user's place`)));
  const woken = toChief.length;

  // The chief steers the session instead of running the landing again, and its turn ends while the session works.
  status[TASK] = "active";
  await harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: CHIEF }) } as never);
  await settle();
  assert.deepEqual(await brought(), []);
  // The session rests on the same stop: the chief may still run it again, so it is woken, and the user is not.
  status[TASK] = "idle";
  await harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: TASK }) } as never);
  await until("the session's rest did not wake the chief again", async () => toChief.length === woken + 1);
  assert.deepEqual(await brought(), []);

  // The chief's own run stops too: that stop is the user's, with no wake of the chief.
  ok(await decide({ decision: "approve", reason: "The session fixed the land command." }));
  await until("the chief's run did not stop", async () => (await taskNow()).land?.ranBy === "chief" && (await taskNow()).land?.state === "stopped");
  assert.deepEqual(landed, [TASK, TASK]);
  await settle();
  assert.equal(toChief.length, woken + 1, toChief.slice(woken).join("\n---\n"));
  assert.deepEqual((await brought()).map((each) => each.threadId), [TASK]);
  assert.match(JSON.stringify(await decide({ decision: "approve" })), /theirs|stopped again/);
});

test("under Automatic a heavy plan revised after the chief approved it waits for the chief, and the chief approves it", async (t) => {
  const { harness, decide, taskNow, automatic } = await host(t, taskSchema.parse({}));
  const session = (tool: string, given: Record<string, unknown>) => call(harness, tool, given, { threadId: TASK });
  await briefed(harness, TASK);
  await session("visor_intent", { ask: "Keep each client's coach accounts", asStated: true });
  // The revision changes a closed-set field of a table whose name holds a space: the plan derives that field's state diagram.
  const er = {
    entities: [
      { name: "accounts (client database)", change: "changed", fields: [{ name: "role", type: "text", change: "changed", values: ["member", "coach"] }] },
    ],
  };
  const heavy = {
    ...PLAN,
    decisions: [],
    ...DRAWN, risk: { ...PLAN.risk, reversible: false },
    stakes: { approachOpen: false, wideReach: false },
    changesData: false,
    renames: [], realSystems: [],
    doubts: [{ claim: "The accounts table holds every role.", holds: true, reason: "The migration reads all rows." }],
    steps: [{ title: "Add the list", owner: "claude", oneWay: true }, { title: "Show the list", owner: "claude" }],
  };
  await session("visor_propose_plan", heavy);
  await automatic(true);
  ok(await decide({ decision: "approve" }));
  await session("visor_step", { number: 1, state: "doing" });
  await session("visor_step", { number: 1, state: "done", proof: "The list test passed." });

  const revised = await session("visor_propose_plan", { ...heavy, changesData: true, er, steps: [...heavy.steps, { title: "Sort the list", owner: "claude" }], revision: "The user changed the plan's shape." });
  assert.match(revised, /^Plan \(heavy: .*\) v2 is in the Build stage, waiting for the decision of the user, or of the chief under Automatic\./);
  const row = JSON.parse((await harness.callAgentTool("visor_chief_tasks", {}, { threadId: CHIEF })) as string) as { tasks: { move: string; may: string | null }[] };
  assert.deepEqual([row.tasks[0]?.move, row.tasks[0]?.may], ["Approve or send back the plan", "decide"]);
  ok(await decide({ decision: "approve" }));
  const task = await taskNow();
  assert.deepEqual([task.plan?.version, task.plan?.status, task.plan?.by], [2, "approved", "chief"]);
  assert.deepEqual(task.steps.map((step) => step.state), ["done", "todo", "todo"]);
});
