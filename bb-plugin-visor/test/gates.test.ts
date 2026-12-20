// Gates that fail closed: a context setting that cannot be read, a step marked done past
// the plan its tier needs, and a record written by hand from a session's shell.
// bb is the SDK's fake host.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { makePluginAgentConfigurationContext } from "@get-bb/plugin-sdk/testing";
import plugin from "../server.js";
import { BRIEF, DRAWN, GROUNDING, call, refusal, workHost } from "./support/host.js";
import { until } from "./support/until.js";

const TASK = "thr_task";

async function host(t: TestContext, settings: Record<string, string> = {}) {
  const { bb, harness } = workHost(t, {
    agentSkillIds: ["run-task", "grilling"],
    settings,
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId }),
        update: async () => ({}),
        list: async () => [],
        send: async () => ({}),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [{ id: "proj_1", name: "shop", sources: [{ type: "local_path", hostId: "host_1", path: process.cwd() }] }] },
    } as never,
  });
  await plugin(bb);
  return harness;
}

test("a contextFiles setting that cannot be read refuses visor_begin and every step, and says so", async (t) => {
  const harness = await host(t, { contextFiles: "{not json" });
  assert.match(await refusal(harness, "visor_begin", { title: "Check the lists" }, { threadId: TASK }), /contextFiles setting cannot be read/);
  // A task set by hand from the terminal still cannot start a step on an unknown context.
  assert.equal((await harness.runCli(["set", TASK, JSON.stringify({ steps: [{ title: "Check the lists", owner: "claude" }] })])).exitCode, 0);
  assert.match(await refusal(harness, "visor_step", { number: 1, state: "doing" }, { threadId: TASK }), /contextFiles setting cannot be read/);
});

test("a step of a medium task is not done before its plan is in force, even without doing first", async (t) => {
  const harness = await host(t);
  const task = {
    tier: { level: "medium", why: "it takes 2 steps" },
    steps: [
      { title: "Build the first half", owner: "claude" },
      { title: "Build the second half", owner: "claude" },
    ],
  };
  // The user's terminal writes the record: no session's thread is on the call.
  assert.equal((await harness.runCli(["set", TASK, JSON.stringify(task)])).exitCode, 0);
  assert.match(await refusal(harness, "visor_step", { number: 1, state: "done", proof: "I ran it." }, { threadId: TASK }), /needs a plan in force/);
});

test("a session's shell cannot write a record by hand, even a session that holds no task, and is sent to visor_go", async (t) => {
  const harness = await host(t);
  const fromSession = await harness.runCli(["set", TASK, JSON.stringify({ steps: [] })], { threadId: "thr_routine" });
  assert.equal(fromSession.exitCode, 1);
  assert.match(fromSession.stderr ?? "", /only on the user's Go: call visor_go/);
  const imported = await harness.runCli(["record-import", "[]"], { threadId: "thr_routine" });
  assert.equal(imported.exitCode, 1);
  const adopted = await harness.runCli(["chief", "adopt", TASK], { threadId: "thr_routine" });
  assert.equal(adopted.exitCode, 1);
  assert.match(adopted.stderr ?? "", /bb visor chief adopt writes by hand/);
  // Reads stay open to a session, the chief's included.
  assert.equal((await harness.runCli(["show", TASK], { threadId: "thr_routine" })).exitCode, 0);
  assert.doesNotMatch((await harness.runCli(["chief"], { threadId: "thr_routine" })).stderr ?? "", /writes by hand/);
  assert.doesNotMatch((await harness.runCli(["chief", "words"], { threadId: "thr_routine" })).stderr ?? "", /writes by hand/);
});

test("a thread this bb does not know is no session here, and a lookup that fails refuses", async (t) => {
  const lookup = async (failure: Error) => {
    const { bb, harness } = workHost(t, {
      sdk: {
        threads: {
          get: async () => {
            throw failure;
          },
          list: async () => [],
        },
        projects: { list: async () => [] },
      } as never,
    });
    await plugin(bb);
    return harness;
  };
  // A session of the daily bb writing to the practice bb: the practice bb knows no such thread.
  const practice = await lookup(new Error("HTTP 404: Thread not found"));
  assert.equal((await practice.runCli(["set", TASK, JSON.stringify({ steps: [] })], { threadId: "thr_daily" })).exitCode, 0);
  const down = await lookup(new Error("HTTP 500: the server is down"));
  const refusedSet = await down.runCli(["set", TASK, JSON.stringify({ steps: [] })], { threadId: "thr_daily" });
  assert.equal(refusedSet.exitCode, 1);
  assert.match(refusedSet.stderr ?? "", /writes by hand/);
});

test("a session in a crunch project is told so with its standing context, and one out of it is not", async (t) => {
  const crunch = await host(t, { projects: JSON.stringify({ [process.cwd()]: { crunch: true } }) });
  assert.match(await call(crunch, "visor_context", {}, { threadId: TASK }), /^This project is in crunch mode/);
  const plain = await host(t, { projects: JSON.stringify({ [process.cwd()]: { check: "true" } }) });
  assert.doesNotMatch(await call(plain, "visor_context", {}, { threadId: TASK }), /crunch mode/);
});

test("a projects setting that cannot be read hands the standing context as before, with no crunch note", async (t) => {
  const harness = await host(t, { projects: "{not json" });
  assert.equal(await call(harness, "visor_context", {}, { threadId: TASK }), "No standing context is set for this project.");
});

test("a session's instructions from the plugin stay under their budget", async (t) => {
  const harness = await host(t);
  const config = await harness.resolveAgentConfiguration(makePluginAgentConfigurationContext({ thread: { id: TASK } }));
  assert.ok((config.instructions ?? "").length <= 6 * 1024, `${(config.instructions ?? "").length} characters`);
});

test("a standing file the host cannot read refuses the plan, and names the file", async (t) => {
  const folder = process.cwd();
  const readable = new Set(["/w/CLAUDE.md"]);
  const { bb, harness } = workHost(t, {
    agentSkillIds: ["run-task", "grilling"],
    settings: { contextFiles: JSON.stringify({ always: ["/a/ALWAYS.md"], change: ["/s/STANDARDS.md"], folders: { [folder]: ["/w/CLAUDE.md"], "/elsewhere": ["/x/OTHER.md"] } }) },
    experimental_callHostRpc: (({ method, input }: { method: string; input: { paths?: string[] } }) => {
      // The standards cannot be read on this machine; the folder's file can.
      if (method === "readFiles") return { files: (input.paths ?? []).map((path) => ({ path, text: readable.has(path) ? `the text of ${path}` : null })) };
      if (method === "records") return { folders: [] };
      throw new Error(`no host method ${method} in this test`);
    }) as never,
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_1", environmentId: "env_1", title: threadId }),
        update: async () => ({}),
        list: async () => [],
        send: async () => ({}),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: folder }) },
      projects: { list: async () => [{ id: "proj_1", name: "shop", sources: [{ type: "local_path", hostId: "host_1", path: folder }] }] },
    } as never,
  } as never);
  await plugin(bb);
  await call(harness, "visor_begin", { title: "Add the export", kind: "change" }, { threadId: TASK });
  await call(harness, "visor_context", {}, { threadId: TASK });
  await call(harness, "visor_ground", GROUNDING, { threadId: TASK });
  await call(harness, "visor_brief", BRIEF, { threadId: TASK });
  await call(harness, "visor_intent", { ask: "Add an export of the time entries", asStated: true }, { threadId: TASK });
  const PLAN = {
    intent: "The shop exports its time entries.",
    steps: [{ title: "Build the export", owner: "claude", check: "The export test passes." }],
    changesData: false, renames: [], realSystems: [],
    ...DRAWN, risk: { reversible: true, undo: "A revert undoes it.", reach: "The shop repo only." },
    stakes: { approachOpen: false, wideReach: false },
  };
  const refusedPlan = () => refusal(harness, "visor_propose_plan", PLAN, { threadId: TASK });
  // The other folder's file is not this thread's: only its own and the always files are named.
  assert.match(await refusedPlan(), /cannot be read: \/a\/ALWAYS.md, \/s\/STANDARDS.md\./);
  // The host's signal that a watched file changed reads them again: no schedule runs.
  readable.add("/s/STANDARDS.md");
  await harness.experimental_emitHostSignal("host_1", "contextChanged", {});
  await until(refusedPlan, (text) => !text.includes("STANDARDS"), "the changed file read again");
  assert.match(await refusedPlan(), /cannot be read: \/a\/ALWAYS.md\./);
  // A file that reads now was handed with no text: the session must take it from visor_context first.
  readable.add("/a/ALWAYS.md");
  await harness.experimental_emitHostSignal("host_1", "contextChanged", {});
  await until(refusedPlan, (text) => /Call visor_context first/.test(text), "the second changed file read again");
  assert.match(await call(harness, "visor_context", {}, { threadId: TASK }), /the text of \/s\/STANDARDS.md/);
  await call(harness, "visor_propose_plan", PLAN, { threadId: TASK });
});
