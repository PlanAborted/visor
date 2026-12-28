// walk.mjs - presses visor's screens in a real browser on a fenced practice bb, and writes down where each press ends.
// bin/press-walk opens that bb, proves its fence and runs this.
//
//   node --import <plugin>/test/support/ts-resolve.mjs walk.mjs <port> <practice folder> <out> [screen ...]
//
// A screen is an entry of `screens` in a file of ui-gallery/walk/: { [screen]: { reaches, walk } }. The file's `uncovered`
// says why a press or a state is walked by nobody, { [its id or name]: reason }, as bin/press-walk --list prints them. `reaches` lists the
// files whose change asks for its walk. `walk(tools)` runs once at each width, with these tools:
//
//   press(target, ends)   presses one thing and checks where the user ends (Target and Ends below)
//   reads(state, words)   opens a task's page and checks the words it shows
//   record(result)        writes down a result of the area's own: { name, faults: [], ...}
//   inTime(what, work)    runs work of the area's own unless the time is up, and then names it as left; press and reads do so by themselves
//   hold(on, work)        runs work of the area's own on a sample that no other walk touches meanwhile, on its page
//                         from open(on), after fresh(on) set it anew. press and reads hold their sample by themselves:
//                         one inside a hold of the same sample would wait for ever
//
// A press is pressed three times, each on its sample set anew: once while its act fails, once as a user does, with a
// reload and then Back, and once twice in a row. One with no act, which only moves the user, has the middle one alone.
// PRESS_WALK_BRIEF keeps the user's one press alone, for bin/check, and PRESS_WALK_UNTIL (ms) is when a walk starts no
// more: what it leaves is named. It writes <out>/results.json, and exits 1 on a fault, or when the time let it walk nothing.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { chromium } from 'playwright-core';

const run = promisify(execFile);
const [PORT, ROOT, OUT, ...only] = process.argv.slice(2);
const HERE = import.meta.dirname;
const BASE = `http://127.0.0.1:${PORT}`;
const REGION = '[data-bb-plugin="visor"]';
/** The sidebar names every task, so what it shows says nothing of the page: a target there says sidebar: true. */
const SIDEBAR = ':is([data-testid="sidebar"], [data-slot="sidebar"], [data-sidebar="sidebar"])';
const placeOf = ({ sidebar = false } = {}) => (sidebar ? `${SIDEBAR} ${REGION}` : `${REGION}:not(${SIDEBAR} *)`);
const RPC = /\/api\/v1\/plugins\/visor\/rpc\/(\w+)/;
const WIDTHS = { desk: { viewport: { width: 1440, height: 900 } }, phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } };
const BRIEF = Boolean(process.env.PRESS_WALK_BRIEF);
const UNTIL = Number(process.env.PRESS_WALK_UNTIL ?? Infinity);
/** Where the user was before the page a press is on. */
const BEFORE = '/plugins/visor/overview';
/** The most a press may take until what it ends in shows, unless its Ends say more: past it a user presses again. */
const SOON_MS = 3000;
/** A page with no read in flight for this long is drawn: bb starts its sidebar's reads up to half a second after its page's. */
const QUIET_MS = 500;
/** What a page asks for in its first this long is what draws it. Past that, a read is of a change some other walk made: on a busy practice bb they follow each other with no quiet between (2026-12-27). */
const ASKED_MS = 4000;
/** What the list says until its first read of the tasks lands: on a busy Mac the page can be quiet before that read starts. */
const FIRST_READ = /^Reading the tasks/;
/** The most a page may take to draw, and a session to come to rest. */
const DRAW_MS = 30_000;
/** The most a walk waits for a sample another one presses: a press of three passes takes 15 s, and longer on a busy Mac. */
const HELD_MS = 120_000;
/** The screens walked side by side, a width each: the practice bb is one server, and a walk times its presses. */
const AT_ONCE = 4;
/** Between two looks at the page. */
const LOOK_MS = 50;
/** Between the presses of a user who presses twice: a double click's own bound on macOS is 500 ms. */
const TWICE_MS = 120;

const samples = JSON.parse(fs.readFileSync(path.join(ROOT, 'tasks.json'), 'utf8'));
const byState = Object.fromEntries(Object.entries(samples).filter(([, each]) => each.state).map(([name, each]) => [each.state, name]));
const sampleOf = (name) => {
  const found = samples[name] ?? samples[byState[name]];
  if (!found) throw new Error(`no sample or state is named ${name}`);
  return found;
};

const bb = async (...args) => (await run(path.join(HERE, '..', 'bin', 'practice-fence'), ['run', PORT, path.join(ROOT, 'tree/bin/practice-bb'), 'bb', ...args], { maxBuffer: 1 << 26 })).stdout;
async function rpc(name, input) {
  const answer = await (await fetch(`${BASE}/api/v1/plugins/visor/rpc/${name}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) })).json();
  if (!answer.ok) throw new Error(`${name}: ${JSON.stringify(answer).slice(0, 300)}`);
  return answer.result;
}
/** bb visor <argv>, asked of the practice bb as its command line asks: that command is a process of its own, and a walk sets a sample at each press. */
async function visor(...argv) {
  const said = await (await fetch(`${BASE}/api/v1/plugins/visor/cli`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ argv }) })).json();
  if (said.exitCode !== 0) throw new Error(`bb visor ${argv.slice(0, 2).join(' ')}: ${JSON.stringify(said).slice(0, 300)}`);
}
const threadOf = async (id) => (await fetch(`${BASE}/api/v1/threads/${id}`)).json();
/** Sets the pull requests of a sample as they began: the stand-in keeps what a press did to one in a file of its own. */
const freshPulls = (task) => { for (const { number } of task?.opened ?? []) fs.rmSync(path.join(ROOT, 'pulls', `${number}.json`), { force: true }); };
const until = async (holds, ms) => {
  const end = Date.now() + ms;
  while (!(await holds())) { if (Date.now() > end) return false; await new Promise((done) => setTimeout(done, LOOK_MS)); }
  return true;
};

/** Sets a sample as it began: its thread at rest, or in its scene, open or archived, and its record. */
async function fresh(name) {
  const { thread: id, task, line, live, archive } = sampleOf(name);
  const now = await threadOf(id);
  if (now.archivedAt) await bb('thread', 'unarchive', id);
  if (!live && !['idle', 'error', 'pending'].includes(now.status)) {
    await bb('thread', 'stop', id);
    if (!(await until(async () => (await threadOf(id)).status === 'idle', DRAW_MS))) throw new Error(`${name} never came to rest`);
  }
  freshPulls(task);
  if (task) await visor('set', id, JSON.stringify(task));
  await rpc('seen_set', { threadId: id, keys: [], waits: [] });
  if (live && live !== 'fails' && now.status === 'idle') await bb('thread', 'tell', id, line);
  if (archive) await bb('thread', 'archive', id);
}

/**
 * The work that holds each thread now: both widths, and screens side by side, press the same samples, one at a time. A
 * walk beside this one on the same bb (press-walk --on) holds it by a link that names its process.
 */
const holders = new Map();
const LOCKS = path.join(ROOT, 'held');
const runs = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
async function alone(key, work) {
  const lock = path.join(LOCKS, key);
  fs.mkdirSync(LOCKS, { recursive: true });
  const taken = await until(() => {
    try { fs.symlinkSync(String(process.pid), lock); return true; } catch { /* held */ }
    try { if (!runs(Number(fs.readlinkSync(lock)))) fs.unlinkSync(lock); } catch { /* let go meanwhile */ }
    return false;
  }, HELD_MS);
  if (!taken) throw new Error(`another walk held ${key} for ${HELD_MS} ms`);
  try { return await work(); } finally { fs.unlinkSync(lock); }
}
/** Runs work while no other holds the sample; a path of bb is held by nobody. */
function hold(on, work) {
  const key = on.startsWith('/') ? null : sampleOf(on).thread;
  if (key === null) return work();
  const mine = (holders.get(key) ?? Promise.resolve()).then(() => alone(key, work));
  holders.set(key, mine.catch(() => {}));
  return mine;
}

/** What a call names of one sample alone: its command's ticket (practice/seeds.mjs) and its pull requests. */
const OF_ONE = /SHOP-12\d{3}|demo\/shop\/pull\/\d+/g;
/** Whether a call can be of this sample: walks side by side share the stand-ins. */
const canBeOf = (on, call) => {
  const named = call.args.join(' ').match(OF_ONE) ?? [];
  const task = named.length > 0 && !on.startsWith('/') ? JSON.stringify(sampleOf(on).task) : null;
  return task === null || named.every((each) => task.includes(each));
};
/** The calls the stand-ins took since a count of them. */
const calls = (since = 0) => {
  const file = path.join(ROOT, 'calls.ndjson');
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).slice(since).map((line) => JSON.parse(line)) : [];
};

const matches = (text, wanted) => (wanted instanceof RegExp ? wanted.test(text) : text.includes(wanted));
const shown = (page, place = placeOf()) => page.evaluate((regions) => [...document.querySelectorAll(regions)].map((each) => each.innerText).join('\n'), place);
const listOf = (value) => (value === undefined || value === null ? [] : Array.isArray(value) ? value : [value]);

const results = [];
/** What was left when the time was up. */
const late = [];
const inTime = (what, work) => (Date.now() < UNTIL ? work() : void late.push(what));
const faultsOf = (result) => result.faults ?? [];
/** What an error says: its first line, and the end of Playwright's log of what it waited for. */
const saidOf = (cause) => {
  const [first, ...log] = cause.message.split('\n').map((line) => line.trim()).filter(Boolean);
  return [first, ...log.slice(-3)].join(' ');
};
/** What a request asks bb for, with no id in it. */
const asks = (request) => new URL(request.url()).pathname.replace(/^\/api\/v1\//, '').replace(/\b[a-z]+_[a-z0-9]{10}\b/g, '<id>');
/** The calls of the plugin that bb took longer to answer than a press may. */
const slowReads = [];

async function toolsAt(browser, width, screen) {
  const phone = Boolean(WIDTHS[width].isMobile);
  const context = await browser.newContext({ ...WIDTHS[width], colorScheme: 'dark' });
  context.setDefaultTimeout(DRAW_MS);
  /** The presses of the code that ran since the last result (practice/presses.mjs), by id. */
  const ran = [];
  await context.exposeFunction('visorPressed', (id) => { ran.push(id); });
  /** The addresses outside the practice bb that a page asked for: each is refused. */
  const left = [];
  await context.route((url) => url.origin !== BASE && !['data:', 'blob:'].includes(url.protocol), (route) => { left.push(route.request().url()); return route.abort(); });

  function record(result) {
    const full = { screen, width, ...result, pressed: [...new Set(ran)], ok: faultsOf(result).length === 0 };
    ran.length = 0;
    results.push(full);
    console.log(`${full.ok ? 'ok   ' : 'FAULT'} ${screen} ${width} ${full.name}${full.soonMs === undefined || full.soonMs === null ? '' : ` (${full.soonMs} ms)`}${faultsOf(result).map((each) => `\n        ${each}`).join('')}`);
    return full;
  }

  const addressOf = (on) => (on.startsWith('/') ? on : `/plugins/visor/task/${sampleOf(on).thread}`);

  /** A page on a sample's page (by its name or its state) or on a path of bb, drawn. from: the path the user was on before it, for Back. */
  async function open(on, from = null) {
    const page = await context.newPage();
    // A walk that gives its steps less time gives a page load no less: on a busy Mac one took over 10 s (2026-12-27).
    page.setDefaultNavigationTimeout(DRAW_MS);
    const net = { flying: new Set(), asked: new Map(), last: Date.now(), acts: [], thrown: [] };
    page.on('pageerror', (error) => net.thrown.push(error.message.slice(0, 200)));
    page.on('request', (request) => { net.asked.set(request, Date.now()); if (RPC.test(request.url())) { net.flying.add(request); net.last = Date.now(); net.acts.push({ name: RPC.exec(request.url())[1], request }); } });
    for (const event of ['requestfinished', 'requestfailed']) page.on(event, (request) => {
      if (net.flying.delete(request)) net.last = Date.now();
      net.asked.delete(request);
      // From when it was sent: the browser sends six at once, and a slow answer holds the others back.
      const { requestStart, responseStart } = request.timing();
      const ms = Math.round(responseStart - requestStart);
      if (ms > SOON_MS && RPC.test(request.url())) slowReads.push({ name: asks(request), ms });
    });
    page.net = net;
    await page.goto(`${BASE}${from ?? addressOf(on)}`);
    await settled(page);
    if (from !== null) {
      await page.evaluate((to) => { history.pushState({ idx: (history.state?.idx ?? 0) + 1, key: crypto.randomUUID(), usr: null }, '', to); dispatchEvent(new PopStateEvent('popstate', { state: history.state })); }, addressOf(on));
      await settled(page);
    }
    return page;
  }
  async function settled(page) {
    await page.locator(REGION).first().waitFor({ state: 'attached' });
    const drawnBy = Date.now() + ASKED_MS;
    const landed = () => page.net.flying.size === 0 ? Date.now() - page.net.last > QUIET_MS : Date.now() > drawnBy && [...page.net.flying].every((request) => page.net.asked.get(request) > drawnBy);
    const drew = await until(async () => landed() && (await page.locator(`${REGION} [aria-label="Loading"]`).count()) === 0 && (await page.locator(REGION).getByText(FIRST_READ).count()) === 0, DRAW_MS);
    if (!drew) throw new Error(`the page did not draw in ${DRAW_MS} ms: ${[...page.net.asked].map(([each, at]) => `${asks(each)} for ${Date.now() - at} ms`).join(', ')}`);
  }
  const thingOf = (page, { press: of, role = 'button', sidebar }) => (typeof of === 'function' ? of(page) : page.locator(placeOf({ sidebar })).getByRole(role, { name: of })).filter({ visible: true }).first();
  const hit = (thing) => (phone ? thing.tap() : thing.click());

  /** What does not hold yet of where a press ends. */
  async function missing(page, ends, on, callsBefore) {
    const text = await shown(page, placeOf(ends));
    const faults = [];
    for (const wanted of listOf(ends.shows)) if (!matches(text, wanted)) faults.push(`does not show ${wanted}`);
    for (const gone of listOf(ends.gone)) if (matches(text, gone)) faults.push(`still shows ${gone}`);
    const at = new URL(page.url()).pathname;
    if (ends.at && !matches(at, ends.at)) faults.push(`is at ${at}, not at ${ends.at}`);
    if (ends.leaves && !left.some((url) => matches(url, ends.leaves))) faults.push(`opened no ${ends.leaves}`);
    if (ends.record && !ends.record(await rpc('task_get', { threadId: sampleOf(on).thread }))) faults.push('the task record does not hold it');
    for (const wanted of listOf(ends.calls)) if (!calls(callsBefore).some((call) => call.failed === null && canBeOf(on, call) && matches([call.tool, ...call.args].join(' '), wanted))) faults.push(`no stand-in did ${wanted}`);
    return faults;
  }

  /**
   * Target: { name, on, steps, press, role, sidebar }. on: the sample, by its name or its state, or a path. steps(page): what comes
   * before the press, such as an option picked, and again after a failed act that took it back. press: the thing's name (a string or a RegExp) or (page) => locator.
   * Ends: where the user is once it is done. Some of it must not hold before the press, or a dead press would pass.
   *   act      the plugin's call the press makes; null when it only moves the user, and never left out
   *   sidebar  true when the words are looked for in bb's sidebar, not on the page
   *   shows, gone   words the page shows, or no longer shows; at: the path; leaves: an address outside bb
   *   record(task)  whether the task's record holds it; calls: the stand-in's call, such as /^acli jira/
   *   within   the most it may take, SOON_MS when not given
   *   failed   the words of a failed act; by default an alert of the page that was not there before
   *   back     { at, shows, gone } after the browser's Back; by default the user is on the Overview again, where each press begins
   *   reload   { shows, gone } after a reload; by default what the press ended in
   *   twice    false when two presses in a row are two acts, such as a switch; by default the act runs once, and the
   *            second press reaches nothing that stands there since the first
   */
  const press = (target, ends) => hold(target.on, () => inTime(`${screen} ${width} ${target.name}`, () => pressed(target, ends)));
  async function pressed(target, ends) {
    const result = { kind: 'press', name: target.name, on: target.on, faults: [], act: ends.act ?? null };
    const isTask = !target.on.startsWith('/');
    const taskId = isTask ? sampleOf(target.on).thread : null;
    const began = Date.now();
    if (ends.act === undefined) return record({ ...result, faults: ['its walk says no act: name the call it makes, or null'] });
    const begin = async (from) => {
      if (isTask) await fresh(target.on);
      left.length = 0;
      const page = await open(target.on, from);
      await target.steps?.(page);
      return { page, thing: thingOf(page, target) };
    };
    const fail = (when, faults) => result.faults.push(...listOf(faults).map((each) => `${when}: ${each}`));
    const part = async (when, does, from = null) => {
      let page = null;
      try {
        const begun = await begin(from);
        page = begun.page;
        if (!(await begun.thing.count())) fail(when, `there is nothing named ${target.press} to press`);
        else await does(begun);
        for (const thrown of page.net.thrown) fail(when, `the page threw: ${thrown}`);
      } catch (cause) {
        fail(when, saidOf(cause));
      } finally {
        if (page && result.faults.length > 0) await page.screenshot({ path: path.join(OUT, `${screen}-${width}-${target.name.replace(/\W+/g, '-')}-${when.replace(/\W+/g, '-')}.png`) }).catch((cause) => fail(when, `no picture of it: ${saidOf(cause)}`));
        await page?.close();
      }
    };

    /** The presses of the code that one press runs, or null while none ran. */
    let once = null;
    if (ends.act && !BRIEF) await part('when it fails', async ({ page, thing }) => {
      const failing = (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ ok: false, error: { message: 'The walk made this fail' } }) });
      const method = (url) => RPC.exec(url.href)?.[1] === ends.act;
      await page.route(method, failing);
      const alerts = () => page.locator(`${placeOf(ends)} [role="alert"]`).filter({ visible: true }).allInnerTexts();
      const stood = await alerts();
      const alert = async () => (await alerts()).filter((each) => !stood.includes(each)).join(' ');
      const saysFailed = async () => matches(await shown(page, placeOf(ends)), ends.failed);
      if (ends.failed && (await saysFailed())) fail('when it fails', `the page says ${ends.failed} before the press`);
      await hit(thing);
      const says = await until(async () => (ends.failed ? await saysFailed() : (await alert()) !== ''), ends.within ?? SOON_MS);
      result.failure = says ? (ends.failed ? String(ends.failed) : await alert()).slice(0, 200) : null;
      if (!says) fail('when it fails', 'the page says nothing');
      // The user presses again once it works.
      await page.unroute(method, failing);
      if (says && !(await thing.count())) await target.steps?.(page);
      if (says && !((await thing.count()) && (await thing.isEnabled()))) fail('when it fails', 'it cannot be pressed again');
    });

    await part('pressed', async ({ page, thing }) => {
      const callsBefore = calls().length;
      const actsBefore = page.net.acts.length;
      if ((await missing(page, ends, target.on, callsBefore)).length === 0) fail('before the press', 'all it ends in holds already, so a dead press would pass');
      const ranBefore = ran.length;
      const from = Date.now();
      await hit(thing);
      let faults = [];
      const landed = await until(async () => (faults = await missing(page, ends, target.on, callsBefore)).length === 0, ends.within ?? SOON_MS);
      result.soonMs = landed ? Date.now() - from : null;
      once = ran.slice(ranBefore);
      if (!landed) fail(`after ${ends.within ?? SOON_MS} ms`, faults);
      const acts = [...new Set(page.net.acts.slice(actsBefore).map((each) => each.name))];
      result.called = acts;
      if (ends.act && !acts.includes(ends.act)) fail('pressed', `it made no ${ends.act} call`);
      result.ends = new URL(page.url()).pathname.replace(taskId ?? '\0', '<task>');

      if (BRIEF) return;

      await settled(page);
      await page.reload();
      await settled(page);
      const kept = ends.reload ?? { sidebar: ends.sidebar, shows: ends.shows, gone: ends.gone, at: ends.at, record: ends.record };
      result.reload = (await missing(page, kept, target.on, callsBefore)).join(', ') || 'the same';
      if (result.reload !== 'the same') fail('after a reload', result.reload);

      await page.goBack();
      await settled(page);
      result.back = new URL(page.url()).pathname.replace(taskId ?? '\0', '<task>');
      fail('after Back', await missing(page, ends.back ?? { at: BEFORE }, target.on, callsBefore));
    }, BRIEF ? null : BEFORE);

    if (ends.act && !BRIEF) await part('pressed twice', async ({ page, thing }) => {
      const actsBefore = page.net.acts.length;
      const ranBefore = ran.length;
      await thing.scrollIntoViewIfNeeded();
      const box = await thing.boundingBox();
      const at = [box.x + box.width / 2, box.y + box.height / 2];
      const point = phone ? page.touchscreen.tap.bind(page.touchscreen) : page.mouse.click.bind(page.mouse);
      await point(...at);
      await page.waitForTimeout(TWICE_MS);
      await point(...at);
      await until(async () => (await missing(page, { sidebar: ends.sidebar, shows: ends.shows, gone: ends.gone }, target.on, 0)).length === 0, ends.within ?? SOON_MS);
      const acts = page.net.acts.slice(actsBefore).filter((each) => each.name === ends.act);
      const good = (await Promise.all(acts.map(async ({ request }) => (await request.response())?.ok() ?? false))).filter(Boolean).length;
      result.second = `${acts.length} calls, ${good} done`;
      if (ends.twice !== false && good !== 1) fail('pressed twice', `the act ran ${good} times`);
      const others = [...new Set(ran.slice(ranBefore))].filter((id) => once !== null && !once.includes(id));
      if (ends.twice !== false && others.length > 0) fail('pressed twice', `the second press reached ${others.join(', ')}`);
      fail('pressed twice', await missing(page, { sidebar: ends.sidebar, shows: ends.shows, gone: ends.gone }, target.on, 0));
    });
    return record({ ...result, tookMs: Date.now() - began });
  }

  /** The words a task's page shows in a state (or a sample): each a string or a RegExp, or { not } for words it must not show. */
  const reads = (state, ...words) => hold(state, () => inTime(`${screen} ${width} ${state}`, () => readsAs(state, words)));
  async function readsAs(state, words) {
    const faults = [];
    await fresh(state);
    const page = await open(state);
    const text = await shown(page);
    for (const each of words.flat()) {
      if (each.not ? matches(text, each.not) : !matches(text, each)) faults.push(each.not ? `shows ${each.not}` : `does not show ${each}`);
    }
    for (const thrown of page.net.thrown) faults.push(`the page threw: ${thrown}`);
    if (faults.length > 0) await page.screenshot({ path: path.join(OUT, `${screen}-${width}-${state.replace(/\W+/g, '-')}.png`) });
    await page.close();
    return record({ kind: 'state', name: state, faults });
  }

  return { press, reads, record, inTime, hold, open, settled, fresh, shown, hit, bb, rpc, calls, task: (name) => sampleOf(name).task, thread: (name) => sampleOf(name).thread, width, phone, close: () => context.close() };
}

/** Whether each state of the model stands in the practice bb: the same record and thread give the move the model reads. */
async function statesStand() {
  const plugin = path.join(ROOT, 'tree/bb-plugin-visor');
  const { TASK_STATES, FACT_STATES } = await import(path.join(plugin, 'test/support/states.ts'));
  const { taskSchema } = await import(path.join(plugin, 'model/index.ts'));
  const { moveOf, threadStateOf } = await import(path.join(plugin, 'read/move.ts'));
  const [turnWaits, slotWaits] = [await rpc('turn_waits', null), await rpc('slot_waits', null)];
  // bb says that a card waits, and what runs in the background, in a list of threads alone, which leaves archived ones out.
  const listed = new Map((await (await fetch(`${BASE}/api/v1/threads?limit=${Object.keys(samples).length + 1}`)).json()).map((each) => [each.id, each]));
  const faults = [];
  let stand = 0;
  for (const { name, task, thread } of [...TASK_STATES, ...FACT_STATES]) {
    const sample = samples[byState[name]];
    if (!sample) continue;
    const held = listed.get(sample.thread) ?? (await threadOf(sample.thread));
    const facts = { ...held, runtimeStatus: held.runtime?.displayStatus, activity: { backgroundCommands: held.activity?.activeBackgroundCommandCount, backgroundAgents: held.activity?.activeBackgroundAgentCount } };
    const slot = slotWaits.find((wait) => wait.threadId === sample.thread);
    const real = threadStateOf(facts, held.archivedAt !== null, slot ? { holder: slot.holder, since: slot.since } : null, turnWaits.find((wait) => wait.threadId === sample.thread) ?? null);
    const record = await rpc('task_get', { threadId: sample.thread });
    // The sample's record is the model's with its times moved to now, and another task holds the slot here.
    const model = { ...thread, slotWait: thread.slotWait && real.slotWait };
    if (thread.slotWait && !real.slotWait) { faults.push(`${name}: the model waits for the slot, and the practice bb does not`); continue; }
    const says = (move) => `${move.group}: ${move.text}`;
    const [want, got] = [says(moveOf(task && taskSchema.parse(sample.task), model)), says(moveOf(record, real))];
    if (want === got) stand += 1; else faults.push(`${name}: the model reads "${want}", the practice bb "${got}"`);
  }
  return { stand, faults };
}

fs.mkdirSync(OUT, { recursive: true });
const screens = {};
for (const file of fs.readdirSync(path.join(HERE, 'walk')).filter((name) => name.endsWith('.mjs')).sort()) {
  for (const [name, screen] of Object.entries((await import(path.join(HERE, 'walk', file))).screens)) {
    if (screens[name]) throw new Error(`two walks are named ${name}`);
    screens[name] = screen;
  }
}
const unknown = only.filter((name) => name !== 'states-stand' && !screens[name]);
if (unknown.length > 0) {
  console.error(`press-walk: no screen ${unknown.join(', ')}; the screens are states-stand, ${Object.keys(screens).join(', ')}`);
  process.exit(2);
}
if (only.length === 0 || only.includes('states-stand')) {
  const { stand, faults } = await statesStand();
  results.push({ screen: 'states-stand', kind: 'states', name: `${stand} states of the model`, faults, ok: faults.length === 0 });
  console.log(`${stand} states of the model stand in the practice bb, ${faults.length} do not${faults.map((each) => `\nFAULT ${each}`).join('')}`);
}
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const queue = Object.entries(screens).filter(([each]) => only.length === 0 || only.includes(each)).flatMap(([name, screen]) => Object.keys(WIDTHS).map((width) => ({ name, screen, width })));
await Promise.all(Array.from({ length: AT_ONCE }, async () => {
  for (let next = queue.shift(); next; next = queue.shift()) {
    const { name, screen, width } = next;
    const tools = await toolsAt(browser, width, name);
    try { await screen.walk(tools); } catch (cause) { tools.record({ kind: 'walk', name: 'the walk stopped', faults: [cause.stack.split('\n').slice(0, 3).join(' ')] }); }
    await tools.close();
  }
}));
await browser.close();
fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 1));
// What each screen's last run tried, for bin/press-walk --list.
const TRIED = process.env.PRESS_WALK_TRIED ?? path.join(OUT, '..', 'tried');
fs.mkdirSync(TRIED, { recursive: true });
if (!BRIEF) for (const [screen, tried] of Map.groupBy(results, (each) => each.screen)) fs.writeFileSync(path.join(TRIED, `${screen}.json`), JSON.stringify({ at: new Date().toISOString(), results: tried }));
// bin/check prints this line and keeps no pass beside it.
if (late.length > 0) console.log(`The time was up before ${late.length} of them, which the nightly walk takes: ${late.join('; ')}`);
if (late.length > 0 && !results.some((each) => each.kind !== 'states')) results.push({ screen: 'every screen', kind: 'walk', name: 'nothing was walked in the time', faults: ['the time was up before the first of them'], ok: false });
for (const [name, took] of Map.groupBy(slowReads, (each) => each.name)) console.log(`${name} was answered after ${SOON_MS} ms ${took.length} times, at most ${Math.max(...took.map((each) => each.ms))} ms`);
const faults = results.filter((each) => !each.ok).length;
console.log(`${results.length} results, ${faults} with a fault: ${path.join(OUT, 'results.json')}`);
process.exit(faults > 0 ? 1 : 0);
