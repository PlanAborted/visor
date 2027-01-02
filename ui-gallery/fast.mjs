// The gallery's fast path: every surface of the visor plugin drawn from fixtures in a plain browser, with no practice
// bb, then the checks of checks.mjs on what the browser drew. The fixtures are the seeds and records of seed/seeds.py,
// set on the plugin's own server through its taskSchema (fast/host.mjs); the page draws the plugin's built app on the
// SDK's test runtime, in bb's frames and stylesheet (fast/entry.jsx), and reads the plugin at bb's rpc URLs, so the
// full gallery's states (states.mjs) apply to it as they are. It draws as bb Desktop on the Mac, at every width but
// a phone's, which has no Show press.
//
// It draws what the full gallery draws: each seed on each pane its task shows (by the pane's own useVisible), drawn as
// a pane alone where the full gallery draws it on the task's page, and each task's page once, the chief pane and its states (an interview item included), the sidebar's task list and its Done group, the Overview, Reviews and Decisions pages and their
// fixtures (the Overview's top card unfolded, and each lower tile scrolled into view), the read states (loading, failed, empty, and the sidebar with every notification channel off), the sheets of several parts while the Mac gives no answer, the first presses of the two-press acts, the show press held recording and held sending, and a pane whose task
// read lags; at 1440 and 390 wide and in light (each thread pane 700 wide too: bb's phone layout and text on a
// window wider than a phone), as seen, and in
// full (every fold open, a tall window). Each phone full
// capture is read again 844 wide for the zoom check alone: the plugin's frame keeps its phone layout, and the window's
// width and pointer decide a field's text size.
//
//   node --import <plugin>/test/support/ts-resolve.mjs fast.mjs <plugin dir> <out dir> [--presses] [surface ...]
//
// --presses runs the first presses of the two-press acts alone, with no capture of a pane (bin/ui-gallery --presses).
//
// What the page cannot be: bb's own frame around a pane (its tab bar) is not drawn, so the full gallery's check on
// that bar (lines) runs there alone; bb's icons are the test
// runtime's, an empty span with the icon's classes, so an icon's own
// drawing is not checked.
//
// A plain run keeps a picture of what failed alone: of a capture the checks find something on or over its word budget, and of the page as any other
// failure left it, before the page moves on (<scene>--failed-<n>.png, listed in the report). A run of --sharp or --seeds,
// which a person looks at, keeps a picture of every capture.
//
// It builds the plugin (bb plugin build) and the page (Bun), writes <out>/report.md with the time each surface took
// and each real-size seed's pane over its open-word budget (BUDGET, a report and never a failure), and exits 1 when a
// check fails. Its own failures:
// - still loading: a read of the plugin is still in flight, or draws a Loading spinner or the place it will take, 15 s on: nothing is captured.
// - no capture: the page could not draw the surface, or drew no region of the plugin.
// - read failed: a page whose list read failed draws no alert saying so.
// - crashed: a capture, or a surface, threw (a press that timed out): the line names it and what it waited for;
//   or a read of the plugin failed (states.mjs, fetchFresh): the line names the read and its error.
// - a sheet (states.mjs, SHEETS) that opens with an option picked or its bar out of view, whose press sends another
//   option than the one picked, or whose first of two presses already sends.
// - away: a sheet says more than once why its parts did not load, or names no part or no press to read it again.
// - on you: the chief's page holds no interview question, or none of its sheets is reached by Next.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { isSignedIn, pictureAt, SIGN_IN } from './pictures.mjs';
import { openScenes } from './scenes.mjs';
import { AWAY_NAME, IN_ONE_PROCESS, LAG_DRAW_MS, MIN_TARGET, SIDEWAYS_WIDTH, askRooms, collect, collectSideways, findings, guarded, measureDock, measureFold, measurePress, openDisclosures, openWords, showGroup, writeReport } from './checks.mjs';
import { patchMark } from '../bb-plugin-visor/model/patch.ts';
import { clockStep } from '../bb-plugin-visor/read/time.ts';
import { CHIEF, startFixtureHost, threadOf } from './fast/host.mjs';
import { SOON_MS, still, watchPage } from './fast/still.mjs';
import { overviewFixture, taskTalkFixture, threadFixture, WEEKS } from './fixtures.mjs';
import { LIGHT_SEEDS, CHIEF_ANSWERS, CHIEF_ASKS, PAGE_PARTS, PAGE_READ, PAGES, PENDING, REFUSED, REVIEW_SHEETS, SHEETS, SHOWING, withFirst, withOnly, withPhases, withCard, withSent, withHands, withTask, TWO_PRESS, chiefStateList, closeBrowser, shootActs, shootAnswer, shootReview, shootTakeBack, stub, stubChief, withFixtures, SHOWN_VIEW, findPress } from './states.mjs';

const HERE = path.dirname(new URL(import.meta.url).pathname);
const [pluginDir, OUT, ...asked] = process.argv.slice(2);
/** The first presses alone, of every surface, with no capture: what bin/check runs at a landing. */
const PRESSES_ONLY = asked[0] === '--presses';
const only = PRESSES_ONLY ? asked.slice(1) : asked;
/** The thread panes by the gallery's surface name and the plugin's pane id. */
const PANES = { intent: 'intent', task: 'task', build: 'build', built: 'built', answer: 'answer', land: 'land', message: 'message', 'messages-tab': 'messages' };
const SURFACES = [...Object.keys(PANES), 'chief', 'sidebar', ...PAGES];
const unknown = only.filter((name) => !SURFACES.includes(name));
if (unknown.length > 0) {
  console.error(`fast: no surface ${unknown.join(', ')}; the surfaces are ${SURFACES.join(', ')}`);
  process.exit(2);
}
const wanted = SURFACES.filter((surface) => only.length === 0 || only.includes(surface));
const VIEWPORTS = {
  desktop: { viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false, colorScheme: 'dark' },
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: 'dark' },
  light: { viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false, colorScheme: 'light' },
  // The chief pane's states in light, on a phone.
  'light-phone': { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: 'light' },
  mid: { viewport: { width: 700, height: 900 }, isMobile: false, hasTouch: false, colorScheme: 'dark' },
};
const KINDS = ['desktop', 'phone', 'light'];
const TALL = { desktop: 2600, phone: 2400, light: 2600, 'light-phone': 2400, mid: 2600 };
/** A thread pane is also drawn mid: a window under 768 px wide (bb's phone layout and text) that is not a phone. */
const PANE_KINDS = [...KINDS, 'mid'];
const DRAW_MS = 15000;
/** Between two looks at a page that draws: what is still on its way is counted in the page, so the gap itself catches nothing. */
const LOOK_MS = 10;
/**
 * The words a pane may show open, as first seen at a desk, on a seed of real size: 150
 * for a question on Intent and 300 for a plan or a Built report. A pane over it is reported, never failed.
 */
const BUDGET = { intent: 150, build: 300, built: 300 };
/** A seed counts when it is of real size: marked so in seeds.py, or every seed of a file given in UI_GALLERY_SEEDS. */
const realSize = (name) => Boolean(process.env.UI_GALLERY_SEEDS) || Boolean(host.seeds[name]?.realSize);
/** The Intent sheet asks a question while the interview has branches and its understanding is not agreed yet. */
const asks = (name) => { const interview = host.seeds[name].task.interview; return Boolean(interview?.branches?.length) && !interview.agreed; };
/** Whether a capture's open words count: a pane with a budget, as first seen at a desk, on Intent only for a question. */
const counted = (kind, surface, name, variant) => variant === 'seen' && kind === 'desktop' && Boolean(BUDGET[surface]) && realSize(name) && (surface !== 'intent' || asks(name));
// The checks read the page, never the pictures: scale 1 is enough for them, and bin/ui-gallery --sharp asks for 2.
const SCALE = Number(process.env.UI_GALLERY_SCALE ?? 1);
/** Whether every capture is kept as a picture, for a person who reads them (--sharp, --seeds). A plain run keeps a picture of what failed alone. */
const EVERY_PICTURE = Boolean(process.env.UI_GALLERY_SCALE || process.env.UI_GALLERY_SEEDS);
/** Pages of one viewport that draw a surface's seeds side by side. */
const LANES = 3;
/**
 * The units drawn side by side: three surfaces, and the sheets beside them, which start first as they take longest
 * (a fourth surface follows them).
 * In a trial on 2026-12-25 three units at once took a draw of three surfaces from 45.1 s to 31.8 s.
 */
const UNITS_AT_ONCE = 4;
/** bb's stylesheet and fonts, from the bb this laptop runs: the pinned install, else the desktop app, as bin/practice-bb picks. */
const BB_APP = [
  path.join(os.homedir(), '.local/share/bb-app/node_modules/bb-app'),
  '/Applications/bb.app/Contents/Resources/app.asar.unpacked/node_modules/bb-app',
].find((app) => fs.existsSync(path.join(app, 'dist/bb-app.js')));
if (!BB_APP) throw new Error('fast: no bb on this laptop (run bin/setup-bb first)');
const BB_ASSETS = path.join(BB_APP, 'app/dist/assets');

fs.mkdirSync(path.join(OUT, 'www'), { recursive: true });
const started = Date.now();
execFileSync('bb', ['plugin', 'build', pluginDir], { stdio: ['ignore', 'ignore', 'inherit'] });
execFileSync('bun', [path.join(HERE, 'fast/build.mjs'), pluginDir, path.join(OUT, 'www/entry.js')], { stdio: 'inherit' });
const bbCss = fs.readdirSync(BB_ASSETS).find((name) => /^index-.*\.css$/.test(name));
if (!bbCss) throw new Error(`fast: no bb stylesheet in ${BB_ASSETS}`);
const host = await startFixtureHost(pluginDir);
/** Each seed's thread by its name, and the chief's, as states.mjs reads them. */
const THREADS = { ...host.threads, chief: CHIEF };
const built = Date.now();

const FILES = {
  '/': path.join(HERE, 'fast/index.html'),
  '/entry.js': path.join(OUT, 'www/entry.js'),
  '/app.js': path.join(pluginDir, 'dist/app.js'),
  '/app.css': path.join(pluginDir, 'dist/app.css'),
  '/bb.css': path.join(BB_ASSETS, bbCss),
};
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const RPC = '/api/v1/plugins/visor/rpc/';
const server = http.createServer(async (req, res) => {
  const url = req.url.split('?')[0];
  if (req.method === 'POST' && url.startsWith(RPC)) {
    let body = '';
    for await (const chunk of req) body += chunk;
    const answer = await host.rpc(url.slice(RPC.length), JSON.parse(body || 'null')).then((result) => ({ ok: true, result }), (error) => ({ ok: false, error: { message: error.message } }));
    res.setHeader('content-type', 'application/json');
    return res.end(JSON.stringify(answer));
  }
  if (url === '/sidebar') {
    res.setHeader('content-type', 'application/json');
    return res.end(JSON.stringify({ threads: host.sidebar, archived: host.archived, all: Object.values(THREADS), projects: host.projects, projectOf: Object.fromEntries(Object.values(THREADS).map((id) => [id, host.projectOf(id)])) }));
  }
  const picture = pictureAt(url, (thread) => host.seeds[Object.keys(host.threads).find((name) => host.threads[name] === thread)]?.files);
  if (picture && !isSignedIn(req.headers.cookie)) { res.statusCode = 401; return res.end(); }
  if (picture) { res.setHeader('content-type', picture.type); return res.end(picture.body); }
  const file = FILES[url] ?? (url.startsWith('/assets/') ? path.join(BB_ASSETS, path.basename(url)) : null);
  if (!file || !fs.existsSync(file)) { res.statusCode = 404; return res.end(); }
  res.setHeader('content-type', TYPES[path.extname(file)] ?? 'application/octet-stream');
  res.setHeader('set-cookie', SIGN_IN);
  res.end(fs.readFileSync(file));
});
await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
const BASE = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [IN_ONE_PROCESS] });
const ofSeeds = (count) => Object.fromEntries(Object.entries(host.seeds).map(([name, seed]) => [name, count(seed.task)]));
const seeded = {
  steps: ofSeeds((task) => task.steps?.length ?? 0),
  pictures: ofSeeds((task) => task.built?.body.media.length ?? 0),
  intentPictures: Object.fromEntries(Object.entries(host.seeds).filter(([, seed]) => seed.intentPictures !== undefined).map(([name, seed]) => [name, seed.intentPictures])),
};
const { captures, moves, failures, labelOf, wants, scene, waves, rests, times } = openScenes({ mode: 'fast', pluginDir, version: `node ${process.version}, Chrome ${browser.version()}, bb ${bbCss}`, seeded, out: OUT });

async function context(kind) {
  const ctx = await browser.newContext({ ...VIEWPORTS[kind], deviceScaleFactor: SCALE });
  ctx.setDefaultTimeout(DRAW_MS);
  await ctx.addInitScript(watchPage, SOON_MS);
  // A spinner's box grows with its angle, and a transition moves a box until it ends: with both stopped, a read of
  // the page does not depend on the moment it ran. measureFold lets them run while it reads a fold.
  await ctx.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
    const still = document.createElement('style');
    still.dataset.still = '';
    still.textContent = '*, *::before, *::after { animation: none !important; transition: none !important; }';
    document.head.append(still);
  }));
  return ctx;
}

/** A page of the context with the plugin's app loaded, ready to show a surface; Node polls, as drawn() says why. */
async function newPage(ctx) {
  const page = await ctx.newPage();
  await page.goto(BASE);
  for (const until = Date.now() + DRAW_MS; Date.now() < until; await new Promise((r) => setTimeout(r, 50))) {
    const { ready, failed } = await page.evaluate(() => ({ ready: window.ready === true, failed: window.failed ?? null }));
    if (failed) throw new Error(`fast: the page did not load: ${failed}`);
    if (ready) return page;
  }
  throw new Error(`fast: the page did not load in ${DRAW_MS / 1000} s`);
}

/**
 * Waits until the surface drew a box (the probe draws none), no read of the plugin is in flight but the one held on
 * purpose, nothing else is on its way (fast/still.mjs) and no Loading spinner of the plugin, or place it will take, is left (unless a read is held),
 * all of it at two reads of the page LOOK_MS apart; gives back why not when that does not happen within DRAW_MS. Node
 * polls: the page's own timers are clamped in a headless window, a 100 ms one firing after 250 ms or more.
 */
async function drawn(page, held = null) {
  const until = Date.now() + DRAW_MS;
  let quiet = 0;
  let state = null;
  while (Date.now() < until) {
    state = await page.evaluate((held) => ({
      failed: window.failed ?? null,
      pending: Object.entries(window.reads).filter(([name, n]) => n > 0 && name !== held).map(([name]) => name),
      drew: Boolean(window.visible) || [...document.querySelectorAll('[data-bb-plugin-root] > *')].some((el) => el.getBoundingClientRect().height > 0),
      coming: window.onItsWay(),
      // A drawn page takes the width of a turned window a moment after the window did.
      turning: [...document.querySelectorAll('[data-drawing] iframe')].some((el) => Math.abs(el.getBoundingClientRect().width - el.parentElement.getBoundingClientRect().width) > 1),
      spinning: !held && Boolean(document.querySelector('[data-bb-plugin="visor"] :is([aria-label="Loading"], [data-waits])')),
    }), held);
    if (state.failed) return `the page failed: ${state.failed}`;
    quiet = state.pending.length || !state.drew || state.spinning || state.turning || state.coming.length ? 0 : quiet + 1;
    if (quiet >= 2) return null;
    await new Promise((r) => setTimeout(r, LOOK_MS));
  }
  return `${[...state.pending, ...(state.spinning ? ['a Loading spinner'] : []), ...(state.turning ? ['the width of a drawn page'] : []), ...state.coming].join(', ') || 'no box of the plugin'} did not land in ${DRAW_MS / 1000} s`;
}

/** The captures of an ask as the user first meets it: a pane, a task's page, a sheet. */
const FIRST_SEEN = new Set(['seen', 'page', 'sheet']);

/** Shows a surface in the page: a thread's pane ('tab'), the sidebar's list ('list') or a page ('page'). */
const show = (page, kind, id, threadId = null) => page.evaluate(([kind, id, threadId]) => window.show(kind, id, threadId), [kind, id, threadId]);

/** Keeps the picture of a capture. A person who asked for every picture is told of one that is missing. */
async function pictureCapture(page, file, whole = false) {
  if (!(await picture(page, file, whole)) && EVERY_PICTURE) failures.push(`no picture: ${file} could not be taken`);
}

/** The pictures of failures that no capture's own picture shows, by their files. */
const failed = [];
let failedCount = 0;

/** Keeps a picture of the page. One that cannot be taken is said in the log: the failure it would show stands without it. */
async function picture(page, file, whole = false) {
  const to = path.join(OUT, file);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  return (whole ? page : page.locator('#frame')).screenshot({ path: to }).then(() => true, (error) => { console.log(`no picture: ${file}: ${error.message.split('\n')[0]}`); return false; });
}

/** Keeps a picture of the page as a failure of its scene left it, before the page moves on. */
async function pictureFailed(page) {
  const file = `${labelOf() ?? 'run'}--failed-${++failedCount}.png`;
  if (await picture(page, file, true)) failed.push(file);
}

/** A failure seen on the page: its line, and a picture of the page. */
async function fail(page, line) {
  failures.push(line);
  await pictureFailed(page);
}

/** Runs the steps of a scene on its page: a step that throws leaves a picture of where it stopped. */
async function pictured(page, steps) {
  try {
    return await steps();
  } catch (error) {
    await pictureFailed(page);
    throw error;
  }
}

/** Keeps what a first press moved, with a picture when it is a failure. */
async function moved(page, move) {
  moves.push(move);
  if (move.problem) await pictureFailed(page);
  else if (!EVERY_PICTURE && findings([], [move], seeded).length > 0) await picture(page, move.file, true);
}

async function shoot(page, kind, surface, name, variant = 'seen', held = null) {
  const file = `${kind}/${name}--${surface}${variant === 'seen' ? '' : '--' + variant}.png`;
  const why = await drawn(page, held);
  if (why) { await fail(page, `${why.startsWith('the page failed') ? 'no capture' : 'still loading'}: ${file}: ${why}, so nothing was captured`); return; }
  const read = await collect(page, VIEWPORTS[kind].isMobile ? MIN_TARGET : 0);
  if (read.regions === 0) { await fail(page, `no capture: ${file} holds no region of the plugin in view, so nothing was captured`); return; }
  if (counted(kind, surface, name, variant)) read.words = await openWords(page);
  // The Messages tab takes its room in the step that draws it from the mockup, and a sheet in a chat message has no screen of its own to fill.
  const rooms = kind === 'phone' && surface !== 'messages-tab' && !(surface === 'chief' && name.startsWith('message')) && FIRST_SEEN.has(variant) ? await askRooms(page) : [];
  const capture = { kind, surface, name, variant, file, read, rooms };
  captures.push(capture);
  // A menu on a phone stands over the whole screen.
  if (EVERY_PICTURE || read.words > BUDGET[surface] || findings([capture], [], seeded).length > 0) await pictureCapture(page, file, variant.startsWith('page-menu'));
}

/** The presses that send to a task's session, by the start of their names; a waiting decision's options and any text box join them. */
const SENDS = ['Approve', 'Accept', 'Agree', 'Send', 'Send back', 'Reply', 'Take it back', 'Change', 'New message', 'Mark as done', 'Mark as not done', 'I did it', 'Resume', 'Open the pull request', 'Open \\d+ pull requests', 'Update the pull request', 'Update \\d+ pull requests', 'Open \\d+ and update \\d+ pull requests?', 'Post', 'Yes, that is right', 'Build this'];

/** What a closed task's view draws that its session refuses: bb sends nothing to an archived thread. Empty on an open seed. */
async function refusedOn(page, name) {
  const seed = host.seeds[name];
  if (!seed.archive) return [];
  const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const options = (seed.task.decisions ?? []).filter((each) => each.status === 'waiting').flatMap((each) => each.options.map((option) => escaped(option.label)));
  // A press's name is one of them, or starts with one before a space or a comma ("Post 2 replies", "Accept, 2 lines not met").
  const sends = `^(${[...SENDS, ...options].join('|')})($| |,)`;
  return page.evaluate((source) => {
    const root = document.querySelector('[data-bb-plugin="visor"]');
    const boxes = [...root.querySelectorAll('textarea')].map((box) => `the box ${box.getAttribute('aria-label') ?? box.placeholder}`);
    // A locked choice is a disabled press: it sends nothing.
    const presses = [...root.querySelectorAll('button:not([disabled])')].map((button) => (button.getAttribute('aria-label') ?? button.textContent).trim()).filter((label) => new RegExp(source).test(label));
    return [...boxes, ...presses];
  }, sends);
}

/** The full capture: every fold open, in a tall window; the window is back to its size after. */
async function shootFull(page, kind, surface, name) {
  for (let round = 0; round < 4 && (await openDisclosures(page)) > 0; round++) await drawn(page);
  await page.setViewportSize({ width: VIEWPORTS[kind].viewport.width, height: TALL[kind] });
  await shoot(page, kind, surface, name, 'full');
  if (VIEWPORTS[kind].isMobile) await shootSideways(page, kind, surface, name);
  await page.setViewportSize(VIEWPORTS[kind].viewport);
}

/** The full capture read again on a phone held sideways, for the zoom check alone: a picture only when it fails. */
async function shootSideways(page, kind, surface, name) {
  const file = `${kind}/${name}--${surface}--full.png at ${SIDEWAYS_WIDTH} wide`;
  await page.setViewportSize({ width: SIDEWAYS_WIDTH, height: TALL[kind] });
  const why = await drawn(page);
  if (why) { await fail(page, `still loading: ${file}: ${why}, so nothing was captured`); return; }
  const read = await collectSideways(page);
  if (read.regions === 0) { await fail(page, `no capture: ${file} holds no region of the plugin in view, so nothing was captured`); return; }
  const capture = { kind, surface, name, variant: 'sideways', file, read };
  captures.push(capture);
  if (findings([capture], [], seeded).length > 0) await pictureFailed(page);
}

/** The panes each seed's thread shows, by each pane's own useVisible, once the probe's reads landed. */
async function visiblePanes() {
  const ctx = await context('desktop'); const page = await newPage(ctx);
  await page.evaluate(() => window.probe());
  const why = await drawn(page);
  if (why) throw new Error(`fast: the probe of the panes each seed shows did not draw: ${why}`);
  const visible = await page.evaluate(() => window.visible);
  await ctx.close();
  return visible;
}

/** The surfaces a pane's scene draws from: the task's page joins the pane where the scene presses its row there. */
const drawnFrom = (surface, name, kind) => (PAGE_ROWS[surface]?.includes(name) && PAGE_KINDS.includes(kind) ? [surface, 'task'] : [surface]);

/** Goes over a list in `count` lanes: each opens what it draws with, then takes the next item as it ends one. */
async function inLanes(count, items, open) {
  const left = [...items];
  await Promise.all(Array.from({ length: Math.min(count, left.length) }, async () => {
    const act = await open();
    for (let item = left.shift(); item !== undefined; item = left.shift()) await act(item);
  }));
}

/** Each seed whose task shows the pane, as seen and in full, in LANES pages of each viewport; in light, the light seeds. */
async function panes(surface, visible) {
  const seeds = Object.keys(host.seeds).filter((name) => visible[threadOf(name)].includes(PANES[surface]));
  await Promise.all(PANE_KINDS.map(async (kind) => {
    const ofKind = (kind === 'light' ? seeds.filter((name) => LIGHT_SEEDS.includes(name)) : seeds).filter((name) => wants(`${kind}/${name}--${surface}`, drawnFrom(surface, name, kind)));
    if (ofKind.length === 0) return;
    const ctx = await context(kind);
    await inLanes(LANES, ofKind, async () => {
      const page = await newPage(ctx);
      return (name) => scene(`${kind}/${name}--${surface}`, drawnFrom(surface, name, kind), () => pictured(page, async () => {
        await show(page, 'tab', PANES[surface], threadOf(name));
        // The pointer stands where the last scene pressed, and which scene that was changes from run to run.
        await page.mouse.move(0, 0);
        await shoot(page, kind, surface, name);
        await shootFull(page, kind, surface, name);
        // With every fold open, a closed task's pane draws nothing that sends to its session.
        const refused = await refusedOn(page, name);
        if (refused.length) await fail(page, `${kind}/${name}--${surface}: a closed task draws ${refused.join(', ')}`);
        // A stage pressed on the task's page: its sheet, with what that stage must say.
        if (PAGE_ROWS[surface]?.includes(name) && PAGE_KINDS.includes(kind)) {
          await show(page, 'page', 'task', threadOf(name));
          const at = `${kind}/${name}--page-row`;
          if (!(await pressRow(page, kind, name, `[data-opens="${surface}"]`))) await fail(page, `no capture: ${at}: no ${surface} row`);
          else {
            await shoot(page, kind, surface, name, 'page-row');
            const text = await sheetText(page);
            const missing = (PAGE_WORDS[`${surface}/${name}`] ?? []).filter((word) => !text.includes(word));
            if (missing.length) await fail(page, `${at}: lacks ${missing.join(', ')}`);
          }
        }
        if (surface === 'task' && PAGE_KINDS.includes(kind)) await taskPage(page, kind, name);
      }));
    });
    await ctx.close();
  }));
  return seeds.length;
}

const PLUGIN = '[data-bb-plugin="visor"]';
/** What the page's sheet says. */
const sheetText = (page) => page.evaluate((shown) => document.querySelector(shown)?.textContent ?? '', SHOWN_VIEW);

/** What stands around the sheet: beside it at a desk, on its own address on a phone. */
async function showColumn(page, kind, name) {
  if (kind !== 'phone') return;
  await page.evaluate((subPath) => window.route(subPath), `${threadOf(name)}/about`);
  await page.locator(`${PLUGIN} ol button[data-opens]`).first().waitFor({ timeout: ANCHOR_WAIT_MS }).catch(() => {});
}

/** Presses a row of the task's stages, by what follows `button` in its selector: its sheet shows then. False when no such row is drawn. */
async function pressRow(page, kind, name, selector, text = null) {
  await showColumn(page, kind, name);
  const rows = page.locator(`${PLUGIN} ol button${selector}`);
  const row = (text ? rows.filter({ hasText: text }) : rows).first();
  if (!(await row.count())) return false;
  await row.click();
  await page.locator(`${SHOWN_VIEW} [data-sheet]`).first().waitFor({ timeout: ANCHOR_WAIT_MS }).catch(() => {});
  await still(page);
  return true;
}

/** A row pressed shows its thing: its item marked on its stage's sheet, or, for a step, a sheet of its own with its name. Gives back what is wrong, or null. */
async function rowShown(page, key, words) {
  const until = Date.now() + ANCHOR_WAIT_MS;
  let seen = null;
  while (Date.now() < until) {
    seen = await page.evaluate(([shown, key, words]) => {
      const marked = [...document.querySelectorAll(`${shown} [data-selected]`)];
      const box = marked[0]?.getBoundingClientRect();
      return { marked: marked.map((each) => each.dataset.item), inSight: Boolean(box && box.top >= 0 && box.top < innerHeight), own: document.querySelector(`${shown} [data-sheet]`)?.getAttribute('aria-label') === words, key };
    }, [SHOWN_VIEW, key, words]);
    if (seen.own || (seen.marked.length === 1 && seen.marked[0] === key && seen.inSight)) return null;
    await page.waitForTimeout(50);
  }
  return `${seen.marked.length} items marked, ${seen.inSight ? 'in' : 'out of'} sight, and no sheet named ${words}`;
}

/** The task's page: as it opens, what stands around its sheet, the chat, and each kind of row pressed. */
async function taskPage(page, kind, name) {
  const id = threadOf(name);
  const at = `${kind}/${name}--page`;
  await show(page, 'page', 'task', id);
  await shoot(page, kind, 'task', name, 'page');
  const shown = () => page.locator(SHOWN_VIEW).getAttribute('data-task-page-shows', { timeout: ANCHOR_WAIT_MS }).catch(() => 'no sheet');
  // A page opens where the work stands on every visit, also after one that left it on another stage.
  const opens = PAGE_OPENS[name];
  if (opens) {
    const first = await shown();
    const other = opens === 'intent' ? 'build' : 'intent';
    await pressRow(page, kind, name, `[data-opens="${other}"]`);
    await show(page, 'page', 'task', id);
    const second = await shown();
    if (first !== opens || second !== opens) await fail(page, `${at}: opens on ${first}, then on ${second} once it was left on ${other} (${opens} each time)`);
  }
  // A closed task's session refuses every message: its page draws nothing that sends to it.
  const refused = await refusedOn(page, name);
  if (refused.length) await fail(page, `${at}: a closed task draws ${refused.join(', ')}`);
  await showColumn(page, kind, name);
  if (kind === 'phone') await shoot(page, kind, 'task', name, 'page-about');
  const said = await page.evaluate((plugin) => document.querySelector(plugin)?.textContent ?? '', PLUGIN);
  const list = TASK_LISTS[name];
  if (list) {
    if (!said.includes(list.head)) await fail(page, `${at}: does not say "${list.head}"`);
    const copied = [...ASK_LABELS, ...list.never].filter((word) => said.includes(word));
    if (copied.length) await fail(page, `${at}: shows what the task was started on: ${copied.join(', ')}`);
  }
  // The box that tells Claude, with a word typed, once a width: the press it turns on.
  const tell = page.locator(`${PLUGIN} aside textarea[aria-label="Tell Claude about this task"]`);
  if (!toldAt.has(kind) && (await tell.count())) {
    toldAt.add(kind);
    await tell.fill('test');
    await shoot(page, kind, 'task', name, 'page-typed');
    await tell.fill('');
  }
  // A seed with a live thread's events: the stage in hand says what Claude does now.
  if (host.seeds[name].events) {
    if (!(await pressRow(page, kind, name, ':is([data-state="work"], [data-state="wait"], [data-state="aside"])'))) await fail(page, `no capture: ${kind}/${name}--page-now: no stage in hand`);
    else {
      await shoot(page, kind, 'task', name, 'page-now');
      const text = await sheetText(page);
      const missing = [NOW_HEAD, ...(NOW_WORDS[name] ?? [])].filter((word) => !text.includes(word));
      if (missing.length) await fail(page, `${kind}/${name}--page-now: lacks ${missing.join(', ')}`);
      const twice = (NOW_NEVER[name] ?? []).filter((word) => text.includes(word));
      if (twice.length) await fail(page, `${kind}/${name}--page-now: still says ${twice.join(', ')}`);
      // The first press to a whole message is the last line's, under Now.
      const last = host.seeds[name].events.findLast((event) => event.data.item?.type === 'agentMessage');
      if (last) {
        await page.getByRole('button', { name: WHOLE_MESSAGE }).first().click();
        const ends = await landed(page);
        if (ends !== `/threads/${id}#msg=${last.seq}`) await fail(page, `${kind}/${name}--page-now: "${WHOLE_MESSAGE}" ends on ${ends}, not on the message ${last.seq} in the thread view`);
      }
    }
  }
  for (const pick of SELECTS.filter((each) => each.seed === name)) {
    const shot = `page-selected-${pick.tag}`;
    if (!(await pressRow(page, kind, name, '[data-row]', pick.text))) { await fail(page, `no capture: ${kind}/${name}--${shot}: no row ${pick.text}`); continue; }
    await shoot(page, kind, 'task', name, shot);
    const text = await sheetText(page);
    const missing = (pick.words ?? []).filter((word) => !text.includes(word));
    if (missing.length) await fail(page, `${kind}/${name}--${shot}: lacks ${missing.join(', ')}`);
    // An answered question's Change, opened with a word typed.
    if (pick.change) {
      const item = page.locator(`${PLUGIN} [data-selected]`);
      await item.getByRole('button', { name: /^Change/ }).click();
      await item.getByRole('textbox').fill(pick.change); await still(page);
      await shoot(page, kind, 'task', name, `${shot}-change`);
    }
  }
  // A fold pressed opens in the list, in place of its row, and the sheet stays.
  const folds = page.locator(`${PLUGIN} button[data-fold]`);
  const rows = page.locator(`${PLUGIN} ol ol button[data-row]`);
  await showColumn(page, kind, name);
  if (name === FOLD_SEED && !(await folds.count())) await fail(page, `no capture: ${kind}/${name}--page-fold: no fold row to press`);
  while (await folds.count()) {
    const before = await rows.count();
    await folds.first().click(); await still(page);
    if ((await rows.count()) <= before) { await fail(page, `${kind}/${name}--page-fold: a fold showed no rows (${before} before)`); break; }
  }
  if (name === FOLD_SEED) await shoot(page, kind, 'task', name, 'page-fold');
  // Every small row has its thing on the sheet; once, as a row's item is the same at every width.
  if (kind === ANCHOR_KIND) {
    const listed = await rows.evaluateAll((all) => all.map((row) => ({ key: row.dataset.row, words: row.textContent.trim(), state: row.querySelector('svg[aria-label]')?.getAttribute('aria-label') ?? '' })));
    // A row in hand has its stage's own sheet, which holds its ask or its work: only the rest show a thing of their own.
    for (const { key, words } of listed.filter((row) => ['Done', 'Not begun'].includes(row.state))) {
      await page.locator(`${PLUGIN} button[data-row="${key}"]`).click();
      const wrong = await rowShown(page, key, words);
      if (wrong) await fail(page, `${at}: the row ${key} shows nothing of its own: ${wrong}`);
    }
  }
  if (PART_SEEDS.includes(name)) {
    if (name === 'built') await withDiff(page);
    await show(page, 'page', 'task', id);
    await drawn(page);
    if (opens) await pressRow(page, kind, name, `[data-opens="${opens}"]`);
    await shootParts(page, kind, name);
    await page.unroute(DIFF_READS);
    if (name === 'built') await shootChange(page, kind, name, id, opens);
  }
  if (name === CHAT_SEED) await sendBack(page, kind, name);
  if (name === CHAT_SEED) {
    // What the user can do with the task, behind the three dots: at a phone's title bar, at a desk by the facts.
    await page.evaluate((threadId) => (window.show('page', 'task', threadId), innerWidth < 768 && window.showBar(threadId)), id);
    await drawn(page);
    await page.getByRole('button', { name: 'What you can do with this task' }).click();
    await shoot(page, kind, 'task', name, 'page-menu');
    await page.getByRole('menuitem', { name: 'For later' }).click();
    await shoot(page, kind, 'task', name, 'page-menu-later');
    const words = await page.getByRole('menu').innerText();
    if (!words.includes('When I say so')) await fail(page, `${at}: For later offers no "When I say so"`);
    await page.keyboard.press('Escape');
    if (await page.getByRole('menu').count()) await fail(page, `${at}: Escape leaves the menu open`);
    await page.evaluate((subPath) => window.route(subPath), `${id}/chat`); await still(page);
    await shoot(page, kind, 'task', name, 'page-chat');
  }
}

/**
 * A report sent back on the task's page, then taken back: its sheet stays, says what follows and when Claude read it,
 * and offers the press back and the next thing that waits. The reads after each press answer as the server would.
 */
async function sendBack(page, kind, name) {
  const id = threadOf(name);
  const at = `${kind}/${name}--page-sent`;
  const NOTE = 'Draw both days, and check Safari';
  const task = await host.rpc('task_get', { threadId: id });
  const record = { id: 'gallery-press', at: Date.now(), threadId: id, task: name, keys: [], kind: 'built', question: 'The report', options: [], choice: 'Sent back', recommended: false, note: NOTE, reversible: null, by: 'user', precedent: null, reason: null, guess: null, overruled: false, item: `built:${task.built.version}`, source: null };
  let now = task;
  const said = { turn: 'running', turnId: 'turn_1', since: record.at, said: { text: 'I draw the second day.', at: record.at + 60_000, messageSeq: null }, doing: null, jobs: [], earlier: [] };
  const answers = {
    built_decide: () => (now = { ...task, built: { ...task.built, status: 'sent-back', by: 'user', note: NOTE } }),
    decision_take_back: () => { now = task; record.overruled = true; return { ok: true }; },
    task_get: (input, real) => (input.threadId === id ? now : real),
    tasks_all: (_, real) => ({ ...real, [id]: now }),
    records_all: (_, real) => (now === task && !record.overruled ? real : [record, ...real]),
    sessions_now: (_, real) => ({ ...real, [id]: said }),
  };
  const url = new RegExp(`/api/v1/plugins/visor/rpc/(${Object.keys(answers).join('|')})$`);
  await page.route(url, async (route) => {
    const method = route.request().url().split('/').at(-1);
    const input = route.request().postDataJSON();
    const real = ['built_decide', 'decision_take_back'].includes(method) ? null : await host.rpc(method, input);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: answers[method](input, real) }) });
  });
  const hear = async () => {
    await page.evaluate(async (threadId) => { await window.signal('tasks-changed', { threadId }); await window.signal('records-changed', {}); }, id);
    await still(page);
  };
  const sheet = page.locator(`${SHOWN_VIEW} [data-sheet]`);
  const stands = async (how, words) => {
    const text = await sheet.innerText();
    const missing = words.filter((word) => !text.includes(word));
    const is = await sheet.getAttribute('data-sheet');
    if (is !== how || missing.length) await fail(page, `${at}: a sheet that ${is}, not ${how}${missing.length ? `, and lacks ${missing.join(', ')}` : ''}`);
  };
  try {
    await show(page, 'page', 'task', id);
    await drawn(page);
    await pressRow(page, kind, name, '[data-opens="built"]');
    await sheet.getByRole('button', { name: 'Ask for changes' }).click();
    await sheet.getByRole('textbox').last().fill(NOTE);
    await sheet.getByRole('button', { name: 'Send it back', exact: true }).click();
    await hear();
    await shoot(page, kind, 'task', name, 'page-sent');
    await stands('did', ['Not yet.', NOTE, 'It returns here once it is changed.', 'Claude read it at', 'Take it back', 'Next']);
    await sheet.getByRole('button', { name: 'Take it back' }).click();
    await hear();
    await shoot(page, kind, 'task', name, 'page-taken-back');
    await stands('asks', []);
    // The words sent back with it are in the field again, to change and send.
    const kept = await sheet.getByRole('textbox').last().inputValue().catch(() => null);
    if (kept !== NOTE) await fail(page, `${at}: taken back, the field holds ${kept}, not the words that were sent`);
  } finally {
    await page.unroute(url);
  }
}

/** The seeds whose sheet's parts are opened on the task's page, each alone: between them, every kind of content a fold holds. */
const PART_SEEDS = ['heavy-plan', 'built', 'answer', 'question', 'x-long'];
/** The report's change, in two repos: the seeds' repos hold none, and a diff no one sees open is one no one judges. */
const patchOf = (path, lines) => {
  const without = (sign) => lines.filter((line) => !line.startsWith(sign)).length;
  return [`diff --git a/${path} b/${path}`, `--- a/${path}`, `+++ b/${path}`, `@@ -8,${without('+')} +8,${without('-')} @@`, ...lines, ''].join('\n');
};
const CHANGED = {
  kit: [
    { path: 'src/bookings/slots.ts', patch: patchOf('src/bookings/slots.ts', ['   const day = startOfDay(start);', '-  return bookings.filter((b) => b.day === day && overlaps(b, start, end));', '+  const days = crossesMidnight(start, end) ? [day, nextDay(day)] : [day];', '+  return bookings.filter((b) => days.includes(b.day) && overlaps(b, start, end));', ' }']) },
    { path: 'src/bookings/form.tsx', patch: patchOf('src/bookings/form.tsx', [' export function Notice({ next }) {', '-  return <p>Taken</p>;', '+  return <p>Taken. The next free slot is {next}.</p>;', ' }']) },
  ],
  shop: [{ path: 'src/calendar.ts', patch: patchOf('src/calendar.ts', [' export const days = (b) =>', '-  [b.day];', '+  b.night ? [b.day, nextDay(b.day)] : [b.day];']) }],
};
/** The same with more files than a sheet holds, so the change has a page of its own; the first is long enough to scroll. */
const CHANGED_MANY = {
  ...CHANGED,
  kit: [
    ...CHANGED.kit,
    { path: 'src/bookings/nights.ts', patch: ['diff --git a/src/bookings/nights.ts b/src/bookings/nights.ts', 'new file mode 100644', '--- /dev/null', '+++ b/src/bookings/nights.ts', '@@ -0,0 +1,60 @@', ...Array.from({ length: 60 }, (_, line) => `+export const night${line + 1} = (booking) => crossesMidnight(booking.start, booking.end) && booking.nights >= ${line + 1};`), ''].join('\n') },
    { path: 'src/bookings/legacy/old-clash-check.ts', patch: ['diff --git a/src/bookings/legacy/old-clash-check.ts b/src/bookings/legacy/old-clash-check.ts', 'deleted file mode 100644', '--- a/src/bookings/legacy/old-clash-check.ts', '+++ /dev/null', '@@ -1,2 +0,0 @@', '-export const clash = (one, other) =>', '-  one.day === other.day;', ''].join('\n') },
    ...Array.from({ length: 12 }, (_, at) => ({ path: `test/bookings/case-${at + 1}.test.ts`, patch: patchOf(`test/bookings/case-${at + 1}.test.ts`, [' test("a clash", () => {', '-  expect(clash).toBe(false);', '+  expect(clash).toBe(true);', ' });']) })),
  ],
};
/** A note on a line this gallery's plain diff does not draw, so it stands over the file, as one whose line is gone. */
const KEPT_NOTE = { id: 'note-1', repo: 'kit', path: 'src/bookings/nights.ts', side: 'new', line: 5, code: 'gone', text: 'Take the number of nights from the booking.' };
/** A note on a file that left the change since: no file holds it, so it stands over the list. */
const LOST_NOTE = { ...KEPT_NOTE, id: 'note-2', path: 'src/bookings/rooms.ts', text: 'Keep the room free for an hour.' };
const CHANGE_MARKS = /\/rpc\/change_(state|read|note|unnote)$/;
/** The lines a note is left on, by the names bb's viewer gives them, each with where the note must then say it is. */
const NOTED = [
  { type: 'change-addition', side: 'new', line: 9, says: 'line 9' },
  { type: 'change-deletion', side: 'old', line: 9, says: 'removed line 9' },
  { type: 'context', side: 'new', line: 8, says: 'line 8' },
];
const DIFF_READS = /\/rpc\/(task_repos|repo_changes|file_sides)$/;
const withDiff = (page, changed = CHANGED, missing = null) => page.route(DIFF_READS, (route) => {
  const { path: repo } = route.request().postDataJSON();
  // The fixture draws no line around a change, so either side of a file is any text.
  if (route.request().url().endsWith('file_sides')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { was: '', now: '' } }) });
  const result = route.request().url().endsWith('task_repos') ? Object.keys(changed).map((name) => ({ name, path: `/code/${name}`, base: 'main', missing })) : { branch: 'fix/SHOP-52-double-bookings', link: null, files: changed[repo.split('/').at(-1)] };
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result }) });
});
/**
 * The page of a change too large for the sheet: the report's row opens it, a file opens alone with the next one a press
 * away, and the way back finds the list and the report where the reader left them.
 */
async function shootChange(page, kind, name, id, opens) {
  const at = `${kind}/${name}--page-change`;
  const changed = structuredClone(CHANGED_MANY);
  await withDiff(page, changed);
  // One file was read before, and another before its change was another; what this walk reads stays in it, as the phone and the laptop walk at once.
  const nights = CHANGED_MANY.kit.find((file) => file.path.endsWith('nights.ts'));
  const read = { [`kit/${nights.path}`]: patchMark(nights.patch), 'kit/src/bookings/slots.ts': 'older' };
  let notes = [KEPT_NOTE, LOST_NOTE];
  await page.route(CHANGE_MARKS, (route) => {
    const { repo, path, mark, note, id: gone } = route.request().postDataJSON();
    if (path) read[`${repo}/${path}`] = mark;
    if (note) notes = [...notes, { ...note, id: `kept-${notes.length}` }];
    if (gone) notes = notes.filter((each) => each.id !== gone);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: path || note || gone ? null : { read, notes } }) });
  });
  /** What the server signals once it wrote: the page then reads the notes again. */
  const written = async () => { await page.evaluate((threadId) => window.signal('change-changed', { threadId }), id); await drawn(page); };
  await show(page, 'page', 'task', id);
  await drawn(page);
  if (opens) await pressRow(page, kind, name, `[data-opens="${opens}"]`);
  const row = page.locator(`${SHOWN_VIEW} [data-sheet] button`).filter({ hasText: /^The change/ });
  if (!(await row.waitFor({ timeout: DRAW_MS }).then(() => true, () => false))) { await fail(page, `no capture: ${at}: the report has no row for its change`); return; }
  await row.scrollIntoViewIfNeeded();
  const scrolled = () => page.evaluate((view) => ({ report: document.querySelector(`${view} [data-sheet-body]`)?.scrollTop, list: document.querySelector('[data-sheet="change"] [data-sheet-body]')?.scrollTop }), SHOWN_VIEW);
  const report = (await scrolled()).report;
  await row.click(); await drawn(page);
  await shoot(page, kind, 'task', name, 'page-change');
  const group = (title) => page.locator('[data-sheet="change"] [data-fold-row]').filter({ hasText: title });
  for (const [title, says] of [['A night counts on both days', '1 of 1 read'], ['The old check goes away', '1 file'], ['Tests', '12 files'], ['Small edits', '2 files']]) {
    const words = await group(title).innerText().catch(() => 'nothing');
    if (!words.includes(says)) await fail(page, `${at}: the group ${title} does not say ${says}, but ${words}`);
  }
  for (const title of ['A night counts on both days', 'Tests']) if ((await group(title).getAttribute('aria-expanded')) === 'false') await group(title).click();
  await drawn(page);
  await shoot(page, kind, 'task', name, 'page-change-chapter');
  const lost = page.locator('[data-sheet="change"]').getByText('Keep the room free for an hour.');
  if (!(await lost.isVisible())) await fail(page, `${at}: a note whose file left the change is not in view`);
  else { await page.locator('[data-sheet="change"]').getByRole('button', { name: 'Remove' }).click(); await written(); }
  if (await lost.count()) await fail(page, `${at}: a note whose file left the change cannot be removed`);
  // A search and its end leave the open groups open.
  const find = page.getByPlaceholder('Find a file');
  await find.fill('slots'); await drawn(page); await find.fill(''); await drawn(page);
  if ((await group('Tests').getAttribute('aria-expanded')) !== 'true') await fail(page, `${at}: a search shut the group the reader opened`);
  if (!(await page.getByRole('button', { name: /^Send 1 note to Claude/ }).isVisible())) await fail(page, `${at}: a note is kept, and no press sends it`);
  const files = page.locator('[data-change-row]');
  const pick = files.filter({ hasText: 'case-9.test.ts' });
  await pick.scrollIntoViewIfNeeded();
  const list = (await scrolled()).list;
  await pick.click(); await drawn(page);
  const shown = () => page.locator('[data-change-file]').getAttribute('data-change-file');
  if (!(await shown()).endsWith('case-9.test.ts')) await fail(page, `${at}: the pressed file is not the one shown: ${await shown()}`);
  if (!Object.keys(read).some((key) => key.endsWith('case-9.test.ts'))) await fail(page, `${at}: the file the press opened is not marked as read`);
  await page.getByRole('navigation', { name: 'Files' }).getByRole('button').last().click(); await drawn(page);
  if (!(await shown()).endsWith('case-10.test.ts')) await fail(page, `${at}: the next file is not shown: ${await shown()}`);
  await page.evaluate((path) => window.route(path), `${id}/change/kit/src/bookings/nights.ts`); await drawn(page);
  if (!(await page.locator('[data-line-note]').innerText().catch(() => '')).includes('Your note on line 5')) await fail(page, `${at}: a note whose line is not drawn does not stand over its file`);
  await shoot(page, kind, 'task', name, 'page-change-file');
  // The row at the top of a phone's page shuts the file and leaves the change.
  const close = page.getByRole('button', { name: 'Close the file' }).or(page.getByRole('navigation', { name: 'Back' }).getByRole('button', { name: 'The change' }));
  if (await close.isVisible()) {
    await close.click(); await drawn(page);
    const listAfter = (await scrolled()).list;
    if (Math.abs(listAfter - list) > 1) await fail(page, `${at}: the list stood at ${list} px and comes back at ${listAfter}`);
  } else {
    // Beside the file, the list moves to the row of the one that is open.
    const inView = await page.locator('[data-change-row][aria-current]').evaluate((row) => {
      const [at, box] = [row, row.closest('[data-sheet-body]')].map((each) => each.getBoundingClientRect());
      return at.top >= box.top - 1 && at.bottom <= box.bottom + 1;
    });
    if (!inView) await fail(page, `${at}: the row of the open file is out of view in the list beside it`);
  }
  await page.getByRole('button', { name: 'Back to the task' }).click(); await drawn(page);
  const back = (await scrolled()).report;
  if (Math.abs(back - report) > 1) await fail(page, `${at}: the report stood at ${report} px and comes back at ${back}`);
  await noteLines(page, kind, name, id, { at, changed, notes: () => notes, written });
  await page.unroute(CHANGE_MARKS);
  await page.unroute(DIFF_READS);
}

/**
 * The notes on the lines of a file, drawn by the library of bb's viewer: a press on an added, a removed and an unchanged
 * line takes a note, which then stands under its line; one half written is kept while another line is pressed; and once
 * a line's text is another, its note stands over the file.
 */
async function noteLines(page, kind, name, id, { at, changed, notes, written }) {
  const file = changed.kit.find((each) => each.path.endsWith('slots.ts'));
  const open = async (path) => { await page.evaluate((to) => window.route(to), `${id}/change/kit/${path}`); await drawn(page); };
  await page.evaluate(() => { window.linedDiffs = true; });
  await open(file.path);
  const lineOf = ({ type }) => page.locator(`[data-change-lines] [data-line][data-line-type="${type}"]`).first();
  const field = page.getByRole('textbox', { name: 'Your note' });
  if (!(await lineOf(NOTED[0]).waitFor({ timeout: DRAW_MS }).then(() => true, () => false))) { await fail(page, `${at}: the lined viewer draws no line of ${file.path}`); await page.evaluate(() => { window.linedDiffs = false; }); return; }
  await lineOf(NOTED[0]).click(); await field.fill('Half a tho');
  await lineOf(NOTED[1]).click();
  if (await field.inputValue()) await fail(page, `${at}: the words of one line's note stand on another's`);
  await lineOf(NOTED[0]).click();
  if ((await field.inputValue()) !== 'Half a tho') await fail(page, `${at}: a note half written is lost once another line is pressed`);
  for (const line of NOTED) {
    const text = `On ${line.says}.`;
    await lineOf(line).click(); await field.fill(text);
    if (line === NOTED[0]) await shoot(page, kind, 'task', name, 'page-change-note-typed');
    await page.getByRole('button', { name: 'Keep the note' }).click(); await field.waitFor({ state: 'detached' }); await written();
    const kept = notes().find((each) => each.text === text);
    if (kept?.side !== line.side || kept?.line !== line.line) await fail(page, `${at}: the note on ${line.says} is kept as ${kept?.side} ${kept?.line}`);
    const [under, card] = await Promise.all([lineOf(line).boundingBox(), page.locator('[data-line-note]').filter({ hasText: text }).boundingBox()]);
    if (!under || !card || Math.abs(under.y + under.height - card.y) > 1) await fail(page, `${at}: the note on ${line.says} stands at ${card?.y} px, and its line ends at ${under && under.y + under.height}`);
  }
  await shoot(page, kind, 'task', name, 'page-change-notes');
  file.patch = file.patch.replace('crossesMidnight(start, end)', 'overnight(start, end)');
  await show(page, 'page', 'task', `${id}/change/kit/${file.path}`); await drawn(page);
  await lineOf(NOTED[0]).waitFor({ timeout: DRAW_MS }).catch(() => fail(page, `${at}: the changed file draws no line`));
  await drawn(page);
  const over = await page.locator('[data-line-note]').filter({ hasText: 'On line 9.' }).innerText().catch(() => 'nothing');
  if (!over.includes('Your note on line 9')) await fail(page, `${at}: the note of a line that is another now does not stand over the file, but says ${over}`);
  await page.evaluate(() => { window.linedDiffs = false; });
}

/** Pictures each part behind a task's sheet open, alone, its title at the top of the sheet: closed, no one sees how it opens. */
async function shootParts(page, kind, name) {
  const at = `${kind}/${name}--page-part`;
  const parts = page.locator(`${SHOWN_VIEW} [data-sheet] button[data-fold-row]:not([data-fold-body] *)`);
  const many = await parts.count();
  let shot = 0;
  // A file of the diff draws its lines as bb's viewer does, so what stands around them is what the reader sees.
  await page.evaluate(() => { window.linedDiffs = true; });
  const measured = async (part, where, leave) => { for (const wrong of await measureFold(part, leave)) await fail(page, `fold: ${where}: ${wrong}`); };
  for (let i = 0; i < many; i++) {
    const part = parts.nth(i);
    if ((await part.getAttribute('aria-expanded')) === 'true') continue;
    const where = `${at}-${++shot}`;
    await part.evaluate((el) => { const body = el.closest('[data-sheet-body]'); body.scrollTop += el.getBoundingClientRect().top - body.getBoundingClientRect().top - 60; });
    await measured(part, where, false);
    await part.click();
    await drawn(page);
    await shoot(page, kind, 'task', name, `page-part-${shot}`);
    // However many conditions decide them, the cases say what happens first, against what happened before.
    const cases = part.locator('xpath=following-sibling::*').locator('section').filter({ has: page.getByRole('heading', { name: 'The cases', exact: true }) });
    if ((await cases.count()) && !(await cases.last().locator('[data-against]').count())) await fail(page, `${where}: the cases do not say their outcomes first`);
    // Read on, its row out of view: what the user sees while they are inside it. Its title pins a frame after the scroll.
    const rowTop = await part.evaluate((el) => { const body = el.closest('[data-sheet-body]'), from = body.scrollTop; body.scrollTop += el.getBoundingClientRect().bottom - body.getBoundingClientRect().top + 40; return from; });
    if (await part.evaluate((el) => el.getBoundingClientRect().bottom < el.closest('[data-sheet-body]').getBoundingClientRect().top)) { await still(page); await shoot(page, kind, 'task', name, `page-part-${shot}-read`); }
    await part.evaluate((el, top) => { el.closest('[data-sheet-body]').scrollTop = top; }, rowTop);
    // The first thing that folds inside it, open too: a file of the diff, what a command printed, a table. None folds in that.
    const inside = part.locator('xpath=following-sibling::*').locator('button[data-fold-row]');
    if (await inside.count()) {
      await measured(inside.first(), `${where}-in`, true);
      await drawn(page);
      await shoot(page, kind, 'task', name, `page-part-${shot}-in`);
      if (await inside.first().locator('xpath=following-sibling::*').locator('button[data-fold-row]').count()) await fail(page, `${where}: a fold stands in a fold of a fold`);
    }
    await part.click();
  }
  if (shot === 0) await fail(page, `no capture: ${at}: no part to open`);
  await page.evaluate(() => { window.linedDiffs = false; });
}

/** The small rows pressed on the task's page for a capture: the seed, the row's words, the capture's tag, and what the sheet must then say. */
const SELECTS = [
  { seed: 'x-steps-40q', text: 'Test the loyalty staff screens', tag: 'step-done', words: ['The diff of its'] },
  { seed: 'x-steps-40q', text: 'Model the loyalty reports', tag: 'step-to-come', words: ['It is done when: '] },
  { seed: 'understanding', text: 'Cancel from the text', tag: 'answered', change: 'Nah' },
];
/** The seed whose steps fold, whose fold rows are pressed on the task's page. */
const FOLD_SEED = 'x-steps-40q';
/** The seed whose page is drawn with bb's chat beside the sheet, or alone on a phone. */
const CHAT_SEED = 'built';
/** The seeds that hold one mockup of each way a page takes its size (seed/extreme.py). */
const PAGES_SEEDS = ['x-answer-pages', 'x-answer-turns', 'x-answer-loads'];
/** The width the anchor check runs at: a row's item is the same at every width. */
const ANCHOR_KIND = 'desktop';
/** How long a pressed row's sheet or item has to show: a render takes tens of milliseconds. */
const ANCHOR_WAIT_MS = 2000;
/** The seeds whose stage row the task's page presses, by surface. */
const PAGE_ROWS = {
  built: ['built', 'x-built-answer', 'x-built-back', 'x-built-crunch', 'x-chief-kept', 'real-gift-card-balance'],
  intent: ['built'],
  // Land through a pull request, and a landing on main in each of its states.
  land: ['waiting-review', 'x-land-rest', 'x-land-queued', 'x-land-rebasing', 'x-land-conflict', 'x-landing', 'x-land-check-failed', 'x-land-ff', 'x-land-landed', 'land-stopped', 'x-land-held'],
};
/** Where a press that leaves the task's page ends, once the plugin had its turn in the screen it opened: a thread view's address, or a task page's subPath. */
async function landed(page) {
  await page.waitForFunction(() => Boolean(window.landed), null, { timeout: DRAW_MS });
  await still(page);
  return page.evaluate(() => window.landed);
}
/** What a sheet heads the rows of what runs with: a stage at work, that waits, paused, put off or a swarm's. */
const NOW_HEAD = 'In this step';
/** What those rows, and the lines over them, must say besides. */
const NOW_WORDS = {
  'x-runs-one': ['Merged. Step 2 of 2', 'Read the nightly run after the merge', 'Claude waits for this command'],
  'x-runs-beside': ["Claude's latest thought", "I'm checking whether both printers", 'Runs a command', 'This command runs meanwhile'],
  'x-runs-paused': ['This command still runs'],
  'x-runs-put-off': ['Put off by you', 'This command still runs'],
  'x-runs-waits': ['This command still runs'],
  'x-runs-held': ['comes first, and it needs you', 'This command still runs'],
  'x-runs-many': ['receipts into the test shop', 'npm run test:changed', 'Claude waits for this helper'],
  'x-runs-file': ['ticket-with-its-bay-over-the-time.png', 'This command runs meanwhile'],
  swarm: ['Claude waits for this helper'],
};
/** What the sheet must not say, as its rows say it. */
const NOW_NEVER = { 'x-runs-one': [': a command runs'] };
/** The press beside a line Claude said that opens its message in the chat (app/WholeMessage.tsx). */
const WHOLE_MESSAGE = 'The whole message';
/** Labels no task page draws: a section, or a closed fold, for what the task was started on. */
const ASK_LABELS = ['What was asked', 'Your words', "The chief's ask"];
/** The stage a task's page opens on when something waits on the user in it (read/page.ts, pageAsks): one seed per stage. */
const PAGE_OPENS = { understanding: 'intent', 'heavy-plan': 'build', built: 'built', answer: 'answer', pulls: 'land', message: 'message' };

/**
 * What a task's page says it is for (app/ListTab.tsx), and the words it was started on, which its page never shows. One
 * seed per case: the chief's summary with the user's words, on its own, over an intent asked again; the intent in force,
 * with a summary and on a task older than summaries; and the brief of a task the user started.
 */
const TASK_LISTS = {
  mechanic: { head: 'The sync ticket moves to Blocked', never: ['Passe SHOP-73 en Blocked', 'waits on their production API key'] },
  'setup-failed': { head: 'When staff close a bay, its bookings move', never: ['3 customers came to a closed bay'] },
  'interview-preparing': { head: 'and when the plan ends.', never: ['Il manque la date', 'Ask the user what'] },
  paused: { head: 'Expired coupon codes no longer show', never: ['The nightly coupon job'] },
  'your-step': { head: "Last year's bookings show in the history", never: ["Quand un client de l'an dernier", 'tell them the columns you need'] },
  'interview-briefed': { head: "The email receipt shows the bakes left on the customer's plan", never: ['Customers ask how many bakes they have left'] },
};
/** What the sheet of each pressed stage must say. */
const PAGE_WORDS = {
  'built/built': ['with 1 of 3 requirements not met', 'What came out', 'What you asked for', 'Still open', 'Differs from the plan', 'Left for after the merge', 'Could come later', 'Every check that ran'],
  'built/x-built-answer': ['1,640 (11% less)', 'Before: 1,852', 'Still open', 'The whole document'],
  'built/x-built-back': ['Drawn on both days', 'Changed since you read it', 'The same as before'],
  'built/x-built-crunch': ['Still open', 'Crunch mode: no check ran'],
  'built/x-chief-kept': ['Decided for you', 'Decide it myself'],
  'built/real-gift-card-balance': ['What you asked for'],
  'intent/built': ['It is done when', 'What was seen'],
  'land/x-land-rebasing': ['How far it got', 'Rebase on main'],
  'land/x-landing': ['How far it got', 'Run the whole check'],
  'land/x-land-landed': ['on main'],
  'land/land-stopped': ['Not merged', 'Let Claude fix it', 'Try again as it is'],
  'land/waiting-review': ['pull request'],
};
/** Why a session rests, as its page says it: with no reason given, where; with one, what it needs and why. Each has one press to go on, or to send what the user types. */
const RESTS = {
  unsaid: { rest: null, says: ['Rests on step 1, no reason given'] },
  reason: { rest: { on: 'user', needs: 'Your reaction to round two', why: 'Round two is on the page, and what you like decides round three.', by: 'session', at: Date.now() - 20 * 60_000, move: 'Go on with step 1' }, says: ['Your reaction to round two', 'what you like decides round three'] },
};
async function restsOn(kind) {
  const id = threadOf('x-message-sent');
  await Promise.all(Object.entries(RESTS).map(([name, { rest, says }]) => {
    const at = `${kind}/rests-${name}--task`;
    const route = async (ctx) => {
      await withSent(ctx, id, 'Go on with step 1', failures);
      if (rest) await withTask(ctx, id, (task) => ({ ...task, rest }), failures);
    };
    return scene(at, ['task'], () => withPage(kind, route, async (page) => {
      await show(page, 'page', 'task', id);
      await shoot(page, kind, 'task', `rests-${name}`, 'page');
      const said = await sheetText(page);
      for (const words of says) if (!said.includes(words)) await fail(page, `${at}: does not say "${words}"`);
      const press = page.locator('[data-sheet] [data-sheet-bar] button');
      if ((await press.innerText()) !== 'Go on') await fail(page, `${at}: offers no "Go on"`);
      await page.locator('[data-sheet] textarea').fill('Leave the website out.');
      if ((await press.innerText()) !== 'Send it to Claude') await fail(page, `${at}: does not send what is typed`);
      await shoot(page, kind, 'task', `rests-${name}`, 'page-typed');
    }));
  }));
}

/** What nobody is on, as a task's page shows it: the pull request of the waiting-review seed, changed so that nobody moves it, and what the sheet must say and offer. */
const NOBODY = {
  blocked: { pull: { review: 'approved', blocked: true }, says: 'GitHub blocks the merge', offers: 'Open shop #131 on GitHub' },
  unasked: { pull: { state: 'draft', review: 'none' }, says: 'Nobody is asked to review it', offers: 'Open shop #131 on GitHub' },
  closed: { pull: { state: 'closed' }, says: 'shop #131 was closed, not merged', offers: 'Propose it again' },
};
async function nobodyOn(kind) {
  const id = threadOf('waiting-review');
  await Promise.all(Object.entries(NOBODY).map(([name, { pull, says, offers }]) => scene(`${kind}/nobody-${name}--task`, ['task'], () => withPage(kind, (ctx) => withTask(ctx, id, (task) => ({ ...task, opened: [{ ...task.opened[0], ...pull }] }), failures), async (page) => {
    await show(page, 'page', 'task', id);
    await shoot(page, kind, 'task', `nobody-${name}`, 'page');
    const said = await sheetText(page);
    for (const words of [says, offers]) if (!said.includes(words)) await fail(page, `${kind}/nobody-${name}--task: does not say "${words}"`);
  }))));
}

/** A report the chief brought to the user under Automatic while its session still works: the page asks it, as the list does. */
async function broughtAtWork(kind) {
  const seed = 'x-built-back';
  if (!(seed in host.seeds)) return;
  const id = threadOf(seed);
  const item = `built:${host.seeds[seed].task.built.version}`;
  const hands = { chief: CHIEF, children: [id], working: [id], handed: { [id]: { item, state: 'told' } }, brought: [{ threadId: id, item, guess: null, why: 'It drops a page the intent asks for.', at: 1 }] };
  await scene(`${kind}/brought-at-work--task`, ['task'], () => withPage(kind, (ctx) => withHands(ctx, hands, failures), async (page) => {
    await show(page, 'page', 'task', id);
    await shoot(page, kind, 'task', 'brought-at-work', 'page');
    if (!(await sheetText(page)).includes('Accept')) await fail(page, `${kind}/brought-at-work--task: the report offers no Accept`);
  }));
}

/** A card of bb's own, answered on the sheet: an access a session asks for, and a question it asks in its chat. */
const CARDS = {
  access: {
    payload: { kind: 'approval', reason: 'The test needs the payment sandbox.', availableDecisions: ['allow_once', 'allow_for_session', 'deny'], subject: { kind: 'command', itemId: 'i', command: "curl -s https://sandbox.stripe.com/v1/refunds -d charge=ch_3Kx9 -d amount=2300", cwd: null, actions: [], sessionGrant: null } },
    says: ['Let Claude run this command?', 'curl -s https://sandbox.stripe.com'], press: 'Allow once', answers: { decision: 'allow_once', grantedPermissions: null },
  },
  question: {
    payload: { kind: 'user_question', questions: [{ id: 'q', prompt: 'Which tips does the checkout offer?', required: true, multiSelect: false, allowFreeText: true, options: [{ value: 'a', label: '10, 15 and 20 percent', description: 'What the ticket names.' }, { value: 'b', label: 'Two, five and ten dollars', description: 'Rounder on a small bill.' }] }] },
    says: ['Which tips does the checkout offer?', 'Answer it first'], pick: '10, 15 and 20 percent', press: 'Answer', answers: { kind: 'user_answer', answers: { q: { selected: ['a'] } } },
  },
  // Five questions on one card, where a plan holds three at most: names of one word and one that wraps, two to four
  // answers each, and the last answered in the user's own words.
  questions: {
    payload: { kind: 'user_question', questions: [
      { id: 'q', prompt: 'Which tips does the checkout offer?', required: true, multiSelect: false, allowFreeText: false, options: [{ value: 'a', label: '10, 15 and 20 percent', description: 'What the ticket names.' }, { value: 'b', label: 'Two, five and ten dollars', description: 'Rounder on a small bill.' }] },
      { id: 'r', prompt: 'When does the customer hear of a tip that failed to go through on their card after they left the shop?', required: false, multiSelect: false, allowFreeText: false, options: [{ value: 'a', label: 'At once', description: 'By email.' }, { value: 'b', label: 'Never', description: 'The shop keeps the loss.' }, { value: 'c', label: 'Only when the tip is more than ten dollars or the customer asked for a receipt that names it', description: 'A small one stays quiet.' }, { value: 'd', label: 'The next day', description: 'It joins the reminder.' }] },
      { id: 's', prompt: 'Does the receipt name it?', required: false, multiSelect: false, allowFreeText: false, options: [{ value: 'a', label: 'Yes', description: 'On a line of its own.' }, { value: 'b', label: 'No', description: 'In the total alone.' }] },
      { id: 'u', prompt: 'Where does it show?', required: false, multiSelect: false, allowFreeText: false, options: [{ value: 'a', label: 'The till', description: 'Staff see it.' }, { value: 'b', label: 'The phone app', description: 'The customer sees it.' }, { value: 'c', label: 'Both', description: 'Two screens change.' }] },
      { id: 'w', prompt: 'Who gets the tip?', required: false, multiSelect: false, allowFreeText: true, options: [{ value: 'a', label: 'The staff on shift', description: 'Shared at the end of the day.' }, { value: 'b', label: 'The shop', description: 'It adds to the till.' }] },
    ] },
    says: ['Claude asks 5 questions', 'Who gets the tip?'], pick: '10, 15 and 20 percent', press: 'Answer', answers: { kind: 'user_answer', answers: { q: { selected: ['a'] }, r: { selected: [] }, s: { selected: [] }, u: { selected: [] }, w: { selected: [] } } },
  },
};
async function cardScenes(kind) {
  const id = threadOf('working');
  await Promise.all(Object.entries(CARDS).map(([name, { payload, says, pick, press, answers }]) => scene(`${kind}/card-${name}--task`, ['task'], () => withPage(kind, (ctx) => withCard(ctx, id, payload), async (page) => {
    const at = `${kind}/card-${name}--task`;
    await show(page, 'page', 'task', id);
    await page.locator('[data-sheet]').getByText(says[0]).first().waitFor({ timeout: DRAW_MS }).catch(() => {});
    await shoot(page, kind, 'task', `card-${name}`, 'page');
    const said = await sheetText(page);
    for (const words of says) if (!said.includes(words)) await fail(page, `${at}: does not say "${words}"`);
    if (pick) await page.locator('[data-sheet] [role=radio]').filter({ hasText: pick }).click();
    await page.locator('[data-sheet-bar] button').filter({ hasText: press }).first().click();
    const given = await page.evaluate(() => window.cardAnswered?.resolution);
    if (JSON.stringify(given) !== JSON.stringify(answers)) await fail(page, `${at}: one press answers bb's card with ${JSON.stringify(given)}`);
  }))));
}

/** The mockup made to be always taller than its frame: it cannot be whole, and must stop growing. */
const FOLLOWS = 'follows';
/** The mockup that needs no more than its room once it loaded, though it needed more before. */
const SETTLES = 'settles';
/** How bb refuses what it must ask of the machine, while that machine sleeps or is off: HostConnectionLostApiError in bb 0.52.1's server. */
const MAC_AWAY = { code: 'host_unavailable', message: 'Host is not connected' };
/**
 * The reads that fail here. bb's server answers the last three with no machine, and they can still fail on the cause of
 * the others, so they fail with them. task_repos and the files of a mockup are refused beside them.
 */
const AWAY_READS = /\/rpc\/(answer_document|repo_changes|file_sides|storage_root|sessions_now|overview_get)$/;
/**
 * The sheets that hold several of those parts: what each must say did not load, and where the sheet stands when it is not its tab: a `row` of the task's page, or a `page`. `repos`: the
 * change is listed with no machine, as a landed task's is, and `missing` is why no repo of it can be read. `records`: the decisions fail too. `shuts`: the fold that holds the first part. */
const AWAY = [
  { seed: 'x-built-crunch', surface: 'built', parts: ['The document', 'The change'], shuts: 'The whole document' },
  { seed: 'x-built-answer', surface: 'built', parts: ['The document', 'The change'] },
  { seed: 'x-built-back', surface: 'built', parts: ['The pictures', 'The change'] },
  { seed: 'real-day-at-a-glance', surface: 'built', parts: ['The pictures', 'The change'], lines: ['Did not load: ', 'What was decided for you could not be read, for the same reason'], repos: true, records: true },
  { seed: 'landed', surface: 'built', parts: [], lines: ['What shop changed is not read, for the same reason'], repos: true, missing: 'The plugin did not record what it changed on main.' },
  { seed: 'x-answer-draft', surface: 'answer', parts: ['The mockup', 'The pictures and recordings', 'The document'] },
  { seed: 'working', surface: 'build', parts: ['The change'], lines: ['What Claude does now is not read'] },
  { seed: 'x-steps-40q', surface: 'build', row: 'Test the loyalty staff screens', parts: ['The changes in kit', 'The changes in shop'], repos: true },
  // Two parts of one read, each named.
  { seed: 'week', surface: 'overview', page: ['page', 'overview', 'week'], parts: ['The tasks of the week', 'The usage limits'] },
];

/**
 * Each sheet of AWAY with every fold open, while the machine gives no answer: the sheet says the cause once, names each
 * part that did not load, and each has its own press to read again. `lines` are those it reads again by itself, with no press.
 */
async function awayScenes(kind, surfaces) {
  await Promise.all(AWAY.filter(({ surface }) => surfaces.includes(surface)).map(({ seed, surface, parts, lines = [], row = null, page: on = null, repos = false, missing = null, records = false, shuts = null }) => {
    const at = `${kind}/${seed}${AWAY_NAME}--${surface}`;
    return scene(at, row ? [surface, 'task'] : [surface], () => withPage(kind, async (ctx) => {
      const refused = { contentType: 'application/json', body: JSON.stringify({ ok: false, error: MAC_AWAY }), status: 502 };
      if (repos) await withDiff(ctx, CHANGED, missing);
      if (!missing) await ctx.route(AWAY_READS, (route) => route.fulfill(refused));
      if (records) await ctx.route(/\/rpc\/records_all$/, (route) => route.fulfill(refused));
      if (!repos) await ctx.route(/\/rpc\/task_repos$/, (route) => route.fulfill(refused));
      await ctx.route(/\/thread-storage\/files\//, (route) => route.fulfill({ ...refused, body: JSON.stringify(MAC_AWAY) }));
    }, async (page) => {
      await show(page, ...(on ?? [...(row ? ['page', 'task'] : ['tab', PANES[surface]]), threadOf(seed)]));
      await drawn(page);
      if (row && !(await pressRow(page, kind, seed, '[data-row]', row))) return fail(page, `no capture: ${at}: no row ${row}`);
      await shoot(page, kind, surface, `${seed}${AWAY_NAME}`);
      await shootFull(page, kind, surface, `${seed}${AWAY_NAME}`);
      const cause = missing ?? MAC_AWAY.message;
      /** What the sheet shows, once the reason stands in it once and no part before it points at it. */
      const saidOnce = async (when = '') => {
        const text = await page.evaluate((plugin) => document.querySelector(`${plugin} [data-sheet]`)?.innerText ?? '', PLUGIN);
        const [first, ...rest] = text.split(cause);
        if (rest.length !== 1) await fail(page, `away: ${at}${when} says "${cause}" ${rest.length} times, not once`);
        if (first.includes('for the same reason')) await fail(page, `away: ${at}${when} points at a reason that stands under it`);
        return text;
      };
      const text = await saidOnce();
      const unnamed = parts.filter((part) => !text.includes(`${part} did not load`)).concat(lines.filter((line) => !text.includes(line)));
      if (unnamed.length) await fail(page, `away: ${at} does not say that these did not load: ${unnamed.join(', ')}`);
      const presses = await page.locator(`${PLUGIN} [data-sheet]`).first().getByRole('button', { name: 'Read again' }).count();
      if (presses !== parts.length) await fail(page, `away: ${at} has ${presses} presses to read again, for ${parts.length} parts`);
      if (!shuts) return;
      await page.locator(`${PLUGIN} [data-fold-row]`).filter({ hasText: shuts }).first().click();
      await still(page);
      await saidOnce(', with its first part folded away,');
    }));
  }));
}

/** How long a mockup must keep its height to count as one that stopped: past the wait its frame gives it (app/ui/drawn-page.ts, STILL_AFTER_MS). */
const STOPS_MS = 1200;

/** Each mockup of the seeds as pressed, then after the phone turned to its side and back, and one with a press in it once open and once shut. */
async function drawnPages(kind) {
  await Promise.all(PAGES_SEEDS.map((seed) => scene(`${kind}/${seed}-each--answer`, ['answer'], () => withPage(kind, null, async (page) => {
    await show(page, 'tab', PANES.answer, threadOf(seed));
    await drawn(page);
    const names = await page.getByRole('radiogroup', { name: 'Mockups' }).getByRole('radio').allInnerTexts();
    if (names.length === 0) await fail(page, `${kind}/${seed}-each--answer: the answer offers no mockup`);
    const height = () => page.locator('[data-drawing]').evaluate((el) => el.getBoundingClientRect().height);
    for (const name of names) {
      await page.getByRole('radio', { name, exact: true }).click();
      if (name === FOLLOWS) {
        await page.waitForTimeout(STOPS_MS);
        const stopped = await height();
        await page.waitForTimeout(STOPS_MS);
        if ((await height()) !== stopped) await fail(page, `drawing: ${name} grows for ever (${kind}/drawn-${name}--answer)`);
        continue;
      }
      if (name === SETTLES) {
        await page.waitForTimeout(STOPS_MS);
        if (await page.locator('[data-drawing] iframe').evaluate((el) => el.style.transform !== '')) await fail(page, `drawing: ${name} stays drawn smaller than it needs (${kind}/drawn-${name}--answer)`);
      }
      await shoot(page, kind, 'answer', `drawn-${name}`);
      const more = page.frameLocator('[data-drawing] iframe').getByRole('button');
      if (await more.count()) {
        // What comes late in the page is there before it is measured.
        await page.waitForTimeout(SOON_MS);
        const before = await height();
        for (const as of ['open', 'shut']) { await more.click(); await page.waitForTimeout(SOON_MS); await shoot(page, kind, 'answer', `drawn-${name}`, as); }
        if ((await height()) !== before) await fail(page, `drawing: ${name} is ${await height()} px tall once shut again, not ${before} (${kind}/drawn-${name}--answer)`);
      }
      if (!VIEWPORTS[kind].isMobile) continue;
      await shootSideways(page, kind, 'answer', `drawn-${name}`);
      await page.setViewportSize(VIEWPORTS[kind].viewport);
      await shoot(page, kind, 'answer', `drawn-${name}`, 'turned-back');
    }
  }))));
}

/** A card another plugin draws has no answer on the sheet: its one press ends in the task's chat, on the task's page. */
const CHAT_CARD = { kind: 'plugin', title: 'Pick the colours of the receipt' };
async function chatCard(kind) {
  const id = threadOf('working');
  const at = `${kind}/card-chat--task`;
  await scene(at, ['task'], () => withPage(kind, (ctx) => withCard(ctx, id, CHAT_CARD), async (page) => {
    await show(page, 'page', 'task', id);
    await page.locator('[data-sheet]').getByText(CHAT_CARD.title).first().waitFor({ timeout: DRAW_MS });
    await shoot(page, kind, 'task', 'card-chat', 'page');
    await page.locator('[data-sheet-bar] button').filter({ hasText: 'Open the chat' }).click();
    const ends = await landed(page);
    if (ends !== `${id}/chat`) await fail(page, `${at}: "Open the chat" ends on ${ends}, not on the chat of the task's page`);
  }));
}

/** Where bb's thread view of a task ends: on its page, unless bb's search opened it at a message, which its router keeps with the history entry. */
async function threadViews(kind) {
  const id = threadOf('working');
  const at = `${kind}/thread-view--task`;
  await scene(at, ['task'], () => withPage(kind, null, async (page) => {
    for (const [state, end] of [[null, id], [{ usr: { searchMessageSeq: 5, searchThreadId: id } }, `/threads/${id}`]]) {
      await show(page, 'page', 'task', id);
      await still(page);
      await page.evaluate(([threadId, given]) => window.threadView(threadId, undefined, given), [id, state]);
      const ends = await landed(page);
      if (ends !== end) await fail(page, `${at}: a thread view opened ${state ? 'by a search' : 'at no message'} ends on ${ends}, not on ${end}`);
    }
  }));
}

/** Where a show's end brings the user: to the chat it was pressed in, and nowhere when bb still shows that chat. */
async function showReturns(kind) {
  const id = threadOf('working');
  const at = `${kind}/show-returns--task`;
  const answers = { show_start: { showId: 'gallery' }, show_wait: { result: { status: 'sent', durationMs: 1, frames: [] } }, show_send: null };
  const route = (ctx) => Promise.all(Object.entries(answers).map(([name, result]) => ctx.route(new RegExp(`${RPC}${name}`), (each) => each.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, result }) }))));
  await scene(at, ['task'], () => withPage(kind, route, async (page) => {
    for (const { pressed, over, end } of [{ pressed: id, over: null, end: `${id}/chat` }, { pressed: id, over: id, end: `${id}/chat` }, { pressed: id, over: `${id}/chat`, end: null }, { pressed: CHIEF, over: null, end: `/threads/${CHIEF}` }]) {
      await show(page, 'page', 'task', id);
      await still(page);
      const sent = page.waitForRequest(new RegExp(`${RPC}show_send`), { timeout: DRAW_MS });
      await page.evaluate(([threadId, subPath]) => window.showOver(threadId, subPath), [pressed, over]);
      await sent;
      // The way back opens before the show is sent.
      const ends = end ? await landed(page) : (await still(page), await page.evaluate(() => window.landed));
      if (ends !== end) await fail(page, `${at}: a show pressed in ${pressed} that ends over ${over ?? 'another page'} ends on ${ends}, not on ${end}`);
    }
  }));
}

/** The sheets whose answers are picked one by one: a plan's three questions, one question alone, the interview's, and a card's five. */
const PICKED = ['x-plan-medium', 'question', 'interview', 'card'];
/** A pick moves nothing: each question's first, middle and last answer is picked, and every heading, box and name stays where it was. */
async function pickScenes(kind) {
  await Promise.all(PICKED.map((seed) => scene(`${kind}/picks-${seed}--task`, ['task'], () => {
    const id = threadOf(seed === 'card' ? 'working' : seed);
    return withPage(kind, seed === 'card' ? (ctx) => withCard(ctx, id, CARDS.questions.payload) : null, async (page) => {
      await show(page, 'page', 'task', id);
      const groups = page.locator('[data-sheet] [data-question] [role=radiogroup]');
      await groups.first().waitFor({ timeout: DRAW_MS });
      const places = () => page.evaluate(() => { const from = document.querySelector('[data-sheet] h3').getBoundingClientRect().top; return [...document.querySelectorAll('[data-question] :is(h4, [role=radio], [data-name])')].map((el) => { const box = el.getBoundingClientRect(); return `${Math.round(box.top - from)} ${Math.round(box.height)}`; }).join(); });
      const before = await places();
      for (const which of ['first', 'middle', 'last']) {
        for (let index = 0; index < await groups.count(); index++) {
          const options = groups.nth(index).locator('[role=radio]');
          const last = (await options.count()) - 1;
          await options.nth(which === 'first' ? 0 : which === 'last' ? last : Math.floor(last / 2)).click();
        }
        if (await places() !== before) await fail(page, `${kind}/picks-${seed}--task: a pick of the ${which} answer moves a row`);
        await shoot(page, kind, 'task', `picks-${seed}-${which}`, 'page');
      }
    });
  })));
}

/** The widths the task's page is drawn at: the desk and the phone. */
const PAGE_KINDS = ['desktop', 'phone'];
/** The widths whose task page was captured with a word typed in the box that tells Claude. */
const toldAt = new Set();

/** A context of the kind, its reads answered as `route` sets, with one page ready; closed once `draw` ends. */
async function withPage(kind, route, draw) {
  const ctx = await context(kind);
  if (route) await route(ctx);
  try {
    const page = await newPage(ctx);
    await pictured(page, () => draw(page));
  } finally {
    await ctx.unrouteAll({ behavior: 'ignoreErrors' });
    await ctx.close();
  }
}

/** Shows a surface whose list read the stub holds: the capture waits until that read is asked. */
async function showHeld(page, kind, id, threadId, read) {
  const asked = page.waitForRequest(new RegExp(`rpc/${read}`), { timeout: DRAW_MS }).catch(() => null);
  await show(page, kind, id, threadId);
  await asked;
}

/** What the chief wrote as a line's decision that is no question of its task, and as its id that is no task. */
const WRONG_DECISIONS = ['built:1', 'approve', 'not an id!'];
const NO_TASKS = ['thr_notask', 'not a thread'];

/** A wrong line of the chief's message draws the task, or one plain sentence where there is none, never the line's own words. */
async function wrongLines(page, kind) {
  const frame = page.locator('#frame');
  const plain = await frame.getByText('The chief named a task here that Visor cannot find.', { exact: true }).count();
  if (plain !== NO_TASKS.length) await fail(page, `a line with no task: ${kind}/message--chief: ${plain} of ${NO_TASKS.length} draw the plain sentence`);
  const drawn = (await frame.innerText()).split('Lines whose decision is no question of the task:')[1]?.split('References that draw no task:')[0] ?? '';
  const open = Object.keys(host.seeds).find((name) => !host.seeds[name].archive);
  const cards = drawn.split(host.seeds[open].title).length - 1;
  if (cards !== WRONG_DECISIONS.length || WRONG_DECISIONS.some((words) => drawn.includes(words))) await fail(page, `a wrong decision: ${kind}/message--chief: ${cards} of ${WRONG_DECISIONS.length} draw their task's card alone`);
}

/**
 * The chief's message with the status lines bb draws in it: ::on-you, a ::task line for each open seed and one closed
 * seed, one with the question it answered, one for each decision that is no question of its task (it still draws the
 * task), and references that draw no task (a thread with no task, text that is no thread). Prose paragraphs sit between them as bb draws them (a p with mb-2 last:mb-0,
 * the directives in a paragraph's place with no spacing of their own), and the task lines run back to back.
 */
function chiefMessage() {
  const open = Object.keys(host.seeds).filter((name) => !host.seeds[name].archive);
  const closed = Object.keys(host.seeds).filter((name) => host.seeds[name].archive).slice(0, 1);
  const asked = open.find((name) => (host.seeds[name].task.decisions ?? []).some((each) => each.status === 'answered'));
  const answered = asked ? host.seeds[asked].task.decisions.find((each) => each.status === 'answered') : null;
  return [
    { prose: 'Here is what waits on you.' },
    { id: 'on-you', attributes: {} },
    { prose: 'The tasks that moved since your last look:' },
    ...[...open, ...closed].map((name) => ({ id: 'task', attributes: { id: THREADS[name] } })),
    { prose: 'One question you answered earlier:' },
    ...(answered ? [{ id: 'task', attributes: { id: THREADS[asked], decision: answered.id } }] : []),
    { prose: 'Lines whose decision is no question of the task:' },
    ...WRONG_DECISIONS.map((decision) => ({ id: 'task', attributes: { id: THREADS[open[0]], decision } })),
    { prose: 'References that draw no task:' },
    ...NO_TASKS.map((id) => ({ id: 'task', attributes: { id } })),
    { prose: 'That is all.' },
  ];
}

/** The chief's own cards in its message, one in each state, then one it no longer keeps. */
const askMessage = () => [
  { prose: 'The label printer waits on Epson, so I hold the bay picker. One question:' },
  ...CHIEF_ASKS.map(({ id }) => ({ id: 'ask', attributes: { id } })),
  { id: 'ask', attributes: { id: 'gone' } },
  { prose: 'A press on a card reaches me at once.' },
];

/** The decisions the user typed, as the chief's message draws each: not pressed yet, in an older one's place, taken back, pressed right, and replaced since. */
const keptMessage = () => [
  { prose: 'Bookings open on Saturday from the next landing. I kept what you decided:' },
  ...['typed001', 'typed002', 'typed003', 'typed004', 'typed005', 'gone'].map((id) => ({ id: 'kept', attributes: { id } })),
  { prose: 'That is all.' },
];

/** The status lines of the chief's message that still read their task once it is drawn: each must draw a state. */
async function unreadLines(page, kind) {
  const unread = await page.locator('#frame').getByText(/^Reading (the task|what waits on you)…$/).count();
  if (unread > 0) await fail(page, `still loading: ${kind}/message--chief: ${unread} status lines still read their task`);
}

/** The chief pane: its queue, each Next; the states the seed does not hold; the read states. */
async function chief() {
  const asks = (ctx) => stubChief(ctx, { asks: CHIEF_ASKS.map(({ id }) => id) }, THREADS, failures);
  await Promise.all(['desktop', 'phone'].map((kind) => scene(`${kind}/on-you--chief`, ['chief'], () => withPage(kind, asks, async (page) => {
    await show(page, 'tab', 'chief', CHIEF);
    await shoot(page, kind, 'chief', 'on-you-1');
    for (let i = 0; i < 5; i++) {
      const next = page.locator('[data-bb-plugin="visor"] button[aria-label="Next"]');
      if (!(await next.count())) break;
      await next.first().click();
      await shoot(page, kind, 'chief', `on-you-next-${i + 1}`);
    }
    const answer = await shootAnswer(page, () => shoot(page, kind, 'chief', 'on-you-answer'));
    if (answer) await fail(page, `${answer} (${kind})`);
    await page.evaluate(([directives, threadId]) => window.showMessage(directives, threadId), [chiefMessage(), CHIEF]);
    await shoot(page, kind, 'chief', 'message');
    await unreadLines(page, kind);
    await wrongLines(page, kind);
    await shootFull(page, kind, 'chief', 'message');
  }))));
  // The chief's own cards in its message, at every width, the first with an option picked.
  await Promise.all(['desktop', 'phone', 'light', 'light-phone'].map((kind) => scene(`${kind}/message-asks--chief`, ['chief'], () => withPage(kind, asks, async (page) => {
    await show(page, 'tab', 'chief', CHIEF);
    await page.evaluate(([directives, threadId]) => window.showMessage(directives, threadId), [askMessage(), CHIEF]);
    await shoot(page, kind, 'chief', 'message-asks');
    await page.locator('[data-sheet] [role=radio]').first().click();
    await shoot(page, kind, 'chief', 'message-asks', 'picked');
    await shootFull(page, kind, 'chief', 'message-asks');
  }))));
  await Promise.all(['desktop', 'phone', 'light', 'light-phone'].map((kind) => scene(`${kind}/message-kept--chief`, ['chief'], () => withPage(kind, asks, async (page) => {
    await show(page, 'tab', 'chief', CHIEF);
    await page.evaluate(([directives, threadId]) => window.showMessage(directives, threadId), [keptMessage(), CHIEF]);
    await page.locator('#frame').getByText('Kept as your decision').first().waitFor();
    await shoot(page, kind, 'chief', 'message-kept');
    await shootFull(page, kind, 'chief', 'message-kept');
  }))));
  // The chief's message in light mode, at both widths: its status lines sit on bb's light theme too.
  await Promise.all(['light', 'light-phone'].map((kind) => scene(`${kind}/message--chief`, ['chief'], () => withPage(kind, asks, async (page) => {
    await show(page, 'tab', 'chief', CHIEF);
    await page.evaluate(([directives, threadId]) => window.showMessage(directives, threadId), [chiefMessage(), CHIEF]);
    await shoot(page, kind, 'chief', 'message');
    await unreadLines(page, kind);
  }))));
  await Promise.all(['desktop', 'phone', 'light', 'light-phone'].map(async (kind) => {
    for (const state of chiefStateList(kind)) {
      await scene(`${kind}/${state.name}--chief`, ['chief'], () => withPage(kind, (ctx) => (state.read ? stub(ctx, state.read, failures) : stubChief(ctx, state, THREADS, failures)), async (page) => {
        const held = state.read === 'loading' ? 'tasks_all' : null;
        if (held) await showHeld(page, 'tab', 'chief', CHIEF, held); else await show(page, 'tab', 'chief', CHIEF);
        if (state.acts) return shootActs(page, state.name, (suffix) => shoot(page, kind, 'chief', `${state.name}${suffix}`), { push: (line) => fail(page, line) });
        await shoot(page, kind, 'chief', state.name, 'seen', held);
      }));
    }
  }));
  // The read states at desk width and on a phone; the light passes drew theirs above.
  await Promise.all(['desktop', 'phone'].flatMap((kind) => ['loading', 'failed', 'empty'].map((how) => scene(`${kind}/state-${how}--chief`, ['chief'], () => withPage(kind, (ctx) => stub(ctx, how, failures), async (page) => {
    const held = how === 'loading' ? 'tasks_all' : null;
    if (held) await showHeld(page, 'tab', 'chief', CHIEF, held); else await show(page, 'tab', 'chief', CHIEF);
    await shoot(page, kind, 'chief', `state-${how}`, 'seen', held);
  })))));
}

/** The room the plugin refuses a task's name by (nameRefusal): the gallery measures it, and fails when the file differs. */
const NAME_ROOM_FILE = path.join(pluginDir, 'domains/tasks/name-room.json');
/** Room is kept to 1/100 px, rounded down, so a name the file lets through always fits the measured room. */
const ROOM_STEP = 100;
/** The widest age a row that asks can hold (read/time.ts agoAt): two digits, all of one width, and the longest unit. */
const WIDEST_AGE = '59 min';

/**
 * The room a row that asks gives its name at each width the sidebar is drawn at, beside the widest age it can hold:
 * the narrowest on the list, and the text's size there. A room that differs from name-room.json is written to it, and the run
 * fails until the file is committed: the refusal and the rows it guards then hold the same room.
 */
function checkNameRoom(measured) {
  const rooms = Object.values(measured).sort((a, b) => b.width - a.width);
  const json = `${JSON.stringify(rooms, null, 2)}\n`;
  const held = fs.existsSync(NAME_ROOM_FILE) ? fs.readFileSync(NAME_ROOM_FILE, 'utf8') : null;
  if (held === json) return;
  fs.writeFileSync(NAME_ROOM_FILE, json);
  failures.push(`name room: the sidebar gives a task's name other room than ${path.relative(pluginDir, NAME_ROOM_FILE)} holds, so visor_begin refuses by the wrong measure. The run wrote what it measured: commit it.`);
}

/**
 * bb's sidebar widths on a desk, as its drag clamps them (bb's app bundle: bb.sidebar.width, from 240 to 460, 320 at
 * first), and what its 48 px rail and 1 px seam take of each: the list is drawn at the narrowest and the widest too.
 */
const SIDEBAR_WIDTHS = [240, 460];
const SIDEBAR_DEFAULT = 320;
const SIDEBAR_RAIL = 49;

/** The sidebar's task list, as seen and in full, and its Done group, at 1440, 700 and 390 wide, and on a desk at bb's narrowest and widest sidebar; and its read states. */
async function sidebar() {
  // One scene for the three widths: the room of a name is held or refused on all of them together.
  await scene('list--sidebar', ['sidebar'], sidebarList);
  await swarmList();
  await handedLists();
  // Quiet (every notification channel off) changes only a task page's title bar, which the fast path does not draw.
  await Promise.all(['desktop', 'phone'].flatMap((kind) => ['loading', 'failed', 'empty', 'crunch'].map((how) => scene(`${kind}/state-${how}--sidebar`, ['sidebar'], () => withPage(kind, (ctx) => stub(ctx, how, failures), async (page) => {
    const held = how === 'loading' ? 'tasks_all' : null;
    if (held) await showHeld(page, 'list', 'tasks', null, held); else await show(page, 'list', 'tasks');
    await shoot(page, kind, 'sidebar', `state-${how}`, 'seen', held);
  })))));
}

/** The sidebar's list and its Done group at each width, and the room its rows give a name. */
async function sidebarList() {
  const rooms = {};
  // An age that grows a digit can wrap the name beside it and move the rows under it, so the list reads no new minute while its rows are measured.
  const sameMinute = (ctx) => ctx.addInitScript((step) => { const every = window.setInterval.bind(window); window.setInterval = (run, ms, ...rest) => (ms === step ? 0 : every(run, ms, ...rest)); }, clockStep(false));
  await Promise.all(['desktop', 'mid', 'phone'].map((kind) => withPage(kind, sameMinute, async (page) => {
    await show(page, 'list', 'tasks');
    // Measured once the list is drawn, which the capture waits for.
    await shoot(page, kind, 'sidebar', 'list');
    const names = await page.$$eval('[data-task-row=asks]', (rows, widest) => rows.map((row) => {
      const name = row.querySelector('[data-row-name]');
      // The age's own text node is written and put back, as React goes on writing to that node.
      const age = row.querySelector('[data-row-fact]').firstChild;
      const drawn = age?.data;
      if (age) age.data = widest;
      // The name fills its column, so its box is the room the age and the gap leave it.
      const room = name.getBoundingClientRect().width;
      if (age) age.data = drawn;
      return { room, px: parseFloat(getComputedStyle(name).fontSize) };
    }), WIDEST_AGE);
    if (names.length === 0) await fail(page, `name room: the sidebar draws no row that asks at ${kind}, so the room of a name was not measured`);
    else {
      const least = names.reduce((a, b) => (b.room < a.room ? b : a));
      rooms[kind] = { width: VIEWPORTS[kind].viewport.width, px: least.px, room: Math.floor(least.room * ROOM_STEP) / ROOM_STEP };
    }
    if (kind === 'desktop') {
      for (const width of SIDEBAR_WIDTHS) {
        await page.evaluate((px) => { document.getElementById('frame').style.width = `${px}px`; }, width - SIDEBAR_RAIL);
        await shoot(page, kind, 'sidebar', `list-${width}`);
      }
      await page.evaluate((px) => { document.getElementById('frame').style.width = `${px}px`; }, SIDEBAR_DEFAULT - SIDEBAR_RAIL);
    }
    await shootFull(page, kind, 'sidebar', 'list');
    for (const wrong of await measureDock(page)) await fail(page, `dock: ${kind}: ${wrong}`);
    // One group is open at a time, so each has its own capture.
    for (const key of ['other', 'later', 'done']) {
      if (await showGroup(page, key)) await shoot(page, kind, 'sidebar', key);
      else await fail(page, `no capture: ${kind}/${key}--sidebar.png: the sidebar draws no such group, so nothing was captured`);
    }
    // The Done group lists each closed seed, as bb lists a thread closed within its reach.
    const listed = await page.$$eval('[data-sidebar-thread-id]', (els) => els.map((el) => el.dataset.sidebarThreadId));
    const isPart = (name) => Boolean(host.seeds[name].task.part);
    // A swarm's row for each part stands under its lead to the end, closed or not (read/swarm.ts).
    const under = await page.$$eval('[data-task-row=part] a, [data-task-row=part] button', (els) => els.map((el) => el.getAttribute('aria-label')));
    for (const [name, { task }] of Object.entries(host.seeds)) {
      for (const part of task.swarm?.split ?? []) if (!under.some((label) => label.startsWith(`${part.name}`))) await fail(page, `not listed: ${kind}: the list draws no row for the part ${part.name} of ${name}`);
    }
    for (const name of Object.keys(host.seeds).filter((each) => host.seeds[each].archive && !isPart(each) && !listed.includes(threadOf(each)))) {
      await fail(page, `not listed: ${kind}/done--sidebar.png: the Done group lists no row for the closed seed ${name}`);
    }
  })));
  if (Object.keys(rooms).length === 3) checkNameRoom(rooms);
}

/** Each seeded swarm (seed/swarm.py) alone in the list, so every row of its parts is in view: at work, and with a question for the user. */
async function swarmList() {
  const swarms = Object.keys(host.seeds).filter((name) => host.seeds[name].parts);
  await Promise.all(['desktop', 'phone'].flatMap((kind) => swarms.map((name) => scene(`${kind}/${name}-list--sidebar`, ['sidebar'], () => withPage(kind, (ctx) => withOnly(ctx, [name, ...Object.values(host.seeds[name].parts)].map(threadOf), failures), async (page) => {
    await show(page, 'list', 'tasks');
    // A part's name is read whole, whatever its session does now.
    for (const cut of await page.$$eval('[data-task-row=part] [data-row-name]', (els) => els.filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.textContent))) await fail(page, `cut: ${kind}/${name}-list--sidebar: the row of the part ${cut} cuts its name`);
    await shoot(page, kind, 'sidebar', `${name}-list`);
  })))));
}

/**
 * Who has each open item under Automatic, one row for each case: the chief was told of the report, at a rest and while
 * the session works on, the plan waits for a chief at work, and nobody was told of the question, so it is the user's.
 * Then a swarm whose part asks its lead, before the lead was told and after it.
 */
async function handedLists() {
  const seedsOf = { decides: 'built', works: 'x-built-back', waits: 'heavy-plan', user: 'question' };
  // A run on a file of seeds of its own holds none of them.
  if (![...Object.values(seedsOf), 'swarm-asks'].every((name) => name in host.seeds)) return;
  const [decides, works, waits] = Object.values(seedsOf);
  const itemOf = (name, kind) => `${kind}:${host.seeds[name].task[kind].version}`;
  const lists = {
    'who-has-it': {
      only: Object.values(seedsOf), says: ['The chief decides it for you', 'Waits for the chief'],
      hands: { children: Object.values(seedsOf), working: [works], handed: { [decides]: { item: itemOf(decides, 'built'), state: 'told' }, [works]: { item: itemOf(works, 'built'), state: 'told' }, [waits]: { item: itemOf(waits, 'plan'), state: 'waits' } } },
    },
    'lead-waits': { only: ['swarm-asks', 'swarm-hours', 'swarm-notice'], says: ['Waits for the lead'], hands: { handed: {} } },
    'lead-decides': { only: ['swarm-asks', 'swarm-hours', 'swarm-notice'], says: ['The lead decides it'], hands: { handed: { 'swarm-notice': { item: 'question:n1', state: 'told' } } } },
  };
  const threads = (names = []) => names.map(threadOf);
  await Promise.all(['desktop', 'phone'].flatMap((kind) => Object.entries(lists).map(([name, { only, says, hands }]) => scene(`${kind}/${name}--sidebar`, ['sidebar'], () => withPage(kind, async (ctx) => {
    // The lead asks the user nothing here, so the part's own question is its row's.
    await withOnly(ctx, threads(only), failures, (threadId, task) => (threadId === threadOf('swarm-asks') ? { ...task, decisions: [] } : task));
    await withHands(ctx, { chief: CHIEF, children: threads(hands.children), working: threads(hands.working), handed: Object.fromEntries(Object.entries(hands.handed).map(([seed, one]) => [threadOf(seed), one])) }, failures);
  }, async (page) => {
    await show(page, 'list', 'tasks');
    await shoot(page, kind, 'sidebar', name);
    const labels = await page.$$eval('[data-task-row] a, [data-task-row] button', (els) => els.map((el) => el.getAttribute('aria-label') ?? ''));
    for (const said of says) if (!labels.some((label) => label.includes(said))) await fail(page, `who has it: ${kind}/${name}--sidebar: no row says "${said}"`);
  })))));
}

/** The pages behind a page, on the reads `route` answers. */
async function pageParts(kind, p, route) {
  await Promise.all(Object.entries(PAGE_PARTS[p]).map(([at, name]) => scene(`${kind}/${name}--${p}`, [p], () => withPage(kind, route, async (page) => {
    await show(page, 'page', p, at);
    await shoot(page, kind, p, name);
    await shootFull(page, kind, p, name);
  }))));
}

/** Each review opened from the Reviews page, and what its presses open. */
async function reviewScenes(kind) {
  const p = 'reviews';
  await Promise.all(Object.entries(REVIEW_SHEETS).map(([at, review]) => scene(`${kind}/${review.name}--${p}`, [p], () => withPage(kind, (ctx) => withFixtures(ctx, THREADS), async (page) => {
    await show(page, 'page', p, at);
    await drawn(page);
    const wrong = await shootReview(page, review, (suffix) => shoot(page, kind, p, `${review.name}${suffix}`));
    for (const each of wrong) await fail(page, `review: ${kind}/${review.name}--${p}: ${each}`);
    await shootFull(page, kind, p, review.name);
  }))));
}

/** The answers behind the Decisions page, and a Take it back that fails. */
async function answerScenes(kind) {
  const p = 'decisions';
  await pageParts(kind, p, (ctx) => withFixtures(ctx, THREADS));
  await scene(`${kind}/take-it-back--${p}`, [p], () => withPage(kind, (ctx) => stubChief(ctx, { records: true, automatic: true }, THREADS, failures), async (page) => {
    await show(page, 'page', p, CHIEF_ANSWERS);
    const wrong = await shootTakeBack(page, (suffix) => shoot(page, kind, p, `take-it-back${suffix}`));
    if (wrong) await fail(page, `${wrong} (${kind})`);
  }));
}

/** The Overview past its first ask: the two pages behind it, one ask alone, and none at all with work under way. */
async function homeScenes(kind) {
  const p = 'overview';
  const busy = (ctx) => Promise.all([withFixtures(ctx, THREADS), withPhases(ctx, failures)]);
  await pageParts(kind, p, busy);
  const alone = { one: ['question'], calm: ['working', 'waiting-review'] };
  await Promise.all(Object.entries(alone).map(([name, seeds]) => scene(`${kind}/${name}--${p}`, [p], () => withPage(kind, async (ctx) => { await busy(ctx); await withOnly(ctx, seeds.map(threadOf), failures); }, async (page) => {
    await show(page, 'page', p);
    await shoot(page, kind, p, name);
    await shootFull(page, kind, p, name);
  }))));
  if (!process.env.UI_GALLERY_SEEDS) await weekScenes(kind, p);
}

/**
 * The last 7 days in a week of each kind: many projects with one long name and a task that waits on the user for days, past its project's usual time, one project, a task on hold and one set
 * aside until a date beside one that runs, and a week with nothing. Neither of the two has a row, and what each did before counts. The usage stands first.
 */
async function weekScenes(kind, p) {
  const open = { many: ['working', 'question', 'waiting-review'], one: ['working'], held: ['working', 'question', 'waiting-review'], none: [] };
  const H = 3600_000;
  const ASIDE = 'waiting-review';
  const held = (threadId, task) => {
    const now = Date.now();
    const phases = [{ phase: 'building', at: now - 90 * H }, { phase: 'user', at: now - 80 * H }];
    if (threadId === threadOf('working')) return { ...task, phases: [{ phase: 'building', at: now - 3 * H }] };
    const at = now - 70 * H;
    if (threadId === threadOf(ASIDE)) return { ...task, phases };
    return { ...task, phases: [...phases, { phase: 'user', at, held: true }], hold: { how: 'deferred', by: 'user', why: 'Later', at, resumes: 'user', quote: null } };
  };
  const since = (threadId, task) => (threadId === threadOf('question') ? { ...task, phases: [{ phase: 'building', at: Date.now() - 120 * H }, { phase: 'user', at: Date.now() - 100 * H }, { phase: 'building', at: Date.now() - 97 * H }, { phase: 'user', at: Date.now() - 96.5 * H }] } : { ...task, phases: [{ phase: 'building', at: Date.now() - 7 * H }, { phase: task.phases.at(-1)?.phase ?? 'building', at: Date.now() - 2 * H }] });
  await Promise.all(Object.entries(WEEKS).map(([name, done]) => scene(`${kind}/week-${name}--${p}`, [p], () => withPage(kind, async (ctx) => {
    await withFixtures(ctx, THREADS);
    await withOnly(ctx, open[name].map(threadOf), failures, name === 'held' ? held : since);
    const ids = Object.values(THREADS);
    if (name === 'held') await ctx.route(/\/rpc\/deferrals_all/, (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, result: { [threadOf(ASIDE)]: { until: Date.now() + 24 * H, ownLevel: null, at: Date.now() - 70 * H } } }) }));
    await ctx.route(/\/rpc\/overview_get/, (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, result: { ...overviewFixture(ids), done: { ok: true, value: done(ids) } } }) }));
  }, async (page) => {
    await show(page, 'page', p, 'week');
    await shootFull(page, kind, p, `week-${name}`);
    const text = await page.locator('#frame').innerText();
    if (!/Usage[\s\S]*Where the time went/.test(text)) await fail(page, `week: ${kind}/week-${name}--${p} does not draw the usage over the time`);
    if (name !== 'held') return;
    // 10 h of work and 10 on the user from each of the two, 3 h of the one that runs, and 7 h of the one that landed from a hold.
    for (const says of [/Claude worked 60%/, /waited on you 40%/]) if (!says.test(text)) await fail(page, `week: ${kind}/week-held--${p} does not say ${says}`);
    const tapes = await page.locator('#frame [data-tape-name]').count();
    if (tapes !== 1) await fail(page, `week: ${kind}/week-held--${p} draws ${tapes} open tasks, not the one that runs`);
  }))));
}

/** The views that say how what they show stands while bb gives no answer: on tasks that ask nothing, and on one that asks. A file of seeds has the list alone, on all it holds. */
const OUTAGE_VIEWS = process.env.UI_GALLERY_SEEDS ? [{ name: 'real', surface: 'sidebar', slot: ['list', 'tasks'], seeds: Object.keys(host.seeds) }] : [
  { name: 'calm', surface: 'overview', slot: ['page', 'overview'], seeds: ['working'] },
  { name: 'asks', surface: 'overview', slot: ['page', 'overview'], seeds: ['question', 'working', 'pulls'] },
  { name: 'asks', surface: 'sidebar', slot: ['list', 'tasks'], seeds: ['question', 'working', 'pulls'] },
  { name: 'calm', surface: 'chief', slot: ['tab', 'chief', CHIEF], seeds: ['working'] },
  { name: 'asks', surface: 'chief', slot: ['tab', 'chief', CHIEF], seeds: ['question', 'pulls'] },
  { name: 'asks', surface: 'task', slot: ['page', 'task', threadOf('question')], seeds: ['question'] },
  { name: 'about', surface: 'task', slot: ['page', 'task', `${threadOf('question')}/about`], seeds: ['question'] },
];
/** Past the moment an outage is not said, and past the time in view that makes it a fault (app/outage.ts: 2 s and 32 s). */
const RECONNECTS_S = 6, LOST_S = 33;
const pass = (page, seconds) => page.evaluate((count) => window.passSeconds(count), seconds);
/** That nothing waits, said as a fact of now. */
const CALM_NOW = /(nothing|no task) (needs|waits on) you|is up to date/i;

/** How high each element of the view stands, and how tall: a word that turns to the past may be wider. The quiet line is left out, as its place has no height. */
const standing = (page) => page.evaluate(() => [...document.querySelectorAll('#frame [data-bb-plugin="visor"] *')].filter((el) => !el.closest('[data-as-of]')).map((el) => { const { y, height } = el.getBoundingClientRect(); return `${el.tagName} ${Math.round(y)},${Math.round(height)}`; }));

/**
 * Each view through an outage, its seconds passed at once: it stays as it was while bb reconnects, with one quiet
 * line and no word that nothing waits as a fact of now, and is a fault once that lasts or bb refuses the read (variant fault, which is no first look). A view
 * opened in an outage says that bb reconnects, never a failure.
 */
async function outageScenes(kind) {
  await Promise.all(OUTAGE_VIEWS.map(({ name, surface, slot, seeds }) => {
    let answer = 'given';
    const reads = async (ctx) => {
      await withFixtures(ctx, THREADS);
      await withOnly(ctx, seeds.map(threadOf), failures);
      await ctx.route(/\/rpc\//, (route) => (answer === 'none' ? route.abort() : answer === 'refused' && route.request().url().endsWith('tasks_all') ? route.fulfill(REFUSED) : route.fallback()));
    };
    const label = (at) => `outage-${name}-${at}`;
    const says = async (page, at, words) => { if (!(await page.locator('#frame').getByText(words).filter({ visible: true }).first().waitFor({ timeout: DRAW_MS }).then(() => true, () => false))) await fail(page, `outage: ${kind}/${label(at)}--${surface} does not say ${words}`); };
    const calmNow = async (page, at) => { const said = CALM_NOW.exec(await page.locator('#frame').innerText()); if (said) await fail(page, `outage: ${kind}/${label(at)}--${surface} says as a fact of now: ${said[0]}`); };
    return scene(`${kind}/outage-${name}--${surface}`, [surface], async () => {
      await withPage(kind, reads, async (page) => {
        await show(page, ...slot);
        await drawn(page);
        await shoot(page, kind, surface, label('known'));
        const before = await standing(page);
        const unmoved = async (at) => { const now = await standing(page); const moved = now.findIndex((each, index) => each !== before[index]); if (now.length !== before.length || moved >= 0) await fail(page, `outage: ${kind}/${label(at)}--${surface} moves what was shown: ${before[moved]} is ${now[moved]} (${before.length} elements, now ${now.length})`); };
        await page.evaluate(() => window.connection('reconnecting'));
        await pass(page, RECONNECTS_S);
        await says(page, 'reconnecting', /^Reconnecting, as of \d\d:\d\d$/);
        await calmNow(page, 'reconnecting');
        await unmoved('reconnecting');
        if (await page.locator('#frame [role="alert"]').count()) await fail(page, `outage: ${kind}/${label('reconnecting')}--${surface} draws a failure while bb reconnects`);
        await shoot(page, kind, surface, label('reconnecting'));
        await page.evaluate(() => window.connection('connected'));
        await drawn(page);
        await unmoved('back');
        if (await page.locator('[data-as-of] p').count()) await fail(page, `outage: ${kind}/${label('back')}--${surface} still says that bb reconnects`);
        // With the socket alone out, the tasks are still read, and nothing is lost.
        answer = 'none';
        await page.evaluate(() => window.connection('reconnecting'));
        await pass(page, LOST_S);
        await says(page, 'lost', /not known|not read since/i);
        await calmNow(page, 'lost');
        await shoot(page, kind, surface, label('lost'), 'fault');
        answer = 'refused';
        await page.evaluate(() => window.connection('connected'));
        await says(page, 'refused', surface === 'sidebar' ? /not known since/i : /did not answer/i);
        await calmNow(page, 'refused');
        await shoot(page, kind, surface, label('refused'), 'fault');
      });
      if (name !== 'asks') return;
      answer = 'none';
      await withPage(kind, reads, async (page) => {
        await show(page, ...slot);
        // The outage begins as the first read finds no server.
        await drawn(page);
        await pass(page, RECONNECTS_S);
        await says(page, 'first', /^Reconnecting…$/);
        if (await page.locator('#frame [role="alert"]').count()) await fail(page, `outage: ${kind}/${label('first')}--${surface} draws a failure while bb reconnects`);
        await shoot(page, kind, surface, label('first'));
      });
    });
  }));
}

/** The Messages page and a task's Messages tab, past their lists: a conversation, its thread, a post moved, a stranger put on the list, a first message, the people. */
async function talkScenes(kind) {
  const p = 'messages', W = '[data-bb-plugin="visor"]';
  const on = (name, surface, reads, at, draw) => scene(`${kind}/${name}--${surface}`, [surface], () => withPage(kind, reads, async (page) => {
    if (surface === p) await show(page, 'page', p, at); else await show(page, 'tab', p, threadOf(at));
    await drawn(page);
    /** Press the first of the plugin's presses that is named so; false, said, when none is. */
    const press = async (words) => {
      const button = page.locator(`${W} button:visible`).filter({ hasText: words }).or(page.locator(`${W} li:visible`).filter({ hasText: words }).locator('[data-task-row] > button')).first();
      await button.waitFor({ timeout: DRAW_MS }).catch(() => {});
      if (!(await button.count())) { await fail(page, `no press: ${kind}/${name}--${surface} offers no "${words}"`); return false; }
      await button.click(); await still(page);
      return true;
    };
    const says = async (words) => { await page.locator(W).getByText(words).first().waitFor({ timeout: DRAW_MS }).catch(() => {}); if (!(await page.locator(W).getByText(words).count())) await fail(page, `not said: ${kind}/${name}--${surface} says no "${words}"`); };
    await draw(page, { press, says, shot: (as = name, variant) => shoot(page, kind, surface, as, variant) });
  }));
  const fixed = (ctx) => withFixtures(ctx, THREADS);
  // A task's Messages tab reads Slack through the plugin, which has no link here: its reads answer with fixtures.
  const answer = (ctx, rpc, result) => ctx.route(rpc, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result }) }));
  const tabReads = (ctx) => Promise.all([answer(ctx, /rpc\/slack_thread/, threadFixture()), answer(ctx, /rpc\/slack_task_conversation/, taskTalkFixture())]);
  await Promise.all([
    on('people', p, fixed, 'people', async (page, { press, shot }) => {
      await shot();
      await press('Marie');
      await shot('person');
      await page.locator(`${W} input[aria-label="A colleague's name"]`).fill('ma');
      await shot('add-search');
    }),
    on('conversation', p, fixed, 'D0GALLERY1', async (page, { press, says, shot }) => {
      await says('Salut Alex'); await shot();
      if (await press('Move it')) { if (!(await page.locator(`${W} [data-move-to] button`).filter({ hasText: 'To no task' }).count())) await fail(page, `move list: ${kind}/move--messages offers no "To no task"`); await shot('move'); await press('Leave it there'); }
      if (await press('2 answers')) { await says('Thursday works'); await shot('thread'); await press('2 answers'); }
      if (await press('Put Omar')) await shot('stranger');
      // One press sends what was typed: the field empties.
      const typed = page.locator(`${W} textarea[aria-label="Your message"]`);
      await typed.fill('Thursday works for the two pilot stores.');
      await shot('typed');
      await press('Send it to Alex');
      if ((await typed.inputValue()) !== '') await fail(page, `one press: ${kind}/conversation--messages keeps the message after one press of Send`);
    }),
    // Every press that opens something is open here, so no other is pressed after it.
    on('conversation-whole', p, fixed, 'D0GALLERY1', async (page, { says }) => { await says('Salut Alex'); await shootFull(page, kind, p, 'conversation'); }),
    on('channel', p, fixed, 'C0GALLERY4', async (_page, { says, shot }) => { await says('Everyone in the channel can read it'); await shot(); }),
    on('search', p, fixed, null, async (page, { says, shot }) => { await page.locator(`${W} input[type="search"]:visible`).fill('ma'); await says('Write to someone'); await shot(); }),
    on('conversation', 'messages-tab', tabReads, 'x-message-sent', async (page, { press, says, shot }) => {
      await press('Marie');
      await says('Open the whole conversation'); await says('Did the pilot stores get the new readers?');
      await shot();
    }),
    on('draft-open', 'messages-tab', tabReads, 'message', async (page, { press, shot }) => {
      if (await page.locator(`${W} [data-sheet]:visible`).count() === 0) await press('Draft to');
      if (!(await press('Edit the text'))) return;
      await page.locator(`${W} textarea[aria-label="The message"]`).waitFor({ timeout: DRAW_MS }).catch(() => {});
      await shot();
      await noteCut(page, kind);
    }),
  ]);
}

/** A pane that narrows after it drew wraps its text again: every note field still shows all it holds, up to its own max-height, past which it scrolls. */
async function noteCut(page, kind) {
  // A phone's narrowest width.
  const NARROWED = 360;
  /** Each note field with text, and whether it hides part of it below its own max-height. */
  const notesCut = () => page.evaluate(() => [...document.querySelectorAll('[data-bb-plugin="visor"] textarea')]
    .filter((field) => field.value)
    .map((field) => ({ label: field.getAttribute('aria-label'), cut: field.offsetHeight < parseFloat(getComputedStyle(field).maxHeight) && field.scrollHeight > field.clientHeight + 1 })));
  for (const when of ['as drawn', `narrowed to ${NARROWED} px`]) {
    if (when !== 'as drawn') { await page.setViewportSize({ width: NARROWED, height: VIEWPORTS[kind].viewport.height }); await still(page); }
    const notes = await notesCut();
    // Nothing measured is a failure: the check never passes on a draft that did not draw.
    if (notes.length === 0) await fail(page, `note cut: ${kind}/draft-open--messages-tab draws no note field with text to measure (${when})`);
    const cut = notes.filter((note) => note.cut).map((note) => note.label);
    if (cut.length > 0) await fail(page, `note cut: ${kind}/draft-open--messages-tab, ${when}: ${cut.join(', ')} hides part of its text`);
  }
}

/**
 * A page (overview, reviews, messages, decisions): on the host's reads, on the fixtures (in light too), failed, empty, and while its list
 * read is held.
 */
async function navPage(p) {
  // The Messages page is also drawn mid, at 700 px, where its two panes give way to one.
  await Promise.all((p === 'messages' ? [...KINDS, 'mid'] : KINDS).map(async (kind) => {
    if (kind !== 'light') {
      await scene(`${kind}/page--${p}`, [p], () => withPage(kind, null, async (page) => {
        await show(page, 'page', p);
        await shoot(page, kind, p, 'page');
        await shootFull(page, kind, p, 'page');
      }));
    }
    await scene(`${kind}/many--${p}`, [p], () => withPage(kind, (ctx) => Promise.all([withFixtures(ctx, THREADS), ...(p === 'overview' ? [withPhases(ctx, failures), withFirst(ctx, threadOf('replies'), failures)] : [])]), async (page) => {
      await show(page, 'page', p);
      await shoot(page, kind, p, 'many');
      await shootFull(page, kind, p, 'many');
    }));
    if (p === 'overview') await homeScenes(kind);
    if (p === 'decisions') await answerScenes(kind);
    if (p === 'reviews') await reviewScenes(kind);
    if (p === 'messages') await talkScenes(kind);
  }));
  await Promise.all(['desktop', 'phone'].map(async (kind) => {
    for (const how of ['failed', 'empty']) {
      await scene(`${kind}/state-${how}--${p}`, [p], () => withPage(kind, (ctx) => stub(ctx, how, failures), async (page) => {
        await show(page, 'page', p);
        await shoot(page, kind, p, `state-${how}`);
        if (how === 'failed' && !(await page.locator('[data-bb-plugin="visor"] [role="alert"]').count())) await fail(page, `read failed: ${kind}/state-failed--${p}.png says nothing of the failed read`);
      }));
    }
    // The loading capture holds the page's own list read until the capture is taken, and answers every other read.
    let release; const shot = new Promise((r) => (release = r));
    await scene(`${kind}/state-loading--${p}`, [p], () => withPage(kind, (ctx) => ctx.route(new RegExp(`${RPC}${PAGE_READ[p]}`), async (route) => { await shot; return route.continue().catch(() => {}); }), async (page) => {
      await showHeld(page, 'page', p, null, PAGE_READ[p]);
      await shoot(page, kind, p, 'state-loading', 'seen', PAGE_READ[p]);
      release();
    }));
  }));
}

/** The sheet as the user meets it: the options picked (a mockup's tab is no option), and whether its bar is whole in the pane's view. */
const sheetState = (page) => page.evaluate(() => {
  const bar = document.querySelector('[data-bb-plugin="visor"] [data-sheet-bar]')?.getBoundingClientRect();
  const frame = document.getElementById('frame').getBoundingClientRect();
  return { sheets: document.querySelectorAll('[data-bb-plugin="visor"] [data-sheet]').length, picked: document.querySelectorAll('[data-sheet] [role="radio"][aria-checked="true"]:not([data-mockup] *), [data-sheet] [role="checkbox"][aria-checked="true"]').length, bar: bar ? bar.top >= frame.top && bar.bottom <= frame.bottom + 1 : null };
});

/** Whether the row to tick stands whole in view, in the bar, which covers nothing of what goes out: the sheet's body ends above it. */
const rowClear = (page) => page.evaluate(() => {
  const box = (selector) => document.querySelector(`[data-sheet] ${selector}`)?.getBoundingClientRect();
  const row = box('[data-target]');
  const bar = box('[data-sheet-bar]');
  // A text or a command that scrolls inside its own box would hide a part of itself.
  const scrolls = (el) => /auto|scroll|hidden/.test(getComputedStyle(el).overflowY) && el.clientHeight > 0 && el.scrollHeight > el.clientHeight + 2;
  if ([...document.querySelectorAll('[data-sheet] :is(textarea, pre)')].some(scrolls)) return false;
  const body = box('[data-sheet-body]');
  return Boolean(row && bar && body) && row.top >= bar.top && row.bottom <= bar.bottom + 1 && body.bottom <= bar.top + 1;
});

/** The read an ask's press on the sheet sends. */
const SHEET_ANSWER = 'decision_answer';

/** Picks an ask's option, or each of them where it holds several choices, with the words of an answer in the user's own, or ticks a command's target; a target ticked already stays so. */
async function choose(page, act, beforePick = async () => {}) {
  const target = page.locator('[data-sheet] [data-target]');
  if (act.own) await page.locator('[data-sheet] button').filter({ hasText: act.own }).first().click();
  if (!act.tick) {
    for (const pick of [act.pick ?? []].flat()) {
      await beforePick();
      await page.locator('[data-sheet] :is([role="radio"], [aria-pressed])').filter({ hasText: pick }).first().click();
    }
  }
  else if ((await target.getAttribute('aria-checked')) === 'false') await target.click();
  if (act.words) await page.locator('[data-sheet] textarea').first().fill(act.words);
}

/** Each ask of SHEETS on the sheet, at every width and in both themes: nothing picked as it
 * opens, its bar in view, and its presses send the option picked. The answer is held back, so the seed stays as it was. */
async function sheets(surfaces) {
  const acts = SHEETS.filter((act) => surfaces.includes(act.pane) && act.seed in host.seeds);
  const holdAnswer = (ctx) => ctx.route(new RegExp(`${RPC}${SHEET_ANSWER}`), (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, result: null }) }));
  const stateOf = (act) => (act.words ? 'sheet-words' : 'sheet');
  await Promise.all(Object.keys(VIEWPORTS).map(async (kind) => {
    const named = (act) => `${kind}/${act.seed}--${act.pane}--${stateOf(act)}`;
    const due = acts.filter((act) => wants(named(act), [act.pane]));
    if (due.length > 0) await withPage(kind, holdAnswer, async (page) => {
    for (const act of due) {
      const at = named(act);
      const state = stateOf(act);
      await scene(at, [act.pane], () => pictured(page, async () => {
        await show(page, 'tab', PANES[act.pane], threadOf(act.seed));
        // The pointer stands where the last press left it: a row under it would read as picked.
        await page.mouse.move(0, 0);
        await shoot(page, kind, act.pane, act.seed, `${state}`);
        const opened = await sheetState(page);
        if (opened.bar === null) return fail(page, `${at}: the pane draws no sheet`);
        if (act.label && opened.sheets !== 1) await fail(page, `${at}: the pane draws ${opened.sheets} sheets, not one`);
        if (opened.picked > 0) await fail(page, `${at}: an option is picked or a target ticked before the user did it`);
        // An act that names no press is drawn as it opens, then with its folds open.
        if (!act.label) {
          if (!opened.bar) await fail(page, `${at}: the bar is out of view as the sheet opens`);
          for (let round = 0; round < 4 && (await openDisclosures(page)) > 0; round++) await drawn(page);
          await page.setViewportSize({ width: VIEWPORTS[kind].viewport.width, height: TALL[kind] });
          await shoot(page, kind, act.pane, act.seed, `${state}-full`);
          return page.setViewportSize(VIEWPORTS[kind].viewport);
        }
        const bar = page.locator('[data-sheet-bar]');
        const button = bar.locator('button').filter({ hasText: act.label }).first();
        if ((act.pick || act.tick || act.own) && (await button.count())) await fail(page, `${at}: the press is open before the pick or the tick`);
        if (!opened.bar) await fail(page, `${at}: the bar is out of view as the sheet opens`);
        if (act.tick) {
          await bar.locator('[data-tick-first]').click({ force: true });
          if (!(await rowClear(page))) await fail(page, `${at}: the press that waits for the tick does not show the row to tick clear of the bar, or a text that goes out is cut in its field`);
          await shoot(page, kind, act.pane, act.seed, `${state}-row`);
        }
        await choose(page, act, async () => {
          if (act.sends && (await button.count()) > 0) await fail(page, `${at}: the press is ready with a choice left`);
        });
        await page.mouse.move(0, 0);
        if (act.pick || act.tick) await shoot(page, kind, act.pane, act.seed, `${state}-picked`);
        if (!(await button.count()) || !(await button.isEnabled())) await fail(page, `${at}: the press stays shut after the pick or the tick`);
        if (act.change) {
          if (act.change === 'text') {
            // The text reads as it goes out until its press opens it.
            await page.locator('[data-sheet] button').filter({ hasText: 'Edit the text' }).first().click();
            const field = page.locator('[data-sheet] textarea').first();
            await field.fill(`${await field.inputValue()} Thanks.`);
          } else await page.locator('[data-sheet] button').filter({ hasText: 'Leave this one out' }).first().click();
          if (await page.locator('[data-sheet] [data-target][aria-checked="true"]').count()) await fail(page, `${at}: the tick stands after what goes out changed`);
          await shoot(page, kind, act.pane, act.seed, `${state}-changed`);
        }
        if (act.sendBack) {
          await bar.locator('button').filter({ hasText: act.sendBack }).click();
          if (!(await bar.locator('button').last().isDisabled())) await fail(page, `${at}: the sheet goes back with no words`);
          await shoot(page, kind, act.pane, act.seed, 'sheet-send-back');
          await bar.locator('button').first().click();
          // The note took the bar's place, and its tick with it.
          if (act.tick) await page.locator('[data-sheet] [data-target]').first().click();
        }
        if (act.twoPresses) {
          await moved(page, await measurePress(page, button, `${act.seed} ${act.pane} ${act.label} on the sheet, ${kind}`, EVERY_PICTURE ? OUT : null, `press-sheet-${act.seed}-${kind}.png`, () => still(page)));
          await shoot(page, kind, act.pane, act.seed, `${state}-armed`);
        }
        for (let round = 0; round < 4 && (await openDisclosures(page)) > 0; round++) await drawn(page);
        await page.setViewportSize({ width: VIEWPORTS[kind].viewport.width, height: TALL[kind] });
        await shoot(page, kind, act.pane, act.seed, `${state}-full`);
        await page.setViewportSize(VIEWPORTS[kind].viewport);
        if (act.quiet) {
          await page.locator('[data-sheet-bar] button').filter({ hasText: act.quiet }).first().click();
          await shoot(page, kind, act.pane, act.seed, `${state}-quiet`);
          await page.locator('[data-sheet-bar] button').filter({ hasText: /^Never mind/ }).click();
        }
        if (act.sends) {
          await sendsOnce(page, button, act.sends, at, !act.twoPresses ? null : async () => {
            // Shown again, as a first press falls back to rest after a few seconds.
            await show(page, 'tab', PANES[act.pane], threadOf(act.seed));
            await drawn(page);
            await choose(page, act);
            await button.click();
            await button.getByText('Confirm', { exact: true }).waitFor({ timeout: DRAW_MS });
          });
          if (!act.typed) return;
          await show(page, 'tab', PANES[act.pane], threadOf(act.seed));
          await drawn(page);
          await page.locator('[data-sheet] button').filter({ hasText: act.typed.open }).first().click();
          await shoot(page, kind, act.pane, act.seed, 'sheet-write');
          await page.locator('[data-sheet] textarea').first().fill(act.typed.words);
          await shoot(page, kind, act.pane, act.seed, 'sheet-typed');
          if (act.typed.sends) await sendsOnce(page, bar.locator('button').filter({ hasText: act.typed.label }).first(), act.typed.sends, at);
          return;
        }
        // What follows reads the answer a question or a command sends; another ticked act sends a decision of its own kind.
        if (act.tick && !act.command) return;
        // Shown again, as a first press falls back to rest after a few seconds.
        await show(page, 'tab', PANES[act.pane], threadOf(act.seed));
        await drawn(page);
        await choose(page, act);
        const options = page.locator('[data-sheet] [role="radio"]');
        // A command's press sends its first option, Go; an answer in the user's own words sends none, and the words.
        const picked = act.words ? null : !act.tick ? (await options.allTextContents()).findIndex((text) => act.pick.test(text)) : 0;
        let asked = 0;
        page.on('request', (request) => { if (request.url().includes(`${RPC}${SHEET_ANSWER}`)) asked += 1; });
        const sent = page.waitForRequest(new RegExp(`${RPC}${SHEET_ANSWER}`), { timeout: DRAW_MS }).catch(() => null);
        await button.click();
        if (act.twoPresses) {
          await button.getByText('Confirm', { exact: true }).waitFor({ timeout: DRAW_MS });
          if (asked > 0) await fail(page, `${at}: the first of two presses already sent the answer`);
          await button.click();
        }
        const answer = (await sent)?.postDataJSON();
        if (!answer || answer.choice !== picked || (answer.note ?? null) !== (act.words ?? null)) await fail(page, `${at}: the press sent ${JSON.stringify(answer ?? null)}, not what was picked (${picked})`);
      }));
    }
    });
  }));
}

/** One press makes the ask's one call, with the fields it must hold: each a value, or a check on it. `arm` makes the first of two presses, which sends nothing. The call is held back, so the seed keeps its state. */
async function sendsOnce(page, button, { rpc, holds }, at, arm = null) {
  const sent = [];
  const url = new RegExp(`${RPC}${rpc}`);
  await page.route(url, (route) => { sent.push(route.request().postDataJSON()); return route.abort(); });
  if (arm) {
    await arm();
    if (sent.length > 0) await fail(page, `${at}: the first of two presses already sent ${rpc}`);
  }
  await button.click(); await still(page);
  await page.unroute(url);
  const held = sent.length === 1 && Object.entries(holds).every(([field, value]) => (typeof value === 'function' ? value(sent[0][field]) : JSON.stringify(sent[0][field]) === JSON.stringify(value)));
  if (!held) await fail(page, `${at}: one press sent ${JSON.stringify(sent)}, not one ${rpc} with ${JSON.stringify(holds)}`);
}

/** Shows a stage beside the list of the task's page on the page, by a press of its row, as the user does; false when it never shows. */
async function openStage(page, stage) {
  const row = page.locator(`[data-bb-plugin="visor"] button[data-opens="${stage}"]`).first();
  if (!(await row.count())) return false;
  await row.click();
  return page.locator(`${SHOWN_VIEW}[data-task-page-shows="${stage}"]`).waitFor({ timeout: DRAW_MS }).then(() => true, () => false);
}

/** Presses each two-press act once, on its task's page as the user does, and measures every control in the plugin's regions before and after. */
async function firstPresses(surfaces) {
  // A run on a seeds file holds none of the gallery's seeds: it presses only the acts of seeds it drew.
  const hasSeed = (act) => act.seed in host.seeds || !process.env.UI_GALLERY_SEEDS;
  const named = (act) => `desktop/${act.seed}--${act.pane}--press-${act.file ?? 'first'}`;
  const acts = TWO_PRESS.filter((a) => surfaces.includes(a.pane) && hasSeed(a) && wants(named(a), ['task', a.pane]));
  if (acts.length > 0) await withPage('desktop', null, async (page) => {
    for (const act of acts) await scene(named(act), ['task', act.pane], () => pictured(page, async () => {
      const at = `${act.seed} ${act.pane} ${act.label}`;
      if (!(act.seed in host.seeds)) return moved(page, { at, problem: 'no seed has this name' });
      await show(page, 'page', 'task', threadOf(act.seed));
      if (await drawn(page)) return moved(page, { at, problem: "the task's page did not draw" });
      if (act.pane !== 'task' && (!(await openStage(page, PANES[act.pane])) || (await drawn(page)))) return moved(page, { at, problem: `the ${act.pane} pane did not draw` });
      const { button, problem } = await findPress(page, act, () => still(page));
      if (problem) return moved(page, { at, problem });
      await moved(page, await measurePress(page, button, at, EVERY_PICTURE ? OUT : null, `press-${act.seed}${act.file ? `-${act.file}` : ''}.png`, () => still(page)));
    }));
  });
}

/** The press that takes back an answer of a swarm's lead, on its page: it names that answer's record. The call is answered here, as the server's would change the seed for every capture after. */
async function leadTakenBack(surfaces) {
  if (!surfaces.includes('build') || !('swarm' in host.seeds)) return;
  await Promise.all(['desktop', 'phone'].map((kind) => scene(`${kind}/swarm--build--take-back`, ['build'], () => withPage(kind, (ctx) => ctx.route(new RegExp(`${RPC}chief_overrule`), (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, result: { ok: true } }) })), async (page) => {
    await show(page, 'tab', PANES.build, threadOf('swarm'));
    await drawn(page);
    const asked = page.waitForRequest(new RegExp(`${RPC}chief_overrule`), { timeout: DRAW_MS }).catch(() => null);
    const press = page.locator(`${PLUGIN} button:visible`).filter({ hasText: /^Decide it myself/ }).first();
    if (!(await press.count())) return fail(page, `take back: ${kind}: the lead's answer has no press`);
    await press.click();
    const sent = (await asked)?.postData() ?? '';
    if (!sent.includes('lead001')) await fail(page, `take back: ${kind}: the press sent ${sent || 'nothing'}, not the lead's answer`);
  }))));
}

const ONE_TAP_MS = 600;
/** Each press of PENDING on a desk and a phone: armed by its first press, then at work on its second, captured and checked each time. */
async function pendingPresses(surfaces) {
  for (const kind of ['desktop', 'phone']) {
    for (const act of PENDING.filter((a) => surfaces.includes(a.pane))) {
      // The decide read is held while the captures run, then refused: answered, it would decide the seed for every capture after.
      let release; const held = new Promise((r) => (release = r));
      await scene(`${kind}/${act.seed}--${act.pane}--pending`, [act.pane], () => withPage(kind, (ctx) => ctx.route(new RegExp(`${RPC}${act.rpc}`), async (route) => { await held; return route.abort().catch(() => {}); }), async (page) => {
        // Released before the page closes: a held request whose route is dropped goes on to the server.
        try {
          await show(page, 'tab', PANES[act.pane], threadOf(act.seed));
          if (await drawn(page)) return fail(page, `no capture: ${kind}/${act.seed}--${act.pane}--pending: the pane did not draw`);
          const button = page.locator('[data-bb-plugin="visor"] button:visible').filter({ hasText: act.label }).first();
          await button.scrollIntoViewIfNeeded();
          await button.click();
          if (!(await button.getByText('Confirm', { exact: true }).isVisible())) return fail(page, `no capture: ${kind}/${act.seed}--${act.pane}--armed: the first press did not arm`);
          await shoot(page, kind, act.pane, act.seed, 'armed');
          // Past the second tap of a double one, which takes no armed press (app/ui/tap.ts).
          await page.waitForTimeout(ONE_TAP_MS);
          const asked = page.waitForRequest(new RegExp(`${RPC}${act.rpc}`), { timeout: DRAW_MS }).catch(() => null);
          await button.click();
          if (!(await asked)) return fail(page, `no capture: ${kind}/${act.seed}--${act.pane}--pending: the second press asked no ${act.rpc}`);
          await shoot(page, kind, act.pane, act.seed, 'pending', act.rpc);
        } finally {
          release();
        }
      }));
    }
  }
}

/**
 * Each show press of SHOWING at desk width and in bb Desktop's narrow window (a phone has no Show): pressed and held
 * recording, its start held, then pressed again held sending, the show ended sent and its send held. Each held read is
 * refused after.
 */
async function showingPresses(surfaces) {
  const answer = (result) => (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, result }) });
  for (const kind of ['desktop', 'mid']) {
    for (const act of SHOWING.filter((a) => surfaces.includes(a.pane) && a.seed in host.seeds)) {
      for (const phase of ['recording', 'sending']) {
        const variant = `${act.file}${phase === 'sending' ? '-sending' : ''}`;
        const at = `${kind}/${act.seed}--${act.pane}--${variant}`;
        const held = phase === 'recording' ? 'show_start' : act.send;
        let release; const holding = new Promise((r) => (release = r));
        await scene(at, [act.pane], () => withPage(kind, async (ctx) => {
          if (phase === 'sending') {
            await ctx.route(new RegExp(`${RPC}show_start`), answer({ showId: 'gallery' }));
            await ctx.route(new RegExp(`${RPC}show_wait`), answer({ result: { status: 'sent' } }));
          }
          await ctx.route(new RegExp(`${RPC}${held}`), async (route) => { await holding; return route.abort().catch(() => {}); });
        }, async (page) => {
          // Released before the page closes: a held request whose route is dropped goes on to the server.
          try {
            await show(page, act.kind, PANES[act.pane], threadOf(act.seed));
            if (await drawn(page)) return fail(page, `no capture: ${at}: the ${act.pane} ${act.kind} did not draw`);
            // A report's Show stands beside its note, which Ask for changes opens.
            if (act.opens) await page.locator('[data-sheet-bar] button').filter({ hasText: act.opens }).first().click();
            const button = page.locator('[data-bb-plugin="visor"] button[title^="Show what to change"]:visible').first();
            if (!(await button.count())) return fail(page, `no capture: ${at}: no show press`);
            await button.scrollIntoViewIfNeeded();
            const asked = page.waitForRequest(new RegExp(`${RPC}${held}`), { timeout: DRAW_MS }).catch(() => null);
            await button.click();
            if (!(await asked)) return fail(page, `no capture: ${at}: the press asked no ${held}`);
            await shoot(page, kind, act.pane, act.seed, variant, held);
          } finally {
            release();
          }
        }));
      }
    }
  }
}

/** The popup Defer's Pick a date opens, over the app, at desk width and on a phone. */
async function deferDialog() {
  for (const kind of ['desktop', 'phone']) {
    await scene(`${kind}/defer-date--sidebar`, ['sidebar'], () => withPage(kind, null, async (page) => {
      await show(page, 'overlay', 'defer-date');
      await page.evaluate((threadId) => window.pickDate(threadId), threadOf('built'));
      await shoot(page, kind, 'sidebar', 'defer-date');
    }));
  }
}

/**
 * A task's tab draws while a read of its task has not landed. Once the task's list drew, each read of a task is held:
 * the Land sheet must ask one, and draw within LAG_DRAW_MS from what the window read before, while that one is held. The
 * reads go as the check ends.
 */
async function tabWhileReadLags() {
  const id = threadOf('pulls');
  const file = 'desktop/read-lags--land.png';
  let holds = false;
  let release; const held = new Promise((r) => (release = r));
  await scene('desktop/read-lags--land', ['task', 'land'], () => withPage('desktop', (ctx) => ctx.route(new RegExp(`${RPC}task_get`), async (route) => {
    if (holds) await held;
    return route.continue().catch(() => {});
  }), async (page) => {
    try {
      await show(page, 'tab', 'task', id); await drawn(page);
      holds = true;
      const asked = page.waitForRequest((request) => request.url().includes(`${RPC}task_get`) && request.postDataJSON().threadId === id, { timeout: DRAW_MS }).catch(() => null);
      await show(page, 'tab', 'land', id);
      const drew = await page.locator(PLUGIN).filter({ hasText: 'Open 2 pull requests' }).first().waitFor({ timeout: LAG_DRAW_MS }).then(() => true, () => false);
      if (!(await asked)) return fail(page, `no capture: ${file}: the Land sheet asked no read of its task as it showed, so none was held and nothing was checked`);
      if (EVERY_PICTURE) await pictureCapture(page, file);
      if (!drew) await fail(page, `no capture: ${file}: the Land sheet did not draw within ${LAG_DRAW_MS / 1000} s while a read of its task had not landed`);
    } finally {
      release();
    }
  }));
}

/** The time each surface took over the run's two waves, from its start to its end: the ones beside it share it. */
const spent = {};
/** The run's units, in the order they start: waves() runs them all over the due scenes, then over the stale ones. */
const units = [];
// A unit that throws is named in the report as 'crashed', and the units after it still run.
const timed = (surface, draw) => units.push(async () => {
  const at = Date.now();
  const count = await guarded(failures, surface, draw);
  spent[surface] = { ms: (spent[surface]?.ms ?? 0) + Date.now() - at, seeds: count ?? '' };
});
if (!PRESSES_ONLY) {
  await timed('sheets', () => sheets(wanted));
  const visible = await visiblePanes();
  for (const surface of wanted) {
    if (surface in PANES) await timed(surface, () => panes(surface, visible));
    else if (surface === 'chief') await timed(surface, chief);
    else if (surface === 'sidebar') { await timed(surface, sidebar); await timed('defer dialog', deferDialog); }
    else await timed(surface, () => navPage(surface));
  }
}
await timed('first presses', () => firstPresses(wanted));
if (!PRESSES_ONLY) {
  await timed('outage', () => Promise.all(PAGE_KINDS.map(outageScenes)));
  await timed('lead taken back', () => leadTakenBack(wanted));
  await timed('pending presses', () => pendingPresses(wanted));
  await timed('show presses', () => showingPresses(wanted));
  if (wanted.includes('land')) await timed('read lags', tabWhileReadLags);
  // These scenes stand on the gallery's own seeds, which a file of seeds lacks.
  if (!process.env.UI_GALLERY_SEEDS) await timed('the Mac away', () => Promise.all([...PAGE_KINDS, 'mid'].map((kind) => awayScenes(kind, wanted))));
  if (wanted.includes('answer') && !process.env.UI_GALLERY_SEEDS) await timed('drawn pages', () => Promise.all(['desktop', 'phone', 'mid'].map(drawnPages)));
  if (wanted.includes('task') && !process.env.UI_GALLERY_SEEDS) {
    await timed('rests', () => Promise.all(PAGE_KINDS.map(restsOn)));
    await timed('cards', () => Promise.all(PAGE_KINDS.flatMap((kind) => [cardScenes(kind), chatCard(kind), threadViews(kind), showReturns(kind)])));
    await timed('picks', () => Promise.all([...PAGE_KINDS, 'light', 'light-phone'].map(pickScenes)));
    await timed('nobody on it', () => Promise.all(PAGE_KINDS.flatMap((kind) => [nobodyOn(kind), broughtAtWork(kind)])));
  }
}
await waves(() => inLanes(UNITS_AT_ONCE, units, async () => (unit) => unit()));
await closeBrowser(browser);
server.close();
await host.dispose();
captures.sort((a, b) => a.file.localeCompare(b.file));

const found = [...failures, ...findings(captures, moves, seeded)];
const notDrawn = rests();
if (captures.length === 0 && !PRESSES_ONLY && notDrawn.length === 0) found.push(`no capture: no surface matched ${only.join(', ')}`);
const seconds = (ms) => (ms / 1000).toFixed(1);
const over = captures.filter((c) => c.read.words > BUDGET[c.surface]);
writeReport(OUT, captures, moves, found, [
  ...notDrawn,
  ...(failed.length ? ['## Pictures of the failures that name none', '', failed.join(', '), ''] : []),
  ...(over.length ? ['## Over the word budget', '', ...over.map((c) => `- ${c.name} on ${c.surface}: ${c.read.words} words open, over ${BUDGET[c.surface]} (${c.file})`), ''] : []),
  '## Time per surface',
  '',
  `Up to ${UNITS_AT_ONCE} of these are drawn at once, so their times overlap.`,
  '',
  `Build and fixture host: ${seconds(built - started)} s. In all: ${seconds(Date.now() - started)} s.`,
  '',
  '| surface | seeds | captures | seconds |',
  '|---|---|---|---|',
  ...Object.entries(spent).map(([surface, { ms, seeds }]) => `| ${surface} | ${seeds} | ${captures.filter((c) => c.surface === surface).length} | ${seconds(ms)} |`),
  '',
  '## Time per scene',
  '',
  '| scene | seconds |',
  '|---|---|',
  ...[...times].sort((a, b) => b.ms - a.ms).map(({ label, ms }) => `| ${label} | ${seconds(ms)} |`),
]);
process.exit(found.length ? 1 : 0);
