// The states the gallery draws that the seeds do not hold, made by answering the plugin's reads in the browser
// (Playwright routes on bb's rpc URLs, /api/v1/plugins/visor/rpc/<method>), and the two-press acts it presses. Both paths
// use them: the full gallery on a practice bb (gallery.mjs), and the fast one (fast.mjs), whose page reads the same
// URLs. `threads` is each seed's thread id, by the seed's name.
import { overviewFixture, peopleFixture, talkFixture, talksFixture, taskTalkFixture, threadFixture, recordsFixture, reviewsFixture, usesFixture, workspaceFixture } from './fixtures.mjs';

const RPC = (methods) => new RegExp(`/api/v1/plugins/visor/rpc/(${methods.join('|')})`);
const nameOf = (route) => route.request().url().match(/rpc\/(\w+)/)[1];
/**
 * A route's read of the server behind the page, sent on a socket of its own and closed after it. Playwright's request
 * agent keeps sockets alive, and bb closes one idle for 5 s: a read sent on it as it closes fails with ECONNRESET, which
 * Node never retries for a POST.
 * A read that fails (the server resets it, refuses it or does not answer in time) is a crashed line in `failures`, and
 * the page's request is aborted: it gives back null, and the run goes on to write its report. A route handler that
 * throws instead ends the whole run with no report. A read cut by its page's close still throws: closeBrowser has
 * Playwright drop that error, and it is no failure of the server.
 */
export async function fetchFresh(route, failures) {
  try {
    return await route.fetch({ headers: { ...(await route.request().allHeaders()), connection: 'close' } });
  } catch (error) {
    if (route.request().frame().page().isClosed()) throw error;
    failures.push(`crashed: the ${new URL(route.request().url()).pathname} read failed: ${error.message.split('\n')[0]}`);
    await route.abort().catch(() => {});
    return null;
  }
}
/**
 * Closes the browser. A unit that throws leaves its context open, with its routes' reads perhaps in flight: they are
 * unrouted first, so a read the close cuts is dropped instead of ending the run before its report is written.
 */
export async function closeBrowser(browser) {
  await Promise.all(browser.contexts().map((ctx) => ctx.unrouteAll({ behavior: 'ignoreErrors' })));
  await browser.close();
}
const NO_TASK = { status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: null }) };
export const REFUSED = { status: 500, contentType: 'application/json', body: JSON.stringify({ ok: false, error: { message: 'The plugin host did not answer.' } }) };

/** The seeds the light pass draws on their panes: a few of every pane, at desk width. */
export const LIGHT_SEEDS = ['question', 'x-diff', 'x-check-failed', 'replies', 'x-replies-sent', 'message', 'x-message-sent', 'x-message-intent', 'x-message-plan', 'x-message-built', 'x-message-answer', 'x-message-mechanic', 'x-steps-40q', 'heavy-plan', 'x-plan-medium', 'x-plan-revised', 'x-plan-withdrawn', 'x-plan-sweep', 'pulls', 'x-pulls-opened', 'x-pulls-withdrawn', 'x-held-report', 'x-held-draft', 'x-redraft', 'merged', 'answer', 'x-answer-draft', 'x-answer-agreed', 'x-answer-buildable', 'x-answer-built', 'x-answer-replied', 'x-answer-switch', 'x-answer-replaced'];

// The two-press acts and where a seed shows each: the first press arms, and nothing leaves the laptop.
export const TWO_PRESS = [
  // A requirement not met makes Accept a two-press act.
  { seed: 'built', pane: 'built', label: /^Accept with/ },
];

// The presses of a report a capture holds armed, then at work on their second press: the decide read (rpc) never answers.
export const PENDING = [{ seed: 'built', pane: 'built', label: /^Accept with/, rpc: 'built_decide' }];

// The asks on the sheet (app/asks), each on its pane: as it opens, then with
// `pick` picked (an ask of several choices lists its picks, a report has none), or its target ticked (`tick`; `command` when the press runs
// one), a tick that a change of what goes out takes away (`change`: a reply left out, the text edited), armed by its press
// (`label`) when it takes two, and with its folds open. `quiet` and `sendBack` are the quiet press that opens a field,
// and `sends` the one call its press then makes, with the fields it must hold. `typed` then opens a field by its
// press (`open`), types `words`, and its press (`label`) `sends` them; with no `sends` it is only drawn. One that names
// no press is drawn as it opens. A kind that moves onto the sheet adds its seed here.
export const SHEETS = [
  { seed: 'question', pane: 'build', pick: /^Move them to Gold/, label: /^Answer: / },
  // An answer in the user's own words, with no option picked.
  { seed: 'question', pane: 'build', own: /^Say it in your own words/, words: 'Ask them by email which tier they want.', label: /^Answer in your words/ },
  // Its options hold Markdown, and its press names one in plain words.
  { seed: 'x-question-markdown', pane: 'build', pick: /^Remove tickets/, label: /^Answer: Remove tickets\/\*\* too/ },
  { seed: 'x-question-one-way', pane: 'build', pick: /^Keep the points/, label: /^Answer: /, twoPresses: true },
  { seed: 'replies', pane: 'land', tick: true, label: /^Post 3 replies/, change: 'reply' },
  { seed: 'x-replies-corrected', pane: 'land', tick: true, label: /^Post 1 reply/ },
  { seed: 'x-correction-alone', pane: 'land', tick: true, label: /^Correct the description/ },
  // A drafted message is sent from its own view, on every kind of task.
  { seed: 'message', pane: 'message', tick: true, label: /^Send it to Marie/, change: 'text' },
  // Longer than a phone is high.
  { seed: 'x-message-long', pane: 'message', tick: true, label: /^Send it to Marie/ },
  { seed: 'x-message-intent', pane: 'message', tick: true, label: /^Send it to / },
  { seed: 'x-message-mechanic', pane: 'message', tick: true, label: /^Send it to Sam/ },
  { seed: 'x-message-answer', pane: 'message', tick: true, label: /^Send it to Alex/ },
  { seed: 'pulls', pane: 'land', tick: true, label: /^Open 2 pull requests/, sendBack: /^Ask for changes/, sends: { rpc: 'pulls_decide', holds: { version: 1, decision: 'approve', note: null } } },
  { seed: 'x-redraft', pane: 'land', tick: true, label: /^Update the pull request/, sends: { rpc: 'pulls_decide', holds: { version: 2, decision: 'approve', note: null } } },
  { seed: 'x-merge-ready', pane: 'land', tick: true, label: /^Merge into main/, sends: { rpc: 'pull_merge', holds: { repo: 'shop', head: '7d3a9c1e42' } } },
  { seed: 'x-pulls-differs', pane: 'land', tick: true, label: /^Update the pull request/, sends: { rpc: 'pull_update', holds: { repo: 'shop', keep: false, seen: { title: '[SHOP-74] feat(bay): show a timer', body: '## Why\nCustomers want a timer.' } } } },
  { seed: 'x-merge-text', pane: 'land', tick: true, label: /^Update the pull request/, sends: { rpc: 'pull_update', holds: { repo: 'shop', keep: false } } },
  { seed: 'x-pulls-differs-bare', pane: 'land' },
  { seed: 'heavy-plan', pane: 'build', pick: [/^A manager only/, /^Full refunds only/], label: /^Approve the plan/, sendBack: /^Ask for changes/, sends: { rpc: 'plan_decide', holds: { decision: 'approve', choices: [1, 0] } } },
  { seed: 'swarm-split', pane: 'build', label: /^Start the 4 parts/, sendBack: /^Ask for changes/, sends: { rpc: 'plan_decide', holds: { decision: 'approve', choices: [] } } },
  { seed: 'swarm-asks', pane: 'build', pick: /^The hours it is open/, label: /^Answer: /, twoPresses: true },
  { seed: 'x-built-go', pane: 'build', tick: true, command: true, label: /^Run it on the staging database/, quiet: /^Do not run it/ },
  // A command longer than its box used to be, and than a phone is high.
  { seed: 'x-go-long', pane: 'build', tick: true, command: true, label: /^Run it on the staging database/ },
  { seed: 'go-text', pane: 'build', tick: true, command: true, label: /^Run it on the Jira ticket SHOP-61/ },
  // A Go asked before targets were read names none, and is still ticked first.
  { seed: 'x-go-early', pane: 'intent', tick: true, command: true, label: /^Run it/ },
  { seed: 'interview', pane: 'intent', pick: /^Claude's own answer/, label: /^Answer: /, sends: { rpc: 'intent_answer', holds: { words: null } },
    typed: { open: /^Say it in your own words/, words: 'Only for a manager.', label: /^Answer/, sends: { rpc: 'intent_answer', holds: { words: (words) => words.includes('Only for a manager.') } } } },
  { seed: 'brainstorm', pane: 'intent', pick: /^More of this/, label: /^Send what I think/, sends: { rpc: 'brainstorm_react', holds: { words: null } } },
  { seed: 'brainstorm-closer', pane: 'intent', label: /^Yes, this is what I want/, sends: { rpc: 'brainstorm_agree', holds: { round: (at) => at > 0 } } },
  { seed: 'brainstorm-draft', pane: 'intent', label: /^Yes, this is what I want/, sends: { rpc: 'brainstorm_agree', holds: { round: (at) => at > 0 } } },
  { seed: 'brainstorm-draft-answer', pane: 'intent', label: /^Yes, this is what I want/, sends: { rpc: 'brainstorm_agree', holds: { round: (at) => at > 0 } } },
  { seed: 'interview-pictures', pane: 'intent', pick: /^A: hairline/, label: /^Answer: /, sends: { rpc: 'intent_answer', holds: { words: 'A: hairline rail under the title' } } },
  { seed: 'understanding', pane: 'intent', label: /^Yes, build this/, sends: { rpc: 'intent_agree', holds: { statedAt: (at) => at > 0 } },
    typed: { open: /^Change something/, words: 'Only for a manager.' } },
  { seed: 'understanding-answer', pane: 'intent', label: /^Yes, answer this/, sends: { rpc: 'intent_agree', holds: { statedAt: (at) => at > 0 } } },
  { seed: 'answer', pane: 'answer', label: /^Build it/, sends: { rpc: 'answer_build', holds: { version: 1 } },
    typed: { open: /^Ask something else/, words: 'Why this way?', label: /^Send it to Claude/, sends: { rpc: 'answer_decide', holds: { decision: 'send-back', note: 'Why this way?' } } } },
  { seed: 'x-answer-draft', pane: 'answer', label: /^End the task/, sends: { rpc: 'answer_decide', holds: { decision: 'approve', note: null } } },
  { seed: 'built', pane: 'built', label: /^Accept with/, twoPresses: true, sends: { rpc: 'built_decide', holds: { decision: 'approve' } } },
  { seed: 'land-stopped', pane: 'land', pick: /^Let Claude fix it/, label: /^Go on: /, twoPresses: true, sends: { rpc: 'land_fix', holds: {} } },
];

/** The view a task's page shows beside its list: the box under the list that tells the session has a Send of its own. */
export const SHOWN_VIEW = '[data-bb-plugin="visor"] [data-task-page-shows]';
/** The buttons of a task page's pane: the list's lie outside the view beside it, and a stage's inside that view. */
const pressesOf = (pane) => (pane === 'task' ? '[data-bb-plugin="visor"] button:not([data-task-page-shows] *)' : `${SHOWN_VIEW} button`);

/**
 * The control of a TWO_PRESS act on its task's page, whose pane is open: { button }, its option picked first, or
 * { problem } when the pane does not draw it. settle waits until the pick is drawn, given the ms a fixed wait takes.
 */
export async function findPress(page, act, settle = (ms) => page.waitForTimeout(ms)) {
  const presses = page.locator(pressesOf(act.pane)).filter({ visible: true });
  if (act.pick) {
    const option = presses.filter({ hasText: act.pick }).first();
    if (!(await option.count())) return { problem: 'the option to pick is not on the pane' };
    await option.click(); await settle(300);
  }
  const button = presses.filter({ hasText: act.label }).first();
  return (await button.count()) ? { button } : { problem: 'the control is not on the pane' };
}

// The show presses a capture holds, at an action row and in a composer: recording, as the show's start never answers,
// then sending, as the show ends sent and its send (send, the read the press sends it by) never answers.
export const SHOWING = [
  { seed: 'built', pane: 'built', kind: 'tab', file: 'showing', send: 'built_decide', opens: /^Ask for changes/ },
  { seed: 'built', pane: 'task', kind: 'page', file: 'page-showing', send: 'show_send' },
];

/** The list read each page draws from: the loading capture holds it. */
export const PAGE_READ = { overview: 'tasks_all', reviews: 'reviews_list', messages: 'people_list', decisions: 'records_all' };
/** The pages on bb's rail, as surfaces. */
export const PAGES = Object.keys(PAGE_READ);

/** Answers the plugin's list reads in the browser: slow, failed, or empty; quiet: every notification channel off; crunch: a project in crunch mode. A read of the server that fails goes in `failures`. */
export function stub(ctx, how, failures) {
  return ctx.route(RPC(['tasks_all', 'chief_get', 'reviews_list', 'slack_talks', 'people_list', 'records_all', 'notifications_get', 'overview_get']), async (route) => {
    const name = nameOf(route);
    if (name === 'notifications_get') return how === 'quiet' ? route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, result: { on: false } }) }) : route.continue();
    if (how === 'crunch' && name === 'chief_get') {
      const res = await fetchFresh(route, failures); if (!res) return;
      const json = await res.json();
      return route.fulfill({ response: res, json: { ...json, result: { ...json.result, crunch: ['/code/perso/orbit'] } } });
    }
    if (how === 'loading' && name === 'tasks_all') { await new Promise((r) => setTimeout(r, 8000)); return route.continue().catch(() => {}); }
    if (how === 'failed' && name !== 'chief_get') return route.fulfill(REFUSED);
    if (how === 'empty') {
      const res = await fetchFresh(route, failures); if (!res) return;
      const json = await res.json();
      if (name === 'tasks_all') json.result = {};
      else if (Array.isArray(json.result)) json.result = [];
      else if (json.result && typeof json.result === 'object') for (const k of Object.keys(json.result)) if (Array.isArray(json.result[k])) json.result[k] = [];
      return route.fulfill({ response: res, json });
    }
    return route.continue();
  });
}

/**
 * The chief pane's states the seed does not hold, drawn by answering the chief's reads in the browser: 1 and 5 items
 * on the user (the task list holds only those seeds' tasks), the one item whose four ticket keys make the longest keys
 * line, Automatic On, and the row to what the chief
 * decided in the user's place. The light passes add the whole seeded
 * queue and the empty, failed and loading reads. No seeded task is the chief's child, so Automatic On changes only
 * the switch, never the queue.
 */
export const CHIEF_ONE = ['built'];
export const CHIEF_FIVE = ['built', 'heavy-plan', 'question', 'go', 'pulls'];
/** The seed whose task holds four ticket keys: On you draws its keys line at its longest. */
export const CHIEF_KEYED = ['x-long'];
/** The seeds with Gos, two commands and one with words to post: On you draws each on its own sheet. */
export const CHIEF_GOS = ['go', 'go-text', 'mechanic'];
/** The seeds whose open, post, send and merge each wait in On you on a sheet of their own. */
export const CHIEF_ACTS = ['pulls', 'replies', 'message', 'x-merge-ready'];

const askOf = (id, more = {}) => ({
  id, question: 'Does the bay picker task start now, before the label printer?', short: 'Start the bay picker?',
  options: [{ label: 'Start it', effect: 'A session starts on it at once.' }, { label: 'After the printer', effect: 'It starts once the printer work landed.' }],
  whyNow: 'Both tasks change the same screen.', reason: 'the printer waits on Epson.', reversible: true,
  status: 'waiting', choice: null, note: null, why: null, askedAt: Date.now() - 20 * 60_000, answeredAt: null, ...more,
});
/** The chief's own cards, one in each state: On you draws one that waits, and its message draws every one. */
export const CHIEF_ASKS = [
  askOf('waits'),
  askOf('one-way', { reversible: false }),
  askOf('picked', { status: 'answered', choice: 0, note: 'Keep the phone first.', answeredAt: Date.now() - 3600_000 }),
  askOf('worded', { status: 'answered', note: 'Only the phone screen, and tell Marie.', answeredAt: Date.now() - 3600_000 }),
  askOf('closed', { status: 'withdrawn', why: 'You answered it in the chat.' }),
];

/** The chief pane's states, at each width: the light passes add the whole queue and the read states. */
export const chiefStateList = (kind) => [
  { name: 'on-you-count-1', only: CHIEF_ONE },
  { name: 'on-you-count-5', only: CHIEF_FIVE },
  { name: 'on-you-keyed', only: CHIEF_KEYED },
  { name: 'on-you-gos', only: CHIEF_GOS, acts: true },
  { name: 'on-you-acts', only: CHIEF_ACTS, acts: true },
  { name: 'chief-asks', only: [], asks: ['waits'] },
  { name: 'chief-asks-one-way', only: [], asks: ['one-way'] },
  { name: 'automatic-on', automatic: true },
  { name: 'chief-decided', records: true },
  ...(kind.startsWith('light') ? [{ name: 'on-you-all' }, { name: 'state-empty', read: 'empty' }, { name: 'state-failed', read: 'failed' }, { name: 'state-loading', read: 'loading' }] : []),
];

/**
 * Ticks the target of the act sheet On you shows, which sends nothing. Gives back a failure line, or null: the pane must
 * draw the sheet, its press must stay shut until the tick, and the row must stand outside the bar, which covers the text.
 */
async function tickAct(pane, at) {
  const sheet = pane.locator('[data-sheet]');
  if ((await sheet.count()) !== 1) return `on you: ${at}--chief draws ${await sheet.count()} sheets, not one`;
  const shut = sheet.locator('[data-tick-first]');
  if (!(await shut.count())) return `on you: ${at}--chief opens its press before the tick`;
  if (!(await sheet.locator('[data-sheet-bar] [data-target]').count())) return `on you: ${at}--chief holds the row to tick out of its bar`;
  await sheet.locator('[data-target]').click();
  return (await shut.count()) ? `on you: ${at}--chief keeps its press shut after the tick` : null;
}

/**
 * Every item of the chief pane in turn, and each act among them with its target ticked. A task's question comes before its
 * acts and has nothing to tick. shot(suffix) captures; settle waits for the pane; failures.push takes what is wrong, and is
 * awaited, so that it can picture the page before the next press.
 */
export async function shootActs(page, name, shot, failures, settle = async () => {}) {
  const pane = page.locator('[data-bb-plugin="visor"]');
  const items = Number((await pane.getByText(/^\d+ of \d+$/).first().innerText()).split(' ').at(-1));
  const asked = new Set();
  for (let i = 1; i <= items; i++) {
    await shot(`-${i}`);
    asked.add(await pane.locator('[data-sheet]').first().getAttribute('aria-label'));
    if (await pane.locator('[data-target]').count()) {
      const wrong = await tickAct(pane, `${name} ${i}`);
      if (wrong) await failures.push(wrong);
      await settle();
      await shot(`-${i}-ticked`);
    }
    await pane.locator('button[aria-label="Next"]').first().click(); await settle();
  }
  if (asked.size !== items) await failures.push(`on you: the ${items} items of ${name} draw ${asked.size} questions on the chief pane`);
}

/**
 * The chief's page on its first interview question, reached by Next. shot() captures; settle waits for the page. Gives
 * back a failure line, or null.
 */
export async function shootAnswer(page, shot, settle = async () => {}) {
  const pane = page.locator('[data-bb-plugin="visor"]');
  const items = Number((await pane.getByText(/^\d+ of \d+$/).first().innerText()).split(' ').at(-1));
  for (let i = 0; i < items; i++) {
    if (await pane.locator('[data-sheet] header').filter({ hasText: /Question \d+ of \d+/ }).count()) { await shot(); return null; }
    await pane.locator('button[aria-label="Next"]').first().click(); await settle();
  }
  return 'no capture: on-you-answer--chief: no sheet of the page asks an interview question';
}
function chiefRecords(threads) {
  const record = (id, seed, question, choice, overruled) => ({
    id, at: Date.now() - 3_600_000, threadId: threads[seed], task: seed, keys: [], kind: 'question', question,
    options: [choice, 'The other one'], choice, recommended: true, note: null, reversible: true, by: 'chief', precedent: null,
    reason: 'You chose the same for the email receipt last week.', guess: null, overruled, item: 'question:gallery', source: null,
  });
  return [
    // The report the seed's own task holds as accepted by the chief: the one that can be taken back.
    { ...record('gallery-chief-open', 'x-chief-kept', 'Built v1: The booking email names the bay.', 'Accepted', false), kind: 'built', options: [], item: 'built:1' },
    record('gallery-chief-back', 'go', 'Does the backfill skip bookings older than two years?', 'Skip them', true),
    // A title that starts with its keys, as visor_begin writes it, and too long for one line at phone width.
    { ...record('gallery-chief-keyed', 'x-long', 'Does the account page list partner bookings first?', 'Yes, first', false),
      task: 'SHOP-1042 SHOP-1043 PARTNER-88 OPS-2211 Let a customer who booked through the partner app still see the booking', keys: ['SHOP-1042', 'SHOP-1043', 'PARTNER-88', 'OPS-2211'] },
  ];
}
/**
 * The window's task list holds what tasks_all answers and every task_get that lands, and bb has every page read a task
 * again with task_get when it changes (a Land sheet that opens on another page refreshes its task): so `only`
 * trims both, and a task_get of a thread outside it answers no task. A read of the server that fails goes in `failures`.
 */
export function stubChief(ctx, state, threads, failures) {
  const kept = new Set((state.only ?? []).map((n) => threads[n]));
  // The chief's own card alone: no review and no message stands before it.
  const alone = state.only?.length === 0;
  return ctx.route(RPC(['tasks_all', 'task_get', 'chief_get', 'records_all', 'chief_overrule', ...(alone ? ['reviews_list', 'slack_talks'] : [])]), async (route) => {
    const name = nameOf(route);
    const none = { reviews_list: { reviews: [], problems: [] }, slack_talks: [] }[name];
    if (none) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, result: none }) });
    if (name === 'chief_overrule') return route.fulfill(REFUSED);
    if (name === 'task_get') return state.only && !kept.has(route.request().postDataJSON().threadId) ? route.fulfill(NO_TASK) : route.continue();
    const res = await fetchFresh(route, failures); if (!res) return;
    const json = await res.json();
    if (name === 'tasks_all' && state.only) json.result = Object.fromEntries(Object.entries(json.result).filter(([id]) => kept.has(id)));
    if (name === 'chief_get' && state.asks) json.result = { ...json.result, asks: CHIEF_ASKS.filter((ask) => state.asks.includes(ask.id)) };
    if (name === 'chief_get' && state.automatic) json.result = { ...json.result, automatic: true };
    if (name === 'records_all' && state.records) json.result = [...chiefRecords(threads), ...json.result];
    return route.fulfill({ response: res, json });
  });
}

const SHOP = 'acme/shop/';
/** The reviews opened from the Reviews page, by address (fixtures.mjs): what its sheet must say, and for one to send, a verb the tick opens. */
export const REVIEW_SHEETS = {
  [`${SHOP}301`]: { name: 'review-to-fix', says: ['Ask Marie to fix one thing', 'Must change', 'What Marie reads first', 'What Claude read'], press: 'Send the review' },
  [`${SHOP}302`]: { name: 'review-to-approve', says: ['Approve this pull request of Marie?'], press: 'Approve it' },
  [`${SHOP}303`]: { name: 'review-stopped', says: ['Let Claude read it again'] },
  [`${SHOP}304`]: { name: 'review-not-read', says: ['What it is about', 'Let Claude read it'] },
  [`${SHOP}315`]: { name: 'review-reading', says: ['Nothing here needs you'] },
  [`${SHOP}317`]: { name: 'review-asks', says: ['Answer Claude in its chat'] },
  [`${SHOP}312`]: { name: 'review-sent', says: ['What Marie got', 'See it on GitHub'] },
};
/**
 * A review's sheet: what it says, and for one to send its press, shut until the pull request is ticked and again once a
 * comment is left out. shot(suffix) captures. Gives back what is wrong.
 */
export async function shootReview(page, { says, press }, shot, settle = async () => {}) {
  const sheet = page.locator('[data-bb-plugin="visor"] [data-sheet]:visible');
  const wrong = [];
  await sheet.first().waitFor({ timeout: 5000 }).catch(() => {});
  for (const words of says) if (!(await sheet.getByText(words).count())) wrong.push(`the sheet does not say "${words}"`);
  await shot('');
  if (!press) return wrong;
  const act = sheet.getByRole('button', { name: press, exact: true });
  if (await act.count()) wrong.push('its press is open before the tick');
  await sheet.locator('[data-target]').click(); await settle();
  if ((await act.count()) !== 1) wrong.push('its press stays shut after the tick');
  await shot('-ticked');
  const leave = sheet.getByRole('button', { name: /^Leave out the comment/ });
  if (!(await leave.count())) return wrong;
  await leave.first().click(); await settle();
  if (await act.count()) wrong.push('a comment left out keeps the tick');
  if (!(await sheet.getByText('Approve instead').count())) wrong.push('with no comment that must change, it offers no approval');
  await shot('-left-out');
  return wrong;
}

/** The pages behind a page, by their address under it, and the name each is captured under. */
export const PAGE_PARTS = {
  overview: { since: 'since', week: 'week' },
  // The answers, of every kind and of one, which a desk shows beside the sheet.
  decisions: { record: 'record', 'record/work': 'record-work' },
};
/** The chief's answers on the Decisions page: one that can be taken back, and one that was. */
export const CHIEF_ANSWERS = 'record/chief';

/** Presses Take it back on the Decisions page, which the stub refuses. shot(suffix) captures; settle waits for the page. Gives back a failure line, or null. */
export async function shootTakeBack(page, shot, settle = async () => {}) {
  await shot('');
  const back = page.locator('[data-bb-plugin="visor"] [data-answer] button').filter({ hasText: /^Take it back/ });
  if ((await back.count()) === 0) return 'take it back: no answer of the chief offers it on the Decisions page';
  const refused = page.waitForResponse(/rpc\/chief_overrule/).catch(() => null);
  await back.first().click(); await refused; await settle();
  await shot('-failed');
  return null;
}

/**
 * The seeded tasks with a history: the store stamps each seed's first phase as the fixture host writes it, so every
 * tape would start now. Each task gets a start from 2 to 40 hours back, by its place in the list, then its time on the
 * user, on others and building, ending on its own phase. A read of the server that fails goes in `failures`.
 */
export function withPhases(ctx, failures) {
  const H = 3600_000;
  return ctx.route(RPC(['tasks_all']), async (route) => {
    const res = await fetchFresh(route, failures); if (!res) return;
    const json = await res.json();
    const now = Date.now();
    Object.values(json.result).forEach((task, i) => {
      const start = now - (2 + ((i * 7) % 39)) * H;
      const at = (share) => Math.round(start + share * (now - start));
      const last = task.phases?.at(-1) ?? { phase: 'building' };
      task.phases = [
        { phase: 'building', at: start },
        { phase: 'user', at: at(0.3) },
        { phase: 'building', at: at(0.45) },
        ...(i % 3 === 0 ? [{ phase: 'building', at: at(0.6), on: 'others' }] : []),
        { ...last, at: at(0.8) },
      ];
    });
    return route.fulfill({ response: res, json });
  });
}

/** Marks one task alone urgent, so it is the first of those that wait: the Overview shows its ask. */
export function withFirst(ctx, threadId, failures) {
  return ctx.route(RPC(['ranks_all']), async (route) => {
    const res = await fetchFresh(route, failures); if (!res) return;
    const json = await res.json();
    json.result = json.result.map((each) => ({ ...each, level: each.threadId === threadId ? 'urgent' : 'normal' }));
    return route.fulfill({ response: res, json });
  });
}

/** The plugin sent the session of `threadId` on with the move `text` already: a rest on it is the second. */
export function withSent(ctx, threadId, text, failures) {
  return ctx.route(RPC(['chief_get']), async (route) => {
    const res = await fetchFresh(route, failures); if (!res) return;
    const json = await res.json();
    json.result = { ...json.result, sent: { ...json.result.sent, [threadId]: text } };
    return route.fulfill({ response: res, json });
  });
}

/**
 * Who has each open item, under Automatic: `children` are the chief's, `working` have a session at work, and `handed` says
 * by thread which item was handed over, and whether the chief (or the part's lead) was told of it. An item that no
 * hand-over names is the user's, or waits for the part's lead, and so is one in `brought`. The closed threads are left out, so every row shows.
 */
export async function withHands(ctx, { chief, children = [], working = [], handed, brought = [] }, failures) {
  await ctx.route('**/sidebar', async (route) => {
    const res = await route.fetch();
    const json = await res.json();
    json.archived = [];
    json.threads = json.threads.map((thread) => ({
      ...thread,
      ...(children.includes(thread.id) ? { parentThreadId: chief } : {}),
      ...(working.includes(thread.id) ? { status: 'active', runtimeStatus: 'active' } : {}),
    }));
    return route.fulfill({ response: res, json });
  });
  return ctx.route(RPC(['chief_get']), async (route) => {
    const res = await fetchFresh(route, failures); if (!res) return;
    const json = await res.json();
    json.result = { ...json.result, automatic: true, handed, brought };
    return route.fulfill({ response: res, json });
  });
}

/** The task of `threadId` with `change` over its record, as every read of it answers. */
export function withTask(ctx, threadId, change, failures) {
  return ctx.route(RPC(['tasks_all', 'task_get']), async (route) => {
    const one = nameOf(route) === 'task_get';
    if (one && route.request().postDataJSON().threadId !== threadId) return route.fallback();
    const res = await fetchFresh(route, failures); if (!res) return;
    const json = await res.json();
    if (one) json.result = change(json.result); else json.result[threadId] = change(json.result[threadId]);
    return route.fulfill({ response: res, json });
  });
}

/** A card of bb's own waits in `threadId`: bb's sidebar says so, and its kit answers with the card. */
export function withCard(ctx, threadId, payload) {
  return ctx.route('**/sidebar', async (route) => {
    const res = await route.fetch();
    const json = await res.json();
    json.threads = json.threads.map((thread) => (thread.id === threadId ? { ...thread, hasPendingInteraction: true } : thread));
    json.cards = { [threadId]: [{ id: 'int_1', threadId, status: 'pending', createdAt: Date.now() - 4 * 60_000, payload }] };
    return route.fulfill({ response: res, json });
  });
}

/** Leaves the tasks of `threads` alone, each as `change` makes it, with no review and no message, so what they ask is all that waits. A read of the server that fails goes in `failures`. */
export function withOnly(ctx, threads, failures, change = (_threadId, task) => task) {
  return ctx.route(RPC(['tasks_all', 'reviews_list', 'slack_talks']), async (route) => {
    const none = { reviews_list: { reviews: [], problems: [] }, slack_talks: [] }[nameOf(route)];
    if (none) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: none }) });
    const res = await fetchFresh(route, failures); if (!res) return;
    const json = await res.json();
    json.result = Object.fromEntries(Object.entries(json.result).filter(([threadId]) => threads.includes(threadId)).map(([threadId, task]) => [threadId, change(threadId, task)]));
    return route.fulfill({ response: res, json });
  });
}

/** Answers the pages' reads with the fixtures, an opened conversation's mark as seen and a message sent, which reaches no Slack: every review state, many conversations, a long people list, the workspace a search reads, every record kind and a busy day's faults and usage. */
export function withFixtures(ctx, threads) {
  const ids = Object.values(threads);
  const fixtures = { reviews_list: () => reviewsFixture(ids), people_list: peopleFixture, slack_people: workspaceFixture, slack_task_conversation: taskTalkFixture, slack_talks: () => talksFixture(ids), slack_conversation: (input) => talkFixture(ids, input.channel), slack_seen: () => ({}), slack_write: () => ({ to: 'Alex Tran' }), slack_thread: threadFixture, records_all: () => recordsFixture(ids, threads['heavy-plan']), overview_get: () => overviewFixture(ids), visit_left: () => Date.now() - 5 * 3600_000, token_uses: (input) => usesFixture(threads, input) };
  return ctx.route(RPC(Object.keys(fixtures)), (route) => {
    const result = fixtures[nameOf(route)](route.request().postDataJSON());
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result }) });
  });
}
