// What proceeds without the user: a task that landed or merged closes by
// itself, as their Close press does; a report on a project that lands by pull
// request goes on to the drafts. And under the user's Automatic switch the
// chief starts a task with no quote to fix a fault it found in the setup, a
// project that holds visor. bb is the SDK's fake host, with one task
// thread and its worktree.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { taskSchema } from "../model/index.js";
import plugin from "../server.js";
import { chiefMay } from "../read/chief.js";
import { moveOf } from "../read/move.js";
import { DRAWN, settled, workHost } from "./support/host.js";

const CHIEF = "thr_chief";
const TASK = "thr_task";
const SETUP = "/code/visor";
const typed = (text: string) => ({ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text });
const CLOSE_THEM = "Tidy the list tonight, old work can go";

async function landedTask(t: TestContext, { automatic = false, unreadable = false, originAhead = 0 as number | Error, stepLeft = false, filesLeft = 0, landed = true, asked = false, status = "idle", merged = false, onGitHub = "merged" } = {}) {
  const archived: string[] = [];
  const started: string[] = [];
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({
          id: threadId,
          title: threadId,
          projectId: "proj_setup",
          environmentId: "env_task",
          parentThreadId: threadId === CHIEF ? null : CHIEF,
          status: threadId === TASK ? status : "idle",
          archivedAt: archived.includes(threadId) ? 1 : null,
        }),
        timeline: async ({ threadId }: { threadId: string }) => ({ rows: threadId === CHIEF ? [typed(CLOSE_THEM)] : [], timelinePage: { olderCursor: null } }),
        list: async () => [],
        update: async () => ({}),
        archive: async ({ threadId }: { threadId: string }) => (archived.push(threadId), { archivedThreadIds: [threadId] }),
        stop: async () => ({}),
        spawn: async ({ projectId }: { projectId: string }) => (started.push(projectId), { id: `thr_new${started.length}` }),
      },
      projects: {
        list: async () => [
          { id: "proj_setup", name: "visor", sources: [{ type: "local_path", hostId: "host_1", path: SETUP }] },
          { id: "proj_pro", name: "pro", sources: [{ type: "local_path", hostId: "host_1", path: "/code/work" }] },
        ],
      },
      environments: {
        get: async () => ({ id: "env_task", hostId: "host_1", path: "/worktrees/task", managed: true, isWorktree: true, defaultBranch: "main" }),
      },
    } as never,
    settings: { projects: JSON.stringify({ [SETUP]: { landing: "main", check: "none" } }) },
    experimental_callHostRpc: ({ method, input }) => {
      if (method === "repoRoot") return { root: "/worktrees/task", checkout: SETUP, name: "visor", branch: "task" };
      if (method === "land") return { state: "started" };
      if (method === "landWait") return { state: "landed", commits: [{ repo: "visor", commit: "abc123" }] };
      if (method === "workLeft") return { branch: "task", base: "main", files: filesLeft, commits: 0 };
      if (method === "readFiles") return { files: [] };
      // Only the setup's folder holds bb-plugin-visor/package.json.
      if (method === "missingFiles") {
        if (unreadable) throw new Error("the host did not answer");
        return { missing: (input as { root: string }).root === SETUP ? [] : ["bb-plugin-visor/package.json"] };
      }
      if (method === "repoRemote") return { owner: "me", repo: "visor" };
      if (method === "originAhead") {
        if (originAhead instanceof Error) throw originAhead;
        return { base: "main", ahead: originAhead };
      }
      if (method === "mergePull") return { merged: true };
      if (method === "pullFacts") return { facts: "{}" };
      if (method === "pullStatus") return { url: "https://github.com/me/visor/pull/1", number: 1, state: onGitHub, checks: "passing", review: "approved", comments: [], blocked: false, head: "aaa111" };
      throw new Error(`no host method ${method} in this test`);
    },
  });
  const task = taskSchema.parse({
    intent: "The chief closes landed tasks.",
    opened: merged ? [{ repo: "visor", url: "https://github.com/me/visor/pull/1", state: "open" }] : [],
    steps: [
      { title: "Add the rule", owner: "claude", state: "done", proof: "npm test passed" },
      { title: "Try it on the phone", owner: "you", state: stepLeft ? "todo" : "done" },
    ],
    built: {
      kind: "built",
      version: 1,
      status: "approved",
      body: { outcome: "The chief closes landed tasks.", changes: [{ text: "A rule closes them." }], tryIt: ["Land a task."], visible: false, checks: [{ command: "npm test", passed: true, saw: "62 pass" }] },
    },
    // A landing the user sends again lands now; any other state is where the task already stands.
    land: merged ? null : { state: landed ? "landed" : "stopped", tries: 3, detail: landed ? null : "main moved", at: 1 },
    decisions: asked
      ? [{ id: "q1", question: "Keep the old rule text?", options: [{ label: "Keep", effect: "Nothing changes." }, { label: "Drop", effect: "It goes." }], reversible: true, status: "waiting", askedAt: 1 }]
      : [],
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await bb.storage.kv.set("index", [TASK]);
  await bb.storage.kv.set(`task:${TASK}`, task);
  await bb.storage.kv.set("automatic", automatic);
  await plugin(bb);
  const rests = async () => {
    await harness.emitThreadEvent("thread.idle", { thread: { id: TASK } } as never);
    // The plugin's idle work runs on promises the fake host resolves at once: one turn of the loop drains it.
    await new Promise((resolve) => setImmediate(resolve));
  };
  return { harness, archived, started, rests };
}

test("a task that landed on main with no step left closes by itself once its session rests", async (t) => {
  const { archived, rests } = await landedTask(t);
  await rests();
  assert.deepEqual(archived, [TASK]);
});

test("a task the plugin lands while its session rests closes at once", async (t) => {
  const { harness, archived } = await landedTask(t, { landed: false });
  await harness.callRpc("land_again", { threadId: TASK });
  // The landing runs on promises the fake host resolves at once: one turn of the loop drains it.
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(archived, [TASK]);
});

test("a task whose pull requests all merged closes by itself", async (t) => {
  const { harness, archived } = await landedTask(t, { merged: true });
  await harness.callRpc("pulls_refresh", { threadId: TASK });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(archived, [TASK]);
});

test("a task whose last pull request merges by the pane's own press closes by itself", async (t) => {
  const { harness, archived } = await landedTask(t, { merged: true, onGitHub: "open" });
  await harness.callRpc("pull_merge", { threadId: TASK, repo: "visor", head: "aaa111", base: null });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(archived, [TASK]);
});

test("with a step left, a question waiting, work left in its worktree, its session working, or before it landed, the task stays open", async (t) => {
  for (const each of [{ stepLeft: true }, { asked: true }, { filesLeft: 2 }, { landed: false }, { status: "active" }]) {
    const { archived, rests } = await landedTask(t, each);
    await rests();
    assert.deepEqual(archived, [], JSON.stringify(each));
  }
});

test("under Automatic the chief starts a task with no quote in the setup's project, and nowhere else", async (t) => {
  const { harness, started } = await landedTask(t, { automatic: true });
  const start = (project: string) =>
    harness.callAgentTool("visor_chief_start", { goal: { fit: "none" }, project, title: "Start a task", summary: "The work you asked for is done.", ask: "Fix the clock on the task page: it shows yesterday", kind: "change" }, { threadId: CHIEF });
  const fixed = await start("visor");
  assert.equal(typeof fixed, "string", JSON.stringify(fixed));
  assert.match(String(fixed), /fault in the setup, under the user's Automatic switch/);
  // While that task is open, a second start on no quote in the same project is refused and names it.
  const again = await start("visor");
  assert.match(JSON.stringify(again), /You started .*thr_new1.* on no word of the user's, and it is still open: steer it with visor_chief_tell/);
  // A start on the user's quote is not held by it.
  const quoted = await harness.callAgentTool("visor_chief_start", { goal: { fit: "none" }, project: "visor", title: "Start a task", summary: "The work you asked for is done.", ask: "Close the landed tasks", kind: "change", quote: CLOSE_THEM }, { threadId: CHIEF });
  assert.equal(typeof quoted, "string", JSON.stringify(quoted));
  const elsewhere = await start("pro");
  assert.notEqual(typeof elsewhere, "string");
  assert.match(JSON.stringify(elsewhere), /not the setup/);
  assert.deepEqual(started, ["proj_setup", "proj_setup"]);
});

test("a task in the setup starts only while its main holds what origin's main holds, and its fetch reads", async (t) => {
  for (const [behind, refusal] of [
    [3, /\/code\/visor's main lacks 3 commits that origin's main holds: a task there would build on old code\. The sync's pull brings it in step/],
    [new Error("could not read from remote repository"), /Cannot read whether \/code\/visor is in step with origin: could not read from remote repository/],
  ] as const) {
    const { harness, started } = await landedTask(t, { automatic: true, originAhead: behind });
    // Both the chief's own start and one on the user's quote are refused.
    const own = await harness.callAgentTool("visor_chief_start", { goal: { fit: "none" }, project: "visor", title: "Start a task", summary: "The work you asked for is done.", ask: "Fix the quote check", kind: "change" }, { threadId: CHIEF });
    assert.match(JSON.stringify(own), refusal);
    const quoted = await harness.callAgentTool("visor_chief_start", { goal: { fit: "none" }, project: "visor", title: "Start a task", summary: "The work you asked for is done.", ask: "Close the landed tasks", kind: "change", quote: CLOSE_THEM }, { threadId: CHIEF });
    assert.match(JSON.stringify(quoted), refusal);
    assert.deepEqual(started, []);
    await harness.dispose();
  }
});

test("a setup folder the host cannot read is not the setup: the start with no quote is refused", async (t) => {
  const { harness, started } = await landedTask(t, { automatic: true, unreadable: true });
  const result = await harness.callAgentTool("visor_chief_start", { goal: { fit: "none" }, project: "visor", title: "Start a task", summary: "The work you asked for is done.", ask: "Fix the quote check", kind: "change" }, { threadId: CHIEF });
  assert.match(JSON.stringify(result), /not the setup/);
  assert.deepEqual(started, []);
});

test("with Automatic Off, the chief starts nothing without the user's quote", async (t) => {
  const { harness, started } = await landedTask(t);
  const result = await harness.callAgentTool("visor_chief_start", { goal: { fit: "none" }, project: "visor", title: "Start a task", summary: "The work you asked for is done.", ask: "Fix the quote check", kind: "change" }, { threadId: CHIEF });
  assert.notEqual(typeof result, "string");
  assert.match(JSON.stringify(result), /Automatic switch is Off/);
  assert.deepEqual(started, []);
});

// A report: the review agents its tier needs, then it waits on the user or proceeds.
async function reportedTask(t: TestContext, { landing = "main" as "main" | "pull-request", level = "medium" as "light" | "medium" | "heavy", crunch = false, work = false, realSystems = [] as unknown[] } = {}) {
  /** The stored report's status at each message to the session, as the session would read it then. */
  const builtAtSend: (string | undefined)[] = [];
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, projectId: "proj_setup", environmentId: "env_task", parentThreadId: CHIEF, status: "idle", archivedAt: null }),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
        list: async () => [],
        update: async () => ({}),
        send: async () => {
          builtAtSend.push((await bb.storage.kv.get<{ built: { status: string } | null }>(`task:${TASK}`))?.built?.status);
          return {};
        },
        storageLocation: async () => ({ storageRootPath: "/storage/task", hostId: "host_1" }),
      },
      projects: { list: async () => [{ id: "proj_setup", name: "visor", sources: [{ type: "local_path", hostId: "host_1", path: SETUP }] }] },
      environments: {
        get: async () => ({ id: "env_task", hostId: "host_1", path: "/worktrees/task", managed: true, isWorktree: true, defaultBranch: "main" }),
      },
    } as never,
    // The plugin reads a task's landing from this setting, never from the stored task.
    settings: { projects: JSON.stringify({ [SETUP]: { landing, check: "npm test", crunch, work } }) },
    experimental_callHostRpc: ({ method }) => {
      if (method === "repoRoot") return { root: "/worktrees/task", checkout: SETUP, name: "visor", branch: "task" };
      if (method === "missingFiles") return { missing: [] };
      if (method === "checkStart") return { files: 0, commit: "abc1234", job: { state: "ended", exit: 0, output: "83 pass" } };
      if (method === "checkWait") return { state: "ended", exit: 0, output: "83 pass" };
      if (method === "land") return { state: "started" };
      if (method === "landWait") return { state: "landed", commits: [{ repo: "visor", commit: "abc1234" }] };
      if (method === "readFiles") return { files: [] };
      if (method === "workLeft") return { branch: "task", base: "main", files: 0, commits: 0 };
      throw new Error(`no host method ${method} in this test`);
    },
  });
  const body = {
    intent: "Setup changes land without a press of yours.",
    context: [{ text: "The rule is new." }],
    approach: [{ text: "Add the rule." }],
    steps: [{ title: "Add the rule", owner: "claude" }],
    risk: { reversible: true, undo: "A revert undoes it.", reach: "The setup only." },
    realSystems,
  };
  const task = taskSchema.parse({
    intent: body.intent,
    steps: [{ title: "Add the rule", owner: "claude", state: "done", proof: "npm test passed" }],
    plan: { kind: "plan", version: 1, status: "approved", body },
    tier: { level, why: { light: "one repo that a revert undoes", medium: "it changes 2 repos", heavy: "a revert does not undo it" }[level] },
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await bb.storage.kv.set("index", [TASK]);
  await bb.storage.kv.set(`task:${TASK}`, task);
  await plugin(bb);
  const report = async (drifts: { text: string; why: string }[] = [], reviewedBy: unknown[] = [], internals: { text: string; why: string }[] = []) =>
    settled(
      harness,
      await harness.callAgentTool(
        "visor_report_built",
        { ...DRAWN, drafts: [], outcome: "Setup changes land without a press of yours.", result: [{ what: "The page", now: "It shows each price", was: "No page" }], approach: ["A rule reads the task."], changes: [{ text: "A rule lands them." }], tryIt: ["Land a task."], visible: false, doneWhen: [{ line: 1, met: true, proof: "The page listed each price.", evidence: [{ kind: "run", command: "curl -s localhost:3000/prices", output: "coffee 2.00" }] }], checks: [{ command: "npm test", passed: true, saw: "83 pass" }], drifts, internals, reviewedBy },
        { threadId: TASK },
      ),
      TASK,
    );
  return { harness, report, builtAtSend };
}

const REVIEWED = [
  { agent: "verification-skeptic", verdict: "Holds." },
  { agent: "correctness-critic", verdict: "Holds." },
];

const HEAVY_REVIEWED = [...REVIEWED, { agent: "security-reviewer", verdict: "Holds." }];
const LAST_PASS = { agent: "correctness-critic", verdict: "Holds on the finished code.", finished: true };

test("a medium report needs its review agents, on main or by pull request", async (t) => {
  for (const each of [{}, { landing: "pull-request" as const }]) {
    const { report } = await reportedTask(t, each);
    const result = await report();
    assert.notEqual(typeof result, "string", JSON.stringify(each));
    assert.match(JSON.stringify(result), /verification-skeptic/, JSON.stringify(each));
  }
});

test("a light report needs verification-skeptic, and one that shows on a screen adds correctness-critic", async (t) => {
  const shown = { ...DRAWN, drafts: [], outcome: "The page lists each price.", result: [{ what: "The page", now: "It shows each price", was: "No page" }], approach: ["A rule reads the task."], changes: [{ text: "A price list." }], tryIt: ["Open the page."], visible: true, media: [{ file: "proof/prices.png", caption: "The price list.", new: true, real: true }], doneWhen: [{ line: 1, met: true, proof: "The page listed each price.", evidence: [{ kind: "seen", file: "proof/prices.png" }] }] };
  const screen = await reportedTask(t, { level: "light", landing: "pull-request" });
  const refused = await screen.harness.callAgentTool("visor_report_built", shown, { threadId: TASK });
  assert.match(JSON.stringify(refused), /light and shows on a screen: run the verification-skeptic and correctness-critic agents/);
  const reviewed = await settled(screen.harness, await screen.harness.callAgentTool("visor_report_built", { ...shown, reviewedBy: REVIEWED }, { threadId: TASK }), TASK);
  assert.match(String(reviewed), /proceeds: nothing in it is the user's/);

  const hidden = await reportedTask(t, { level: "light", landing: "pull-request" });
  assert.match(JSON.stringify(await hidden.report()), /light: run the verification-skeptic agent/);
  assert.match(String(await hidden.report([], [{ agent: "verification-skeptic", verdict: "Holds." }])), /proceeds: nothing in it is the user's/);
});

test("a light report in a work project needs correctness-critic with nothing on a screen", async (t) => {
  const skeptic = { agent: "verification-skeptic", verdict: "Holds." };
  const work = await reportedTask(t, { level: "light", landing: "pull-request", work: true });
  assert.match(JSON.stringify(await work.report([], [skeptic])), /light, in a work project: run the correctness-critic agent on the diff/);
  assert.match(String(await work.report([], REVIEWED)), /proceeds: nothing in it is the user's/);
});

test("a heavy report needs a last critic pass on its finished code, beside the critic's first pass", async (t) => {
  const { harness, report } = await reportedTask(t, { level: "heavy", landing: "pull-request" });
  assert.match(JSON.stringify(await report([], HEAVY_REVIEWED)), /no agent read its finished code: with every fix committed, run one new correctness-critic/);
  // The last pass alone does not stand for the first one, whose findings were fixed before it.
  const lastAlone = HEAVY_REVIEWED.filter((each) => each.agent !== "correctness-critic");
  assert.match(JSON.stringify(await report([], [...lastAlone, LAST_PASS])), /heavy: run the correctness-critic agent on the diff/);
  assert.equal(typeof (await report([], [...HEAVY_REVIEWED, LAST_PASS])), "string");
  const task = taskSchema.parse(await harness.callRpc("task_get", { threadId: TASK }));
  assert.deepEqual(task.built?.body.reviewedBy.map((each) => each.finished), [false, false, false, true]);
});

test("a crunch heavy report needs no last pass", async (t) => {
  const { report } = await reportedTask(t, { level: "heavy", crunch: true });
  assert.match(String(await report()), /What was built, v1 is in the Evaluate stage/);
});

test("a real-system change the plan proposes in no step is in the report's not-done list, and keeps the report for the user", async (t) => {
  const left = { system: "BakeBooks", change: "The flour budget is 40.", why: "The user enters it in BakeBooks." };
  const { harness, report } = await reportedTask(t, { level: "light", landing: "pull-request", realSystems: [left, { system: "FlourBank", change: "Orders start in May.", step: 1 }] });
  assert.match(String(await report([], [{ agent: "verification-skeptic", verdict: "Holds." }])), /waiting for the user's decision/);
  const built = ((await harness.callRpc("task_get", { threadId: TASK })) as { built: { status: string; body: { notDone: string[] } } }).built;
  assert.deepEqual([built.status, built.body.notDone], ["waiting", ["BakeBooks: The flour budget is 40. Not made: The user enters it in BakeBooks."]]);
});

test("a session's own not-done lines are refused, and what it did not see work or left for later keeps the report the chief's under Automatic", async (t) => {
  const { harness } = await reportedTask(t, { level: "light" });
  const lines = { unverified: ["The list on a phone."], followUps: ["The old sort fault on the archive page."] };
  const report = { ...DRAWN, drafts: [], outcome: "The list shows.", result: [{ what: "The page", now: "It shows each price", was: "No page" }], approach: ["A rule reads the task."], changes: [{ text: "A rule." }], visible: false, doneWhen: [{ line: 1, met: true, proof: "The page listed each price.", evidence: [{ kind: "run", command: "curl -s localhost:3000/prices", output: "coffee 2.00" }] }], ...lines, reviewedBy: [{ agent: "verification-skeptic", verdict: "Holds." }] };
  const refused = await harness.callAgentTool("visor_report_built", { ...report, notDone: ["The list on a phone was not checked."] }, { threadId: TASK }).then(String, (cause: unknown) => String(cause));
  assert.match(refused, /Not done is the plugin's/);
  // An empty list says nothing: it passes.
  const empty = await harness.callAgentTool("visor_report_built", { ...report, notDone: [] }, { threadId: TASK }).then(String, (cause: unknown) => String(cause));
  assert.doesNotMatch(empty, /Not done is the plugin's/);
  const result = await harness.callAgentTool("visor_report_built", report, { threadId: TASK });
  assert.match(String(await settled(harness, result, TASK)), /waiting for the user's decision/);
  const task = taskSchema.parse(await harness.callRpc("task_get", { threadId: TASK }));
  const body = task.built?.body;
  assert.deepEqual([body?.notDone, body?.unverified, body?.followUps], [[], lines.unverified, lines.followUps]);
  assert.equal(chiefMay(task, moveOf(task, { working: false, pending: false }), true), "decide");
});

test("a crunch project's report needs no review agent, and one out of crunch still does", async (t) => {
  const crunch = await reportedTask(t, { crunch: true });
  assert.match(String(await crunch.report()), /What was built, v1 is in the Evaluate stage/);
  const plain = await reportedTask(t);
  assert.match(JSON.stringify(await plain.report()), /medium: run the verification-skeptic and correctness-critic agents/);
});

// verification-skeptic returns the drift list at every tier; the session copies it into drifts, and the user reads it.
test("a light and a heavy hand-over carry the skeptic's drift list, and the user's Accept or Send back covers the whole report", async (t) => {
  const SKEPTIC_DRIFTS = [
    { text: "The rule also lands setup changes on Sundays.", why: "The skeptic found no step that asks for it." },
    { text: "The check runs before the commit.", why: "The plan put it after the commit." },
  ];
  for (const level of ["light", "heavy"] as const) {
    const reviewedBy = level === "light" ? [{ agent: "verification-skeptic", verdict: "Holds, with two drifts." }] : [...HEAVY_REVIEWED, LAST_PASS];
    const { harness, report, builtAtSend } = await reportedTask(t, { level, landing: "pull-request" });
    assert.match(String(await report(SKEPTIC_DRIFTS, reviewedBy)), /waiting for the user's decision/, level);
    const read = async () => ((await harness.callRpc("task_get", { threadId: TASK })) as { built: { status: string; body: { drifts: unknown[] } } }).built;
    assert.deepEqual((await read()).body.drifts, SKEPTIC_DRIFTS, level);
    builtAtSend.length = 0;
    // Accept never carries a note: the note goes with Send back.
    const noted = harness.callRpc("built_decide", { threadId: TASK, version: 1, decision: "approve", note: "Why this way?" });
    await assert.rejects(noted, /A note goes back to the session with Send back or Reply/, level);
    await harness.callRpc("built_decide", { threadId: TASK, version: 1, decision: "send-back", note: "Keep the check after the commit." });
    assert.equal((await read()).status, "sent-back", level);
    const kinds = ((await harness.callRpc("records_all", null)) as { kind: string }[]).map((each) => each.kind);
    assert.deepEqual(kinds, ["built"], level);
    // The send-back is written before the session hears of it, so the task it reads then holds it.
    assert.deepEqual(builtAtSend, ["sent-back"], level);
  }
});

test("a report carries its drifts and its internal choices apart, and internal choices alone keep it from no one", async (t) => {
  const DRIFTS = [{ text: "The list also shows archived tasks.", why: "The intent asked for open tasks only." }];
  const INTERNALS = [{ text: "The filter lives in read/list.ts.", why: "The plan named no file." }];
  const both = await reportedTask(t, { landing: "pull-request" });
  assert.match(String(await both.report(DRIFTS, REVIEWED, INTERNALS)), /waiting for the user's decision/);
  const read = async (harness: typeof both.harness) => ((await harness.callRpc("task_get", { threadId: TASK })) as { built: { status: string; body: { drifts: unknown[]; internals: unknown[] } } }).built;
  assert.deepEqual([(await read(both.harness)).body.drifts, (await read(both.harness)).body.internals], [DRIFTS, INTERNALS]);
  const internalOnly = await reportedTask(t, { landing: "pull-request" });
  assert.match(String(await internalOnly.report([], REVIEWED, INTERNALS)), /proceeds: nothing in it is the user's/);
  assert.deepEqual((await read(internalOnly.harness)).body.internals, INTERNALS);
});

test("a report on a project that lands by pull request proceeds to the drafts, unless it departs from the plan", async (t) => {
  const clean = await reportedTask(t, { landing: "pull-request" });
  const proceeds = await clean.report([], REVIEWED);
  assert.match(String(proceeds), /proceeds: nothing in it is the user's/);
  const built = ((await clean.harness.callRpc("task_get", { threadId: TASK })) as { built: { status: string; by: string } | null }).built;
  assert.deepEqual([built?.status, built?.by], ["approved", "plugin"]);

  // A done-when line not met, or something the session did not see work, is the user's to read before the drafts.
  const unmet = await reportedTask(t, { landing: "pull-request" });
  const short = await settled(unmet.harness, await unmet.harness.callAgentTool(
    "visor_report_built",
    { ...DRAWN, drafts: [], outcome: "Half of it.", result: [{ what: "The page", now: "It shows each price", was: "No page" }], approach: ["A rule reads the task."], changes: [{ text: "A rule." }], tryIt: [], visible: false, doneWhen: [{ line: 1, met: true, proof: "The page listed each price.", evidence: [{ kind: "run", command: "curl -s localhost:3000/prices", output: "coffee 2.00" }] }], unverified: ["The second rule on a phone."], reviewedBy: REVIEWED },
    { threadId: TASK },
  ), TASK);
  assert.match(String(short), /waiting for the user's decision/);

  const departing = await reportedTask(t, { landing: "pull-request" });
  const waits = await departing.report([{ text: "The reload test ran on the live bb.", why: "No other thread was working." }], REVIEWED);
  assert.match(String(waits), /waiting for the user's decision/);
});

test("a report that lands on main waits for the user's Accept", async (t) => {
  const { report } = await reportedTask(t);
  assert.match(String(await report([], REVIEWED)), /waiting for the user's decision/);
});

test("with Automatic Off, a clean light report on main waits for the user", async (t) => {
  const { harness, report } = await reportedTask(t, { level: "light" });
  assert.match(String(await report([], [{ agent: "verification-skeptic", verdict: "Holds." }])), /waiting for the user's decision/);
  const built = ((await harness.callRpc("task_get", { threadId: TASK })) as { built: { status: string } | null }).built;
  assert.equal(built?.status, "waiting");
});
