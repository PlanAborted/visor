// The usage domain: the one read of how much of each account the work has used. bb's plugins that know an account answer
// the provider-usage.v1 contract: the account pool for its shared accounts, a provider's plugin for the machine's own
// login. The contract names a pool account by its email and does not say whether it is on, so the pool's own status is
// read beside it. What the page and the warnings make of the accounts is read/usage.ts and read/faults.ts.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { AccountState, warnAwake, type Usage, type UsageAccount } from "../../model/index.js";

export interface UsageDeps {
  localHostId(): Promise<string>;
}

const LIST = "provider-usage.v1.listResources";
const GET = "provider-usage.v1.getResource";
const POOL = "account-pool";
const POOL_STATUS = "status.get";

const DAY_HOURS = 24;
const WEEK_DAYS = 7;
const HOUR_MS = 3_600_000;
const FIVE_HOURS = 5;
/** The length of each window kind of the contract; a custom one names no length. */
const WINDOW_LENGTH_MS: Record<string, number> = { "five-hour": FIVE_HOURS * HOUR_MS, daily: DAY_HOURS * HOUR_MS, weekly: WEEK_DAYS * DAY_HOURS * HOUR_MS };
/** A window's whole, in percent. */
const WHOLE = 100;

const listSchema = z.object({
  resources: z.array(
    z.object({
      id: z.string(),
      accountKey: z.string().nullable(),
      providerId: z.string(),
      label: z.string(),
      scope: z.discriminatedUnion("kind", [z.object({ kind: z.literal("shared") }), z.object({ kind: z.literal("host"), hostId: z.string() })]),
    }),
  ),
});
type Resource = z.infer<typeof listSchema>["resources"][number];

const resourceSchema = z.object({
  accountKey: z.string().nullable(),
  observedAt: z.number().nullable(),
  usage: z.object({
    status: z.enum(["ok", "not_installed", "unauthenticated", "expired", "error"]),
    message: z.string().nullish(),
    planLabel: z.string().nullish(),
    windows: z
      .array(z.object({ id: z.string(), kind: z.string(), label: z.string(), usedPercent: z.number(), resetsAt: z.string().nullable(), model: z.string().nullable() }))
      .default([]),
  }),
});
type ResourceRead = z.infer<typeof resourceSchema>;

const poolWindowSchema = z.object({ status: z.string().nullable() });
const poolSchema = z.object({
  routing: z.object({ claude: z.boolean(), codex: z.boolean() }),
  accounts: z.array(
    z.object({
      id: z.string(),
      provider: z.enum(["claude", "codex"]),
      kind: z.string(),
      label: z.string(),
      enabled: z.boolean(),
      active: z.boolean(),
      status: z.enum(["disabled", "ready", "held", "exhausted", "error"]),
      limitWindows: z.array(poolWindowSchema.extend({ slot: z.string() })),
      familyWeekly: z.record(z.string(), poolWindowSchema.nullable()),
    }),
  ),
});
type Pool = z.infer<typeof poolSchema>;
type PoolAccount = Pool["accounts"][number];

/** The provider id of each provider the pool names. */
const PROVIDER_OF = { claude: "claude-code", codex: "codex" } as const;
const OAUTH = "oauth";
const REFUSED = "rejected";

/** The windows of a pool account that its provider refuses, by their ids in the contract: a refused one can read just under full. */
const refusedOf = (account: PoolAccount): Set<string> =>
  new Set([
    ...account.limitWindows.flatMap((window) => (window.status === REFUSED ? [window.slot] : [])),
    ...Object.entries(account.familyWeekly).flatMap(([model, window]) => (window?.status === REFUSED ? [`weekly:${model}`] : [])),
  ]);

/** Whether the pool runs a provider's work: it routes it and holds an account of it that is on. Else the machine's login does. */
const carries = (pool: Pool | null, provider: string): boolean =>
  pool !== null && pool.accounts.some((account) => PROVIDER_OF[account.provider] === provider && account.enabled && pool.routing[account.provider]);

/** What went wrong, as words. */
const said = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause));

const STATE_OF = { ok: AccountState.ok, unauthenticated: AccountState.signedOut, expired: AccountState.signedOut, error: AccountState.unread } as const;

function poolStateOf(account: PoolAccount | undefined, read: UsageAccount["state"]): UsageAccount["state"] {
  if (account && !account.enabled) return AccountState.off;
  return account?.status === "error" ? AccountState.signedOut : read;
}

type Found = { resource: Resource; read: ResourceRead | { failed: string } };

/** One resource of the contract as an account, with what the pool says of it; null when it holds nothing to say. */
function accountOf({ resource, read }: Found, pool: Pool | null): UsageAccount | null {
  const shared = resource.scope.kind === "shared";
  const held = shared ? pool?.accounts.find((account) => account.id === resource.id) : undefined;
  const carried = carries(pool, resource.providerId);
  const base = {
    id: resource.id,
    provider: resource.providerId,
    name: shared ? nameOf(resource.label, held, pool) : null,
    active: held !== undefined && held.active && carried,
    refused: held?.status === "exhausted",
  };
  // A pool that did not say which accounts are on is taken to use those it lists.
  const usable = !shared ? !carried : held === undefined ? pool === null : carried && held.enabled && held.status !== "error";
  if ("failed" in read) return { ...base, plan: null, state: poolStateOf(held, AccountState.unread), why: read.failed, readAt: null, windows: [], serves: usable };
  const { status, message, planLabel, windows } = read.usage;
  if (status === "not_installed") return null;
  const state = poolStateOf(held, STATE_OF[status]);
  // The pool runs this provider's work, so a login of the machine that is signed out stops nothing.
  if (!shared && carried && state === AccountState.signedOut) return null;
  const refused = held ? refusedOf(held) : new Set<string>();
  return {
    ...base,
    plan: planLabel ?? null,
    state,
    why: state === AccountState.unread ? (message ?? null) : null,
    readAt: read.observedAt,
    windows: windows.map((window) => ({
      label: window.label,
      usedPercent: refused.has(window.id) ? Math.max(WHOLE, window.usedPercent) : window.usedPercent,
      resetsAt: window.resetsAt ? Date.parse(window.resetsAt) : null,
      lengthMs: WINDOW_LENGTH_MS[window.kind] ?? null,
      model: window.model,
    })),
    serves: usable && state !== AccountState.signedOut,
  };
}

/** A pool account's own label, unless another has the same one or the pool gave none: then the contract's. */
function nameOf(label: string, held: PoolAccount | undefined, pool: Pool | null): string {
  const same = pool?.accounts.filter((account) => account.label === held?.label && account.provider === held?.provider) ?? [];
  return held && same.length === 1 ? held.label : label;
}

/** An account that runs on an API key: the contract leaves it out, as it has no window, but the work can use it. */
const keyAccountOf = (account: PoolAccount, pool: Pool): UsageAccount => ({
  id: account.id,
  provider: PROVIDER_OF[account.provider],
  name: account.label,
  plan: "API key",
  state: poolStateOf(account, AccountState.ok),
  why: null,
  readAt: null,
  windows: [],
  serves: account.enabled && account.status !== "error" && pool.routing[account.provider],
  active: account.active && pool.routing[account.provider],
  refused: account.status === "exhausted",
});

/** Each account once: a login of the machine that the pool also holds is the pool's. An account with no key matches none. */
function once(found: readonly Found[]): Found[] {
  const keyOf = ({ resource, read }: Found) => ("failed" in read ? null : read.accountKey) ?? resource.accountKey;
  const shared = new Set(found.flatMap((each) => (each.resource.scope.kind === "shared" && keyOf(each) !== null ? [`${each.resource.providerId}:${keyOf(each)}`] : [])));
  return found.filter((each) => each.resource.scope.kind === "shared" || keyOf(each) === null || !shared.has(`${each.resource.providerId}:${keyOf(each)}`));
}

export function createUsage(bb: BbPluginApi, deps: UsageDeps) {
  async function resourcesOf(pluginId: string, hostId: string): Promise<Found[]> {
    const { resources } = await bb.sdk.plugins.callRpc({ pluginId, method: LIST, input: {}, outputSchema: listSchema });
    const here = resources.filter(({ scope }) => scope.kind === "shared" || scope.hostId === hostId);
    return Promise.all(
      here.map(async (resource) => {
        const read = await bb.sdk.plugins
          .callRpc({ pluginId, method: GET, input: { resourceId: resource.id, refresh: false }, outputSchema: resourceSchema })
          .catch((cause: unknown) => ({ failed: said(cause) }));
        return { resource, read };
      }),
    );
  }

  /** Every account the work can use, the pool's before the machine's own logins. */
  async function read(): Promise<Usage> {
    const [sources, hostId] = await Promise.all([bb.sdk.plugins.experimental_discoverRpc({ method: LIST }), deps.localHostId()]);
    const failed: Usage["failed"] = [];
    const orFailed = <T>(source: string, what: string, reading: Promise<T>): Promise<T | null> =>
      reading.catch((cause: unknown) => {
        warnAwake(bb.log, `the usage of ${source} is not read: ${what}`, cause);
        failed.push({ source, why: `${what}: ${said(cause)}` });
        return null;
      });
    const poolSource = sources.find((source) => source.pluginId === POOL);
    const [pool, ...lists] = await Promise.all([
      poolSource
        ? orFailed(poolSource.displayName, "It did not say which accounts are on", bb.sdk.plugins.callRpc({ pluginId: POOL, method: POOL_STATUS, input: null, outputSchema: poolSchema }))
        : null,
      ...sources.map((source) => orFailed(source.displayName, "It did not list its accounts", resourcesOf(source.pluginId, hostId))),
    ]);
    const accounts = once(lists.flatMap((list) => list ?? [])).flatMap((found) => accountOf(found, pool) ?? []);
    const listed = new Set(accounts.map((account) => account.id));
    // A sign-in account the contract does not list is one its own source failed to list, which `failed` says.
    const keys = pool ? pool.accounts.filter((account) => account.kind !== OAUTH && !listed.has(account.id)).map((account) => keyAccountOf(account, pool)) : [];
    return { accounts: [...accounts, ...keys].sort((a, b) => Number(a.name === null) - Number(b.name === null)), failed };
  }

  return { read };
}
