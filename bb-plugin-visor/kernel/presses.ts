// The user's presses that a session hears of. A press writes the task, keeps its record, then sends the session its
// message, and that message alone took 3.7 to 4.4 s of a 4 s answer on a busy practice bb (2026-12-28): the page is
// answered once it leaves. A press taken back waits for the whole of it, so the session hears of the press first.
import { AsyncLocalStorage } from "node:async_hooks";

export function createPresses() {
  const underway = new Map<string, Set<Promise<unknown>>>();
  const pressed = new AsyncLocalStorage<{ threadId: string; leaves: () => void; arrived: boolean }>();

  /** Run a press on a thread to its end, its message included: for a caller that says itself what failed. */
  function whole<Out>(threadId: string, press: () => Promise<Out>): Promise<Out> {
    const run = press();
    const own = underway.get(threadId) ?? new Set();
    underway.set(threadId, own.add(run));
    const over = () => {
      own.delete(run);
      if (own.size === 0 && underway.get(threadId) === own) underway.delete(threadId);
    };
    run.then(over, over);
    return run;
  }

  return {
    whole,
    /**
     * Run a press on a thread. It answers with what the press gives, or with `now` once its message to that thread
     * leaves; what fails from there on goes to `failed`, as nobody waits for the press any more, with whether the
     * message had arrived.
     */
    async run<Out>(threadId: string, press: () => Promise<Out>, now: () => Promise<Out>, failed: (cause: unknown, arrived: boolean) => void): Promise<Out> {
      let leaves = () => {};
      const left = new Promise<null>((resolve) => (leaves = () => resolve(null)));
      const own = { threadId, leaves, arrived: false };
      const run = whole(threadId, () => pressed.run(own, press));
      const done = await Promise.race([run.then((out) => ({ out })), left]);
      if (done) return done.out;
      run.catch((cause: unknown) => failed(cause, own.arrived));
      return now();
    },
    /** A message to a thread is about to leave. */
    leaving(threadId: string): void {
      const press = pressed.getStore();
      if (press?.threadId === threadId) press.leaves();
    },
    /** The message arrived: what fails in the press from here on is not the message. */
    arrived(threadId: string): void {
      const press = pressed.getStore();
      if (press?.threadId === threadId) press.arrived = true;
    },
    /** Once each press under way on a thread is over, its message sent or failed. */
    async settled(threadId: string): Promise<void> {
      await Promise.allSettled(underway.get(threadId) ?? []);
    },
  };
}
