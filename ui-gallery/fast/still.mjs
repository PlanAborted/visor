// When a page of the fast gallery stands still: what is on its way is asked of the page itself, never guessed from a
// fixed wait. watchPage runs in the page before the app does; still() and drawn() (fast.mjs) read what it finds.

/**
 * The longest delay of a timer or an animation that a look waits for. A first press was once given this long to move something, so a
 * change later than that was never seen, and the app's own longer timers (a press that falls back to rest) stay out.
 */
export const SOON_MS = 450;
/** The longest a page may take to stand still: what drawn() gives a surface to draw. */
const STILL_MS = 15000;

/**
 * In the page, before its own scripts: window.onItsWay() names what can still change what is drawn, within `soon` ms or
 * as it lands: a timer or an interval's first tick (each until the frame after it ran), a fetch past the plugin's own
 * reads (window.reads counts those in flight, by method), an image, and an animation. A lazy image out of view never lands, so none counts.
 * window.passSeconds(n) runs what the page does each few seconds as often as n seconds would, at once, for a scene that needs a long wait.
 */
export function watchPage(soon) {
  const SECOND_MS = 1000;
  const everySo = new Map();
  const waiting = new Set();
  let fetches = 0;
  window.reads = {};
  const { setTimeout: set, clearTimeout: clear, setInterval: every, clearInterval: stop, fetch: read } = window;
  const counted = (start) => (run, ms = 0, ...args) => {
    const id = start((...given) => {
      if (waiting.has(id)) requestAnimationFrame(() => waiting.delete(id));
      run(...given);
    }, ms, ...args);
    if (ms <= soon) waiting.add(id);
    return id;
  };
  window.setTimeout = counted(set);
  window.setInterval = (run, ms, ...args) => {
    const id = counted(every)(run, ms, ...args);
    if (ms >= SECOND_MS) everySo.set(id, { ms, run: () => run(...args) });
    return id;
  };
  window.passSeconds = (count) => { for (let at = 1; at <= count; at++) for (const each of [...everySo.values()]) if ((at * SECOND_MS) % each.ms === 0) each.run(); };
  window.clearTimeout = (id) => { waiting.delete(id); clear(id); };
  window.clearInterval = (id) => { waiting.delete(id); everySo.delete(id); stop(id); };
  window.fetch = (...asked) => {
    const answer = read(...asked);
    const [, method] = /\/rpc\/([\w.]+)$/.exec(String(asked[0]?.url ?? asked[0])) ?? [];
    if (method) {
      window.reads[method] = (window.reads[method] ?? 0) + 1;
      const read = () => requestAnimationFrame(() => { window.reads[method] -= 1; });
      answer.then((given) => given.clone().arrayBuffer()).then(read, read);
      return answer;
    }
    fetches += 1;
    const landed = () => requestAnimationFrame(() => { fetches -= 1; });
    answer.then(landed, landed);
    return answer;
  };
  const ends = (each) => each instanceof CSSTransition || each.effect.getComputedTiming().endTime - each.currentTime <= soon;
  window.onItsWay = () => [
    ...(waiting.size > 0 ? ['a timer'] : []),
    ...(fetches > 0 ? ['a fetch'] : []),
    ...([...document.images].some((image) => !image.complete && image.loading !== 'lazy') ? ['an image'] : []),
    ...(document.getAnimations().some((each) => each.playState === 'running' && ends(each)) ? ['an animation'] : []),
  ];
}

/**
 * Waits until the page stands still: at two looks a drawn frame apart, no read of the plugin is in flight,
 * nothing else is on its way, and every box of the plugin is where it was. Throws when that never comes.
 */
export async function still(page) {
  for (const until = Date.now() + STILL_MS; Date.now() < until;) {
    const stands = await page.evaluate(async () => {
      const look = async () => {
        await new Promise((drawn) => requestAnimationFrame(drawn));
        const busy = Object.values(window.reads).some((count) => count > 0) || window.onItsWay().length > 0;
        return busy ? null : [...document.querySelectorAll('[data-bb-plugin="visor"] *')].map((el) => { const { x, y, width, height } = el.getBoundingClientRect(); return [x, y, width, height].join(); }).join(' ');
      };
      const first = await look();
      return first !== null && first === await look();
    });
    if (stands) return;
  }
  throw new Error(`the page did not stand still in ${STILL_MS / 1000} s`);
}
