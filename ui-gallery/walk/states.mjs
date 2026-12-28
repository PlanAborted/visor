// Every state a task can stand in (bb-plugin-visor/test/support/states.ts), as its row in the list and its page say it in
// a real bb, also after the window lost bb. A row's sentence is held in bb-plugin-visor/test/row.test.ts by hand: here
// the row must say what the plugin's own reads make of the state's record and thread. PAGES holds a page's words.

/** What each state's page says, in the words that tell it from the states beside it: a string, a RegExp, or { not }. */
export const PAGES = {
  'thread closed, never landed': ['Closed before it landed'],
  'thread closed, landed': ['On main at', 'thread closed, landed is on main'],
  'deferred, the session still works': ['Put off by you, Claude is stopping'],
  deferred: ['Deferred', /Set aside \d+ \w+ ago/, { not: /Goes on by itself|Claude rests/ }],
  'saved for later, never begun': ['Saved 2 d ago, not started', 'Bring it back'],
  "a card of bb's own waits in the chat": ['Claude asks for access', 'Remove 31 test bookings from the report', 'Allow once'],
  'a thread with no task, at work': ['This thread carries no task.'],
  'a thread with no task, at rest': ['This thread carries no task.'],
  'bb could not set up the workspace': ['Not started', 'Workspace setup failed', 'git worktree add failed'],
  'ask: one question': [/^Question$/m, 'Which rate holds on a refund?', 'Claude goes on with your answer.'],
  'ask: two questions': [/^Question$/m, 'Which rate holds on a refund?', 'The next question of this task opens here.'],
  'ask: a command': ['Command to run', 'acli jira workitem transition'],
  'ask: an interview question': ['Question 1 of 1', 'Which plants get a reminder?'],
  'ask: the intent written back': ["What you want, in Claude's words", 'Is this what you want?'],
  'the intent written back, the session works': ['Works on the answers', 'Claude finds the intent'],
  'brainstorm: round one is drawn': ['Claude draws possibilities for you', 'In this step'],
  'brainstorm: the session rests before round one': ['Goes on by itself', { not: 'In this step' }],
  'ask: a round of a brainstorm': ['Round 1', 'What could bring people back?', 'Claude draws round 2 from this.'],
  'a round of a brainstorm waits, the session works': ['Claude works on round 1', 'In this step'],
  'brainstorm: the next round is drawn': ['Claude draws round 2 from what you said', 'In this step'],
  'brainstorm: the session rests before the next round': ['Goes on by itself', 'Claude draws round 2', { not: 'In this step' }],
  'ask: the draft of a brainstorm, alone': ['What you want, so far', 'Yes, this is what I want'],
  'ask: the plan': ['Plan to approve', 'Approve the plan'],
  'ask: the report, lands by pull request': ['Finished work', '1 requirement: 1 checked.'],
  'ask: the report, lands on main': ['Finished work', '1 requirement: 1 checked.'],
  'a report waits, the session works': ['Claude works on the report', { not: 'Accept' }],
  'ask: an answer': ['Answer to your question', 'Both apps sign in by email code.', 'End the task'],
  'ask: one pull request draft': ['Pull request to open', 'Nothing is on GitHub yet.'],
  'ask: a reply to post': ['Replies to a review', /Post 1 reply on shop #\d+\?/],
  'ask: a merge': ['Pull request to merge', 'It is approved', 'Every check passed'],
  'held by the user': ['Paused by you', /You paused it \d+ h ago\./, 'Resume', { not: 'then goes on to the next' }],
  'held by the chief': [/Held by the chief, for \d+ h/, { not: 'Resume' }],
  'mechanic task, not finished': ['Goes on by itself', 'Claude does what you asked', { not: 'reads the ticket' }],
  'mechanic task, stopped short': ['Finished in part', 'The third one'],
  'mechanic task, finished': ['It is done', 'Renamed.'],
  'the check of a report runs': ['The finished work is being checked'],
  'the check refused the report, the session rests': ['Fixing its failed checks', 'Claude fixes what the check refused'],
  'interview: the next question is prepared': ['Prepares the next question', 'In this step'],
  'interview: the session stopped': ['Goes on by itself', 'Claude finds the intent', { not: 'In this step' }],
  'the plan was withdrawn, the session works': ['Writes the plan again', 'Withdrawn: a step back took it back.'],
  'the plan was withdrawn, the session rests': ['Goes on by itself', 'Withdrawn: a step back took it back.'],
  'the plan was sent back, the session works': ['Changes the plan as asked', 'Too wide'],
  'the plan was sent back, the session rests': ['Goes on by itself', 'You asked for a change', 'Too wide'],
  // Its page also lists what its session did, once another walk's press gave it a turn.
  'the intent is found, no step yet, at rest': ['Goes on by itself', 'Claude drafts the plan'],
  'the intent is found, no step yet, at work': ['Plans the change', 'In this step'],
  'on main: waits for Claude to rest': ['Merges once Claude is done', 'Landing: waits for Claude to rest', { not: 'Last check' }],
  'on main: behind another task': ['It lands after Staff calendar view'],
  'on main: the check runs': ['Last check before main', /Run the whole check\nNow\./],
  'on main: blocked, the session at work': ['Not on main yet: fixing it', 'a conflict in cart.ts'],
  'on main: blocked, the session rests': ['Not on main yet: tries again', 'a conflict in cart.ts'],
  'on main: stopped': ['Not merged: the check fails', 'after 3 tries', 'Let Claude fix it'],
  'on main: stopped, waits on a fix': ['Waits on Leaf icons', 'It tries again by itself once the fix lands.'],
  'on main: landed': ['On main at', 'on main: landed is on main'],
  'at work on step 1': ['Step 1 of 1', 'Build the export', 'In this step'],
  'the run waits for a slot': ['Its turn to test, after', { not: 'In this step' }],
  'the session told the plugin what it waits on': [/Waits on Leaf icons, for \d+ h/],
  'the plugin reads tickets for it': [/Waits on ticket reads, for \d+ h/],
  'PR: the plugin pushes': ['Pushes the fix', 'The plugin pushes shop'],
  // The plugin sends Claude on once GitHub was read again, so each of these stands before it or after it.
  'PR: checks fail': [/Fixing its failed checks|Its checks fail on GitHub, Claude rests/, 'Checks: checks fail.'],
  'PR: conflict': [/Brings it up to date with main|Conflicts with main, Claude rests/, 'Merge: conflicts with its base.'],
  'PR: a review comment': [/1 comment: writes a reply|1 comment to answer, Claude rests/, { not: 'Pull request to merge' }],
  'PR: changes asked': [/Changes asked: works on them|Changes asked, not made yet, Claude rests/, 'Review: a reviewer asked for changes.'],
  'PR: failed checks wait on someone outside': ['Checks: the DevOps team', 'waits on the DevOps team'],
  'PR: a branch rule blocks it': ['Nobody is on it', 'GitHub blocks the merge'],
  'PR: checks run': [/Nobody is on it, for \d+ h/, 'The checks run on GitHub past a day'],
  'PR: the review waits': ['Waits on the reviewer', 'The checks passed.'],
  'PR: no review asked': ['GitHub shows no approval', 'Every check passed'],
  'PR: closed without a merge': [/shop #\d+ was closed, not merged/],
  'PR: merged': ['Merged at', 'PR: merged is merged'],
  'a tier above light with no plan in force': ['Goes on by itself', 'Claude drafts the plan', { not: /In this step|after this step|after step \d/ }],
  'a stored step waited on your word': ['Step 1 waits on you: your yes. Does Claude go on?'],
  'the next step waits on someone, linked': [/Waits on Leaf icons, for \d+ h/],
  'the next step waits on someone, no link': [/Nobody is on it, for \d+ h/, 'The design team: did it come?', 'It came, go on'],
  'the next step waits for a time': [/Waits until \d+ \w+, \d\d:\d\d/, 'Claude goes on by itself at that time.'],
  'the next step is yours': ['Yours to do', 'Build the export', 'I did it'],
  'the next step is in doing, the session rests': ['Goes on by itself', 'Build the export', { not: 'In this step' }],
  'the next step is to start': ['Goes on by itself', 'Build the export', { not: 'In this step' }],
  'the answer is agreed': ['You read it', 'Both apps sign in by email code.'],
  'the answer is not written': ['Goes on by itself', 'Claude writes the answer'],
  'the report was sent back, at rest': ['Goes on by itself', 'Claude fixes what you sent back'],
  'every step done, no report': ['Goes on by itself', 'Claude writes the report'],
  'accepted, no repo changed': ['Nothing to land'],
  'accepted, no way to land named': ['Yours to do', 'How does it reach main?'],
  'accepted, no draft yet': ['Goes on by itself', { not: 'In this step' }],
  'a command runs in the terminal': ['The command for the gallery runs in the terminal', 'Claude goes on by itself once the command ends.'],
  'a command runs, the session works beside it': ['Step 1 of 1', 'In this step'],
  'a command runs, a question waits': ['Question', 'Which rate holds on a refund?', 'Pick one first'],
  'a command runs, a wait written by hand names it': ['The command for the gallery runs in the terminal'],
  'a command runs, the task is paused': ['The command for the gallery runs in the terminal'],
  'the terminal asks for a password': ['The terminal asks you', 'Password:'],
  'the terminal asks, a question waits': ['The terminal asks you', 'Password:'],
  'a command ended, the session rests': ['Goes on by itself', { not: /command.*runs/ }],
  'the session stopped on an error': ['Stopped on an error', 'The error is in its chat.', 'Go on with step 1'],
  'the session stopped on an error, a question waits': ['Which rate holds on a refund?', 'Pick one first'],
  "a limit of Claude's is reached": [/At Claude's limit, goes on at \d\d:\d\d/, 'There is nothing for you to do.'],
  "it rests on the user's reaction": [/Claude rests, for \d+ h/, 'Your reaction to round two', 'Round two is on the page.'],
  "it rests on the chief's word": ['A steer on the scope', 'The export could hold the prices too.'],
  'a mechanic task rests on the user': [/Claude rests, for \d+ h/, 'Your reaction to the drawing'],
  'a mechanic task stopped on an error': ['Claude stopped on an error', 'Go on with the ask'],
  'it rests on someone no link ends': ["The supplier's answer: did it come?", 'They hold the key.'],
  'it said why it rests, and works again': ['Step 1 of 1', 'In this step', { not: 'Your reaction' }],
  'a thread with no task stopped on an error': ['This thread carries no task.'],
};

const LIST = '/plugins/visor/overview';
/** The groups of the list that open on a press. */
const FOLDED = ['Done', 'For later', 'Other threads'];
/** The most a row may take to say what changed. */
const TURNS_MS = 8000;
const LOOK_MS = 100;

async function until(holds, ms = TURNS_MS) {
  const end = Date.now() + ms;
  for (;;) {
    if (await holds()) return true;
    if (Date.now() > end) return false;
    await new Promise((done) => { setTimeout(done, LOOK_MS); });
  }
}

/** The states PAGES names, as the model holds them. */
async function modelStates() {
  const { TASK_STATES, FACT_STATES } = await import('../../bb-plugin-visor/test/support/states.ts');
  return [...TASK_STATES, ...FACT_STATES].filter(({ name }) => Object.hasOwn(PAGES, name));
}

/** What the plugin's own reads make of a state: `says` is its row, and `stands` whether bb still holds the sample as it was set. */
async function readerOf({ rpc, task, thread }) {
  const { openMove, saidOf } = await import('../../bb-plugin-visor/read/queue.ts');
  const { moveOf } = await import('../../bb-plugin-visor/read/move.ts');
  const { taskSchema } = await import('../../bb-plugin-visor/model/index.ts');
  const recordOf = (name) => (task(name) ? taskSchema.parse(task(name)) : undefined);
  return {
    async says({ name, thread: facts }) {
      // Another sample holds the slot here than in the model, and the limit lifts an hour from now.
      if (facts.slotWait) return /^Its turn to test, after ./;
      if (facts.turn?.until) return /^At Claude's limit, goes on at \d\d:\d\d$/;
      const id = thread(name);
      const row = { id, parentThreadId: null, hasPendingInteraction: facts.pending, status: facts.working ? 'active' : 'idle', archivedAt: facts.archived ? Date.now() : null };
      const chief = await rpc('chief_get', null);
      return saidOf({ thread: row, task: recordOf(name), move: openMove(recordOf(name), id, facts, chief), turn: facts.turn }, chief).say;
    },
    async stands({ name, thread: facts }, real) {
      const works = ['active', 'starting'].includes(real.status);
      if (works !== facts.working || (real.archivedAt !== null) !== (facts.archived === true)) return false;
      return moveOf(await rpc('task_get', { threadId: thread(name) }), facts).text === moveOf(recordOf(name), facts).text;
    },
  };
}
const threadOf = async (bb, id) => { const read = JSON.parse(await bb('thread', 'show', id, '--json')); return read.thread ?? read; };

/** The list in the user's sight: a phone keeps its sidebar's drawn off the screen, beside the page's own. */
const listOf = (page, phone) => page.locator(phone ? '[data-list-flat]' : '[data-list-live], [data-dock]');
/** What a state's row says in that list, null when it has none there. */
async function rowIn(list, name, id) {
  const row = list.locator(`a[data-sidebar-thread-id="${id}"]`).first();
  return (await row.count()) ? (await row.getAttribute('aria-label')).replace(`${name}: `, '') : null;
}

/** What changes while the window has no bb: a record, which turns into the state MEANWHILE, and a session the user stops, which pauses its task. */
const CUT = "it rests on the user's reaction";
const MEANWHILE = 'ask: one question';
const STOPS = 'at work on step 1';
/** A session the plugin sends on, closed and opened again; and the most its two turns may take. */
const REOPENED = 'every step done, no report';
const SENT_ON_MS = 30_000;
/**
 * The window says from 2 s to 32 s in view that it reconnects, and then that it gets no answer (app/outage.ts). bb tries
 * its socket again up to 30 s after the last try, and the tasks are read after that. Each has room for a busy Mac.
 */
const SAYS = { reconnecting: 20_000, lost: 60_000, back: 45_000 };

/** Every second page, from this one: read in one row, the 101 pages took nine minutes (27 December 2026), and walk.mjs walks the two halves side by side. */
const pagesFrom = (first) => ({
  reaches: ['bb-plugin-visor/read/row.ts', 'bb-plugin-visor/read/move.ts', 'bb-plugin-visor/read/turn.ts', 'bb-plugin-visor/read/parts.ts', 'bb-plugin-visor/read/workflow.ts', 'bb-plugin-visor/read/landing.ts', 'bb-plugin-visor/app/StageSheet.tsx'],
  async walk({ reads }) {
    const mine = Object.entries(PAGES).filter((_, index) => index % 2 === first);
    for (const [state, words] of mine) await reads(state, ...words, { not: /undefined|\[object|NaN/ });
  },
});

/** What reads bb again once the connection is back. */
const CONNECTION = ['bb-plugin-visor/app/outage.ts', 'bb-plugin-visor/app/live.ts', 'bb-plugin-visor/app/cache.ts'];

export const screens = {
  'states-rows': {
    reaches: ['bb-plugin-visor/read/row.ts', 'bb-plugin-visor/read/move.ts', 'bb-plugin-visor/read/turn.ts', 'bb-plugin-visor/read/queue.ts', 'bb-plugin-visor/read/landing.ts', ...CONNECTION],
    walk: (tools) => tools.inTime('the rows of the states', async () => {
      const { open, settled, record, hold, hit, fresh, bb, thread, phone } = tools;
      const states = await modelStates();
      const { says, stands } = await readerOf(tools);
      const page = await open(LIST);
      const list = listOf(page, phone);
      // A group that was opened keeps its rows drawn once another opens in its place.
      for (const group of FOLDED) {
        await hit(list.getByRole('button', { name: new RegExp(`^${group}`) }).first());
        await settled(page);
      }
      const faults = [];
      for (const state of states) {
        const { name } = state;
        const wrong = async () => {
          const [wanted, said] = [await says(state), await rowIn(list, name, thread(name))];
          return said !== null && (wanted instanceof RegExp ? wanted.test(said) : said === wanted) ? null : `${name}: says "${said}", not "${wanted}"`;
        };
        if ((await wrong()) === null) continue;
        await hold(name, async () => {
          // Only a sample that another walk pressed is set anew: setting it would repair a row that missed a change.
          if (!(await stands(state, await threadOf(bb, thread(name))))) await fresh(name);
          let fault = null;
          if (!(await until(async () => (fault = await wrong()) === null))) faults.push(fault);
        });
      }
      await page.close();
      record({ kind: 'rows', name: `the rows of ${states.length} states`, faults });
    }),
  },
  'states-reopened': {
    reaches: ['bb-plugin-visor/domains/sessions/', 'bb-plugin-visor/domains/tasks/store.ts', 'bb-plugin-visor/app/chief.ts', 'bb-plugin-visor/read/queue.ts'],
    walk: ({ open, record, inTime, hold, fresh, bb, thread, phone }) =>
      hold(REOPENED, () => inTime('the row of a task opened again', async () => {
        const id = thread(REOPENED);
        await fresh(REOPENED);
        // Its turn ends with nothing done, so the plugin sends it on once, and it rests there again.
        const words = `Go on, at ${Date.now()}.`;
        await bb('thread', 'tell', id, words);
        const sentOn = async () => (await bb('thread', 'log', id, '--limit', '20')).split(words)[1]?.includes('visor_report_built') ?? false;
        const rests = async () => (await sentOn()) && (await threadOf(bb, id)).status === 'idle';
        const faults = [];
        if (!(await until(rests, SENT_ON_MS))) faults.push('the plugin never sent the session on');
        await bb('thread', 'archive', id);
        const page = await open(LIST);
        await bb('thread', 'unarchive', id);
        let said = null;
        if (!(await until(async () => (said = await rowIn(listOf(page, phone), REOPENED, id)) === 'Rests, no reason given'))) faults.push(`its row says "${said}", not "Rests, no reason given"`);
        await page.close();
        record({ kind: 'rows', name: 'the row of a task opened again', faults });
      })),
  },
  'states-pages': pagesFrom(0),
  'states-pages-more': pagesFrom(1),
  'states-cut': {
    reaches: CONNECTION,
    walk: ({ open, record, inTime, hold, fresh, shown, hit, bb, task, thread, phone }) =>
      hold(CUT, () => hold(STOPS, () => inTime('the loss of bb', async () => {
        await fresh(CUT);
        await fresh(STOPS);
        const [page, listPage] = [await open(CUT), await open(LIST)];
        const list = listOf(listPage, phone);
        await hit(list.getByRole('button', { name: /^For later/ }).first());
        const faults = [];
        /** Waits until the page and the two rows say these words, and names what they do not. */
        const see = async (when, { says, gone = [], rows }, ms) => {
          let missing = [];
          const held = await until(async () => {
            const text = await shown(page);
            missing = [...says.filter((each) => !each.test(text)).map((each) => `the page does not say ${each}`), ...gone.filter((each) => each.test(text)).map((each) => `the page still says ${each}`)];
            for (const [name, wanted] of Object.entries(rows)) {
              const said = await rowIn(list, name, thread(name));
              if (said !== wanted) missing.push(`the row of "${name}" says "${said}", not "${wanted}"`);
            }
            return missing.length === 0;
          }, ms);
          if (!held) faults.push(...missing.map((each) => `${when}: ${each}`));
        };
        const NOTICE = /Reconnecting, as of|Not read since/;
        const RESTS = 'Your reaction to round two';
        const before = { [CUT]: RESTS, [STOPS]: 'Step 1 of 1' };
        try {
          await see('before the cut', { says: [/Your reaction to round two/], gone: [NOTICE], rows: before });
          await page.context().setOffline(true);
          await see('soon after the cut', { says: [/Your reaction to round two/, /Reconnecting, as of \d\d:\d\d/], rows: before }, SAYS.reconnecting);
          await bb('visor', 'set', thread(CUT), JSON.stringify(task(MEANWHILE)));
          await bb('thread', 'stop', thread(STOPS));
          // Once it is long, the list no longer says what needs the user, and dates the rest.
          await see('once it is long', { says: [/Your reaction to round two/, /Not read since \d\d:\d\d: visor gets no answer from bb\./], rows: { ...before, [CUT]: null } }, SAYS.lost);
          await page.context().setOffline(false);
          await see('once bb is back', { says: [/Which rate holds on a refund\?/], gone: [NOTICE, /Your reaction to round two/], rows: { [CUT]: 'Which rate holds on a refund?', [STOPS]: 'Paused by you' } }, SAYS.back);
          for (const thrown of [...page.net.thrown, ...listPage.net.thrown]) faults.push(`the page threw: ${thrown}`);
        } finally {
          await page.context().setOffline(false);
          await fresh(CUT);
          await fresh(STOPS);
          await page.close();
          await listPage.close();
        }
        record({ kind: 'cut', name: 'the window loses bb, while a record changes and the user stops a session', faults });
      }))),
  },
};
