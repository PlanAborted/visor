// The visor plugin's gallery: every seeded task's panes on its task page, the sidebar and its Done group, the chief pane, the Overview, Reviews and Decisions pages,
// the read states (loading, failed, empty, states.mjs), and the two pages on fixtures (fixtures.mjs) in every state, at
// 1440 and 390 wide and in light (each task's pane 700 wide too: bb's phone layout and text on a window wider than a
// phone; and each phone full capture 844 wide, for the zoom check), then the checks on what the browser drew.
//
//   node gallery.mjs <bb url> <seeded.json> <out dir> [surface ...]
//
// A surface is a pane of a task's page (task, the list; intent, build, built, answer, land), the chief's tab (chief) or
// a page (sidebar, overview, reviews, messages, decisions); none named means all. It writes <out>/report.md and the captures, and exits 1 when a check fails.
//
// The checks on what the browser drew are in checks.mjs: overflow, moved, contrast order, target, zoom, cut,
// heading, doubled, host, folded, picture, unpressed, scrolled and lines.
// The gallery adds its own, on what it could capture:
// - read failed: a page whose list read failed draws no alert saying so.
// - still loading: a read of the plugin is still in flight, or draws a Loading spinner, 60 s on: nothing is captured.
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
import { MIN_TARGET, SIDEWAYS_WIDTH, collect, collectSideways, findings, guarded, measurePress, openDisclosures, scrollToEnd, scrollToTop, showDone, writeReport } from './checks.mjs';
import { patiently, stallClock } from './stall.mjs';
import { LIGHT_SEEDS, NOTE_TYPED, PAGE_PRESS, LOWER_TILES, PAGE_READ, PAGES, TWO_PRESS, scrollToTile, unfoldTop, withPhases, chiefStateList, closeBrowser, openSections, shootActs, shootAnswer, shootGos, stub, stubChief, typeNote, withFixtures } from './states.mjs';

const [BASE, seededFile, OUT, ...only] = process.argv.slice(2);
const seeded = JSON.parse(fs.readFileSync(seededFile, 'utf8'));
// The checks read the page, never the pictures: scale 1 is enough for them, and bin/ui-gallery --sharp asks for 2.
const SCALE = Number(process.env.UI_GALLERY_SCALE ?? 1);
const SURFACES = ['intent', 'task', 'build', 'built', 'answer', 'land', 'chief', 'sidebar', ...PAGES];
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

// A pane draws from the plugin's reads, and bb draws a pane's tab once that pane's own read lands: a page is drawn
// when no read of the plugin is in flight across two frames. Each page counts its reads from its first request.
// DRAW_MS only catches a read that never lands: other galleries running beside this one slow a big repo's diff read
// past 15 s, so it stays far above the slowest read that does land, and bounds every wait and page load alike.
const PLUGIN_READ = /\/api\/v1\/plugins\/visor\/rpc\//;
const DRAW_MS = 60000;
const inFlight = new WeakMap();
/**
 * A page's scripts and style sheets in flight, when a read of the plugin or a load last started or ended, and whether
 * a task list read of the plugin has landed.
 */
const network = new WeakMap();
async function newPage(ctx) {
  const page = await ctx.newPage();
  const reads = new Set();
  const net = { loads: new Set(), last: Date.now(), listed: false, document: 0, of: new WeakMap() };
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
  const ended = (r) => { if (reads.delete(r) || net.loads.delete(r)) net.last = Date.now(); };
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
 * Loading spinner of the plugin is left; false when that does not happen within DRAW_MS, tried again while bb stalled.
 */
async function drawn(page, held = null) {
  const { done, stalled } = await patiently(clock, () => drawnOnce(page, held));
  stalls.set(page, stalled);
  return done;
}
/** Why the page's last drawn() wait failed: what did not land, and how long bb answered nothing meanwhile. */
const notLanded = (page, held = null) => {
  const stalled = stalls.get(page) ?? 0;
  return `${pendingReads(page, held) || 'a Loading spinner'} did not land in ${DRAW_MS / 1000} s${stalled > 0 ? ` on any of its tries, while bb answered nothing for ${Math.round(stalled / 1000)} s` : ''}`;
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
  return page.waitForFunction(() => !document.querySelector('[data-bb-plugin="visor"] [aria-label="Loading"]'), null, { timeout: Math.max(1, until - Date.now()) })
    .then(() => true, () => false);
}

fs.mkdirSync(OUT, { recursive: true });
const captures = [];
const moves = [];
const failures = [];
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const clock = stallClock(BASE);

async function context(kind) {
  const ctx = await browser.newContext({ ...VIEWPORTS[kind], deviceScaleFactor: SCALE, colorScheme: kind.startsWith('light') ? 'light' : 'dark' });
  ctx.setDefaultTimeout(DRAW_MS);
  await openSections(ctx);
  // A spinner's box grows with its angle, and a transition moves a box until it ends: with both stopped, a read of
  // the page does not depend on the moment it ran.
  await ctx.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
    const still = document.createElement('style');
    still.textContent = '*, *::before, *::after { animation: none !important; transition: none !important; }';
    document.head.append(still);
  }));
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

async function shoot(page, kind, surface, name, variant = 'seen') {
  const file = `${kind}/${name}--${surface}${variant === 'seen' ? '' : '--' + variant}.png`;
  fs.mkdirSync(path.join(OUT, kind), { recursive: true });
  // The read states' loading capture holds the page's list read in flight on purpose, and waits for every other one.
  const held = name === 'state-loading' ? (PAGE_READ[surface] ?? 'tasks_all') : null;
  if (!(await drawn(page, held))) { failures.push(`still loading: ${file}: ${notLanded(page, held)}, so nothing was captured`); return; }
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

/** The pane as seen, scrolled to its end, when a box around its bars scrolls: the bars must stay at its top. Scrolls back after. */
async function shootScrolled(page, kind, surface, name) {
  if (await scrollToEnd(page)) await shoot(page, kind, surface, name, 'scrolled');
  await scrollToTop(page);
}

const TOOLBAR = '[role="toolbar"][aria-label="Right panel views"]';
/** The chief's tab in bb's strip, which bb labels by its pane. */
const chiefPill = (page) => page.locator(`${TOOLBAR} button[aria-label="Show chief panel"]`);
/**
 * The panes a task's page reaches: its list, and each stage a row of the list shows beside it. The rows are read once
 * the plugin's reads have landed. A task's thread address sends itself on to the page, so the gallery opens the page.
 */
async function panes(page, kind) {
  if (!(await region(page)) || !(await drawn(page))) { failures.push(`still loading: ${kind} ${page.url()}: ${notLanded(page)}`); return null; }
  // bb keeps its side panel open or closed on its server, so a panel another capture opened would cover the page.
  const hide = page.locator('button[aria-label^="Hide right panel"]');
  if (await hide.count()) { await hide.first().click(); await frames(page); }
  const opens = await page.evaluate(() => [...new Set([...document.querySelectorAll('[data-bb-plugin="visor"] [data-opens]')].map((row) => row.getAttribute('data-opens')))]);
  return ['task', ...opens].map((surface) => ({ surface, open: () => openPane(page, surface) }));
}

/** The page's press that puts its list in front where the list and the view swap (a phone). */
const listPress = (page) => page.locator('[data-bb-plugin="visor"] [aria-label="What shows"] button').filter({ hasText: /^Task/ }).filter({ visible: true });

/**
 * Shows a pane on the task's page, as the user does, and waits until it shows; false when it never does. The list is
 * always in view at a desk and behind its press on a phone; a stage shows on a press of its row.
 */
async function openPane(page, surface) {
  // Script clicks, as a press of bb's strip was: the full captures open every fold, bb's navigation drawer among them,
  // which would hold a pointer's press.
  if (await listPress(page).count()) { await listPress(page).first().evaluate((button) => button.click()); await frames(page); }
  if (surface === 'task') return true;
  const row = page.locator(`[data-bb-plugin="visor"] [data-opens="${surface}"]`).filter({ visible: true }).first();
  if (!(await attached(row))) return false;
  await row.evaluate((button) => button.click());
  return attached(page.locator(`[data-task-page-shows="${surface}"]`).filter({ visible: true }));
}

async function threads(kind, names) {
  const ctx = await context(kind); const page = await newPage(ctx);
  for (const name of names) {
    await guarded(failures, `${kind}/${name}`, async () => {
      await page.setViewportSize(VIEWPORTS[kind].viewport);
      await page.goto(taskPageUrl(name)); await settle(page);
      const shown = await panes(page, kind);
      // Every seeded task shows at least its list: none means the page did not draw, and the gallery reads nothing.
      if (shown === null) return;
      if (shown.length === 0) failures.push(`no capture: ${kind}/${name} shows no task page in ${DRAW_MS / 1000} s`);
      // A run visits only the seeds whose panes it asks for, by the seed's list: a list that drifted from bb skips a seed.
      else if (shown.map((p) => p.surface).sort().join() !== [...seeded.panes[name]].sort().join())
        failures.push(`panes: ${kind}/${name} shows ${shown.map((p) => p.surface).join(', ')}, but the seed lists ${seeded.panes[name].join(', ')} (seed.py, panes)`);
      for (const [index, pane] of shown.entries()) {
        if (!wanted(pane.surface)) continue;
        // The full capture opened every fold of the page: each pane after the first is read on a fresh page, as a
        // closable tab of bb's strip was read on its own mount.
        if (index > 0) { await page.goto(taskPageUrl(name)); await settle(page); }
        if (!(await pane.open())) { failures.push(`no capture: ${kind}/${name}--${pane.surface}: the page did not show the ${pane.surface} pane`); continue; }
        await shoot(page, kind, pane.surface, name);
        await shootScrolled(page, kind, pane.surface, name);
        await shootFull(page, kind, pane.surface, name);
      }
    });
  }
  await ctx.close();
}

/** A seeded task's page, where every way into a task lands. */
const taskPageUrl = (name) => `${BASE}/plugins/visor/task/${seeded.threads[name]}`;


/** The seed whose plan, in its Build tab, the phone presses a diagram row on. */
const DIAGRAM_SEED = 'heavy-plan';
/** The label of the plan's Diagrams section (PLAN_SECTIONS in the plugin's app/sections.ts). */
const DIAGRAMS_FOLD = /^Diagrams/;
/**
 * bb draws Markdown that holds HTML with a plain stand-in until its HTML renderer's chunk loads, then draws it again:
 * a view opened on the stand-in's drawing closes then. The press holds that chunk until the tap, so the race happens on
 * every run. settle() does not wait on a request a route holds.
 */
const HTML_RENDERER = /\/markdown-html-[\w-]+\.js/;
const STAND_IN = '[aria-label="Loading embedded HTML"]';
const MERMAID_VIEW = 'Expanded Mermaid diagram preview';
/** bb's Mermaid block: its loading text, the source it shows when its render throws, and its full-screen press. */
const MERMAID_LOADING = 'Rendering diagram';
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
  if (!wanted('build') || !seeded.panes[DIAGRAM_SEED]?.includes('build')) return;
  const ctx = await context('phone');
  const page = await newPage(ctx);
  const errors = [];
  let tapped;
  const held = new Promise((done) => { tapped = done; });
  await ctx.route(HTML_RENDERER, async (route) => { await held; await route.continue(); });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('requestfailed', (request) => { if (request.resourceType() === 'script') errors.push(`${request.url()} failed to load: ${request.failure()?.errorText}`); });
  await page.goto(taskPageUrl(DIAGRAM_SEED)); await settle(page);
  const plan = ((await panes(page, 'phone')) ?? []).find((p) => p.surface === 'build');
  const at = `phone/${DIAGRAM_SEED}--build`;
  if (!plan || !(await plan.open())) failures.push(`no capture: ${at}: the page did not show the Build stage`);
  else {
    // The Build stage shows the plan's Diagrams section as one line, folded: the user opens it before a row.
    const fold = page.locator('[data-bb-plugin="visor"] button[aria-expanded="false"]').filter({ hasText: DIAGRAMS_FOLD }).filter({ visible: true });
    if (await fold.count()) { await fold.first().tap(); await frames(page); }
    const row = page.locator('[data-bb-plugin="visor"] button[aria-haspopup="dialog"]').filter({ visible: true }).first();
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

async function chiefStates(kind) {
  if (!wanted('chief')) return;
  const chief = `${BASE}/projects/${seeded.projects.shop}/threads/${seeded.chief}`;
  for (const state of chiefStateList(kind)) {
    await guarded(failures, `${kind}/${state.name}--chief`, async () => {
      const ctx = await context(kind);
      await (state.read ? stub(ctx, state.read, failures) : stubChief(ctx, state, seeded.threads, failures));
      const page = await newPage(ctx);
      await page.goto(chief); await settle(page, state.read === 'loading' ? 'tasks_all' : null); await openPanel(page, kind);
      if (!(await chiefShown(page))) { failures.push(`no capture: ${kind}/${state.name}--chief: bb did not show the chief pane`); await ctx.unrouteAll({ behavior: 'ignoreErrors' }); await ctx.close(); return; }
      if (state.records) {
        await page.locator('[data-bb-plugin="visor"] [role="radiogroup"][aria-label="View"] button').nth(1).click(); await frames(page);
        await shoot(page, kind, 'chief', state.name);
        const back = page.locator('[data-bb-plugin="visor"] button').filter({ hasText: /^Take it back/ }).first();
        if (await back.count()) {
          const refused = page.waitForResponse(/rpc\/chief_overrule/, { timeout: DRAW_MS }).catch(() => null);
          await back.click(); await refused; await frames(page);
          await shoot(page, kind, 'chief', `${state.name}-failed`); }
        else failures.push(`no capture: ${kind}/${state.name}-failed--chief: no Take it back on the pane`);
      } else if (state.gos) {
        await shootGos(page, (suffix) => shoot(page, kind, 'chief', `${state.name}${suffix}`), () => frames(page));
      } else if (state.acts) {
        await shootActs(page, (suffix) => shoot(page, kind, 'chief', `${state.name}${suffix}`), () => frames(page));
      } else {
        await shoot(page, kind, 'chief', state.name);
      }
      await ctx.unrouteAll({ behavior: 'ignoreErrors' });
      await ctx.close();
    });
  }
}

async function pages(kind) {
  const chief = `${BASE}/projects/${seeded.projects.shop}/threads/${seeded.chief}`;
  {
    const ctx = await context(kind); const page = await newPage(ctx);
    if (wanted('sidebar')) {
      await page.goto(`${BASE}/`); await settle(page); await openSidebar(page, kind);
      await shoot(page, kind, 'sidebar', 'list');
      await shootFull(page, kind, 'sidebar', 'list');
      if (await showDone(page)) { await frames(page); await shoot(page, kind, 'sidebar', 'done'); }
      else failures.push(`no capture: ${kind}/done--sidebar.png: the sidebar draws no Done group, so nothing was captured`);
      await newThreadCheck(page, kind);
    }
    if (wanted('chief')) {
      await page.goto(chief); await settle(page); await openPanel(page, kind);
      await page.locator('[data-bb-plugin="visor"] button[aria-label="Next"]').first().waitFor({ state: 'attached', timeout: DRAW_MS }).catch(() => {});
      if (await chiefShown(page)) { await shoot(page, kind, 'chief', 'on-you-1'); await shootScrolled(page, kind, 'chief', 'on-you-1'); }
      else failures.push(`no capture: ${kind}/on-you-1--chief: bb did not show the chief pane`);
      for (let i = 0; i < 5; i++) {
        const next = page.locator('[data-bb-plugin="visor"] button[aria-label="Next"]');
        if (!(await next.count())) break;
        await next.first().click(); await frames(page);
        await shoot(page, kind, 'chief', `on-you-next-${i + 1}`);
      }
      const answer = await shootAnswer(page, () => shoot(page, kind, 'chief', 'on-you-answer'), () => frames(page));
      if (answer) failures.push(`${answer} (${kind})`);
      const decided = page.locator('[role="radiogroup"][aria-label="View"] button').nth(1);
      if (await decided.count()) { await decided.click(); await frames(page); await shoot(page, kind, 'chief', 'decided'); await shootFull(page, kind, 'chief', 'decided'); }
    }
    for (const p of PAGES.filter(wanted)) {
      await page.goto(`${BASE}/plugins/visor/${p}`); await settle(page);
      await shoot(page, kind, p, 'page');
      await shootFull(page, kind, p, 'page');
    }
    await ctx.close();
  }
  for (const how of ['loading', 'failed', 'empty', 'quiet', 'crunch']) {
    // Crunch (a project in crunch mode) changes only the sidebar's chief row, and quiet (every notification channel
    // off) only the bell on a task page's title bar.
    const rowOnly = how === 'crunch';
    const barOnly = how === 'quiet';
    if (rowOnly && !wanted('sidebar')) continue;
    if (barOnly && !wanted('task')) continue;
    const ctx = await context(kind); await stub(ctx, how, failures); const page = await newPage(ctx);
    // The loading state holds the task list's read: its capture waits until that read is asked and the plugin drew.
    const open = async (url) => {
      const asked = page.waitForRequest(/rpc\/tasks_all/, { timeout: DRAW_MS }).catch(() => null);
      await page.goto(url); await settle(page, how === 'loading' ? 'tasks_all' : null);
      if (how === 'loading') await asked;
    };
    // A task page's title bar draws the bell's state (quiet) and its failed read (failed).
    if ((barOnly || how === 'failed') && wanted('task')) { await open(taskPageUrl('working')); await shoot(page, kind, 'task', `state-${how}`); }
    if (wanted('sidebar') && !barOnly) { await open(`${BASE}/`); await openSidebar(page, kind); await shoot(page, kind, 'sidebar', `state-${how}`); }
    if (wanted('chief') && !rowOnly && !barOnly) {
      await open(chief); await openPanel(page, kind);
      if (await chiefShown(page)) await shoot(page, kind, 'chief', `state-${how}`);
      else failures.push(`no capture: ${kind}/state-${how}--chief: bb did not show the chief pane`);
    }
    for (const p of PAGES.filter(wanted)) {
      if (how === 'loading' || rowOnly || barOnly) continue;
      await page.goto(`${BASE}/plugins/visor/${p}`); await settle(page); await shoot(page, kind, p, `state-${how}`);
      if (how === 'failed' && !(await page.locator('[data-bb-plugin="visor"] [role="alert"]').count())) failures.push(`read failed: ${kind}/state-failed--${p}.png says nothing of the failed read`);
    }
    // A read the page started still runs its stub: closing under it must not throw.
    await ctx.unrouteAll({ behavior: 'ignoreErrors' });
    await ctx.close();
  }
  // A page's loading capture holds its own list read until the capture is taken, and answers every other read.
  for (const p of PAGES.filter(wanted)) {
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
  }
}

/** The rail's pages on the fixtures, every fold opened in the full capture. */
async function fixturePages(kind) {
  const shown = PAGES.filter(wanted);
  if (shown.length === 0) return;
  const ctx = await context(kind); await withFixtures(ctx, seeded.threads); if (shown.includes('overview')) await withPhases(ctx, failures); const page = await newPage(ctx);
  for (const p of shown) {
    await page.goto(`${BASE}/plugins/visor/${p}`); await settle(page);
    await shoot(page, kind, p, 'many');
    // Before the full capture, which opens every fold, the top card's press among them.
    if (p === 'overview' && kind !== 'light') {
      const why = await unfoldTop(page, () => shoot(page, kind, p, 'top-open'), () => settle(page), false);
      if (why) failures.push(`${why} (${kind})`);
      for (const [file, title] of Object.entries(LOWER_TILES)) {
        const lower = await scrollToTile(page, title, () => shoot(page, kind, p, file), () => settle(page));
        if (lower) failures.push(`${lower} (${kind})`);
      }
    }
    await shootFull(page, kind, p, 'many');
  }
  await ctx.close();
}

/**
 * A task's pane and its bar read the task: the pane draws on its bar, never without it, even while a later read of
 * the task lags. Once the thread has loaded, each read of the task after the first waits 6 s; the pane is read 2 s
 * after it opens.
 */
async function tabWhileReadLags() {
  if (!wanted('land')) return;
  const ctx = await context('desktop'); const page = await newPage(ctx);
  let reads = null;
  await ctx.route(/\/api\/v1\/plugins\/visor\/rpc\/task_get/, async (route) => {
    if (reads !== null && ++reads > 1) await new Promise((r) => setTimeout(r, 6000));
    return route.continue().catch(() => {});
  });
  await page.goto(taskPageUrl('pulls')); await settle(page);
  // The page opens on its list; the Land stage shows on a press of its row, as the user opens it.
  await drawn(page);
  reads = 0;
  const shown = await openPane(page, 'land');
  await page.waitForTimeout(2000);
  const file = 'desktop/read-lags--land.png';
  await page.screenshot({ path: path.join(OUT, file) });
  const pane = await page.evaluate(() => [...document.querySelectorAll('[data-bb-plugin="visor"]')].map((r) => r.textContent).join(' '));
  if (!shown) failures.push(`no capture: ${file}: the page did not show the Land stage`);
  else if (!/Open 2 pull requests/.test(pane)) failures.push(`no capture: ${file}: the Land tab did not draw within 2 s`);
  await ctx.unrouteAll({ behavior: 'ignoreErrors' });
  await ctx.close();
}

/** The view a task's page shows beside its list: the box under the list that tells the session has a Send of its own. */
const SHOWN_VIEW = '[data-bb-plugin="visor"] [data-task-page-shows]';
/** Presses each two-press act once and measures every control in the plugin's regions before and after. */
async function firstPresses() {
  const ctx = await context('desktop'); const page = await newPage(ctx);
  for (const act of TWO_PRESS.filter((a) => wanted(a.pane))) {
    const at = `${act.seed} ${act.pane} ${act.label}`;
    await page.goto(taskPageUrl(act.seed)); await settle(page);
    const pane = ((await panes(page, 'desktop')) ?? []).find((p) => p.surface === act.pane);
    if (!pane) { moves.push({ at, problem: `the ${act.pane} pane is not shown` }); continue; }
    if (!(await pane.open()) || !(await drawn(page))) { moves.push({ at, problem: `the ${act.pane} pane did not draw` }); continue; }
    if (act.pick) {
      const option = page.locator(SHOWN_VIEW).locator('button').filter({ hasText: act.pick }).first();
      if (!(await option.count())) { moves.push({ at, problem: 'the option to pick is not on the pane' }); continue; }
      await option.click(); await page.waitForTimeout(300);
    }
    const button = page.locator(SHOWN_VIEW).locator('button').filter({ hasText: act.label }).first();
    if (!(await button.count())) { moves.push({ at, problem: 'the control is not on the pane' }); continue; }
    moves.push(await measurePress(page, button, at, OUT, `press-${act.seed}${act.file ? `-${act.file}` : ''}.png`));
  }
  await ctx.close();
  if (!wanted('reviews')) return;
  for (const kind of ['desktop', 'phone']) {
  const reviews = await context(kind); await withFixtures(reviews, seeded.threads); const onPage = await newPage(reviews);
  for (const act of PAGE_PRESS) {
    const at = `reviews page ${kind} ${act.label}`;
    await onPage.goto(`${BASE}/plugins/visor/reviews`); await settle(onPage);
    if (!(await drawn(onPage))) { moves.push({ at, problem: 'the Reviews page did not draw' }); continue; }
    const button = onPage.locator('[data-bb-plugin="visor"] button:not([disabled])').filter({ hasText: act.label }).first();
    if (!(await button.count())) { moves.push({ at, problem: 'the control is not on the page' }); continue; }
    moves.push(await measurePress(onPage, button, at, OUT, `press-${act.file}-${kind}.png`));
  }
  await reviews.close();
  }
}

/** Types a note in each decide bar: its primary press must turn off. */
async function notesTyped() {
  const ctx = await context('desktop'); const page = await newPage(ctx);
  for (const act of NOTE_TYPED.filter((a) => wanted(a.pane))) {
    const at = `note typed: ${act.seed} ${act.pane}`;
    await page.goto(taskPageUrl(act.seed)); await settle(page);
    const pane = ((await panes(page, 'desktop')) ?? []).find((p) => p.surface === act.pane);
    if (!pane || !(await pane.open()) || !(await drawn(page))) { failures.push(`${at}: the pane did not draw`); continue; }
    const failure = await typeNote(page, act, () => page.screenshot({ path: path.join(OUT, `note-${act.seed}.png`) }), SHOWN_VIEW);
    if (failure) failures.push(failure);
  }
  await ctx.close();
}

// Captures wait on the practice bb's reads far more than on the browser's CPU, so each viewport's seeds split across
// parallel pages of the one browser. bb keeps the sidebar and panel layout on its server, and the phone's presses fold them, so the
// phone pass runs after the wide ones. The first presses run last, alone: a press arms a control another page reads.
const LANES = 4;
const lanes = (names) => Array.from({ length: LANES }, (_, i) => names.filter((_, j) => j % LANES === i)).filter((l) => l.length);
const seeds = Object.keys(seeded.panes).filter((name) => seeded.panes[name].some(wanted));
// A unit that throws is named in the report as 'crashed', and the units after it still run.
const unit = (label, run) => guarded(failures, label, run);
await Promise.all([...lanes(seeds).map((names) => unit('desktop threads', () => threads('desktop', names))), unit('desktop pages', () => pages('desktop')), unit('desktop fixture pages', () => fixturePages('desktop')), unit('desktop chief', () => chiefStates('desktop')), unit('light threads', () => threads('light', seeds.filter((n) => LIGHT_SEEDS.includes(n)))), unit('light fixture pages', () => fixturePages('light')), unit('light chief', () => chiefStates('light'))]);
await Promise.all([...lanes(seeds).map((names) => unit('phone threads', () => threads('phone', names))), (async () => { await unit('phone pages', () => pages('phone')); await unit('phone chief', () => chiefStates('phone')); await unit('light-phone chief', () => chiefStates('light-phone')); })(), unit('phone fixture pages', () => fixturePages('phone')), unit('diagram press', diagramPress)]);
await Promise.all(lanes(seeds).map((names) => unit('mid threads', () => threads('mid', names))));
await unit('read lags', tabWhileReadLags);
await unit('first presses', firstPresses);
await unit('notes typed', notesTyped);
clock.stop();
await closeBrowser(browser);
captures.sort((a, b) => a.file.localeCompare(b.file));

failures.push(...findings(captures, moves, seeded));
if (captures.length === 0) failures.push(`no capture: no surface matched ${only.join(', ')}`);
writeReport(OUT, captures, moves, failures);
process.exit(failures.length ? 1 : 0);
