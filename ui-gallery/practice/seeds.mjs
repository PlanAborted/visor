// seeds.mjs - the states of the model (bb-plugin-visor/test/support/states.ts) as samples of a practice bb, for
// ui-gallery/seed/seeds.py, and the pull requests they name, for the gh stand-in.
//
//   node --import <plugin>/test/support/ts-resolve.mjs seeds.mjs <plugin dir> <out folder>
//
// It writes states.json, {seeds, uncovered}, and pulls.json. A state a real bb cannot be put in is no sample: it stands
// in uncovered with its reason, which bin/press-walk --list prints.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [plugin, out] = process.argv.slice(2);
const { TASK_STATES, FACT_STATES, NOW } = await import(join(plugin, 'test/support/states.ts'));
const { GO_LABEL } = await import(join(plugin, 'read/presses.ts'));
const now = Date.now();

/** A record's numbers that are times, by their name: the others are counts and versions. */
const TIME = /^(at|since|buildStarted)$|At$/;
/** A press in a state runs this in place of the record's own command: only a stand-in answers it. Its call is logged, and each state's ticket says whose it was. */
const commandOf = (index) => `acli jira workitem transition --key SHOP-12${String(index).padStart(3, '0')} --status Done`;
/** The sample a state's record names as another thread (thr_x, thr_y). */
const OTHER = 'day-tips';
/** The projects bin/press-walk sets up, by where their work lands; bench names no landing. */
const PROJECT = { main: 'kit', 'pull-request': 'shop' };

/** What a real bb cannot be made to say of a thread, by what the state says. */
const cannot = ({ starting, settling, background, turn }) => {
  if (starting) return 'bb says a thread starts for a moment only';
  if (settling) return 'a session settles for two seconds after its turn';
  if (background) return 'the stub agent runs no background command or helper';
  return {
    asleep: "the laptop's sleep cannot be played",
    queued: 'the practice bb has no limit on the threads that run',
    undelivered: 'bb loses no message to the stub agent',
    stopping: 'the stub agent stops at once',
    'sets-up': 'the samples share folders made before them',
    host: "the practice bb's only machine always answers",
  }[turn?.hold] ?? (turn?.hold === 'retries' && turn.until === null ? 'bb takes a retry only with its time' : null);
};

const live = ({ working, pending, slotWait, turn }) => (slotWait ? 'waits' : pending ? 'asks' : turn ? 'fails' : working ? 'builds' : null);

function shifted(value, key, command) {
  if (Array.isArray(value)) return value.map((each) => shifted(each, null, command));
  // A Go's own choices, which its sheet finds by their label: the model names a question's.
  if (value?.command) return { ...shifted({ ...value, command: null }, key, command), command, options: [{ label: GO_LABEL, effect: 'This exact command runs once.' }, { label: 'No', effect: 'The command does not run.' }] };
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([name, each]) => [name, shifted(each, name, command)]));
  if (typeof value === 'number' && key && TIME.test(key)) return value - NOW + now;
  return value;
}

/** A pull request as gh prints it, so a read of it finds what the record already says. */
const pullOf = (opened) => {
  const said = { approved: 'APPROVED', changes: 'CHANGES_REQUESTED', waiting: 'REVIEW_REQUIRED' }[opened.review] ?? '';
  const review = { author: { login: 'julia' }, state: said, submittedAt: '2026-12-01T09:00:00Z' };
  const reviews = ['APPROVED', 'CHANGES_REQUESTED'].includes(said) ? [review] : [];
  const conclusion = { passing: 'SUCCESS', failing: 'FAILURE' }[opened.checks];
  return {
    number: opened.number, url: opened.url, state: opened.state.toUpperCase(), isDraft: false, author: { login: 'demo' },
    title: 'feat: export', body: 'x', baseRefName: 'main', headRefName: `feat/${opened.number}`, headRefOid: `abc${opened.number}`,
    mergeStateStatus: opened.conflict ? 'DIRTY' : opened.blocked ? 'BLOCKED' : 'CLEAN', reviewDecision: said, latestReviews: reviews, reviews,
    reviewRequests: said === 'REVIEW_REQUIRED' ? [{ login: 'julia' }] : [], commits: [],
    statusCheckRollup: opened.checks && opened.checks !== 'none' ? [{ name: 'test', workflowName: 'ci', status: conclusion ? 'COMPLETED' : 'IN_PROGRESS', conclusion }] : [],
    mergeCommit: opened.state === 'merged' ? { oid: `abc${opened.number}` } : null, mergedAt: null, mergedBy: null, closedAt: null, updatedAt: null, autoMergeRequest: null,
  };
};

const seeds = {};
const uncovered = [];
const pulls = {};
/** Each state's pull request has a number of its own: the states all name one. */
const FIRST_PULL = 500;
for (const [index, { name, task, thread }] of [...TASK_STATES, ...FACT_STATES].entries()) {
  const reason = cannot(thread);
  if (reason) { uncovered.push({ state: name, reason }); continue; }
  const record = task ? shifted(task, null, commandOf(index)) : null;
  for (const opened of record?.opened ?? []) {
    opened.number = FIRST_PULL + index;
    opened.url = `https://github.com/demo/shop/pull/${opened.number}`;
    pulls[opened.url] = pullOf(opened);
  }
  seeds[`state-${index}`] = {
    state: name, title: name, project: PROJECT[task?.landing] ?? 'bench', task: record, others: { thr_x: OTHER, thr_y: OTHER },
    ...(live(thread) && { live: live(thread) }), ...(thread.archived && { archive: true }), ...(thread.slotWait && { slot: 'waits' }),
    ...(thread.turn?.hold === 'retries' && { after: { retry: new Date(thread.turn.until - NOW + now).toISOString(), reason: thread.turn.reason } }),
  };
}
writeFileSync(join(out, 'states.json'), JSON.stringify({ seeds, uncovered }));
writeFileSync(join(out, 'pulls.json'), JSON.stringify(pulls));
