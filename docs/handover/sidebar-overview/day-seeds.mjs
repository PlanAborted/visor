// Writes the mockup's "day" scene as gallery seeds, from the 76 state records of the plugin's tests. From the repo's root:
//   node --import ./bb-plugin-visor/test/support/ts-resolve.mjs docs/handover/sidebar-overview/day-seeds.mjs > <a file outside the repo>
const P = new URL('../../../bb-plugin-visor', import.meta.url).pathname;
const { TASK_STATES } = await import(`${P}/test/support/states.ts`);
const NOW = Date.now(), MIN = 60_000;
const of = (name) => structuredClone(TASK_STATES.find((each) => each.name === name).task);
const user = (task, min) => ({ ...task, phases: [{ phase: 'building', at: NOW - 600 * MIN }, { phase: 'user', at: NOW - min * MIN }] });
const steps = (done, total, state = 'doing') => Array.from({ length: total }, (_, i) => ({ title: `Part ${i + 1}`, owner: 'claude', state: i < done ? 'done' : i === done ? state : 'todo', proof: i < done ? 'Seen.' : null }));
const choice = (question) => ({ plain: question, question, options: [{ label: 'A', effect: 'One.' }, { label: 'B', effect: 'Two.' }], reversible: true });
const q = of('ask: one question').decisions[0];
const refund = of('ask: the plan'); refund.plan.body.decisions = [choice('Who decides that a customer gets money back?'), choice('Can a customer get back only part of the price?')];
const report = of('ask: the report, lands on main'); report.built.body.doneWhen = [report.built.body.doneWhen[0], { ...report.built.body.doneWhen[0], line: 2, met: false }];
const calendar = of('on main: stopped'); calendar.land.at = NOW - 72 * MIN; calendar.landTrail = calendar.landTrail.map((each) => ({ ...each, at: NOW - 80 * MIN }));
const work = (done, total) => ({ ...of('at work on step 1'), steps: steps(done, total) });
const late = of('the check of a report runs'); late.checking.at = NOW - 5 * MIN;
const tv = of('PR: the review waits'); tv.landTrail = [{ stage: 'review', at: NOW - 180 * MIN }];
const blocked = { ...of('the next step waits on someone, linked') }; blocked.steps[0] = { ...blocked.steps[0], waitsOn: 'thr_calendar', waitsOnName: 'Staff calendar view', since: NOW - 60 * MIN };
const seed = (title, task, more = {}) => ({ project: 'shop', title, task, ...more });
const seeds = {
  refund: seed('Refund a bake', user(refund, 34), { priority: 'urgent' }),
  calendar: seed('Staff calendar view', calendar),
  baynames: seed('Bay names on receipts', blocked),
  credits: seed('Credits on receipts', user({ ...of('ask: one question'), decisions: [{ ...q, short: 'What shows at 0 bakes left?', reversible: false, askedAt: NOW - 3 * MIN }] }, 3)),
  report: seed('Fix double bookings', user(report, 12)),
  tips: seed('Add tips at checkout', work(1, 3), { working: true }),
  late: seed('Fix late bookings', late),
  tiers: seed('Rename loyalty tiers', work(0, 2), { working: true }),
  tv: seed('Bake queue on the TV', tv),
  points: seed('Points on receipts', of('deferred')),
};
console.log(JSON.stringify({ seeds, records: [], chiefRecords: [] }));
