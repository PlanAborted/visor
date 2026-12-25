// The one read of every account's usage, from the plugins that answer bb's usage contract: with a pool, with the
// machine's own logins alone, with both, and with a source that fails.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { createFakePluginHost } from "@get-bb/plugin-sdk/testing";
import { createUsage } from "../domains/usage/index.js";

const HERE = "host_here";
const RESET = "2026-12-26T07:00:00.000Z";
const LIST = "provider-usage.v1.listResources";
const FIVE_HOURS = 5 * 3_600_000;

interface Fake { id: string; provider?: string; key?: string | null; label?: string; host?: string | null; status?: string; message?: string; windows?: object[]; fails?: string }
type Source = { resources: Fake[] } | { fails: string };
const window = (usedPercent: number, over: object = {}) => ({ kind: "five-hour", id: "primary", label: "Five-hour limit", usedPercent, resetsAt: RESET, model: null, cost: null, ...over });
const pooled = (id: string, over: Partial<Fake> = {}): Fake => ({ id, key: `key-${id}`, label: `${id}@example.test`, host: null, windows: [window(40)], ...over });
const login = (over: Partial<Fake> = {}): Fake => ({ id: "login", key: null, label: "Claude Code", host: HERE, windows: [window(36)], ...over });
const inPool = (id: string, label: string, over: object = {}) => ({ id, provider: "claude", kind: "oauth", label, enabled: true, active: false, status: "ready", limitWindows: [{ slot: "primary", status: "allowed" }], familyWeekly: { fable: null }, ...over });
const status = (accounts: object[], claude = true) => ({ routing: { claude, codex: false }, accounts });

/** Reads the usage where these plugins run; `pool` is the pool's own status, or why it gives none. */
async function readOf(t: TestContext, sources: Record<string, Source>, pool: object | string = status([])) {
  const resourceOf = (source: Source, id: string) => ("fails" in source ? undefined : source.resources.find((each) => each.id === id))!;
  const callRpc = async ({ pluginId, method, input, outputSchema }: { pluginId: string; method: string; input?: unknown; outputSchema: { parse(value: unknown): unknown } }) => {
    const source = sources[pluginId]!;
    if (method === "status.get") {
      if (typeof pool === "string") throw new Error(pool);
      return outputSchema.parse(pool);
    }
    if ("fails" in source) throw new Error(source.fails);
    if (method === LIST) return outputSchema.parse({ resources: source.resources.map(({ id, provider = "claude-code", key = null, label = id, host }) => ({ id, accountKey: key, providerId: provider, label, scope: host ? { kind: "host", hostId: host, hostName: "Mac" } : { kind: "shared" } })) });
    const resource = resourceOf(source, (input as { resourceId: string }).resourceId);
    if (resource.fails) throw new Error(resource.fails);
    return outputSchema.parse({ accountKey: resource.key ?? null, observedAt: 1, usage: { status: resource.status ?? "ok", message: resource.message, planLabel: "Max", windows: resource.windows } });
  };
  const discover = async () => Object.keys(sources).map((pluginId) => ({ pluginId, displayName: pluginId === "account-pool" ? "Account Pooler" : pluginId, method: LIST }));
  const { bb, harness } = createFakePluginHost({ pluginId: "visor", sdk: { plugins: { experimental_discoverRpc: discover, callRpc } } as never });
  t.after(() => harness.dispose());
  return createUsage(bb, { localHostId: async () => HERE }).read();
}
const short = (usage: Awaited<ReturnType<typeof readOf>>) => usage.accounts.map((each) => [each.name, each.state, each.serves]);
const signedOut = login({ status: "unauthenticated", windows: [] });

test("with a pool, each account shows by its own label, and the machine's signed-out login does not", async (t) => {
  const usage = await readOf(t, { "provider-claude-code": { resources: [signedOut] }, "account-pool": { resources: [pooled("a"), pooled("b")] } }, status([inPool("a", "Aleks", { active: true }), inPool("b", "Stefan")]));
  assert.deepEqual(short(usage), [["Aleks", "ok", true], ["Stefan", "ok", true]]);
  assert.deepEqual(usage.accounts[0], { id: "a", provider: "claude-code", name: "Aleks", plan: "Max", state: "ok", why: null, readAt: 1, active: true, refused: false, serves: true, windows: [{ label: "Five-hour limit", usedPercent: 40, resetsAt: Date.parse(RESET), lengthMs: FIVE_HOURS, model: null }] });
  assert.deepEqual(usage.failed, []);
});

test("with no pool, the machine's logins are the accounts, and a signed-out one is a failure", async (t) => {
  assert.deepEqual(short(await readOf(t, { "provider-claude-code": { resources: [login()] }, "provider-codex": { resources: [login({ id: "c", provider: "codex", status: "expired", windows: [] }), login({ id: "g", provider: "acp", status: "not_installed", windows: [] })] } })), [[null, "ok", true], [null, "signed-out", false]]);
  // Another machine's login is not this one's.
  assert.deepEqual(short(await readOf(t, { "provider-claude-code": { resources: [login({ host: "host_other" })] } })), []);
});

test("a pool that does not run the work leaves it to the machine's login", async (t) => {
  const sources = (machine: Fake) => ({ "account-pool": { resources: [pooled("a")] }, "provider-claude-code": { resources: [machine] } });
  // The pool is installed and does not route Claude Code.
  assert.deepEqual(short(await readOf(t, sources(login()), status([inPool("a", "Aleks")], false))), [["Aleks", "ok", false], [null, "ok", true]]);
  // Every account of the pool is off: the machine's sign-out stops the work, so it shows.
  assert.deepEqual(short(await readOf(t, sources(signedOut), status([inPool("a", "Aleks", { enabled: false, status: "disabled" })]))), [["Aleks", "off", false], [null, "signed-out", false]]);
});

test("a login the pool also holds shows once, and one it does not hold shows as not in use", async (t) => {
  const pool = status([inPool("a", "Aleks")]);
  assert.deepEqual(short(await readOf(t, { "provider-claude-code": { resources: [login({ key: "key-a" })] }, "account-pool": { resources: [pooled("a")] } }, pool)), [["Aleks", "ok", true]]);
  assert.deepEqual(short(await readOf(t, { "provider-claude-code": { resources: [login({ key: "key-z" })] }, "account-pool": { resources: [pooled("a")] } }, pool)), [["Aleks", "ok", true], [null, "ok", false]]);
});

test("a pool account that is off, signed out or refused is each what it is", async (t) => {
  const usage = await readOf(t, { "account-pool": { resources: [pooled("off"), pooled("out", { status: "error", message: "No usage" }), pooled("full", { windows: [window(99)] })] } }, status([
    inPool("off", "Off", { enabled: false, status: "disabled" }),
    inPool("out", "Out", { status: "error" }),
    inPool("full", "Full", { status: "exhausted", limitWindows: [{ slot: "primary", status: "rejected" }] }),
    inPool("key", "Key", { kind: "api-key" }),
  ]));
  assert.deepEqual(short(usage), [["Off", "off", false], ["Out", "signed-out", false], ["Full", "ok", true], ["Key", "ok", true]]);
  assert.deepEqual([usage.accounts[2]!.refused, usage.accounts[2]!.windows[0]!.usedPercent], [true, 100]);
});

test("two pool accounts with one label show the contract's label", async (t) => {
  const usage = await readOf(t, { "account-pool": { resources: [pooled("a"), pooled("b")] } }, status([inPool("a", "Team"), inPool("b", "Team")]));
  assert.deepEqual(usage.accounts.map((each) => each.name), ["a@example.test", "b@example.test"]);
});

test("a source that fails is said, and the others still show", async (t) => {
  const down = await readOf(t, { "provider-codex": { fails: "no answer" }, "provider-claude-code": { resources: [login({ fails: "timed out" })] } });
  assert.deepEqual(down.failed, [{ source: "provider-codex", why: "It did not list its accounts: no answer" }]);
  assert.deepEqual(down.accounts.map((each) => [each.state, each.why]), [["unread", "timed out"]]);
  // The pool lists its accounts and does not say which are on: they show, and so does the login it may hide.
  const unsure = await readOf(t, { "account-pool": { resources: [pooled("a")] }, "provider-claude-code": { resources: [signedOut] } }, "no status");
  assert.deepEqual(short(unsure), [["a@example.test", "ok", true], [null, "signed-out", false]]);
  assert.deepEqual(unsure.failed, [{ source: "Account Pooler", why: "It did not say which accounts are on: no status" }]);
});
