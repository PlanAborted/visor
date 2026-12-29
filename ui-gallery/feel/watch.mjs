// What a page is watched with while bin/feel presses it: it runs inside the page, from its first moment on, and looks once a
// frame. It says when a press was answered and where it ended, which signs of a wait showed and for how long, and what moved
// with no press behind it. No import: Playwright sends its text to the page.
//
//   watch(opens)                  opens: what shows once the page is drawn, timed from its first moment, or null
//   window.feel.arm(thing, end)   watches the next press. thing: what is pressed, or null for none. end: what shows once the
//                                 press is done, as { shows, gone, at, on, off }: words of the page (one or a list for gone),
//                                 a pattern of the path, and selectors of what stands there. Gives whether that already holds, which it must not
//   window.feel.begin(at)         a press that has no finger and no key, such as Back, begins at this moment of the page
//   window.feel.waits()           whether a sign of a wait shows now
//   window.feel.read()            what was seen since the press, or since the page began when none was armed
export function watch(opens) {
  const REGION = '[data-bb-plugin="visor"]';
  const SIDEBAR = ':is([data-testid="sidebar"], [data-slot="sidebar"], [data-sidebar="sidebar"])';
  /** How visor says that something is on its way: a turning mark, or one of these words. */
  const WAITS = /^(Reading |Working…|Sending|Taking it back)/;
  /** What a pressed thing can change in how it looks. A tint can be drawn by ::before or ::after. */
  const LOOKS = ['backgroundColor', 'backgroundImage', 'color', 'opacity', 'filter', 'transform', 'scale', 'rotate', 'translate', 'outlineColor', 'outlineWidth', 'outlineStyle', 'boxShadow', 'borderColor', 'textDecorationLine', 'visibility', 'content'];
  const WORDS = 80;

  const since = { signs: [], jumps: [], from: 0 };
  /** The signs that show now, each with when it began. */
  const showing = new Map();
  let press = null;

  const short = (text) => (text ?? '').trim().replace(/\s+/g, ' ').slice(0, WORDS);
  const stands = (each) => {
    if (!each.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false;
    const { top, left, bottom, right, width, height } = each.getBoundingClientRect();
    return width > 0 && height > 0 && bottom > 0 && right > 0 && top < innerHeight && left < innerWidth;
  };
  const styled = (each) => [null, '::before', '::after'].map((part) => { const style = getComputedStyle(each, part); return part && style.content === 'none' ? '' : LOOKS.map((name) => style[name]).join(';'); }).join('/');
  const lookOf = (thing) => (!thing ? '' : thing.isConnected ? [thing, ...thing.querySelectorAll('*')].map(styled).join('|') + thing.innerText : 'gone');
  /**
   * The page's own words. The sidebar names every task, and so does a phone's list: any of them can change while the finger
   * is down, so a press in the list answers by its own look, or by what stands around the list.
   */
  const LIST = '[data-list-flat]';
  const wordsOf = () => location.pathname + [...document.querySelectorAll(REGION)].filter((each) => !each.closest(SIDEBAR)).map((each) => [...each.querySelectorAll(LIST)].reduce((words, list) => words.replace(list.innerText, ''), each.innerText)).join('\n');
  const any = (selector) => [...document.querySelectorAll(selector)].some(stands);
  const holds = ({ shows, gone, at, on, off }) => {
    const words = shows || gone ? wordsOf() : '';
    return (!shows || words.includes(shows)) && [gone ?? []].flat().every((each) => !words.includes(each)) && (!at || new RegExp(at).test(location.pathname)) && (!on || any(on)) && (!off || !any(off));
  };

  function signs(now) {
    const seen = new Set();
    for (const region of document.querySelectorAll(REGION)) {
      for (const each of region.querySelectorAll('[aria-label="Loading"], p, h3, span, button')) {
        const sign = each.getAttribute('aria-label') === 'Loading' ? 'turning mark' : each.childElementCount === 0 && WAITS.test(each.textContent.trim()) ? short(each.textContent) : null;
        if (sign && !seen.has(sign) && stands(each)) seen.add(sign);
      }
    }
    for (const sign of seen) if (!showing.has(sign)) showing.set(sign, now);
    for (const [sign, from] of showing) if (!seen.has(sign)) { since.signs.push({ sign, from, ms: now - from, over: true }); showing.delete(sign); }
  }

  function look(now) {
    if (press.down === null) { press.look = lookOf(press.thing); press.words = wordsOf(); return; }
    const changed = lookOf(press.thing) !== press.look;
    if (changed) press.tinted ??= now;
    press.plain = changed ? null : (press.plain ?? now);
    if (press.answered === null && (changed || wordsOf() !== press.words)) Object.assign(press, { answered: now, where: changed ? 'what was pressed' : 'the page' });
    if (press.ended === null && holds(press.end)) press.ended = now;
  }

  const frame = () => {
    const now = performance.now();
    signs(now);
    if (press) look(now);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  // Chrome alone says what moved. A part of another plugin can stand inside visor's area, as bb's rail of icons does: its moves are its own.
  const seesJumps = PerformanceObserver.supportedEntryTypes.includes('layout-shift');
  const kept = [];
  const elementOf = ({ node }) => (node?.nodeType === Node.TEXT_NODE ? node.parentElement : node);
  if (seesJumps) {
    new PerformanceObserver((list) => {
      for (const { startTime, hadRecentInput, sources } of list.getEntries()) {
        // What moves within half a second of a press is what the press did.
        if (hadRecentInput) continue;
        for (const source of sources) {
          const [was, is, thing] = [source.previousRect, source.currentRect, elementOf(source)];
          if (was.height > 0 && is.height > 0 && thing?.closest?.('[data-bb-plugin]')?.matches(REGION)) kept.push({ at: startTime, px: Math.max(Math.abs(is.x - was.x), Math.abs(is.y - was.y)), what: short(thing.innerText) || short(thing.outerHTML) });
        }
      }
    }).observe({ type: 'layout-shift', buffered: true });
  }

  const arm = (thing, end) => { press = { thing, end, down: null, look: lookOf(thing), words: wordsOf(), answered: null, where: null, ended: null, tinted: null, plain: null, clicks: 0, scrolled: false }; };
  const begins = (at) => {
    if (!press || press.down !== null) return;
    press.down = at;
    since.from = at;
    since.signs = since.signs.filter(({ from }) => from >= at);
  };
  addEventListener('pointerdown', (event) => begins(event.timeStamp), true);
  addEventListener('keydown', (event) => { if (event.key === 'Enter') begins(event.timeStamp); }, true);
  addEventListener('click', () => { if (press?.down) press.clicks += 1; }, true);

  addEventListener('scroll', () => { if (press?.down) press.scrolled = true; }, true);
  if (opens) { arm(null, opens); begins(0); }

  window.feel = {
    arm(thing, end) {
      arm(thing, end);
      return Object.keys(end).length > 0 && holds(end);
    },
    begin: begins,
    waits: () => showing.size > 0,
    ended: () => press !== null && press.ended !== null,
    read() {
      const now = performance.now();
      const after = (at) => (at === null ? null : Math.round(at - since.from));
      const jumps = seesJumps ? kept.filter(({ at, px }) => at >= since.from && px > 0).map((each) => ({ ...each, at: after(each.at), px: Math.round(each.px) })).sort((a, b) => b.px - a.px) : null;
      return {
        // One that still shows at the end has no length yet.
        signs: [...since.signs, ...[...showing].map(([sign, from]) => ({ sign, from, ms: now - from, over: false }))].map((each) => ({ ...each, from: after(each.from), ms: Math.round(each.ms) })),
        jumps,
        ...(press ? { answered: after(press.answered), where: press.where, ended: after(press.ended), tinted: after(press.tinted), plain: after(press.plain), clicks: press.clicks, scrolled: press.scrolled } : {}),
      };
    },
  };
}
