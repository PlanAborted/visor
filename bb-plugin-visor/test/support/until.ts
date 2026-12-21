// A test's wait for what a process it started makes true: it ends on the event, never on a wall clock that a loaded
// machine can pass, and its bound only ends a test whose event never comes. The bound counts on the monotonic clock,
// which a test that mocks Date does not stop and a sleeping Mac does not advance.

import { inspect } from "node:util";
import { performance } from "node:perf_hooks";
import { scheduler } from "node:timers/promises";

/**
 * How long a test waits before it fails: well above the slowest run seen, 72 s for a whole landing test with every git
 * call slowed by 1 s (2026-11-27), so load alone does not reach it, and code that never makes the event true still
 * fails the test.
 */
export const HANG_MS = 300_000;
/** The most a wait lasts, however its read keeps changing: a read that changes at each look and never ends still fails. */
const CEILING_MS = 4 * HANG_MS;
/** How often a test reads the state again while it waits. Its pause stays real in a test that mocks setTimeout. */
const LOOK_MS = 50;

/**
 * Read `now` until `done` holds of it, and fail naming `what` once HANG_MS passed with no change in what it reads. A
 * read that changes is progress, which a loaded machine slows but does not stop, so it starts the bound again.
 */
export async function until<T>(now: () => Promise<T> | T, done: (value: T) => boolean, what: string): Promise<T> {
  // What a read printed: a read that returns the same object it changed in place still shows its change.
  let last: string | undefined;
  const ceiling = performance.now() + CEILING_MS;
  for (let end = performance.now() + HANG_MS; ; ) {
    const value = await now();
    if (done(value)) return value;
    const printed = inspect(value, { depth: 6 });
    if (printed !== last) [last, end] = [printed, performance.now() + HANG_MS];
    if (performance.now() > end) throw new Error(`${what} did not happen, and its read stayed ${printed} for ${HANG_MS / 1000} s`);
    if (performance.now() > ceiling) throw new Error(`${what} did not happen in ${CEILING_MS / 1000} s, its read still changing: ${printed}`);
    await scheduler.wait(LOOK_MS);
  }
}
