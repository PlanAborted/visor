// When a page of the fast gallery stands still: what is on its way is asked of the page itself, never guessed from a
// fixed wait. watchTimers runs in the page before the app does; drawn() (fast.mjs) reads what it counts.

/**
 * The longest delay of a timer that a look waits for. A first press was once given this long to move something, so a
 * change later than that was never seen, and the app's own longer timers (a press that falls back to rest) stay out.
 */
export const SOON_MS = 450;

/**
 * In the page, before its own scripts: window.soonTimers() counts the timers of at most `soon` ms that have not fired,
 * each until the frame after it ran, when what it changed is drawn. Intervals are left out: the app's never end.
 */
export function watchTimers(soon) {
  const waiting = new Set();
  const { setTimeout: set, clearTimeout: clear } = window;
  window.setTimeout = (run, ms = 0, ...args) => {
    const id = set((...given) => {
      requestAnimationFrame(() => waiting.delete(id));
      run(...given);
    }, ms, ...args);
    if (ms <= soon) waiting.add(id);
    return id;
  };
  window.clearTimeout = (id) => { waiting.delete(id); clear(id); };
  window.soonTimers = () => waiting.size;
}
