// What bin/feel presses, by the name it takes on its command line. Each one is walked at both widths, on a fast bb and a slow one.
// They start in this order: what writes on tasks, what only reads, then the pages that open, as a page drawn beside a write reads
// again and moves.
//
//   on        the path it starts on, or (run) => that path when each run changes a sample of its own: run is its width and
//             speed, as 'phone slow'
//   set       what is written before the page opens: async (tools, run)
//   holds     what it writes for the whole bb, by name; undo(tools) puts that back
//   presses   each press, one after the other on the same page: { name, reach, by, thing, end, arms, only }
//               reach  what the user does to get to the press, untimed: async ({ page, phone, hit, go }), go(path) as a link goes
//               by     'finger' (a tap, or a click at a desk) when not said; 'key' for Enter; 'back' for Back; 'link' for a
//                      move to the path `to`; 'scroll' for a finger that lands on the thing and moves away: nothing may be pressed
//               thing  ({ page, phone }) => what is pressed
//               end    what shows once it is done (watch.mjs): it must not hold before the press
//               arms   true for the first of two presses: the next one follows at once, as it is let go after 8 s (app/ui/act.ts)
//               only   the one width it exists at
//   opens     { name, end }: the page is timed as it opens as well, in a browser that has read nothing of it yet
const REGION = '[data-bb-plugin="visor"]';
const SIDEBAR = ':is([data-testid="sidebar"], [data-slot="sidebar"], [data-sidebar="sidebar"])';
const PAGE = `${REGION}:not(${SIDEBAR} *)`;
const OVERVIEW = '/plugins/visor/overview';
const DECISIONS = '/plugins/visor/decisions';
/** The page that reads least, for a user who looks at another one and comes back. */
const MESSAGES = '/plugins/visor/messages';
const STAGES = 'aside ol button[data-opens]';
const SHEET = '[data-task-page-shows] [data-sheet]';
const MENU = '[role="menu"]';
const DIALOG = `${REGION} [role="dialog"]`;
const REPORT = 'ask: the report, lands on main';
/** What an act's press says until bb answered. */
const WORKING = 'Working…';
const QUESTION = 'ask: one question';
const FOLD = `${PAGE} [data-fold-row]`;
const OPEN_FOLD = `${PAGE} [data-fold-row][aria-expanded="true"]`;
const TASK_ROW = 'a[href*="/plugins/visor/task/"]';
/** The box to write in, beside the one of the sidebar. */
const BOX = `:is([contenteditable="true"], textarea):not(${SIDEBAR} *)`;
const TASK = '^/plugins/visor/task/thr_\\w+$';

const PICKED = `${PAGE} [role="radio"][aria-checked="true"]`;
const HOME = `${PAGE} :is([data-hero], [data-sheet])`;

const visible = (found) => found.filter({ visible: true }).first();
const button = (name) => ({ page }) => visible(page.locator(PAGE).getByRole('button', { name }));
const at = (selector) => ({ page }) => visible(page.locator(selector));
const item = (name) => ({ page }) => page.getByRole('menuitem', { name, exact: true }).first();
/** A phone draws the list on the Overview, and a desk in bb's sidebar. */
const inList = (selector) => ({ page, phone }) => visible(page.locator(phone ? '[data-list-flat]' : `:is([data-list-live], [data-dock])`).locator(selector));
/** What is about the task: a press on its name in a phone's title bar, and on these words at a desk. */
const about = ({ page, phone }) => (phone ? visible(page.locator(`${REGION} button[aria-expanded]:not([data-fold-row]):has(> span.truncate)`)) : button('About this task')({ page }));
const showAbout = async (tools) => { await tools.hit(about(tools)); await at(STAGES)(tools).waitFor(); };
const dots = button('What you can do with this task');
const openMenu = async (tools) => { await tools.hit(dots(tools)); await item('For later')(tools).waitFor(); };
const toDay = async (tools) => { await openMenu(tools); await tools.hit(item('For later')(tools)); await item('On a day I pick')(tools).waitFor(); };

const byChief = (on) => ({ rpc }) => rpc('chief_automatic', { on });

/** Four samples for each act, one for each run of the journey: what an act began goes on writing on its task. */
const ASKS = { 'phone slow': 'state-44', 'phone fast': 'state-71', 'desk slow': 'state-72', 'desk fast': 'state-74' };
const LANDS = { 'phone slow': 'on main: blocked, the session rests', 'phone fast': 'on main: stopped', 'desk slow': 'the report was sent back, at rest', 'desk fast': 'on main: landed' };

/** A page as it opens in a browser that read nothing of it yet, then as a link inside bb leads back to it. */
const page = (name, path, shows, end = { at: `^${path}$`, ...shows }) => ({
  on: path,
  opens: { name: `${name}, opened`, end },
  presses: [{ reach: ({ go }) => go(path === MESSAGES ? DECISIONS : MESSAGES), name: `${name}, come back to`, by: 'link', to: path, end }],
});

export function journeysOf(pathOf, recordOf) {
  const built = pathOf('built');
  const asks = async ({ fresh, set }, sample, ask) => { await fresh(sample); await set(sample, recordOf(ask)); };
  const openGroup = '[data-dock-group] h2 button[aria-expanded="true"]';
  return {
    answer: { on: (run) => pathOf(ASKS[run]), set: (tools, run) => asks(tools, ASKS[run], QUESTION), presses: [{ name: 'pick an answer', thing: at(`${PAGE} [role="radio"]`), end: { on: PICKED } }, { name: 'send the answer, an act', thing: button(/^Answer: /), end: { gone: ['Answer: ', WORKING] } }] },
    accept: { on: (run) => pathOf(LANDS[run]), set: (tools, run) => asks(tools, LANDS[run], REPORT), presses: [{ name: 'accept a report', thing: button(/^Accept and merge into main/), end: { shows: 'Confirm' }, arms: true }, { name: 'confirm it, an act', thing: button(/Confirm/), end: { gone: ['Ask for changes', WORKING] } }] },
    list: {
      on: OVERVIEW,
      presses: [
        { name: 'a scroll that begins on a row', by: 'scroll', only: 'phone', thing: inList(TASK_ROW) },
        { name: 'open a group of the list', thing: inList('[data-dock-group] h2 button'), end: { on: openGroup } },
        { name: 'close a group of the list', thing: inList(openGroup), end: { off: openGroup } },
        { name: 'a task in the list', thing: inList(TASK_ROW), end: { at: TASK, on: SHEET } },
        { name: 'Back to the Overview', by: 'back', end: { at: `^${OVERVIEW}$`, on: HOME } },
      ],
    },
    row: { on: DECISIONS, presses: [{ name: 'a row of a page', thing: button('Plans'), end: { at: `^${DECISIONS}/.` } }] },
    sheet: {
      on: built,
      presses: [
        { name: 'open the sheet about the task', thing: about, end: { on: STAGES } },
        { name: 'close that sheet', thing: about, end: { off: STAGES } },
        { name: 'a stage', reach: showAbout, thing: at('aside ol button[data-opens="intent"]'), end: { on: '[data-task-page-shows="intent"] [data-sheet]' } },
      ],
    },
    fold: {
      on: built,
      presses: [
        { name: 'open a fold', thing: at(FOLD), end: { on: OPEN_FOLD } },
        { name: 'close a fold', thing: at(OPEN_FOLD), end: { off: OPEN_FOLD } },
        { name: 'open a fold by Enter', by: 'key', only: 'desk', thing: at(FOLD), end: { on: OPEN_FOLD } },
      ],
    },
    menu: {
      on: built,
      presses: [
        { name: 'open the menu', reach: showAbout, thing: dots, end: { on: MENU } },
        { name: 'close the menu', thing: (tools) => (tools.phone ? tools.page.locator('[data-scrim]') : dots(tools)), end: { off: MENU } },
        { name: 'open a dialog', reach: toDay, thing: item('On a day I pick'), end: { on: DIALOG } },
        { name: 'close a dialog', thing: ({ page }) => page.locator(DIALOG).getByRole('button', { name: 'Cancel' }), end: { off: DIALOG } },
      ],
    },
    tab: { on: built, presses: [{ name: 'a tab', theirs: true, reach: async (tools) => { if (tools.phone) await tools.hit(at('button[aria-label^="Show right panel"]')(tools)); }, thing: at('button[aria-label="Diff"]'), end: { on: 'button[aria-label="Diff"][aria-pressed="true"]' } }] },
    chat: { on: built, presses: [{ name: 'the chat', thing: button('Chat'), end: { at: '/chat$', on: BOX } }, { name: 'back to the task', thing: button('Chat'), end: { at: TASK, on: SHEET } }] },
    switch: { on: DECISIONS, holds: ['automatic'], set: byChief(false), undo: byChief(false), presses: [{ name: 'a switch, on', thing: button('Let the chief decide'), end: { shows: 'Decide everything myself' } }, { name: 'a switch, off', thing: button('Decide everything myself'), end: { shows: 'Let the chief decide' } }] },
    overview: page('the Overview', OVERVIEW, { on: HOME }),
    report: page('a task with a report', built, { on: SHEET }),
    question: page('a question', pathOf('question'), { on: `${PAGE} [role="radio"]` }),
    decisions: page('the decisions', DECISIONS, { shows: 'Finished work' }),
    reviews: page('the reviews', '/plugins/visor/reviews', { shows: 'No pull request asks for your review' }),
    messages: page('the messages', MESSAGES, { shows: 'Slack is off on this laptop' }),
  };
}
