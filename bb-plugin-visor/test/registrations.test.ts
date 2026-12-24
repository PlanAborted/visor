// The lists that name the plugin's registrations by hand, held to what the plugin registers: the tools each
// thread gets, and what the dotfiles' real-system hook lets a session run (gate-real-systems.sh). The hook is
// run as Claude Code runs it, on a session's thread, so its answer is the one a session gets.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { makePluginAgentConfigurationContext } from "@get-bb/plugin-sdk/testing";
import { taskSchema } from "../model/index.js";
import plugin from "../server.js";
import { workHost } from "./support/host.js";

const TASK = "thr_task";
const CHIEF = "thr_chief";
const LEAD = "thr_lead";
const HOOK = fileURLToPath(new URL("../../claude/guards/hooks/gate-real-systems.sh", import.meta.url));

async function host(t: TestContext) {
  const { bb, harness } = workHost(t, {
    agentSkillIds: ["run-task", "grilling"],
    sdk: {
      threads: {
        list: async ({ threadIds = [] }: { threadIds?: string[] }) => threadIds.map((id) => ({ id, status: "idle", archivedAt: null })),
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, projectId: "proj_1", parentThreadId: null, status: "idle", archivedAt: null }),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
      },
      projects: { list: async () => [] },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await bb.storage.kv.set("index", [LEAD]);
  await bb.storage.kv.set(`task:${LEAD}`, taskSchema.parse({ swarm: { branch: "swarm/thr_lead", split: [], threads: {} } }));
  await plugin(bb);
  return harness;
}

/** Whether the hook keeps a command from a session's shell: it denies it, or lets it run. */
function hookDenies(command: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const child = spawn("bash", [HOOK], { env: { ...process.env, BB_THREAD_ID: TASK } });
    let out = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) return reject(new Error(`the hook exited ${code} on: ${command}`));
      resolve(out.trim() !== "" && JSON.parse(out).hookSpecificOutput.permissionDecision === "deny");
    });
    child.stdin.end(JSON.stringify({ tool_name: "Bash", tool_input: { command } }));
  });
}

/** The names of a set the hook spells out in its source, as RPC_READS. */
function hookSet(name: string): string[] {
  const body = readFileSync(HOOK, "utf8").match(new RegExp(`${name} = \\{([^}]*)\\}`))?.[1];
  assert.ok(body, `the hook holds no ${name}`);
  return [...body.matchAll(/"([^"]+)"/g)].map((each) => each[1]!).sort();
}

/** Each command the usage names, as its words after bb visor, and whether it takes a thread next. */
function commandsOf(usage: string) {
  return usage
    .split("\n")
    .filter((line) => line.startsWith("  bb visor "))
    .map((line) => {
      const words = line.trim().split(/\s+/).slice(2);
      const end = words.findIndex((word) => !/^[a-z][a-z-]*$/.test(word));
      return { form: words.slice(0, end).join(" "), thread: words[end]?.startsWith("<thread-id>") ?? false };
    })
    .filter((each, index, all) => all.findIndex((other) => other.form === each.form) === index);
}

test("the tools a thread can get are the tools the plugin registers, each in the session's list, a swarm's lead's, a routine run's or the chief's", async (t) => {
  const harness = await host(t);
  const session = await harness.resolveAgentConfiguration(makePluginAgentConfigurationContext({ thread: { id: TASK } }));
  const chief = await harness.resolveAgentConfiguration(makePluginAgentConfigurationContext({ thread: { id: CHIEF } }));
  const routine = await harness.resolveAgentConfiguration(makePluginAgentConfigurationContext({ thread: { id: "thr_run" }, origin: { kind: null, pluginId: "automations" } }));
  const lead = await harness.resolveAgentConfiguration(makePluginAgentConfigurationContext({ thread: { id: LEAD } }));
  assert.deepEqual(session.tools.filter((tool) => tool.name.startsWith("visor_swarm_")), [], "a session that leads no swarm gets none of the lead's tools");
  const given = new Set([...session.tools, ...lead.tools, ...routine.tools, ...chief.tools].map((tool) => tool.name));
  assert.deepEqual([...given].sort(), harness.registrations.agentTools.map((tool) => tool.name).sort());
});

test("the hook lets a session run exactly the bb visor commands the plugin lets it run, and names no other", async (t) => {
  const harness = await host(t);
  const commands = commandsOf((await harness.runCli([])).stdout ?? "");
  assert.ok(commands.some((each) => each.form === "chief words"), "the usage names every subcommand");
  const answers = await Promise.all(
    commands.map(async ({ form, thread }) => {
      const argv = [...form.split(" "), ...(thread ? [TASK] : [])];
      const result = await harness.runCli(argv, { threadId: TASK } as never).catch(() => ({ stderr: "" }));
      const plugin = /writes by hand/.test(result.stderr ?? "");
      return { form, plugin, hook: await hookDenies(`bb visor ${argv.join(" ")}`) };
    }),
  );
  assert.deepEqual(
    answers.filter((each) => each.plugin !== each.hook),
    [],
    "a command the plugin refuses from a session's shell is one the hook denies, and only those",
  );
  const forms = new Set(commands.map((each) => each.form));
  assert.deepEqual(hookSet("WORK_READS").filter((name) => !forms.has(name)), [], "every read the hook names is a command");
});

test("the hook lets a session call exactly the rpc methods it names as reads, and each is one the plugin serves", async (t) => {
  const harness = await host(t);
  const methods = harness.registrations.rpcMethods;
  const denied = await Promise.all(methods.map((method) => hookDenies(`bb plugin rpc call visor ${method}`)));
  assert.deepEqual(methods.filter((_, index) => !denied[index]).sort(), hookSet("RPC_READS"));
});
