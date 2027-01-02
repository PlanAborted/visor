// The walk of a task's page: each stage, what a sheet of a task at rest lets the user press, the chat, the side tabs, the
// change and a swarm. The asks a sheet holds are walked by the asks' own file.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';

const inPlugin = (...paths) => paths.map((each) => `bb-plugin-visor/${each}`);
/** The repos of the practice bb. */
const REPOS = path.join(process.env.PRESS_WALK_ROOT ?? '', 'repos');
const REGION = '[data-bb-plugin="visor"]';
const SENT = /\/api\/v1\/threads\/(\w+)\/send$/;
const ANSWERED = /\/api\/v1\/threads\/(\w+)\/interactions\/\w+\/(?:resolve|respond)$/;
/** The most a press may take until the page shows its end, as walk.mjs has it. */
const SOON_MS = 10_000;
const LOOK_MS = 50;
/** The most one of these may take: the change of a task goes through each of its presses in turn. */
const TRIAL_MS = 180_000;
/** The most a sheet may take to draw its press once the page's reads ended, on a laptop that runs other walks. */
const DRAWN_MS = 10_000;

const until = async (holds, ms = SOON_MS) => {
  for (const end = Date.now() + ms; !(await holds()); await pause(LOOK_MS)) if (Date.now() > end) return false;
  return true;
};
const each = (walks) => { for (const walk of walks) walk(); };
const button = (page, name) => page.locator(REGION).getByRole('button', { name }).filter({ visible: true }).first();
/** Whether a press is there and takes one: a sheet can still draw its press shut. */
// Read in one go: a press can leave the page between two questions, and a locator then waits for it to come back.
const takes = (thing) => thing.evaluateAll(([each]) => Boolean(each) && !each.matches(':disabled, [aria-disabled="true"]') && each.closest('[inert]') === null);
/** The most until a scene that starts again has run two commands: its first one takes 15 s with the pause after it (seed/scenes.json). */
const SCENE_MS = 40_000;
/** Words no page may show: a value nobody filled in. */
const BROKEN = /undefined|\[object|NaN|Invalid Date/;

/** A trial of walk.mjs. set(): what the sample's record needs first; it gives back the paths to open and to come from, when they are not the task's page. */
const trial = (tools, name, on, work, set) => tools.trial(name, on, work, { set, timeout: TRIAL_MS });

/** The row at the top of a phone's page, which names where its press leads. */
const back = (page, name) => page.locator(`${REGION} nav[aria-label="Back"]`).getByRole('button', { name, exact: true }).filter({ visible: true }).first();
/** What stands around the sheet: bb's own sidebar has a box to write in as well. */
const COLUMN = 'aside[aria-label="About the task"]';
const ROWS = 'aside ol button[data-opens]:visible';
/** What stands around the sheet: beside it on a wide page, else a press away, as it is at a desk with bb's side panel open. */
async function around(page, { hit }) {
  if ((await page.locator(ROWS).count()) > 0) return;
  await hit(button(page, 'About this task'));
  if (!(await until(async () => (await page.locator(ROWS).count()) > 0))) throw new Error('the stages do not show');
}

/** Presses each stage and each small row of a task, one after the other: each shows its sheet, and a reload keeps its stage. */
const rowsOf = (tools, on) => trial(tools, `the rows of: ${on}`, on, async (page, fault) => {
  await around(page, tools);
  const count = await page.locator(ROWS).count();
  if (count === 0) fault('it has no stage');
  for (let index = 0; index < count; index += 1) {
    await around(page, tools);
    const row = page.locator(ROWS).nth(index);
    const [stage, name] = [await row.getAttribute('data-opens'), (await row.innerText()).split('\n')[0]];
    await tools.hit(row);
    const sheet = page.locator(`[data-task-page-shows="${stage}"]`).filter({ visible: true });
    const drew = await until(async () => (await sheet.locator('[data-sheet]').count()) > 0 && (await sheet.innerText()).trim() !== '');
    if (!drew) { fault(`${name} shows no sheet`); continue; }
    const says = await sheet.innerText();
    if ((await sheet.locator('[data-sheet="asks"]').count()) > 0 && (await sheet.locator('[data-sheet-bar] :is(button, a), [data-sheet-foot]').count()) === 0 && !says.includes('Nothing lands before that.')) fault(`${name} asks and has no press`);
    if (BROKEN.test(says)) fault(`${name} shows ${BROKEN.exec(says)[0]}`);
    if ((await row.isVisible()) && (await row.getAttribute('aria-current')) !== 'true') fault(`${name} is not the chosen row`);
    if (index === count - 1) {
      await tools.settled(page);
      await page.reload();
      await tools.settled(page);
      if ((await sheet.count()) === 0) fault(`a reload leaves ${name}`);
    }
  }
});

/** The foot of a stage that asks nothing leads to what waits on the user, in its own stage. */
const footOf = (tools, on, from, to) => trial(tools, `the foot that leads to the ask: ${on}`, on, async (page, fault) => {
  await around(page, tools);
  await tools.hit(page.locator(`aside ol button[data-opens="${from}"]:not([data-small-row]):visible`).first());
  const foot = page.locator('button[data-sheet-foot]').filter({ visible: true }).first();
  if (!(await until(async () => (await foot.count()) > 0))) return fault(`${from} has no foot`);
  await tools.hit(foot);
  if (!(await until(async () => (await page.locator(`[data-task-page-shows="${to}"] [data-sheet="asks"]`).filter({ visible: true }).count()) > 0))) fault(`it does not lead to the ask in ${to}`);
});

/** A page as wide as a desk without bb's side panel: the stages stand beside the sheet, which a row changes with no other press. */
const wideOf = (tools, on) => trial(tools, 'the stages beside the sheet', on, async (page, fault) => {
  await tools.hit(toggle(page, 'Hide right panel'));
  if (!(await until(async () => (await page.locator(ROWS).count()) > 0))) return fault('the stages do not stand beside the sheet');
  for (const row of await page.locator(ROWS).all()) {
    await tools.hit(row);
    const stage = await row.getAttribute('data-opens');
    if (!(await until(async () => (await row.getAttribute('aria-current')) === 'true' && (await page.locator(`[data-task-page-shows="${stage}"] [data-sheet]`).filter({ visible: true }).count()) > 0))) fault(`${(await row.innerText()).split('\n')[0]} does not show`);
  }
});

/** What a sheet shows beside its asks: its folds, a step of the past, a task that waits, and what leads out of bb. */
const foldsOf = (tools, on) => trial(tools, `the folds of: ${on}`, on, async (page, fault) => {
  const fold = page.locator('[data-task-page-shows] button[data-fold-row]').filter({ visible: true }).first();
  await fold.waitFor();
  await tools.hit(fold);
  if (!(await until(async () => (await fold.getAttribute('aria-expanded')) === 'true'))) fault('a fold does not open');
  // Scrolled past, its title stays at the top as a second way to shut it.
  const body = page.locator('[data-task-page-shows] [data-sheet-body]').filter({ visible: true }).first();
  await fold.evaluate((row) => { row.closest('[data-fold-part]').querySelector('[data-fold-inside]').style.minHeight = '2000px'; });
  const pin = page.locator('[data-fold-pin]:not(.invisible) button').filter({ visible: true }).first();
  // The fold slides open, so there is nothing to scroll past at first.
  const scrolled = async () => {
    await body.evaluate((box) => { box.scrollTop = box.scrollHeight / 2; });
    return (await pin.count()) > 0;
  };
  if (!(await until(scrolled))) return fault('its title does not stay while its content scrolls');
  await tools.hit(pin);
  if (!(await until(async () => (await fold.getAttribute('aria-expanded')) === 'false'))) fault('its title at the top does not shut it');
});
const stepOf = (tools, on) => trial(tools, 'a step of a stage that is over', on, async (page, fault) => {
  await around(page, tools);
  await tools.hit(page.locator('aside ol button[data-opens="build"]:not([data-small-row]):visible').first());
  const step = page.locator('[data-task-page-shows="build"] li button').filter({ visible: true }).first();
  await step.waitFor();
  const title = (await step.innerText()).trim();
  await tools.hit(step);
  if (!(await until(async () => (await page.locator('[data-task-page-shows] [data-sheet]').filter({ visible: true }).getAttribute('aria-label')) === title))) fault(`${title} does not show its own sheet`);
});
const heldOf = (tools, on, by) => trial(tools, 'the task that holds this one back', on, async (page, fault) => {
  const open = page.locator('[data-sheet-bar]').getByRole('button', { name: /^Open/ }).filter({ visible: true }).first();
  if (!(await until(() => takes(open), DRAWN_MS))) return fault('the sheet does not lead to it');
  await tools.hit(open);
  if (!(await until(() => pathOf(page).includes(tools.thread(by))))) fault(`it leads to ${pathOf(page)}`);
}, () => tools.set(on, ({ ...tools.task(on), steps: tools.task(on).steps.map((step) => ({ ...step, waitsOn: tools.thread(by), waitsOnName: by })) })).then(() => undefined));
/** A link out of bb: the walk refuses the address, so it is proven by what the link names. */
const linkOf = (tools, on, name, to) => trial(tools, `the link ${name}`, on, async (page, fault) => {
  const link = page.locator('[data-task-page-shows]').getByRole('link', { name }).filter({ visible: true }).first();
  if (!(await until(async () => (await link.count()) > 0, DRAWN_MS))) return fault('there is no such link');
  const [opened] = await Promise.all([page.waitForEvent('popup', { timeout: SOON_MS }).catch(() => null), tools.hit(link)]);
  if (!opened) return fault('it opens no new tab');
  if (!to.test((await link.getAttribute('href')) ?? '')) fault(`it leads to ${await link.getAttribute('href')}`);
  await opened.close();
});
/** What the brief links to, in the fold of the intent that holds it: a page, and a ticket of the task. */
const briefOf = (tools, on) => trial(tools, 'the links of a brief', on, async (page, fault) => {
  await around(page, tools);
  await tools.hit(page.locator('aside ol button[data-opens="intent"]:not([data-small-row]):visible').first());
  const shut = page.locator('[data-task-page-shows="intent"] button[data-fold-row][aria-expanded="false"]').filter({ visible: true });
  if (!(await until(async () => (await shut.count()) > 0))) return fault('the intent has no fold');
  while ((await shut.count()) > 0) await tools.hit(shut.first());
  for (const [name, to] of [['The price list', 'https://example.com/prices'], ['SHOP-30', 'https://shop.atlassian.net/browse/SHOP-30']]) {
    const link = page.locator('[data-task-page-shows="intent"]').getByRole('link', { name, exact: true }).filter({ visible: true }).first();
    if (!(await until(async () => (await link.count()) > 0))) { fault(`${name} is no link`); continue; }
    const [opened] = await Promise.all([page.waitForEvent('popup', { timeout: SOON_MS }).catch(() => null), tools.hit(link)]);
    if (!opened) fault(`${name} opens no new tab`);
    if ((await link.getAttribute('href')) !== to) fault(`${name} leads to ${await link.getAttribute('href')}`);
    await opened?.close();
  }
}, async () => {
  const task = tools.task(on);
  const brief = { problem: 'The footer is English.', build: 'A French footer.', words: [], version: 1, revision: null, at: 1, ...task.brief, links: [{ label: 'The price list', url: 'https://example.com/prices' }], where: { epic: null, screen: null, after: [], ...task.brief?.where, before: [{ key: 'SHOP-30', what: 'The English footer' }] } };
  await tools.set(on, ({ ...task, brief }));
});
/** A gateway's answer for a server that gave none, and an answer of bb that a call failed. */
const NO_ANSWER = { status: 503, says: { code: 'transport_error', message: 'The walk gave no answer' } };
const FAILS = { status: 500, says: { ok: false, error: { message: 'The walk made this fail' } } };
/** The most until the page says that bb is gone: it takes a shorter time for a phone that wakes (LONG_S in app/outage.ts). */
const GONE_MS = 60_000;
/** A read that fails says so, and Read again reads it once more. */
const againOf = (tools, name, on, calls, part, says, shows, { status, says: said } = FAILS) => trial(tools, `read again: ${name}`, on, async (page, fault) => {
  const url = (each) => calls.some((call) => each.pathname.endsWith(`/plugins/visor/rpc/${call}`));
  const failing = (route) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(said) });
  await page.route(url, failing);
  await page.goto(`${new URL(page.url()).origin}/plugins/visor/task/${tools.thread(on)}${part}`);
  // bb's sidebar has a list of its own that failed as well.
  const failed = page.locator('[role="alert"]').filter({ hasText: says, visible: true }).first();
  const again = failed.getByRole('button', { name: 'Read again' });
  if (!(await until(() => takes(again), status === FAILS.status ? DRAWN_MS : GONE_MS))) return fault('the page does not say that the read failed');
  const asked = () => page.net.acts.filter((each) => calls.includes(each.name)).length;
  // With no answer the page asks again by itself, every 5 s: the press comes right after such a read, and brings its own.
  let before = asked();
  if (status === NO_ANSWER.status) await until(() => asked() > before, DRAWN_MS);
  await page.unroute(url, failing);
  before = asked();
  await tools.hit(again);
  if (!(await until(() => asked() > before))) fault('it reads nothing');
  if (!(await until(async () => (await page.locator(shows).filter({ visible: true }).count()) > 0, DRAWN_MS))) fault('it does not show what it read');
  if (!(await until(async () => (await failed.count()) === 0))) fault('it still says that it failed');
}, () => withRepo(tools, on, `again-${name.replace(/\W+/g, '-')}`).then(() => undefined));

/** Presses what asks bb itself, a message to the session (SENT) or the answer to its card (ANSWERED). steps(page): what comes before it. says: the words the session gets. */
const sends = (tools, { name, on, steps = async () => {}, press, says, call = SENT }) => {
  const thread = tools.thread(on);
  const thing = (page) => (typeof press === 'function' ? press(page) : button(page, press));
  return trial(tools, name, on, async (page, fault) => {
    await steps(page);
    const sent = page.waitForRequest((request) => call.exec(new URL(request.url()).pathname)?.[1] === thread, { timeout: SOON_MS }).catch(() => null);
    await tools.hit(thing(page));
    const request = await sent;
    if (!request) return fault('it sent nothing');
    const body = request.postData() ?? '';
    if (!body.includes(says)) fault(`it sent ${body.slice(0, 200)}`);
    if (!(await request.response().catch(() => null))?.ok()) fault('bb did not take what it sent');
  });
};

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

const withRepo = async (tools, on, name) => tools.set(on, ({ ...tools.task(on), repos: [changedRepo(`${name}-${tools.width}`)] }));

/** The change of a task: a file opened, a note kept, removed and sent, and the way back. */
const changeOf = (tools, on) => trial(tools, 'the change, its files and its notes', on, async (page, fault) => {
  const { rpc, hit, settled } = tools;
  const thread = tools.thread(on);
  const at = async (wanted, when) => { if (!(await until(() => pathOf(page).endsWith(wanted)))) fault(`${when}: it is at ${pathOf(page).replace(thread, '<task>')}, not at ${wanted}`); };
  const file = (name) => page.locator(`[data-change-file$="${name}"]`).filter({ visible: true });
  const row = (name) => page.locator(`[data-change-row$="${name}"]`).filter({ visible: true }).first();
  const lost = page.getByText('Now gone').filter({ visible: true });
  if (!(await until(async () => (await lost.count()) > 0, DRAWN_MS))) fault('a note on a file that left the change does not show');
  else {
    await tools.hit(button(page, 'Remove'));
    if (!(await until(async () => (await lost.count()) === 0))) fault('a note on a file that left the change cannot be removed');
  }
  const see = async (thing, what, ms) => { if (!(await until(async () => (await thing.count()) > 0, ms))) fault(what); };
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
  if (!(await until(async () => (await wrap.getAttribute('aria-pressed')) !== was))) fault('the wrap press does nothing');
  const line = page.locator('[data-change-file$="tip.ts"] diffs-container [data-line="1"]:not([data-line-type="change-deletion"])').filter({ visible: true }).first();
  const field = page.getByRole('textbox', { name: 'Your note' }).filter({ visible: true });
  await see(line, 'the file draws no line', 10_000);
  await hit(line);
  await see(field, 'a pressed line opens no note');
  await hit(button(page, 'Never mind'));
  if (!(await until(async () => (await field.count()) === 0))) fault('Never mind keeps the note open');
  await hit(line);
  await field.fill('Say why 15');
  await hit(button(page, 'Keep the note'));
  const card = page.getByText('Say why 15').filter({ visible: true });
  await see(card, 'the kept note does not show');
  await page.reload();
  await settled(page);
  await see(card, 'a reload loses the note', 10_000);
  await hit(button(page, 'Remove'));
  if (!(await until(async () => (await card.count()) === 0))) fault('a removed note still shows');
  await hit(line);
  await field.fill('Say why 15');
  await hit(button(page, 'Keep the note'));
  await see(card, 'a second note does not show');
  // On a narrow page the file covers the list; bb's side panel makes it narrow at a desk too, and a phone's row shuts it.
  const shut = tools.phone ? back(page, 'The change') : button(page, 'Close the file');
  if ((await shut.count()) > 0) {
    await hit(shut);
    await at('/change', 'a closed file');
  }
  const search = page.getByRole('searchbox', { name: 'Find a file' }).or(page.getByLabel('Find a file')).filter({ visible: true }).first();
  await search.fill('total');
  if (!(await until(async () => (await row('total.ts').count()) > 0 && (await row('tip.ts').count()) === 0))) fault('the search does not find a file by its name');
  await hit(button(page, 'Clear the search'));
  if (!(await until(async () => (await row('tip.ts').count()) > 0))) fault('Clear the search does not bring the files back');
  await hit(button(page, /^Send 1 note to Claude/));
  await see(page.getByText('Sent to Claude: 1 note.').filter({ visible: true }), 'the page does not say that the note went', DRAWN_MS);
  if ((await rpc('change_state', { threadId: thread })).notes.length > 0) fault('a sent note is still kept');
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

const LIST = '/plugins/visor/overview';
/** A task's row in the list: a desk has it in bb's sidebar on every page, a phone on the Overview alone. */
const rowOf = (page, { phone, thread }, on) => page.locator(`${phone ? '[data-list-flat]' : ':is([data-list-live], [data-dock])'} a[data-sidebar-thread-id="${thread(on)}"]`).filter({ visible: true }).first();
/** The view the page shows, null while it shows none. */
const viewOn = async (page) => {
  const sheet = page.locator('[data-task-page-shows]').filter({ visible: true });
  return (await sheet.count()) > 0 ? sheet.first().getAttribute('data-task-page-shows') : null;
};

/**
 * A press on a task opens where its work stands, whatever stage the user left it on: from another task's page, from its own
 * page left open, and from its chat. Back and a reload show the stage they left.
 */
const visitOf = (tools, on, other) => trial(tools, 'a press opens the step in hand, whatever was left open', on, async (page, fault) => {
  const { hit, settled, phone, thread } = tools;
  const at = (name) => pathOf(page).endsWith(`/task/${thread(name)}`);
  const shows = async (stage, when) => {
    if (!(await until(async () => at(on) && (await viewOn(page)) === stage))) fault(`${when}: ${pathOf(page)} shows ${await viewOn(page)}, not ${stage}`);
    await settled(page);
  };
  const pressRow = async (name) => {
    if (phone && !pathOf(page).endsWith(LIST)) await hit(back(page, 'Overview'));
    await hit(rowOf(page, tools, name));
  };
  const leaveOnIntent = async (when) => {
    await around(page, tools);
    await hit(page.locator('aside ol button[data-opens="intent"]:not([data-small-row]):visible').first());
    await shows('intent', when);
  };
  await pressRow(on);
  await shows('build', 'the first press');
  await leaveOnIntent('a press on the Intent');
  await page.reload();
  await shows('intent', 'a reload');
  if (phone) {
    await hit(back(page, 'Overview'));
    if (!(await until(() => pathOf(page).endsWith(LIST)))) fault(`the row leads to ${pathOf(page)}`);
    await settled(page);
    await page.goForward();
    await shows('intent', 'the browser back on the page');
  }
  await pressRow(other);
  if (!(await until(() => at(other)))) fault(`the other row leads to ${pathOf(page)}`);
  await settled(page);
  if (!phone) {
    await page.goBack();
    await shows('intent', 'Back');
    await page.goForward();
    await settled(page);
  }
  await pressRow(on);
  await shows('build', 'a press after another task');
  if (phone) return;
  await leaveOnIntent('the Intent again');
  await pressRow(on);
  await shows('build', 'a press on the task already open');
  await leaveOnIntent('the Intent a third time');
  const overChat = async () => { await hit(button(page, /^Chat$/)); await settled(page); };
  await overChat();
  await overChat();
  await shows('intent', 'the way out of the chat');
  await overChat();
  if (!pathOf(page).endsWith('/chat')) fault(`Chat leads to ${pathOf(page)}`);
  await pressRow(on);
  await shows('build', 'a press from its chat');
}, async () => [LIST]);

/** A page left open stays on its stage when the work goes on to the next one. */
const staysOf = (tools, on, next) => trial(tools, 'the work goes on under an open page', on, async (page, fault) => {
  if (!(await until(async () => (await viewOn(page)) === 'build'))) return fault('it does not open on the build');
  await tools.settled(page);
  await tools.set(on, tools.task(next));
  await around(page, tools);
  if (!(await until(async () => (await page.locator('aside ol button[data-opens="built"]:visible').first().innerText()).includes('Finished')))) fault('the report does not come');
  if (pathOf(page).endsWith('/about')) await page.goBack();
  if (!(await until(async () => (await viewOn(page)) !== null))) fault('no sheet shows');
  await tools.settled(page);
  if ((await viewOn(page)) !== 'build') fault(`the page moved to ${await viewOn(page)} by itself`);
});

/** A swarm on the page of its lead: each part opens its own page, and Back leads to the lead. */
const swarmOf = (tools, on, parts) => trial(tools, `a swarm and its parts: ${on}`, on, async (page, fault) => {
  const { hit, settled } = tools;
  const thread = tools.thread(on);
  if (!(await until(async () => (await page.locator('[data-task-page-shows="build"]').filter({ visible: true }).count()) > 0))) {
    await around(page, tools);
    await hit(page.locator('aside ol button[data-opens="build"]:visible').first());
  }
  if (!(await until(async () => (await page.locator('[data-task-page-shows]').filter({ visible: true }).innerText()).includes('Till')))) fault('the part not started does not show');
  for (const [name, each] of Object.entries(parts)) {
    const part = page.locator('[data-task-page-shows]').getByRole('button', { name, exact: true }).filter({ visible: true }).first();
    if (!(await until(async () => (await part.count()) > 0))) { fault(`${name} is no press`); continue; }
    await hit(part);
    if (!(await until(() => pathOf(page).endsWith(`/task/${tools.thread(each)}`)))) fault(`${name} leads to ${pathOf(page)}`);
    await settled(page);
    if (!(await until(async () => (await page.locator('[data-task-page-shows] [data-sheet]').filter({ visible: true }).count()) > 0))) fault(`the page of ${name} shows no sheet`);
    await page.goBack();
    await settled(page);
    if (!(await until(async () => pathOf(page).endsWith(`/task/${thread}`) && (await part.count()) > 0))) fault(`Back from ${name} does not show the swarm`);
  }
}, () => setSwarm(tools, on, parts));

/** Makes a task the lead of a swarm, whose parts are these samples beside one that has not begun. */
async function setSwarm(tools, on, parts) {
  const split = [...Object.keys(parts), 'Till'].map((name) => ({ name, builds: `The ${name.toLowerCase()} reads each price from one list.`, repo: null, owns: [`src/${name.toLowerCase().replace(' ', '-')}`], needs: [] }));
  await tools.set(on, ({ ...tools.task(on), swarm: { branch: 'swarm/walk', split, threads: Object.fromEntries(Object.entries(parts).map(([name, each]) => [name, tools.thread(each)])), startedAt: Date.now() - 3_600_000, landed: [], failedRuns: [] } }));
}

/**
 * A phone's way out of a swarm's part: from its sheet, scrolled to its end, from a step's own sheet, and past what is around
 * the part. A desk has the sidebar and the stages in view, and no such row.
 */
const outOf = (tools, lead, part) => trial(tools, `the row back to the swarm: ${lead}`, lead, async (page, fault) => {
  const { hit, settled } = tools;
  const [from, to] = [tools.thread(lead), tools.thread(part)];
  const at = async (path, when) => { if (!(await until(() => pathOf(page).endsWith(`/task/${path}`)))) fault(`${when}: it is at ${pathOf(page)}`); await settled(page); };
  const { title } = await (await page.request.get(`${new URL(page.url()).origin}/api/v1/threads/${from}`)).json();
  const open = page.locator('[data-task-page-shows]').getByRole('button', { name: 'Price table', exact: true }).filter({ visible: true }).first();
  await open.waitFor();
  if (!tools.phone) { if ((await page.locator('nav[aria-label="Back"]').count()) > 0) fault('a desk draws the row'); return; }
  await hit(open);
  await at(to, 'the part');
  await around(page, tools);
  await at(`${to}/about`, 'About this task');
  await hit(page.locator('aside ol button[data-opens="build"]:not([data-small-row]):visible').first());
  await at(to, 'a stage');
  const step = page.locator('[data-task-page-shows="build"] li button').filter({ visible: true }).first();
  const named = (await step.innerText()).trim();
  await hit(step);
  await at(`${to}/row/step-0`, 'a step');
  await page.reload();
  await settled(page);
  if ((await page.locator('[data-task-page-shows] [data-sheet]').filter({ visible: true }).getAttribute('aria-label')) !== named) fault('the step does not show its own sheet after a reload');
  await around(page, tools);
  await hit(back(page, 'Back to the step'));
  await at(`${to}/row/step-0`, 'back to the step');
  await hit(back(page, 'What was done'));
  await at(to, 'back from a step');
  await page.locator('[data-task-page-shows] [data-sheet-body]').filter({ visible: true }).first().evaluate((body) => { body.scrollTop = body.scrollHeight; });
  await hit(back(page, title));
  await at(from, 'back from the part');
  await hit(back(page, 'Overview'));
  if (!(await until(() => pathOf(page).endsWith('/overview')))) fault(`the swarm's row leads to ${pathOf(page)}`);
}, () => setSwarm(tools, lead, { 'Price table': part }));

/** A part opened first in its window, as a notification opens it: a phone's row leads to its swarm, one level up. */
const upOf = (tools, on, lead) => trial(tools, 'the row up to the swarm', on, async (page, fault) => {
  if (!tools.phone) return;
  const { title } = await (await page.request.get(`${new URL(page.url()).origin}/api/v1/threads/${tools.thread(lead)}`)).json();
  await tools.hit(back(page, title));
  if (!(await until(() => pathOf(page).endsWith(`/task/${tools.thread(lead)}`)))) fault(`the row leads to ${pathOf(page)}`);
}, () => tools.set(on, { ...tools.task(on), part: { lead: tools.thread(lead), branch: 'swarm/walk', name: 'Receipt', repo: null, owns: ['src/receipt'], gives: [], needs: [] } }).then(() => undefined));

/** A chat opened straight from another page: on a phone its row goes back there, and leads to the task the user did not see yet. */
const chatFromOf = (tools, on) => trial(tools, 'the chat opened from the Overview', on, async (page, fault) => {
  if (!tools.phone) return;
  await tools.hit(back(page, 'Overview'));
  if (!(await until(() => pathOf(page).endsWith('/overview')))) fault(`the row leads to ${pathOf(page)}`);
  await page.goForward();
  await tools.settled(page);
  await tools.hit(button(page, 'The task'));
  if (!(await until(() => pathOf(page).endsWith(`/task/${tools.thread(on)}`)))) fault(`The task leads to ${pathOf(page)}`);
}, async () => [`/plugins/visor/task/${tools.thread(on)}/chat`, '/plugins/visor/overview']);

/** The chat over a task and the way back, at each width. */
const chatOf = (tools, on) => trial(tools, 'the chat and back', on, async (page, fault) => {
  const { phone, hit, settled } = tools;
  await around(page, tools);
  await hit(page.locator(COLUMN).getByRole('button', { name: 'Chat' }).filter({ visible: true }).first());
  if (!(await until(() => pathOf(page).endsWith('/chat')))) fault(`Chat leads to ${pathOf(page)}`);
  await settled(page);
  if (!(await until(async () => (await page.locator('[contenteditable="true"], textarea').filter({ visible: true }).count()) > 0, 10_000))) fault('the chat has no box to write in');
  await page.reload();
  await settled(page);
  if (!pathOf(page).endsWith('/chat')) fault('a reload leaves the chat');
  // The desk's narrow page has the press over it, and a wide one under the chat.
  await hit(phone ? back(page, 'Back to the task') : button(page, /^Task$/));
  if (!(await until(async () => pathOf(page).endsWith(`/task/${tools.thread(on)}`) && (await page.locator('[data-task-page-shows]').filter({ visible: true }).count()) > 0))) fault(`the way back leads to ${pathOf(page)}`);
  await page.goBack();
  await settled(page);
  if (pathOf(page).endsWith('/chat')) fault('Back returns to the chat that was left by its own way back');
  if (phone) return;
  await page.goto(`${new URL(page.url()).origin}/plugins/visor/task/${tools.thread(on)}/chat`);
  await settled(page);
  // At a desk the narrow page has the same way over it, there and back.
  const over = page.locator(REGION).getByRole('button', { name: 'Chat', exact: true, pressed: true }).filter({ visible: true }).first();
  await hit(over);
  if (!(await until(() => pathOf(page).endsWith(`/task/${tools.thread(on)}`)))) fault('Chat over the page does not lead back');
}, async () => [`/plugins/visor/task/${tools.thread(on)}`, '/plugins/visor/overview']);

/**
 * A chat of a session at work, then stopped. A turn that runs shows none of its tool calls, and one that is over shows a
 * row a press opens; the switch, which chief.mjs walks at its places, brings each call back.
 */
const quietOf = (tools, on) => tools.trial('the tool calls of a chat', on, async (page, fault) => {
  const { bb, hit, rpc, thread } = tools;
  const rows = page.locator('[data-timeline-row-list="top-level"] > [data-timeline-items] > [data-timeline-row-id]');
  // The turn that runs alone: one stopped before it, as by the walk of the other width, keeps its last call in view.
  const calls = rows.and(page.locator('[data-timeline-row-id*=":command:"]:not(:has(~ [data-timeline-row-id*=":user-seed:"]))'));
  const seen = (which) => which.filter({ visible: true }).count();
  const inFold = page.locator('[data-timeline-row-id*=":turn"] [data-timeline-row-id*=":command:"]').filter({ visible: true });
  const fold = page.getByText(/^Worked for/).filter({ visible: true });
  if (!(await until(async () => (await calls.count()) > 1, SCENE_MS))) fault('the running turn holds no tool call to hide');
  if ((await seen(calls)) > 0) fault('a running turn shows a tool call');
  if ((await seen(rows)) === 0) fault("the user's own message is hidden too");
  // The scene's second thought holds a key and a path beside one plain sentence.
  const line = page.locator('[data-visor-live]');
  if (!(await until(async () => /^The four choices need one more line under the total\.\n\d+ (s|min)/.test(await line.innerText()), SCENE_MS))) fault(`the line says ${await line.innerText()}`);
  if ((await page.getByText(/^(Working|Thinking)\.\.\./).filter({ visible: true }).count()) > 0) fault("bb's own sign stands beside the line");
  await rpc('tool_calls_set', { shown: true });
  if (!(await until(async () => (await seen(calls)) > 0))) fault('the switch brings no tool call back');
  if ((await line.count()) === 0 || !(await line.innerText())) fault('the switch takes the line away');
  await rpc('tool_calls_set', { shown: false });
  if (!(await until(async () => (await seen(calls)) === 0))) fault('the switch leaves a tool call shown');
  const before = await fold.count();
  await bb('thread', 'stop', thread(on));
  if (!(await until(async () => (await fold.count()) > before))) return fault('a turn that is over is not folded');
  if (!(await until(async () => !/four choices need/.test(await line.innerText())))) fault('the thought stays once the turn is over');
  await hit(fold.last());
  if (!(await until(async () => (await inFold.count()) > 0))) fault('a press on the folded turn opens no tool call');
}, { holds: ['calls'], timeout: TRIAL_MS, set: async () => [`/plugins/visor/task/${tools.thread(on)}/chat`] });

/** A reply stays in the chat once a turn that no message began calls a tool, and that turn hides its own lines before a call. */
const wakesIn = (tools, on) => tools.trial('a turn that begins by itself', on, async (page, fault) => {
  const { bb, thread } = tools;
  // The last of each: the other width told the same thread, and bb keeps the last line of a turn it stopped in view.
  const line = (text) => page.locator('[data-timeline-row-id]').filter({ hasText: text }).last();
  const last = line('Two prices moved. I look at why.');
  const before = await last.getAttribute('data-timeline-row-id', { timeout: LOOK_MS }).catch(() => null);
  await bb('thread', 'tell', thread(on), 'Check the prices and tell me what they say.');
  if (!(await until(async () => (await last.count()) > 0 && (await last.getAttribute('data-timeline-row-id')) !== before && !(await last.isVisible()), SCENE_MS))) fault('the turn that runs shows a line it said before a call');
  if (await line('The check ended. I open what it wrote.').isVisible()) fault('the turn that runs shows its first line');
  if (!(await line('The price check runs. I read it when it ends.').isVisible())) fault('the reply of the turn before it is hidden');
  // Another walk's sheet of this sample says that Claude rests.
  await bb('thread', 'stop', thread(on));
}, { timeout: TRIAL_MS, set: async () => [`/plugins/visor/task/${tools.thread(on)}/chat`] });

/** A reply with the block of how Claude got there: folded under it, with the wrong turn in view, and a reply with none. */
const storyIn = (tools, on) => tools.trial('how Claude got to a reply', on, async (page, fault) => {
  const { bb, hit, thread } = tools;
  const ASK = 'Say why the two pages open at different speeds.';
  const story = () => page.locator(REGION).getByRole('button', { name: /^How I got here/ }).filter({ visible: true });
  const line = (text) => page.getByText(text).filter({ visible: true });
  // The other width asks in the same thread, so a block can stand there already.
  const before = await story().count();
  const plain = page.locator('[data-timeline-row-id]').filter({ hasText: 'The work is done.' });
  await bb('thread', 'tell', thread(on), 'Say hello.');
  if (!(await until(async () => (await plain.count()) > 0, SCENE_MS))) fault('the reply with no block does not show');
  if ((await plain.filter({ has: story() }).count()) > 0) fault('a reply with no block draws one');
  await bb('thread', 'tell', thread(on), ASK);
  if (!(await until(async () => (await story().count()) > before, SCENE_MS))) return fault('the block draws no fold');
  if ((await line('Wrong turn: the guard refused my direct call.').count()) <= before) fault('the wrong turn is not in view');
  if ((await line('to ask once and keep the answer.').count()) > 0) fault('the story stands open');
  await hit(story().last());
  if (!(await until(async () => (await line('to ask once and keep the answer.').count()) > 0))) fault('a press opens no story');
  if ((await line('how-i-got-here').count()) > 0) fault("the block's own language shows");
}, { timeout: TRIAL_MS, set: async () => [`/plugins/visor/task/${tools.thread(on)}/chat`] });

/**
 * The whole message: no session of the practice bb says more than its sheet does, so the page's read of what the session
 * said is given the place of a real message of its chat, as a long one would have. The press ends at that message.
 */
const wholeOf = (tools, on) => trial(tools, 'the whole message', on, async (page, fault) => {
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
  if (!(await until(async () => (await link.count()) > 0, DRAWN_MS))) return fault(`the sheet has no press to the message (${JSON.stringify(found)})`);
  const { text, seq } = found;
  await tools.hit(link);
  if (!(await until(() => page.url().includes(`/threads/${thread}`) && page.url().includes(`msg=${seq}`), DRAWN_MS))) fault(`it leads to ${pathOf(page)}`);
  const message = page.getByText(text, { exact: true }).last();
  if (!(await until(async () => (await message.count()) > 0 && message.evaluate((each) => { const { top, bottom } = each.getBoundingClientRect(); return top >= 0 && bottom <= innerHeight; }), DRAWN_MS))) fault('the message is not in view');
  await page.goBack();
  if (!(await until(async () => pathOf(page).endsWith(`/task/${thread}`), DRAWN_MS))) fault(`Back leads to ${pathOf(page)}`);
});

const toggle = (page, name) => page.locator(`button[aria-label^="${name}"]`).filter({ visible: true }).first();

/**
 * bb's side panel on the page: Info and Diff each show the task's own. Messages has a tab only where Slack is
 * connected, which it never is in a practice bb.
 */
const tabsOf = (tools, on) => trial(tools, 'the side tabs', on, async (page, fault) => {
  const { phone, hit } = tools;
  if (phone) await hit(toggle(page, 'Show right panel'));
  for (const [title, shows] of [['Diff', 'tip.ts'], ['Info', 'Directory']]) {
    const tab = page.locator(`button[aria-label="${title}"]`).filter({ visible: true }).first();
    if (!(await until(async () => (await tab.count()) > 0))) { fault(`there is no ${title} tab`); continue; }
    await hit(tab);
    if (!(await until(async () => (await page.getByText(shows).filter({ visible: true }).count()) > 0, 10_000))) fault(`${title} does not show ${shows}`);
  }
}, async () => { await withRepo(tools, on, 'tabs'); });

/** The Diff tab of a change with a note lists its files, and one opens on the page. */
const listedOf = (tools, on) => trial(tools, 'a file of the Diff tab', on, async (page, fault) => {
  if (tools.phone) await tools.hit(toggle(page, 'Show right panel'));
  await tools.hit(page.locator('button[aria-label="Diff"]').filter({ visible: true }).first());
  const file = page.locator('[data-change-row$="tip.ts"]').filter({ visible: true }).first();
  if (!(await until(async () => (await file.count()) > 0, DRAWN_MS))) return fault('the tab lists no file');
  await tools.hit(file);
  if (!(await until(() => pathOf(page).endsWith(`/change/listed-${tools.width}/src/tips/tip.ts`)))) fault(`it leads to ${pathOf(page)}`);
}, () => noted(tools, on));

/** Gives a task a change with one note that is not sent. */
async function noted(tools, on) {
  const threadId = tools.thread(on);
  await withRepo(tools, on, 'listed');
  for (const { id } of (await tools.rpc('change_state', { threadId })).notes) await tools.rpc('change_unnote', { threadId, id });
  await tools.rpc('change_note', { threadId, note: { repo: `listed-${tools.width}`, path: 'src/tips/tip.ts', side: 'new', line: 1, code: 'export const TIPS = [5, 10, 15];', text: 'Why 15' } });
}

/** A change that holds a note is a row of the sheet, which opens the page of the change. */
const goOf = (tools, on) => trial(tools, 'the row of a change with a note', on, async (page, fault) => {
  await around(page, tools);
  await tools.hit(page.locator('aside ol button[data-opens="build"]:not([data-small-row]):visible').first());
  const row = page.locator('[data-task-page-shows]').getByRole('button', { name: /^The change/ }).filter({ visible: true }).first();
  if (!(await until(async () => (await row.count()) > 0, DRAWN_MS))) return fault('the sheet has no such row');
  await tools.hit(row);
  if (!(await until(() => pathOf(page).endsWith(`/task/${tools.thread(on)}/change`)))) fault(`it leads to ${pathOf(page)}`);
}, () => noted(tools, on));

/** A step that changed more files than a sheet shows at once: the press shows the rest. */
const MANY = Array.from({ length: 7 }, (_, index) => `src/more/file-${index + 1}.ts`);
const manyOf = (tools, on) => trial(tools, 'the rest of the files of a step', on, async (page, fault) => {
  await around(page, tools);
  await tools.hit(page.locator('aside ol button[data-opens="build"]:not([data-small-row]):visible').first());
  const step = page.locator('[data-task-page-shows="build"] li button').filter({ visible: true }).first();
  await step.waitFor();
  await tools.hit(step);
  const last = page.locator('[data-task-page-shows]').getByText('file-7.ts').filter({ visible: true });
  const more = button(page, /^Show 2 more files$/);
  if (!(await until(async () => (await more.count()) > 0, DRAWN_MS))) return fault('there is no press for the rest');
  if ((await last.count()) > 0) fault('the rest shows before the press');
  await tools.hit(more);
  if (!(await until(async () => (await last.count()) > 0 && (await more.count()) === 0))) fault('the rest does not show');
}, async () => {
  const task = tools.task(on);
  const repo = changedRepo(`many-${tools.width}`, MANY);
  const steps = task.plan.body.steps.map((step) => ({ ...step, files: MANY.map((file) => `${repo.name}/${file}`) }));
  await tools.set(on, ({ ...task, plan: { ...task.plan, body: { ...task.plan.body, steps } }, repos: [repo] }));
});

/** An agreed answer that leads to a change: Build this starts one task, and the sheet then leads to that task. */
const buildOf = (tools, on) => trial(tools, 'build what an answer leads to', on, async (page, fault) => {
  const starts = () => page.net.acts.filter((each) => each.name === 'answer_build').length;
  // Its session rests, which the page shows first.
  await around(page, tools);
  await tools.hit(page.locator('aside ol button[data-opens="answer"]:visible').first());
  const build = () => button(page, 'Build this');
  if (!(await until(() => takes(build()), DRAWN_MS))) return fault('there is no Build this');
  await tools.hit(build());
  const open = button(page, 'Open the task that builds it');
  if (!(await until(async () => (await open.count()) > 0, DRAWN_MS))) return fault('the sheet does not lead to the new task');
  if (starts() !== 1) fault(`it started ${starts()} tasks`);
  await tools.hit(open);
  if (!(await until(() => /\/threads\/\w+/.test(pathOf(page)) || (/\/task\/\w+/.test(pathOf(page)) && !pathOf(page).includes(tools.thread(on)))))) fault(`it leads to ${pathOf(page)}`);
}, async () => {
  const task = tools.task(on);
  await tools.set(on, ({ ...task, answer: { ...task.answer, buildThread: null, body: { ...task.answer.body, change: 'Both apps read the code from the clipboard.' } } }));
});

/** A place over bb's full view of a diagram, which stands from the foot of the screen: a tap there closes it. */
const OVER_VIEW_PX = 90;
/** On a phone a diagram is a row that opens it in bb's own full view, which closes again. */
const diagramOf = (tools, on) => trial(tools, 'a diagram in full view', on, async (page, fault) => {
  const fold = page.locator('[data-task-page-shows] button[data-fold-row]').filter({ hasText: 'How it will work', visible: true }).first();
  await fold.waitFor();
  await tools.hit(fold);
  const row = page.locator('[data-task-page-shows] button[aria-haspopup="dialog"]').filter({ visible: true }).first();
  if (!(await until(async () => (await row.count()) > 0))) return fault('the plan has no diagram to open');
  await tools.hit(row);
  // bb keeps its side bars in the page as dialogs that are shut.
  const view = page.locator('[role="dialog"][data-state="open"]');
  if (!(await until(async () => (await view.locator('svg').count()) > 0, DRAWN_MS))) return fault('the diagram does not open');
  await page.touchscreen.tap(page.viewportSize().width / 2, OVER_VIEW_PX);
  if (!(await until(async () => (await view.count()) === 0))) fault('the diagram does not close');
});

/**
 * A question of bb's own card. The stub agent asks only for access, so bb's list of cards is given one that asks a question,
 * and bb's answer to it is given too: what the page sends is read from the request.
 */
const cardOf = (tools, on) => trial(tools, "a question of bb's own card", on, async (page, fault) => {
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
  if (!(await until(async () => (await green.count()) > 0, DRAWN_MS))) return fault('the question does not show');
  await tools.hit(green);
  const answer = button(page, 'Answer');
  if (!(await until(() => takes(answer)))) return fault('a picked option does not open Answer');
  await tools.hit(answer);
  if (!(await until(() => sent.length > 0))) return fault('it sent nothing');
  if (!sent[0].includes('green')) fault(`it sent ${sent[0].slice(0, 200)}`);
});

/** The same show from the chat's own composer, by its button and by its keys. */
const showInChatOf = (tools, on) => trial(tools, 'Show what to change, in the chat', on, async (page, fault) => {
  const starts = () => page.net.acts.filter((each) => each.name === 'show_start').length;
  const show = page.getByRole('button', { name: 'Show what to change', exact: true }).filter({ visible: true }).first();
  // On a phone bb folds the composer until the user is in it.
  if (tools.phone) await tools.hit(page.locator('[contenteditable="true"]').filter({ visible: true }).last());
  if (!(await until(async () => (await show.count()) > 0, DRAWN_MS))) return fault('the composer has no such press');
  await tools.hit(show);
  if (!(await until(() => starts() === 1))) fault('it starts no show');
  // A phone's composer folds again after the press, and has no keys.
  if (tools.phone) return;
  if (!(await until(() => show.isEnabled(), DRAWN_MS))) fault('it cannot be pressed again');
  await page.locator('[contenteditable="true"]').filter({ visible: true }).last().click();
  await page.keyboard.press('Meta+Alt+KeyS');
  if (!(await until(() => starts() === 2))) fault('its keys start no show');
}, () => [`/plugins/visor/task/${tools.thread(on)}/chat`]);

/** The show press: no show-tell records in the practice bb, so it says that it failed, and takes the next press. */
const showOf = (tools, on) => trial(tools, 'Show on screen', on, async (page, fault) => {
  await around(page, tools);
  const show = page.locator(COLUMN).getByRole('button', { name: /^Show what to change/ }).filter({ visible: true }).first();
  await tellBox(page).fill('Make this blue');
  await tools.hit(show);
  if (!(await until(() => page.net.acts.some((each) => each.name === 'show_start')))) fault('it starts no show');
  if (!(await until(async () => (await page.locator('[data-sonner-toast], [role="alert"], [role="status"]').filter({ hasText: /show/i, visible: true }).count()) > 0, 10_000))) fault('a show that failed says nothing');
  if (!(await until(async () => (await show.count()) > 0 && (await show.isEnabled()), 10_000))) fault('it cannot be pressed again');
  if ((await tellBox(page).inputValue()) !== 'Make this blue') fault('the words typed are gone');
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
const unlanded = (tools) => async () => { await tools.set(CLOSED, (tools.task('ask: the report, lands on main'))); };

/** The bar of a decided sheet, whose one press goes on to what waits next. */
const decidedOf = (tools, on) => trial(tools, 'answer, then Next', on, async (page, fault) => {
  await tools.hit(page.getByText('It goes.').filter({ visible: true }).first());
  await tools.hit(button(page, /^Answer/));
  const next = page.locator('[data-next]').filter({ visible: true }).first();
  if (!(await until(async () => (await next.count()) > 0))) return fault('the decided sheet has no Next');
  await tools.hit(next);
  if (!(await until(() => !pathOf(page).endsWith(`/task/${tools.thread(on)}`)))) fault('Next goes nowhere');
});

/** A saved task starts once, so each width has one of its own. On a bb walked before it ran already: bb then starts nothing, and the page must say why. */
const savedOf = (tools, on) => trial(tools, 'bring a saved task back', on, async (page, fault) => {
  const { status } = await (await page.request.get(`${new URL(page.url()).origin}/api/v1/threads/${tools.thread(on)}`)).json();
  const back = page.locator('[data-task-page-shows]').getByRole('button', { name: 'Bring it back' }).filter({ visible: true }).first();
  await tools.hit(back);
  const ends = status === 'pending' ? async () => (await back.count()) === 0 : async () => (await page.locator(`${REGION} [role="alert"]`).filter({ visible: true }).count()) > 0;
  if (!(await until(ends, DRAWN_MS))) fault(status === 'pending' ? 'the task does not start' : 'the page does not say why it cannot start');
});

/** A task whose move is the user's with no message to send: one the plugin may still send on says so in place of its date. */
const PUT_OFF = 'accepted, no way to land named';
/** The sample a walk pauses, and then resumes by a word. */
const HELD = 'the next step is in doing, the session rests';

/** Every state of the model, with a task and with none: the words and the presses of a sheet come from its state. bin/check reads this file's list of screens with no loader for the plugin's code, so walk.spec.mjs gives them. */
const namesOf = (states) => { const names = (each) => each.map(({ name }) => name); return { tasks: names(states.filter(({ task }) => task)), bare: names(states.filter(({ task }) => !task)) }; };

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
const boxOf = (tools, on) => trial(tools, 'a press outside the box that asks for a day', on, async (page, fault) => {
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
  if ((await box.count()) === 0) { fault('a drag out of the box closes it'); await ask(); }
  await page.keyboard.press('Escape');
  if (!(await until(async () => (await box.count()) === 0))) fault('Escape does not close it');
  await ask();
  const stood = pathOf(page);
  const about = await box.boundingBox();
  let at = null;
  for (const row of await rows.all()) {
    const each = await row.boundingBox();
    const middle = each && each.y + each.height / 2;
    if (middle > 60 && middle < page.viewportSize().height - 60 && (middle < about.y - 10 || middle > about.y + about.height + 10)) { at = [each.x + each.width / 2, middle]; break; }
  }
  if (!at) return fault('no row stands outside the box');
  await page.touchscreen.tap(...at);
  if (!(await until(async () => (await box.count()) === 0))) fault('a tap outside does not close it');
  await pause(AFTER_MS);
  if (pathOf(page) !== stood) fault(`the tap that closed it opened ${pathOf(page)}`);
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
    walk: (tools) => each([
      ...STAGED.map((on) => () => rowsOf(tools, on)),
      () => footOf(tools, 'ask: the plan', 'intent', 'build'),
      () => footOf(tools, 'ask: the report, lands on main', 'build', 'built'),
      ...(tools.phone ? [] : [() => wideOf(tools, 'day-flow')]),
    ]),
  },
  'task-states': {
    reaches: inPlugin('app/StageSheet.tsx', 'app/StuckSheet.tsx', 'app/record.tsx', 'read/move.ts', 'read/parts.ts', 'read/row.ts', 'test/support/states.ts'),
    walk: (tools) => {
      const { tasks, bare } = namesOf(tools.states);
      each([
        ...tasks.filter((on) => !STAGED.includes(on)).map((on) => () => rowsOf(tools, on)),
        ...bare.map((on) => () => tools.reads(on, 'This thread carries no task.')),
      ]);
    },
  },
  'task-visits': {
    reaches: inPlugin('app/TaskPage.tsx', 'app/route.ts', 'app/entries.ts', 'read/page.ts', 'read/trail.ts'),
    walk: (tools) => each([
      () => visitOf(tools, 'at work on step 1', 'ask: the plan'),
      () => staysOf(tools, 'the next step is in doing, the session rests', 'ask: the report, lands on main'),
    ]),
  },
  'task-parts': {
    reaches: inPlugin('app/StageSheet.tsx', 'app/record.tsx', 'app/frame.tsx', 'app/ChangePage.tsx', 'app/ui/Fold.tsx'),
    walk: (tools) => each([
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
      ...(tools.phone ? [() => diagramOf(tools, 'ask: the plan')] : []),
    ]),
  },
  'task-box': {
    reaches: inPlugin('app/ui/Dialog.tsx', 'app/DeferDialog.tsx'),
    walk: (tools) => (tools.phone ? boxOf(tools, 'the next step is to start') : undefined),
  },
  'task-moves': {
    reaches: inPlugin('app/StageSheet.tsx', 'app/StuckSheet.tsx', 'app/TaskMove.tsx', 'app/TaskClose.tsx', 'domains/tasks/', 'read/move.ts'),
    walk: (tools) => each([
      () => onSheet(tools, { name: 'I did it', on: 'the next step is yours', press: 'I did it' }, { act: 'step_set', gone: 'I did it', record: (task) => task.steps[0].state === 'done' }),
      () => onSheet(tools, { name: 'end a closed pull request', on: 'PR: closed without a merge', press: /^End (the task|it anyway)/ }, { act: 'task_close', gone: /^End the task$/m, record: ended }),
      () => onSheet(tools, { name: 'end what stopped short', on: 'mechanic task, stopped short', press: 'End the task' }, { act: 'task_close', gone: /^End the task$/m, record: ended }),
      () => onSheet(tools, { name: 'open a closed task again', on: CLOSED, set: unlanded(tools), press: 'Open it again' }, { act: 'task_open', gone: 'It was closed before it landed' }),
      () => trial(tools, 'a closed task from the stage of its report', CLOSED, async (page, fault) => {
        await around(page, tools);
        await tools.hit(page.locator('aside ol button[data-opens="built"]:visible').first());
        for (const way of ['Open it again', 'End it']) if (!(await until(async () => (await button(page, way).count()) > 0))) fault(`it has no ${way}`);
      }, unlanded(tools)),
      () => onSheet(tools, { name: 'end a closed task', on: CLOSED, set: unlanded(tools), press: 'End it' }, { act: 'task_close', gone: /^End it$/m, record: ended }),
      () => savedOf(tools, tools.phone ? 'day-saved' : 'saved for later, never begun'),
      () => onSheet(tools, { name: 'bring back a task put off', on: PUT_OFF, set: () => tools.rpc('defer_set', { threadId: tools.thread(PUT_OFF), until: Date.now() + 86_400_000 }), press: 'Bring it back' }, { act: 'defer_clear', gone: 'Bring it back' }),
      () => onSheet(tools, { name: 'open the chat of a folder bb could not make', on: 'bb could not set up the workspace', press: 'Open the chat' }, { act: null, at: /\/chat$/ }),
    ]),
  },
  'task-words': {
    reaches: inPlugin('app/StageSheet.tsx', 'app/StuckSheet.tsx', 'app/TaskMove.tsx', 'app/CardSheet.tsx', 'read/bbcard.ts', 'read/move.ts'),
    walk: (tools) => each([
      () => decidedOf(tools, 'ask: one question'),
      // On no state's own sample, as 'let claude go on' (home.mjs).
      () => sends(tools, { name: 'resume', on: HELD, steps: () => tools.rpc('task_hold', { threadId: tools.thread(HELD) }), press: 'Resume', says: 'Go on with the task' }),
      () => sends(tools, { name: 'it came', on: 'the next step waits on someone, no link', press: 'It came, go on', says: 'waited on has come: the design team' }),
      () => sends(tools, { name: 'propose a pull request again', on: 'PR: closed without a merge', press: 'Propose it again', says: 'visor_propose_pulls' }),
      () => sends(tools, { name: 'go on at rest', on: "it rests on the user's reaction", press: 'Go on', says: 'Go on with the task' }),
      // On another sample than the one before: a word of the user's ends each rest it held, once the plugin's own message after it starts a turn.
      () => sends(tools, { name: 'answer a rest', on: 'a mechanic task rests on the user', steps: (page) => page.getByPlaceholder('Your answer').filter({ visible: true }).fill('The second one'), press: 'Send it to Claude', says: 'The second one' }),
      () => sends(tools, { name: "answer a card of bb's own", on: 'day-card', steps: async (page) => { if (!(await until(() => button(page, 'Allow once').isEnabled(), 10_000))) throw new Error('the card does not show'); }, press: 'Allow once', says: 'allow_once', call: ANSWERED }),
      () => sends(tools, { name: "refuse a card of bb's own", on: "a card of bb's own waits in the chat", steps: (page) => until(() => takes(button(page, 'Refuse')), DRAWN_MS), press: 'Refuse', says: 'deny', call: ANSWERED }),
      () => cardOf(tools, 'day-card'),
      () => sends(tools, { name: 'go on after an error', on: 'the session stopped on an error', press: 'Go on with step 1', says: 'step 1' }),
      () => trial(tools, 'open a terminal that is gone', 'a command runs in the terminal', async (page, fault) => {
        await tools.hit(button(page, 'Open the terminal'));
        if (!(await until(async () => (await page.getByRole('alert').filter({ hasText: 'did not open the terminal', visible: true }).count()) > 0))) fault('the page says nothing');
      }),
    ]),
  },
  'task-chat': {
    reaches: inPlugin('app/TaskPage.tsx', 'app/TaskWay.tsx', 'app/QuietChat.tsx', 'app/LiveLine.tsx', 'app/HowIGotHere.tsx', 'app/tool-calls.ts', 'read/now.ts', 'read/story.ts', 'domains/settings/', 'app/WholeMessage.tsx', 'app/ShowAction.tsx', 'app/PageTabs.tsx', 'app/ui/Stages.tsx'),
    walk: (tools) => each([
      () => chatOf(tools, 'the next step is to start'),
      () => chatFromOf(tools, 'every step done, no report'),
      () => sends(tools, { name: 'tell Claude', on: 'every step done, no report', steps: async (page) => { await around(page, tools); await tellBox(page).fill('Use the blue one'); }, press: (page) => page.locator(COLUMN).getByRole('button', { name: 'Send', exact: true }).filter({ visible: true }).first(), says: 'Use the blue one' }),
      () => quietOf(tools, 'day-tips'),
      // It gives the session a turn, so on a sample whose page may show one: 'accepted, no draft yet' must stay at rest.
      () => storyIn(tools, 'every step done, no report'),
      () => wakesIn(tools, 'every step done, no report'),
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
    reaches: inPlugin('app/swarm.tsx', 'app/TaskWay.tsx', 'app/route.ts', 'read/trail.ts', 'app/StageSheet.tsx', 'read/swarm.ts', 'read/split.ts', 'domains/swarm/'),
    walk: (tools) => each([
      ...['at work on step 1', 'the check refused the report, the session rests'].map((on) => () => swarmOf(tools, on, { 'Price table': 'day-landed', Receipt: 'day-tips' })),
      () => outOf(tools, 'at work on step 1', 'day-landed'),
      () => upOf(tools, 'the next step is in doing, the session rests', 'at work on step 1'),
    ]),
  },
};
