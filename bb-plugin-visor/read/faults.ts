// What stops work and no row of the list says: a main that fails its check with nobody on it, and a usage window that is
// spent or runs out soon. The Overview says each in bold, in its line of the day (app/OverviewPage.tsx).
import type { MainHealth, ProviderUsage } from "../model/index.js";
import { lastedFor, whenSaid, clockOf } from "./time.js";
import { windowReadOf } from "./usage.js";

export interface Fault {
  /** Its place-independent name. */
  key: string;
  /** The whole fact, as one sentence. */
  what: string;
  /** What shows it: the check's last line, or when the window resets. Null when nothing says more. */
  detail: string | null;
}

/** A window that runs out at its pace is said this long before: time enough to stop a task, and no warning for the whole day. Our choice, not measured. */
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

/** `open` holds the threads of the open tasks: a fix of main counts only while its task is one. `nameOf` names a provider as bb does. */
export function faultsOf({ mains, usage, open, nameOf, now }: {
  mains: readonly MainHealth[];
  usage: readonly ProviderUsage[];
  open: ReadonlySet<string>;
  nameOf: (provider: string) => string;
  now: number;
}): Fault[] {
  const red = mains
    .filter((health) => !health.passed && !health.fixes.some((fix) => fix.passed && open.has(fix.threadId)))
    .map((health) => ({ key: `main:${health.checkout}`, what: `Main of ${health.name} fails its check, and nobody is on it.`, detail: lastLine(health.output) }));
  const spent = usage.flatMap((provider) =>
    provider.windows.flatMap((window) => {
      const { runsOutAt, resetsAt } = windowReadOf(window, now);
      if (runsOutAt === null || runsOutAt - now > OUT_SOON_MS) return [];
      const of = `${window.label} of ${nameOf(provider.provider)}`;
      const over = runsOutAt <= now;
      return [{
        key: `usage:${provider.provider}:${window.label}`,
        what: over ? `${of} is spent${resetsAt === null ? "" : ` until ${resetSaid(resetsAt, now)}`}.` : `${of} runs out in ${lastedFor(runsOutAt - now)}.`,
        detail: over ? "No turn starts before that." : resetsAt === null ? null : `At this pace. It resets at ${resetSaid(resetsAt, now)}.`,
      }];
    }),
  );
  return [...red, ...spent];
}
