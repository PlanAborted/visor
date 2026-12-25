// When a page of the fast gallery stands still: what is on its way is asked of the page itself, never guessed from a
// fixed wait. watchTimers runs in the page before the app does; still() and drawn() (fast.mjs) read what it counts.

/**
 * The longest delay of a timer that a look waits for. A first press was once given this long to move something, so a
 * change later than that was never seen, and the app's own longer timers (a press that falls back to rest) stay out.
 */
export const SOON_MS = 450;
/** The longest a page may take to stand still: what drawn() gives a surface to draw. */
const STILL_MS = 15000;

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

/**
 * Waits until the page stands still: at two looks a drawn frame apart, no read of the plugin is in flight, no soon
 * timer waits, no transition runs, and every box of the plugin is where it was. Throws when that never comes.
 */
export async function still(page) {
  for (const until = Date.now() + STILL_MS; Date.now() < until;) {
    const stands = await page.evaluate(async () => {
      const look = async () => {
        await new Promise((drawn) => requestAnimationFrame(drawn));
        const busy = Object.values(window.reads).some((count) => count > 0) || window.soonTimers() > 0
          || document.getAnimations().some((each) => each instanceof CSSTransition && each.playState === 'running');
        return busy ? null : [...document.querySelectorAll('[data-bb-plugin="visor"] *')].map((el) => { const { x, y, width, height } = el.getBoundingClientRect(); return [x, y, width, height].join(); }).join(' ');
      };
      const first = await look();
      return first !== null && first === await look();
    });
    if (stands) return;
  }
  throw new Error(`the page did not stand still in ${STILL_MS / 1000} s`);
}
