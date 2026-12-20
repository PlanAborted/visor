// A test's wait for what a process it started makes true: it ends on the event, never on a wall clock that a loaded
// machine can pass, and its bound only ends a test whose event never comes.

import { scheduler } from "node:timers/promises";

/**
 * How long a test waits before it fails: well above the slowest run seen, 72 s for a whole landing test with every git
 * call slowed by 1 s (2026-11-27), so load alone does not reach it, and code that never makes the event true still
 * fails the test.
 */
export const HANG_MS = 300_000;
/** How often a test reads the state again while it waits. Its pause stays real in a test that mocks setTimeout. */
const LOOK_MS = 50;

/** Read `now` until `done` holds of it, and fail naming `what` once HANG_MS passed. */
export async function until<T>(now: () => Promise<T> | T, done: (value: T) => boolean, what: string): Promise<T> {
  for (const end = Date.now() + HANG_MS; ; ) {
    const value = await now();
    if (done(value)) return value;
    if (Date.now() > end) throw new Error(`${what} did not happen in ${HANG_MS / 1000} s`);
    await scheduler.wait(LOOK_MS);
  }
}
