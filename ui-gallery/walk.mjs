// walk.mjs - what the walks of visor's screens are written with: tests of Playwright Test (walk.spec.mjs lists them) on a
// fenced practice bb, which bin/press-walk opens, proves and names in the environment.
//
// A screen is an entry of `screens` in a file of ui-gallery/walk/: { [screen]: { reaches, walk } }. The file's `uncovered`
// says why a press or a state is walked by nobody, { [its id or name]: reason }, as bin/press-walk --list prints them. `reaches` lists the
// files whose change asks for its walk. `walk(tools)` declares the screen's tests, once for each width, so it awaits nothing:
//
//   press(target, ends)          a test that presses one thing once and checks where the user ends (Target and Ends below)
//   reads(state, ...words)       a test that opens a task's page and checks the words it shows
//   trial(name, on, work, more)  a test of the area's own: work(page, fault) on the sample's page, where fault(words) says
//                                what does not hold and goes on. more: { holds, timeout, set }, set(): what the sample's
//                                record needs first, and it may give back another path to open
//   after(work)                  runs after each test of the screen: it puts back what the tests wrote for the whole bb
//
// A test holds its sample, by Playwright's lock on the sample's thread, and what `holds` names beside it, so no other
// test touches either meanwhile. The failed act and the second tap of a press are not walked press by press: every press
// shares the code that answers them, which bb-plugin-visor/test/press.test.ts tests alone and the design system's lint holds
// each press to. A press that answers one of them in its own way has a trial for it, with the reason beside it.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { expect, test as base } from '@playwright/test';

const run = promisify(execFile);
const { PRESS_WALK_PORT: PORT, PRESS_WALK_ROOT: ROOT } = process.env;
const BASE = `http://127.0.0.1:${PORT}`;
const REGION = '[data-bb-plugin="visor"]';
/** The sidebar names every task, so what it shows says nothing of the page: a target there says sidebar: true. */
const SIDEBAR = ':is([data-testid="sidebar"], [data-slot="sidebar"], [data-sidebar="sidebar"])';
const placeOf = ({ sidebar = false } = {}) => (sidebar ? `${SIDEBAR} ${REGION}` : `${REGION}:not(${SIDEBAR} *)`);
const RPC = /\/api\/v1\/plugins\/visor\/rpc\/(\w+)/;
/** The most a press may take until what it ends in shows. It bounds the wait and judges no speed: with four tests at once the practice bb took over 3 s to answer a press (2026-12-28). */
const ENDS_MS = 10_000;
/** A page with no read in flight for this long is drawn: bb starts its sidebar's reads up to half a second after its page's. */
const QUIET_MS = 500;
/** What a page asks for in its first this long is what draws it. Past that, a read is of a change some other walk made: on a busy practice bb they follow each other with no quiet between (2026-12-27). */
const ASKED_MS = 4000;
/** What the list says until its first read of the tasks lands: on a busy Mac the page can be quiet before that read starts. */
const FIRST_READ = /^Reading the tasks/;
/** The most a page may take to draw, and a session to come to rest. */
const DRAW_MS = 30_000;
/** The most a test waits at its end for what it asked of the server. */
const LANDS_MS = 5000;
/** Between two looks at the page. */
const LOOK_MS = 50;
/** Between the taps of a user who taps twice: a double click's own bound on macOS is 500 ms. */
const TWICE_MS = 120;

const samples = JSON.parse(fs.readFileSync(path.join(ROOT, 'tasks.json'), 'utf8'));
/** The states no real bb can be put in, which bin/press-walk --list prints with the reason of each (practice/seeds.mjs). */
export const noSample = new Set(JSON.parse(fs.readFileSync(path.join(ROOT, 'states.json'), 'utf8')).uncovered.map(({ state }) => state));
/** The chief's thread in the practice bb. */
const { chief } = JSON.parse(fs.readFileSync(path.join(ROOT, 'seeded.json'), 'utf8'));
const byState = Object.fromEntries(Object.entries(samples).filter(([, each]) => each.state).map(([name, each]) => [each.state, name]));
const sampleOf = (name) => {
  const found = samples[name] ?? samples[byState[name]];
  if (!found) throw new Error(`no sample or state is named ${name}`);
  return found;
};
const isPath = (on) => on.startsWith('/');

/** What the practice bb answers. Each call has a connection of its own: bb closes one left open for 5 s, at times just as the next call goes out on it. */
const ask = async (address, method = 'GET', body = undefined) => (await fetch(`${BASE}/api/v1/${address}`, { headers: { 'content-type': 'application/json', connection: 'close' }, method, body: JSON.stringify(body) })).json();
const bb = async (...args) => (await run(path.join(import.meta.dirname, '..', 'bin', 'practice-fence'), ['run', PORT, path.join(ROOT, 'tree/bin/practice-bb'), 'bb', ...args], { maxBuffer: 1 << 26 })).stdout;
async function rpc(name, input) {
  const answer = await ask(`plugins/visor/rpc/${name}`, 'POST', input);
  if (!answer.ok) throw new Error(`${name}: ${JSON.stringify(answer).slice(0, 300)}`);
  return answer.result;
}
/** Sets a sample's record as `bb visor set` does, asked of the practice bb as its command line asks: that command is a process of its own, and each test sets a sample. */
async function set(on, record) {
  const argv = ['set', sampleOf(on).thread, JSON.stringify(record)];
  const said = await ask('plugins/visor/cli', 'POST', { argv });
  if (said.exitCode !== 0) throw new Error(`bb visor set ${on}: ${JSON.stringify(said).slice(0, 300)}`);
}
/** The presses that the plugin answers before their message reaches the session: those its server wraps in `kept`. */
const TOLD_LATER = new Set([...fs.readFileSync(path.join(import.meta.dirname, '../bb-plugin-visor/server.ts'), 'utf8').matchAll(/^\s*(\w+): kept\(/gm)].map(([, name]) => name));
if (TOLD_LATER.size === 0) throw new Error('bb-plugin-visor/server.ts wraps no press in kept: the walks cannot tell which message comes late');
const inApp = path.join(import.meta.dirname, '../bb-plugin-visor/app');
const appCode = fs.readdirSync(inApp, { recursive: true }).filter((file) => /\.tsx?$/.test(file)).map((file) => fs.readFileSync(path.join(inApp, file), 'utf8')).join('\n');
/** The calls a page makes with no press: its reads, which go through ask, useKept and useKeptRead, and what it notes as the user sees it. */
const BY_ITSELF = new Set([...[...appCode.matchAll(/\b(?:ask|useKept|useKeptRead)\("(\w+)"/g)].map(([, name]) => name), 'change_read', 'seen_set', 'slack_seen', 'visit_left', 'visit_touch']);
/** What a press says in place of its label while its act runs. Its label is then gone, and nothing ended. */
const WORKS = ['Working…', 'Ending…', 'Taking it back'];
for (const words of WORKS) if (!appCode.includes(`"${words}"`)) throw new Error(`bb-plugin-visor/app no longer says ${words}: the walks cannot tell that a press still works`);
const STILL_WORKS = new RegExp(`^(${WORKS.join('|')})$`, 'm');
/** When these pages last made a press whose message comes after its answer, or 0. One that failed sends none. */
async function toldLast(pages) {
  const acts = pages.flatMap(({ net }) => (net?.acts ?? []).filter(({ name }) => TOLD_LATER.has(name)).map((act) => ({ ...act, over: !net.asked.has(act.request) })));
  const made = await Promise.all(acts.map(async ({ request, at, over }) => (!over || (await request.response().catch(() => null))?.ok() ? at : 0)));
  return Math.max(0, ...made);
}
const threadOf = (id) => ask(`threads/${id}`);
/** The last turn a thread was asked for, and whether it is over: its status can say that it rests before that turn starts. */
async function lastTurn(id) {
  const turns = (await ask(`threads/${id}/events?limit=20&order=desc`)).filter(({ type }) => type === 'client/turn/requested' || type === 'turn/completed');
  const asked = turns.find(({ type }) => type === 'client/turn/requested');
  return { at: asked?.createdAt ?? 0, byUser: asked?.data.initiator === 'user', over: turns.length === 0 || turns[0].type === 'turn/completed' };
}
/** Whether the plugin sends a session on once it rests, as its sendOn reads the task (domains/sessions/index.ts). */
async function isSentOn(id) {
  const { moveOf } = await import(path.join(import.meta.dirname, '../bb-plugin-visor/read/move.ts'));
  const task = await rpc('task_get', { threadId: id });
  const next = task && moveOf(task, { working: false, pending: false });
  return next?.group === 'needs-you' && next.action !== null && !next.fact;
}
/**
 * Waits until a sample's session rests for good after a test: the message of its last press came, that turn is over, and so
 * is the one the plugin then sends it on with, which came up to 4 s after the first on a busy practice bb (2026-12-28).
 * A closed task is told nothing.
 */
async function restsAgain(id, began, told) {
  const closed = async () => Boolean((await threadOf(id)).archivedAt);
  await until(async () => (await lastTurn(id)).at >= told || (await closed()));
  await until(async () => {
    const { at, byUser, over } = await lastTurn(id);
    return over && (at < began || !byUser || (await closed()) || !(await isSentOn(id)));
  });
}
/** Sets the pull requests of a sample as they began: the stand-in keeps what a press did to one in a file of its own. */
const freshPulls = (task) => { for (const { number } of task?.opened ?? []) fs.rmSync(path.join(ROOT, 'pulls', `${number}.json`), { force: true }); };
/** Whether something holds within a time. */
const until = async (holds, ms = ENDS_MS) => {
  const end = Date.now() + ms;
  while (!(await holds())) { if (Date.now() > end) return false; await new Promise((done) => { setTimeout(done, LOOK_MS); }); }
  return true;
};

/** Sets a sample as it began: its thread at rest, or in its scene, open or archived, and its record. Gives back when its last turn before that was asked for. */
async function fresh(name) {
  const { thread: id, task, line, live, archive } = sampleOf(name);
  const now = await threadOf(id);
  if (now.archivedAt) await bb('thread', 'unarchive', id);
  if (!live && !['idle', 'error', 'pending'].includes(now.status)) await bb('thread', 'stop', id);
  // It can read as at rest before a turn it was asked for starts, as the plugin can have sent it on after the last test, and while a stopped turn still ends.
  const rests = async () => ['error', 'pending'].includes(now.status) || ((await threadOf(id)).status === 'idle' && (await lastTurn(id)).over);
  let at = 0;
  // A message the plugin was sending as the sample was set came all the same: its turn is let end, and the sample set again.
  const undisturbed = async () => {
    if (!live && !(await until(rests, DRAW_MS))) throw new Error(`${name} never came to rest`);
    ({ at } = await lastTurn(id));
    freshPulls(task);
    if (task) await set(name, task);
    return live || (await lastTurn(id)).at === at;
  };
  if (!(await until(undisturbed, DRAW_MS))) throw new Error(`${name} got a turn each time it was set`);
  await rpc('seen_set', { threadId: id, keys: [], waits: [] });
  if (live && live !== 'fails' && now.status === 'idle') await bb('thread', 'tell', id, line);
  if (archive) await bb('thread', 'archive', id);
  return at;
}

/** What a call names of one sample alone: its command's ticket (practice/seeds.mjs) and its pull requests. */
const OF_ONE = /SHOP-12\d{3}|demo\/shop\/pull\/\d+/g;
/** Whether a call can be of this sample: tests side by side share the stand-ins. */
const canBeOf = (on, call) => {
  const named = call.args.join(' ').match(OF_ONE) ?? [];
  const task = named.length > 0 && !isPath(on) ? JSON.stringify(sampleOf(on).task) : null;
  return task === null || named.every((each) => task.includes(each));
};
/** The calls the stand-ins took since a count of them. */
const calls = (since = 0) => {
  const file = path.join(ROOT, 'calls.ndjson');
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).slice(since).map((line) => JSON.parse(line)) : [];
};

const matches = (text, wanted) => (wanted instanceof RegExp ? wanted.test(text) : text.includes(wanted));
const shown = (page, place = placeOf()) => page.evaluate((regions) => [...document.querySelectorAll(regions)].map((each) => each.innerText).join('\n'), place);
const listOf = (value) => (value === undefined || value === null ? [] : [value].flat());
/** What a request asks bb for, with no id in it. */
const asks = (request) => new URL(request.url()).pathname.replace(/^\/api\/v1\//, '').replace(/\b[a-z]+_[a-z0-9]{10}\b/g, '<id>');

/**
 * Playwright clicks faster than a hand, and visor takes the second tap of a double one (app/ui/tap.ts): each click of a
 * test is a second after the last one for the page, until `twice` taps as a hurried finger does.
 */
const asSlowAsAHand = () => {
  let gap = 0;
  addEventListener('click', (event) => {
    if (!window.walkTapsTwice) gap += 1000;
    Object.defineProperty(event, 'timeStamp', { value: event.timeStamp + gap });
  }, true);
};

/** The test that runs now in this worker: its browser context, what it reached outside the practice bb, and what its pages threw. */
let now = null;
const test = base.extend({
  walked: [async ({ context }, use, info) => {
    /** The presses of the code that ran (practice/presses.mjs), by id. */
    const ran = new Set();
    now = { context, left: [], thrown: [] };
    const { left, thrown } = now;
    await context.exposeFunction('visorPressed', (id) => { ran.add(id); });
    await context.addInitScript(asSlowAsAHand);
    context.on('request', (request) => { if (!request.url().startsWith(BASE)) left.push(request.url()); });
    await use(now);
    // A read still on its way through a route of the test would fail it once the page is gone.
    for (const page of context.pages()) await page.unrouteAll({ behavior: 'ignoreErrors' });
    info.annotations.push({ type: 'pressed', description: JSON.stringify([...ran]) });
    expect.soft(thrown, 'what the page threw').toEqual([]);
  }, { auto: true }],
});

const addressOf = (on) => (isPath(on) ? on : `/plugins/visor/task/${sampleOf(on).thread}`);

/** A page on a sample's page (by its name or its state) or on a path of bb, drawn. from: the path the user was on before it, for Back. */
async function open(on, from = null) {
  const page = await now.context.newPage();
  // A read asked again is no part of the drawing: on a busy practice bb each test's change has every open page read again.
  const net = { read: new Set(), flying: new Set(), asked: new Map(), last: Date.now(), acts: [] };
  const { thrown } = now;
  page.on('pageerror', (error) => thrown.push(error.message.slice(0, 200)));
  page.on('request', (request) => {
    net.asked.set(request, Date.now());
    if (!RPC.test(request.url())) return;
    net.acts.push({ name: RPC.exec(request.url())[1], request, at: Date.now() });
    const what = `${request.url()} ${request.postData()}`;
    if (net.read.has(what)) return;
    net.read.add(what);
    net.flying.add(request);
    net.last = Date.now();
  });
  for (const event of ['requestfinished', 'requestfailed']) page.on(event, (request) => { if (net.flying.delete(request)) net.last = Date.now(); net.asked.delete(request); });
  // A move within the page fires it too: the page it leads to is drawn anew, and may ask for nothing new.
  page.on('framenavigated', (frame) => { if (frame === page.mainFrame()) { net.read.clear(); net.last = Date.now(); } });
  page.net = net;
  await page.goto(from ?? addressOf(on));
  await settled(page);
  if (from !== null) {
    await page.evaluate((to) => { history.pushState({ idx: (history.state?.idx ?? 0) + 1, key: crypto.randomUUID(), usr: null }, '', to); dispatchEvent(new PopStateEvent('popstate', { state: history.state })); }, addressOf(on));
    await settled(page);
  }
  return page;
}
async function settled(page) {
  await page.locator(REGION).first().waitFor({ state: 'attached', timeout: DRAW_MS });
  const drawnBy = Date.now() + ASKED_MS;
  const landed = () => page.net.flying.size === 0 ? Date.now() - page.net.last > QUIET_MS : Date.now() > drawnBy && [...page.net.flying].every((request) => page.net.asked.get(request) > drawnBy);
  const drew = await until(async () => landed() && (await page.locator(`${REGION} :is([aria-label="Loading"], [data-waits])`).count()) === 0 && (await page.locator(REGION).getByText(FIRST_READ).count()) === 0, DRAW_MS);
  if (!drew) throw new Error(`the page did not draw in ${DRAW_MS} ms: ${[...page.net.asked].map(([each, at]) => `${asks(each)} for ${Date.now() - at} ms`).join(', ')}`);
}

/** The tools of one width. Every width's tests are declared in each worker, so the width is given and not read. */
export function toolsAt(width) {
  const phone = width === 'phone';
  const hit = (thing) => (phone ? thing.tap() : thing.click());
  const thingOf = (page, { press: of, role = 'button', sidebar }) => (typeof of === 'function' ? of(page) : page.locator(placeOf({ sidebar })).getByRole(role, { name: of })).filter({ visible: true }).first();

  /**
   * Presses a thing and gives back whether it took the mark under the finger (app/ui/pressed.ts); true for what bb draws
   * and for a text field, which visor does not mark. The mark is gone again before the page can be asked, so the page keeps that it was there.
   */
  async function hitMarked(page, thing) {
    await thing.evaluate((el, region) => {
      window.walkMarked = el.closest(region) === null || el.matches('textarea, input:not([type=checkbox], [type=radio])');
      const marks = ({ target }) => target.hasAttribute('data-pressed') && (target.contains(el) || el.contains(target));
      new MutationObserver((changes) => { window.walkMarked ||= changes.some(marks); }).observe(el.getRootNode(), { subtree: true, attributeFilter: ['data-pressed'] });
    }, REGION);
    await hit(thing);
    return page.evaluate(() => window.walkMarked);
  }

  /** Taps one place twice, as a hurried finger does, whatever stands there the second time. */
  async function twice(page, thing) {
    await thing.scrollIntoViewIfNeeded();
    const { x, y, width: wide, height } = await thing.boundingBox();
    await page.evaluate(() => { window.walkTapsTwice = true; });
    const point = phone ? page.touchscreen.tap.bind(page.touchscreen) : page.mouse.click.bind(page.mouse);
    await point(x + wide / 2, y + height / 2);
    await page.waitForTimeout(TWICE_MS);
    await point(x + wide / 2, y + height / 2);
  }

  /** What does not hold yet of where a press ends. */
  async function missing(page, ends, on, callsBefore) {
    const text = await shown(page, placeOf(ends));
    const faults = [];
    for (const wanted of listOf(ends.shows)) if (!matches(text, wanted)) faults.push(`does not show ${wanted}`);
    for (const gone of listOf(ends.gone)) if (matches(text, gone)) faults.push(`still shows ${gone}`);
    const at = new URL(page.url()).pathname;
    if (ends.at && !matches(at, ends.at)) faults.push(`is at ${at}, not at ${ends.at}`);
    if (ends.leaves && !now.left.some((url) => matches(url, ends.leaves))) faults.push(`opened no ${ends.leaves}`);
    if (ends.record && !ends.record(await rpc('task_get', { threadId: sampleOf(on).thread }))) faults.push('the task record does not hold it');
    for (const wanted of listOf(ends.calls)) if (!calls(callsBefore).some((call) => call.failed === null && canBeOf(on, call) && matches([call.tool, ...call.args].join(' '), wanted))) faults.push(`no stand-in did ${wanted}`);
    return faults;
  }

  /** What is not over yet of the press itself: its call has no answer that it was done, or the page says that it works. */
  async function unfinished(page, ends, actsBefore) {
    const faults = STILL_WORKS.test(await shown(page, REGION)) ? ['still says that it works'] : [];
    const made = page.net.acts.slice(actsBefore);
    if (!ends.act) return [...faults, ...made.filter(({ name }) => !BY_ITSELF.has(name)).map(({ name }) => `made the call ${name}, which its walk does not name`)];
    // The first one is the press's own: a page can read the same again at each change of another test, and one of those reads is then always on its way.
    const own = made.find(({ name }) => name === ends.act);
    if (!own) faults.push(`made no call ${ends.act}, but ${made.map(({ name }) => name).join(', ') || 'none'}`);
    else if (page.net.asked.has(own.request)) faults.push(`${ends.act} has no answer yet`);
    else if (!(await own.request.response().catch(() => null))?.ok()) faults.push(`${ends.act} failed`);
    return faults;
  }

  /** A test on a sample, or on a path of bb, held for itself and set anew. */
  const it = (name, on, { kind, holds = [], timeout = null }, work) => {
    const lock = [...holds, ...(isPath(on) ? [] : [sampleOf(on).thread])];
    test(name, { ...(lock.length > 0 ? { lock } : {}), annotation: [{ type: 'kind', description: kind }, { type: 'on', description: on }] }, async () => {
      if (timeout) test.setTimeout(timeout);
      const turnAt = isPath(on) ? null : await fresh(on);
      const began = Date.now();
      try { await work(turnAt); } finally {
        // The next test sets the sample anew: what this one asked of the server lands before.
        const asked = now.context.pages().flatMap((page) => [...(page.net?.asked.keys() ?? [])]).filter((request) => request.method() === 'POST');
        await Promise.race([Promise.all(asked.map((request) => request.response().catch(() => null))), new Promise((done) => { setTimeout(done, LANDS_MS); })]);
        if (!isPath(on) && !sampleOf(on).live) {
          await restsAgain(sampleOf(on).thread, began, await toldLast(now.context.pages()));
        }
      }
    });
  };

  /**
   * Target: { name, on, steps, press, role, sidebar, holds }. on: the sample, by its name or its state, or a path. steps(page):
   * what comes before the press, such as an option picked. press: the thing's name (a string or a RegExp) or (page) => locator.
   * holds: what the test writes or reads for the whole bb, by name.
   * Ends: where the user is once the call is answered and the page no longer says that it works. Some of it must not hold before the press, or a dead press would pass.
   *   act      the plugin's call the press makes; null when it only moves the user, and never left out
   *   sidebar  true when the words are looked for in bb's sidebar, not on the page
   *   shows, gone   words the page shows, or no longer shows; at: the path; leaves: an address outside bb
   *   says     words that show for a while only, as the line at a phone's foot: seen once after the press is enough
   *   record(task)  whether the task's record holds it; calls: the stand-in's call, such as /^acli jira/
   *   kept()   checks what the press left in the store, once the press is over
   */
  const press = (target, ends) => it(target.name, target.on, { kind: 'press', holds: target.holds }, async () => {
    if (ends.act === undefined) throw new Error('its walk says no act: name the call it makes, or null');
    const page = await open(target.on);
    await target.steps?.(page);
    const thing = thingOf(page, target);
    await expect(thing, `${target.press} stands there to press`).toBeVisible();
    const [callsBefore, actsBefore] = [calls().length, page.net.acts.length];
    let unsaid = new Set(listOf(ends.says));
    const ended = async () => {
      const text = unsaid.size > 0 ? await shown(page, placeOf(ends)) : '';
      for (const words of unsaid) if (matches(text, words)) unsaid.delete(words);
      return [...(await missing(page, ends, target.on, callsBefore)), ...[...unsaid].map((words) => `never said ${words}`)];
    };
    expect(await ended(), 'something of its end does not hold before the press, or a dead press would pass').not.toEqual([]);
    unsaid = new Set(listOf(ends.says));
    const marked = await hitMarked(page, thing);
    expect.soft(marked, 'a mark shows under the finger').toBe(true);
    await expect.poll(async () => [...(await ended()), ...(await unfinished(page, ends, actsBefore))], { message: 'where the press ends', timeout: ENDS_MS, intervals: [LOOK_MS] }).toEqual([]);
    await ends.kept?.();
  });

  /** The words a task's page shows in a state (or a sample): each a string or a RegExp, or { not } for words it must not show. */
  const reads = (state, ...words) => it(state, state, { kind: 'state' }, async (turnAt) => {
    const page = await open(state);
    let text = await shown(page);
    const turned = async (since) => !sampleOf(state).live && (await lastTurn(sampleOf(state).thread)).at !== since;
    // The plugin sends a session on some 20 seconds after its sample is set, and a message on its way at the set comes too: the page is then of another state.
    if (await turned(turnAt)) {
      const again = await fresh(state);
      await page.reload();
      await settled(page);
      text = await shown(page);
      expect(await turned(again), 'its session got a turn while the page was read, twice').toBe(false);
    }
    const faults = words.flatMap((each) => (each.not ? (matches(text, each.not) ? [`shows ${each.not}`] : []) : matches(text, each) ? [] : [`does not show ${each}`]));
    expect(faults, 'the words of the page').toEqual([]);
  });

  const trial = (name, on, work, { kind = 'press', holds, timeout, set: before = null } = {}) => it(name, on, { kind, holds, timeout }, async () => {
    const [at, from] = (await before?.()) ?? [on];
    await work(await open(at, from), (words) => expect.soft(words, name).toBeNull());
  });

  return { press, reads, trial, after: (work) => test.afterEach(work), open, settled, fresh, set, threadOf, shown, hit, twice, until, bb, rpc, calls, task: (name) => sampleOf(name).task, thread: (name) => sampleOf(name).thread, chief, width, phone };
}

/** Whether each state of the model stands in the practice bb: the same record and thread give the move the model reads. */
export function statesStand(name, states) {
  test(name, { lock: '-exclusive-', annotation: { type: 'kind', description: 'states' } }, async () => {
    const plugin = path.join(import.meta.dirname, '../bb-plugin-visor');
    const { taskSchema } = await import(path.join(plugin, 'model/index.ts'));
    const { moveOf, threadStateOf } = await import(path.join(plugin, 'read/move.ts'));
    const [turnWaits, slotWaits] = [await rpc('turn_waits', null), await rpc('slot_waits', null)];
    // bb says that a card waits, and what runs in the background, in a list of threads alone, which leaves archived ones out.
    const listed = new Map((await ask(`threads?limit=${Object.keys(samples).length + 1}`)).map((each) => [each.id, each]));
    expect.soft(states.map((each) => each.name).filter((state) => !byState[state]), 'the states with no sample, and no reason in practice/seeds.mjs').toEqual([]);
    for (const { name: state, task, thread } of states) {
      const sample = samples[byState[state]];
      if (!sample) continue;
      const held = listed.get(sample.thread) ?? (await threadOf(sample.thread));
      const facts = { ...held, runtimeStatus: held.runtime?.displayStatus, activity: { backgroundCommands: held.activity?.activeBackgroundCommandCount, backgroundAgents: held.activity?.activeBackgroundAgentCount } };
      const slot = slotWaits.find((wait) => wait.threadId === sample.thread);
      const real = threadStateOf(facts, held.archivedAt !== null, slot ? { holder: slot.holder, since: slot.since } : null, turnWaits.find((wait) => wait.threadId === sample.thread) ?? null);
      const record = await rpc('task_get', { threadId: sample.thread });
      // The sample's record is the model's with its times moved to now, and another task holds the slot here.
      const model = { ...thread, slotWait: thread.slotWait && real.slotWait };
      expect.soft(thread.slotWait && !real.slotWait, `${state}: the model waits for the slot, and so must the practice bb`).toBeFalsy();
      const says = (move) => `${move.group}: ${move.text}`;
      expect.soft(says(moveOf(record, real)), `${state}: the practice bb reads as the model does`).toBe(says(moveOf(task && taskSchema.parse(sample.task), model)));
    }
  });
}
