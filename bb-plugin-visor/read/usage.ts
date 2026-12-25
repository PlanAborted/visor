// The usage of each account the work runs on, as the Overview reads it: how much of each window is used, how much of its
// time has passed, and where it ends at the pace so far. The accounts of a provider then stand together: the pool moves
// on from an account that is spent, so the work stops only once every account that serves is.
import { AccountState, type UsageAccount, type UsageWindow } from "../model/index.js";
import { agoAt } from "./time.js";

/** A window's whole, in percent. */
const WHOLE = 100;
/**
 * How long a window runs before its pace says anything: in its first half hour a turn or two moves its use by several
 * points, so a projection from them swings past 100% and back. Half an hour is a tenth of a five-hour window.
 */
const PACE_FROM_MINUTES = 30;
const MS_PER_MINUTE = 60_000;
export const PACE_FROM_MS = PACE_FROM_MINUTES * MS_PER_MINUTE;

export interface WindowRead {
  label: string;
  usedPercent: number;
  /** How much of the window has passed, 0 to 1; null when its length or reset is not known. */
  passed: number | null;
  /** The use the window ends at if its pace holds, in percent, past 100 when it runs out; null when not projected. */
  paceEnd: number | null;
  /** When it runs out at this pace (now, once spent); null when it does not. */
  runsOutAt: number | null;
  resetsAt: number | null;
  /** Whether it reset after it was last read, so what is used of it now is not known. */
  reset: boolean;
}

/** One window as the tile reads it at a moment. */
export function windowReadOf(window: UsageWindow, now: number): WindowRead {
  const { label, usedPercent, resetsAt, lengthMs } = window;
  const reset = resetsAt !== null && resetsAt <= now;
  const read = { label, usedPercent, resetsAt, reset, passed: null, paceEnd: null, runsOutAt: usedPercent >= WHOLE && !reset ? now : null };
  if (reset || lengthMs === null || resetsAt === null) return read;
  const elapsed = Math.min(lengthMs, Math.max(0, lengthMs - (resetsAt - now)));
  const passed = elapsed / lengthMs;
  if (elapsed < PACE_FROM_MS || usedPercent >= WHOLE) return { ...read, passed };
  const paceEnd = usedPercent / passed;
  const runsOutAt = paceEnd > WHOLE ? now + ((WHOLE - usedPercent) / usedPercent) * elapsed : null;
  return { ...read, passed, paceEnd, runsOutAt };
}

/** What a window's line under its bar says: when it runs out, or where it ends, and when it resets. */
export function windowLine(read: WindowRead, now: number): string {
  if (read.reset) return "It reset since the last read.";
  const reset = read.resetsAt === null ? null : `resets in ${agoAt(now, read.resetsAt)}`;
  if (read.runsOutAt !== null && read.resetsAt !== null) {
    if (read.runsOutAt <= now) return `spent, ${reset}`;
    return `runs out in ${agoAt(now, read.runsOutAt)}, ${agoAt(read.runsOutAt, read.resetsAt)} before the reset`;
  }
  return [read.paceEnd === null ? null : `ends near ${Math.round(read.paceEnd)}%`, reset].filter((part) => part !== null).join(" · ");
}

/** The pool reads an idle account every 5 minutes (its server, bb 0.49): past three missed reads, a read is old. */
const OLD_READ_MINUTES = 15;
const OLD_READ_MS = OLD_READ_MINUTES * MS_PER_MINUTE;

/** An account's name, and what stands beside it: its provider and plan, what the pool does with it, and the age of an old read. `provider` is the provider's name. */
export function accountSaid(account: UsageAccount, provider: string, now: number): { name: string; about: string } {
  const pooled = account.name !== null;
  const old = account.readAt !== null && now - account.readAt > OLD_READ_MS;
  const about = [
    pooled ? provider : null,
    account.plan,
    account.active ? "new work starts here" : null,
    account.serves || account.state !== AccountState.ok ? null : pooled ? `the pool does not run ${provider} now` : "not in use while the pool runs the work",
    account.extra ? "goes on past a limit, on extra usage" : null,
    old ? `read ${agoAt(account.readAt!, now)} ago` : null,
  ];
  return { name: account.name ?? provider, about: about.filter((part) => part !== null).join(" · ") };
}

/** Why an account draws no window, as a claim and what to do or know about it; null when its windows draw. */
export function unreadSaid(account: UsageAccount, provider: string): { fails: boolean; claim: string; proof: string | null } | null {
  const pooled = account.name !== null;
  const name = account.name ?? provider;
  switch (account.state) {
    case AccountState.off:
      return { fails: false, claim: `${name} is turned off in the pool`, proof: "No work runs on it." };
    case AccountState.signedOut:
      return pooled
        ? { fails: true, claim: `${name} cannot sign in`, proof: "Sign in again, or replace its key, in the Account Pooler settings." }
        : { fails: true, claim: `${name} is signed out`, proof: `Sign in to ${provider} again on this machine.` };
    case AccountState.unread:
      return { fails: true, claim: `The usage of ${name} is not read`, proof: account.why };
    case AccountState.ok:
      return account.windows.length > 0 ? null : { fails: false, claim: `${name} reports no window`, proof: account.plan };
  }
}

/** The accounts the work can use, by their provider. */
function servingOf(accounts: readonly UsageAccount[]): Map<string, UsageAccount[]> {
  const serving = new Map<string, UsageAccount[]>();
  for (const account of accounts) if (account.serves) serving.set(account.provider, [...(serving.get(account.provider) ?? []), account]);
  return serving;
}

/** How much of its fullest window an account has used, all of it while its provider refuses it; null when that is not known. */
function fullest(account: UsageAccount, now: number): number | null {
  if (account.refused) return WHOLE;
  const used = account.windows.map((window) => windowReadOf(window, now)).flatMap((read) => (read.reset ? [] : [read.usedPercent]));
  return used.length > 0 ? Math.max(...used) : null;
}

/** The one number of the Usage line: of each provider the account with the most room, and of the providers the fullest. A provider with an account whose use is not known gives none, as that one may have the most room. */
export function usedOf(accounts: readonly UsageAccount[], now: number): number | null {
  const each = [...servingOf(accounts).values()].flatMap((serving) => {
    const known = serving.flatMap((account) => fullest(account, now) ?? []);
    return known.length === serving.length ? [Math.min(...known)] : [];
  });
  return each.length > 0 ? Math.round(Math.max(...each)) : null;
}

/** When a provider's work stops: at once or at the pace so far, and until its first account has room again. */
export interface Stop {
  provider: string;
  /** The one model that stops; null when all work does. */
  model: string | null;
  /** The accounts that serve, each of them spent then. */
  accounts: number;
  /** The window that runs out, or once spent the one that holds the first account to have room again; null when a provider's refusal shows in none. */
  window: string | null;
  at: number;
  /** Null when no source says it. */
  until: number | null;
}

interface Shut { window: string | null; from: number; to: number }

/** The spans in which an account takes no work: each of its windows from when it runs out to its reset. One on extra usage goes on past them. */
function shutsOf(account: UsageAccount, model: string | null, now: number): Shut[] {
  if (account.extra) return [];
  const shuts = account.windows
    .filter((window) => window.model === null || window.model === model)
    .map((window) => windowReadOf(window, now))
    .flatMap((read) => (read.runsOutAt === null ? [] : [{ window: read.label, from: read.runsOutAt, to: read.resetsAt ?? Infinity }]));
  if (!account.refused) return shuts;
  const { until } = account.refused;
  const shown = until === null && shuts.some((shut) => shut.from <= now);
  return shown ? shuts : [...shuts, { window: null, from: now, to: until ?? Infinity }];
}

/** The end of the last of an account's spans that hold it from a moment on; null when it has room at that moment. */
function heldFrom(shuts: readonly Shut[], at: number): Shut | null {
  const next = shuts.filter((shut) => shut.from <= at && shut.to > at).sort((a, b) => b.to - a.to)[0];
  return next === undefined ? null : (heldFrom(shuts, next.to) ?? next);
}

function stopOf(provider: string, serving: readonly UsageAccount[], model: string | null, now: number): Stop | null {
  const shuts = serving.map((account) => shutsOf(account, model, now));
  const starts = shuts.flat().sort((a, b) => a.from - b.from);
  for (const { from: at, window } of starts) {
    const held = shuts.flatMap((each) => heldFrom(each, at) ?? []);
    if (held.length < serving.length) continue;
    const first = held.reduce((a, b) => (b.to < a.to ? b : a));
    return { provider, model, accounts: serving.length, window: at > now ? window : first.window, at, until: first.to === Infinity ? null : first.to };
  }
  return null;
}

/** Each stop ahead, of all of a provider's work or of one model alone. A model that stops no sooner than all work is no stop of its own. */
export function stopsOf(accounts: readonly UsageAccount[], now: number): Stop[] {
  return [...servingOf(accounts)].flatMap(([provider, serving]) => {
    const all = stopOf(provider, serving, null, now);
    const models = [...new Set(serving.flatMap((account) => account.windows.flatMap((window) => window.model ?? [])))];
    const alone = models.flatMap((model) => stopOf(provider, serving, model, now) ?? []).filter((stop) => all === null || stop.at < all.at);
    return [...(all ? [all] : []), ...alone];
  });
}
