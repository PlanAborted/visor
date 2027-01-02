// How the pages feel under the hand: text that stands still while a page loads, a switch and a put-off that show before
// bb answers and come back when it refuses, one short movement after an answer, a Back that leads where the user came
// from, the place they left in a page, and a list of answers that stands still when a new one lands.
import { record } from './chief.mjs';

const OVERVIEW = '/plugins/visor/overview';
const DECISIONS = '/plugins/visor/decisions';
const REGION = '[data-bb-plugin="visor"]';
const PAGE = `${REGION}:not(:is([data-testid="sidebar"], [data-slot="sidebar"], [data-sidebar="sidebar"]) *)`;
/** bb's side panel on the page, which holds bb's Info and visor's own tabs beside it. */
const SIDE_PANEL = '#thread-detail-secondary-panel';
const inPlugin = (...paths) => paths.map((path) => `bb-plugin-visor/${path}`);
const visible = (locator) => locator.filter({ visible: true }).first();
const STEP_MS = 10_000;
/** How long bb takes to answer an act here: what shows sooner did not wait for it. */
const HELD_MS = 1500;
/** The most a press may take to show, with room for the four walks that share the laptop: 100 ms is what a hand feels as at once. */
const AT_ONCE_MS = 400;
/** The least layout shift that a reader sees as a jump: a line that moves its own height at 390 wide. */
const JUMP = 0.002;
/** Past a visit's gap (bb-plugin-visor/model/visit.ts). */
const HOURS_MS = 3 * 60 * 60 * 1000;
const REFUSED = 'The practice bb refused it';
const QUESTION = 'ask: one question';

/** Holds one act of the plugin's for a while, or refuses it after that. */
const hold = (page, act, { refuse = false } = {}) => page.route((url) => url.pathname.endsWith(`/plugins/visor/rpc/${act}`), async (route) => {
  await new Promise((done) => { setTimeout(done, HELD_MS); });
  await (refuse ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: { message: REFUSED } }) }) : route.continue()).catch(() => {});
});

/** Gives the page the first answer of a read each time, whatever the tests beside it write meanwhile. */
const keepsFirst = (page, read) => {
  let first = null;
  return page.route((url) => url.pathname.endsWith(`/plugins/visor/rpc/${read}`), async (route) => {
    first ??= route.fetch().then(async (response) => {
      if (!response.ok()) throw new Error(`${read} answers ${response.status()}`);
      return { response, body: await response.body() };
    });
    const answer = await first;
    // A page that closed takes no answer.
    await route.fulfill(answer).catch(() => {});
  });
};

/** More answers than a screen of either width shows. */
const MANY = 30;
/** Some five answers down, in px. */
const WHEELED = 500;
/**
 * Gives the page many answers, and of the new ones only those of one thread: the tests beside it answer questions meanwhile.
 * hold() keeps each read back until the function it gives is called, as a slow bb does.
 */
async function readsAnswersOf(page, threadId) {
  const many = Array.from({ length: MANY }, (_, index) => record(index));
  let stood = null;
  let held = Promise.resolve();
  await page.route((url) => url.pathname.endsWith('/plugins/visor/rpc/records_all'), async (route) => {
    await held;
    const response = await route.fetch();
    const { result: kept, ...rest } = await response.json();
    // The walk of the chief leaves records of these ids in the store, and the page draws one row for an id.
    const result = kept.filter(({ id }) => !many.some((each) => each.id === id));
    stood ??= new Set(result.map(({ id }) => id));
    const json = { ...rest, result: [...many, ...result.filter((each) => stood.has(each.id) || each.threadId === threadId)] };
    // A page that closed takes no answer.
    await route.fulfill({ response, json }).catch(() => {});
  });
  // Chrome keeps a scrolled list in place by itself, which not every browser does.
  await page.addInitScript(() => addEventListener('DOMContentLoaded', () => document.head.append(Object.assign(document.createElement('style'), { textContent: '* { overflow-anchor: none !important }' }))));
  await page.reload();
  return { hold: () => { let lets; held = new Promise((done) => { lets = done; }); return lets; } };
}

/** Goes to a path as bb's own links do, with what the window read before. */
const goes = (page, to) => page.evaluate((there) => {
  history.pushState({ idx: (history.state?.idx ?? 0) + 1, key: crypto.randomUUID(), usr: null }, '', there);
  dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
}, to);
const pathOf = (page) => new URL(page.url()).pathname;

/**
 * Scrolls a box, and gives back where it stands once the page heard of it. The browser tells the page with its next frame:
 * a walk that leaves before it leaves a page that heard of no scroll, and keeps no place.
 */
const scrolls = (box, to) => box.evaluate((el, top) => new Promise((done) => {
  const from = el.scrollTop;
  el.addEventListener('scroll', () => done(el.scrollTop), { once: true });
  el.scrollTop = top;
  // A box that stands there already, or is too short to scroll, says nothing.
  if (el.scrollTop === from) done(from);
}), to);

/** Takes the window out of view for 0, or brings it back that many ms later by its own clock. Runs in the page. */
const turnsView = (away) => {
  const now = Date.now.bind(Date);
  if (away > 0) Date.now = () => now() + away;
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (away > 0 ? 'visible' : 'hidden') });
  document.dispatchEvent(new Event('visibilitychange'));
};

/**
 * What of visor's page jumps from now on, also what follows a press. The side panel is hidden: the rows of bb's Info come as
 * bb reads them, and the browser gives one frame's moves one value and names only the five largest.
 */
async function jumpsOf(page) {
  await page.addStyleTag({ content: `${SIDE_PANEL}, ${SIDE_PANEL} * { visibility: hidden !important }` });
  await page.evaluate(([region, jump]) => {
    window.walkJumps = [];
    const near = (source) => (source.node?.nodeType === Node.TEXT_NODE ? source.node.parentElement : source.node);
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const moved = entry.sources.filter((source) => near(source)?.closest?.(region));
        if (moved.length > 0 && entry.value > jump) window.walkJumps.push(moved.map((source) => `${near(source).innerText.slice(0, 40).replace(/\s+/g, ' ')} ${Math.round(source.previousRect.y)}>${Math.round(source.currentRect.y)}`).join(', '));
      }
    }).observe({ type: 'layout-shift' });
  }, [PAGE, JUMP]);
  return () => page.evaluate(() => window.walkJumps);
}

export const screens = {
  feel: {
    reaches: inPlugin('app/route.ts', 'app/deferrals.ts', 'app/put-offs.ts', 'app/DecisionsPage.tsx', 'app/ReviewsPage.tsx', 'app/TaskDiff.tsx', 'app/ui/keyboard.ts', 'app/ChiefSwitches.tsx', 'app/TaskMenu.tsx', 'app/TaskPage.tsx', 'app/OverviewPage.tsx', 'app/WaitsOnYou.tsx', 'app/ui/Sheet.tsx', 'app/ui/Host.tsx'),
    walk({ trial, settled, thread, hit, phone, rpc, fresh, until, after }) {
      const task = (on) => `/plugins/visor/task/${thread(on)}`;
      const scrollOf = (page) => visible(page.locator(`${PAGE} :is([data-sheet-body], [data-home-scroll])`));

      for (const [name, at, ...holds] of [['a report with pictures', task('built'), thread('built')], ['a question with a picture', task('question'), thread('question'), 'records'], ['the decisions', DECISIONS, 'automatic'], ['the reviews', '/plugins/visor/reviews', 'reviews']]) {
        trial(`${name} opens again and nothing jumps`, at, async (page, fault) => {
          if (at === DECISIONS) {
            // Each test that answers a question adds a row to it.
            await keepsFirst(page, 'records_all');
            await page.reload();
            await settled(page);
          }
          await goes(page, OVERVIEW);
          await settled(page);
          const jumps = await jumpsOf(page);
          await goes(page, at);
          await settled(page);
          for (const jump of await jumps()) fault(`jumps: ${jump}`);
        }, { holds });
      }

      const list = phone ? `${DECISIONS}/record` : DECISIONS;
      /** Answers the sample's question, with a note that tells this answer from those of other runs. */
      const answers = async (note = `Walked at ${Date.now()}`) => {
        const threadId = thread(QUESTION);
        const [{ id }] = (await rpc('task_get', { threadId })).decisions;
        await rpc('decision_answer', { threadId, id, choice: 0, note });
        return note;
      };
      const alone = { holds: [thread(QUESTION), 'records'], set: async () => { await fresh(QUESTION); return null; } };
      const row = (page, text) => visible(page.locator(`${PAGE} [data-answer]`).filter({ hasText: text }));
      const first = (page) => visible(page.locator(`${PAGE} [data-answer]`));
      const newest = async (page) => ((await first(page).count()) > 0 ? first(page).innerText() : '');
      const search = (page) => visible(page.locator(PAGE).getByRole('searchbox'));
      /** Whether the new answer stands first, with no line that asks for a press. */
      const standsFirst = (page, answered) => until(async () => (await newest(page)).includes(answered) && !(await more(page).isVisible()));
      const more = (page) => visible(page.locator(PAGE).getByRole('button', { name: 'Show 1 new answer', exact: true }));
      const top = async (thing) => (await thing.boundingBox()).y;

      trial('an answer that lands as the decisions open moves nothing, and a press shows it on top', list, async (page, fault) => {
        page.setDefaultTimeout(STEP_MS);
        const { hold: holdReads } = await readsAnswersOf(page, thread(QUESTION));
        await settled(page);
        await goes(page, OVERVIEW);
        await settled(page);
        const lets = holdReads();
        const answered = await answers();
        await goes(page, list);
        const read = row(page, 'Which brush for wall 0?');
        await read.waitFor();
        const stood = await top(read);
        lets();
        if (!(await until(() => more(page).isVisible()))) fault('no line says that a new answer came');
        if ((await top(read)) !== stood) fault(`the first answer moves from ${stood} to ${await top(read)}`);
        if ((await newest(page)).includes(answered)) return fault('the new answer is in the list before the press');
        await hit(more(page));
        if (!(await standsFirst(page, answered))) fault('the press does not put the new answer on top');
      }, alone);

      trial('an answer that lands while the list is scrolled moves nothing, and a press leads to the top, also for Back', list, async (page, fault) => {
        page.setDefaultTimeout(STEP_MS);
        await readsAnswersOf(page, thread(QUESTION));
        await settled(page);
        const start = await top(first(page));
        const read = row(page, 'Which brush for wall 9?');
        await read.evaluate((el) => el.scrollIntoView({ block: 'center' }));
        const stood = await top(read);
        const answered = await answers();
        if (!(await until(() => more(page).isVisible()))) return fault('no line says that a new answer came');
        if ((await top(read)) !== stood) fault(`the answer under the eye moves from ${stood} to ${await top(read)}`);
        await hit(more(page));
        if (!(await standsFirst(page, answered))) fault('the press does not put the new answer on top');
        if (!(await until(async () => (await top(first(page))) === start))) fault(`the press leaves the first answer at ${await top(first(page))}, not ${start}`);
        await goes(page, task('built'));
        await settled(page);
        await page.goBack();
        await settled(page);
        if ((await top(first(page))) !== start) fault(`Back opens the list with its first answer at ${await top(first(page))}, not ${start}`);
      }, alone);

      trial('another search shows an answer that waits, and one that lands in an empty list needs no press', list, async (page, fault) => {
        page.setDefaultTimeout(STEP_MS);
        await readsAnswersOf(page, thread(QUESTION));
        await settled(page);
        const answered = await answers();
        if (!(await until(() => more(page).isVisible()))) fault('no line says that a new answer came');
        await search(page).fill('which');
        if (!(await standsFirst(page, answered))) fault('the search leaves the new answer behind the line');
        await fresh(QUESTION);
        const next = `Walked at ${Date.now()}`;
        await search(page).fill(next);
        await visible(page.locator(PAGE).getByText('Nothing matches.')).waitFor();
        await answers(next);
        if (!(await standsFirst(page, next))) fault('an answer that lands in an empty list waits for a press');
      }, alone);

      trial('after hours away the list of answers holds what came meanwhile', list, async (page, fault) => {
        page.setDefaultTimeout(STEP_MS);
        await readsAnswersOf(page, thread(QUESTION));
        await settled(page);
        await page.evaluate(turnsView, 0);
        const answered = await answers();
        await page.evaluate(turnsView, HOURS_MS);
        if (!(await standsFirst(page, answered))) return fault('the new answer waits for a press');
        // A finger's scroll begins with a touch, which the page hears. A wheel's does not.
        if (phone) return;
        await fresh(QUESTION);
        const read = row(page, 'Which brush for wall 9?');
        const { x, y, width: wide } = await first(page).boundingBox();
        await page.mouse.move(x + wide / 2, y);
        await page.mouse.wheel(0, WHEELED);
        if (!(await until(async () => (await top(first(page))) === y - WHEELED))) return fault('the wheel does not scroll the list');
        const stood = await top(read);
        await answers();
        if (!(await until(() => more(page).isVisible()))) fault('an answer that lands after a scroll does not wait for a press');
        if ((await top(read)) !== stood) fault(`the answer under the eye moves from ${stood} to ${await top(read)}`);
      }, alone);

      if (phone) trial('an answer that lands before the list is opened stands on top of it', DECISIONS, async (page, fault) => {
        page.setDefaultTimeout(STEP_MS);
        await readsAnswersOf(page, thread(QUESTION));
        await settled(page);
        const read = page.waitForResponse((response) => response.url().endsWith('/rpc/records_all'));
        const answered = await answers();
        await read;
        await settled(page);
        await hit(visible(page.locator(PAGE).getByRole('button', { name: /Your last answers/ })));
        if (!(await standsFirst(page, answered))) fault('the new answer waits for a press');
      }, alone);

      for (const refuse of [false, true]) {
        const ends = refuse ? 'and comes back when bb refuses it' : 'before bb answers';
        trial(`a put-off shows ${ends}`, `${task('the next step is to start')}/about`, async (page, fault) => {
          page.setDefaultTimeout(STEP_MS);
          await hold(page, 'defer_set', { refuse });
          await hit(visible(page.getByRole('button', { name: 'What you can do with this task' })));
          await hit(visible(page.getByRole('menuitem', { name: 'For later', exact: true })));
          const monday = visible(page.getByRole('menuitem', { name: 'Monday', exact: true }));
          await monday.waitFor();
          await hit(monday);
          const back = visible(page.locator(PAGE).getByRole('button', { name: 'Bring it back' }));
          if (!(await until(() => back.isVisible(), AT_ONCE_MS))) fault('does not show at once');
          if (!refuse) return;
          await page.getByText(REFUSED).first().waitFor();
          if (!(await until(async () => !(await back.isVisible())))) fault('stays put off, though bb refused it');
        }, { holds: [thread('the next step is to start')], set: async () => { await fresh('the next step is to start'); await rpc('defer_clear', { threadId: thread('the next step is to start') }); return null; } });

        trial(`who decides turns ${ends}`, DECISIONS, async (page, fault) => {
          page.setDefaultTimeout(STEP_MS);
          await hold(page, 'chief_automatic', { refuse });
          const press = (name) => visible(page.locator(`${PAGE} [data-sheet-says]`).getByRole('button', { name }));
          const [on, off] = [press('Decide everything myself'), press('Let the chief decide')];
          const was = await on.isVisible();
          await hit(was ? on : off);
          if (!(await until(() => (was ? off : on).isVisible(), AT_ONCE_MS))) fault('does not turn at once');
          const chiefs = await page.locator(PAGE).getByText('The chief decides.').filter({ visible: true }).count();
          if (was ? chiefs > 0 : chiefs === 0) fault(`the foot turns, and ${chiefs} kinds say that the chief decides`);
          if (!refuse) return;
          await page.getByText(REFUSED).first().waitFor();
          if (!(await until(() => (was ? on : off).isVisible()))) fault('stays turned, though bb refused it');
        }, { holds: ['automatic'] });
      }

      for (const still of [false, true]) {
        trial(`the sheet after an answer ${still ? 'stands still for who asked for less movement' : 'fades in once'}`, OVERVIEW, async (page, fault) => {
          page.setDefaultTimeout(STEP_MS);
          if (still) await page.emulateMedia({ reducedMotion: 'reduce' });
          await goes(page, task(QUESTION));
          await settled(page);
          await hit(visible(page.locator(PAGE).getByText('It goes.')));
          await hit(visible(page.locator(PAGE).getByRole('button', { name: /^Answer/ })));
          const next = visible(page.locator('button[data-next]'));
          await next.waitFor({ timeout: 3 * STEP_MS });
          const holds = await page.evaluate(() => document.activeElement?.hasAttribute('data-holds-focus') || document.activeElement?.matches('[data-next]'));
          if (!holds) fault(`the keyboard is on ${await page.evaluate(() => document.activeElement?.tagName)}, not on the sheet's foot`);
          await page.evaluate(() => {
            window.walkFades = 0;
            addEventListener('transitionrun', (event) => { if (event.target.matches?.('[data-sheet-body]') && event.propertyName === 'opacity' && getComputedStyle(event.target).transitionDuration !== '0s') window.walkFades += 1; }, true);
          });
          await hit(next);
          await settled(page);
          const fades = await page.evaluate(() => window.walkFades);
          if (still ? fades !== 0 : fades > 1) fault(`the sheet fades ${fades} times`);
          const sheet = await visible(page.locator(`${PAGE} [data-sheet]`)).count();
          if (!still && sheet > 0 && fades === 0) fault('the sheet comes with no movement');
        }, { holds: [thread(QUESTION)], set: async () => { await fresh(QUESTION); return null; } });
      }

      trial('a change that is not read says why', task('built'), async (page, fault) => {
        page.setDefaultTimeout(STEP_MS);
        await hold(page, 'repo_changes', { refuse: true });
        await page.reload();
        if (!(await until(() => visible(page.locator(PAGE).getByText(REFUSED)).isVisible()))) fault('no reason shows');
        if ((await page.getByText('bb has no folder that holds these changes').count()) > 0) fault('it says that no folder holds the change');
      }, { holds: [thread('built')] });

      trial('after hours away what another device decided is gone', task(QUESTION), async (page, fault) => {
        page.setDefaultTimeout(STEP_MS);
        const held = [];
        let away = true;
        await page.route((url) => url.pathname.includes('/plugins/visor/rpc/'), (route) => (away ? void held.push(route) : route.continue()));
        await page.evaluate(turnsView, 0);
        const other = await page.context().newPage();
        await other.goto(page.url());
        await hit(visible(other.locator(PAGE).getByText('It goes.')));
        await hit(visible(other.locator(PAGE).getByRole('button', { name: /^Answer/ })));
        await visible(other.locator('button[data-next]')).waitFor({ timeout: 3 * STEP_MS });
        await other.close();
        await page.evaluate(turnsView, HOURS_MS);
        away = false;
        for (const route of held) await route.continue().catch(() => {});
        if (!(await until(async () => (await page.locator(`${PAGE} [role="radio"]`).count()) === 0))) fault('the question still stands, or its decided sheet');
        if ((await page.locator('button[data-next]').count()) > 0) fault('the decided sheet opens');
      }, { holds: [thread(QUESTION)], set: async () => { await fresh(QUESTION); return null; } });

      trial('the way back of a page leaves it behind', OVERVIEW, async (page, fault) => {
        page.setDefaultTimeout(STEP_MS);
        const week = `${OVERVIEW}/week`;
        await goes(page, DECISIONS);
        await settled(page);
        await goes(page, OVERVIEW);
        await settled(page);
        await hit(visible(page.locator(REGION).getByRole('button', { name: 'The last 7 days' })));
        await until(() => pathOf(page) === week);
        await hit(visible(page.locator(PAGE).getByRole('button', { name: 'Overview', exact: true })));
        if (!(await until(() => pathOf(page) === OVERVIEW))) fault(`the way back leads to ${pathOf(page)}`);
        await page.goBack();
        if (!(await until(() => pathOf(page) === DECISIONS))) fault(`Back then leads to ${pathOf(page)}`);
      });
      trial('the way back of a page opened by its address takes its place', DECISIONS, async (page, fault) => {
        page.setDefaultTimeout(STEP_MS);
        await hit(visible(page.locator(PAGE).getByRole('button', { name: 'Overview', exact: true })));
        if (!(await until(() => pathOf(page) === OVERVIEW))) fault(`the way back leads to ${pathOf(page)}`);
        await page.goBack();
        await settled(page);
        if (pathOf(page) !== DECISIONS) fault(`Back then leads to ${pathOf(page)}`);
      }, { set: () => [`${OVERVIEW}/week`, DECISIONS] });

      trial('Back shuts an open menu', `${task('the next step is to start')}/about`, async (page, fault) => {
        page.setDefaultTimeout(STEP_MS);
        await hit(visible(page.getByRole('button', { name: 'What you can do with this task' })));
        await page.getByRole('menu').waitFor();
        await page.goBack();
        if (!(await until(async () => (await page.getByRole('menu').count()) === 0))) fault('the menu stands over the page Back leads to');
      }, { set: () => [`${task('the next step is to start')}/about`, OVERVIEW] });

      trial('Back finds a page where the user left it, and at its top after hours away or from a press', task('built'), async (page, fault) => {
        const top = () => scrollOf(page).evaluate((box) => box.scrollTop);
        const leave = async () => {
          const left = await scrolls(scrollOf(page), 400);
          await goes(page, DECISIONS);
          await settled(page);
          return left;
        };
        const comesBack = async () => {
          await page.goBack();
          await settled(page);
          return top();
        };
        const left = await leave();
        if (left === 0) return fault('the sheet is too short to scroll');
        const came = await comesBack();
        if (Math.abs(came - left) > 1) fault(`left at ${left}, Back opens it at ${came}`);
        await leave();
        await goes(page, task('built'));
        await settled(page);
        if ((await top()) !== 0) fault(`a press opens it at ${await top()}`);
        await leave();
        // A phone that slept: out of view, then in view hours later by its own clock.
        await page.evaluate(turnsView, 0);
        await page.evaluate(turnsView, HOURS_MS);
        const later = await comesBack();
        if (later !== 0) fault(`after hours it opens at ${later}`);
      }, { holds: [thread('built')] });

      trial('a page left on another stage shows where the work stands after hours away', task('built'), async (page, fault) => {
        const shows = (stage) => until(() => visible(page.locator(`[data-task-page-shows="${stage}"]`)).isVisible());
        const intent = page.locator('aside ol button[data-opens="intent"]:not([data-small-row])').filter({ visible: true }).first();
        if ((await intent.count()) === 0) await hit(visible(page.locator(REGION).getByRole('button', { name: 'About this task' })));
        await hit(intent);
        if (!(await shows('intent'))) return fault('the Intent does not show');
        await page.evaluate(turnsView, 0);
        await page.evaluate(turnsView, HOURS_MS);
        if (!(await shows('built'))) fault('it stays on the Intent');
      }, { holds: [thread('built')] });
      if (phone) {
        for (const [name, at, label] of [['a task', task('built'), 'Chat'], ['the Overview', OVERVIEW, 'The last 7 days']]) {
          trial(`the title bar of ${name} stands still while the page loads`, at, async (page, fault) => {
            await page.addInitScript((of) => {
              window.walkStood = [];
              const look = () => {
                const press = [...document.querySelectorAll(`button[aria-label="${of}"]`)].find((each) => each.getBoundingClientRect().width > 0);
                const x = press && Math.round(press.getBoundingClientRect().x);
                if (press && window.walkStood.at(-1) !== x) window.walkStood.push(x);
                requestAnimationFrame(look);
              };
              requestAnimationFrame(look);
            }, label);
            await page.reload();
            await settled(page);
            const stood = await page.evaluate(() => window.walkStood);
            if (stood.length !== 1) fault(`the press ${label} stands at ${stood.join(', then ')}`);
          });
        }
        trial('what was picked stays under the finger once it is answered', task(QUESTION), async (page, fault) => {
          page.setDefaultTimeout(STEP_MS);
          const pick = visible(page.locator(PAGE).getByRole('radio'));
          await hit(pick);
          const before = (await pick.boundingBox()).y;
          await hit(visible(page.locator(PAGE).getByRole('button', { name: /^Answer/ })));
          await visible(page.locator('button[data-next]')).waitFor({ timeout: 3 * STEP_MS });
          const now = (await pick.boundingBox()).y;
          if (Math.abs(now - before) > 1) fault(`it moves from ${before} to ${now}`);
        }, { holds: [thread(QUESTION)], set: async () => { await fresh(QUESTION); return null; } });
        trial('the list of the Overview stands where the user left it', OVERVIEW, async (page, fault) => {
          const list = visible(page.locator('[data-home-scroll], [data-sheet-body]'));
          const left = await scrolls(list, 300);
          await goes(page, task('built'));
          await settled(page);
          await page.goBack();
          await settled(page);
          const came = await visible(page.locator('[data-home-scroll], [data-sheet-body]')).evaluate((box) => box.scrollTop);
          if (left === 0 || Math.abs(came - left) > 1) fault(`left at ${left}, opens at ${came}`);
        });
        trial('the last 7 days open on the usage at a press, and where the user stood on Back', `${OVERVIEW}/week`, async (page, fault) => {
          page.setDefaultTimeout(STEP_MS);
          const sheet = () => visible(page.locator('[data-sheet-body]'));
          const at = () => sheet().evaluate((box) => box.scrollTop);
          const bar = () => visible(page.getByRole('button', { name: 'The last 7 days' }));
          const left = await scrolls(sheet(), 200);
          await goes(page, task('built'));
          await settled(page);
          await page.goBack();
          await settled(page);
          const back = await at();
          if (left === 0 || Math.abs(back - left) > 1) fault(`left at ${left}, Back opens it at ${back}`);
          await hit(bar());
          await settled(page);
          await hit(bar());
          await settled(page);
          const pressed = await at();
          if (pressed !== 0) fault(`a press opens it at ${pressed}`);
        });
      }
      after(async () => { await rpc('defer_clear', { threadId: thread('the next step is to start') }); });
    },
  },
};
