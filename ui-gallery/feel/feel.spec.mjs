// The journeys of bin/feel, each a test at each width and speed: it opens the page anew with watch.mjs in it, presses as a
// hand does, and gives what the page saw to report.mjs. It fails only where a journey could not be measured.
import { setTimeout as pause } from 'node:timers/promises';
import { expect, test } from '@playwright/test';
import walk from '../walk.config.mjs';
import { toolsAt } from '../walk.mjs';
import { journeysOf } from './journeys.mjs';
import { MEASURE } from './report.mjs';
import { watch } from './watch.mjs';

/** What a slow bb adds to each call of visor. */
const SLOW_MS = 1500;
/** How long a finger, a mouse button or a key stays down in a plain press. */
const HOLD_MS = 90;
/** A pointer rests on a thing before it presses: past visor's longest hover (220 ms, app/ui/Dock.tsx). */
const HOVER_MS = 300;
/** The most a press may take to its end: a slow bb answers an act and the read after it, one after the other. */
const ENDS_MS = 15_000;
/** The most a press may take to be there and take one. */
const OPENS_MS = 30_000;
/** How long the page is watched past its end: a sign or a jump can follow it. */
const AFTER_MS = 600;
/** A finger that scrolls: this many moves of this many px, a frame apart. */
const [MOVES, MOVE_PX, FRAME_MS] = [12, 14, 16];
/** A row is pressed on its words, not in the empty middle of a wide one. */
const IN_PX = 120;

const FILM = Boolean(process.env.FEEL_FILM);
const only = (process.env.FEEL_ONLY ?? '').split(' ').filter(Boolean);
/** The one journey WebKit takes too. */
const IN_WEBKIT = 'fold';

/** Where the finger lands: a film shows no touch. */
const finger = (dot) => {
  addEventListener('pointerdown', ({ clientX, clientY }) => {
    const mark = document.createElement('div');
    mark.style.cssText = dot + `left:${clientX - 18}px;top:${clientY - 18}px`;
    document.documentElement.append(mark);
    setTimeout(() => mark.remove(), 450);
  }, true);
};
const DOT = 'position:fixed;z-index:2147483647;width:36px;height:36px;border-radius:50%;background:rgba(255,255,255,.35);border:2px solid rgba(255,255,255,.9);pointer-events:none;';

/**
 * Counts the calls to visor the page waits for, and gives it each answer `ms` later: a slow bb. Not a route of Playwright:
 * that takes the browser's cache away, and a request it held was once never answered (2026-12-28).
 */
const callsOf = ({ ms, to }) => {
  const { fetch } = window;
  window.calls = { flying: 0, last: 0 };
  window.fetch = async (...asked) => {
    if (!String(asked[0]?.url ?? asked[0]).includes(to)) return fetch(...asked);
    window.calls.flying += 1;
    try {
      const answer = await fetch(...asked);
      if (ms) await new Promise((done) => { setTimeout(done, ms); });
      return answer;
    } finally {
      window.calls.flying -= 1;
      window.calls.last = performance.now();
    }
  };
};
/** With no call in flight for this long, and no sign of a wait, a page is at rest: a read asks for the next one as it lands. */
const QUIET_MS = 300;
/** What another test changes has a page read again and again: past this long, only a sign of a wait still holds it. */
const READS_MS = { slow: 3000, fast: 1500 };
const RESTS_MS = 10_000;
const restedAt = (speed) => async (page) => {
  const from = await page.evaluate(() => performance.now());
  await page.waitForFunction(([began, quiet, reads]) => {
    const { flying, last } = window.calls;
    const now = performance.now();
    return ((flying === 0 && now - last > quiet) || now - began > reads) && !window.feel.waits();
  // A sign that shows on and on is said by its row.
  }, [from, QUIET_MS, READS_MS[speed]], { timeout: RESTS_MS }).catch(() => {});
};

/** How a hand presses at a width: each waits for the page to be armed once the hand is there. */
async function handOf(page, { phone, chrome }) {
  // Only Chrome lets a test hold a finger down. In WebKit a mouse presses in its place, held as long.
  const touch = phone && chrome ? await page.context().newCDPSession(page) : null;
  const send = (type, points) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  const spot = async (thing) => {
    await thing.scrollIntoViewIfNeeded();
    const { x, y, width, height } = await thing.boundingBox();
    return { x: x + Math.min(width / 2, IN_PX), y: y + height / 2 };
  };
  const ways = {
    async finger(thing, ready) {
      const { x, y } = await spot(thing);
      if (touch) {
        await ready();
        await send('touchStart', [{ x, y }]);
        await pause(HOLD_MS);
        return send('touchEnd', []);
      }
      await page.mouse.move(x, y);
      await pause(HOVER_MS);
      await ready();
      await page.mouse.down();
      await pause(HOLD_MS);
      return page.mouse.up();
    },
    async key(thing, ready) {
      await thing.focus();
      await pause(HOVER_MS);
      await ready();
      await page.keyboard.press('Enter', { delay: HOLD_MS });
    },
    async back(_, ready) {
      await ready();
      await page.evaluate(() => { window.feel.begin(performance.now()); history.back(); });
    },
    /** As a link of bb's own goes: the window stays, with what it has read. */
    async link(_, ready, to) {
      await ready();
      await page.evaluate((path) => {
        window.feel.begin(performance.now());
        history.pushState({ idx: (history.state?.idx ?? 0) + 1, key: crypto.randomUUID(), usr: null }, '', path);
        dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
      }, to);
    },
    async scroll(thing, ready) {
      const { x, y } = await spot(thing);
      await ready();
      await send('touchStart', [{ x, y }]);
      for (let move = 1; move <= MOVES; move += 1) { await pause(FRAME_MS); await send('touchMove', [{ x, y: y - move * MOVE_PX }]); }
      await send('touchEnd', []);
    },
  };
  return { ways, hit: (thing) => ways.finger(thing, async () => {}) };
}

/** Playwright's locks of the pages that open on a fast bb: three at once, at the end. Beside six, one draws later and its signs show longer. */
const LANES = 3;
let opened = 0;
const lane = () => { opened += 1; return `opens-${opened % LANES}`; };

const says = (row) => test.info().annotations.push({ type: MEASURE, description: JSON.stringify(row) });

function declare(name, journey, tools, width, speed, engine) {
  const { phone } = tools;
  const rested = restedAt(speed);
  const on = typeof journey.on === 'function' ? journey.on(`${width} ${speed}`) : journey.on;
  const work = async (page) => {
    const filmed = await page.evaluate(() => performance.timeOrigin);
    const row = (label) => ({ journey: name, name: label, width, speed, engine });
    /** Where the film of this row starts, in ms. */
    const from = () => page.evaluate((start) => performance.timeOrigin + performance.now() - start, filmed);
    const { ways, hit } = await handOf(page, { phone, chrome: engine === 'chrome' });
    const ended = (label) => page.waitForFunction(() => window.feel.ended(), null, { polling: 'raf', timeout: ENDS_MS }).catch(() => { throw new Error(`${label}: its end never showed`); });

    const read = async (label, more, holds = false) => {
      await Promise.all([holds || rested(page), pause(AFTER_MS)]);
      says({ ...row(label), ...more, ...(await page.evaluate(() => window.feel.read())) });
    };

    if (journey.opens) {
      await ended(journey.opens.name);
      await read(journey.opens.name, { by: 'load', film: 0 });
    }
    const go = async (to) => { await ways.link(null, async () => {}, to); await rested(page); };
    await rested(page);
    for (const { name: label, reach, by = 'finger', thing, to, end = {}, arms, theirs } of journey.presses.filter(({ only: at = width }) => at === width)) {
      if (reach) { await reach({ page, phone, hit, go }); await rested(page); }
      const target = thing ? thing({ page, phone }) : null;
      // A switch shows its new side while its call still runs, and takes no press until that ends: the chief is told of all that waits.
      if (target) await expect(target, `${label}: it takes a press`).toBeEnabled({ timeout: OPENS_MS });
      const pressed = target ? await target.elementHandle() : null;
      const film = await from();
      await ways[by](target, async () => {
        const held = await page.evaluate(([each, wanted]) => window.feel.arm(each, wanted), [pressed, end]);
        expect(held, `${label}: its end holds before the press, so nothing times it`).toBe(false);
      }, to);
      if (by !== 'scroll') await ended(label);
      await read(label, { by, film, theirs }, arms);
    }
  };
  tools.trial(speed, on, work, {
    holds: [...(journey.holds ?? []), ...(journey.opens && speed === 'fast' ? [lane()] : [])],
    set: async () => { await journey.set?.(tools, `${width} ${speed}`); return [on]; },
  });
}

const { thread, task } = toolsAt('desk');
const known = journeysOf((sample) => `/plugins/visor/task/${thread(sample)}`, task);

/** On a fast bb the pages open last, with the least beside them. */
const isLast = ({ journey, speed }) => Boolean(journey.opens) && speed === 'fast';
const runs = Object.entries(known)
  .filter(([name]) => only.length === 0 || only.includes(name))
  .flatMap(([name, journey]) => ['phone', 'desk', 'webkit'].flatMap((place) => ['slow', 'fast'].map((speed) => ({ name, journey, place, speed, width: place === 'webkit' ? 'phone' : place }))))
  .filter(({ name, place }) => place !== 'webkit' || name === IN_WEBKIT)
  .sort((a, b) => isLast(a) - isLast(b));

for (const { name, journey, place, speed, width } of runs) {
  const tools = toolsAt(width);
  const engine = place === 'webkit' ? place : 'chrome';
  const { use } = walk.projects.find((each) => each.name === width);
  test.describe(place, { tag: `@${engine}` }, () => test.describe(name, () => {
    test.use(use);
    // A trial opens the page itself, so the watch and the slow bb wait for it there.
    test.beforeEach(async ({ context }) => {
      await context.addInitScript(watch, journey.opens?.end ?? null);
      if (FILM) await context.addInitScript(finger, DOT);
      await context.addInitScript(callsOf, { ms: speed === 'slow' ? SLOW_MS : 0, to: '/plugins/visor/rpc/' });
    });
    declare(name, journey, tools, width, speed, engine);
    if (journey.undo) tools.after(() => journey.undo(tools));
  }));
}
