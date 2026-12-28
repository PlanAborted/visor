// The walk of a task's page: each stage, what a sheet of a task at rest lets the user press, the chat, the side tabs, the
// change and a swarm. The asks a sheet holds are walked by the asks' own file.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';

const inPlugin = (...paths) => paths.map((each) => `bb-plugin-visor/${each}`);
/** The practice bb's folder, the second word walk.mjs runs with. */
const REPOS = path.join(process.argv[3] ?? '', 'repos');
const REGION = '[data-bb-plugin="visor"]';
const SENT = /\/api\/v1\/threads\/(\w+)\/send$/;
const ANSWERED = /\/api\/v1\/threads\/(\w+)\/interactions\/\w+\/(?:resolve|respond)$/;
/** The most a press may take until the page shows its end, as walk.mjs has it. */
const SOON_MS = 3000;
const LOOK_MS = 50;
/** The most a sheet may take to draw its press once the page's reads ended, on a laptop that runs other walks. */
const DRAWN_MS = 10_000;
/**
 * The most until a page shows that its thread opened or closed: it waits for bb's list of threads, its press shut meanwhile.
 * That read took up to 1.6 s in 28 presses with other screens at work, and longer while the bb gave no answer (2026-12-27).
 */
const LISTED_MS = 10_000;
/** Two presses of a user who presses twice, as walk.mjs has them. */
const TWICE_MS = 120;

const until = async (holds, ms = SOON_MS) => {
  for (const end = Date.now() + ms; !(await holds()); await pause(LOOK_MS)) if (Date.now() > end) return false;
  return true;
};
/** One after the other: walk.mjs runs four screens at once already, and a practice bb with more pages open takes seconds to draw one. */
const inTurn = async (walks) => { for (const walk of walks) await walk(); };
const button = (page, name) => page.locator(REGION).getByRole('button', { name }).filter({ visible: true }).first();
/** Whether a press is there and takes one: a sheet's bar takes none for its first half second. */
// Read in one go: a press can leave the page between two questions, and a locator then waits for it to come back.
const takes = (thing) => thing.evaluateAll(([each]) => Boolean(each) && !each.matches(':disabled, [aria-disabled="true"]') && each.closest('[inert]') === null);
/** Presses one place twice, as a user who presses twice does, whatever stands there the second time. */
async function twice(page, { phone }, thing, between = () => {}) {
  await thing.scrollIntoViewIfNeeded();
  const box = await thing.boundingBox();
  const at = [box.x + box.width / 2, box.y + box.height / 2];
  const point = phone ? page.touchscreen.tap.bind(page.touchscreen) : page.mouse.click.bind(page.mouse);
  await point(...at);
  between();
  await pause(TWICE_MS);
  await point(...at);
}
/** Words no page may show: a value nobody filled in. */
const BROKEN = /undefined|\[object|NaN|Invalid Date/;

/**
 * Work of this file's own on a fresh sample, with its page: what it throws and what the page throws are faults. set(): what
 * the sample's record needs first; it gives back the paths to open and to come from, when they are not the task's page.
 */
function trial({ hold, inTime, fresh, open, record, width }, name, on, work, set = null) {
  return hold(on, () => inTime(name, async () => {
    const faults = [];
    let page = null;
    try {
      await fresh(on);
      const [at, from] = (await set?.()) ?? [on];
      page = await open(at, from);
      await work(page, faults);
    } catch (cause) {
      faults.push(cause.message.split('\n').slice(0, 2).join(' '));
    } finally {
      if (page) {
        faults.push(...page.net.thrown.map((each) => `the page threw: ${each}`));
        if (faults.length > 0) await page.screenshot({ path: path.join(process.argv[4], `task-${width}-${`${name} ${on}`.replace(/\W+/g, '-')}.png`) }).catch(() => {});
        // A read still on its way through a route of the work would end this whole run once the page is gone.
        await page.unrouteAll({ behavior: 'ignoreErrors' });
        await page.close();
      }
    }
    return record({ kind: 'press', name, on, faults });
  }));
}

/** The task's name in bb's title bar, a press on a phone alone. */
const NAME = `${REGION} button[aria-expanded]:not([data-fold-row]):has(> span.truncate)`;
/** What stands around the sheet: bb's own sidebar has a box to write in as well. */
const COLUMN = 'aside[aria-label="About the task"]';
const ROWS = 'aside ol button[data-opens]:visible';
/** What stands around the sheet: beside it on a wide page, else a press away, as it is at a desk with bb's side panel open. */
async function around(page, { phone, hit }) {
  if ((await page.locator(ROWS).count()) > 0) return;
  await hit(phone ? page.locator(NAME).filter({ visible: true }).first() : button(page, 'About this task'));
  if (!(await until(async () => (await page.locator(ROWS).count()) > 0))) throw new Error('the stages do not show');
}

/** Presses each stage and each small row of a task, one after the other: each shows its sheet, and a reload keeps its stage. */
const rowsOf = (tools, on) => trial(tools, `the rows of: ${on}`, on, async (page, faults) => {
  await around(page, tools);
  const count = await page.locator(ROWS).count();
  if (count === 0) faults.push('it has no stage');
  for (let index = 0; index < count; index += 1) {
    await around(page, tools);
    const row = page.locator(ROWS).nth(index);
    const [stage, name] = [await row.getAttribute('data-opens'), (await row.innerText()).split('\n')[0]];
    await tools.hit(row);
    const sheet = page.locator(`[data-task-page-shows="${stage}"]`).filter({ visible: true });
    const drew = await until(async () => (await sheet.locator('[data-sheet]').count()) > 0 && (await sheet.innerText()).trim() !== '');
    if (!drew) { faults.push(`${name} shows no sheet`); continue; }
    const says = await sheet.innerText();
    if ((await sheet.locator('[data-sheet="asks"]').count()) > 0 && (await sheet.locator('[data-sheet-bar] :is(button, a), [data-sheet-foot]').count()) === 0 && !says.includes('Nothing lands before that.')) faults.push(`${name} asks and has no press`);
    if (BROKEN.test(says)) faults.push(`${name} shows ${BROKEN.exec(says)[0]}`);
    if ((await row.isVisible()) && (await row.getAttribute('aria-current')) !== 'true') faults.push(`${name} is not the chosen row`);
    if (index === count - 1) {
      await tools.settled(page);
      await page.reload();
      await tools.settled(page);
      if ((await sheet.count()) === 0) faults.push(`a reload leaves ${name}`);
    }
  }
});

/** The foot of a stage that asks nothing leads to what waits on the user, in its own stage. */
const footOf = (tools, on, from, to) => trial(tools, `the foot that leads to the ask: ${on}`, on, async (page, faults) => {
  await around(page, tools);
  await tools.hit(page.locator(`aside ol button[data-opens="${from}"]:not([data-small-row]):visible`).first());
  const foot = page.locator('button[data-sheet-foot]').filter({ visible: true }).first();
  if (!(await until(async () => (await foot.count()) > 0))) return faults.push(`${from} has no foot`);
  await tools.hit(foot);
  if (!(await until(async () => (await page.locator(`[data-task-page-shows="${to}"] [data-sheet="asks"]`).filter({ visible: true }).count()) > 0))) faults.push(`it does not lead to the ask in ${to}`);
});

/** A page as wide as a desk without bb's side panel: the stages stand beside the sheet, which a row changes with no other press. */
const wideOf = (tools, on) => trial(tools, 'the stages beside the sheet', on, async (page, faults) => {
  await tools.hit(toggle(page, 'Hide right panel'));
  if (!(await until(async () => (await page.locator(ROWS).count()) > 0))) return faults.push('the stages do not stand beside the sheet');
  for (const row of await page.locator(ROWS).all()) {
    await tools.hit(row);
    const stage = await row.getAttribute('data-opens');
    if (!(await until(async () => (await row.getAttribute('aria-current')) === 'true' && (await page.locator(`[data-task-page-shows="${stage}"] [data-sheet]`).filter({ visible: true }).count()) > 0))) faults.push(`${(await row.innerText()).split('\n')[0]} does not show`);
  }
});

/** What a sheet shows beside its asks: its folds, a step of the past, a task that waits, and what leads out of bb. */
const foldsOf = (tools, on) => trial(tools, `the folds of: ${on}`, on, async (page, faults) => {
  const fold = page.locator('[data-task-page-shows] button[data-fold-row]').filter({ visible: true }).first();
  await fold.waitFor();
  await tools.hit(fold);
  if (!(await until(async () => (await fold.getAttribute('aria-expanded')) === 'true'))) faults.push('a fold does not open');
  // Scrolled past, its title stays at the top as a second way to shut it.
  const body = page.locator('[data-task-page-shows] [data-sheet-body]').filter({ visible: true }).first();
  await fold.evaluate((row) => { row.closest('[data-fold-part]').querySelector('[data-fold-inside]').style.minHeight = '2000px'; });
  const pin = page.locator('[data-fold-pin]:not(.invisible) button').filter({ visible: true }).first();
  // The fold slides open, so there is nothing to scroll past at first.
  const scrolled = async () => {
    await body.evaluate((box) => { box.scrollTop = box.scrollHeight / 2; });
    return (await pin.count()) > 0;
  };
  if (!(await until(scrolled))) return faults.push('its title does not stay while its content scrolls');
  await tools.hit(pin);
  if (!(await until(async () => (await fold.getAttribute('aria-expanded')) === 'false'))) faults.push('its title at the top does not shut it');
});
const stepOf = (tools, on) => trial(tools, 'a step of a stage that is over', on, async (page, faults) => {
  await around(page, tools);
  await tools.hit(page.locator('aside ol button[data-opens="build"]:not([data-small-row]):visible').first());
  const step = page.locator('[data-task-page-shows="build"] li button').filter({ visible: true }).first();
  await step.waitFor();
  const title = (await step.innerText()).trim();
  await tools.hit(step);
  if (!(await until(async () => (await page.locator('[data-task-page-shows] [data-sheet]').filter({ visible: true }).getAttribute('aria-label')) === title))) faults.push(`${title} does not show its own sheet`);
});
const heldOf = (tools, on, by) => trial(tools, 'the task that holds this one back', on, async (page, faults) => {
  const open = page.locator('[data-sheet-bar]').getByRole('button', { name: /^Open/ }).filter({ visible: true }).first();
  if (!(await until(() => takes(open), DRAWN_MS))) return faults.push('the sheet does not lead to it');
  await tools.hit(open);
  if (!(await until(() => pathOf(page).includes(tools.thread(by))))) faults.push(`it leads to ${pathOf(page)}`);
}, () => tools.bb('visor', 'set', tools.thread(on), JSON.stringify({ ...tools.task(on), steps: tools.task(on).steps.map((step) => ({ ...step, waitsOn: tools.thread(by), waitsOnName: by })) })).then(() => undefined));
/** A link out of bb: the walk refuses the address, so it is proven by what the link names. */
const linkOf = (tools, on, name, to) => trial(tools, `the link ${name}`, on, async (page, faults) => {
  const link = page.locator('[data-task-page-shows]').getByRole('link', { name }).filter({ visible: true }).first();
  if (!(await until(async () => (await link.count()) > 0, DRAWN_MS))) return faults.push('there is no such link');
  const [opened] = await Promise.all([page.waitForEvent('popup', { timeout: SOON_MS }).catch(() => null), tools.hit(link)]);
  if (!opened) return faults.push('it opens no new tab');
  if (!to.test((await link.getAttribute('href')) ?? '')) faults.push(`it leads to ${await link.getAttribute('href')}`);
  await opened.close();
});
/** What the brief links to, in the fold of the intent that holds it: a page, and a ticket of the task. */
const briefOf = (tools, on) => trial(tools, 'the links of a brief', on, async (page, faults) => {
  await around(page, tools);
  await tools.hit(page.locator('aside ol button[data-opens="intent"]:not([data-small-row]):visible').first());
  const shut = page.locator('[data-task-page-shows="intent"] button[data-fold-row][aria-expanded="false"]').filter({ visible: true });
  if (!(await until(async () => (await shut.count()) > 0))) return faults.push('the intent has no fold');
  while ((await shut.count()) > 0) await tools.hit(shut.first());
  for (const [name, to] of [['The price list', 'https://example.com/prices'], ['SHOP-30', 'https://shop.atlassian.net/browse/SHOP-30']]) {
    const link = page.locator('[data-task-page-shows="intent"]').getByRole('link', { name, exact: true }).filter({ visible: true }).first();
    if (!(await until(async () => (await link.count()) > 0))) { faults.push(`${name} is no link`); continue; }
    const [opened] = await Promise.all([page.waitForEvent('popup', { timeout: SOON_MS }).catch(() => null), tools.hit(link)]);
    if (!opened) faults.push(`${name} opens no new tab`);
    if ((await link.getAttribute('href')) !== to) faults.push(`${name} leads to ${await link.getAttribute('href')}`);
    await opened?.close();
  }
}, async () => {
  const task = tools.task(on);
  const brief = { problem: 'The footer is English.', build: 'A French footer.', words: [], version: 1, revision: null, at: 1, ...task.brief, links: [{ label: 'The price list', url: 'https://example.com/prices' }], where: { epic: null, screen: null, after: [], ...task.brief?.where, before: [{ key: 'SHOP-30', what: 'The English footer' }] } };
  await tools.bb('visor', 'set', tools.thread(on), JSON.stringify({ ...task, brief }));
});
/** A gateway's answer for a server that gave none, and an answer of bb that a call failed. */
const NO_ANSWER = { status: 503, says: { code: 'transport_error', message: 'The walk gave no answer' } };
const FAILS = { status: 500, says: { ok: false, error: { message: 'The walk made this fail' } } };
/** The most until the page says that bb is gone: it takes a shorter time for a phone that wakes (LONG_S in app/outage.ts). */
const GONE_MS = 60_000;
/** A read that fails says so, and Read again reads it once more. */
const againOf = (tools, name, on, calls, part, says, shows, { status, says: said } = FAILS) => trial(tools, `read again: ${name}`, on, async (page, faults) => {
  const url = (each) => calls.some((call) => each.pathname.endsWith(`/plugins/visor/rpc/${call}`));
  const failing = (route) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(said) });
  await page.route(url, failing);
  await page.goto(`${new URL(page.url()).origin}/plugins/visor/task/${tools.thread(on)}${part}`);
  // bb's sidebar has a list of its own that failed as well.
  const failed = page.locator('[role="alert"]').filter({ hasText: says, visible: true }).first();
  const again = failed.getByRole('button', { name: 'Read again' });
  if (!(await until(() => takes(again), status === FAILS.status ? DRAWN_MS : GONE_MS))) return faults.push('the page does not say that the read failed');
  const asked = () => page.net.acts.filter((each) => calls.includes(each.name)).length;
  // With no answer the page asks again by itself, every 5 s: the press comes right after such a read, and brings its own.
  let before = asked();
  if (status === NO_ANSWER.status) await until(() => asked() > before, DRAWN_MS);
  await page.unroute(url, failing);
  const stood = pathOf(page);
  before = asked();
  await twice(page, tools, again);
  if (!(await until(() => asked() > before))) faults.push('it reads nothing');
  if (!(await until(async () => (await page.locator(shows).filter({ visible: true }).count()) > 0, DRAWN_MS))) faults.push('it does not show what it read');
  if (!(await until(async () => (await failed.count()) === 0))) faults.push('it still says that it failed');
  if (pathOf(page) !== stood) faults.push(`the second press went on to ${pathOf(page)}`);
}, () => withRepo(tools, on, 'again').then(() => undefined));

/**
 * Presses what asks bb itself, a message to the session (SENT) or the answer to its card (ANSWERED): once while the call fails, once as a user does,
 * once twice in a row. steps(page): what comes before it. says: the words the session gets.
 */
const sends = (tools, { name, on, steps = async () => {}, press, says, call = SENT }) => {
  const thread = tools.thread(on);
  const thing = (page) => (typeof press === 'function' ? press(page) : button(page, press));
  const sent = (page) => {
    const bodies = [];
    page.on('request', (request) => { if (call.exec(new URL(request.url()).pathname)?.[1] === thread) bodies.push(request.postData() ?? ''); });
    return bodies;
  };
  return trial(tools, name, on, async (page, faults) => {
    await steps(page);
    const url = (each) => call.exec(each.pathname)?.[1] === thread;
    const failing = (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"The walk made this fail"}' });
    await page.route(url, failing);
    await tools.hit(thing(page));
    if (!(await until(async () => (await page.locator(`${REGION} [role="alert"]`).filter({ visible: true }).count()) > 0))) faults.push('when it fails, the page says nothing');
    await page.unroute(url, failing);
    if (!(await until(() => takes(thing(page))))) return faults.push('when it fails, it cannot be pressed again');
    const bodies = sent(page);
    let shut = null;
    // The stub agent ends its turn at once, so the sheet can ask again soon after: the press is watched from the first one.
    await twice(page, tools, thing(page), () => { shut = until(async () => !(await takes(thing(page)))); });
    if (!(await until(() => bodies.length > 0))) return faults.push('it sent nothing');
    await pause(SOON_MS / 6);
    if (bodies.length > 1) faults.push(`two presses sent ${bodies.length} messages`);
    if (!bodies[0].includes(says)) faults.push(`it sent ${bodies[0].slice(0, 200)}`);
    if (!(await shut)) faults.push('the press stays open after it was sent');
    await tools.settled(page);
    await page.reload();
    await tools.settled(page);
    if (!new URL(page.url()).pathname.includes(`/task/${thread}`)) faults.push(`a reload leads to ${new URL(page.url()).pathname}`);
  });
};

/** Presses what a page's own plugin call does: once while the call fails, which the page must say, then as it works. */
async function acts(page, tools, faults, name, call, thing, press = tools.hit) {
  const failing = (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ ok: false, error: { message: 'The walk made this fail' } }) });
  const url = (each) => each.pathname.endsWith(`/plugins/visor/rpc/${call}`);
  await page.route(url, failing);
  await tools.hit(thing());
  if (!(await until(async () => (await page.locator(`${REGION} [role="alert"]`).filter({ visible: true }).count()) > 0))) faults.push(`${name}: when it fails, the page says nothing`);
  await page.unroute(url, failing);
  if (!(await until(() => takes(thing())))) return faults.push(`${name}: when it fails, it cannot be pressed again`);
  await press(thing());
}

/** A repo with a change of three files on a branch, and `more` new ones, for one task alone: the samples of a project share its folder. */
function changedRepo(name, more = []) {
  const at = path.join(REPOS, name);
  const git = (...args) => execFileSync('git', ['-C', at, '-c', 'user.name=Walk', '-c', 'user.email=walk@example.com', ...args], { stdio: 'pipe' });
  const write = (file, lines) => {
    fs.mkdirSync(path.dirname(path.join(at, file)), { recursive: true });
    fs.writeFileSync(path.join(at, file), `${lines.join('\n')}\n`);
  };
  fs.rmSync(at, { recursive: true, force: true });
  fs.mkdirSync(at, { recursive: true });
  git('init', '-q', '-b', 'main');
  write('src/tips/total.ts', ['export const total = (price: number) => price;', 'export const shown = (price: number) => price.toFixed(2);']);
  write('src/tips/tip.ts', ['export const TIPS = [5, 10];']);
  git('add', '.');
  git('commit', '-qm', 'start');
  git('checkout', '-qb', 'feat/tips');
  write('src/tips/total.ts', ['export const total = (price: number, tip = 0) => price + tip;', 'export const shown = (price: number) => price.toFixed(2);']);
  write('src/tips/tip.ts', ['export const TIPS = [5, 10, 15];']);
  write('src/tips/tip.test.ts', ['test("a tip of 15 percent", () => {});']);
  for (const file of more) write(file, ['export const more = true;']);
  git('add', '.');
  git('commit', '-qm', 'tips');
  return { name, path: at, base: 'main' };
}

const pathOf = (page) => decodeURIComponent(new URL(page.url()).pathname);

const withRepo = async (tools, on, name) => tools.bb('visor', 'set', tools.thread(on), JSON.stringify({ ...tools.task(on), repos: [changedRepo(`${name}-${tools.width}`)] }));

/** The change of a task: a file opened, a note kept, removed and sent, and the way back. */
const changeOf = (tools, on) => trial(tools, 'the change, its files and its notes', on, async (page, faults) => {
  const { rpc, hit, settled } = tools;
  const thread = tools.thread(on);
  const at = async (wanted, when) => { if (!(await until(() => pathOf(page).endsWith(wanted)))) faults.push(`${when}: it is at ${pathOf(page).replace(thread, '<task>')}, not at ${wanted}`); };
  const file = (name) => page.locator(`[data-change-file$="${name}"]`).filter({ visible: true });
  const row = (name) => page.locator(`[data-change-row$="${name}"]`).filter({ visible: true }).first();
  const lost = page.getByText('Now gone').filter({ visible: true });
  if (!(await until(async () => (await lost.count()) > 0, DRAWN_MS))) faults.push('a note on a file that left the change does not show');
  else {
    await tools.hit(button(page, 'Remove'));
    if (!(await until(async () => (await lost.count()) === 0))) faults.push('a note on a file that left the change cannot be removed');
  }
  const see = async (thing, what, ms) => { if (!(await until(async () => (await thing.count()) > 0, ms))) faults.push(what); };
  await see(row('tip.ts'), 'the list has no file of the change');
  await hit(row('tip.ts'));
  await at(`/change/change-${tools.width}/src/tips/tip.ts`, 'a file pressed');
  await see(file('tip.ts'), 'the pressed file does not show');
  await page.goBack();
  await settled(page);
  await at('/change', 'Back from a file');
  await hit(row('tip.ts'));
  await see(file('tip.ts'), 'the file does not show again');
  // A step to the next file takes this one's place, so Back leads to the list.
  const steps = page.getByRole('navigation', { name: 'Files' }).filter({ visible: true }).getByRole('button');
  const next = (await steps.last().isEnabled()) ? steps.last() : steps.first();
  const named = (await next.innerText()).trim().split('/').at(-1);
  await hit(next);
  await see(file(named), `the step to ${named} shows another file`);
  await page.goBack();
  await settled(page);
  await at('/change', 'Back after a step');
  await hit(row('tip.ts'));
  const wrap = button(page, 'Wrap long lines');
  const was = await wrap.getAttribute('aria-pressed');
  await hit(wrap);
  if (!(await until(async () => (await wrap.getAttribute('aria-pressed')) !== was))) faults.push('the wrap press does nothing');
  const line = page.locator('[data-change-file$="tip.ts"] diffs-container [data-line="1"]:not([data-line-type="change-deletion"])').filter({ visible: true }).first();
  const field = page.getByRole('textbox', { name: 'Your note' }).filter({ visible: true });
  await see(line, 'the file draws no line', 10_000);
  await hit(line);
  await see(field, 'a pressed line opens no note');
  await hit(button(page, 'Never mind'));
  if (!(await until(async () => (await field.count()) === 0))) faults.push('Never mind keeps the note open');
  await hit(line);
  await field.fill('Say why 15');
  await acts(page, tools, faults, 'Keep the note', 'change_note', () => button(page, 'Keep the note'));
  const card = page.getByText('Say why 15').filter({ visible: true });
  await see(card, 'the kept note does not show');
  await page.reload();
  await settled(page);
  await see(card, 'a reload loses the note', 10_000);
  await acts(page, tools, faults, 'Remove the note', 'change_unnote', () => button(page, 'Remove'));
  if (!(await until(async () => (await card.count()) === 0))) faults.push('a removed note still shows');
  await hit(line);
  await field.fill('Say why 15');
  await hit(button(page, 'Keep the note'));
  await see(card, 'a second note does not show');
  // On a narrow page the file covers the list; bb's side panel makes it narrow at a desk too.
  if ((await button(page, 'Close the file').count()) > 0) {
    await hit(button(page, 'Close the file'));
    await at('/change', 'a closed file');
  }
  const search = page.getByRole('searchbox', { name: 'Find a file' }).or(page.getByLabel('Find a file')).filter({ visible: true }).first();
  await search.fill('total');
  if (!(await until(async () => (await row('total.ts').count()) > 0 && (await row('tip.ts').count()) === 0))) faults.push('the search does not find a file by its name');
  await hit(button(page, 'Clear the search'));
  if (!(await until(async () => (await row('tip.ts').count()) > 0))) faults.push('Clear the search does not bring the files back');
  await acts(page, tools, faults, 'Send the notes', 'change_send', () => button(page, /^Send 1 note to Claude/));
  await see(page.getByText('Sent to Claude: 1 note.').filter({ visible: true }), 'the page does not say that the note went', DRAWN_MS);
  if ((await rpc('change_state', { threadId: thread })).notes.length > 0) faults.push('a sent note is still kept');
  await hit(button(page, 'Back to the task'));
  await at(`/task/${thread}`, 'Back to the task');
  await see(page.locator('[data-task-page-shows]').filter({ visible: true }), 'the task does not show after its change');
}, async () => {
  const thread = tools.thread(on);
  await withRepo(tools, on, 'change');
  for (const { id } of (await tools.rpc('change_state', { threadId: thread })).notes) await tools.rpc('change_unnote', { threadId: thread, id });
  await tools.rpc('change_note', { threadId: thread, note: { repo: `change-${tools.width}`, path: 'src/gone.ts', side: 'new', line: 1, code: 'x', text: 'Now gone' } });
  return [`/plugins/visor/task/${thread}/change`, `/plugins/visor/task/${thread}`];
});

/** A swarm on the page of its lead: each part opens its own page, and Back leads to the lead. */
const swarmOf = (tools, on, parts) => trial(tools, `a swarm and its parts: ${on}`, on, async (page, faults) => {
  const { hit, settled } = tools;
  const thread = tools.thread(on);
  if (!(await until(async () => (await page.locator('[data-task-page-shows="build"]').filter({ visible: true }).count()) > 0))) {
    await around(page, tools);
    await hit(page.locator('aside ol button[data-opens="build"]:visible').first());
  }
  if (!(await until(async () => (await page.locator('[data-task-page-shows]').filter({ visible: true }).innerText()).includes('Till')))) faults.push('the part not started does not show');
  for (const [name, each] of Object.entries(parts)) {
    const part = page.locator('[data-task-page-shows]').getByRole('button', { name, exact: true }).filter({ visible: true }).first();
    if (!(await until(async () => (await part.count()) > 0))) { faults.push(`${name} is no press`); continue; }
    await hit(part);
    if (!(await until(() => pathOf(page).endsWith(`/task/${tools.thread(each)}`)))) faults.push(`${name} leads to ${pathOf(page)}`);
    await settled(page);
    if (!(await until(async () => (await page.locator('[data-task-page-shows] [data-sheet]').filter({ visible: true }).count()) > 0))) faults.push(`the page of ${name} shows no sheet`);
    await page.goBack();
    await settled(page);
    if (!(await until(async () => pathOf(page).endsWith(`/task/${thread}`) && (await part.count()) > 0))) faults.push(`Back from ${name} does not show the swarm`);
  }
}, async () => {
  const split = [...Object.keys(parts), 'Till'].map((name) => ({ name, builds: `The ${name.toLowerCase()} reads each price from one list.`, repo: null, owns: [`src/${name.toLowerCase().replace(' ', '-')}`], needs: [] }));
  await tools.bb('visor', 'set', tools.thread(on), JSON.stringify({ ...tools.task(on), swarm: { branch: 'swarm/walk', split, threads: Object.fromEntries(Object.entries(parts).map(([name, each]) => [name, tools.thread(each)])), startedAt: Date.now() - 3_600_000, landed: [], failedRuns: [] } }));
});

/** The chat over a task and the way back, at each width. */
const chatOf = (tools, on) => trial(tools, 'the chat and back', on, async (page, faults) => {
  const { phone, hit, settled } = tools;
  await around(page, tools);
  await hit(page.locator(COLUMN).getByRole('button', { name: 'Chat' }).filter({ visible: true }).first());
  if (!(await until(() => pathOf(page).endsWith('/chat')))) faults.push(`Chat leads to ${pathOf(page)}`);
  await settled(page);
  if (!(await until(async () => (await page.locator('[contenteditable="true"], textarea').filter({ visible: true }).count()) > 0, 10_000))) faults.push('the chat has no box to write in');
  await page.reload();
  await settled(page);
  if (!pathOf(page).endsWith('/chat')) faults.push('a reload leaves the chat');
  // The desk's narrow page has the press over it, and a wide one under the chat.
  await hit(phone ? page.locator(NAME).filter({ visible: true }).first() : button(page, /^Task$/));
  if (!(await until(async () => pathOf(page).endsWith(`/task/${tools.thread(on)}`) && (await page.locator('[data-task-page-shows]').filter({ visible: true }).count()) > 0))) faults.push(`the way back leads to ${pathOf(page)}`);
  await page.goBack();
  if (!(await until(() => pathOf(page).endsWith('/chat')))) faults.push('Back does not lead to the chat');
  if (phone) return;
  // At a desk the narrow page has the same way over it, there and back.
  const over = page.locator(REGION).getByRole('button', { name: 'Chat', exact: true, pressed: true }).filter({ visible: true }).first();
  await hit(over);
  if (!(await until(() => pathOf(page).endsWith(`/task/${tools.thread(on)}`)))) faults.push('Chat over the page does not lead back');
});

/**
 * The whole message: no session of the practice bb says more than its sheet does, so the page's read of what the session
 * said is given the place of a real message of its chat, as a long one would have. The press ends at that message.
 */
const wholeOf = (tools, on) => trial(tools, 'the whole message', on, async (page, faults) => {
  const thread = tools.thread(on);
  const found = {};
  await page.route((url) => url.pathname.endsWith('/rpc/sessions_now'), async (route) => {
    const answer = await route.fetch();
    const read = await answer.json();
    const said = read.result?.[thread]?.said;
    if (said) {
      // bb gives at most 100 events at once: the newest hold what was said last.
      const events = await (await page.request.get(`${new URL(page.url()).origin}/api/v1/threads/${thread}/events?limit=100&order=desc`)).json();
      const message = events.find((each) => each.type === 'item/completed' && each.data?.item?.text?.trim() === said.text);
      if (message) { said.messageSeq = message.seq; found.text = said.text; found.seq = message.seq; }
    }
    await route.fulfill({ response: answer, json: read });
  });
  await page.reload();
  await tools.settled(page);
  const link = button(page, 'The whole message');
  if (!(await until(async () => (await link.count()) > 0, DRAWN_MS))) return faults.push(`the sheet has no press to the message (${JSON.stringify(found)})`);
  const { text, seq } = found;
  await tools.hit(link);
  if (!(await until(() => page.url().includes(`/threads/${thread}`) && page.url().includes(`msg=${seq}`), DRAWN_MS))) faults.push(`it leads to ${pathOf(page)}`);
  const message = page.getByText(text, { exact: true }).last();
  if (!(await until(async () => (await message.count()) > 0 && message.evaluate((each) => { const { top, bottom } = each.getBoundingClientRect(); return top >= 0 && bottom <= innerHeight; }), DRAWN_MS))) faults.push('the message is not in view');
  await page.goBack();
  if (!(await until(async () => pathOf(page).endsWith(`/task/${thread}`), DRAWN_MS))) faults.push(`Back leads to ${pathOf(page)}`);
});

const toggle = (page, name) => page.locator(`button[aria-label^="${name}"]`).filter({ visible: true }).first();

/**
 * bb's side panel on the page: Info and Diff each show the task's own. Messages has a tab only where Slack is
 * connected, which it never is in a practice bb.
 */
const tabsOf = (tools, on) => trial(tools, 'the side tabs', on, async (page, faults) => {
  const { phone, hit } = tools;
  if (phone) await hit(toggle(page, 'Show right panel'));
  for (const [title, shows] of [['Diff', 'tip.ts'], ['Info', 'Directory']]) {
    const tab = page.locator(`button[aria-label="${title}"]`).filter({ visible: true }).first();
    if (!(await until(async () => (await tab.count()) > 0))) { faults.push(`there is no ${title} tab`); continue; }
    await hit(tab);
    if (!(await until(async () => (await page.getByText(shows).filter({ visible: true }).count()) > 0, 10_000))) faults.push(`${title} does not show ${shows}`);
  }
}, async () => { await withRepo(tools, on, 'tabs'); });

/** The Diff tab of a change with a note lists its files, and one opens on the page. */
const listedOf = (tools, on) => trial(tools, 'a file of the Diff tab', on, async (page, faults) => {
  if (tools.phone) await tools.hit(toggle(page, 'Show right panel'));
  await tools.hit(page.locator('button[aria-label="Diff"]').filter({ visible: true }).first());
  const file = page.locator('[data-change-row$="tip.ts"]').filter({ visible: true }).first();
  if (!(await until(async () => (await file.count()) > 0, DRAWN_MS))) return faults.push('the tab lists no file');
  await tools.hit(file);
  if (!(await until(() => pathOf(page).endsWith(`/change/listed-${tools.width}/src/tips/tip.ts`)))) faults.push(`it leads to ${pathOf(page)}`);
}, () => noted(tools, on));

/** Gives a task a change with one note that is not sent. */
async function noted(tools, on) {
  const threadId = tools.thread(on);
  await withRepo(tools, on, 'listed');
  for (const { id } of (await tools.rpc('change_state', { threadId })).notes) await tools.rpc('change_unnote', { threadId, id });
  await tools.rpc('change_note', { threadId, note: { repo: `listed-${tools.width}`, path: 'src/tips/tip.ts', side: 'new', line: 1, code: 'export const TIPS = [5, 10, 15];', text: 'Why 15' } });
}

/** A change that holds a note is a row of the sheet, which opens the page of the change. */
const goOf = (tools, on) => trial(tools, 'the row of a change with a note', on, async (page, faults) => {
  await around(page, tools);
  await tools.hit(page.locator('aside ol button[data-opens="build"]:not([data-small-row]):visible').first());
  const row = page.locator('[data-task-page-shows]').getByRole('button', { name: /^The change/ }).filter({ visible: true }).first();
  if (!(await until(async () => (await row.count()) > 0, DRAWN_MS))) return faults.push('the sheet has no such row');
  await tools.hit(row);
  if (!(await until(() => pathOf(page).endsWith(`/task/${tools.thread(on)}/change`)))) faults.push(`it leads to ${pathOf(page)}`);
}, () => noted(tools, on));

/** A step that changed more files than a sheet shows at once: the press shows the rest. */
const MANY = Array.from({ length: 7 }, (_, index) => `src/more/file-${index + 1}.ts`);
const manyOf = (tools, on) => trial(tools, 'the rest of the files of a step', on, async (page, faults) => {
  await around(page, tools);
  await tools.hit(page.locator('aside ol button[data-opens="build"]:not([data-small-row]):visible').first());
  const step = page.locator('[data-task-page-shows="build"] li button').filter({ visible: true }).first();
  await step.waitFor();
  await tools.hit(step);
  const last = page.locator('[data-task-page-shows]').getByText('file-7.ts').filter({ visible: true });
  const more = button(page, /^Show 2 more files$/);
  if (!(await until(async () => (await more.count()) > 0, DRAWN_MS))) return faults.push('there is no press for the rest');
  if ((await last.count()) > 0) faults.push('the rest shows before the press');
  await tools.hit(more);
  if (!(await until(async () => (await last.count()) > 0 && (await more.count()) === 0))) faults.push('the rest does not show');
}, async () => {
  const task = tools.task(on);
  const repo = changedRepo(`many-${tools.width}`, MANY);
  const steps = task.plan.body.steps.map((step) => ({ ...step, files: MANY.map((file) => `${repo.name}/${file}`) }));
  await tools.bb('visor', 'set', tools.thread(on), JSON.stringify({ ...task, plan: { ...task.plan, body: { ...task.plan.body, steps } }, repos: [repo] }));
});

/** An agreed answer that leads to a change: Build this starts one task for two presses, and the sheet then leads to that task. */
const buildOf = (tools, on) => trial(tools, 'build what an answer leads to', on, async (page, faults) => {
  const starts = () => page.net.acts.filter((each) => each.name === 'answer_build').length;
  // Its session rests, which the page shows first.
  await around(page, tools);
  await tools.hit(page.locator('aside ol button[data-opens="answer"]:visible').first());
  const build = () => button(page, 'Build this');
  if (!(await until(() => takes(build()), DRAWN_MS))) return faults.push('there is no Build this');
  await acts(page, tools, faults, 'Build this', 'answer_build', build, (thing) => twice(page, tools, thing));
  const failed = 1;
  const open = button(page, 'Open the task that builds it');
  if (!(await until(async () => (await open.count()) > 0, DRAWN_MS))) return faults.push('the sheet does not lead to the new task');
  if (starts() > failed + 1) faults.push(`it started ${starts() - failed} tasks`);
  await tools.hit(open);
  if (!(await until(() => /\/threads\/\w+/.test(pathOf(page)) || (/\/task\/\w+/.test(pathOf(page)) && !pathOf(page).includes(tools.thread(on)))))) faults.push(`it leads to ${pathOf(page)}`);
}, async () => {
  const task = tools.task(on);
  await tools.bb('visor', 'set', tools.thread(on), JSON.stringify({ ...task, answer: { ...task.answer, buildThread: null, body: { ...task.answer.body, change: 'Both apps read the code from the clipboard.' } } }));
});

/** "Read GitHub again" comes where "See the reviews" stood, on a desk with no review: the second press of a double one reads nothing. */
const saysOf = (tools, on) => trial(tools, 'a double press on See the reviews', on, async (page, faults) => {
  const reads = [];
  await page.route((url) => url.pathname.endsWith('/plugins/visor/rpc/reviews_list'), async (route) => {
    const body = route.request().postData() ?? '';
    if (body.includes('true')) reads.push(body);
    const answer = await route.fetch();
    const read = await answer.json();
    await route.fulfill({ response: answer, json: { ...read, result: { ...read.result, reviews: [], problems: [] } } });
  });
  const reviews = `${new URL(page.url()).origin}/plugins/visor/reviews`;
  await page.goto(reviews);
  const link = button(page, 'Read GitHub again');
  if (!(await until(() => takes(link), DRAWN_MS))) return faults.push('a page with no review has no way to read again');
  const { x, width } = await link.boundingBox();
  await page.goto(`${reviews}/shop/999999`);
  const foot = button(page, 'See the reviews');
  if (!(await until(() => takes(foot), DRAWN_MS))) return faults.push('a review that is gone has no way on');
  const box = await foot.boundingBox();
  reads.length = 0;
  const at = [x + width / 2, box.y + box.height / 2];
  await page.mouse.click(...at);
  await pause(TWICE_MS);
  await page.mouse.click(...at);
  if (!(await until(() => takes(link)))) return faults.push('it does not lead to the reviews');
  await pause(SOON_MS / 6);
  if (reads.length > 0) faults.push('the second press read GitHub again');
  await tools.hit(link);
  if (!(await until(() => reads.length > 0))) faults.push('one press after it reads nothing');
});

/** A place over bb's full view of a diagram, which stands from the foot of the screen: a tap there closes it. */
const OVER_VIEW_PX = 90;
/** On a phone a diagram is a row that opens it in bb's own full view, which closes again. */
const diagramOf = (tools, on) => trial(tools, 'a diagram in full view', on, async (page, faults) => {
  const fold = page.locator('[data-task-page-shows] button[data-fold-row]').filter({ hasText: 'How it will work', visible: true }).first();
  await fold.waitFor();
  await tools.hit(fold);
  const row = page.locator('[data-task-page-shows] button[aria-haspopup="dialog"]').filter({ visible: true }).first();
  if (!(await until(async () => (await row.count()) > 0))) return faults.push('the plan has no diagram to open');
  await tools.hit(row);
  // bb keeps its side bars in the page as dialogs that are shut.
  const view = page.locator('[role="dialog"][data-state="open"]');
  if (!(await until(async () => (await view.locator('svg').count()) > 0, DRAWN_MS))) return faults.push('the diagram does not open');
  await page.touchscreen.tap(page.viewportSize().width / 2, OVER_VIEW_PX);
  if (!(await until(async () => (await view.count()) === 0))) faults.push('the diagram does not close');
});

/**
 * A question of bb's own card. The stub agent asks only for access, so bb's list of cards is given one that asks a question,
 * and bb's answer to it is given too: what the page sends is read from the request.
 */
const cardOf = (tools, on) => trial(tools, "a question of bb's own card", on, async (page, faults) => {
  const thread = tools.thread(on);
  const option = (label) => ({ label, value: label.toLowerCase(), description: `It is ${label.toLowerCase()}.` });
  const payload = { kind: 'user_question', questions: [{ id: 'colour', prompt: 'Which colour?', required: true, multiSelect: false, allowFreeText: true, options: [option('Blue'), option('Green')] }] };
  const sent = [];
  await page.route((url) => url.pathname.endsWith(`/threads/${thread}/interactions`), async (route) => {
    const answer = await route.fetch();
    await route.fulfill({ response: answer, json: (await answer.json()).map((card) => ({ ...card, payload })) });
  });
  await page.route((url) => ANSWERED.exec(url.pathname)?.[1] === thread, async (route) => {
    sent.push(route.request().postData() ?? '');
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  await page.reload();
  await tools.settled(page);
  const green = page.locator('[data-task-page-shows]').getByText('Green', { exact: true }).filter({ visible: true }).first();
  if (!(await until(async () => (await green.count()) > 0, DRAWN_MS))) return faults.push('the question does not show');
  await tools.hit(green);
  const answer = button(page, 'Answer');
  if (!(await until(() => takes(answer)))) return faults.push('a picked option does not open Answer');
  await twice(page, tools, answer);
  if (!(await until(() => sent.length > 0))) return faults.push('it sent nothing');
  await pause(SOON_MS / 6);
  if (sent.length > 1) faults.push(`two presses sent ${sent.length} answers`);
  if (!sent[0].includes('green')) faults.push(`it sent ${sent[0].slice(0, 200)}`);
});

/** The same show from the chat's own composer, by its button and by its keys. */
const showInChatOf = (tools, on) => trial(tools, 'Show what to change, in the chat', on, async (page, faults) => {
  const starts = () => page.net.acts.filter((each) => each.name === 'show_start').length;
  const show = page.getByRole('button', { name: 'Show what to change', exact: true }).filter({ visible: true }).first();
  // On a phone bb folds the composer until the user is in it.
  if (tools.phone) await tools.hit(page.locator('[contenteditable="true"]').filter({ visible: true }).last());
  if (!(await until(async () => (await show.count()) > 0, DRAWN_MS))) return faults.push('the composer has no such press');
  await tools.hit(show);
  if (!(await until(() => starts() === 1))) faults.push('it starts no show');
  // A phone's composer folds again after the press, and has no keys.
  if (tools.phone) return;
  if (!(await until(() => show.isEnabled(), DRAWN_MS))) faults.push('it cannot be pressed again');
  await page.locator('[contenteditable="true"]').filter({ visible: true }).last().click();
  await page.keyboard.press('Meta+Alt+KeyS');
  if (!(await until(() => starts() === 2))) faults.push('its keys start no show');
}, () => [`/plugins/visor/task/${tools.thread(on)}/chat`]);

/** The show press: no show-tell records in the practice bb, so it says that it failed, and takes the next press. */
const showOf = (tools, on) => trial(tools, 'Show on screen', on, async (page, faults) => {
  await around(page, tools);
  const show = page.locator(COLUMN).getByRole('button', { name: /^Show what to change/ }).filter({ visible: true }).first();
  await tellBox(page).fill('Make this blue');
  await tools.hit(show);
  if (!(await until(() => page.net.acts.some((each) => each.name === 'show_start')))) faults.push('it starts no show');
  if (!(await until(async () => (await page.locator('[data-sonner-toast], [role="alert"], [role="status"]').filter({ hasText: /show/i, visible: true }).count()) > 0, 10_000))) faults.push('a show that failed says nothing');
  if (!(await until(async () => (await show.count()) > 0 && (await show.isEnabled()), 10_000))) faults.push('it cannot be pressed again');
  if ((await tellBox(page).inputValue()) !== 'Make this blue') faults.push('the words typed are gone');
});

const tellBox = (page) => page.locator(REGION).getByPlaceholder(/^Tell Claude/).filter({ visible: true }).first();


/** A press of walk.mjs on a sheet, once the sheet drew it and it takes a press. set(): what the sample's record needs first. */
const onSheet = (tools, target, ends) => tools.press({ ...target, steps: async (page) => {
  await target.set?.();
  await until(() => takes(button(page, target.press)), DRAWN_MS);
} }, ends);

/** No state of the model is a closed thread with finished work that never landed: the closed one takes the record of a task whose report waits. */
const CLOSED = 'thread closed, never landed';
const ended = (task) => task.ended !== null;
const unlanded = (tools) => async () => { await tools.bb('visor', 'set', tools.thread(CLOSED), JSON.stringify(tools.task('ask: the report, lands on main'))); };

/** A second press right as the first one's answer lands, before the page read that the thread opened or that the task ended. */
const asItLands = (tools, name, act) => trial(tools, `${name}, pressed again as the answer lands`, CLOSED, async (page, faults) => {
  const thing = button(page, name);
  if (!(await until(() => takes(thing), DRAWN_MS))) return faults.push('it takes no press');
  const box = await thing.boundingBox();
  const at = [box.x + box.width / 2, box.y + box.height / 2];
  const point = tools.phone ? page.touchscreen.tap.bind(page.touchscreen) : page.mouse.click.bind(page.mouse);
  const answer = page.waitForResponse((response) => response.url().endsWith(`/rpc/${act}`));
  await point(...at);
  await answer;
  await pause(LOOK_MS);
  await point(...at);
  await pause(SOON_MS / 3);
  const acts = page.net.acts.filter((each) => each.name === act).length;
  if (acts !== 1) faults.push(`it ran ${acts} times`);
}, unlanded(tools));

/** The bar of a decided sheet stands where the press that decided was: a double press decides once and stays, and one press on Next goes on. */
const decidedOf = (tools, on) => trial(tools, 'a double press on Answer, then Next', on, async (page, faults) => {
  await tools.hit(page.getByText('It goes.').filter({ visible: true }).first());
  const answer = button(page, /^Answer/);
  if (!(await until(() => takes(answer)))) return faults.push('Answer takes no press');
  const answers = () => page.net.acts.filter((each) => each.name === 'decision_answer').length;
  const point = tools.phone ? page.touchscreen.tap.bind(page.touchscreen) : page.mouse.click.bind(page.mouse);
  await tools.hit(answer);
  // The second press comes as Next does, however long the answer took.
  const next = page.locator('[data-next]').filter({ visible: true }).first();
  if (!(await until(async () => (await next.count()) > 0))) return faults.push('the decided sheet has no Next');
  const box = await next.boundingBox();
  await point(box.x + box.width / 2, box.y + box.height / 2);
  await pause(SOON_MS / 3);
  if (!pathOf(page).endsWith(`/task/${tools.thread(on)}`)) return faults.push(`the second press went on to ${pathOf(page)}`);
  await tools.hit(next);
  if (!(await until(() => !pathOf(page).endsWith(`/task/${tools.thread(on)}`)))) faults.push('Next goes nowhere');
  if (answers() !== 1) faults.push(`it was answered ${answers()} times`);
});

/** A saved task starts once, so each width has one of its own. On a bb walked before it ran already: bb then starts nothing, and the page must say why. */
const savedOf = (tools, on) => trial(tools, 'bring a saved task back', on, async (page, faults) => {
  const { status } = await (await page.request.get(`${new URL(page.url()).origin}/api/v1/threads/${tools.thread(on)}`)).json();
  const back = page.locator('[data-task-page-shows]').getByRole('button', { name: 'Bring it back' }).filter({ visible: true }).first();
  await tools.hit(back);
  const ends = status === 'pending' ? async () => (await back.count()) === 0 : async () => (await page.locator(`${REGION} [role="alert"]`).filter({ visible: true }).count()) > 0;
  if (!(await until(ends, DRAWN_MS))) faults.push(status === 'pending' ? 'the task does not start' : 'the page does not say why it cannot start');
});

/** A task whose move is the user's with no message to send: one the plugin may still send on says so in place of its date. */
const PUT_OFF = 'accepted, no way to land named';

/**
 * Every state of the model, with a task and with none: the words and the presses of a sheet come from its state. Read as the
 * walk runs, as bin/check reads this file's list of screens with no loader for the plugin's code.
 */
async function statesOf() {
  const { FACT_STATES, TASK_STATES } = await import('../../bb-plugin-visor/test/support/states.ts');
  const names = (each) => each.map(({ name }) => name);
  const all = [...TASK_STATES, ...FACT_STATES];
  return { tasks: names(all.filter(({ task }) => task)), bare: names(all.filter(({ task }) => !task)) };
}
/** Whether the practice bb holds the state: seeds.mjs names the ones it cannot. */
const stands = (tools, on) => { try { return Boolean(tools.thread(on)); } catch { return false; } };

/** One sample per sheet that a stage draws, whoever's move it is. */
const STAGED = [
  'day-flow', 'day-tips', 'day-landed', 'day-merged', 'day-answered', 'day-small', 'day-ended', 'day-land-stopped', 'day-review', 'day-ticket', 'day-until', 'day-saved', 'day-paused',
  'ask: two questions', 'ask: the plan', 'ask: the report, lands on main', 'ask: a merge', 'interview: the next question is prepared', 'the next step is yours', 'the session stopped on an error',
];

/** A finger held on a row opens its menu after this long, with room (HOLD_MS in app/ui/useLongPress.ts). */
const HELD_MS = 700;
/** What a tap that closed the box could still open, it opens by then. */
const AFTER_MS = 1000;
/** The box that asks for a day, over the rows of a phone's Overview: a tap outside it closes it and opens no task, a drag out of it keeps it, and Escape closes it. */
const boxOf = (tools, on) => trial(tools, 'a press outside the box that asks for a day', on, async (page, faults) => {
  const rows = page.locator('[data-list-flat] [data-task-row]').filter({ visible: true });
  const box = page.getByRole('dialog', { name: 'Defer until' });
  const item = (name) => page.getByRole('menuitem', { name, exact: true }).filter({ visible: true }).first();
  const ask = async () => {
    const row = rows.filter({ hasText: on }).first();
    await row.waitFor();
    await row.evaluate((each) => each.scrollIntoView({ block: 'center' }));
    const { x, y, width, height } = await row.boundingBox();
    const touch = await page.context().newCDPSession(page);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x + width / 2, y: y + height / 2 }] });
    await pause(HELD_MS);
    // Ended with no click: how a held finger lets go is walked with the list.
    await touch.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    await item('For later').waitFor();
    await tools.hit(item('For later'));
    await item('In an hour').waitFor();
    await pause(AFTER_MS);
    await tools.hit(item('On a day I pick'));
    await box.waitFor();
    await pause(AFTER_MS);
  };
  await ask();
  const from = await box.getByRole('heading').boundingBox();
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2, 5, { steps: 5 });
  await page.mouse.up();
  await pause(AFTER_MS);
  if ((await box.count()) === 0) { faults.push('a drag out of the box closes it'); await ask(); }
  await page.keyboard.press('Escape');
  if (!(await until(async () => (await box.count()) === 0))) faults.push('Escape does not close it');
  await ask();
  const stood = pathOf(page);
  const about = await box.boundingBox();
  let at = null;
  for (const row of await rows.all()) {
    const each = await row.boundingBox();
    const middle = each && each.y + each.height / 2;
    if (middle > 60 && middle < page.viewportSize().height - 60 && (middle < about.y - 10 || middle > about.y + about.height + 10)) { at = [each.x + each.width / 2, middle]; break; }
  }
  if (!at) return faults.push('no row stands outside the box');
  await page.touchscreen.tap(...at);
  if (!(await until(async () => (await box.count()) === 0))) faults.push('a tap outside does not close it');
  await pause(AFTER_MS);
  if (pathOf(page) !== stood) faults.push(`the tap that closed it opened ${pathOf(page)}`);
}, async () => {
  await tools.rpc('defer_clear', { threadId: tools.thread(on) });
  return ['/plugins/visor/overview'];
});

export const uncovered = {
  'app/CardSheet.tsx#ChatSheet onClick "Open the chat"': "no plugin of the practice bb draws a card of its own",
  'app/KeyedTitle.tsx#KeyedTaskLink onClick "Open the task"': 'it stands in a message of a session that names a task, and the stub agent writes none',
};

export const screens = {
  'task-stages': {
    reaches: inPlugin('app/TaskPage.tsx', 'app/StageSheet.tsx', 'app/record.tsx', 'app/ListTab.tsx', 'app/ui/Stages.tsx', 'app/ui/Sheet.tsx', 'read/parts.ts', 'read/page.ts'),
    walk: (tools) => inTurn([
      ...STAGED.map((on) => () => rowsOf(tools, on)),
      () => footOf(tools, 'ask: the plan', 'intent', 'build'),
      () => footOf(tools, 'ask: the report, lands on main', 'build', 'built'),
      ...(tools.phone ? [] : [() => wideOf(tools, 'day-flow')]),
    ]),
  },
  'task-states': {
    reaches: inPlugin('app/StageSheet.tsx', 'app/StuckSheet.tsx', 'app/record.tsx', 'read/move.ts', 'read/parts.ts', 'read/row.ts', 'test/support/states.ts'),
    walk: async (tools) => {
      const { tasks, bare } = await statesOf();
      await inTurn([
        ...tasks.filter((on) => !STAGED.includes(on) && stands(tools, on)).map((on) => () => rowsOf(tools, on)),
        ...bare.filter((on) => stands(tools, on)).map((on) => () => tools.reads(on, 'This thread carries no task.')),
      ]);
    },
  },
  'task-parts': {
    reaches: inPlugin('app/StageSheet.tsx', 'app/record.tsx', 'app/frame.tsx', 'app/ChangePage.tsx', 'app/ui/Fold.tsx'),
    walk: (tools) => inTurn([
      () => foldsOf(tools, 'the next step is yours'),
      () => stepOf(tools, 'day-landed'),
      () => heldOf(tools, 'the next step waits on someone, linked', 'ask: two questions'),
      () => linkOf(tools, 'PR: a branch rule blocks it', /on GitHub$/, /^https:\/\/github\.com\/demo\/shop\/pull\/\d+$/),
      () => linkOf(tools, 'PR: the review waits', /shop/, /^https:\/\/github\.com\/demo\/shop\/pull\/\d+$/),
      () => footOf(tools, 'the next step is yours', 'intent', 'build'),
      () => againOf(tools, 'the change', 'on main: landed', ['task_repos'], '/change', 'did not load', '[data-sheet="change"]'),
      () => againOf(tools, 'the notes', 'the plan was sent back, the session rests', ['change_state'], '/change', 'Your notes', '[data-sheet="change"]'),
      () => againOf(tools, 'the task', 'the plan was withdrawn, the session rests', ['task_get', 'tasks_all'], '', 'The task did not load', '[data-task-page-shows] [data-sheet]'),
      ...(tools.phone ? [] : [() => againOf(tools, 'the task, once bb is gone', 'the plan was sent back, the session works', ['task_get', 'tasks_all'], '', 'The task did not load', '[data-task-page-shows] [data-sheet]', NO_ANSWER)]),
      () => briefOf(tools, 'day-ticket'),
      () => manyOf(tools, 'accepted, no repo changed'),
      () => goOf(tools, 'a command ended, the session rests'),
      () => buildOf(tools, 'the answer is agreed'),
      tools.phone ? () => diagramOf(tools, 'ask: the plan') : () => saysOf(tools, 'day-ended'),
    ]),
  },
  'task-box': {
    reaches: inPlugin('app/ui/Dialog.tsx', 'app/DeferDialog.tsx'),
    walk: (tools) => (tools.phone ? boxOf(tools, 'the next step is to start') : undefined),
  },
  'task-moves': {
    reaches: inPlugin('app/StageSheet.tsx', 'app/StuckSheet.tsx', 'app/TaskMove.tsx', 'app/TaskClose.tsx', 'domains/tasks/', 'read/move.ts'),
    walk: (tools) => inTurn([
      () => onSheet(tools, { name: 'I did it', on: 'the next step is yours', press: 'I did it' }, { act: 'step_set', gone: 'I did it', record: (task) => task.steps[0].state === 'done' }),
      () => onSheet(tools, { name: 'end a closed pull request', on: 'PR: closed without a merge', press: /^End (the task|it anyway)/ }, { act: 'task_close', gone: /^End the task$/m, record: ended, within: LISTED_MS }),
      () => onSheet(tools, { name: 'end what stopped short', on: 'mechanic task, stopped short', press: 'End the task' }, { act: 'task_close', gone: /^End the task$/m, record: ended, within: LISTED_MS }),
      () => onSheet(tools, { name: 'open a closed task again', on: CLOSED, set: unlanded(tools), press: 'Open it again' }, { act: 'task_open', gone: 'It was closed before it landed', within: LISTED_MS }),
      () => trial(tools, 'a closed task from the stage of its report', CLOSED, async (page, faults) => {
        await around(page, tools);
        await tools.hit(page.locator('aside ol button[data-opens="built"]:visible').first());
        for (const way of ['Open it again', 'End it']) if (!(await until(async () => (await button(page, way).count()) > 0))) faults.push(`it has no ${way}`);
      }, unlanded(tools)),
      () => onSheet(tools, { name: 'end a closed task', on: CLOSED, set: unlanded(tools), press: 'End it' }, { act: 'task_close', gone: /^End it$/m, record: ended, within: LISTED_MS }),
      () => asItLands(tools, 'Open it again', 'task_open'),
      () => asItLands(tools, 'End it', 'task_close'),
      () => savedOf(tools, tools.phone ? 'day-saved' : 'saved for later, never begun'),
      () => onSheet(tools, { name: 'bring back a task put off', on: PUT_OFF, set: () => tools.rpc('defer_set', { threadId: tools.thread(PUT_OFF), until: Date.now() + 86_400_000 }), press: 'Bring it back' }, { act: 'defer_clear', gone: 'Bring it back' }),
      () => onSheet(tools, { name: 'open the chat of a folder bb could not make', on: 'bb could not set up the workspace', press: 'Open the chat' }, { act: null, at: /\/chat$/, reload: { at: /\/chat$/ }, back: { at: /\/task\/\w+$/ } }),
    ]),
  },
  'task-words': {
    reaches: inPlugin('app/StageSheet.tsx', 'app/StuckSheet.tsx', 'app/TaskMove.tsx', 'app/CardSheet.tsx', 'read/bbcard.ts', 'read/move.ts'),
    walk: (tools) => inTurn([
      () => decidedOf(tools, 'ask: one question'),
      () => sends(tools, { name: 'resume', on: 'held by the user', press: 'Resume', says: 'Go on with the task' }),
      () => sends(tools, { name: 'it came', on: 'the next step waits on someone, no link', press: 'It came, go on', says: 'waited on has come: the design team' }),
      () => sends(tools, { name: 'propose a pull request again', on: 'PR: closed without a merge', press: 'Propose it again', says: 'visor_propose_pulls' }),
      () => sends(tools, { name: 'go on at rest', on: "it rests on the user's reaction", press: 'Go on', says: 'Go on with the task' }),
      () => sends(tools, { name: 'answer a rest', on: "it rests on the user's reaction", steps: (page) => page.getByPlaceholder('Your answer').filter({ visible: true }).fill('The second one'), press: 'Send it to Claude', says: 'The second one' }),
      () => sends(tools, { name: "answer a card of bb's own", on: 'day-card', steps: async (page) => { if (!(await until(() => button(page, 'Allow once').isEnabled(), 10_000))) throw new Error('the card does not show'); }, press: 'Allow once', says: 'allow_once', call: ANSWERED }),
      () => sends(tools, { name: "refuse a card of bb's own", on: "a card of bb's own waits in the chat", steps: (page) => until(() => takes(button(page, 'Refuse')), DRAWN_MS), press: 'Refuse', says: 'deny', call: ANSWERED }),
      () => cardOf(tools, 'day-card'),
      () => sends(tools, { name: 'go on after an error', on: 'the session stopped on an error', press: 'Go on with step 1', says: 'step 1' }),
      () => trial(tools, 'open a terminal that is gone', 'a command runs in the terminal', async (page, faults) => {
        await tools.hit(button(page, 'Open the terminal'));
        if (!(await until(async () => (await page.getByRole('alert').filter({ hasText: 'did not open the terminal', visible: true }).count()) > 0))) faults.push('the page says nothing');
      }),
    ]),
  },
  'task-chat': {
    reaches: inPlugin('app/TaskPage.tsx', 'app/WholeMessage.tsx', 'app/ShowAction.tsx', 'app/PageTabs.tsx', 'app/ui/Stages.tsx'),
    walk: (tools) => inTurn([
      () => chatOf(tools, 'the next step is to start'),
      () => sends(tools, { name: 'tell Claude', on: 'every step done, no report', steps: async (page) => { await around(page, tools); await tellBox(page).fill('Use the blue one'); }, press: (page) => page.locator(COLUMN).getByRole('button', { name: 'Send', exact: true }).filter({ visible: true }).first(), says: 'Use the blue one' }),
      () => tabsOf(tools, 'accepted, no draft yet'),
      () => wholeOf(tools, 'day-tips'),
      () => showOf(tools, 'the answer is not written'),
      () => showInChatOf(tools, 'the report was sent back, at rest'),
      () => listedOf(tools, 'a command ended, the session rests'),
    ]),
  },
  'task-change': {
    reaches: inPlugin('app/ChangePage.tsx', 'app/change.ts', 'app/ui/Change.tsx', 'app/ui/LinedDiff.tsx', 'domains/change/', 'read/notes.ts', 'read/page.ts'),
    walk: (tools) => changeOf(tools, 'the next step is in doing, the session rests'),
  },
  'task-swarm': {
    reaches: inPlugin('app/swarm.tsx', 'app/StageSheet.tsx', 'read/swarm.ts', 'read/split.ts', 'domains/swarm/'),
    walk: (tools) => inTurn(['at work on step 1', 'the check refused the report, the session rests'].map((on) => () => swarmOf(tools, on, { 'Price table': 'day-landed', Receipt: 'day-tips' }))),
  },
};
