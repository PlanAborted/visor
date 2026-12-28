// The walks of the task list, a task's menu, the dates that set a task aside, the Overview with the pages behind it, and
// what a notification opens.
const OVERVIEW = '/plugins/visor/overview';
const REGION = '[data-bb-plugin="visor"]';
/** Files and folders of the visor plugin, from the repo's root. */
const inPlugin = (...paths) => paths.map((path) => `bb-plugin-visor/${path}`);
const MENU = 'What you can do with this task';
const LATER_MS = 5 * 24 * 60 * 60 * 1000;
/** From this hour on, an hour later is tomorrow, which the page says by its day. */
const LAST_HOUR = 23;
/** The most a step before a press may take: a walk on a busy laptop draws a menu in under a second. */
const STEP_MS = 10_000;
/** The most an answer before a press may take: 1.2 to 5.4 s beside other walks (2026-12-27). How soon it is taken, the walk of the asks judges. */
const ANSWER_MS = 30_000;
/** The most until a page says that bb gives no answer: 32 s in view (app/outage.ts), with room. */
const NO_ANSWER_MS = 60_000;
/** The most until a press asks bb: half a second of a double press, and under the 5 s in which the page asks by itself. */
const ASKS_MS = 2000;
/** A finger held on a row, in ms: past the 500 of useLongPress. */
const HOLD_MS = 700;
const visible = (locator) => locator.filter({ visible: true }).first();
const item = (name) => (page) => page.getByRole('menuitem', { name, exact: true });
const anHourOn = () => (new Date().getHours() < LAST_HOUR ? /until \d\d:\d\d/i : /until \w{3} \d/i);

/** The page around a task, where its facts and what ends it stand at every width. */
const aboutOf = (thread, on) => `/plugins/visor/task/${thread(on)}/about`;

/** What walks of a task's menu share: the task as it began, with no date and no rank, and its menu open. */
function menuOf({ press, rpc, thread, fresh, hold, phone, hit }, on) {
  const threadId = thread(on);
  const free = async (page) => {
    page.setDefaultTimeout(STEP_MS);
    await fresh(on);
    await rpc('defer_clear', { threadId });
    await rpc('priority_set', { threadId, level: 'normal' });
  };
  const show = async (page) => {
    await hit(visible(page.getByRole('button', { name: MENU })));
    await page.getByRole('menu').waitFor();
  };
  const open = async (page) => { await free(page); await show(page); };
  const later = async (page) => {
    await open(page);
    // The page can still hold the date a walk before this one set, until its read of the dates lands.
    await visible(item('For later')(page)).waitFor({ timeout: ANSWER_MS });
    await hit(visible(item('For later')(page)));
    await page.getByRole('menuitem', { name: 'Never mind', disabled: false }).first().waitFor();
  };
  /** A press of the menu: a phone also says at its foot what the act did, which the page around the task keeps. */
  const act = (name, before, thing, { said = null, ...ends }) => {
    // The page draws the sample as it began a moment after it was set.
    const steps = async (page) => { await before(page); await visible(typeof thing === 'function' ? thing(page) : page.getByRole('button', { name: thing })).waitFor(); };
    return hold(on, () => press({ name, on: aboutOf(thread, on), steps, press: thing }, { reload: { shows: ends.shows, gone: ends.gone }, ...ends, shows: [...(ends.shows ?? []), ...(phone && said ? [said] : [])] }));
  };
  return { threadId, free, show, open, later, act };
}

/** A task's page, whatever the task: which one waits first turns on what other walks press meanwhile. */
const TASK_PAGE = /^\/plugins\/visor\/task\/thr_\w+$/;
/** What bb's sidebar reads its threads from. */
const THREADS = (url) => ['/api/v1/threads', '/api/v1/sidebar-bootstrap'].includes(url.pathname);
/** A read of bb with only these threads left in it, wherever it lists them. */
const only = (said, ids) => {
  if (Array.isArray(said)) return said.filter((each) => !String(each?.id).startsWith('thr_') || ids.includes(each.id)).map((each) => only(each, ids));
  return said && typeof said === 'object' ? Object.fromEntries(Object.entries(said).map(([name, each]) => [name, only(each, ids)])) : said;
};
/** The Overview's own address, not a page behind it. */
const HOME = /^\/plugins\/visor\/overview$/;
const json = (body, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
const answers = (value) => json({ ok: true, result: value });

/**
 * Plays what a practice bb cannot hold beside its samples: when the user left, an account's usage, and a day on which
 * only `keep` stands. The page reads each from bb, so it is changed on its way there.
 */
async function played(page, { left = null, used = null, keep = null }) {
  page.setDefaultTimeout(STEP_MS);
  const rpc = (name) => (url) => url.pathname.endsWith(`/plugins/visor/rpc/${name}`);
  const changed = async (route, change) => {
    try {
      const response = await route.fetch();
      await route.fulfill({ response, json: change(await response.json()) });
    } catch {
      // bb cut the connection, or the page is gone: the page reads again as after any read that got no answer.
      await route.abort().catch(() => {});
    }
  };
  if (left !== null) await page.route(rpc('visit_left'), (route) => route.fulfill(answers(left)));
  if (used !== null) {
    const window = { label: 'Week', usedPercent: used, resetsAt: Date.now() + LATER_MS, lengthMs: 7 * 24 * 60 * 60 * 1000, model: null };
    const account = { id: 'walk', provider: 'claude-code', name: 'Walk', plan: 'max', state: 'ok', why: null, readAt: Date.now(), windows: [window], serves: true, active: true, refused: null, extra: false };
    await page.route(rpc('overview_get'), (route) => changed(route, (said) => ({ ...said, result: { ...said.result, usage: { ok: true, value: { accounts: [account], failed: [] } } } })));
  }
  if (keep !== null) {
    await page.route(rpc('tasks_all'), (route) => changed(route, (said) => ({ ...said, result: Object.fromEntries(Object.entries(said.result).filter(([id]) => keep.includes(id))) })));
    await page.route(THREADS, (route) => changed(route, (said) => only(said, keep)));
    // The walk of the chief's pane, beside this one, puts questions of the chief's in the same list.
    await page.route(rpc('chief_get'), (route) => changed(route, (said) => ({ ...said, result: { ...said.result, asks: [] } })));
  }
  await page.reload();
}

/** The page beside bb's sidebar, which draws the list with presses of the same names. */
const ON_PAGE = `${REGION}:not([data-sidebar="sidebar"] *)`;
const REFUSED = 'The walk made this fail';
const readAgain = (page) => page.locator(ON_PAGE).getByRole('button', { name: 'Read again' });
/** A read of the plugin, by its name. */
const readOf = (name) => (url) => url.pathname.endsWith(`/plugins/visor/rpc/${name}`);
/** What a read answers, changed on its way to the page, for as long as the page is open, or until `over`. */
const answered = (page, reads, change, over = async () => false) => page.route(reads, async (route) => {
  if (await over()) return route.continue();
  try {
    const response = await route.fetch();
    const said = await response.json();
    await route.fulfill({ response, json: { ...said, result: change(said.result) } });
  } catch { await route.abort().catch(() => {}); }
});
/** The page as it stands where each of these reads failed, or answered `change` of its result; each works again from the press on, as one another task's change asks for before it would take the press away. meanwhile: what happens once the page is drawn, to have it read. of: the one thread whose read fails, as walks beside this one change other tasks. */
async function unread(page, again, fails, meanwhile, of) {
  page.setDefaultTimeout(STEP_MS);
  await page.addInitScript(() => addEventListener('pointerdown', () => { window.walkPressed = true; }, true));
  let over = false;
  const pressed = async () => (over ||= await page.evaluate(() => window.walkPressed === true).catch(() => false));
  for (const [name, change] of Object.entries(fails)) {
    if (change) await answered(page, readOf(name), change, pressed);
    else await page.route(readOf(name), async (route) => ((of && route.request().postDataJSON().threadId !== of) || (await pressed()) ? route.continue() : route.fulfill(json({ ok: false, error: { message: REFUSED } }, 500))));
  }
  await page.reload();
  await meanwhile?.(page);
  await visible(again(page)).waitFor();
}

export const screens = {
  'reads-again': {
    reaches: inPlugin('app/OverviewPage.tsx', 'app/Week.tsx', 'app/TaskFacts.tsx', 'app/TaskList.tsx', 'app/StatusLine.tsx', 'app/frame.tsx'),
    async walk(tools) {
      const { press, phone, rpc, thread, hold, fresh, settled, hit, inTime } = tools;
      const SINCE = `${OVERVIEW}/since`;
      const WEEK = `${OVERVIEW}/week`;
      const left = Date.now() - 3 * 60 * 60 * 1000;
      const lacks = (part) => (said) => ({ ...said, [part]: { ok: false, why: REFUSED } });
      /** One read that failed is said on the page, and a press reads it again. */
      const again = (name, on, fails, { before = async () => {}, meanwhile = null, of = null, thing = readAgain, gone = REFUSED, ...ends } = {}) =>
        press({ name: `read ${name} again`, on, steps: async (page) => { await before(page); await unread(page, thing, fails, meanwhile, of); }, press: thing }, { act: null, gone, ...ends });
      // The read of every task took 2.4 to 3.5 s in this bb of over a hundred, on a laptop with other walks, and what the Overview reads as long (2026-12-27).
      const slow = { within: STEP_MS };
      await again('every task, never read', OVERVIEW, { tasks_all: null }, slow);
      // bb answers nothing from the start: after 32 s in view the page says so, asks again by itself every 5 s, and at a press.
      await inTime('read the tasks again, never answered', async () => {
        const page = await tools.open(OVERVIEW);
        const faults = [];
        let asked = 0;
        const reads = readOf('tasks_all');
        try {
          await page.route(reads, (route) => { asked += 1; return route.abort(); });
          await page.reload();
          const thing = visible(readAgain(page));
          await thing.waitFor({ timeout: NO_ANSWER_MS });
          // Pressed just after it asked by itself, so what it asks next is the press's.
          await page.waitForRequest((request) => reads(new URL(request.url())), { timeout: STEP_MS });
          const before = asked;
          await hit(thing);
          await page.waitForRequest((request) => reads(new URL(request.url())), { timeout: ASKS_MS }).catch(() => faults.push(`the press asked nothing: ${asked - before} reads`));
          await page.unroute(reads);
          await thing.waitFor({ state: 'hidden', timeout: STEP_MS });
        } catch (cause) { faults.push(cause.message.split('\n')[0]); }
        await page.close();
        tools.record({ kind: 'press', name: 'read the tasks again, never answered', on: OVERVIEW, faults });
      });
      await again('what the chief decided', SINCE, { records_all: null });
      await again('the tasks that ended', SINCE, { overview_get: lacks('done') }, { before: (page) => played(page, { left }), ...slow });
      await again('the usage', WEEK, { overview_get: lacks('usage') }, slow);
      await again('the tasks of the week', WEEK, { overview_get: lacks('done') }, slow);
      await again('the week', WEEK, { overview_get: null }, slow);
      await again('the priority', aboutOf(thread, 'day-tips'), { ranks_all: null }, { thing: (page) => page.getByRole('button', { name: /priority is not read/ }), gone: 'Priority not read' });
      if (!phone) {
        const inList = (page) => page.locator('[data-sidebar="sidebar"]').getByRole('button', { name: 'Read again' });
        await again('every task in the list', OVERVIEW, { tasks_all: null }, { thing: inList, sidebar: true, ...slow });
        // A closed task is read on its own, as the read of every task holds the open ones.
        await again('a closed task', OVERVIEW, { task_get: null }, { thing: (page) => page.locator('[data-sidebar="sidebar"] [role="alert"]').filter({ hasText: /closed task/ }).getByRole('button', { name: 'Read again' }), gone: /closed tasks? did not load/, sidebar: true });
        // The page of an open task reads it anew: the list keeps what it read before, and names the task.
        const named = (page) => page.locator('[data-sidebar="sidebar"] [role="alert"]').filter({ hasText: 'Add tips at checkout was not read again' }).getByRole('button', { name: 'Read again' });
        await again('an open task in the list', aboutOf(thread, 'day-tips'), { task_get: null }, { of: thread('day-tips'), thing: named, gone: 'was not read again', sidebar: true });
      }
      // The practice bb's chief says no status line of its own, so its last answer is one here.
      const chat = `/threads/${(await rpc('chief_get', null)).threadId}`;
      const says = (line) => async (page) => {
        page.setDefaultTimeout(STEP_MS);
        // A long chat reads its older messages as a page of its own, which keeps its words: a second card there would stand above the screen.
        await page.route((url) => url.pathname === `/api/v1${chat}/timeline` && !url.searchParams.has('beforeAnchorId'), async (route) => {
          try {
            const response = await route.fetch();
            const said = await response.json();
            const last = said.rows.findLast((row) => row.role === 'assistant');
            await route.fulfill({ response, json: { ...said, rows: said.rows.map((row) => (row === last ? { ...row, text: line } : row)) } });
          } catch { await route.abort().catch(() => {}); }
        });
      };
      const task = `::task{id="${thread('day-merged')}"}`;
      // The read of every task holds this one too, and would take the failure away before the press.
      await again("a status line's task", chat, { task_get: null, tasks_all: null }, { before: says(task), ...slow });
      await again("a status line's date", chat, { deferrals_all: null }, { before: says(task) });
      await again('what waits, in a message', chat, { tasks_all: null }, { before: says('::on-you'), ...slow });
      const beside = `::on-you\n\n::task{id="${thread('day-tips')}"}`;
      // The read of every task holds it: it is read on its own once its record changes.
      const changes = async (page) => {
        await settled(page);
        await visible(page.locator(ON_PAGE).getByText(/waits? on you\. First:/)).waitFor({ timeout: ANSWER_MS });
        await fresh('day-tips');
      };
      const named = (page) => page.locator(`${ON_PAGE} [role="alert"]`).filter({ hasText: 'Add tips at checkout was not read again' }).getByRole('button', { name: 'Read again' });
      await hold('day-tips', () => again('an open task beside what waits', chat, { task_get: null }, { of: thread('day-tips'), before: says(beside), meanwhile: changes, thing: named, gone: 'was not read again' }));
    },
  },
  'beside-tasks': {
    reaches: inPlugin('app/BesideSheet.tsx', 'app/WaitsOnYou.tsx', 'app/TaskList.tsx', 'app/ListTab.tsx', 'read/beside.ts', 'read/swarm.ts'),
    async walk({ press, phone, thread, task, hold, fresh, settled }) {
      // No Slack is linked here, and no sample leads a swarm: what the page reads of them is played.
      const CHANNEL = 'C0WALK';
      const MESSAGES = `/plugins/visor/messages/${CHANNEL}`;
      const at = Date.now() - 60 * 60 * 1000;
      const last = { author: 'Julia', text: 'Can you look at the tips?', mine: false, ts: '1790000000.000100' };
      const talk = { channel: CHANNEL, kind: 'im', people: ['Julia'], tasks: [], last, at, waits: true };
      const wrote = (keep = null) => async (page) => {
        await answered(page, readOf('slack_on'), () => true);
        await answered(page, readOf('slack_talks'), () => [talk]);
        await played(page, { keep });
        await settled(page);
      };
      const list = (page) => (phone ? page.locator('[data-list-flat]') : page.locator('[data-list-live], [data-dock]'));
      const row = (name) => (page) => list(page).locator('[data-task-row]').filter({ hasText: name }).getByRole('button');
      await press({ name: 'open a message that waits, in the list', on: OVERVIEW, steps: wrote(), press: row('Julia') }, { act: null, at: MESSAGES });
      await press({ name: 'open a message that waits, on its sheet', on: OVERVIEW, steps: wrote([]), press: (page) => page.locator(ON_PAGE).getByRole('button', { name: 'Open it and answer' }) }, { act: null, at: MESSAGES });

      const tips = thread('day-tips');
      const changed = (more) => async (page) => {
        await answered(page, readOf('tasks_all'), (tasks) => ({ ...tasks, [tips]: { ...tasks[tips], ...more } }));
        await page.route(readOf('task_get'), async (route) => {
          try {
            const response = await route.fetch();
            const said = await response.json();
            await route.fulfill({ response, json: route.request().postData()?.includes(tips) ? { ...said, result: { ...said.result, ...more } } : said });
          } catch { await route.abort().catch(() => {}); }
        });
        page.setDefaultTimeout(STEP_MS);
        await page.reload();
        await settled(page);
      };
      const swarm = { branch: 'swarm/walk', split: [{ name: 'Tip choices', builds: 'The choices of a tip.', repo: null, owns: ['src/tips'], needs: [] }], threads: {}, startedAt: at, landed: [], work: false, failedRuns: [] };
      await press({ name: 'open a part that did not start', on: OVERVIEW, steps: changed({ swarm }), press: row('Tip choices') }, { act: null, at: `/plugins/visor/task/${tips}` });
      const about = aboutOf(thread, 'day-tips');
      const slack = [{ thread: `${CHANNEL}:1790000000.000100`, kind: 'im', people: ['Julia'], authors: [], text: 'Can you look at the tips?', at, last, dropped: null }];
      await press({ name: "open a task's conversation", on: about, steps: changed({ slack }), press: 'Julia' }, { act: null, at: MESSAGES, back: { at: about } });
      const replaced = { answer: task('the answer is agreed').answer, intent: 'Where tips belong', done: [] };
      await press({ name: "read the research's answer", on: about, steps: changed({ replaced }), press: "Read the research's answer" }, { act: null, shows: 'The research before this change', reload: {}, back: { at: about } });

      // An ask that was answered stays on its sheet until the user goes on.
      const on = 'ask: one question';
      const decided = async (page) => {
        await fresh(on);
        await played(page, { keep: [thread(on)] });
        await settled(page);
        await visible(page.locator(ON_PAGE).getByText('It goes.')).click();
        await visible(page.locator(ON_PAGE).getByRole('button', { name: /^Answer/ })).click();
        await visible(page.locator('button[data-next]')).waitFor({ timeout: ANSWER_MS });
      };
      await hold(on, async () => {
        await press({ name: 'go on from what was answered', on: OVERVIEW, steps: decided, press: (page) => page.locator('button[data-next]') }, { act: null, gone: 'Which rate holds on a refund?' });
      });
      await press({ name: 'go on once nothing else waits', on, steps: decided, press: (page) => page.locator('button[data-next]') }, { act: null, at: OVERVIEW, gone: 'Which rate holds on a refund?', reload: {}, back: { at: new RegExp(thread(on)) } });

      if (phone) return;
      const chief = async (page) => { page.setDefaultTimeout(STEP_MS); await page.getByRole('link', { name: 'Chief', exact: true }).click(); await page.waitForURL(/\/threads\/thr_\w+$/); await settled(page); await visible(page.locator(ON_PAGE).getByRole('button', { name: 'Next', exact: true })).waitFor(); };
      await press({ name: "step to the next ask on the chief's page", on: OVERVIEW, steps: chief, press: (page) => page.locator(ON_PAGE).getByRole('button', { name: 'Next', exact: true }) }, { act: null, shows: /^2 of \d/m, reload: {} });
    },
  },
  'task-menu': {
    reaches: inPlugin('app/TaskMenu.tsx', 'app/TaskFacts.tsx', 'domains/ranks/'),
    async walk(tools) {
      const { rpc } = tools;
      const { threadId, free, show, open, act } = menuOf(tools, 'the next step is in doing, the session rests');
      await act('mark urgent', async (page) => { await open(page); await visible(item('Mark urgent')(page)).waitFor(); }, item('Mark urgent'), { act: 'priority_set', shows: [/^Urgent$/m], said: 'Marked urgent' });
      await act('not urgent any more', async (page) => { await free(page); await rpc('priority_set', { threadId, level: 'urgent' }); await show(page); await visible(item('Not urgent any more')(page)).waitFor(); }, item('Not urgent any more'), { act: 'priority_set', gone: [/^Urgent$/m], said: 'Not urgent any more' });
      // The second press of a double one reaches nothing under the menu, and what the act says leaves the three dots alive.
      const twiceUrgent = async (page) => {
        await open(page);
        await visible(item('Mark urgent')(page)).dblclick();
        await page.getByRole('menu').waitFor({ state: 'detached' });
        if (tools.phone) await page.getByRole('status').filter({ hasText: 'Marked urgent' }).waitFor();
      };
      const on = 'the next step is in doing, the session rests';
      await act('open the menu after a double press', twiceUrgent, (page) => page.getByRole('button', { name: MENU }), { act: null, at: aboutOf(tools.thread, on), shows: ['Not urgent any more'], reload: {}, back: {} });
      await act('pause claude', open, item('Pause Claude'), { act: 'task_hold', shows: [/Paused/i], said: 'Claude is paused' });
      const held = menuOf(tools, 'held by the user');
      await held.act('let claude go on', async (page) => { await held.free(page); await held.show(page); }, item('Let Claude go on'), { act: null, gone: [/Paused/i], within: STEP_MS });
      const over = menuOf(tools, 'every step done, no report');
      await over.act('end the task', async (page) => { await over.open(page); await page.waitForTimeout(2000); }, item('End the task'), { act: 'task_close', shows: ['This task is closed.'], said: 'The task is ended', within: STEP_MS });
    },
  },
  'task-later': {
    reaches: inPlugin('app/TaskMenu.tsx', 'app/TaskEnds.tsx', 'app/DeferDialog.tsx', 'app/defer-dates.ts', 'app/deferrals.ts', 'domains/deferrals/'),
    async walk(tools) {
      const { rpc, hold } = tools;
      const { threadId, free, show, open, later, act } = menuOf(tools, 'the next step is to start');
      // A double press on For later opens its choices, and takes none of them.
      await act('for later pressed twice', async (page) => { await open(page); await visible(item('For later')(page)).dblclick(); await page.waitForTimeout(STEP_MS / 10); }, item('Never mind'), { act: null, gone: ['Never mind', 'Bring it back'] });
      const back = 'Bring it back';
      const dialog = (page) => page.getByRole('dialog', { name: 'Defer until' });
      const picks = async (page) => { await later(page); await tools.hit(visible(item('On a day I pick')(page))); await dialog(page).waitFor(); };
      await act('put off an hour', later, item('In an hour'), { act: 'defer_set', shows: [anHourOn(), back], said: 'Put off until' });
      await act('put off to monday', later, item('Monday'), { act: 'defer_set', shows: [/Until Mon \d/, back], said: 'Put off until Mon' });
      await act('put off until my word', later, item('When I say so'), { act: 'task_defer', shows: ['Until you bring it back', back], said: 'Put off until you bring it back' });
      await act('never mind', later, item('Never mind'), { act: null, gone: ['Never mind'] });
      if (tools.phone) {
        await hold('the next step is to start', async () => {
          const page = await tools.open(aboutOf(tools.thread, 'the next step is to start'));
          const faults = [];
          try {
            await open(page);
            // The menu stands at the foot: a tap near the top is on the page behind it.
            await page.touchscreen.tap(195, 120);
            await page.getByRole('menu').waitFor({ state: 'detached', timeout: STEP_MS });
          } catch (cause) { faults.push(cause.message.split('\n')[0]); }
          await page.close();
          tools.record({ kind: 'press', name: 'shut the menu by a tap beside it', on: 'the next step is to start', faults });
        });
      }
      const twiceDay = async (page) => { await later(page); await visible(item('On a day I pick')(page)).dblclick(); await page.waitForTimeout(STEP_MS / 10); };
      await act('ask for a day, pressed twice', twiceDay, (page) => dialog(page).getByRole('button', { name: 'Cancel' }), { act: null, gone: ['Defer until'] });
      await act('ask for a day', later, item('On a day I pick'), { act: null, shows: ['Defer until'], gone: ['Never mind'], reload: {} });
      await act('put off to the day picked', picks, (page) => dialog(page).getByRole('button', { name: 'Defer', exact: true }), { act: 'defer_set', shows: [/Until \w{3} \d/, back], said: 'Put off until' });
      await act('leave the day', picks, (page) => dialog(page).getByRole('button', { name: 'Cancel' }), { act: null, gone: ['Defer until'] });
      await hold('the next step is to start', async () => {
        const page = await tools.open(aboutOf(tools.thread, 'the next step is to start'));
        const faults = [];
        try {
          await picks(page);
          // A press outside the dialog shuts it only after its first moment, as it can be the second one of a double press.
          await page.waitForTimeout(STEP_MS / 10);
          await page.mouse.click(5, 5);
          await dialog(page).waitFor({ state: 'detached' });
        } catch (cause) { faults.push(cause.message.split('\n')[0]); }
        await page.close();
        tools.record({ kind: 'press', name: 'leave the day by a press outside it', on: 'the next step is to start', faults });
      });
      const aside = async (page) => { await free(page); await rpc('defer_set', { threadId, until: Date.now() + LATER_MS }); await visible(page.getByRole('button', { name: back })).waitFor(); };
      await act('bring back from a date', aside, back, { act: 'defer_clear', gone: [back] });
      await act('bring back from the menu', async (page) => { await aside(page); await show(page); }, item(back), { act: 'defer_clear', gone: [/Until \w{3} \d/], said: 'It is back' });
      const word = menuOf(tools, 'deferred');
      await word.act('bring back on my word', word.free, back, { act: null, gone: [back], within: STEP_MS });
    },
  },
  'task-list': {
    reaches: inPlugin('app/TaskList.tsx', 'app/entries.ts', 'app/ui/Dock.tsx', 'app/ui/TaskRow.tsx', 'app/ui/useLongPress.ts', 'read/sidebar.ts', 'read/queue.ts'),
    async walk({ press, phone, thread, rpc, hold, fresh, hit }) {
      // A desk has the list in bb's sidebar, and a phone's Overview draws it on the page: there the sidebar is shut.
      const sidebar = !phone;
      const listed = (page) => (phone ? page.locator('[data-list-flat]') : page.locator('[data-list-live], [data-dock]'));
      const rows = (page, name) => listed(page).locator('[data-task-row]').filter({ hasText: name });
      const row = (name) => (page) => rows(page, name).getByRole('link');
      const group = (name) => (page) => listed(page).locator('section').filter({ has: page.getByRole('heading', { name }) }).getByRole('button', { expanded: false });
      const unfold = (name, held) => async (page) => { page.setDefaultTimeout(STEP_MS); const shut = visible(group(name)(page)); if (await shut.count()) await hit(shut); await visible(rows(page, held)).waitFor(); };

      for (const [name, title, on] of [['a task that asks', 'ask: the plan', 'ask: the plan'], ['a task at work', 'Add tips at checkout', 'day-tips'], ['a task that waits', 'Bake queue on the TV', 'day-review']]) {
        await press({ name: `open ${name}`, on: OVERVIEW, press: row(title) }, { act: null, at: `/plugins/visor/task/${thread(on)}` });
      }
      for (const [name, held, on] of [['Done', 'Text the receipt', 'day-merged'], ['For later', 'Gift card as a PDF', 'day-until']]) {
        await press({ name: `open the group ${name}`, on: OVERVIEW, press: group(name) }, { act: null, sidebar, shows: held, back: { at: OVERVIEW } });
        await press({ name: `open a task of ${name}`, on: OVERVIEW, steps: unfold(name, held), press: row(held) }, { act: null, at: `/plugins/visor/task/${thread(on)}` });
      }
      const other = 'a thread with no task, at rest';
      await press({ name: 'open the group Other threads', on: OVERVIEW, press: group('Other threads') }, { act: null, sidebar, shows: other });
      await press({ name: 'open a thread with no task', on: OVERVIEW, steps: unfold('Other threads', other), press: row(other) }, { act: null, at: new RegExp(`/threads/${thread(other)}$`) });
      if (!phone) await press({ name: 'open the chief', on: OVERVIEW, press: (page) => page.getByRole('link', { name: 'Chief', exact: true }) }, { act: null, at: /\/threads\/thr_\w+$/ });

      // A read that fails is said in the list's place, and read again on a press.
      const listAgain = (page) => (phone ? page.locator(ON_PAGE) : page.locator('[data-sidebar="sidebar"]')).getByRole('button', { name: /again/i });
      // The read of the slots goes through the folders of every task, and this bb holds over a hundred: 1.8 to 3 s (2026-12-27).
      for (const [name, read] of [['the deferrals', 'deferrals_all'], ['the slots', 'slot_waits']]) {
        await press({ name: `read ${name} again`, on: OVERVIEW, steps: (page) => unread(page, listAgain, { [read]: null }), press: listAgain }, { act: null, sidebar, shows: 'ask: the plan', gone: REFUSED, within: STEP_MS });
      }

      if (!phone) return;
      // A finger held on a row opens the menu of its task, over the list.
      const on = 'the next step waits for a time';
      const held = async (page) => {
        page.setDefaultTimeout(STEP_MS);
        await fresh(on);
        await rpc('defer_clear', { threadId: thread(on) });
        const thing = visible(row(on)(page));
        await thing.scrollIntoViewIfNeeded();
        const box = await thing.boundingBox();
        const touch = await page.context().newCDPSession(page);
        const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
        await page.waitForTimeout(HOLD_MS);
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await page.getByRole('menu').waitFor();
        await hit(visible(item('For later')(page)));
        await page.getByRole('menuitem', { name: 'In an hour', disabled: false }).first().waitFor();
      };
      await hold(on, () => press({ name: 'put off a row held', on: OVERVIEW, steps: held, press: item('In an hour') }, { act: 'defer_set', shows: ['Put off until'], at: OVERVIEW, reload: { at: OVERVIEW } }));
      await rpc('defer_clear', { threadId: thread(on) });
    },
  },
  'row-menu': {
    reaches: inPlugin('app/TaskList.tsx', 'app/deferrals.ts', 'app/ranks.ts', 'app/holds.ts', 'app/DeferDialog.tsx'),
    async walk({ press, phone, thread, rpc, hold, fresh }) {
      // bb's menu of a thread opens on a right-click: a finger held on a row opens the task's own menu (task-list).
      if (phone) return;
      const on = 'the next step waits on someone, no link';
      const threadId = thread(on);
      const open = (before = async () => {}) => async (page) => {
        page.setDefaultTimeout(STEP_MS);
        await fresh(on);
        await rpc('defer_clear', { threadId });
        await rpc('priority_set', { threadId, level: 'normal' });
        await before(page);
        await visible(page.locator('[data-list-live] [data-task-row], [data-dock] [data-task-row]').filter({ hasText: on })).click({ button: 'right' });
        await page.getByRole('menu').first().waitFor();
      };
      const entry = (name) => (page) => page.getByRole('menuitem', { name });
      // A task paused or set aside stands in the group For later.
      const unfolded = async (page) => {
        const group = page.locator('[data-dock-group="later"] h2 button');
        await group.waitFor();
        // The browser keeps the group that was open last.
        if ((await group.getAttribute('aria-expanded')) === 'false') await group.click();
        await visible(page.locator('[data-dock] [data-task-row]').filter({ hasText: on })).waitFor();
      };
      const defer = async (page) => { await open()(page); await visible(entry(/^Defer/)(page)).click(); await visible(entry(/^Tomorrow/)(page)).waitFor(); };
      const act = (name, steps, thing, ends) => hold(on, () => press({ name, on: `/plugins/visor/task/${threadId}/about`, steps, press: thing }, { act: null, ...ends }));
      await act('defer to tomorrow', defer, entry(/^Tomorrow/), { shows: [/Until \w{3} \d/, 'Bring it back'] });
      await act('defer to next week', defer, entry(/^Next week/), { shows: [/Until Mon \d/, 'Bring it back'] });
      await act('defer to a day', defer, entry(/^Pick a date/), { shows: 'Defer until', reload: {} });
      // The menu says what the row did as it opened, so the row is set aside before.
      const deferred = async (page) => { await rpc('defer_set', { threadId, until: Date.now() + LATER_MS }); await visible(page.getByRole('button', { name: 'Bring it back' })).waitFor(); await unfolded(page); };
      await act('undefer', open(deferred), entry(/^Undefer/), { gone: 'Bring it back' });
      await act('priority urgent', open(), entry(/Priority: Urgent/), { shows: /^Urgent$/m });
      await act('hold', open(), entry(/^Hold/), { shows: /Paused/i });
      await act('resume', open(async (page) => { await rpc('task_hold', { threadId }); await visible(page.locator(ON_PAGE).getByText(/Paused/i)).waitFor(); await unfolded(page); }), entry(/^Resume/), { gone: /Paused/i, within: STEP_MS });
      await rpc('defer_clear', { threadId });
    },
  },
  overview: {
    reaches: inPlugin('app/OverviewPage.tsx', 'app/WaitsOnYou.tsx', 'app/Week.tsx', 'app/visit.ts', 'app/ui/Home.tsx', 'read/home.ts', 'domains/overview/', 'domains/usage/', 'domains/visit/'),
    async walk({ press, phone, thread, settled }) {
      const SINCE = `${OVERVIEW}/since`;
      const WEEK = `${OVERVIEW}/week`;
      const left = Date.now() - 3 * 60 * 60 * 1000;
      const plays = (what, ready = null) => async (page) => { await played(page, what); await settled(page); if (ready) await visible(ready(page)).waitFor(); };
      const line = (page) => page.locator('[data-day-line] button').first();
      const back = { at: OVERVIEW };
      await press({ name: 'open the day', on: OVERVIEW, steps: plays({ left }, line), press: line }, { act: null, at: SINCE, shows: 'Since you left', back });
      const usage = (page) => (phone ? page.locator(REGION).getByRole('button', { name: /^Usage/ }) : page.locator('[data-day-line]').getByRole('button', { name: /^Usage/ }));
      await press({ name: 'open the usage', on: OVERVIEW, steps: plays({ left, used: 40 }, usage), press: usage }, { act: null, at: WEEK, shows: ['The last 7 days', 'Usage', '40%'], back, reload: { at: WEEK, shows: 'The last 7 days' } });
      await press({ name: 'open the week from the bar', on: OVERVIEW, press: (page) => page.getByRole('button', { name: 'The last 7 days' }) }, { act: null, at: WEEK, shows: 'Where the time went', back });
      await press({ name: 'leave the week by the bar', on: WEEK, press: (page) => page.getByRole('button', { name: 'The last 7 days', pressed: true }) }, { act: null, at: HOME });
      await press({ name: 'go back from the week', on: WEEK, press: 'Overview' }, { act: null, at: HOME });
      await press({ name: 'go back from the day', on: SINCE, press: 'Overview' }, { act: null, at: HOME });
      await press({ name: 'go on to the week from the day', on: SINCE, press: 'The last 7 days' }, { act: null, at: WEEK, shows: 'Where the time went' });
      await press({ name: 'go on to the week from the sheet of the day', on: SINCE, press: (page) => page.locator(ON_PAGE).locator('button:not([aria-pressed])', { hasText: 'The last 7 days' }) }, { act: null, at: WEEK, shows: 'Where the time went' });
      await press({ name: 'go on to what waits from the day', on: SINCE, press: /^Next/ }, { act: null, at: HOME });
      const done = (page) => page.locator(REGION).getByRole('button', { name: 'Text the receipt' });
      await press({ name: 'open a task that ended', on: SINCE, steps: plays({ left }, done), press: done }, { act: null, at: `/plugins/visor/task/${thread('day-merged')}`, back: {} });
      const tape = (page) => page.locator(REGION).getByRole('button', { name: 'Add tips at checkout' });
      await press({ name: 'open a task of the week', on: WEEK, steps: plays({ keep: [thread('day-tips')] }, tape), press: tape }, { act: null, at: `/plugins/visor/task/${thread('day-tips')}` });
      const ended = (page) => page.locator('[role="listitem"], li').getByRole('button', { name: 'Text the receipt' });
      const every = async (page) => { page.setDefaultTimeout(STEP_MS); await visible(page.locator(ON_PAGE).getByRole('button', { name: /Every task that ended/ })).click(); await visible(ended(page)).waitFor(); };
      await press({ name: 'open a task of all that ended', on: WEEK, steps: every, press: ended }, { act: null, at: `/plugins/visor/task/${thread('day-merged')}` });
      if (phone) {
        await press({ name: 'open the first ask', on: OVERVIEW, press: (page) => page.locator('button[data-hero]') }, { act: null, at: TASK_PAGE });
        await press({ name: 'open the first ask from the bar', on: OVERVIEW, press: (page) => page.locator('[data-sheet-bar] button') }, { act: null, at: TASK_PAGE });
        await press({ name: 'open the chat with the chief', on: OVERVIEW, press: (page) => page.getByRole('button', { name: 'Chat with the chief' }) }, { act: null, at: /\/threads\/thr_\w+$/ });
      } else {
        await press({ name: 'open the task of the first ask', on: OVERVIEW, press: (page) => page.locator(`${REGION} [data-sheet] button`) }, { act: null, at: TASK_PAGE });
      }
      const next = (page) => page.locator('button[data-next-up]');
      await press({ name: 'open what needs the user next', on: OVERVIEW, steps: plays({ keep: [thread('day-tips')] }, next), press: next }, { act: null, at: `/plugins/visor/task/${thread('day-tips')}` });
      // bb refuses the read of the tasks once the page stands: the Overview says that it does not know, and reads again.
      const again = (page) => page.locator(REGION).getByRole('button', { name: 'Read again' });
      const lost = async (page) => {
        page.setDefaultTimeout(STEP_MS);
        const reads = (url) => url.pathname.endsWith('/rpc/tasks_all');
        const sockets = [];
        await page.routeWebSocket(/./, (socket) => { socket.connectToServer(); sockets.push(socket); });
        await page.reload();
        await settled(page);
        await page.route(reads, (route) => route.fulfill(json({ ok: false, error: { message: 'The walk made this fail' } }, 500)));
        // A page reads the tasks again once its connection returns.
        for (const socket of sockets) await socket.close().catch(() => {});
        await visible(again(page)).waitFor();
        await page.unroute(reads);
      };
      await press({ name: 'read the tasks again', on: OVERVIEW, steps: lost, press: again }, { act: null, gone: 'Read again', back, within: STEP_MS });
    },
  },
  notification: {
    reaches: inPlugin('app/route.ts', 'domains/tasks/notify.ts', 'kernel/push.ts', 'read/page.ts'),
    async walk({ record, hold, open, fresh, settled, shown, thread }) {
      // A notification opens its thread (kernel/push.ts), and a task's thread sends itself on to the task's page.
      for (const [on, says, cold = false] of [
        ['ask: one question', 'Which rate holds on a refund?'],
        ['ask: one question', 'Which rate holds on a refund?', true],
        ['ask: two questions', 'Which rate holds on a refund?'],
        ['ask: an interview question', 'Which plants get a reminder?'],
        ['ask: the intent written back', 'Is this what you want?'],
        ['ask: the draft of a brainstorm, alone', 'Is this what you want?'],
        ['ask: a command', 'Command to run'],
        ['ask: an answer', 'Both apps sign in by email code.'],
        ['ask: one pull request draft', 'Open the pull request for'],
        ['ask: a reply to post', /Post 1 reply/],
        ['ask: the plan', 'Approve this plan?'],
        ['ask: the report, lands on main', /Accept/],
        ['ask: a merge', /merge/i],
        ['on main: stopped', 'the check fails'],
        ["a card of bb's own waits in the chat", /Allow|Do not|answer/i],
        ['the session stopped on an error', /error/i],
      ]) {
        await hold(on, async () => {
          const faults = [];
          await fresh(on);
          // A phone opens it in the app as it stands, or starts the app on it.
          const page = await open(`/threads/${thread(on)}`, cold ? null : OVERVIEW);
          const at = `/plugins/visor/task/${thread(on)}`;
          try {
            await page.waitForURL((url) => url.pathname === at, { timeout: STEP_MS }).catch(() => faults.push(`is at ${new URL(page.url()).pathname}, not at ${at}`));
            await settled(page);
            const text = await shown(page);
            if (!(says instanceof RegExp ? says.test(text) : text.includes(says))) faults.push(`does not show ${says}`);
            if (!cold) {
              await page.goBack();
              await settled(page);
            }
            if (!cold && new URL(page.url()).pathname !== OVERVIEW) faults.push(`Back leads to ${new URL(page.url()).pathname}`);
          } catch (cause) { faults.push(cause.message.split('\n')[0]); }
          faults.push(...page.net.thrown.map((each) => `the page threw: ${each}`));
          await page.close();
          record({ kind: 'press', name: `a notification of ${on}${cold ? ', with the app shut' : ''}`, on, faults });
        });
      }
    },
  },
};

export const uncovered = {
  'saved for later, never begun': 'its first start uses up the ask that bb queued for it, which no walk can put back',
  'app/TaskFacts.tsx#TaskFacts href "url"': "it leaves bb for the ticket's page, which the practice bb has none of",
};
