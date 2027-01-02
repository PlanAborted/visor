// The walks of the chief's pane, its cards and the two switches, and of the Decisions, Reviews and Messages pages.
//
// No sample task holds what these screens show, and only a session's tool can write it, so a walk writes it into the
// practice bb's own store before a press: the plugin reads the store at each call, and its server answers the press.
// Slack has no network behind the fence: what the plugin would ask of Slack is answered on the page (slack below).
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { DatabaseSync } from 'node:sqlite';
import { reviewsFixture } from '../fixtures.mjs';

const ROOT = process.env.PRESS_WALK_ROOT;
const PLUGIN = 'visor';
const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
/** The server and a walk write one database: how long a write waits for the other's. */
const BUSY_MS = 5000;
/** The ids of the sample day. press-walk --list loads this file with no practice bb, so they are read as the tests are declared. */
const seeded = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'seeded.json'), 'utf8'));
const chiefPath = () => { const { projects, chief: id } = seeded(); return `/projects/${projects.shop}/threads/${id}`; };
const DECISIONS = '/plugins/visor/decisions';
const SINCE = '/plugins/visor/overview/since';
const REVIEWS = '/plugins/visor/reviews';
const MESSAGES = '/plugins/visor/messages';

function inStore(file, work) {
  const db = new DatabaseSync(path.join(ROOT, 'data', file), { timeout: BUSY_MS });
  try { return work(db); } finally { db.close(); }
}
const keep = (key, value) => inStore('bb.db', (db) => db.prepare('INSERT INTO plugin_kv (plugin_id, key, value, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT (plugin_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at').run(PLUGIN, key, JSON.stringify(value), Date.now()));
const forget = (key) => inStore('bb.db', (db) => db.prepare('DELETE FROM plugin_kv WHERE plugin_id = ? AND key = ?').run(PLUGIN, key));
/** The decision record holds these, and what the walk wrote before is gone. Each id starts with walk-. */
const decided = (records) => inStore('plugins/visor/data.db', (db) => {
  db.exec("DELETE FROM decision_records WHERE id LIKE 'walk-%'");
  const add = db.prepare('INSERT INTO decision_records (id, at, thread_id, kind, record) VALUES (?, ?, ?, ?, ?)');
  for (const each of records) add.run(each.id, each.at, each.threadId, each.kind, JSON.stringify(each));
});

/** What the whole bb holds once: a test that writes one of them holds it, beside its sample. */
const Whole = { asks: 'chief-asks', records: 'records', reviews: 'reviews', slack: 'slack', automatic: 'automatic', bell: 'bell', calls: 'calls' };
/** The tools, with a press and a trial that hold these too. */
const holding = (tools, ...names) => ({
  ...tools,
  press: ({ holds = [], ...target }, ends) => tools.press({ ...target, holds: [...holds, ...names] }, ends),
  trial: (name, on, work, { holds = [], ...more } = {}) => tools.trial(name, on, work, { ...more, holds: [...holds, ...names] }),
});
/** The chief's chat scrolls to each message that comes, so one walk at a time writes to it or presses in it. */
const CHAT = 'chat';
/** What a message that went late does shows by then. */
const LANDS_MS = 1200;
/** Opens the page again on what `write` put in the store. The page keeps its place in the history, so Back still leaves it. */
const after = ({ settled }, write, then = null) => async (page) => {
  await write();
  await page.reload();
  await settled(page);
  await then?.(page);
};
const REGION = '[data-bb-plugin="visor"]';
/** The plugin's part of the page, without the task list beside it. */
const MAIN = `${REGION}:not(:is([data-testid="sidebar"], [data-slot="sidebar"], [data-sidebar="sidebar"]) *)`;
const named = (page, name, role = 'button') => page.locator(MAIN).getByRole(role, { name }).filter({ visible: true }).first();
const field = (page, name) => page.locator(MAIN).getByLabel(name).filter({ visible: true }).first();
const said = (page, text) => page.locator(MAIN).getByText(text).filter({ visible: true }).first();

const refuses = (message) => (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ ok: false, error: { message } }) });
/** The pane's row slides as it changes: a tap on one that still moves lands beside it. */
const still = (page) => page.waitForFunction(() => !document.getAnimations().some((each) => each instanceof CSSTransition && each.playState === 'running'));
/** The server's word that a store changed, which each open page answers with a read. */
const CHANGED = /[a-z]+-changed/;
/** Keeps what matches from a page of what bb pushes to it. It holds from the page's next load. */
const unpushed = (page, what) => page.routeWebSocket(/.*/, (socket) => { const server = socket.connectToServer(); server.onMessage((message) => { if (!what.test(String(message))) socket.send(message); }); });
/** A page whose first read failed, with words of its own: the press on Read again comes once the read works. shown(page): what brings the press in view. */
const unread = ({ settled }, name, shown = null) => async (page) => {
  // Other walks change tasks and conversations meanwhile: a read that follows one is no press of this page.
  await unpushed(page, CHANGED);
  const failing = refuses('The first read failed');
  await page.route(`**/rpc/${name}`, failing);
  await page.reload();
  await settled(page);
  await shown?.(page);
  await page.locator(MAIN).getByRole('button', { name: 'Read again' }).filter({ visible: true }).first().waitFor();
  await page.unroute(`**/rpc/${name}`, failing);
};
/** A desk's window where the page has no room for its column beside its sheet: a word over the sheet then leads to it. */
const NARROW = { width: 900, height: 900 };
const narrow = (steps) => async (page) => { await page.setViewportSize(NARROW); await steps(page); };

/** The sample whose session asks one question. */
const QUESTION = 'question';
const QUESTION_TITLE = 'Rename loyalty tiers';

// The chief's pane

const CARD = {
  id: 'walkcard', question: 'Does the walk paint the shed green?', short: 'Pick the colour of the shed', whyNow: 'The paint is ordered today.', reason: 'Green matches the door.',
  options: [{ label: 'Green', effect: 'The shed is green.' }, { label: 'Blue', effect: 'The shed is blue.' }],
  reversible: true, status: 'waiting', choice: null, note: null, why: null, answeredAt: null, told: false,
};
/** How much a fault says of a pane that lacks what the walk waits for. */
const PANE_SAID = 300;
/** The most items the queue holds: every sample can ask once, and some twice. */
const MOST_STEPS = 200;

function chiefPane(tools) {
  const { phone, settled } = tools;
  const press = ({ steps, ...target }, ends) => tools.press({ ...target, steps: async (page) => { await steps(page); await still(page); } }, ends);
  /** The pane is a tab of bb's panel, which a phone opens on a press. */
  const opened = async (page, first) => {
    if (phone && !(await named(page, first).count())) await page.locator('button[aria-label^="Show right panel"]').first().tap();
    await named(page, first).waitFor().catch(async () => {
      throw new Error(`the chief's pane shows no ${first}: ${(await page.locator(MAIN).allInnerTexts()).join(' / ').replace(/\s+/g, ' ').slice(0, PANE_SAID) || 'nothing'}`);
    });
    await settled(page);
  };
  const shown = (page) => opened(page, 'Next');
  const cards = (asks) => () => keep('chief-asks', asks.map((ask, index) => ({ ...ask, askedAt: Date.now() - DAY_MS * 400 + index })));
  /** Steps through the queue to what these words stand on. */
  const goTo = async (page, words) => {
    await shown(page);
    for (let step = 0; step < MOST_STEPS && !(await words(page).count()); step += 1) await page.locator('[data-pager]').getByRole('button', { name: 'Next', exact: true }).filter({ visible: true }).click();
  };
  const onCard = (ask) => after(tools, cards([ask]), (page) => goTo(page, () => said(page, ask.question)));
  return { press, opened, shown, goTo, cards, onCard };
}

/** What a session of a practice bb answers to any message (seed/stub-agent.mjs). */
const RESTS = 'The work is done.';
/** Puts a line in the chief's last message, as its chat reads it. */
async function inMessage({ settled }, page, line) {
  // The chat stands as it was first read: what the chief answers meanwhile would scroll the line away from the press.
  // bb answers the page's read with it, and also pushes each change of it.
  await unpushed(page, /"thread-timeline"/);
  let read = null;
  await page.route((url) => url.pathname.endsWith(`/threads/${seeded().chief}/timeline`), async (route) => {
    read ??= route.fetch().then(async (answer) => {
      const text = await answer.text();
      const at = text.lastIndexOf(RESTS);
      if (at < 0) throw new Error("the chief's chat holds no message of its own");
      return text.slice(0, at) + JSON.stringify(line).slice(1, -1) + text.slice(at + RESTS.length);
    });
    await route.fulfill({ contentType: 'application/json', body: await read });
  });
  await page.reload();
  await settled(page);
}

/** The press of every page whose read failed. */
const READ_AGAIN = 'bb-plugin-visor/app/frame.tsx';

const chief = {
  reaches: ['bb-plugin-visor/app/ChiefTab.tsx', 'bb-plugin-visor/app/ChiefAsk.tsx', 'bb-plugin-visor/app/WaitsOnYou.tsx', 'bb-plugin-visor/app/entries.ts', 'bb-plugin-visor/app/asks/pick.tsx', READ_AGAIN, 'bb-plugin-visor/domains/chief/asks.ts', 'bb-plugin-visor/app/StatusLine.tsx', 'bb-plugin-visor/app/ChiefDecided.tsx'],
  walk: (given) => {
    const tools = holding(given, Whole.asks);
    const { press, opened, shown, goTo, onCard, cards } = chiefPane(tools);
    const { rpc, task, thread, fresh, after: afterEach } = tools;
    const CHIEF = chiefPath();
    const pick = (label) => (page) => said(page, label).click();
    const then = (first, next) => async (page) => { await first(page); await next(page); };
    /** Answers a card, then reads what the chief's record kept of it: that the card left says nothing of the answer. */
    const answers = (target, wants, ends = {}) => press({ on: CHIEF, ...target }, { act: 'chief_answer', gone: CARD.question, ...ends, kept: async () => {
      const { status, choice, note } = (await rpc('chief_get', null)).asks.find((ask) => ask.id === CARD.id) ?? {};
      if (!isDeepStrictEqual({ status, choice, note }, { status: 'answered', ...wants })) throw new Error(`the record kept ${JSON.stringify({ status, choice, note })}`);
    } });
    const ownWords = async (page) => { await named(page, 'Say it in your own words').click(); await field(page, 'Your answer').fill('Paint it red.'); };
    answers({ name: 'answer a card of the chief', steps: then(onCard(CARD), pick('The shed is green.')), press: 'Answer: Green' }, { choice: 0, note: null });
    answers({ name: 'answer a card in your own words', steps: then(onCard(CARD), ownWords), press: 'Answer in your words' }, { choice: null, note: 'Paint it red.' });
    answers({ name: 'answer a card that is not undone', steps: then(onCard({ ...CARD, reversible: false }), async (page) => { await pick('The shed is blue.')(page); await named(page, 'Answer: Blue').click(); }), press: 'Confirm' }, { choice: 1, note: null });
    press({ name: 'leave your own words', on: CHIEF, steps: then(onCard(CARD), ownWords), press: 'Never mind' }, { act: null, shows: 'Say it in your own words', gone: 'Never mind' });
    // No model writes in a practice bb: the line the chief's message holds is put in the thread as the page reads it.
    answers({ name: "answer a card in the chief's message", holds: [CHAT], steps: after(tools, cards([CARD]), async (page) => {
      await inMessage(tools, page, `::ask{id="${CARD.id}"}`);
      await pick('The shed is green.')(page);
    }), press: 'Answer: Green' }, { choice: 0, note: null }, { gone: 'Answer: Green', shows: 'You answered' });
    /** The presses on a decision the user typed, in the chief's message: what the record keeps of it. */
    const typed = (name, label, wants, more, ends) => press({ name, on: CHIEF, holds: [CHAT, Whole.records], steps: after(tools, () => decided([record(1, { reversible: null }), record(0, { kind: 'typed', question: 'Which brush for the shed?', options: [], choice: 'use the narrow one', unpressed: true, ...more })]), async (page) => {
      await inMessage(tools, page, '::kept{id="walk-0"}');
      await said(page, 'use the narrow one').waitFor();
    }), press: label }, { act: 'typed_decide', ...ends, kept: async () => {
      const { unpressed, overruled } = (await rpc('records_all', null)).find(({ id }) => id === 'walk-0');
      if (!isDeepStrictEqual({ unpressed, overruled }, wants)) throw new Error(`the record kept ${JSON.stringify({ unpressed, overruled })}`);
    } });
    typed('say that a kept decision is right', 'Right', { unpressed: false, overruled: false }, {}, { gone: /^Right$/m, shows: 'Undo' });
    typed('undo a kept decision', 'Undo', { unpressed: true, overruled: true }, {}, { gone: /^Undo$/m, shows: 'You took it back' });
    typed('keep the old decision', 'Keep the old one', { unpressed: true, overruled: true }, { replaces: 'walk-1' }, { gone: 'Keep the old one', shows: 'This one stands again' });
    const [{ options }] = task(QUESTION).decisions;
    press({ name: 'go on once an ask is decided', on: CHIEF, holds: [thread(QUESTION)], steps: async (page) => {
        await fresh(QUESTION);
        await after(tools, cards([]), (loaded) => goTo(loaded, () => named(loaded, QUESTION_TITLE)))(page);
        await pick(options[0].effect)(page);
        await named(page, /^Answer: /).click();
        await page.locator('[data-next]').filter({ visible: true }).waitFor();
      }, press: (page) => page.locator('[data-next]') }, { act: null, gone: QUESTION_TITLE, shows: /^\d+ of \d+/m, kept: () => fresh(QUESTION) });
    press({ name: 'read the tasks again', on: CHIEF, steps: unread(tools, 'tasks_all', (page) => opened(page, 'Read again')), press: 'Read again' }, { act: 'tasks_all', gone: 'did not load', shows: /^\d+ of \d+/m });
    press({ name: 'go to the next one', on: CHIEF, steps: after(tools, cards([CARD]), shown), press: 'Next' }, { act: null, shows: /^2 of \d+/m });
    press({ name: 'go back to the last one', on: CHIEF, steps: after(tools, cards([CARD]), shown), press: 'Previous' }, { act: null, shows: /^(\d+) of \1$/m });
    press({ name: 'open what waits by its name', on: CHIEF, steps: after(tools, cards([]), shown), press: (page) => page.locator('[data-pager] button').first() }, { act: null, at: /^\/plugins\/visor\/task\// });
    // A plan and a drafted message wait on one task: the press on the message's leads to it, though the plan comes first there.
    const BOTH = 'ask: the plan';
    const message = { kind: 'outgoing', version: 1, status: 'waiting', note: null, body: { channel: 'C0SHOP', thread: null, person: null, to: 'the shop channel', text: 'The export works.' } };
    tools.trial('the name of an ask opens that ask, not the first of its task', CHIEF, async (page, fault) => {
      await goTo(page, () => said(page, message.body.text));
      await tools.hit(page.locator('[data-pager] button').first());
      const view = page.locator('[data-task-page-shows]').filter({ visible: true }).first();
      await view.waitFor();
      if ((await view.getAttribute('data-task-page-shows')) !== 'message') fault(`it opens ${await view.getAttribute('data-task-page-shows')}`);
    }, { holds: [thread(BOTH)], set: async () => { await tools.set(BOTH, { ...task(BOTH), outgoing: message }); return null; } });
    press({ name: 'open what the chief decided', on: CHIEF, holds: [Whole.records], steps: after(tools, () => decided([chiefAnswer(tools).record]), shown), press: /The chief decided \d+ for you/ }, { act: null, at: `${DECISIONS}/record/chief`, shows: 'What the chief decided', kept: () => decided([]) });
    afterEach(() => forget('chief-asks'));
  },
};

// The switches

/** Turning on a switch that is already on is a second act, not the same one again, so a switch has a check of its own. */
const SWITCH = {
  automatic: { act: 'chief_automatic', is: async (rpc) => (await rpc('chief_get', null)).automatic, set: (rpc, on) => rpc('chief_automatic', { on }) },
  bell: { act: 'notifications_set', is: async (rpc) => (await rpc('notifications_get', null)).on, set: (rpc, on) => rpc('notifications_set', { on }) },
  calls: { act: 'tool_calls_set', is: async (_rpc, bb) => JSON.parse(await bb('plugin', 'config', 'visor', '--json')).values.showToolCalls, set: (rpc, on) => rpc('tool_calls_set', { shown: on }) },
};

/**
 * Turns a switch on and off at one of its places. words: what it says off and on. menu(page): opens the menu that holds it,
 * where one does. place(page): where its words stand. Its failure is said by bb's own toast, not by the page, so a test of its own fails it.
 */
function turned(tools, of, { name, on, words, menu = null, press = null, place = (page) => page.locator(REGION) }) {
  const { act, is, set } = SWITCH[of];
  const { rpc, bb, hit, until, trial: held } = holding(tools, of);
  /** A trial that leaves the switch as the practice bb has it: other tests read it. */
  const trial = (title, before, work) => held(title, on, async (page, fault) => {
    try { await work(page, fault); } finally { await set(rpc, of === 'bell'); }
  }, { set: () => set(rpc, before === 'on').then(() => undefined) });
  const thing = (page, state) => (press ? press(page, state) : place(page).getByRole('button', { name: words[state] }).filter({ visible: true }).first());
  // The menu a press closes can still stand as it is asked for: it is opened again once it is gone.
  const shows = (page, word) => until(async () => { await menu?.(page); return (await place(page).getByText(word).filter({ visible: true }).count()) > 0 || (await place(page).getByLabel(word).filter({ visible: true }).count()) > 0; });
  for (const [state, next] of [['off', 'on'], ['on', 'off']]) {
    trial(`${name}, ${next}`, state, async (page, fault) => {
      await menu?.(page);
      await hit(thing(page, state));
      if (!(await until(async () => (await is(rpc, bb)) === (next === 'on')))) fault(`the server reads ${state}`);
      if (!(await shows(page, words[next]))) fault(`does not show ${words[next]}`);
    });
  }
  trial(`${name}, as it fails`, 'off', async (page, fault) => {
    await page.route(`**/rpc/${act}`, refuses('The walk made this fail'));
    await menu?.(page);
    await hit(thing(page, 'off'));
    if (!(await until(async () => /The walk made this fail|did not switch/.test(await page.locator('body').innerText())))) fault('the page says nothing');
    if (await is(rpc, bb)) fault('it switched');
  });
}

const switches = {
  reaches: ['bb-plugin-visor/app/ChiefSwitches.tsx', 'bb-plugin-visor/app/tool-calls.ts', 'bb-plugin-visor/app/DecisionsPage.tsx', 'bb-plugin-visor/read/switches.ts', 'bb-plugin-visor/domains/chief/index.ts', 'bb-plugin-visor/domains/tasks/index.ts'],
  walk(tools) {
    const { phone, thread, press } = tools;
    const CHIEF = chiefPath();
    const task = `/plugins/visor/task/${thread(QUESTION)}`;
    const says = { off: 'You decide everything', on: 'The chief decides some things for you' };
    const bell = { off: 'Notifications off', on: 'Notifications on' };
    const calls = { off: 'Tool calls folded', on: 'Tool calls shown' };
    const callsRow = { off: 'Tool calls: folded', on: 'Tool calls: shown' };
    const [header, bellRow] = [{ off: 'Automatic: off', on: 'Automatic: on' }, { off: 'Notifications: off', on: 'Notifications: on' }];
    const body = (page) => page.locator('body');
    /** bb opens a menu at a desk and a dialog on a phone. */
    const opened = (page) => (phone ? page.getByRole('dialog', { name: 'Thread actions' }) : page.getByRole('menu')).filter({ visible: true }).last();
    const row = (names) => (page, state) => opened(page).getByText(names[state], { exact: true });
    /** bb puts the first switch in the thread's header and the other behind the arrow beside it; on a phone both stand in the thread's menu. */
    const menu = (label) => async (page) => {
      if (await opened(page).count()) return;
      const button = page.getByRole('button', { name: label }).filter({ visible: true }).last();
      await (phone ? button.tap() : button.click());
      await opened(page).waitFor();
    };
    turned(tools, 'automatic', { name: 'let the chief decide, on the Decisions page', on: DECISIONS, words: { off: 'You decide everything.', on: /^The chief decides \d+ kinds/ }, press: (page, state) => named(page, state === 'on' ? 'Decide everything myself' : 'Let the chief decide') });
    if (phone) {
      turned(tools, 'automatic', { name: "let the chief decide, in the chief's menu", on: CHIEF, words: header, place: body, menu: menu('Thread actions'), press: row(header) });
      turned(tools, 'bell', { name: "turn the notifications, in the chief's menu", on: CHIEF, words: bellRow, place: body, menu: menu('Thread actions'), press: row(bellRow) });
      turned(tools, 'calls', { name: "keep the tool calls shown, in the chief's menu", on: CHIEF, words: callsRow, place: body, menu: menu('Thread actions'), press: row(callsRow) });
      press({ name: 'open the chat of a task', on: QUESTION, press: /^Chat$/ }, { act: null, at: `${task}/chat` });
      return;
    }
    turned(tools, 'automatic', { name: "let the chief decide, on a task's page", on: task, words: says, press: (page, state) => named(page, says[state], 'switch') });
    turned(tools, 'bell', { name: "turn the notifications, on a task's page", on: task, words: bell });
    turned(tools, 'calls', { name: "keep the tool calls shown, on a task's page", on: task, words: calls });
    turned(tools, 'calls', { name: "keep the tool calls shown, in the chief's header", on: CHIEF, words: callsRow, place: body, menu: menu('More actions'), press: row(callsRow) });
    turned(tools, 'automatic', { name: "let the chief decide, in the chief's header", on: CHIEF, words: header, place: body });
    turned(tools, 'bell', { name: "turn the notifications, in the chief's header", on: CHIEF, words: bellRow, place: body, menu: menu('More actions'), press: row(bellRow) });
  },
};

/** Tells the chief something from the foot of a column: bb's own send, not a call of the plugin, so it has a check of its own. */
const toldTheChief = ({ trial, hit, bb, until, width }, on, steps = null) => trial(`tell the chief something on ${on}`, on, async (page, fault) => {
  await steps?.(page);
  const words = `The walk says hello from ${on} at ${width}, ${Date.now()}.`;
  const box = field(page, 'Tell the chief');
  await box.fill(words);
  await hit(named(page, /^Send$/));
  if (!(await until(async () => (await box.inputValue()) === ''))) fault('what was typed still stands in the box');
  if (!(await until(async () => (await bb('thread', 'log', seeded().chief, '--limit', '20')).includes(words)))) fault('the chief did not get it');
}, { holds: [CHAT] });
/** The box to tell Claude or the chief keeps its words when they do not go: its own code (useTell), not the one every act shares. */
const keepsWords = ({ trial, hit, until }, on) => trial('keep what the chief did not get', on, async (page, fault) => {
  await page.route((url) => url.pathname.endsWith(`/threads/${seeded().chief}/send`), refuses('The walk made this fail'));
  const box = field(page, 'Tell the chief');
  await box.fill('The walk says this twice.');
  await hit(named(page, /^Send$/));
  if (!(await until(async () => (await page.locator(MAIN).getByRole('alert').filter({ hasText: 'The walk made this fail', visible: true }).count()) > 0))) fault('the page says nothing');
  if ((await box.inputValue()) !== 'The walk says this twice.') fault('what was typed is gone');
});

// The Decisions page

/** A second apart: the page draws the newest forty, and the walks beside this one gave some ninety answers in twenty minutes (2026-12-27). */
export const record = (index, more) => ({
  id: `walk-${index}`, at: Date.now() - (index + 1) * 1000, threadId: null, task: 'Paint the shed', keys: [], kind: 'question', question: `Which brush for wall ${index}?`,
  options: ['Wide', 'Narrow'], choice: 'Wide', recommended: true, note: null, reversible: true, by: 'user', precedent: null, reason: null, guess: null, overruled: false, item: null, source: null, ...more,
});
/** Two in three are questions a revert cannot undo: more than the page draws at once. */
const MANY = 90;
const manyAnswers = () => Array.from({ length: MANY }, (_, index) => record(index, index % 3 ? { reversible: false } : { kind: 'plan', question: `Approve the plan of wall ${index}?`, options: [], choice: 'Approve' }));
/** A sample's question the chief answered, and its record. */
function chiefAnswer({ task, thread }) {
  const [asked, ...rest] = task(QUESTION).decisions;
  const decision = { ...asked, status: 'answered', answeredBy: 'chief', choice: 0, note: null, answeredAt: Date.now() };
  return {
    held: { ...task(QUESTION), decisions: [decision, ...rest] },
    record: record(0, { threadId: thread(QUESTION), task: 'The chief answered here', question: asked.question, choice: asked.options[0].label, by: 'chief', reason: 'You chose the same before.', item: `question:${asked.id}`, reversible: asked.reversible }),
  };
}

const decisions = {
  reaches: ['bb-plugin-visor/app/DecisionsPage.tsx', 'bb-plugin-visor/app/ChiefDecided.tsx', READ_AGAIN, 'bb-plugin-visor/domains/chief/state.ts', 'bb-plugin-visor/domains/decisions/records.ts'],
  walk: (given) => {
    const tools = holding(given, Whole.records, given.thread(QUESTION));
    const { phone, press } = tools;
    const LIST = `${DECISIONS}/record`;
    const FOUND = /\d+ found/;
    const many = after(tools, () => decided(manyAnswers()));
    const list = phone ? LIST : DECISIONS;
    press({ name: 'open the answers of a kind', on: DECISIONS, steps: many, press: 'Plans' }, { act: null, at: `${LIST}/plans`, shows: ['Plans', 'Approve the plan of wall 0?'] });
    press({ name: 'show all the answers again', on: `${LIST}/plans`, steps: many, press: 'Show all' }, { act: null, at: list, shows: 'Which brush for wall 1?' });
    // The answers the other walks gave stand among these, but in a kind they hardly answer.
    press({ name: 'show more answers', on: `${LIST}/one-way`, steps: many, press: /^Show \d+ more/ }, { act: null, shows: `Which brush for wall ${MANY - 1}?` });
    press({ name: 'clear the search', on: list, steps: async (page) => { await many(page); await field(page, /^Search/).fill('wall 7'); await said(page, FOUND).waitFor(); }, press: 'Clear the search' }, { act: null, gone: FOUND, shows: 'Which brush for wall 1?' });
    if (phone) {
      press({ name: 'open the last answers', on: DECISIONS, steps: many, press: /Your last answers/ }, { act: null, at: LIST, shows: 'Which brush for wall 1?' });
      press({ name: 'go back to what the chief decides', on: LIST, steps: many, press: 'What the chief decides' }, { act: null, at: /decisions$/ });
    }
    press({ name: 'say that a typed decision is right on the page', on: `${LIST}/typed`, steps: after(tools, () => decided([record(0, { kind: 'typed', question: 'Which brush for the shed?', options: [], choice: 'use the narrow one', unpressed: true })])), press: 'Right' }, { act: 'typed_decide', gone: /^Right$/m, shows: 'Undo' });
    const chiefs = after(tools, async () => {
      const { held, record: answer } = chiefAnswer(tools);
      await tools.set(QUESTION, held);
      decided([answer]);
    });
    if (!phone) press({ name: 'open the answers from a narrow window', on: DECISIONS, steps: narrow(many), press: /^Your last answers/ }, { act: null, at: LIST, shows: 'Which brush for wall 1?' });
    press({ name: 'read the decisions again', on: DECISIONS, steps: async (page) => { await many(page); await unread(tools, 'records_all')(page); }, press: 'Read again' }, { act: 'records_all', gone: 'did not load', shows: 'What the chief decides, and what stays yours' });
    press({ name: 'open the task of what was decided since you left', on: SINCE, steps: async (page) => {
      await page.route('**/rpc/visit_left', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, result: Date.now() - DAY_MS }) }));
      await chiefs(page);
    }, press: /^The chief answered here/ }, { act: null, at: /^\/plugins\/visor\/task\// });
    press({ name: 'open the task of an answer', on: `${LIST}/chief`, steps: chiefs, press: /^The chief answered here/ }, { act: null, at: /^\/plugins\/visor\/task\// });
    press({ name: 'take back what the chief decided', on: `${LIST}/chief`, steps: chiefs, press: 'Take it back' }, { act: 'chief_overrule', shows: /The chief answered here(?:(?!Take it back)[\s\S])*?You took it back\./ });
    tools.after(async () => { decided([]); await tools.fresh(QUESTION); });
  },
};

// The Reviews page

const WRITES = 3;
/** The source names no program that runs: only the stand-in of gh takes a review, by its name on the fence's PATH. */
const SOURCE = { gh: 'gh', cwd: '', login: 'demo' };
const reviewsNow = () => reviewsFixture([null, null]).reviews.map(({ state: _read, ...review }) => ({ ...review, repo: 'demo/shop', url: `https://github.com/demo/shop/pull/${review.number}`, source: SOURCE, named: false }));
const reviewNumber = (number) => reviewsNow().find((review) => review.number === number);
const [DRAFTED, APPROVES, STOPPED, UNREAD, SENT] = [301, 302, 303, 306, 312];
/** A sample whose session works, and one whose session asks. */
const [WORKS, ASKS] = ['day-tips', 'day-card'];
const reviewAt = (number) => `${REVIEWS}/demo/shop/${number}`;

const reviews = {
  reaches: ['bb-plugin-visor/app/ReviewsPage.tsx', 'bb-plugin-visor/app/ReviewSheet.tsx', 'bb-plugin-visor/app/ChiefTell.tsx', READ_AGAIN, 'bb-plugin-visor/domains/reviews/', 'bb-plugin-visor/host/reviews.ts'],
  walk: (given) => {
    const tools = holding(given, Whole.reviews);
    const { phone, rpc, press } = tools;
    /** These reviews, each with no session of its own, and nothing typed on this device. */
    const these = (...numbers) => kept(numbers.map((number) => ({ ...reviewNumber(number), threadId: null })));
    const kept = (all) => async (page) => {
      await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('visor.review:')).forEach((key) => localStorage.removeItem(key)));
      // A read of GitHub that an earlier press left running writes what it began with over these: they are then put back.
      const stands = async () => JSON.stringify((await rpc('reviews_list', { refresh: false })).reviews.map(({ number, status }) => [number, status]).sort()) === JSON.stringify(all.map(({ number, status }) => [number, status]).sort());
      for (let tries = 0; tries < WRITES; tries += 1) {
        await after(tools, () => keep('reviews', all))(page);
        if (await stands()) return;
      }
      throw new Error('the reviews of the walk do not stay in the store');
    };
    const readBy = (number, threadId) => kept([{ ...reviewNumber(number), threadId }]);
    /** The page once GitHub did not answer its first read; what is stored still shows. */
    const silent = (steps) => async (page) => {
      const failing = (route) => (route.request().postDataJSON().refresh ? refuses('GitHub did not answer')(route) : route.fallback());
      await page.route('**/rpc/reviews_list', failing);
      await steps(page);
      await said(page, 'Not read: GitHub did not answer').waitFor();
      await page.unroute('**/rpc/reviews_list', failing);
    };
    const ticked = (steps) => async (page) => { await steps(page); await named(page, /shop #/, 'checkbox').click(); };
    const send = { act: 'review_submit', calls: /^gh api --method POST repos\/demo\/shop\/pulls\/\d+\/reviews/ };
    const all = these(DRAFTED, APPROVES, UNREAD);
    press({ name: 'open a review', on: REVIEWS, steps: all, press: /^Hide a cancelled booking/ }, { act: null, at: reviewAt(APPROVES), shows: 'Approve this pull request' });
    press({ name: 'send a review', on: reviewAt(DRAFTED), steps: ticked(all), press: 'Send the review' }, { ...send, shows: 'Refund a cancelled bake', gone: 'Send the review' });
    press({ name: 'approve a pull request', on: reviewAt(APPROVES), steps: ticked(all), press: 'Approve it' }, { ...send, shows: 'Approved', gone: 'Approve it' });
    press({ name: 'only comment', on: reviewAt(APPROVES), steps: all, press: 'Only comment' }, { act: null, shows: 'Approve instead', gone: 'Only comment' });
    press({ name: 'leave a comment out', on: reviewAt(DRAFTED), steps: all, press: /^Leave out the comment on .*line 118/ }, { act: null, shows: 'Put it back' });
    press({ name: 'keep the text you wrote', on: reviewAt(DRAFTED), steps: async (page) => { await all(page); await named(page, 'Edit the text').click(); await field(page, "The review's text").fill('A text of the walk.'); }, press: 'Keep this text' }, { act: null, shows: 'A text of the walk.' });
    press({ name: 'open it on GitHub', on: reviewAt(UNREAD), steps: all, press: 'Open it on GitHub', role: 'link' }, { act: null, leaves: `github.com/demo/shop/pull/${UNREAD}`, at: reviewAt(UNREAD) });
    // The session that reads a pull request needs GitHub, so the store takes what its start writes there. It takes every
    // start: two of them are the page's fault, and the count of the calls says so.
    const starts = (number, steps) => async (page) => {
      await steps(page);
      await page.route('**/rpc/review_draft', async (route) => {
        const started = { ...reviewNumber(number), status: 'drafting', threadId: tools.thread(WORKS) };
        keep('reviews', [started]);
        await rpc('reviews_list', { refresh: true });
        return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, result: { ...started, state: 'drafting' } }) });
      });
    };
    press({ name: 'let Claude read it', on: reviewAt(UNREAD), steps: starts(UNREAD, all), press: 'Let Claude read it' }, { act: 'review_draft', shows: 'Claude is reading it', gone: 'Let Claude read it' });
    press({ name: 'let Claude read it again', on: reviewAt(STOPPED), steps: starts(STOPPED, readBy(STOPPED, 'thr_gone')), press: 'Let Claude read it again' }, { act: 'review_draft', shows: 'Claude is reading it', gone: 'Let Claude read it again' });
    press({ name: 'open the chat where Claude read it', on: reviewAt(DRAFTED), steps: readBy(DRAFTED, tools.thread(WORKS)), press: 'Open the chat where Claude read it' }, { act: null, at: new RegExp(tools.thread(WORKS)) });
    press({ name: 'answer Claude in its chat', on: reviewAt(STOPPED), steps: readBy(STOPPED, tools.thread(ASKS)), press: 'Answer Claude in its chat' }, { act: null, at: new RegExp(tools.thread(ASKS)) });
    press({ name: 'open the line of a comment', on: reviewAt(DRAFTED), steps: all, press: /line 118$/, role: 'link' }, { act: null, leaves: `github.com/demo/shop/pull/${DRAFTED}/files`, at: reviewAt(DRAFTED) });
    press({ name: 'see a sent review on GitHub', on: reviewAt(SENT), steps: these(SENT), press: 'See it on GitHub', role: 'link' }, { act: null, leaves: `github.com/demo/shop/pull/${SENT}`, at: reviewAt(SENT) });
    // The press stays once GitHub answered, so a second one reads GitHub a second time.
    const readNow = { act: 'reviews_list', shows: 'GitHub was read at', gone: 'Not read' };
    press({ name: 'read GitHub again', on: `${REVIEWS}${phone ? '' : '/list'}`, steps: silent(all), press: 'Read it again' }, readNow);
    if (!phone) {
      press({ name: 'read GitHub again where no review stands', on: REVIEWS, steps: silent(these()), press: 'Read GitHub again' }, { ...readNow, shows: ['GitHub was read at', 'Nobody asks for your review'] });
      press({ name: 'open the reviews from a narrow window', on: REVIEWS, steps: narrow(all), press: /^Colleagues ask/ }, { act: null, at: `${REVIEWS}/list`, shows: 'Read it again' });
    }
    press({ name: 'read the reviews again', on: REVIEWS, steps: async (page) => { await all(page); await unread(tools, 'reviews_list')(page); }, press: 'Read again' }, { act: 'reviews_list', gone: 'did not load', shows: phone ? 'Colleagues ask for your review' : 'Refund a cancelled bake' });
    press({ name: 'leave a review that is gone', on: reviewAt(999), steps: all, press: 'See the reviews' }, { act: null, at: REVIEWS, gone: 'no longer asked' });
    if (phone) press({ name: 'go back to the reviews', on: reviewAt(UNREAD), steps: all, press: /^Reviews$/ }, { act: null, at: REVIEWS, shows: 'Colleagues ask for your review' });
    toldTheChief(tools, REVIEWS + (phone ? '' : '/list'));
    keepsWords(tools, REVIEWS + (phone ? '' : '/list'));
    tools.after(() => forget('reviews'));
  },
};

// The Messages page

const [ALEX, SAM, OMAR, MARC] = ['U0ALEX', 'U0SAM', 'U0OMAR', 'U0MARC'];
const DM = 'D0WALK';
const tsOf = (minutesAgo) => `${Math.floor((Date.now() - minutesAgo * MINUTE_MS) / 1000)}.000100`;
const WORKSPACE = [{ id: SAM, name: 'Sam', handle: 'sam', realName: 'Samuel T' }, { id: MARC, name: 'Marc-Antoine', handle: 'marc', realName: 'Marc-Antoine Rousseau' }];
/** The title of the sample's thread that a message goes to. */
const TASK = 'Paint the shed';
const PEOPLE = [{ id: ALEX, name: 'Alex Tran', role: 'QA' }, { id: SAM, name: 'Sam', role: 'back-end dev' }];

const messages = {
  reaches: ['bb-plugin-visor/app/MessagesPage.tsx', 'bb-plugin-visor/app/Conversations.tsx', 'bb-plugin-visor/app/TalkColumn.tsx', 'bb-plugin-visor/app/People.tsx', 'bb-plugin-visor/app/MessagesTab.tsx', 'bb-plugin-visor/app/BesideSheet.tsx', 'bb-plugin-visor/app/ChiefTell.tsx', READ_AGAIN, 'bb-plugin-visor/domains/slack/'],
  walk: (given) => {
    const tools = holding(given, Whole.slack, given.thread(QUESTION));
    const { phone, rpc, thread, set, task, settled, hit, until, press, trial } = tools;
    const person = (user, more) => ({ user, name: { [ALEX]: 'Alex Tran', [OMAR]: 'Omar Haddad' }[user] ?? 'me', author: 'Alex Tran (QA)', mine: false, known: true, replies: 0, route: null, ...more });
    /** The page of a laptop whose Slack link runs: the store holds the conversations, and Slack's own answers are given here. */
    const slackWith = ({ strangers = false, task = false } = {}) => async (page) => {
      const tasks = [{ threadId: thread(QUESTION), title: TASK, keys: [] }];
      const [asked, other, stranger] = [tsOf(90), tsOf(60), tsOf(30)];
      const posts = [
        ...(strangers ? [] : [person(ALEX, { ts: asked, text: 'Is the till open?', replies: 1 })]),
        person(OMAR, { ts: other, text: 'Can I join?', author: 'Omar Haddad (not in the people list)', known: false }),
        ...(strangers ? [] : [person(ALEX, { ts: stranger, text: 'It waits for Monday.' })]),
      ];
      const replies = [posts[0], person(ALEX, { ts: tsOf(80), text: 'Anyone?' })];
      const talk = { kind: 'im', people: [], members: { [ALEX]: 'Alex Tran' }, seen: null, last: { author: 'Alex Tran (QA)', text: 'It waits for Monday.', mine: false, ts: stranger }, roots: { [asked]: task ? { task: thread(QUESTION), how: 'filed' } : { task: null, how: 'chief' } } };
      const talks = () => inStore('bb.db', (db) => JSON.parse(db.prepare('SELECT value FROM plugin_kv WHERE plugin_id = ? AND key = ?').get(PLUGIN, 'slack:conversations').value));
      /** Tells each page that Slack's record changed, as the link does. */
      const changed = () => rpc('slack_seen', { channel: DM, ts: '1.000000' });
      const shown = async () => {
        const { roots } = talks()[DM];
        const known = new Set((await rpc('people_list', {})).map((each) => each.id));
        return posts.map((post) => ({ ...post, known: post.known || known.has(post.user), route: roots[post.ts] ? { how: roots[post.ts].how, task: tasks.find((each) => each.threadId === roots[post.ts].task) ?? null } : null }));
      };
      const answers = {
        slack_on: () => true,
        slack_people: () => WORKSPACE,
        slack_conversation: async () => ({ posts: await shown(), tasks }),
        slack_task_conversation: async () => ({ posts: (await shown()).filter((post) => post.route?.task || post.mine).map((post) => ({ post, before: [] })), tasks }),
        slack_route: async ({ root, task: to }) => {
          // Only a task hears of a move on Slack's link: a move to none is the server's own to answer.
          if (to === null) return rpc('slack_route', { channel: DM, root, task: null });
          const all = talks();
          keep('slack:conversations', { ...all, [DM]: { ...all[DM], roots: { ...all[DM].roots, [root]: { task: to, how: 'moved' } } } });
          await changed();
          return {};
        },
        outgoing_write: async ({ text }) => {
          posts.push(person('U0ME', { ts: tsOf(0), text, mine: true, author: 'the user (you)' }));
          return { to: 'Alex' };
        },
        slack_thread: () => replies.map(({ replies: _replies, route: _route, ...post }) => post),
        slack_write: async ({ thread: into, person: to, text }) => {
          const ts = tsOf(0);
          const mine = person('U0ME', { ts, text, mine: true, author: 'the user (you)' });
          if (into) replies.push(mine);
          else if (!to) posts.push(mine);
          const all = talks();
          const channel = to ? `D${to.slice(1)}` : DM;
          keep('slack:conversations', { ...all, [channel]: { ...(all[channel] ?? { ...talk, members: { [to]: 'Marc-Antoine' }, roots: {} }), last: { author: 'the user (you)', text, mine: true, ts } } });
          await changed();
          return { to: 'Alex' };
        },
      };
      await page.unrouteAll();
      await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('visor.talk:')).forEach((key) => localStorage.removeItem(key)));
      for (const [name, answer] of Object.entries(answers)) {
        await page.route(`**/rpc/${name}`, async (route) => {
          const body = route.request().postData();
          await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, result: await answer(body ? JSON.parse(body) : null) }) });
        });
      }
      await after(tools, () => { keep('slack:conversations', { [DM]: talk }); keep('slack:people', PEOPLE); })(page);
    };
    const slack = slackWith();
    const then = (next, given = slack) => async (page) => { await given(page); await next(page); };
    const typed = (text) => then((page) => field(page, 'Your message').fill(text));
    /** Alex's row of your people: the conversation beside it has the same name. */
    const theirs = (page) => page.locator('[data-fold-row]').filter({ hasText: 'Alex Tran', visible: true }).click().then(() => named(page, 'Take Alex Tran off the list').waitFor());
    /** A login typed while the role before it is still being saved: neither is lost, on the page or on the list, and none when that save fails. */
    const bothFields = (fails, on = YOURS, opens = theirs) => trial(`type a login while the role's save ${fails ? 'fails' : 'runs'}${on === TALK ? ', in a conversation' : ''}`, on, async (page, fault) => {
      await then(opens)(page);
      // Slack refuses what is read again after the save: the fields stay.
      await page.route('**/rpc/slack_conversation', refuses('Slack did not answer'));
      let release;
      const saving = new Promise((done) => { release = done; });
      let saves = 0;
      await page.route('**/rpc/people_set', async (route) => {
        saves += 1;
        const refused = fails && saves === 1;
        await saving;
        await (refused ? refuses('The walk made this fail')(route) : route.fallback());
      });
      await field(page, "Alex Tran's role").fill('tech lead');
      const login = field(page, "Alex Tran's GitHub login");
      await hit(login);
      await page.keyboard.type('alex-');
      if (!fails) {
        release();
        await said(page, 'tech lead').waitFor();
      }
      await page.keyboard.type('tran');
      if ((await login.inputValue()) !== 'alex-tran') fault(`the login's field holds ${await login.inputValue()}, not alex-tran`);
      await page.keyboard.press('Enter');
      release();
      const kept = async () => (await rpc('people_list', {})).find((each) => each.id === ALEX);
      if (!(await until(async () => { const { role, github } = await kept(); return role === 'tech lead' && github === 'alex-tran'; }))) fault(`the list holds ${JSON.stringify(await kept())}`);
      await login.fill('');
      await page.keyboard.press('Enter');
      if (!(await until(async () => (await kept()).github === undefined))) fault('cleared: the list still holds the login');
    });
    const LIST = phone ? MESSAGES : `${MESSAGES}/list`;
    const [TALK, YOURS] = [`${MESSAGES}/${DM}`, `${MESSAGES}/people`];
    press({ name: 'open a conversation', on: MESSAGES, steps: slack, press: /^Alex Tran/ }, { act: null, at: TALK, shows: 'Is the till open?' });
    press({ name: 'send a message', on: TALK, steps: typed('See you Monday.'), press: 'Send it to Alex' }, { act: 'slack_write', shows: ['See you Monday.', 'You,'] });
    press({ name: 'answer in a thread', on: TALK, steps: then(async (page) => { await named(page, /^1 answer/).click(); await field(page, 'Answer in the thread').fill('It opens at nine.'); }), press: (page) => page.locator('[data-fold-inside]').getByRole('button', { name: 'Send' }) }, { act: 'slack_write', shows: 'It opens at nine.' });
    press({ name: 'move a message to no task', on: TALK, steps: then((page) => named(page, 'Move it').click()), press: 'To no task' }, { act: 'slack_route', shows: 'To no task', gone: ['To the chief', 'Leave it there'] });
    press({ name: 'move a message to a task', on: TALK, steps: then((page) => named(page, 'Move it').click()), press: `To ${TASK}` }, { act: 'slack_route', shows: `To ${TASK}`, gone: ['To the chief', 'Leave it there'] });
    press({ name: 'open the task a message went to', on: TALK, steps: slackWith({ task: true }), press: `To ${TASK}` }, { act: null, at: `/plugins/visor/task/${thread(QUESTION)}` });
    press({ name: 'put a stranger on your list', on: TALK, steps: then(async (page) => { await named(page, 'Put Omar Haddad on your list').click(); await field(page, "Omar Haddad's role").fill('till dev'); }), press: /^Add$/ }, { act: 'people_set', gone: 'on your list' });
    press({ name: 'write to someone first', on: LIST, steps: then(async (page) => { await field(page, 'Find or write to someone').fill('Marc'); await named(page, 'Write to Marc-Antoine').waitFor(); }), press: 'Write to Marc-Antoine' }, { act: null, at: `${MESSAGES}/write/${MARC}`, shows: 'A new message' });
    press({ name: 'send a first message', on: LIST, steps: then(async (page) => { await field(page, 'Find or write to someone').fill('Marc'); await named(page, 'Write to Marc-Antoine').click(); await field(page, 'Your message').fill('Hello Marc.'); }), press: 'Send it to Marc-Antoine' }, { act: 'slack_write', shows: 'Hello Marc.', gone: 'A new message' });
    trial('leave while a first message goes', LIST, async (page, fault) => {
      await slack(page);
      let release;
      const sending = new Promise((done) => { release = done; });
      await page.route('**/rpc/slack_write', async (route) => { await sending; await route.fallback(); });
      await field(page, 'Find or write to someone').fill('Marc');
      await named(page, 'Write to Marc-Antoine').click();
      await field(page, 'Your message').fill('Hello Marc.');
      await named(page, 'Send it to Marc-Antoine').click();
      await page.goBack();
      await named(page, /^Your people/).click();
      await said(page, 'Add someone from Slack').waitFor();
      const sent = page.waitForResponse(/rpc\/slack_write$/);
      release();
      await sent;
      await page.waitForTimeout(LANDS_MS);
      const at = new URL(page.url()).pathname;
      if (at !== YOURS) fault(`the message that went takes the user from ${YOURS} to ${at}`);
    });
    press({ name: 'write first to a colleague on your list', on: LIST, steps: then(async (page) => { await field(page, 'Find or write to someone').fill('Sam'); await named(page, 'Write to Sam').waitFor(); }), press: 'Write to Sam' }, { act: null, at: `${MESSAGES}/write/${SAM}`, shows: ['A new message', 'back-end dev'] });
    press({ name: 'read the conversations again', on: LIST, steps: then(unread(tools, 'slack_talks')), press: 'Read again' }, { act: 'slack_talks', gone: 'did not load', shows: 'It waits for Monday.' });
    press({ name: 'read which messages come here', on: LIST, steps: slack, press: /^Which messages come here/ }, { act: null, shows: 'A message to you, one that names you' });
    if (!phone) press({ name: 'open the conversations from a narrow window', on: MESSAGES, steps: narrow(slack), press: /^Slack$/ }, { act: null, at: LIST, shows: 'Your people' });
    press({ name: 'open your people', on: LIST, steps: slack, press: /^Your people/ }, { act: null, at: YOURS, shows: 'Add someone from Slack' });
    press({ name: 'pick someone to add', on: YOURS, steps: then(async (page) => { await field(page, "A colleague's name").fill('Marc'); await named(page, 'Marc-Antoine').waitFor(); }), press: 'Marc-Antoine' }, { act: null, shows: 'What Marc-Antoine does' });
    press({ name: 'add someone to your people', on: YOURS, steps: then(async (page) => { await field(page, "A colleague's name").fill('Marc'); await named(page, 'Marc-Antoine').click(); await field(page, "Marc-Antoine's role").fill('designer'); }), press: /^Add$/ }, { act: 'people_set', shows: ['Marc-Antoine', 'designer'] });
    // To leave the role's field keeps the role: the press is on the field the user goes to next.
    press({ name: 'go from a role to the login', on: YOURS, steps: then(async (page) => { await theirs(page); await field(page, "Alex Tran's role").fill('tech lead'); }), press: (page) => field(page, "Alex Tran's GitHub login") }, { act: 'people_set', shows: ['tech lead', 'Take Alex Tran off the list'] });
    // Who a conversation is with, in its own sheet: the same fields, over another list of what is open.
    const whoIs = (name) => async (page) => { await named(page, new RegExp(`^Who ${name} is`)).click(); await named(page, /^Take .* off the list$/).waitFor(); };
    const role = (text) => (page) => field(page, "Alex Tran's role").fill(text);
    press({ name: 'go from a role to the login in a conversation', on: TALK, steps: then(async (page) => { await whoIs('Alex')(page); await role('tech lead')(page); }), press: (page) => field(page, "Alex Tran's GitHub login") }, { act: 'people_set', shows: ['tech lead', 'Take Alex Tran off the list'] });
    press({ name: 'take off someone you put on your list', on: TALK, steps: then(async (page) => {
      await named(page, 'Put Omar Haddad on your list').click();
      await field(page, "Omar Haddad's role").fill('till dev');
      await named(page, /^Add$/).click();
      await named(page, /^Who Omar is/).waitFor();
      await whoIs('Omar')(page);
    }, slackWith({ strangers: true })), press: 'Take Omar Haddad off the list' }, { act: 'people_remove', shows: 'Put Omar Haddad on your list', gone: 'Who Omar is' });
    press({ name: 'take someone off right after a role', on: YOURS, steps: then(async (page) => { await theirs(page); await role('tech lead')(page); }), press: 'Take Alex Tran off the list' }, { act: 'people_remove', shows: /On the list\s+Sam/, gone: 'Take Alex Tran off the list' });
    for (const fails of [false, true]) bothFields(fails);
    bothFields(false, TALK, whoIs('Alex'));
    press({ name: 'take someone off your people', on: YOURS, steps: then(theirs), press: 'Take Alex Tran off the list' }, { act: 'people_remove', shows: /On the list\s+Sam/, gone: 'Take Alex Tran off the list' });
    // A task's own Messages tab, in bb's side panel, which has room for one of its two parts at a time.
    const PAGE = `/plugins/visor/task/${thread(QUESTION)}`;
    const HEAD = "This task's conversations";
    const inTab = (next = null, drafted = false) => then(async (page) => {
      const note = { thread: `${DM}:1764680000.000100`, kind: 'im', people: ['Alex Tran (QA)'], text: 'A Slack message for the user.', at: Date.now() };
      const outgoing = drafted ? { kind: 'outgoing', version: 1, status: 'waiting', note: null, body: { channel: null, thread: null, person: MARC, to: 'a new DM with Marc-Antoine', text: 'The till opens at nine.' } } : null;
      await set(QUESTION, { ...task(QUESTION), slack: [note], outgoing });
      await page.reload();
      await settled(page);
      if (phone) await page.locator('button[aria-label^="Show right panel"]').first().tap();
      await hit(page.getByRole('button', { name: 'Messages', exact: true }).filter({ visible: true }).last());
      await said(page, HEAD).waitFor();
      await settled(page);
      await next?.(page);
    }, slackWith({ task: true }));
    const alex = (page) => page.locator(MAIN).getByRole('button', { name: /^Alex Tran, / }).filter({ visible: true }).first();
    const opened = async (page) => { await hit(alex(page)); await named(page, 'Open the whole conversation').waitFor(); };
    const BACK = (page) => page.locator(MAIN).getByRole('button', { name: HEAD }).filter({ visible: true }).first();
    const OVER = { act: null };
    press({ name: "open a conversation of a task's tab", on: PAGE, steps: inTab(), press: alex }, { ...OVER, shows: ['Open the whole conversation', 'Is the till open?'] });
    press({ name: "go back to the conversations of a task's tab", on: PAGE, steps: inTab(opened), press: BACK }, { ...OVER, gone: 'Open the whole conversation' });
    press({ name: "open the whole conversation from a task's tab", on: PAGE, steps: inTab(opened), press: 'Open the whole conversation' }, { act: null, at: TALK, shows: 'It waits for Monday.' });
    press({ name: 'send a message through a task', on: PAGE, steps: inTab(async (page) => { await opened(page); await field(page, 'Your message').fill('See you Monday.'); }), press: 'Send it to Alex' }, { act: 'outgoing_write', shows: ['See you Monday.', 'You,'] });
    press({ name: "write first to someone from a task's tab", on: PAGE, steps: inTab(async (page) => { await field(page, 'Find or write to someone').fill('Marc'); await named(page, 'Write to Marc-Antoine').waitFor(); }), press: 'Write to Marc-Antoine' }, { ...OVER, shows: 'A new message' });
    press({ name: "send a first message from a task's tab", on: PAGE, steps: inTab(async (page) => { await field(page, 'Find or write to someone').fill('Marc'); await named(page, 'Write to Marc-Antoine').click(); await field(page, 'Your message').fill('Hello Marc.'); }), press: 'Send it to Marc-Antoine' }, { act: 'outgoing_write', gone: 'A new message' });
    press({ name: "open the message Claude drafted from a task's tab", on: PAGE, steps: inTab(null, true), press: 'The message Claude drafted' }, { ...OVER, shows: 'The till opens at nine.', gone: 'Draft to Marc-Antoine' });
    press({ name: "go back from the message Claude drafted", on: PAGE, steps: inTab(async (page) => { await hit(named(page, 'The message Claude drafted')); await BACK(page).waitFor(); }, true), press: BACK }, { ...OVER, shows: 'Draft to Marc-Antoine' });
    const pane = chiefPane(tools);
    press({ name: "answer a message that waits on the chief's pane", on: chiefPath(), steps: then((page) => pane.goTo(page, () => said(page, /wrote to you$/))), press: 'Open it and answer' }, { act: null, at: TALK, shows: 'Is the till open?' });
    toldTheChief(tools, LIST, slack);
    if (phone) press({ name: 'go back to the messages', on: YOURS, steps: slack, press: /^Messages$/ }, { act: null, at: /messages$/, shows: 'Your people' });
    tools.after(async () => { forget('slack:conversations'); forget('slack:people'); await tools.fresh(QUESTION); });
  },
};

export const screens = { chief, switches, decisions, reviews, messages };
