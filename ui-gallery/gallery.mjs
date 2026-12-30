// The visor plugin's gallery: every seeded task's panes on its task page, the sidebar and its Done group, the chief pane, the Overview, Reviews and Decisions pages,
// the read states (loading, failed, empty, states.mjs), and the two pages on fixtures (fixtures.mjs) in every state, at
// 1440 and 390 wide and in light (each task's pane 700 wide too: bb's phone layout and text on a window wider than a
// phone; and each phone full capture 844 wide, for the zoom check), then the checks on what the browser drew.
//
//   node gallery.mjs <bb url> <plugin dir> <seeded.json> <out dir> [surface ...]
//
// A surface is a pane of a task's page (task, the list; intent, build, built, answer, land), the chief's tab (chief) or
// a page (sidebar, overview, reviews, messages, decisions); none named means all. The pictures of the docs (docs.mjs)
// are drawn only when docs is named, each also copied to <out>/docs. It writes <out>/report.md and the captures, and exits 1 when a check fails.
//
// The checks on what the browser drew are in checks.mjs: overflow, moved, contrast order, target, zoom, cut,
// heading, doubled, host, folded, picture, unpressed, marks, bare.
// The gallery adds its own, on what it could capture:
// - read failed: a page whose list read failed draws no alert saying so.
// - still loading: a read of the plugin is still in flight, or draws a Loading spinner or the place it will take, 60 s on: nothing is captured.
//   A wait lost while the practice bb answered nothing (stall.mjs) is tried again, and the line names that stall.
// - no capture: a pane the gallery opened is not the one the page or bb shows, or a capture holds no region of the plugin.
// - new thread: bb's sidebar draws a New thread button (the visor plugin's Rail draws none), its rail draws no
//   destination past Home (bb dropped the column the plugin's Rail reuses), or, on a desk, the new thread shortcut
//   on a task's page does not open the new thread screen.
// - crashed: a capture, or a unit of captures, threw (a press that timed out): the line names it and what it waited for;
//   or a read of the practice bb failed (states.mjs, fetchFresh): the line names the read and its error.
// - diagram press: on a phone, a press on the Build stage's first diagram row, while bb still loads its HTML renderer,
//   opens no full-screen view of bb's, or one that closes once that renderer loads. The line names what bb's block
//   under the row drew and what the page threw, beside a screenshot of the page.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { IN_ONE_PROCESS, LAG_DRAW_MS, MIN_TARGET, SIDEWAYS_WIDTH, collect, collectSideways, findings, guarded, measurePress, openDisclosures, showGroup, writeReport } from './checks.mjs';
import { PICTURES } from './docs.mjs';
import { pictureAt } from './pictures.mjs';
import { openScenes } from './scenes.mjs';
import { patiently, stallClock } from './stall.mjs';
import { LIGHT_SEEDS, CHIEF_ANSWERS, PAGE_PARTS, PAGE_READ, PAGES, REVIEW_SHEETS, TWO_PRESS, withPhases, chiefStateList, closeBrowser, shootActs, shootAnswer, shootReview, shootTakeBack, stub, stubChief, withFixtures, SHOWN_VIEW, findPress } from './states.mjs';

const [BASE, pluginDir, seededFile, OUT, ...only] = process.argv.slice(2);
const seeded = JSON.parse(fs.readFileSync(seededFile, 'utf8'));
// The checks read the page, never the pictures: scale 1 is enough for them, and bin/ui-gallery --sharp asks for 2.
const SCALE = Number(process.env.UI_GALLERY_SCALE ?? 1);
/**
 * Whether each pane is drawn on a page loaded anew, as a user meets it who opens bb on one task (bin/ui-gallery --cold).
 * The nightly run asks for it. A run someone waits for moves inside the open app instead, in half the time.
 */
const COLD = Boolean(process.env.UI_GALLERY_COLD);
/** The pictures of the docs, which a run of every surface leaves out: they need their own samples (bin/ui-gallery --docs). */
const DOCS = 'docs';
const SURFACES = [DOCS, 'intent', 'task', 'build', 'built', 'answer', 'land', 'message', 'chief', 'sidebar', ...PAGES];
const unknown = only.filter((name) => !SURFACES.includes(name));
if (unknown.length > 0) {
  console.error(`gallery: no surface ${unknown.join(', ')}; the surfaces are ${SURFACES.join(', ')}`);
  process.exit(2);
}
const wanted = (surface) => only.length === 0 || only.includes(surface);
const VIEWPORTS = {
  desktop: { viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false },
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  // bb follows the system's colour scheme: the light pass reads a few tasks, the sidebar and the two pages on fixtures at desk width.
  light: { viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false },
  // The chief pane's states in light, on a phone.
  'light-phone': { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  mid: { viewport: { width: 700, height: 900 }, isMobile: false, hasTouch: false },
  // The pictures of the docs: GitHub draws a page's column 838 px wide, and at this width a laptop's text stays readable in it.
  // At these heights the task list and the phone's Overview end on a whole row.
  'docs-laptop': { viewport: { width: 1180, height: 874 }, isMobile: false, hasTouch: false },
  'docs-phone': { viewport: { width: 390, height: 856 }, isMobile: true, hasTouch: true },
};
const isPhone = (kind) => VIEWPORTS[kind].isMobile;
const TALL = { desktop: { width: 1440, height: 2600 }, phone: { width: 390, height: 2400 }, light: { width: 1440, height: 2600 }, 'light-phone': { width: 390, height: 2400 }, mid: { width: 700, height: 2600 } };

// Animations and transitions are off (context), so a press draws its result within two frames, or starts a read
// that drawn() then waits for.
const frames = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
/** Waits for `locator` to be attached, a try more while bb stalled; whether it was. */
const attached = async (locator) => (await patiently(clock, () => locator.waitFor({ state: 'attached', timeout: DRAW_MS }).then(() => true, () => false))).done;
const region = (page) => attached(page.locator('[data-bb-plugin="visor"]').first());
// bb holds a websocket open, so the network never idles. A page settles on its load event, the plugin's first region,
// the task list read of the plugin's sidebar (every page mounts it, on a phone off screen), and QUIET_MS with no read
// of the plugin and no script or style sheet in flight. bb loads a page in waves: a page's own read draws first, and
// the sidebar's read starts up to half a second later, so a page read in that lull grows by the sidebar's controls.
// A read held on purpose (the loading states) is not waited for.
const QUIET_MS = 500;
async function settle(page, held = null) {
  await page.waitForLoadState('load').catch(() => {});
  await region(page);
  const net = network.get(page);
  const until = Date.now() + DRAW_MS;
  const from = clock.stalled();
  const busy = () => pendingReads(page, held) !== '' || (held !== 'tasks_all' && !net.listed) || net.loads.size > 0 || Date.now() - net.last < QUIET_MS;
  while (Date.now() < until + clock.stalled() - from && busy()) await page.waitForTimeout(50);
  await frames(page);
  if (!held) await drawn(page);
}

/** A light page of the plugin, which a move from one task page to the next passes through. */
const BETWEEN_TASKS = '/plugins/visor/decisions';
/**
 * Opens a task's page inside the app the page already runs, by the browser's history, and waits until it drew. The move
 * goes through another page, so the task's page is always drawn anew, with every fold shut. What bb draws around the
 * page, the sidebar among it, stays as it was. A script or style sheet that lands on the way draws the page again
 * after it, so it is given QUIET_MS, as after a load; with none, no more than the reads is waited for.
 */
async function moveTo(page, url) {
  const go = (to) => page.evaluate((address) => {
    history.pushState({ idx: (history.state?.idx ?? 0) + 1, key: crypto.randomUUID(), usr: null }, '', address);
    dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
  }, to);
  await go(BETWEEN_TASKS);
  await page.locator('[data-task-page-shows]').first().waitFor({ state: 'detached' });
  await go(new URL(url).pathname);
  await attached(page.locator('[data-task-page-shows]').first());
  const net = network.get(page);
  const until = Date.now() + DRAW_MS;
  const from = clock.stalled();
  const busy = () => pendingReads(page) !== '' || net.loads.size > 0 || Date.now() - net.loadedAt < QUIET_MS;
  while (Date.now() < until + clock.stalled() - from && busy()) await page.waitForTimeout(50);
  await drawn(page);
}

// A pane draws from the plugin's reads, and bb draws a pane's tab once that pane's own read lands: a page is drawn
// when no read of the plugin is in flight across two frames. Each page counts its reads from its first request.
// DRAW_MS only catches a read that never lands: other galleries running beside this one slow a big repo's diff read
// past 15 s, so it stays far above the slowest read that does land, and bounds every wait and page load alike.
const PLUGIN_READ = /\/api\/v1\/plugins\/visor\/rpc\//;
const DRAW_MS = 60000;
const inFlight = new WeakMap();
/**
 * A page's scripts and style sheets in flight, when a read of the plugin or a load last started or ended, and whether
 * a task list read of the plugin has landed. `loadedAt` is when a load alone last ended.
 */
const network = new WeakMap();
async function newPage(ctx) {
  const page = await ctx.newPage();
  const reads = new Set();
  const net = { loads: new Set(), last: Date.now(), loadedAt: 0, listed: false, document: 0, of: new WeakMap() };
  inFlight.set(page, reads);
  network.set(page, net);
  const isLoad = (r) => ['script', 'stylesheet'].includes(r.resourceType());
  const started = (r) => {
    // A page reused for the next URL waits for that page's own task list read.
    if (r.isNavigationRequest() && r.frame() === page.mainFrame()) { net.listed = false; net.document++; }
    net.of.set(r, net.document);
    if (PLUGIN_READ.test(r.url())) reads.add(r); else if (isLoad(r)) net.loads.add(r); else return;
    net.last = Date.now();
  };
  const ended = (r) => {
    const loaded = net.loads.delete(r);
    if (loaded) net.loadedAt = Date.now();
    if (loaded || reads.delete(r)) net.last = Date.now();
  };
  page.on('request', started);
  // Only a read that landed lists: one the navigation aborted says nothing of the new page (a failed read is a 500
  // that lands).
  page.on('requestfinished', (r) => { ended(r); if (/\/rpc\/tasks_all/.test(r.url()) && net.of.get(r) === net.document) net.listed = true; });
  page.on('requestfailed', ended);
  return page;
}
/** The names of the plugin's reads in flight on a page, but the one it holds on purpose. */
const pendingReads = (page, held = null) => [...new Set([...inFlight.get(page)].map((r) => r.url().replace(/.*\/rpc\//, '')))].filter((n) => n !== held).join(', ');
/** The ms bb answered nothing during each page's last drawn() wait. */
const stalls = new WeakMap();
/**
 * Waits until no read of the plugin is in flight, but the one held on purpose, two frames apart, and then until no
 * Loading spinner of the plugin, or place it will take, is left and each of its pictures loaded or failed: one on its way has no height; false when that does not happen within DRAW_MS, tried again while bb stalled.
 */
async function drawn(page, held = null) {
  const { done, stalled } = await patiently(clock, () => drawnOnce(page, held));
  stalls.set(page, stalled);
  return done;
}
/** Why the page's last drawn() wait failed: what did not land, and how long bb answered nothing meanwhile. */
const notLanded = (page, held = null) => {
  const stalled = stalls.get(page) ?? 0;
  return `${pendingReads(page, held) || 'a Loading spinner or a picture'} did not land in ${DRAW_MS / 1000} s${stalled > 0 ? ` on any of its tries, while bb answered nothing for ${Math.round(stalled / 1000)} s` : ''}`;
};
async function drawnOnce(page, held) {
  const until = Date.now() + DRAW_MS;
  while (Date.now() < until) {
    if (pendingReads(page, held) === '') {
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      if (pendingReads(page, held) === '') break;
    }
    await page.waitForTimeout(50);
  }
  if (pendingReads(page, held) !== '') return false;
  if (held) return true;
  return page.waitForFunction(() => {
    const images = [...document.querySelectorAll('[data-bb-plugin="visor"] img')];
    // bb loads a picture only as it comes near the view, and one further down has no height until then.
    for (const image of images) if (image.loading === 'lazy') image.loading = 'eager';
    return !document.querySelector('[data-bb-plugin="visor"] :is([aria-label="Loading"], [data-waits])') && images.every((image) => image.complete);
  }, null, { timeout: Math.max(1, until - Date.now()) })
    .then(() => true, () => false);
}

fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [IN_ONE_PROCESS] });
/** bb's version, which its page names in the bundle it loads. */
const bbBundle = /assets\/index-[\w-]+\.js/.exec(await (await fetch(BASE)).text())?.[0] ?? 'unnamed';
const { captures, moves, failures, wants, scene, waves, rests } = openScenes({ mode: 'full', pluginDir, version: `node ${process.version}, Chrome ${browser.version()}, bb ${bbBundle}`, seeded, out: OUT });
const clock = stallClock(BASE);

async function context(kind) {
  const ctx = await browser.newContext({ ...VIEWPORTS[kind], deviceScaleFactor: SCALE, colorScheme: kind.startsWith('light') ? 'light' : 'dark' });
  ctx.setDefaultTimeout(DRAW_MS);
  // A spinner's box grows with its angle, and a transition moves a box until it ends: with both stopped, a read of
  // the page does not depend on the moment it ran.
  await ctx.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
    const still = document.createElement('style');
    still.textContent = '*, *::before, *::after { animation: none !important; transition: none !important; }';
    document.head.append(still);
  }));
  await ctx.route(/\/api\/v1\/threads\/[^/]+\/(thread-storage\/files|host-files)\//, (route) => {
    // This bb asks for no sign-in: what a mockup loads by its address is refused here, as a bb that asks for one does (pictures.mjs).
    if (route.request().frame().url() === 'about:srcdoc') return route.fulfill({ status: 401 });
    const picture = pictureAt(route.request().url(), (thread) => seeded.files?.[thread]);
    return route.fulfill(picture ? { contentType: picture.type, body: picture.body } : { status: 404 });
  });
  return ctx;
}

/** Opens every closed disclosure inside the plugin's regions, a few rounds deep. */
async function expandAll(page) {
  for (let round = 0; round < 4; round++) {
    const opened = await openDisclosures(page);
    if (!opened) break;
    await frames(page);
    await drawn(page);
  }
}

/** What bb draws in place of a piece of HTML until its renderer loads, and the text of a diagram it did not render yet. */
const STAND_IN = '[aria-label="Loading embedded HTML"]';
const MERMAID_LOADING = 'Rendering diagram';
/**
 * The most a capture waits for bb's own blocks. They land within 400 ms on a practice bb (2026-12-25). bb alone decides
 * when a diagram is enough in view to render, so one it leaves unrendered is captured as it stands.
 */
const BLOCKS_MS = 2000;
/** Waits, up to BLOCKS_MS, until bb drew the HTML of the plugin's regions and each diagram in view, as it renders no other; whether it did. */
async function blocksDrawn(page) {
  const drew = () => page.evaluate(({ standIn, loading }) => {
    const inPlugin = (selector) => [...document.querySelectorAll(`[data-bb-plugin="visor"] ${selector}`)];
    if (inPlugin(standIn).length > 0) return false;
    const unrendered = inPlugin('*').filter((el) => el.children.length === 0 && el.textContent.startsWith(loading));
    if (unrendered.length === 0) return true;
    return new Promise((done) => {
      const watch = new IntersectionObserver((seen) => { watch.disconnect(); done(!seen.some((each) => each.intersectionRatio === 1)); });
      for (const el of unrendered) watch.observe(el);
    });
  }, { standIn: STAND_IN, loading: MERMAID_LOADING });
  for (const until = Date.now() + BLOCKS_MS; Date.now() < until;) {
    if (await drew()) return true;
    await page.waitForTimeout(50);
  }
  return false;
}

/** The captures that show bb's stand-in for a piece of HTML or a diagram: the report names them, as they are no fault of the plugin. */
const unrendered = [];

async function shoot(page, kind, surface, name, variant = 'seen') {
  const file = `${kind}/${name}--${surface}${variant === 'seen' ? '' : '--' + variant}.png`;
  fs.mkdirSync(path.join(OUT, kind), { recursive: true });
  // The read states' loading capture holds the page's list read in flight on purpose, and waits for every other one.
  const held = name === 'state-loading' ? (PAGE_READ[surface] ?? 'tasks_all') : null;
  if (!(await drawn(page, held))) { failures.push(`still loading: ${file}: ${notLanded(page, held)}, so nothing was captured`); return; }
  if (!held && !(await blocksDrawn(page))) unrendered.push(`Not rendered: ${file}: bb left a piece of HTML or a diagram in view undrawn for ${BLOCKS_MS / 1000} s`);
  const read = await collect(page, isPhone(kind) ? MIN_TARGET : 0);
  // A capture whose plugin regions all lie off screen checks nothing: a sidebar or panel that never opened.
  if (read.regions === 0) { failures.push(`no capture: ${file} holds no region of the plugin in view, so nothing was captured`); return; }
  await page.screenshot({ path: path.join(OUT, file) });
  captures.push({ kind, surface, name, variant, file, read });
}

async function shootFull(page, kind, surface, name) {
  await expandAll(page);
  await page.setViewportSize(TALL[kind]);
  await frames(page);
  await shoot(page, kind, surface, name, 'full');
  if (isPhone(kind)) await shootSideways(page, kind, surface, name);
  else await page.setViewportSize(VIEWPORTS[kind].viewport);
}

/**
 * The full capture again on a phone held sideways, for the zoom check alone, then the phone's own viewport with the
 * panel as it was. bb holds a phone's open panel only in the page, and a width of 768 px or more drops it: back on
 * the phone the panel is closed, and a press on its toggle opens it on its first pane. So the pane shown before is
 * pressed again. Back on the phone the plugin reads again, and the next capture waits until it drew.
 */
async function shootSideways(page, kind, surface, name) {
  const file = `${kind}/${name}--${surface}--sideways.png`;
  const shown = (await page.evaluate(() => Boolean(document.querySelector('button[aria-label^="Hide right panel"]')))) ? surface : null;
  await page.setViewportSize({ width: SIDEWAYS_WIDTH, height: TALL[kind].height });
  await frames(page);
  if (!(await drawn(page))) failures.push(`still loading: ${file}: ${notLanded(page)}, so nothing was captured`);
  else {
    const read = await collectSideways(page);
    if (read.regions === 0) failures.push(`no capture: ${file} holds no region of the plugin in view, so nothing was captured`);
    else { await page.screenshot({ path: path.join(OUT, file) }); captures.push({ kind, surface, name, variant: 'sideways', file, read }); }
  }
  await page.setViewportSize(VIEWPORTS[kind].viewport);
  await frames(page);
  if (shown === null) {
    if (!(await drawn(page))) failures.push(`still loading: ${kind}/${name}--${surface}: ${notLanded(page)} after the sideways read`);
    return;
  }
  const toggle = page.locator('button[aria-label^="Show right panel"]');
  if (await toggle.count()) await toggle.first().click();
  // The chief's pane is a tab of bb's panel, pressed again in its strip; a task's pane is shown again on its page.
  if (shown === 'chief') await chiefPill(page).first().evaluate((button) => button.click());
  const again = shown === 'chief' ? await chiefShown(page) : await openPane(page, shown);
  if (!again || !(await drawn(page))) failures.push(`no capture: ${kind}/${name}--${surface}: bb did not show the ${shown} pane again after the sideways read`);
}

const TOOLBAR = '[role="toolbar"][aria-label="Right panel views"]';
/** The chief's tab in bb's strip, which bb labels by its pane. */
const chiefPill = (page) => page.locator(`${TOOLBAR} button[aria-label="Show chief panel"]`);
/** Shuts bb's side panel: bb keeps it open or closed on its server, so one another capture opened would cover the page, or leave it too narrow for its list. */
async function hidePanel(page) {
  const hide = page.locator('button[aria-label^="Hide right panel"]');
  if (await hide.count()) { await hide.first().click(); await frames(page); }
}
/**
 * The panes a task's page reaches: its list, and each stage a row of the list shows beside it. The rows are read once
 * the plugin's reads have landed. A task's thread address sends itself on to the page, so the gallery opens the page.
 */
async function panes(page, kind) {
  if (!(await region(page)) || !(await drawn(page))) { failures.push(`still loading: ${kind} ${page.url()}: ${notLanded(page)}`); return null; }
  await hidePanel(page);
  const opens = await page.evaluate(() => [...new Set([...document.querySelectorAll('[data-bb-plugin="visor"] [data-opens]')].map((row) => row.getAttribute('data-opens')))]);
  return ['task', ...opens].map((surface) => ({ surface, open: () => openPane(page, surface) }));
}

/** A stage's row in the list, once it is in view; every task's list draws one. */
const stageRow = (page, surface = null) => page.locator(`[data-bb-plugin="visor"] [data-opens${surface === null ? '' : `="${surface}"`}]`).filter({ visible: true }).first();

/**
 * Shows a pane on the task's page, as the user does, and waits until it shows; false when it never does. The list is
 * always in view at a desk, and behind a press of its own over the sheet where the page is narrow; a stage shows on a
 * press of its row.
 */
async function openPane(page, surface) {
  // Script clicks, as a press of bb's strip was: the full captures open every fold, bb's navigation drawer among them,
  // which would hold a pointer's press.
  const about = page.locator('[data-bb-plugin="visor"]').getByRole('button', { name: 'About this task', pressed: false }).filter({ visible: true }).first();
  if (await about.count()) await about.evaluate((button) => button.click());
  if (surface === 'task') return attached(stageRow(page));
  const row = stageRow(page, surface);
  if (!(await attached(row))) return false;
  await row.evaluate((button) => button.click());
  return attached(page.locator(`[data-task-page-shows="${surface}"]`).filter({ visible: true }));
}

/** The scenes of a seed's page at a size: one per pane the run asks for, each on the task's page drawn anew. */
const threadScenes = (kind, name) => seeded.panes[name].filter(wanted).map((surface) => ({ name, surface, label: `${kind}/${name}--${surface}`, from: surface === 'task' ? ['task'] : ['task', surface] }));

async function threads(kind, names) {
  const toDraw = names.flatMap((name) => threadScenes(kind, name)).filter(({ label, from }) => wants(label, from));
  if (toDraw.length === 0) return;
  const ctx = await context(kind); const page = await newPage(ctx);
  // The app is loaded for the lane's first pane, and again after a scene that failed, which can leave it in any state;
  // for every pane under COLD.
  let sound = false;
  for (const { name, surface, label, from } of toDraw) {
    const failedBefore = failures.length;
    await scene(label, from, async () => {
      await page.setViewportSize(VIEWPORTS[kind].viewport);
      // The full capture opens every fold of the page, so each pane is read on the task's page drawn anew, as a closable
      // tab of bb's strip was read on its own mount.
      if (sound && !COLD) await moveTo(page, taskPageUrl(name));
      else { await page.goto(taskPageUrl(name)); await settle(page); }
      const shown = await panes(page, kind);
      // Every seeded task shows at least its list: none means the page did not draw, and the gallery reads nothing.
      if (shown === null) return;
      // A run visits only the panes a seed lists: a list that drifted from bb skips one.
      if (shown.map((p) => p.surface).sort().join() !== [...seeded.panes[name]].sort().join())
        failures.push(`panes: ${kind}/${name} shows ${shown.map((p) => p.surface).join(', ')}, but the seed lists ${seeded.panes[name].join(', ')} (seed.py, panes)`);
      const pane = shown.find((p) => p.surface === surface);
      if (!pane || !(await pane.open())) return failures.push(`no capture: ${label}: the page did not show the ${surface} pane`);
      await shoot(page, kind, surface, name);
      await shootFull(page, kind, surface, name);
    });
    // A failure of a lane beside this one counts too: it costs one load more.
    const drew = captures.filter((each) => each.kind === kind && each.surface === surface && each.name === name);
    sound = failures.length === failedBefore && findings(drew, [], seeded).length === 0;
  }
  await ctx.close();
}

/** A seeded task's page, where every way into a task lands. */
const taskPageUrl = (name) => `${BASE}/plugins/visor/task/${seeded.threads[name]}`;

/** The seed whose plan, on its Build sheet, the phone presses a diagram row on. */
const DIAGRAM_SEED = 'heavy-plan';
/** The part of the plan's sheet that holds its diagrams. */
const DIAGRAMS_PART = /^How it will work/;
/**
 * bb draws Markdown that holds HTML with a plain stand-in until its HTML renderer's chunk loads, then draws it again:
 * a view opened on the stand-in's drawing closes then. The press holds that chunk until the tap, so the race happens on
 * every run. settle() does not wait on a request a route holds.
 */
const HTML_RENDERER = /\/markdown-html-[\w-]+\.js/;
const MERMAID_VIEW = 'Expanded Mermaid diagram preview';
/** bb's Mermaid block: the source it shows when its render throws, and its full-screen press. */
const MERMAID_SOURCE = 'code.language-mermaid';
const MERMAID_OPEN = 'button[aria-label="Open Mermaid diagram"]';
/** The plugin's note beside a diagram bb could not draw (Host.tsx, MermaidOpener). */
const DIAGRAM_NOTE = 'bb could not draw this diagram';
/** What bb's hidden block under a diagram row holds, and what the page shows beside it, for a press whose view did not open or did not stay. */
async function diagramState(page, row, errors) {
  const block = row.locator('xpath=following-sibling::div[1]');
  const text = await block.innerText().catch(() => '');
  const drew = (await block.locator(STAND_IN).count()) > 0 ? 'bb\'s stand-in, its HTML renderer still loading'
    : (await block.locator(MERMAID_OPEN).count()) > 0 ? 'its Open button'
    : (await block.locator(MERMAID_SOURCE).count()) > 0 ? 'its source (the render threw)'
      : text.includes(MERMAID_LOADING) ? `"${MERMAID_LOADING}..."` : 'nothing drawn';
  const note = (await page.getByText(DIAGRAM_NOTE).count()) > 0 ? 'shows' : 'does not show';
  const dialogs = await page.getByRole('dialog').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label') || el.innerText.trim().split('\n')[0]));
  const open = dialogs.length > 0 ? dialogs.map((name) => `"${name}"`).join(', ') : 'none';
  const thrown = errors.length > 0 ? errors.join(' | ') : 'none';
  return `bb's block holds ${drew}, the plugin's could-not-draw note ${note}, dialogs open: ${open}, console errors since load: ${thrown}`;
}
/** On a phone, a diagram row opens bb's full-screen view: one press on the first row, before bb's HTML renderer loads, and bb's dialog must open and stay open once it loads. */
async function diagramPress() {
  const ctx = await context('phone');
  const page = await newPage(ctx);
  const errors = [];
  let tapped;
  const held = new Promise((done) => { tapped = done; });
  await ctx.route(HTML_RENDERER, async (route) => { await held; await route.continue().catch(() => {}); });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('requestfailed', (request) => { if (request.resourceType() === 'script') errors.push(`${request.url()} failed to load: ${request.failure()?.errorText}`); });
  await page.goto(taskPageUrl(DIAGRAM_SEED));
  const at = `phone/${DIAGRAM_SEED}--build`;
  // The page opens on the plan's sheet, whose diagrams stand in a closed part. The press comes as soon as the row shows:
  // waiting for the page to settle would hold the renderer's read so long that Playwright drops it.
  const part = page.locator(`${SHOWN_VIEW} button[data-fold-row]`).filter({ hasText: DIAGRAMS_PART }).first();
  if (await part.waitFor({ timeout: DRAW_MS }).then(() => true, () => false)) await part.tap();
  const row = page.locator('[data-bb-plugin="visor"] button[aria-haspopup="dialog"]').filter({ visible: true }).first();
  if (!(await row.waitFor({ timeout: DRAW_MS }).then(() => true, () => false))) failures.push(`no capture: ${at}: the plan's sheet shows no diagram row`);
  else {
    const view = page.getByRole('dialog').filter({ hasText: MERMAID_VIEW });
    const landed = page.waitForResponse(HTML_RENDERER, { timeout: DRAW_MS }).then(() => true, () => false);
    await row.scrollIntoViewIfNeeded(); await row.tap(); tapped();
    const opened = await view.waitFor({ timeout: DRAW_MS }).then(() => true, () => false);
    const stayed = opened && (await landed) && (await settle(page), (await view.count()) > 0);
    if (!stayed) {
      const file = `${at}--diagram-press.png`;
      await page.screenshot({ path: path.join(OUT, file) });
      const what = opened ? 'opens bb\'s full-screen view, which closes once bb\'s HTML renderer loads' : 'opens no full-screen view of bb\'s';
      failures.push(`diagram press: ${at}: a press on "${(await row.innerText()).replace(/\s+/g, ' ')}" ${what}: ${await diagramState(page, row, errors)} (${file})`);
    }
  }
  tapped();
  await ctx.unrouteAll({ behavior: 'ignoreErrors' });
  await ctx.close();
}

/**
 * bb's new thread shortcut (thread.new, mod+shift+O; `bb settings keyboard list`), and the route of a thread that the
 * new thread screen leaves. Never mod+O: that is workspace.openPreferred, which opens an editor on the host.
 */
const NEW_THREAD_KEY = 'Meta+Shift+o';
const TASK_PAGE_ROUTE = '/plugins/visor/task/';
/** The new thread screen's composer, which a thread's composer ("Ask for a follow-up") is not. */
const NEW_THREAD_COMPOSER = '[aria-label^="Ask anything"], [aria-placeholder^="Ask anything"], [data-placeholder^="Ask anything"]';
/** The rail's Home and at least one destination: fewer means bb's column is gone. */
const RAIL_MIN_BUTTONS = 2;

/** The new thread check: no New thread button in the open sidebar, the rail still drawn, and the shortcut still working. */
async function newThreadCheck(page, kind) {
  const at = `${kind}/list--sidebar`;
  const shown = await page.getByRole('button', { name: /^New thread/ }).filter({ visible: true }).count();
  if (shown > 0) failures.push(`new thread: ${at}: bb's sidebar draws a New thread button`);
  const rail = await page.locator('[data-testid="app-nav-rail"] button').count();
  if (rail < RAIL_MIN_BUTTONS) failures.push(`new thread: ${at}: the sidebar's rail draws ${rail} button(s), no destination past Home`);
  if (isPhone(kind)) return;
  await page.goto(taskPageUrl('working')); await settle(page);
  await page.keyboard.press(NEW_THREAD_KEY);
  const opened = await page.waitForURL((url) => !url.pathname.includes(TASK_PAGE_ROUTE), { timeout: DRAW_MS })
    .then(() => page.locator(NEW_THREAD_COMPOSER).first().waitFor({ timeout: DRAW_MS })).then(() => true, () => false);
  if (!opened) failures.push(`new thread: ${at}: ${NEW_THREAD_KEY} on a task's page does not open the new thread screen`);
}

async function openSidebar(page, kind) {
  if (!isPhone(kind)) return;
  const toggle = page.locator('button[aria-label^="Toggle sidebar"]');
  if (await toggle.count()) { await toggle.first().click(); await frames(page); await inView(page); }
}
async function openPanel(page, kind) {
  if (!isPhone(kind)) return;
  const toggle = page.locator('button[aria-label^="Show right panel"]');
  if (await toggle.count()) { await toggle.first().click(); await frames(page); }
}
/** Waits until a region of the plugin lies in the viewport (the phone's sidebar, once open). */
const inView = (page) => page.waitForFunction(() => [...document.querySelectorAll('[data-bb-plugin="visor"]')].some((root) => {
  const boxes = [root, ...root.children].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0);
  return boxes.length > 0 && Math.max(...boxes.map((r) => r.right)) > 1 && Math.min(...boxes.map((r) => r.left)) < innerWidth - 1;
}), null, { timeout: DRAW_MS }).catch(() => {});

/** Whether bb shows the chief's pane in its panel. */
const chiefShown = (page) => attached(chiefPill(page).and(page.locator('[aria-pressed="true"]')));

/** The chief's thread. */
const chiefUrl = `${BASE}/projects/${seeded.projects.shop}/threads/${seeded.chief}`;

async function chiefStates(kind) {
  if (!wanted('chief')) return;
  for (const state of chiefStateList(kind)) {
    await scene(`${kind}/${state.name}--chief`, ['chief'], async () => {
      const ctx = await context(kind);
      await (state.read ? stub(ctx, state.read, failures) : stubChief(ctx, state, seeded.threads, failures));
      const page = await newPage(ctx);
      await page.goto(chiefUrl); await settle(page, state.read === 'loading' ? 'tasks_all' : null); await openPanel(page, kind);
      if (!(await chiefShown(page))) { failures.push(`no capture: ${kind}/${state.name}--chief: bb did not show the chief pane`); await ctx.unrouteAll({ behavior: 'ignoreErrors' }); await ctx.close(); return; }
      if (state.acts) {
        await shootActs(page, state.name, (suffix) => shoot(page, kind, 'chief', `${state.name}${suffix}`), failures, () => frames(page));
      } else {
        await shoot(page, kind, 'chief', state.name);
      }
      await ctx.unrouteAll({ behavior: 'ignoreErrors' });
      await ctx.close();
    });
  }
}

/** Draws scenes on one page of a context, opened only when the wave draws one of them: each opens its own address. */
async function scenesOn(kind, route, list) {
  if (!list.some(({ label, from }) => wants(label, from))) return;
  const ctx = await context(kind); await route(ctx); const page = await newPage(ctx);
  for (const { label, from, draw } of list) await scene(label, from, async () => { await page.setViewportSize(VIEWPORTS[kind].viewport); await draw(page); });
  // A read the page started still runs its stub: closing under it must not throw.
  await ctx.unrouteAll({ behavior: 'ignoreErrors' });
  await ctx.close();
}

async function drawSidebar(page, kind) {
  await page.goto(`${BASE}/`); await settle(page); await openSidebar(page, kind);
  await shoot(page, kind, 'sidebar', 'list');
  await shootFull(page, kind, 'sidebar', 'list');
  if (await showGroup(page, 'done')) { await frames(page); await shoot(page, kind, 'sidebar', 'done'); }
  else failures.push(`no capture: ${kind}/done--sidebar.png: the sidebar draws no Done group, so nothing was captured`);
  await newThreadCheck(page, kind);
}

async function drawChief(page, kind) {
  await page.goto(chiefUrl); await settle(page); await openPanel(page, kind);
  await page.locator('[data-bb-plugin="visor"] button[aria-label="Next"]').first().waitFor({ state: 'attached', timeout: DRAW_MS }).catch(() => {});
  if (await chiefShown(page)) { await shoot(page, kind, 'chief', 'on-you-1'); }
  else failures.push(`no capture: ${kind}/on-you-1--chief: bb did not show the chief pane`);
  for (let i = 0; i < 5; i++) {
    const next = page.locator('[data-bb-plugin="visor"] button[aria-label="Next"]');
    if (!(await next.count())) break;
    await next.first().click(); await frames(page);
    await shoot(page, kind, 'chief', `on-you-next-${i + 1}`);
  }
  const answer = await shootAnswer(page, () => shoot(page, kind, 'chief', 'on-you-answer'), () => frames(page));
  if (answer) failures.push(`${answer} (${kind})`);
}

/** The scenes of one read state: every surface that shows it, on reads the context's stub answers. */
function stateScenes(kind, how) {
  // The loading state holds the task list's read: its capture waits until that read is asked and the plugin drew.
  const open = async (page, url) => {
    const asked = page.waitForRequest(/rpc\/tasks_all/, { timeout: DRAW_MS }).catch(() => null);
    await page.goto(url); await settle(page, how === 'loading' ? 'tasks_all' : null);
    if (how === 'loading') await asked;
  };
  // Crunch (a project in crunch mode) changes only the sidebar's chief row, and quiet (every notification channel
  // off) only the bell on a task page's title bar, which draws the bell's failed read too.
  const rowOnly = how === 'crunch';
  const barOnly = how === 'quiet';
  const named = (surface, draw) => ({ surface, label: `${kind}/state-${how}--${surface}`, from: [surface], draw });
  return [
    ...(barOnly || how === 'failed' ? [named('task', async (page) => { await open(page, taskPageUrl('working')); await shoot(page, kind, 'task', `state-${how}`); })] : []),
    ...(barOnly ? [] : [named('sidebar', async (page) => { await open(page, `${BASE}/`); await openSidebar(page, kind); await shoot(page, kind, 'sidebar', `state-${how}`); })]),
    ...(rowOnly || barOnly ? [] : [named('chief', async (page) => {
      await open(page, chiefUrl); await openPanel(page, kind);
      if (await chiefShown(page)) await shoot(page, kind, 'chief', `state-${how}`);
      else failures.push(`no capture: ${kind}/state-${how}--chief: bb did not show the chief pane`);
    })]),
    // A page's loading state holds its own list read instead, below.
    ...(how === 'loading' || rowOnly || barOnly ? [] : PAGES.map((p) => named(p, async (page) => {
      await page.goto(`${BASE}/plugins/visor/${p}`); await settle(page); await shoot(page, kind, p, `state-${how}`);
      if (how === 'failed' && !(await page.locator('[data-bb-plugin="visor"] [role="alert"]').count())) failures.push(`read failed: ${kind}/state-failed--${p}.png says nothing of the failed read`);
    }))),
  ].filter(({ surface }) => wanted(surface));
}

async function pages(kind) {
  await scenesOn(kind, async () => {}, [
    { surface: 'sidebar', label: `${kind}/list--sidebar`, from: ['sidebar'], draw: (page) => drawSidebar(page, kind) },
    { surface: 'chief', label: `${kind}/on-you--chief`, from: ['chief'], draw: (page) => drawChief(page, kind) },
    ...PAGES.map((p) => ({ surface: p, label: `${kind}/page--${p}`, from: [p], draw: async (page) => {
      await page.goto(`${BASE}/plugins/visor/${p}`); await settle(page);
      await shoot(page, kind, p, 'page');
      await shootFull(page, kind, p, 'page');
    } })),
  ].filter(({ surface }) => wanted(surface)));
  for (const how of ['loading', 'failed', 'empty', 'quiet', 'crunch']) await scenesOn(kind, (ctx) => stub(ctx, how, failures), stateScenes(kind, how));
  // A page's loading capture holds its own list read until the capture is taken, and answers every other read.
  for (const p of PAGES.filter(wanted)) await scene(`${kind}/state-loading--${p}`, [p], async () => {
    const ctx = await context(kind);
    let release; const shot = new Promise((r) => (release = r));
    await ctx.route(new RegExp(`/api/v1/plugins/visor/rpc/${PAGE_READ[p]}`), async (route) => { await shot; return route.continue().catch(() => {}); });
    const page = await newPage(ctx);
    const asked = page.waitForRequest(new RegExp(`rpc/${PAGE_READ[p]}`), { timeout: DRAW_MS }).catch(() => null);
    await page.goto(`${BASE}/plugins/visor/${p}`); await settle(page, PAGE_READ[p]); await asked;
    await shoot(page, kind, p, 'state-loading');
    release();
    await ctx.unrouteAll({ behavior: 'ignoreErrors' });
    await ctx.close();
  });
}

/** The rail's pages on the fixtures, every fold opened in the full capture. */
async function fixturePages(kind) {
  const shown = PAGES.filter(wanted);
  await scenesOn(kind, async (ctx) => { await withFixtures(ctx, seeded.threads); if (shown.includes('overview')) await withPhases(ctx, failures); }, shown.map((p) => ({ label: `${kind}/many--${p}`, from: [p], draw: async (page) => {
    await page.goto(`${BASE}/plugins/visor/${p}`); await settle(page);
    await shoot(page, kind, p, 'many');
    await shootFull(page, kind, p, 'many');
    if (kind !== 'light') for (const [at, name] of Object.entries(PAGE_PARTS[p] ?? {})) {
      await page.goto(`${BASE}/plugins/visor/${p}/${at}`); await settle(page);
      await shoot(page, kind, p, name);
    }
  } })));
  if (shown.includes('reviews') && kind !== 'light') await scenesOn(kind, (ctx) => withFixtures(ctx, seeded.threads), Object.entries(REVIEW_SHEETS).map(([at, review]) => ({ label: `${kind}/${review.name}--reviews`, from: ['reviews'], draw: async (page) => {
    await page.goto(`${BASE}/plugins/visor/reviews/${at}`); await settle(page);
    const wrong = await shootReview(page, review, (suffix) => shoot(page, kind, 'reviews', `${review.name}${suffix}`), () => frames(page));
    failures.push(...wrong.map((each) => `review: ${kind}/${review.name}--reviews: ${each}`));
  } })));
  if (shown.includes('decisions')) await scenesOn(kind, (ctx) => stubChief(ctx, { records: true, automatic: true }, seeded.threads, failures), [{ label: `${kind}/take-it-back--decisions`, from: ['decisions'], draw: async (page) => {
    await page.goto(`${BASE}/plugins/visor/decisions/${CHIEF_ANSWERS}`); await settle(page);
    const wrong = await shootTakeBack(page, (suffix) => shoot(page, kind, 'decisions', `take-it-back${suffix}`), () => frames(page));
    if (wrong) failures.push(`${wrong} (${kind})`);
  } }]);
}

/**
 * A task's page draws from what the window holds, while a read of a task has not landed. A press on the task's row in the
 * list, from another task's page, starts that read. It is held until the page drew, or did not within LAG_DRAW_MS.
 */
async function tabWhileReadLags() {
  const ctx = await context('desktop'); const page = await newPage(ctx);
  const file = 'desktop/read-lags--land.png';
  const read = /\/api\/v1\/plugins\/visor\/rpc\/task_get/;
  let holds = false;
  let release; const held = new Promise((r) => (release = r));
  await ctx.route(read, async (route) => {
    if (holds) await held;
    return route.continue().catch(() => {});
  });
  const drew = async () => {
    await page.goto(taskPageUrl('built')); await settle(page);
    await hidePanel(page);
    if (!(await drawn(page))) return 'the page before it did not draw';
    const row = page.locator(`[data-bb-plugin="visor"] a[href$="/plugins/visor/task/${seeded.threads.pulls}"]`).first();
    if (!(await attached(row))) return 'the list holds no row of the task';
    holds = true;
    const asked = page.waitForRequest(read, { timeout: DRAW_MS }).then(() => true, () => false);
    await row.evaluate((link) => link.click());
    const land = page.locator('[data-task-page-shows="land"]').filter({ hasText: 'Open 2 pull requests' }).first();
    const wrong = await land.waitFor({ state: 'attached', timeout: LAG_DRAW_MS }).then(() => null, () => `the Land sheet did not draw within ${LAG_DRAW_MS / 1000} s while a read of a task had not landed`);
    return (await asked) ? wrong : 'the page read no task, so no read was held';
  };
  try {
    const wrong = await drew();
    await page.screenshot({ path: path.join(OUT, file) });
    if (wrong) failures.push(`no capture: ${file}: ${wrong}`);
  } finally {
    release();
  }
  await ctx.unrouteAll({ behavior: 'ignoreErrors' });
  await ctx.close();
}

/** Presses each two-press act once and measures every control in the plugin's regions before and after. */
async function firstPresses() {
  await scenesOn('desktop', async () => {}, TWO_PRESS.filter((a) => wanted(a.pane)).map((act) => ({ label: `desktop/${act.seed}--${act.pane}--press-${act.file ?? 'first'}`, from: ['task', act.pane], draw: async (page) => {
    const at = `${act.seed} ${act.pane} ${act.label}`;
    await page.goto(taskPageUrl(act.seed)); await settle(page);
    const pane = ((await panes(page, 'desktop')) ?? []).find((p) => p.surface === act.pane);
    if (!pane) return moves.push({ at, problem: `the ${act.pane} pane is not shown` });
    if (!(await pane.open()) || !(await drawn(page))) return moves.push({ at, problem: `the ${act.pane} pane did not draw` });
    const { button, problem } = await findPress(page, act);
    if (problem) return moves.push({ at, problem });
    moves.push(await measurePress(page, button, at, OUT, `press-${act.seed}${act.file ? `-${act.file}` : ''}.png`));
  } })));
}

/** The row of a command's sheet that names its target, which the user ticks before the press. */
const TICK_ROW = '[data-target]';
/** Draws a picture of the docs, on the page the user meets it on, and copies it under its own name. */
async function docsPicture({ file, seed, shows, page: name, kind, ticks = false }) {
  const surface = seed ? shows : name;
  await scene(`docs/${file}`, [surface], async () => {
    const ctx = await context(kind); const page = await newPage(ctx);
    await page.goto(seed ? taskPageUrl(seed) : `${BASE}/plugins/visor/${name}`); await settle(page);
    await hidePanel(page);
    if (seed && !(await openPane(page, shows))) failures.push(`no capture: ${file}: the page did not show the ${shows} pane`);
    if (ticks) { await page.locator(`${SHOWN_VIEW} ${TICK_ROW}`).filter({ visible: true }).first().click(); await frames(page); }
    const before = captures.length;
    await shoot(page, kind, surface, path.parse(file).name);
    await ctx.close();
    const [shot] = captures.slice(before).filter((each) => each.name === path.parse(file).name);
    if (!shot) return;
    // The docs show bb's own blocks too, so one it left undrawn is a fault here.
    if (unrendered.some((line) => line.includes(` ${shot.file}: `))) { failures.push(`no capture: ${file}: bb left a piece of HTML or a diagram undrawn`); return; }
    fs.mkdirSync(path.join(OUT, DOCS), { recursive: true });
    fs.copyFileSync(path.join(OUT, shot.file), path.join(OUT, DOCS, file));
  });
}

// Captures wait on the practice bb's reads far more than on the browser's CPU, so each viewport's seeds split across
// parallel pages of the one browser. bb keeps the sidebar and panel layout on its server, and the phone's presses fold them, so the
// phone pass runs after the wide ones. The first presses run last, alone: a press arms a control another page reads.
const LANES = 4;
const lanes = (names) => Array.from({ length: LANES }, (_, i) => names.filter((_, j) => j % LANES === i)).filter((l) => l.length);
const seeds = Object.keys(seeded.panes).filter((name) => seeded.panes[name].some(wanted));
// A unit that throws is named in the report as 'crashed', and the units after it still run.
const unit = (label, run) => guarded(failures, label, run);
await waves(async () => {
  if (only.includes(DOCS)) for (const picture of PICTURES) await unit(picture.file, () => docsPicture(picture));
  await Promise.all([...lanes(seeds).map((names) => unit('desktop threads', () => threads('desktop', names))), unit('desktop pages', () => pages('desktop')), unit('desktop fixture pages', () => fixturePages('desktop')), unit('desktop chief', () => chiefStates('desktop')), unit('light threads', () => threads('light', seeds.filter((n) => LIGHT_SEEDS.includes(n)))), unit('light fixture pages', () => fixturePages('light')), unit('light chief', () => chiefStates('light'))]);
  await Promise.all([...lanes(seeds).map((names) => unit('phone threads', () => threads('phone', names))), (async () => { await unit('phone pages', () => pages('phone')); await unit('phone chief', () => chiefStates('phone')); await unit('light-phone chief', () => chiefStates('light-phone')); })(), unit('phone fixture pages', () => fixturePages('phone')), ...(seeded.panes[DIAGRAM_SEED]?.includes('build') && wanted('build') ? [unit('diagram press', () => scene(`phone/${DIAGRAM_SEED}--build--diagram-press`, ['task', 'build'], diagramPress))] : [])]);
  await Promise.all(lanes(seeds).map((names) => unit('mid threads', () => threads('mid', names))));
  if (wanted('land')) await unit('read lags', () => scene('desktop/read-lags--land', ['task', 'land'], tabWhileReadLags));
  await unit('first presses', firstPresses);
});
clock.stop();
await closeBrowser(browser);
captures.sort((a, b) => a.file.localeCompare(b.file));

const found = [...failures, ...findings(captures, moves, seeded)];
const notDrawn = rests();
if (captures.length === 0 && notDrawn.length === 0) found.push(`no capture: no surface matched ${only.join(', ')}`);
writeReport(OUT, captures, moves, found, [...notDrawn, ...unrendered]);
process.exit(found.length ? 1 : 0);
