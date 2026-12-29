// The projects setting is a check that fails closed: while it cannot give a project's setup,
// every session there loads no claude.ai connector, and the user is told once per fault.
// bb is the SDK's fake host, with the settings domain alone, two project folders and a push plugin.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { CONNECTORS_ENV, createSettings, FOLD_SERVICE } from "../domains/settings/index.js";
import { workHost } from "./support/host.js";
import { until } from "./support/until.js";
import { CRUNCH_ENV } from "../model/index.js";

const QUIET = "/code/quiet";
const folders: Record<string, string> = { proj_quiet: QUIET, proj_loud: "/code/loud" };
const OFF = [[CONNECTORS_ENV, "false"]];

async function host(t: TestContext, projects: string) {
  const notices: { title: string; body: string }[] = [];
  const { bb, harness } = workHost(t, {
    settings: { projects },
    sdk: {
      plugins: {
        callRpc: async ({ pluginId, method, input }: { pluginId: string; method: string; input: { title: string; body: string } }) => {
          assert.deepEqual([pluginId, method], ["push-notifications", "notifications.send"]);
          notices.push(input);
          return { ok: true, channels: ["web"] };
        },
      },
    } as never,
  });
  const settings = createSettings(bb, { folderOf: async (projectId) => folders[projectId], keepProject: async () => assert.fail("no new repo in this test") });
  assert.equal(harness.registrations.hooks["message.dispatch"], null, "no session is refused");
  const env = async (projectId: string | null) => {
    const resolved = await harness.resolveProviderEnv("claude-code", { threadId: null, projectId, hostId: "host_1" });
    await new Promise((settled) => setImmediate(settled));
    return resolved.map(({ name, value }) => [name, value]);
  };
  return { env, notices, settings, set: (value: string) => harness.setSettings({ projects: value }) };
}

test("an unreadable projects setting starts every session with no connector, and tells the user once", async (t) => {
  const { env, notices } = await host(t, "{ not json");
  assert.deepEqual(await env("proj_quiet"), OFF);
  assert.deepEqual(await env("proj_loud"), OFF);
  assert.equal(notices.length, 1);
  assert.match(notices[0]!.title, /Projects setting broken: sessions load no claude\.ai connector/);
  assert.match(notices[0]!.body, /projects setting is not JSON/);
});

test("an invalid projects setting starts every session with no connector, and the notice names the bad entry", async (t) => {
  const { env, notices } = await host(t, JSON.stringify({ [QUIET]: { connectors: "no" } }));
  assert.deepEqual(await env("proj_loud"), OFF);
  assert.deepEqual(await env("proj_quiet"), OFF);
  assert.equal(notices.length, 1);
  assert.match(notices[0]!.body, /projects setting is invalid at \/code\/quiet\.connectors: /);
});

test("a valid projects setting turns off connectors only where a project uses none, and tells nothing", async (t) => {
  const { env, notices } = await host(t, JSON.stringify({ [QUIET]: { connectors: false } }));
  assert.deepEqual(await env("proj_quiet"), OFF);
  assert.deepEqual(await env("proj_loud"), []);
  // Model listing serves no project, so the setting is not read for it.
  assert.deepEqual(await env(null), []);
  assert.deepEqual(notices, []);
});

test("a setting fixed and broken again tells the user again", async (t) => {
  const { env, notices, set } = await host(t, "{ not json");
  await env("proj_loud");
  await set("{}");
  assert.deepEqual(await env("proj_loud"), []);
  await set("{ not json");
  assert.deepEqual(await env("proj_loud"), OFF);
  assert.equal(notices.length, 2);
});

test("a slack setting that still holds the retired people list loads, and the user is told once what it ignores", async (t) => {
  const notices: { title: string; body: string }[] = [];
  const { bb } = workHost(t, {
    settings: { slack: JSON.stringify({ enabled: true, mute: [], people: [{ id: "U0SAM", name: "Sam", role: "dev" }] }) },
    sdk: { plugins: { callRpc: async ({ input }: { input: { title: string; body: string } }) => (notices.push(input), { ok: true, channels: ["web"] }) } } as never,
  });
  const settings = createSettings(bb, { folderOf: async () => undefined, keepProject: async () => assert.fail("no new repo in this test") });
  assert.deepEqual(await settings.slack(), { enabled: true, mute: [] });
  assert.deepEqual(await settings.slack(), { enabled: true, mute: [] });
  await new Promise((settled) => setImmediate(settled));
  assert.equal(notices.length, 1);
  assert.match(notices[0]!.body, /slack setting holds keys it no longer reads, and ignores them: people/);
});

test("a crunch project is listed in crunch mode and its sessions start with BB_CRUNCH=1, and the others are not", async (t) => {
  const { env, settings } = await host(t, JSON.stringify({ [QUIET]: { crunch: true }, "/code/loud": { crunch: false } }));
  assert.deepEqual(await settings.crunchFolders(), [QUIET]);
  assert.deepEqual(await env("proj_quiet"), [[CRUNCH_ENV, "1"]]);
  assert.deepEqual(await env("proj_loud"), []);
});

test("a new repo with no GitHub gets its own entry that lands on main, with every other key of the folder that holds it, kept and set live", async (t) => {
  const kept: [string, unknown][] = [];
  const projects = { "/code": { landing: "pull-request", land: "bin/land", check: "npm test", work: true }, "/code/other": { landing: "pull-request" } };
  const { bb } = workHost(t, { settings: { projects: JSON.stringify(projects) } });
  const settings = createSettings(bb, { folderOf: async () => undefined, keepProject: async (folder, entry) => (kept.push([folder, entry]), true) });
  await settings.landOnMain("/code/fresh");
  assert.deepEqual(kept, [["/code/fresh", { check: "npm test", work: true, landing: "main" }]]);
  assert.deepEqual([(await settings.projectAt("/code/fresh"))?.landing, (await settings.projectAt("/code/fresh"))?.check], ["main", "npm test"]);
  assert.equal((await settings.projectAt("/code/fresh"))?.land, undefined, "the holding folder's land command is not the new repo's");
  assert.equal((await settings.projectAt("/code/other"))?.landing, "pull-request");
  assert.equal((await settings.projectAt("/code/shop"))?.landing, "pull-request");
  // A profile that cannot keep it leaves the live setting as it was.
  const other = workHost(t, { settings: { projects: JSON.stringify(projects) } });
  const failing = createSettings(other.bb, { folderOf: async () => undefined, keepProject: async () => assert.fail("no profile") });
  await assert.rejects(failing.landOnMain("/code/later"), /no profile/);
  assert.equal((await failing.projectAt("/code/later"))?.landing, "pull-request");
  // A profile that holds the folder already keeps its own entry, and the live setting stays as the next apply sets it.
  const held = workHost(t, { settings: { projects: JSON.stringify(projects) } });
  const holding = createSettings(held.bb, { folderOf: async () => undefined, keepProject: async () => false });
  await assert.rejects(holding.landOnMain("/code/held"), /holds an entry for \/code\/held already/);
  assert.equal((await holding.projectAt("/code/held"))?.landing, "pull-request");
});

/** bb's own fold of finished turns, as the plugin reads and writes it. */
async function folding(t: TestContext, before: Record<string, string>, refuses = false, kept = true) {
  const general = { providerCompletedTurnDisplay: before, streamerMode: true };
  const written: (typeof general)[] = [];
  const { bb, harness } = workHost(t, {
    sdk: {
      providers: { list: async () => [{ id: "claude-code" }, { id: "codex" }] },
      system: {
        config: async () => ({ generalSettings: general }),
        updateGeneralSettings: async (next: typeof general) => {
          if (refuses) throw new Error("bb refused it");
          written.push(next);
          Object.assign(general, next);
          return next;
        },
      },
    } as never,
  });
  if (!kept) {
    const define = bb.settings.define.bind(bb.settings);
    t.mock.method(bb.settings, "define", ((of: never) => ({ ...(define(of) as object), experimental_set: async () => assert.fail("not kept") })) as never);
  }
  return { harness, written, settings: createSettings(bb, { folderOf: async () => undefined, keepProject: async () => assert.fail("no new repo in this test") }) };
}

test("the tool calls switch has bb keep every provider's finished turns flat, then fold them, and leaves bb's other settings", async (t) => {
  const { settings, written } = await folding(t, { gone: "flat", codex: "collapse" });
  await settings.handlers.tool_calls_set({ shown: true });
  assert.equal((await settings.get()).showToolCalls, true);
  await settings.handlers.tool_calls_set({ shown: false });
  assert.equal((await settings.get()).showToolCalls, false);
  assert.deepEqual(written, [
    { providerCompletedTurnDisplay: { gone: "flat", "claude-code": "flat", codex: "flat" }, streamerMode: true },
    { providerCompletedTurnDisplay: { gone: "flat", "claude-code": "collapse", codex: "collapse" }, streamerMode: true },
  ]);
});

test("bb's fold follows the setting from the load on, and when another page changes it", async (t) => {
  const { harness, written } = await folding(t, { "claude-code": "flat", codex: "flat" });
  harness.runService(FOLD_SERVICE);
  await until(() => written.length, (count) => count === 1, "the fold at the load");
  await harness.setSettings({ showToolCalls: true });
  await until(() => written.length, (count) => count === 2, "the fold after the change");
  assert.deepEqual(written.map((each) => each.providerCompletedTurnDisplay.codex), ["collapse", "flat"]);
});

test("a setting that cannot be kept fails the press and folds bb's turns again", async (t) => {
  const { settings, written } = await folding(t, { "claude-code": "collapse", codex: "collapse" }, false, false);
  await assert.rejects(settings.handlers.tool_calls_set({ shown: true }), /not kept/);
  assert.equal(written.at(-1)?.providerCompletedTurnDisplay.codex, "collapse");
});

test("a fold bb refuses fails the press and leaves the switch as it was", async (t) => {
  const { settings } = await folding(t, {}, true);
  await assert.rejects(settings.handlers.tool_calls_set({ shown: true }), /bb refused it/);
  assert.equal((await settings.get()).showToolCalls, false);
});
