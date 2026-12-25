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
/** A window's whole, in percent, and the most that one with room left reads. */
const WHOLE = 100;
const NEARLY_WHOLE = 99;
/** How long a source has to answer: a first read starts the provider's own tool, and bb's usage card allows 45 s for a forced one. Our choice, not measured. */
const ANSWER_SECONDS = 30;
const SECOND_MS = 1000;
const ANSWER_MS = ANSWER_SECONDS * SECOND_MS;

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

const poolWindowSchema = z.object({ status: z.string().nullable(), resetAt: z.number().nullable() });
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
      // Held is a short pause after a burst: the account counts as having room.
      status: z.enum(["disabled", "ready", "held", "exhausted", "error"]),
      limitWindows: z.array(poolWindowSchema.extend({ slot: z.string(), utilization: z.number().nullable() })),
      familyWeekly: z.record(z.string(), poolWindowSchema.nullable()),
      extraUsage: z.object({ status: z.string() }).nullable(),
      usageRestriction: z.object({ resetAt: z.number().nullable() }).nullable(),
    }),
  ),
});
type Pool = z.infer<typeof poolSchema>;
type PoolAccount = Pool["accounts"][number];

/** The provider id of each provider the pool names. */
const PROVIDER_OF = { claude: "claude-code", codex: "codex" } as const;
const OAUTH = "oauth";
const REFUSED = "rejected";
const ALLOWED = "allowed";

/** What the provider says of each window of a pool account, by the window's id in the contract. */
const saidOf = (account: PoolAccount): Map<string, string | null> =>
  new Map([
    ...account.limitWindows.map((window) => [window.slot, window.status] as const),
    ...Object.entries(account.familyWeekly).flatMap(([model, window]) => (window ? [[`weekly:${model}`, window.status] as const] : [])),
  ]);

/** A window's percent, whole only when it is spent: a provider can refuse one at 99%, and allow one that rounds to 100%. */
function percentOf(percent: number, status: string | null | undefined): number {
  if (status == null) return percent;
  return status === REFUSED ? Math.max(WHOLE, percent) : Math.min(NEARLY_WHOLE, percent);
}

/** The pool's word that a provider refuses an account now, until its restriction ends or else its last refused window resets; null when it does not. */
function refusedOf(account: PoolAccount | undefined): UsageAccount["refused"] {
  if (account?.status !== "exhausted") return null;
  if (account.usageRestriction) return { until: account.usageRestriction.resetAt };
  // As the pool reads a window: refused by its status, or full where it has none.
  const refused = account.limitWindows.filter(({ status, utilization }) => (status === null ? utilization !== null && utilization >= 1 : status === REFUSED));
  const ends = refused.flatMap((window) => window.resetAt ?? []);
  return { until: ends.length > 0 && ends.length === refused.length ? Math.max(...ends) : null };
}

/** Whether an account goes on past a spent window: extra usage is on, and nothing else restricts it. */
const extraOf = (account: PoolAccount | undefined): boolean => account?.extraUsage?.status === ALLOWED && account.usageRestriction === null;

/** Whether the pool runs a provider's work: it routes it and holds an account of it that is on. Else the machine's login does. */
const carries = (pool: Pool, provider: string): boolean =>
  pool.accounts.some((account) => PROVIDER_OF[account.provider] === provider && account.enabled && pool.routing[account.provider]);

/** What went wrong, as words. */
const said = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause));

/** Why a call to a source failed, in words for the page: the log holds the cause. */
function whyOf(cause: unknown, signal: AbortSignal): string {
  if (signal.aborted) return `no answer in ${ANSWER_SECONDS} s`;
  return cause instanceof z.ZodError ? "its answer has a shape visor does not know" : said(cause);
}

const STATE_OF = { ok: AccountState.ok, unauthenticated: AccountState.signedOut, expired: AccountState.signedOut, error: AccountState.unread } as const;

function poolStateOf(account: PoolAccount | undefined, read: UsageAccount["state"]): UsageAccount["state"] {
  if (account && !account.enabled) return AccountState.off;
  return account?.status === "error" ? AccountState.signedOut : read;
}

type Found = { resource: Resource; read: ResourceRead | { failed: string } };

/** Who runs each provider's work, as far as the pool says. */
interface PoolRead {
  /** Null when there is no pool, or when it did not answer. */
  pool: Pool | null;
  /** Whether the pool runs a provider's work; one that did not answer is taken to run each provider it lists an account of, and every one when it lists none. */
  runs(provider: string): boolean;
}

/** One resource of the contract as an account; null when it holds nothing to say. */
function accountOf({ resource, read }: Found, { pool, runs }: PoolRead): UsageAccount | null {
  const shared = resource.scope.kind === "shared";
  const held = shared ? pool?.accounts.find((account) => account.id === resource.id) : undefined;
  const carried = runs(resource.providerId);
  const usage = "failed" in read ? null : read.usage;
  if (usage?.status === "not_installed") return null;
  const state = poolStateOf(held, usage ? STATE_OF[usage.status] : AccountState.unread);
  // The pool runs this provider's work, so a login of the machine that cannot be read stops nothing.
  if (!shared && carried && pool !== null && state !== AccountState.ok) return null;
  const on = pool === null || (held !== undefined && held.enabled);
  const status = held ? saidOf(held) : new Map<string, string | null>();
  return {
    id: resource.id,
    provider: resource.providerId,
    name: shared ? nameOf(resource.label, held, pool) : null,
    plan: usage?.planLabel ?? null,
    state,
    why: state !== AccountState.unread ? null : "failed" in read ? read.failed : (usage?.message ?? null),
    readAt: "failed" in read ? null : read.observedAt,
    windows: (usage?.windows ?? []).map((window) => ({
      label: window.label,
      usedPercent: percentOf(window.usedPercent, status.get(window.id)),
      resetsAt: window.resetsAt ? Date.parse(window.resetsAt) : null,
      lengthMs: WINDOW_LENGTH_MS[window.kind] ?? null,
      model: window.model,
    })),
    serves: state !== AccountState.signedOut && (shared ? carried && on : !carried),
    active: held !== undefined && held.active && carried,
    refused: refusedOf(held),
    extra: extraOf(held),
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
  refused: refusedOf(account),
  extra: extraOf(account),
});

/** Each account once: a login of the machine that the pool also holds is the pool's while the pool runs the work, and the machine's else. An account with no key matches none. */
function once(found: readonly Found[], { runs }: PoolRead): Found[] {
  const keyOf = ({ resource, read }: Found) => {
    const key = ("failed" in read ? null : read.accountKey) ?? resource.accountKey;
    return key === null ? null : `${resource.providerId}:${key}`;
  };
  const isShared = (each: Found) => each.resource.scope.kind === "shared";
  return found.filter((each) => {
    const winner = runs(each.resource.providerId);
    if (isShared(each) === winner) return true;
    return keyOf(each) === null || !found.some((other) => isShared(other) === winner && keyOf(other) === keyOf(each));
  });
}

export function createUsage(bb: BbPluginApi, deps: UsageDeps) {
  /** One call of a source, which has a limited time to answer. It fails with words for the page. */
  async function ask<T>(pluginId: string, method: string, input: { resourceId: string; refresh: boolean } | Record<string, never> | null, outputSchema: z.ZodType<T>): Promise<T> {
    const signal = AbortSignal.timeout(ANSWER_MS);
    try {
      return await bb.sdk.plugins.callRpc({ pluginId, method, input, outputSchema, signal });
    } catch (cause) {
      warnAwake(bb.log, `${pluginId} did not answer ${method}`, cause);
      throw new Error(whyOf(cause, signal), { cause });
    }
  }

  async function resourcesOf(pluginId: string, hostId: string): Promise<Found[]> {
    const { resources } = await ask(pluginId, LIST, {}, listSchema);
    const here = resources.filter(({ scope }) => scope.kind === "shared" || scope.hostId === hostId);
    return Promise.all(
      here.map(async (resource) => ({
        resource,
        read: await ask(pluginId, GET, { resourceId: resource.id, refresh: false }, resourceSchema).catch((cause: unknown) => ({ failed: said(cause) })),
      })),
    );
  }

  /** Every account the work can use, the pool's before the machine's own logins. */
  async function read(): Promise<Usage> {
    const [sources, hostId] = await Promise.all([bb.sdk.plugins.experimental_discoverRpc({ method: LIST, signal: AbortSignal.timeout(ANSWER_MS) }), deps.localHostId()]);
    const failed: Usage["failed"] = [];
    const orFailed = <T>(source: string, what: string, reading: Promise<T>): Promise<T | null> =>
      reading.catch((cause: unknown) => {
        failed.push({ source, why: `${what}: ${said(cause)}` });
        return null;
      });
    const poolSource = sources.find((source) => source.pluginId === POOL);
    const [pool, ...lists] = await Promise.all([
      poolSource ? orFailed(poolSource.displayName, "It did not say which accounts are on", ask(POOL, POOL_STATUS, null, poolSchema)) : null,
      ...sources.map((source) => orFailed(source.displayName, "It did not list its accounts", resourcesOf(source.pluginId, hostId))),
    ]);
    const found = lists.flatMap((list) => list ?? []);
    const silent = poolSource !== undefined && lists[sources.indexOf(poolSource)] === null;
    const pooled: PoolRead = {
      pool,
      runs: (provider) => (pool ? carries(pool, provider) : silent || found.some(({ resource }) => resource.scope.kind === "shared" && resource.providerId === provider)),
    };
    const accounts = once(found, pooled).flatMap((each) => accountOf(each, pooled) ?? []);
    // The contract lists every sign-in account: one it leaves out is left out here too.
    const keys = pool ? pool.accounts.filter((account) => account.kind !== OAUTH).map((account) => keyAccountOf(account, pool)) : [];
    return { accounts: [...accounts, ...keys].sort((a, b) => Number(a.name === null) - Number(b.name === null)), failed };
  }

  return { read };
}
