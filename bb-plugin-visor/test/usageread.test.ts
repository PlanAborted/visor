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

interface Fake { id: string; provider?: string; key?: string | null; label?: string; host?: string | null; status?: string; message?: string; windows?: object[]; fails?: string; hangs?: boolean }
type Source = { resources: Fake[] } | { fails: string };
const window = (usedPercent: number, over: object = {}) => ({ kind: "five-hour", id: "primary", label: "Five-hour limit", usedPercent, resetsAt: RESET, model: null, cost: null, ...over });
const pooled = (id: string, over: Partial<Fake> = {}): Fake => ({ id, key: `key-${id}`, label: `${id}@example.test`, host: null, windows: [window(40)], ...over });
const login = (over: Partial<Fake> = {}): Fake => ({ id: "login", key: null, label: "Claude Code", host: HERE, windows: [window(36)], ...over });
const inPool = (id: string, label: string, over: object = {}) => ({ id, provider: "claude", kind: "oauth", label, enabled: true, active: false, status: "ready", limitWindows: [{ slot: "primary", status: "allowed", resetAt: null, utilization: 0.4 }], familyWeekly: { fable: null }, extraUsage: null, usageRestriction: null, ...over });
const status = (accounts: object[], claude = true) => ({ routing: { claude, codex: false }, accounts });

/** Reads the usage where these plugins run; `pool` is the pool's own status, or why it gives none. */
async function readOf(t: TestContext, sources: Record<string, Source>, pool: object | string = status([])) {
  const resourceOf = (source: Source, id: string) => ("fails" in source ? undefined : source.resources.find((each) => each.id === id))!;
  const callRpc = async ({ pluginId, method, input, outputSchema, signal }: { pluginId: string; method: string; input?: unknown; outputSchema: { parse(value: unknown): unknown }; signal?: AbortSignal }) => {
    const source = sources[pluginId]!;
    if (method === "status.get") {
      if (typeof pool === "string") throw new Error(pool);
      return outputSchema.parse(pool);
    }
    if ("fails" in source) throw new Error(source.fails);
    if (method === LIST) return outputSchema.parse({ resources: source.resources.map(({ id, provider = "claude-code", key = null, label = id, host }) => ({ id, accountKey: key, providerId: provider, label, scope: host ? { kind: "host", hostId: host, hostName: "Mac" } : { kind: "shared" } })) });
    const resource = resourceOf(source, (input as { resourceId: string }).resourceId);
    // A source that hangs ends only with its signal.
    if (resource.hangs) return new Promise((_, reject) => signal?.addEventListener("abort", () => reject(signal.reason)));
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
  assert.deepEqual(usage.accounts[0], { id: "a", provider: "claude-code", name: "Aleks", plan: "Max", state: "ok", why: null, readAt: 1, active: true, refused: null, extra: false, serves: true, windows: [{ label: "Five-hour limit", usedPercent: 40, resetsAt: Date.parse(RESET), lengthMs: FIVE_HOURS, model: null }] });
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
    inPool("full", "Full", { status: "exhausted", limitWindows: [{ slot: "primary", status: "rejected", resetAt: 9, utilization: 0.99 }] }),
    inPool("key", "Key", { kind: "api-key" }),
  ]));
  assert.deepEqual(short(usage), [["Off", "off", false], ["Out", "signed-out", false], ["Full", "ok", true], ["Key", "ok", true]]);
  assert.deepEqual([usage.accounts[2]!.refused, usage.accounts[2]!.windows[0]!.usedPercent], [{ until: 9 }, 100]);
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

test("a login the pool also holds is the machine's while the pool does not run the work", async (t) => {
  const sources = { "provider-claude-code": { resources: [login({ key: "key-a" })] }, "account-pool": { resources: [pooled("a")] } };
  assert.deepEqual(short(await readOf(t, sources, status([inPool("a", "Aleks")], false))), [[null, "ok", true]]);
  assert.deepEqual(short(await readOf(t, sources, status([inPool("a", "Aleks", { enabled: false, status: "disabled" })]))), [[null, "ok", true]]);
});

test("a login that nothing uses shows no failure", async (t) => {
  const pool = status([inPool("a", "Aleks")]);
  for (const over of [{ status: "error", windows: [] }, { fails: "timed out" }]) {
    assert.deepEqual(short(await readOf(t, { "provider-claude-code": { resources: [login(over)] }, "account-pool": { resources: [pooled("a")] } }, pool)), [["Aleks", "ok", true]]);
  }
});

test("a pool that does not answer is taken to run the work of the accounts it lists", async (t) => {
  assert.deepEqual(short(await readOf(t, { "provider-claude-code": { resources: [login()] }, "account-pool": { resources: [pooled("a")] } }, "no status")), [["a@example.test", "ok", true], [null, "ok", false]]);
  // It lists none either: the login may not be what the work runs on, so its use is no answer.
  assert.deepEqual(short(await readOf(t, { "provider-claude-code": { resources: [login()] }, "account-pool": { fails: "down" } }, "no status")), [[null, "ok", false]]);
});

test("the pool says which window is spent, whatever its percent rounds to", async (t) => {
  const windows = [window(100), window(99, { kind: "daily", id: "weekly:fable", label: "Weekly · fable", model: "fable" })];
  const usage = await readOf(t, { "account-pool": { resources: [pooled("a", { windows })] } }, status([inPool("a", "Aleks", { familyWeekly: { fable: { status: "rejected", resetAt: null }, opus: null }, extraUsage: { status: "allowed" } })]));
  assert.deepEqual(usage.accounts[0]!.windows.map((each) => [each.usedPercent, each.lengthMs]), [[99, FIVE_HOURS], [100, 24 * 3_600_000]]);
  assert.deepEqual([usage.accounts[0]!.extra, usage.accounts[0]!.refused], [true, null]);
  // A restriction holds the account whatever extra usage it has, until the moment it names.
  const held = await readOf(t, { "account-pool": { resources: [pooled("a")] } }, status([inPool("a", "Aleks", { status: "exhausted", extraUsage: { status: "allowed" }, usageRestriction: { resetAt: 7 } })]));
  assert.deepEqual([held.accounts[0]!.extra, held.accounts[0]!.refused], [false, { until: 7 }]);
  // A restriction with no known end is not over at a window's reset, and a full window with no word on it is refused.
  const until = async (over: object) => (await readOf(t, { "account-pool": { resources: [pooled("a")] } }, status([inPool("a", "Aleks", { status: "exhausted", ...over })]))).accounts[0]!.refused;
  assert.deepEqual(await until({ usageRestriction: { resetAt: null }, limitWindows: [{ slot: "primary", status: "rejected", resetAt: 9, utilization: 1 }] }), { until: null });
  assert.deepEqual(await until({ limitWindows: [{ slot: "primary", status: null, resetAt: 9, utilization: 1 }] }), { until: 9 });
});

test("an API key serves only while it is on, accepted and routed", async (t) => {
  const key = (id: string, over: object = {}) => inPool(id, id, { kind: "api-key", ...over });
  const listed = await readOf(t, { "account-pool": { resources: [] } }, status([key("on"), key("off", { enabled: false, status: "disabled" }), key("bad", { status: "error" }), key("codex", { provider: "codex" }), inPool("oauth", "Unlisted")]));
  assert.deepEqual(short(listed), [["on", "ok", true], ["off", "off", false], ["bad", "signed-out", false], ["codex", "ok", false]]);
});

test("a source that hangs or answers in another shape is said in plain words", async (t) => {
  const controller = new AbortController();
  t.mock.method(AbortSignal, "timeout", () => controller.signal);
  const hanging = readOf(t, { "provider-claude-code": { resources: [login({ hangs: true })] } });
  setImmediate(() => controller.abort());
  assert.equal((await hanging).accounts[0]!.why, "no answer in 30 s");
  t.mock.restoreAll();
  const odd = await readOf(t, { "account-pool": { resources: [] } }, { routing: "new" });
  assert.deepEqual(odd.failed, [{ source: "Account Pooler", why: "It did not say which accounts are on: its answer has a shape visor does not know" }]);
});
