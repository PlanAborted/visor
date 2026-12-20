// One turn at a time per key: a turn starts once every earlier turn on its key settled, failed ones included.

/**
 * A queue of turns per key. A turn that waits on another turn of its own key never starts, so a turn
 * calls only plain functions for its key's work, never the queue again.
 */
export function serial() {
  const tails = new Map<string, Promise<unknown>>();
  return function turn<Out>(key: string, work: () => Promise<Out>): Promise<Out> {
    const run = (tails.get(key) ?? Promise.resolve()).then(work);
    const tail = run.catch(() => undefined);
    tails.set(key, tail);
    void tail.then(() => {
      if (tails.get(key) === tail) tails.delete(key);
    });
    return run;
  };
}
