// What the gallery's "many" pass shows on the Overview, Reviews and Decisions pages, in place of the practice bb's own reads:
// a review in every state (and every state of a drafting session), door and triage, a source GitHub did not answer, and a decision record of every kind with
// every optional fact. The practice bb lists whatever asks the user's review on GitHub that day, drafted by nobody,
// so only a fixture holds each state every run. `thread` is a seeded thread's id, for the links that open a session.

const H = 3600_000;
const iso = (hoursAgo) => new Date(Date.now() - hoursAgo * H).toISOString();
const source = { gh: 'gh', cwd: '', login: 'reviewer-login' };
const pull = (number, title, extra = {}) => ({
  url: `https://github.com/acme/shop/pull/${number}`, repo: 'acme/shop', number, title, author: 'marie-dev', updatedAt: iso(number % 30),
  isDraft: false, requested: true, source, status: 'none', state: 'ask', threadId: null, draft: null, triage: null, submitted: null, ...extra,
});
const oneWay = {
  door: 'one-way', reach: 'Every customer who pays by card, and the finance team at month end.',
  problem: 'A refund can be paid twice when the customer presses Refund again while the first one runs.',
  solution: 'It adds a refunds table with a unique Stripe id, so a second refund of the same charge is refused.',
};
const twoWay = {
  door: 'two-way', reach: 'Staff who open the day calendar.',
  problem: 'The day calendar shows a cancelled booking in its old slot.',
  solution: 'It hides a cancelled booking and frees its slot.',
};
const draft = (verdict, comments) => ({
  verdict, does: 'It refunds a cancelled bake to the card it was paid with, once, and records the refund.',
  body: 'The refund flow reads well and the unique Stripe id closes the double refund. Two comments: the retry path and a missing test.',
  comments,
  checked: ['Read the refund service and the Stripe webhook that confirms it.', 'Ran the refund tests: 14 pass.', 'Compared the migration with the refunds table in the plan.'],
  unchecked: verdict === 'comment' ? ['Did not run the webhook against a Stripe test account.', 'Did not check the finance export, which reads refunds.'] : [],
});
const comments = [
  { path: 'apps/api/src/domains/refunds/services/RefundService.ts', line: 118, weight: 'must',
    body: 'A Stripe timeout here leaves the refund row in `pending` for good: nothing retries it. Retry once on a timeout, or mark it failed so the webhook can settle it.' },
  { path: 'apps/api/src/domains/refunds/repositories/RefundRepository.ts', line: 42, weight: 'should',
    body: '## Missing test\n\nNo test covers a second refund of the same charge.\n\n### Why it matters\n\nThe unique index is the whole fix, and only a test that inserts twice proves it holds.\n\n### Cases the test needs\n\n| Case | First refund | Second refund | Same charge | Same amount | Stripe answer | Expected row count | Expected status | Expected error | Covered today | Test file to add it to |\n|---|---|---|---|---|---|---|---|---|---|---|\n| Double press | pending | pending | yes | yes | ok | 1 | refunded | DuplicateRefund | no | apps/api/src/domains/refunds/services/RefundService.test.ts |\n| Partial then full | refunded | pending | yes | no | ok | 2 | refunded | none | no | apps/api/src/domains/refunds/services/RefundService.test.ts |' },
  { path: 'apps/api/src/migrations/20261120-add-refunds-table-with-a-unique-stripe-refund-identifier.ts', line: 7, weight: 'note',
    body: 'Is `stripe_refund_id` ever null before Stripe answers? The unique index allows many nulls.' },
];

/** A people list longer than a phone's screen, with a long name, a long role, and GitHub logins up to GitHub's longest. */
export function peopleFixture() {
  const logins = ['marie-dev', null, 'alexandra-konstantinopoulou-whitfield-1'];
  const roles = ['PO', 'back-end dev', 'designer', 'QA', 'front-end dev', 'tech lead for the payments and loyalty squads, and the on-call this week'];
  const names = ['Marie', 'Sam', 'Alexandra Konstantinopoulou-Whitfield', 'Jun', 'Priya', 'Tomasz', 'Léa', 'Omar', 'Hannah', 'Diego', 'Yuki', 'Femi'];
  return [...names.map((name, i) => ({ id: `U0GALLERY${i}`, name, role: roles[i % roles.length], ...(logins[i] ? { github: logins[i] } : {}) })), { id: 'U0ALEX', name: 'Alex Tran', role: 'QA' }];
}

/** The Slack workspace a people search reads, with names that match the gallery's typed search and a long real name. */
export function workspaceFixture() {
  return [
    { id: 'U0MARIE', name: 'Marie', handle: 'marie', realName: 'Marie Tremblay' },
    { id: 'U0SAM', name: 'Sam T', handle: 'sam', realName: 'Samuel T' },
    { id: 'U0MARC', name: 'Marc-Antoine', handle: 'marc', realName: 'Marc-Antoine Bélanger-Rousseau' },
    { id: 'U0AMA', name: 'Amara', handle: 'amara.o', realName: 'Amara Okafor' },
  ];
}

/**
 * The Messages page's conversations, one per DM, group DM or channel, newest first: Alex's DM with the task its posts
 * went to, the chief's, one with several tasks, a channel, long names, keys and text, a new DM the user started, which
 * names its colleague once, and a DM the user opened after the colleague's last post, which waits on them no more.
 */
export function talksFixture(threads) {
  const [first, second] = threads;
  const MIN = 60_000;
  const gift = { threadId: first, title: 'SHOP-44 Gift cards at the till', keys: ['SHOP-44'] };
  const ledger = { threadId: second, title: 'SHOP-51 SHOP-52 BAKE-1204 Split the loyalty points ledger into earned and spent entries, with a migration that backfills every customer', keys: ['SHOP-51', 'SHOP-52', 'BAKE-1204'] };
  const row = (i, more) => ({ channel: `D0GALLERY${i}`, kind: 'im', people: [], tasks: [], last: null, at: Date.now() - i * 37 * MIN, waits: false, ...more });
  const last = (author, text, mine, i) => ({ author, text, mine, ts: String((Date.now() - i * 37 * MIN) / 1000) });
  return [
    row(1, { people: ['Alex Tran (QA)'], tasks: [gift], last: last('Alex Tran (QA)', "the till is closed, ca va attendre lundi", false, 1), waits: true }),
    row(2, { people: ['Sam (back-end dev)'], last: last('Sam (back-end dev)', null, false, 2), waits: true }),
    row(3, { channel: 'G0GALLERY3', kind: 'mpim', people: ['Alexandra Konstantinopoulou-Whitfield (designer)', 'Jun (QA)', 'Priya (front-end dev)', 'slack-omar (not in the people list)'], tasks: [ledger, gift], last: last('Jun (QA)', 'The backfill ran on staging: 41,203 customers, 12 with a negative balance after the split. I put the list in the ticket, can you look before the review? '.repeat(2).slice(0, 140) + '…', false, 3), waits: true }),
    row(4, { channel: 'C0GALLERY4', kind: 'channel', people: ['Hannah (designer)', 'Marie (PO)'], tasks: [ledger], last: last('the user (you)', 'Next week, with SHOP-45.', true, 4) }),
    row(5, { people: ['Tomasz (tech lead for the payments and loyalty squads, and the on-call this week)'], last: last('the user (you)', null, true, 5) }),
    row(6, { people: ['Samuel (back-end dev)'], last: last('the user (you)', 'Lunch Thursday?', true, 6) }),
    row(7, { people: ['Hugo (designer)'], last: last('Hugo (designer)', 'Merci, I see it now.', false, 7) }),
    row(8, { at: 0 }),
  ];
}

/**
 * Alex's DM opened, oldest post first: a task's question, Alex's two answers below it, small talk with no label, a
 * stranger's post at the chief, a bot's, and a long post the chief routed to no task; one answer folds two replies.
 * A channel (its id starts with C) opens with only the posts that reached the user, each with its route.
 */
export function talkFixture(threads, channel) {
  const [first, second] = threads;
  const gift = { threadId: first, title: 'SHOP-44 Gift cards at the till', keys: ['SHOP-44'] };
  const ledger = { threadId: second, title: 'Split the loyalty points ledger into earned and spent entries', keys: [] };
  const at = (minutes) => String((Date.now() - minutes * 60_000) / 1000);
  const post = (minutes, more) => ({ ts: at(minutes), user: 'U0ALEX', author: 'Alex Tran (QA)', name: 'Alex Tran', text: '', mine: false, known: true, replies: 0, route: null, ...more });
  const me = { user: 'U1', author: 'the user (you)', name: 'me', mine: true };
  if (channel.startsWith('C'))
    return {
      posts: [
        post(300, { user: 'U0HANNAH', author: 'Hannah (designer)', name: 'Hannah', text: '@you the earned and spent columns: one table or two?', replies: 3, route: { how: 'key', task: ledger } }),
        post(45, { user: 'U0MARIE', author: 'Marie (PO)', name: 'Marie', text: '@you can the *ledger split* wait for next week?\n• `points_ledger` holds _earned_ and spent in one table\n• nothing reads it before Friday\n> one table or two?', route: { how: 'chief', task: null } }),
      ],
      tasks: [gift, ledger],
    };
  return {
    posts: [
      post(240, { ...me, text: 'Salut Alex, as-tu une carte de test pour la caisse?', route: { how: 'sent', task: gift } }),
      post(200, { text: 'good question', replies: 2, route: { how: 'below', task: gift } }),
      post(199, { text: "the till is closed, ca va attendre lundi", route: { how: 'burst', task: gift } }),
      post(120, { ...me, text: 'lunch tomorrow?' }),
      post(90, { user: 'U0OMAR', author: 'Omar Haddad-Lefebvre (not in the people list)', name: 'Omar Haddad-Lefebvre', known: false, text: 'Can I join? I have questions on the reader firmware.', route: { how: 'chief', task: null } }),
      post(60, { user: 'B0DEPLOY', author: 'a bot (not in the people list)', name: 'a bot', text: 'Deployed till-app 4.12.0 to the pilot stores.' }),
      post(30, { text: `For the points ledger: see https://docs.example.com/loyalty/ledger/earned-and-spent-entries-migration-plan-2026 ${'and the stores that join the pilot next month, '.repeat(3)}`, route: { how: 'none', task: null } }),
    ],
    tasks: [gift, ledger],
  };
}

/**
 * A conversation in a task's tab: only the posts that went to the task, each under the posts right before it, which
 * the tab greys: small talk, a bot and a stranger before the first, the task's own question before the second.
 */
export function taskTalkFixture() {
  // The x-message-sent seed's task (seed/base.py), whose tab draws it.
  const gift = { threadId: 'thr_gallerytask', title: 'Card balance', keys: ['SHOP-45'] };
  const at = (minutes) => String((Date.now() - minutes * 60_000) / 1000);
  const plain = (minutes, more) => ({ ts: at(minutes), user: 'U0MARIE', author: 'Marie (PO)', name: 'Marie', text: '', mine: false, known: true, ...more });
  const routed = (minutes, how, more) => ({ replies: 0, ...plain(minutes, more), route: { how, task: gift } });
  return {
    posts: [
      {
        before: [
          plain(200, { text: 'Morning! Did the pilot stores get the new readers?' }),
          plain(195, { user: 'B0DEPLOY', author: 'a bot (not in the people list)', name: 'a bot', text: 'Deployed till-app 4.12.0 to the pilot stores.' }),
          plain(190, { user: 'U0OMAR', author: 'Omar Haddad-Lefebvre (not in the people list)', name: 'Omar Haddad-Lefebvre', known: false, text: 'Yes, flashed on Thursday morning.' }),
        ],
        post: routed(180, 'key', { text: 'SHOP-45: can staff sell a gift card at the till before Friday? The franchise owners ask for it in the weekly call.', replies: 2 }),
      },
      {
        before: [plain(60, { user: 'U1', author: 'the user (you)', name: 'me', mine: true, text: 'Yes, from Thursday in the two pilot stores.' })],
        post: routed(30, 'below', { text: `Great. And the balance on the card: ${'does it show on the receipt too, for the customers who ask at the counter? '.repeat(2)}` }),
      },
    ],
    tasks: [gift],
  };
}

/** An opened conversation, oldest post first: the user, a colleague on the list, a stranger to add, a bot and a long post. */
export function threadFixture() {
  const at = (minutes) => String((Date.now() - minutes * 60_000) / 1000);
  const post = (minutes, more) => ({ ts: at(minutes), user: 'U0MARIE', author: 'Marie (PO)', name: 'Marie', text: '', mine: false, known: true, ...more });
  return [
    post(180, { text: '@Sam can staff sell a gift card at the till before Friday? The franchise owners ask for it in the weekly call.' }),
    post(150, { user: 'U0OMAR', author: 'Omar Haddad-Lefebvre (not in the people list)', name: 'Omar Haddad-Lefebvre', known: false, text: 'The till app needs the new card reader firmware first.\nI can flash the readers in the two pilot stores on Thursday morning, before opening.' }),
    // A minute of its own: past midnight the day stands before the clock, and the same line twice is a fault.
    post(121, { user: 'U1', author: 'the user (you)', name: 'me', mine: true, text: 'Thursday works. Can you put it in SHOP-44 so the PO sees it?' }),
    post(90, { user: 'B0DEPLOY', author: 'a bot (not in the people list)', name: 'a bot', text: 'Checked till-app 4.12.1 in the pilot stores.' }),
    post(30, { text: `Thanks. One more thing: see the doc https://docs.example.com/gift-cards/at-the-till/franchise-rollout-plan-2026 ${'and the long list of stores that join the pilot next month, '.repeat(4)}` }),
  ];
}

export function reviewsFixture(threads) {
  const [first, second] = threads;
  const reviews = [
    pull(301, 'Refund a cancelled bake to the card it was paid with', { status: 'waiting', state: 'drafted', threadId: first, triage: oneWay, draft: draft('comment', comments) }),
    pull(302, 'Hide a cancelled booking from the day calendar', { status: 'waiting', state: 'drafted', threadId: second, triage: twoWay, draft: draft('approve', []) }),
    // A review marked drafting in each state its session can be in: the two with no session at work offer Draft again.
    pull(303, 'Move the bake queue onto the lobby TV', { status: 'drafting', state: 'stopped', threadId: 'thr_gonegallery', triage: twoWay }),
    pull(313, 'Charge the late fee when a booking runs past its slot', { status: 'drafting', state: 'failed', threadId: first, triage: oneWay }),
    pull(314, 'Let staff reorder the bake queue from the counter tablet', { status: 'drafting', state: 'starting', threadId: second, triage: twoWay }),
    pull(315, 'Send a reminder the evening before a booking', { status: 'drafting', state: 'drafting', threadId: first }),
    pull(316, 'Split the loyalty points ledger into earned and spent entries, with a migration that backfills every customer since the program started', { status: 'drafting', state: 'background', threadId: second, triage: oneWay }),
    pull(317, 'Read the bay sensors over MQTT', { status: 'drafting', state: 'asks-you', threadId: first, triage: twoWay }),
    pull(304, 'Drop the legacy coupon table and its 40,000 rows after the export to the data warehouse finishes', { triage: oneWay }),
    pull(305, 'Rename the loyalty tiers in the database', { triage: oneWay, isDraft: true }),
    pull(306, 'Show the bay number on the receipt', { triage: twoWay }),
    pull(307, 'Fix the receipt rounding', { triage: twoWay }),
    pull(308, 'Add a tip option at checkout', { triage: twoWay, requested: false }),
    pull(309, 'Bump the dependencies'),
    pull(310, 'chore(ci): cache the node modules between the lint, the type check and the integration test jobs of the monorepo', { isDraft: true }),
    pull(311, 'Print the opening hours on the receipt', { status: 'submitted', state: 'submitted', draft: draft('approve', []), submitted: { event: 'approve', at: Date.now() - 5 * H, comments: 0, kept: [] } }),
    pull(312, 'Send the receipt by SMS', { status: 'submitted', state: 'submitted', draft: draft('comment', comments.slice(0, 2)), submitted: { event: 'comment', at: Date.now() - 30 * H, comments: 2, kept: comments.slice(0, 2) } }),
  ];
  const problems = ['gh in /Users/someone/code/work/a-checkout-with-a-long-folder-name/and/more/segments: HTTP 401: Bad credentials (https://api.github.com/graphql). Try authenticating with: gh auth login'];
  return { reviews, problems };
}

const KINDS = ['question', 'intent', 'plan-choice', 'plan', 'built', 'answer', 'drift', 'pulls', 'replies', 'reply'];
const QUESTION = {
  question: 'Which names do the loyalty tiers take?',
  intent: 'The intent: The lobby TV shows each order\'s place in the bake queue, and staff can reorder it from the counter tablet.',
  'plan-choice': 'Do customers on the old Platinum tier move to Gold, or keep a tier of their own until their points expire?',
  plan: 'Approve the plan to refund a cancelled bake?',
  built: 'Accept what was built for the double booking at midnight?',
  answer: 'Agree with the answer on the card fees of Stripe and Square?',
  drift: 'Keep the departure: the refund reads the charge from Stripe, not from our own payments table?',
  pulls: 'Open 2 pull requests in your name?',
  replies: 'Post 3 replies on pull request #57?',
  reply: 'Reply to marie-dev: "Why a unique index and not a lock?"',
};

/** `refund` is the SHOP-38 task's thread: a record of that task opens it, and its key opens the ticket that task holds. */
export function recordsFixture(threads, refund) {
  const records = [];
  for (let i = 0; i < 30; i++) {
    const kind = KINDS[i % KINDS.length];
    const chief = i % 4 === 1;
    const options = kind === 'question' || kind === 'plan-choice' ? ['Bronze, Silver, Gold', 'Bake, Shine, Detail', 'Keep their own tier until the points they hold expire'] : [];
    const task = i === 7 ? '' : i % 5 === 0 ? 'SHOP-38 Rebuild the loyalty program end to end, with the points ledger, the tiers and the partner rewards' : 'SHOP-38 Refund a bake';
    records.push({
      id: `fixture-${i}`, at: Date.now() - (i * 7 + 1) * H, threadId: i % 3 === 0 ? null : task.startsWith('SHOP-38') ? refund : threads[i % threads.length],
      task,
      keys: ['SHOP-38'], kind, question: QUESTION[kind], options,
      choice: options.length ? options[i % options.length] : ['Approve', 'Agreed', 'Accept', 'Keep', 'Open', 'Post', 'Send back'][i % 7],
      recommended: options.length ? i % 2 === 0 : null,
      note: i % 6 === 2 ? 'The metal names read like a bank, and the shop wants the tiers to say what the bake does.' : null,
      reversible: kind === 'plan' ? i % 2 === 0 : null, by: chief ? 'chief' : 'user', precedent: null,
      reason: chief ? 'The user chose the same for the receipt tiers on SHOP-31, and nothing since changed it.' : null,
      guess: !chief && i % 3 === 1 ? (i % 2 ? 'Approve' : 'Send back') : null,
      overruled: chief && i % 8 === 1, item: null,
      source: i % 9 === 4 ? '/Users/someone/code/work/notes/decisions/2026-11-loyalty-program-carried-over-from-before-bb.md' : null,
    });
  }
  return records;
}

/** The done tasks' titles: short ones, and long ones a lane cuts. */
const DONE_TITLES = [
  'Show oven stages', 'Tray colours', 'Closing list', 'Rye label', 'Fix the slow scale', 'Quiet night bell',
  'Bun counter', 'Flour stock', 'Sort the baskets', 'Loaf weights', 'Bench lights', 'Glaze timer',
  'BAKE-91 Cooling racks on a map of the back room with the shelf that each tray goes to next', 'BAKE-128 Cut list for square pies',
  'SHOP-219 Cake box size', 'BAKE-133 Order yeast before the long weekend of any month', 'Sourdough log',
  'Clean the slicer', 'Pretzel shape card', 'Birthday list', 'One crumb tray reminder for all three ovens and the grill',
  'Spare apron count', 'Jam label with the fruit, the sugar and the week it was cooked', 'Oven door alarm',
];
const DONE_PROJECTS = ['proj_kit', 'proj_kit', 'proj_shop', 'proj_kit', 'proj_notesfolder'];

/**
 * The week's done tasks, spread over 7 days in three projects: each a tape of building, on the user, on others and
 * landing, most landed, some closed. Hours before now are counted from the fixture's start.
 */
function doneFixture(threads) {
  const H_MS = 3600_000;
  return DONE_TITLES.map((title, i) => {
    const end = Date.now() - ((i * 37) % 160 + 0.5) * H_MS;
    const long = i % 5 === 2 ? 30 : i % 3 === 0 ? 6 : 1.5;
    const start = end - long * H_MS;
    const at = (share) => start + share * (end - start);
    const phases = [
      { phase: 'building', at: start },
      { phase: 'user', at: at(0.25) },
      { phase: 'building', at: at(0.4) },
      ...(i % 4 === 1 ? [{ phase: 'building', at: at(0.55), on: 'others' }] : []),
      { phase: 'landing', at: at(0.85) },
      ...(i % 7 === 3 ? [{ phase: 'stop', at: at(0.9) }, { phase: 'landing', at: at(0.95) }] : []),
      ...(i % 8 === 5 ? [] : [{ phase: 'landed', at: end }]),
    ];
    return {
      threadId: threads[i + 8] ?? `thr_done${i}`, title, projectId: DONE_PROJECTS[i % DONE_PROJECTS.length], phases,
      ended: i % 8 === 5 ? 'closed' : 'landed', end, how: i % 2 ? 'main' : 'pulls', steps: 2 + (i % 9),
    };
  });
}

/**
 * The usage of an account pool in every state an account can have: the two that serve Claude Code run out together soon,
 * the second read long ago with a window that reset since; one off, one signed out, one on an API key of a provider that
 * has no window; a login of the machine that is not in use, and a source that did not answer.
 */
function usageFixture() {
  const MIN = 60_000;
  const now = Date.now();
  const window = (label, usedPercent, resetsIn, lengthMs, model = null) => ({ label, usedPercent, resetsAt: now + resetsIn, lengthMs, model });
  const account = (id, over) => ({ id, provider: 'claude-code', name: null, plan: 'Max', state: 'ok', why: null, readAt: now, windows: [], serves: false, active: false, refused: null, extra: false, ...over });
  return {
    accounts: [
      account('first', { name: 'Marie', serves: true, active: true, windows: [window('Five-hour limit', 72, 170 * MIN, 5 * H), window('Weekly limit', 60, 42 * H, 7 * 24 * H), window('Weekly · fable', 18, 42 * H, 7 * 24 * H, 'fable')] }),
      account('second', { name: 'The shop, second seat', serves: true, readAt: now - 2 * H, windows: [window('Five-hour limit', 100, 95 * MIN, 5 * H), window('Weekly limit', 41, 90 * H, 7 * 24 * H), window('Weekly · fable', 88, -10 * MIN, 7 * 24 * H, 'fable')] }),
      account('off', { name: 'Sam', state: 'off', readAt: now - 30 * H, windows: [window('Weekly limit', 12, 60 * H, 7 * 24 * H)] }),
      account('out', { name: 'Seb', state: 'signed-out', readAt: null }),
      account('key', { name: 'The spare key', provider: 'codex', plan: 'API key', serves: true, readAt: null }),
      account('login', { plan: 'Team', windows: [window('Five-hour limit', 4, 200 * MIN, 5 * H)] }),
    ],
    failed: [{ source: 'Codex', why: 'It did not list its accounts: no answer in 30 s' }],
  };
}

/**
 * What the Overview reads past the tasks on a busy day: main of one repo red with nobody on it, of another with a
 * task's commit that fixes it; the usage of a pool's accounts; the week's done tasks, and each
 * project's usual time to landing. `threads` are the seeded threads' ids.
 */
export function overviewFixture(threads) {
  const [a, b, c, fix, other] = threads;
  const MIN = 60_000;
  return {
    mains: { ok: true, value: [
      { checkout: '/practice/shop', name: 'shop', commit: 'a1b2c3d', passed: false, output: 'bun test\n1 failing\nFAIL test api/orders: refunds twice for a double press', at: Date.now() - 128 * MIN, tasks: [a, b, c, fix], fixes: [{ threadId: fix, commit: 'e4f5a6b', passed: true }] },
      { checkout: '/practice/till', name: 'till', commit: '3c4d5e6', passed: false, output: 'FAIL test the drawer', at: Date.now() - 50 * MIN, tasks: [other], fixes: [] },
      { checkout: '/practice/kit', name: 'kit', commit: '0f9e8d7', passed: true, output: 'ok', at: Date.now() - 20 * MIN, tasks: [other], fixes: [] },
    ] },
    usage: { ok: true, value: usageFixture() },
    done: { ok: true, value: doneFixture(threads) },
    // The usual time to landing per project: kit lands in under an hour, shop in days.
    flow: { ok: true, value: [
      { projectId: 'proj_kit', tasks: 27, parts: {}, median: 54 * MIN },
      { projectId: 'proj_shop', tasks: 10, parts: {}, median: 90 * H },
    ] },
  };
}

/** The projects of a busy week, one with a name longer than its line. */
const MANY_PROJECTS = ['proj_kit', 'proj_shop', 'proj_notesfolder', 'till', 'ovens', 'loyalty-cards-for-the-regulars-of-both-bakeries-and-the-market-stall-on-sundays', 'deliveries', 'labels', 'website'];
/** The week's done tasks as a week of each kind holds them: of many projects, of one, and none. */
export const WEEKS = {
  many: (threads) => doneFixture(threads).map((task, i) => ({ ...task, projectId: MANY_PROJECTS[i % MANY_PROJECTS.length] })),
  one: (threads) => doneFixture(threads).filter((task) => task.projectId === 'proj_kit'),
  // One that landed from a hold: its end stands days past its last work.
  held: (threads) => doneFixture(threads).slice(0, 1).map((task) => {
    const end = Date.now() - 2 * H;
    return { ...task, ended: 'landed', end, phases: [{ phase: 'building', at: end - 127 * H }, { phase: 'building', at: end - 120 * H, held: true }, { phase: 'landed', at: end }] };
  }),
  none: () => [],
};

/** Tasks whose use is drawn as a case of its own: under a million, and not readable. */
const USES = { 'x-land-landed': 850_000, 'x-answer-agreed': null };
/** The tokens each thread asked for used, `threads` being each seed's thread id by its name: the same at each read. */
export function usesFixture(threads, { threadIds }) {
  const nameOf = Object.fromEntries(Object.entries(threads).map(([name, id]) => [id, name]));
  return Object.fromEntries(threadIds.map((id) => {
    const name = nameOf[id] ?? id;
    return [id, name in USES ? USES[name] : (4 + (name.length * 7) % 40) * 1_000_000];
  }));
}
