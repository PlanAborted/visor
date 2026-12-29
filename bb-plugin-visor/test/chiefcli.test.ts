// The chief through the real plugin: a standing rule kept before takeTicket told to the user once, the chief's
// thread made once and tasks put under it from the command line, and the tools each thread gets.
// bb is the SDK's fake host.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makePluginAgentConfigurationContext } from "@get-bb/plugin-sdk/testing";
import { CHIEF_FIRST_PROMPT } from "../kernel/said.js";
import plugin from "../server.js";
import { workHost } from "./support/host.js";

const TASK = "thr_task";

const KEPT = [
  { id: "r1", kind: "take-ticket", folder: "/code/work", quote: "take my tickets when they start", at: 1 },
  { id: "r2", kind: "fix-setup", folder: "/code/setup", quote: "fix setup faults without asking", at: 2 },
  { id: "r3", kind: "take-ticket", folder: "/code/work", quote: "and take them in pro", at: 3 },
];

async function host(t: TestContext, { chief = null as string | null, rules = KEPT as unknown[], pushFails = false, installedFrom = null as string | null } = {}) {
  const spawned: { title?: string; pinned?: boolean; prompt: string }[] = [];
  const updates: { threadId: string; parentThreadId?: string; parentNotifications?: string }[] = [];
  const sent: { threadId: string; text: string }[] = [];
  const pushed: { title: string; body: string }[] = [];
  const { bb, harness } = workHost(t, {
    agentSkillIds: ["run-task", "grilling"],
    sdk: {
      threads: {
        list: async () => [],
        get: async ({ threadId }: { threadId: string }) => {
          if (threadId === "thr_unknown") throw new Error("404 not found");
          return { id: threadId, title: threadId, projectId: "proj_1", parentThreadId: null, status: "idle", archivedAt: null, deletedAt: null };
        },
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
        spawn: async (input: { title?: string; pinned?: boolean; prompt: string }) => (spawned.push(input), { id: "thr_chief_new" }),
        update: async (input: { threadId: string; parentThreadId?: string; parentNotifications?: string }) => (updates.push(input), {}),
        send: async (input: { threadId: string; input: { text: string }[] }) => (sent.push({ threadId: input.threadId, text: input.input[0]?.text ?? "" }), {}),
      },
      projects: { list: async () => [{ id: "proj_1", name: "dotfiles", sources: [] }] },
      plugins: {
        ...(installedFrom ? { getSource: async () => ({ requested: installedFrom, resolved: installedFrom }) } : {}),
        callRpc: async ({ input }: { input: { title: string; body: string } }) => {
          if (pushFails) throw new Error("push-notifications is not installed");
          pushed.push(input);
          return { ok: true, channels: ["web"] };
        },
      },
    } as never,
  });
  if (chief) await bb.storage.kv.set("chief", { threadId: chief });
  await bb.storage.kv.set("rules", rules);
  await plugin(bb);
  return { bb, harness, spawned, updates, sent, pushed };
}

test("a take-ticket rule kept before takeTicket tells the user once which folder to set, and no rule is kept after", async (t) => {
  const { bb, harness, pushed } = await host(t);
  await new Promise((settled) => setImmediate(settled));
  assert.equal(pushed.length, 1);
  assert.match(pushed[0]!.body, /"takeTicket": true .* for \/code\/work, and on each entry under it:/);
  assert.doesNotMatch(pushed[0]!.body, /\/code\/setup/, "a rule of another kind names no folder");
  assert.equal(await bb.storage.kv.get("rules"), undefined);
  assert.equal("rules" in ((await harness.callRpc("chief_get", null)) as object), false);
});

test("a take-ticket rule for every project names every project folder", async (t) => {
  const { pushed } = await host(t, { rules: [{ id: "r1", kind: "take-ticket", folder: null, quote: "take my tickets", at: 1 }] });
  await new Promise((settled) => setImmediate(settled));
  assert.match(pushed[0]?.body ?? "", / for every project folder, /);
});

test("kept rules of no take-ticket kind tell nothing, and the key goes", async (t) => {
  const { bb, pushed } = await host(t, { rules: [KEPT[1]] });
  await new Promise((settled) => setImmediate(settled));
  assert.deepEqual(pushed, []);
  assert.equal(await bb.storage.kv.get("rules"), undefined);
});

test("while the notification fails, the kept rules stay for the next load to tell", async (t) => {
  const { bb } = await host(t, { pushFails: true });
  await new Promise((settled) => setImmediate(settled));
  assert.deepEqual(await bb.storage.kv.get("rules"), KEPT);
});

test("bb visor chief start makes the chief's thread once, pinned, and the state names it", async (t) => {
  const { harness, spawned } = await host(t);
  const first = await harness.runCli(["chief", "start", "dotfiles"]);
  assert.equal(first.exitCode, 0, first.stderr);
  assert.match(first.stdout ?? "", /The chief is thread thr_chief_new/);
  const again = await harness.runCli(["chief", "start", "dotfiles"]);
  assert.match(again.stdout ?? "", /The chief is thread thr_chief_new/);
  assert.equal(spawned.length, 1);
  assert.equal(spawned[0]?.title, "Chief");
  assert.equal(spawned[0]?.pinned, true);
  assert.equal(spawned[0]?.prompt, CHIEF_FIRST_PROMPT);
  const state = await harness.runCli(["chief"]);
  assert.equal((JSON.parse(state.stdout ?? "{}") as { threadId: string }).threadId, "thr_chief_new");
  assert.equal((await harness.runCli(["chief", "start", "nowhere"])).exitCode, 1);
});

test("bb visor chief adopt puts a task under the chief, and wake asks it for its first pass", async (t) => {
  const { harness, updates, sent } = await host(t, { chief: "thr_chief" });
  assert.equal((await harness.runCli(["chief", "adopt", TASK])).exitCode, 0);
  assert.deepEqual(updates.find((each) => each.threadId === TASK && each.parentThreadId), {
    threadId: TASK,
    parentThreadId: "thr_chief",
    parentNotifications: "stuck",
  });
  assert.equal((await harness.runCli(["chief", "wake"])).exitCode, 0);
  assert.deepEqual(sent.at(-1), { threadId: "thr_chief", text: CHIEF_FIRST_PROMPT });
});

test("the chief's thread gets only the chief's tools, and a task's thread none of them", async (t) => {
  const { harness } = await host(t, { chief: "thr_chief" });
  const chief = await harness.resolveAgentConfiguration(makePluginAgentConfigurationContext({ thread: { id: "thr_chief" } }));
  const names = chief.tools.map((tool) => tool.name).sort();
  assert.ok(names.includes("visor_chief_tell") && names.includes("visor_decisions"), names.join(", "));
  assert.ok(!names.includes("visor_step"));
  assert.deepEqual(chief.skills, []);
  const session = await harness.resolveAgentConfiguration(makePluginAgentConfigurationContext({ thread: { id: TASK } }));
  assert.ok(!session.tools.some((tool) => tool.name.startsWith("chief_")));
});

test("a skill the installed folder lacks leaves a task session its tools and instructions, and reaches the chief once", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "visor-installed-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  mkdirSync(join(folder, "skills", "grilling"), { recursive: true });
  writeFileSync(join(folder, "skills", "grilling", "SKILL.md"), "---\nname: grilling\n---\n");
  const { harness, sent } = await host(t, { chief: "thr_chief", installedFrom: `path:${folder}` });
  const resolve = () => harness.resolveAgentConfiguration(makePluginAgentConfigurationContext({ thread: { id: TASK } }));
  const session = await resolve();
  await resolve();
  await new Promise((settled) => setImmediate(settled));
  assert.deepEqual(session.skills, ["grilling"]);
  assert.ok(session.tools.some((tool) => tool.name === "visor_step"));
  assert.ok(session.instructions);
  const faults = sent.filter((each) => each.threadId === "thr_chief" && each.text.includes("lacks the skills run-task"));
  assert.equal(faults.length, 1, sent.map((each) => each.text).join("\n---\n"));
});

test("a task session's instructions name the installed run-task folder, which a plugin reload keeps, and a copy bb holds names none", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "visor-installed-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  // A folder that lacks the task skill names nowhere to read it.
  const bare = await host(t, { chief: "thr_chief", installedFrom: `path:${folder}` });
  const fromBare = await bare.harness.resolveAgentConfiguration(makePluginAgentConfigurationContext({ thread: { id: TASK } }));
  assert.ok(!fromBare.instructions?.includes("The run-task skill's files are in"), fromBare.instructions ?? "");
  mkdirSync(join(folder, "skills", "run-task"), { recursive: true });
  writeFileSync(join(folder, "skills", "run-task", "SKILL.md"), "---\nname: run-task\n---\n");
  const installed = await host(t, { chief: "thr_chief", installedFrom: `path:${folder}` });
  const session = await installed.harness.resolveAgentConfiguration(makePluginAgentConfigurationContext({ thread: { id: TASK } }));
  assert.ok(session.instructions?.includes(`The run-task skill's files are in ${join(folder, "skills", "run-task")}: read its stage files there`), session.instructions ?? "");
  const copied = await host(t, { chief: "thr_chief", installedFrom: "npm:bb-plugin-visor@0.1.0" });
  const fromCopy = await copied.harness.resolveAgentConfiguration(makePluginAgentConfigurationContext({ thread: { id: TASK } }));
  assert.ok(!fromCopy.instructions?.includes("The run-task skill's files are in"), fromCopy.instructions ?? "");
});

test("a missing skill found before the chief exists reaches the chief at the next session start", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "visor-installed-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  mkdirSync(join(folder, "skills", "grilling"), { recursive: true });
  writeFileSync(join(folder, "skills", "grilling", "SKILL.md"), "---\nname: grilling\n---\n");
  const { harness, sent } = await host(t, { installedFrom: `path:${folder}` });
  const resolve = () => harness.resolveAgentConfiguration(makePluginAgentConfigurationContext({ thread: { id: TASK } }));
  const settle = () => new Promise((settled) => setImmediate(settled));
  await resolve();
  await settle();
  assert.equal((await harness.runCli(["chief", "start", "dotfiles"])).exitCode, 0);
  await resolve();
  await settle();
  await resolve();
  await settle();
  const faults = sent.filter((each) => each.threadId === "thr_chief_new" && each.text.includes("lacks the skills run-task"));
  assert.equal(faults.length, 1, sent.map((each) => each.text).join("\n---\n"));
});

test("a plugin bb holds its own copy of selects every session skill", async (t) => {
  const { harness } = await host(t, { chief: "thr_chief", installedFrom: "npm:bb-plugin-visor@0.1.0" });
  const session = await harness.resolveAgentConfiguration(makePluginAgentConfigurationContext({ thread: { id: TASK } }));
  assert.deepEqual(session.skills, ["run-task", "grilling"]);
});

test("bb visor chief claims reads the chief's reply against the open tasks, and prints nothing for another thread's", async (t) => {
  const { harness } = await host(t, { chief: "thr_chief" });
  assert.equal((await harness.runCli(["set", "thr_shop", JSON.stringify({ keys: ["SHOP-12"] })])).exitCode, 0);
  // A thread bb deleted can stay in the open index: it names no task, and the read goes on.
  assert.equal((await harness.runCli(["set", "thr_unknown", JSON.stringify({ keys: ["SHOP-99"] })])).exitCode, 0);
  const reply = "SHOP-12 still waits for your Go.";
  const read = await harness.runCli(["chief", "claims", "thr_chief", reply]);
  assert.equal(read.exitCode, 0, read.stderr);
  assert.deepEqual(JSON.parse(read.stdout ?? ""), { named: [{ id: "thr_shop", by: "SHOP-12", how: "key" }], stated: [{ kind: "waitsOnUser", words: "waits for your" }], sendBack: null });
  // Each claim lands in the plugin's log, the record the hook no longer sends back to the chief.
  const warned = () => harness.logEntries.filter((entry) => entry.level === "warn" && entry.message.startsWith("chief reply")).map((entry) => entry.message);
  assert.deepEqual(warned(), [
    "chief reply names a task in prose: SHOP-12 (thr_shop, by key)",
    `chief reply states a task's state by hand: "waits for your" (waitsOnUser)`,
  ]);
  assert.equal((await harness.runCli(["chief", "claims", TASK, reply])).stdout, "");
  assert.equal(warned().length, 2);
  // A wrong task line is read against the task's own record, and logged.
  const lines = async (text: string) => (JSON.parse((await harness.runCli(["chief", "claims", "thr_chief", text])).stdout ?? "") as { sendBack: string | null }).sendBack;
  assert.equal(await lines('::task{id="thr_shop"}'), null);
  assert.match((await lines('::task{id="thr_shop" decision="built:1"}')) ?? "", /"built:1" is none of the task's questions[\s\S]*- ::task\{id="thr_shop"\} draws the task/);
  for (const none of ['::task{id="thr_nothing"}', '::task{id="not a thread"}']) assert.match((await lines(none)) ?? "", /It names no task/, none);
  assert.equal(warned().at(-1), 'chief reply holds a wrong task line: ::task{id="not a thread"}');
  assert.equal((await harness.runCli(["chief", "claims", "thr_chief"])).exitCode, 1);
});
