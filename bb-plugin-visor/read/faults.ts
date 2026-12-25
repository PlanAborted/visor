// What stops work and no row of the list says: a main that fails its check with nobody on it, and accounts that are
// all spent or soon will be. The Overview says each in bold, in its line of the day (app/OverviewPage.tsx).
import type { MainHealth, UsageAccount } from "../model/index.js";
import { lastedFor, whenSaid, clockOf } from "./time.js";
import { stopsOf, type Stop } from "./usage.js";

export interface Fault {
  /** Its place-independent name. */
  key: string;
  /** The whole fact, as one sentence. */
  what: string;
  /** What shows it: the check's last line, or when the window resets. Null when nothing says more. */
  detail: string | null;
}

/** A stop at the pace so far is said this long before: time enough to stop a task, and no warning for the whole day. Our choice, not measured. */
const OUT_SOON_HOURS = 2;
const HOUR_MS = 3_600_000;
export const OUT_SOON_MS = OUT_SOON_HOURS * HOUR_MS;

/** The last line of a check's output, as the reason main fails. */
const lastLine = (output: string) => output.trim().split("\n").at(-1)?.trim() || null;
/** When a window resets: the hour today, the day and the hour past it. */
const resetSaid = (at: number, now: number): string => {
  const said = whenSaid(at, now);
  return new Date(at).toDateString() === new Date(now).toDateString() ? clockOf(at) : `${said.replace(/^on /, "")} ${clockOf(at)}`;
};

/** Two accounts are said as "both". */
const PAIR = 2;

/** What stops, as a sentence starts on it: the window of the one account, or how many accounts. */
function stopped({ accounts, window, model }: Stop, provider: string): string {
  if (accounts === 1) return window === null ? provider : `${window} of ${provider}`;
  return `${accounts === PAIR ? "Both" : `All ${accounts}`} accounts of ${provider}${model === null ? "" : `, for ${model},`}`;
}

function stopFault(stop: Stop, provider: string, now: number): Fault {
  const { accounts, model, at, until } = stop;
  const of = stopped(stop, provider);
  const over = at <= now;
  const none = model === null ? "No turn starts" : `No turn on ${model} starts`;
  const reset = accounts === 1 ? "It resets" : "The first resets";
  return {
    key: `usage:${stop.provider}:${model ?? "all"}`,
    what: over ? `${of} ${accounts === 1 ? "is" : "are"} spent${until === null ? "" : ` until ${resetSaid(until, now)}`}.` : `${of} ${accounts === 1 ? "runs" : "run"} out in ${lastedFor(at - now)}.`,
    detail: until === null ? "Nothing says when it has room again." : over ? `${none} before that.` : `At this pace. ${reset} at ${resetSaid(until, now)}.`,
  };
}

/** `open` holds the threads of the open tasks: a fix of main counts only while its task is one. `nameOf` names a provider as bb does. */
export function faultsOf({ mains, usage, open, nameOf, now }: {
  mains: readonly MainHealth[];
  usage: readonly UsageAccount[];
  open: ReadonlySet<string>;
  nameOf: (provider: string) => string;
  now: number;
}): Fault[] {
  const red = mains
    .filter((health) => !health.passed && !health.fixes.some((fix) => fix.passed && open.has(fix.threadId)))
    .map((health) => ({ key: `main:${health.checkout}`, what: `Main of ${health.name} fails its check, and nobody is on it.`, detail: lastLine(health.output) }));
  const spent = stopsOf(usage, now)
    .filter((stop) => stop.at - now <= OUT_SOON_MS)
    .map((stop) => stopFault(stop, nameOf(stop.provider), now));
  return [...red, ...spent];
}
