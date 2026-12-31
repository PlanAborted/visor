// The walks of what a task asks the user for (bb-plugin-visor/app/asks): each verb of each sheet, the yes and the ways to
// say something else, and the sheet once it is decided (app/AskedSheet.tsx). ui-gallery/walk.mjs says what each tool takes.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const SHEETS = 'bb-plugin-visor/app/asks/';
const DECIDED = 'bb-plugin-visor/app/AskedSheet.tsx';
const NOTE = 'The walk asks for another way.';
/** The most a step before a press may take: past it the walk is wrong, and waits no longer to say so. */
const STEP = { timeout: 15_000 };

/** Between what a page read and the answer that comes after it. */
const APART_MS = 120;

const seen = (found) => found.filter({ visible: true }).first();
const named = (page, role, name) => seen(page.getByRole(role, name === undefined ? {} : { name }));
const field = (page, label) => seen(page.getByLabel(label, { exact: true }));
const button = (name) => (page) => named(page, 'button', name).click(STEP);
/** Picks an option, or the first, unless it is picked: a second press takes it off. */
const option = (name) => async (page) => {
  const radio = named(page, 'radio', name);
  if ((await radio.getAttribute('aria-checked', STEP)) !== 'true') await radio.click(STEP);
};
const tick = (page) => seen(page.locator('[data-target]')).click(STEP);
const write = (label) => (page) => field(page, label).fill(NOTE, STEP);
/** Writes in a field that a press opens, unless a failed press or a draft on this device left it open. */
const writeIn = (label, opener) => async (page) => {
  await seen(page.getByLabel(label, { exact: true }).or(page.getByRole('button', { name: opener }))).waitFor(STEP);
  if ((await field(page, label).count()) === 0) await button(opener)(page);
  await write(label)(page);
};
const askChanges = (label) => writeIn(label, /^Ask for changes/);
const inTurn = (...steps) => async (page) => { for (const step of steps) await step(page); };
const unlessThere = (name, step) => async (page) => { if ((await named(page, 'button', name).count()) === 0) await step(page); };

/** Sets another record on a sample, for an ask no sample of the practice bb holds, and opens its page again as a press does: an open page, and a reload of it, keep the sheet the user is on. */
const holding = ({ set, rpc, settled, thread }, on, record, shows, keys = []) => async (page) => {
  await set(on, record);
  await rpc('seen_set', { threadId: thread(on), keys, waits: [] });
  // Chrome reloads an address that is already open, which goes on with the visit.
  const at = page.url();
  await page.goto('about:blank');
  await page.goto(at);
  await settled(page);
  await seen(page.getByText(shows)).waitFor(STEP);
};

const answered = (choice, note = null) => ({ decisions: [first] }) => first.status === 'answered' && first.choice === choice && first.note === note;
const sentBack = (held) => (task) => task[held].status === 'sent-back' && task[held].note === NOTE;
const approved = (held) => (task) => task[held].status === 'approved';

const SWITCH = { id: 's1', question: 'Make this answer task a change task: add a sign-in link.', options: [{ label: 'Make it a change task', effect: 'Claude plans it.' }, { label: 'Keep it an answer task', effect: 'The task ends on its answer.' }], reversible: null, status: 'waiting', askedAt: 1, command: null, toChange: 'Add a sign-in link.' };
const MESSAGE = { kind: 'outgoing', version: 1, status: 'waiting', note: null, body: { channel: 'C0SHOP', thread: null, person: null, to: 'the shop channel', text: 'The export works.' } };

/**
 * The practice repos have no remote. A press that pushes needs one: a bare copy beside them, in the practice bb's own
 * folder. It holds the repo's branch from the start, as two widths that both push a branch it lacks make git refuse one.
 */
function giveOrigin(repo) {
  const at = path.join(process.env.PRESS_WALK_ROOT, 'repos', repo);
  const git = (...args) => execFileSync('git', ['-C', at, ...args], { stdio: 'pipe' });
  if (git('remote').toString().trim() !== '') return;
  if (!fs.existsSync(`${at}.git`)) {
    // Copied aside, then moved in whole: the walk at the other width never finds half of it.
    const aside = `${at}.git-${process.pid}`;
    execFileSync('git', ['clone', '-q', '--bare', at, aside], { stdio: 'pipe' });
    try { fs.renameSync(aside, `${at}.git`); } catch (error) {
      if (error.code !== 'ENOTEMPTY' && error.code !== 'EEXIST') throw error;
      fs.rmSync(aside, { recursive: true });
    }
  }
  try { git('remote', 'add', 'origin', `${at}.git`); } catch { /* the walk at the other width gave it */ }
}

/** Keeps an answer of the chief's in the decision record: `bb visor record-import` takes only the user's. */
function chiefAnswered(threadId, { id, question, options: [first] }) {
  const db = new DatabaseSync(path.join(process.env.PRESS_WALK_ROOT, 'data/plugins/visor/data.db'), { timeout: STEP.timeout });
  const record = { id: `asks-${threadId}`, at: Date.now(), threadId, task: 'ask', keys: [], item: `question:${id}`, kind: 'question', question, options: [], choice: first.label, recommended: true, note: null, by: 'chief', reason: 'You chose the same before.', reversible: true, precedent: null, guess: null, overruled: false, source: null };
  db.prepare('INSERT OR REPLACE INTO decision_records (id, at, thread_id, kind, record) VALUES (?, ?, ?, ?, ?)').run(record.id, record.at, threadId, record.kind, JSON.stringify(record));
  db.close();
  return record.id;
}

/**
 * A press whose act the practice bb cannot do: it has no Slack, and its gh finds no pull request by a branch. The page
 * must say why, and keep the ask to be pressed again: `still` is what it then shows, and `gone` what it no longer does.
 */
const refused = (tools, name, on, steps, says, { still = '', gone = null }) => tools.trial(name, on, async (page, fault) => {
  await steps(page);
  await seen(page.getByText(says)).waitFor(STEP);
  if (!(await tools.shown(page)).includes(still)) fault(`does not show ${still}`);
  if (gone) await named(page, 'button', gone).waitFor({ state: 'hidden', ...STEP });
});

/** Presses of a screen that end with the user on the same ask: Never mind takes the note away and leaves the ask as it stood. */
const neverMind = ({ press }, on, steps, asks) => press({ name: `never mind on ${on}`, on, steps, press: 'Never mind' }, { act: null, shows: asks, gone: /^Never mind/m });

/** What a title is made of, cut where a test needs it to end. */
const LONG = 'keep the rate of the day it was sold for each shop that asks for it before the end of the month and say so on the receipt';
/** The titles a decided sheet is tried with: one a word behind it takes to a second line, one to a third, and one it leaves on its line. */
const ENDS = { 'one line to two': 1, 'two lines to three': 2, 'one line to one': 0 };
/** The words that end a sheet's title at its last line's end, so that "Yes." starts a new one: on `lines` lines, or a short title for none. `asking` is the title around its words, as the page shows it. */
const wordsThatEnd = (page, lines, asking) => page.evaluate(({ lines, long, before, after }) => {
  if (lines === 0) return long.slice(0, 13);
  const title = [...document.querySelectorAll('[data-sheet] h3')].find((each) => each.offsetParent !== null);
  const copy = title.cloneNode();
  title.after(copy);
  const count = (text) => { copy.textContent = text; return Math.round(copy.offsetHeight / parseFloat(getComputedStyle(copy).lineHeight)); };
  const found = Array.from({ length: long.length - 3 }, (_, cut) => long.slice(0, cut + 4).trimEnd()).find((words) => count(before + words + after) === lines && count(`${before}${words}${after} Yes.`) === lines + 1);
  copy.remove();
  return found ?? null;
}, { lines, long: LONG, before: asking[0], after: asking[1] });

/** Where the head of the page's sheet stands: the lines of its title's own words, the space under the head, and the top of what follows, in px. */
const headOf = (page) => page.evaluate(() => {
  const title = [...document.querySelectorAll('[data-sheet] h3')].find((each) => each.offsetParent !== null);
  const head = title.closest('header');
  const boxes = [...head.parentElement.children].slice([...head.parentElement.children].indexOf(head) + 1).flatMap((each) => (getComputedStyle(each).display === 'contents' ? [...each.children] : [each]));
  const first = boxes.find((each) => each.getBoundingClientRect().height > 1).getBoundingClientRect().top;
  const range = document.createRange();
  range.selectNodeContents(title.firstChild);
  const words = [...range.getClientRects()].map(({ left, top, width }) => [left, top, width].map(Math.round).join(' ')).join(', ');
  return { words, space: Math.round(first - head.getBoundingClientRect().bottom), first: Math.round(first) };
});

export const uncovered = {
  'app/asks/agree.tsx#AnswerSheet onSend "Ask something else about it"': 'Command and Enter does what Send it to Claude does',
  'app/asks/answer.tsx#NewAnswer onSend "Your new answer to:"': 'Command and Enter does what Send the new answer does',
  'app/asks/answer.tsx#InterviewSheet onSend "Details Your own answer"': 'Command and Enter does what Answer in your own words does',
  'app/asks/answer.tsx#IntentSheet onSend "What to change"': 'Command and Enter does what Send the change does',
  'app/asks/react.tsx#RoundSheet onSend "In your own words"': 'Command and Enter does what Send what I think does',
};

export const screens = {
  'asks-intent': {
    reaches: [`${SHEETS}answer.tsx`, `${SHEETS}react.tsx`, `${SHEETS}parts.tsx`, 'bb-plugin-visor/domains/intent/'],
    walk(tools) {
      const { press, task } = tools;
      const [intent, question, round] = ['ask: the intent written back', 'ask: an interview question', 'ask: a round of a brainstorm'];
      press(
        { name: 'say yes to the intent', on: intent, press: /^Yes, build this/ },
        { act: 'intent_agree', gone: /^Yes, build this/m, record: ({ interview }) => interview.agreed !== null },
      );
      // On a sample of its own: the device keeps that a change was sent, and a session still told of a yes takes the sheet away.
      const changed = 'the intent is found, no step yet, at rest';
      const statedAnew = holding(tools, changed, task(intent), 'Change something');
      const change = inTurn(statedAnew, writeIn('What to change', 'Change something'));
      // Claude works on the change first and rests after, and the sheet comes back: it still says that the change is not in it.
      press(
        { name: 'send a change to the intent', on: changed, steps: change, press: 'Send the change' },
        { act: null, shows: 'Claude has your change.', gone: /^Send the change/m },
      );
      press(
        { name: 'say yes without the change just sent', on: changed, steps: inTurn(change, button('Send the change'), (page) => seen(page.getByText('Claude has your change.')).waitFor(STEP), statedAnew, button('Yes, build this')), press: /^Confirm/ },
        { act: 'intent_agree', gone: /^Confirm/m, record: ({ interview }) => interview.agreed !== null },
      );
      const anew = async (page) => {
        const change = named(page, 'button', /^Change Which plants/);
        const own = seen(page.getByLabel(/^Your new answer to/));
        await named(page, 'button', /^Already settled/).waitFor(STEP);
        if ((await change.count()) === 0) await button(/^Already settled/)(page);
        await change.waitFor(STEP);
        if ((await own.count()) === 0) await change.click(STEP);
        await own.fill(NOTE, STEP);
      };
      press(
        { name: 'answer a settled question anew', on: intent, steps: unlessThere('Send the new answer', anew), press: 'Send the new answer' },
        { act: 'intent_answer', gone: /^Send the new answer/m, record: ({ interview }) => interview.branches[0].answer === NOTE },
      );
      press(
        { name: 'take what Claude suggests', on: question, steps: option(), press: /^Answer: / },
        { act: 'intent_answer', gone: /^Answer: /m, record: ({ interview }) => interview.branches[0].state === 'answered' },
      );
      press(
        { name: 'answer in own words', on: question, steps: writeIn('Your own answer', 'Say it in your own words'), press: 'Answer in your own words' },
        { act: 'intent_answer', gone: /^Answer in your own words/m, record: ({ interview }) => interview.branches[0].answer === NOTE },
      );
      // A page that goes before the plugin answers leaves no pick on the device, or the question asked again would show it.
      tools.trial('leave as an answer goes', question, async (page, fault) => {
        await option()(page);
        // It never answers, held in the page: Chrome sends on a call a route holds when it lets go of it before the page is gone.
        await page.evaluate(() => {
          const send = window.fetch;
          window.fetch = (to, ...rest) => (String(to?.url ?? to).includes('/rpc/intent_answer') ? new Promise(() => {}) : send(to, ...rest));
        });
        await button(/^Answer: /)(page);
        await page.close(); // A reload would fail the call, and an answer that failed is kept.
        const next = await tools.open(question);
        await named(next, 'radio').waitFor(STEP);
        if ((await next.getByRole('radio', { checked: true }).count()) > 0) fault('the pick that was sent stands picked again');
      });
      // One that fails is kept: the words are there after a reload.
      for (const [on, steps, send, label] of [[question, writeIn('Your own answer', 'Say it in your own words'), 'Answer in your own words', 'Your own answer'], [intent, anew, 'Send the new answer', /^Your new answer to/]]) {
        tools.trial(`keep the words of an answer that failed, on ${on}`, on, async (page, fault) => {
          await steps(page);
          await page.route('**/rpc/intent_answer', (route) => route.fulfill({ status: 500, json: { ok: false, error: { message: 'The walk made this fail' } } }));
          await button(send)(page);
          await seen(page.getByRole('alert')).waitFor(STEP);
          await page.reload();
          await tools.settled(page);
          if (on === intent) await button(/^Already settled/)(page);
          const kept = seen(page.getByLabel(label));
          if ((await kept.inputValue(STEP)) !== NOTE) fault('the words are gone');
        });
      }
      const drawn = task(round);
      const [shown] = drawn.interview.brainstorm.rounds;
      const withIdea = { ...drawn, interview: { ...drawn.interview, brainstorm: { rounds: [{ ...shown, scenes: [...shown.scenes, { ...shown.scenes[0], name: 'The queue sign', picture: null }] }] } } };
      const pressedOnce = (name) => async (page) => { const toggle = named(page, 'button', name); if ((await toggle.getAttribute('aria-pressed', STEP)) !== 'true') await toggle.click(STEP); };
      press(
        { name: 'send what they think of a round', on: round, steps: inTurn(holding(tools, round, withIdea, 'The queue sign'), pressedOnce(/^More of this/), pressedOnce(/^Draw it/), write('In your own words')), press: 'Send what I think' },
        { act: 'brainstorm_react', gone: /^Send what I think/m, record: ({ interview }) => { const [{ words, scenes }] = interview.brainstorm.rounds; return words === NOTE && scenes.every(({ reaction }) => reaction === 'more'); } },
      );
      press(
        { name: 'say yes to a brainstorm', on: 'ask: the draft of a brainstorm, alone', press: 'Yes, this is what I want' },
        { act: 'brainstorm_agree', gone: /^Yes, this is what I want/m, record: ({ interview }) => interview.agreed !== null },
      );
    },
  },
  'asks-plan': {
    reaches: [`${SHEETS}plan.tsx`, 'bb-plugin-visor/app/Structure.tsx', 'bb-plugin-visor/domains/plan/'],
    walk(tools) {
      const { press } = tools;
      const on = 'ask: the plan';
      press(
        { name: 'approve a plan', on, press: 'Approve the plan' },
        { act: 'plan_decide', gone: /^Approve the plan$/m, record: (task) => approved('plan')(task) && task.steps.length > 0 },
      );
      press(
        { name: 'send a plan back', on, steps: askChanges('What should change'), press: /^Send it back/ },
        { act: 'plan_decide', gone: /^Send it back/m, record: sentBack('plan') },
      );
      neverMind(tools, on, askChanges('What should change'), /^Approve the plan$/m);
      press(
        { name: 'approve a plan with choices', on: 'heavy-plan', steps: async (page) => {
          await seen(page.getByRole('radiogroup')).waitFor(STEP);
          for (const group of await page.getByRole('radiogroup').filter({ visible: true }).all()) await group.getByRole('radio').nth(1).click(STEP);
        }, press: 'Approve the plan' },
        { act: 'plan_decide', gone: /^Approve the plan$/m, record: (task) => approved('plan')(task) && task.plan.choices.every((choice) => choice === 1) },
      );
    },
  },
  'asks-questions': {
    reaches: [`${SHEETS}question.tsx`, `${SHEETS}pick.tsx`, `${SHEETS}parts.tsx`, DECIDED, 'bb-plugin-visor/domains/decisions/'],
    walk(tools) {
      const { press, task, thread } = tools;
      const [on, answer] = ['ask: one question', 'ask: an answer'];
      const own = writeIn('Your answer', 'Say it in your own words');
      press(
        { name: 'answer a question', on, steps: option(/^No/), press: /^Answer: No/ },
        { act: 'decision_answer', gone: /^Answer: /m, record: answered(1) },
      );
      press(
        { name: 'answer a question in own words', on, steps: own, press: 'Answer in your words' },
        { act: 'decision_answer', gone: /^Answer in your words/m, record: answered(null, NOTE) },
      );
      neverMind(tools, on, own, 'Pick one first');
      const takeUp = unlessThere('Take it back', inTurn(option(/^Yes/), button(/^Answer: Yes/), (page) => named(page, 'button', 'Take it back').waitFor(STEP), tools.settled));
      press(
        { name: 'take an answer back', on, steps: takeUp, press: 'Take it back' },
        { act: 'decision_take_back', gone: /^Take it back/m, record: ({ decisions: [first] }) => first.status === 'waiting' },
      );
      press(
        { name: 'go on to the next task', on, steps: takeUp, press: /^Next/ },
        { act: null, at: new RegExp(`^/plugins/visor/task/(?!${thread(on)})`), gone: /^Take it back/m },
      );
      // On a sample of its own, as the sessions of the others still take up what the presses before told them.
      const both = 'it rests on someone no link ends';
      // The open page says to the plugin that the question was in front of the user.
      const tellsNothingSeen = async (page) => {
        await page.route('**/rpc/seen_set', (route) => route.fulfill({ json: { ok: true, result: null } }));
      };
      press(
        { name: 'go on to what else the task asks', on: both, steps: inTurn(tellsNothingSeen, holding(tools, both, { ...task(on), outgoing: MESSAGE }, 'Which rate holds on a refund?', ['outgoing:1']), takeUp), press: /^Next/ },
        { act: null, shows: 'The export works.', gone: /^Take it back/m },
      );
      press(
        { name: 'answer the first of two questions', on: 'ask: two questions', steps: option(/^Yes/), press: /^Answer: Yes/ },
        { act: 'decision_answer', shows: ['Which rate holds on a refund?', 'Pick one first'], record: (now) => answered(0)(now) && now.decisions[1].status === 'waiting' },
      );
      const [first] = task(on).decisions;
      press(
        { name: 'answer a question nothing undoes', on, steps: inTurn(holding(tools, on, { ...task(on), decisions: [{ ...first, reversible: false }] }, 'Cannot be undone'), option(/^Yes/), button(/^Answer: /)), press: /^Confirm/ },
        { act: 'decision_answer', gone: /^Confirm/m, record: answered(0) },
      );
      const before = thread('ask: two questions');
      const earlier = async (page) => {
        const precedent = chiefAnswered(before, first);
        await holding(tools, on, { ...task(on), decisions: [{ ...first, precedent }] }, 'Decided before')(page);
      };
      press(
        { name: 'open the task of an earlier decision', on, steps: earlier, press: (page) => page.locator('p', { hasText: 'settled it' }).getByRole('button') },
        { act: null, at: before, gone: 'Decided before' },
      );
      const changes = async (page) => {
        const precedent = chiefAnswered(before, first);
        const [keeps, ...rest] = first.options;
        await holding(tools, on, { ...task(on), decisions: [{ ...first, precedent, options: [{ ...keeps, replaces: true }, ...rest] }] }, 'It changes what was decided before.')(page);
        await option(/^Yes/)(page);
      };
      press(
        { name: 'answer what changes an earlier decision', on, steps: changes, press: /^Answer: Yes/ },
        { act: 'decision_answer', shows: 'Replaced since', record: answered(0) },
      );
      press(
        { name: 'make an answer task a change task', on: answer, steps: inTurn(holding(tools, answer, { ...task(answer), decisions: [SWITCH] }, 'Keep it an answer task'), option(/^Make it a change task/)), press: /^Answer: Make it a change task/ },
        { act: 'decision_answer', gone: /^Answer: /m, record: ({ kind }) => kind === 'change' },
      );
    },
  },
  'asks-taken-back': {
    reaches: [DECIDED, 'bb-plugin-visor/domains/chief/state.ts'],
    walk(tools) {
      // Each sheet on a sample of its own: a session told of the press before would take the sheet away.
      const decisions = [
        ['the plan', 'ask: the plan', button('Approve the plan'), ({ plan }) => plan.status === 'waiting'],
        ['the report', 'ask: the report, lands by pull request', button(/^Accept/), ({ built }) => built.status === 'waiting'],
        ['the intent', 'ask: the intent written back', button('Yes, build this'), ({ interview }) => interview.agreed === null],
        ['an answer', 'ask: an interview question', inTurn(option(), button(/^Answer: /)), ({ interview }) => interview.branches[0].state === 'open'],
      ];
      // The server refuses a take-back that comes while it still records the answer, which took it 3.5 s once (2026-12-28).
      const taken = (decide) => inTurn(decide, (page) => named(page, 'button', 'Take it back').waitFor(STEP), tools.settled);
      for (const [what, on, decide, record] of decisions) {
        tools.press(
          { name: `take back ${what}`, on, steps: unlessThere('Take it back', taken(decide)), press: 'Take it back' },
          { act: 'decision_take_back', gone: /^Take it back/m, record },
        );
      }
    },
  },
  'asks-decided': {
    reaches: [DECIDED, 'bb-plugin-visor/app/ui/Sheet.tsx', 'bb-plugin-visor/read/did.ts'],
    walk(tools) {
      const { task, trial, settled, rpc, thread } = tools;
      const [question, interview, command, plan, report] = ['ask: one question', 'ask: an interview question', 'ask: a command', 'ask: the plan', 'ask: the report, lands by pull request'].map((on) => ({ on, held: task(on) }));
      const questioned = ({ held }) => (words) => ({ ...held, decisions: held.decisions.map((each, index) => (index === 0 ? { ...each, question: `${words}?` } : each)) });
      const bodyOf = ({ held }, part, change) => ({ ...held, [part]: { ...held[part], body: { ...held[part].body, ...change } } });
      // Claude's take is kept in words of its own, which are not its answer's.
      const PICKS = { take: 'Weekly ones: they dry out first', changes: [{ answer: 'Weekly ones', effect: 'One reminder a week.', isTake: true }, { answer: 'All of them', effect: 'One a day.' }] };
      const interviewed = (words) => ({ ...interview.held, interview: { ...interview.held.interview, branches: interview.held.interview.branches.map((each, index) => (index === 0 ? { ...each, ...PICKS, question: `${words}?` } : each)) } });
      const sheets = [
        ['an interview question', interview, ['', '?'], interviewed, inTurn(option(), button(/^Answer: /))],
        ['a question', question, ['', '?'], questioned(question), inTurn(option(), button(/^Answer: /))],
        ['a command', command, ['', '?'], questioned(command), inTurn(tick, button(/^Run it/))],
        ['a plan', plan, ['Approve the plan to ', '?'], (words) => bodyOf(plan, 'plan', { purpose: words }), button('Approve the plan')],
        ['a report', report, ['Accept ', '?'], (words) => bodyOf(report, 'built', { names: words }), button(/^Accept/)],
      ];
      for (const [what, { on }, asking, record, decide] of sheets) {
        for (const [grows, lines] of Object.entries(ENDS)) {
          trial(`decide ${what} whose title a word takes from ${grows}`, on, async (page, fault) => {
            const words = await wordsThatEnd(page, lines, asking);
            if (words === null) { fault('no title ends at the end of its line'); return; }
            await holding(tools, on, record(words), words)(page);
            const before = await headOf(page);
            await decide(page);
            await named(page, 'button', 'Take it back').or(seen(page.locator('[data-sheet="did"]'))).first().waitFor(STEP);
            await settled(page);
            const after = await headOf(page);
            if (Math.abs(after.first - before.first) > 1) fault(`what stands under the title moved by ${after.first - before.first} px`);
            if (Math.abs(after.space - before.space) > 1) fault(`the space under the title went from ${before.space} to ${after.space} px`);
            if (after.words !== before.words) fault(`the words of the title moved: ${before.words} to ${after.words}`);
          });
        }
      }
      trial('a question answered elsewhere shows that answer, and its time before the record is read', question.on, async (page, fault) => {
        await holding(tools, question.on, question.held, 'Which rate holds on a refund?')(page);
        await option()(page);
        let read = () => {};
        const held = new Promise((done) => { read = done; });
        await page.route('**/rpc/records_all', async (route) => { await held; await route.continue(); });
        await rpc('decision_answer', { threadId: thread(question.on), id: question.held.decisions[0].id, choice: 1, note: null });
        await seen(page.locator('[data-sheet="did"]')).waitFor(STEP);
        const picked = await page.getByRole('radio').filter({ visible: true }).evaluateAll((all) => all.map((each) => each.getAttribute('aria-checked') === 'true'));
        if (picked.join() !== picked.map((_, index) => index === 1).join()) fault(`the options stand as ${picked.join(', ')}, where the second was the answer`);
        if ((await page.getByText(/^Answered at \d/).filter({ visible: true }).count()) === 0) fault('no time shows before the record is read');
        read();
      });
    },
  },
  'asks-commands': {
    reaches: [`${SHEETS}go.tsx`, 'bb-plugin-visor/domains/decisions/'],
    walk(tools) {
      const { press } = tools;
      const on = 'ask: a command';
      const decline = writeIn('What should Claude do instead?', 'Do not run it');
      press(
        { name: 'run a command', on, steps: tick, press: /^Run it/ },
        { act: 'decision_answer', gone: /^Run it/m, record: answered(0), calls: /^acli jira workitem transition --key SHOP-12/ },
      );
      press(
        { name: 'do not run a command', on, steps: decline, press: 'Do not run it' },
        { act: 'decision_answer', gone: /^Do not run it/m, record: answered(1, NOTE) },
      );
      neverMind(tools, on, decline, 'Tick it first');
      tools.trial('press before the tick', on, async (page, fault) => {
        const focused = () => page.evaluate(() => document.activeElement?.closest('[data-target]') !== null);
        if (await focused()) fault('the row to tick has the focus before the press');
        // It is marked disabled and still takes a press, which Playwright would wait to see enabled.
        const first = seen(page.getByRole('button', { name: 'Tick it first' }));
        await (tools.phone ? first.tap({ force: true, ...STEP }) : first.click({ force: true, ...STEP }));
        if (!(await focused())) fault('the row to tick does not take the focus');
      });
    },
  },
  'asks-report': {
    reaches: [`${SHEETS}built.tsx`, 'bb-plugin-visor/app/DecidedLines.tsx', 'bb-plugin-visor/app/BuiltSections.tsx', 'bb-plugin-visor/domains/build/', 'bb-plugin-visor/domains/landing/'],
    walk(tools) {
      const { press, task, width } = tools;
      const [byPull, onMain, stopped] = ['ask: the report, lands by pull request', 'ask: the report, lands on main', 'on main: stopped'];
      // What decides nothing comes first: a session told of a decision takes the sheet away while it works.
      neverMind(tools, byPull, askChanges('Note'), /^Ask for changes/m);
      press(
        { name: 'accept a report that lands by pull request', on: byPull, press: /^Accept/ },
        { act: 'built_decide', gone: /^Ask for changes/m, record: approved('built') },
      );
      const { built } = task(byPull);
      const unmet = { ...task(byPull), built: { ...built, body: { ...built.body, doneWhen: built.body.doneWhen.map((each) => ({ ...each, met: false, proof: 'The export lost a price.' })) } } };
      press(
        { name: 'accept a report with a line not met', on: byPull, steps: inTurn(holding(tools, byPull, unmet, 'Accept with 1 not met'), button(/^Accept with 1 not met/)), press: /Confirm/ },
        { act: 'built_decide', gone: /^Ask for changes/m, record: approved('built') },
      );
      press(
        { name: 'send a report back', on: byPull, steps: askChanges('Note'), press: /^Send it back/ },
        { act: 'built_decide', gone: /^Send it back/m, record: sentBack('built') },
      );
      const [asked] = task('ask: one question').decisions;
      // On a sample of its own: a question that stops waiting holds the report until the session read its answer. Never a
      // finished one: the plugin closes that once it reads the rest of the session the walk before this one stopped.
      const overruled = 'the next step waits on someone, no link';
      const chose = { ...task(byPull), decisions: [{ ...asked, status: 'answered', answeredBy: 'chief', choice: 0, answeredAt: Date.now() }] };
      press(
        { name: 'decide what the chief decided', on: overruled, steps: async (page) => { chiefAnswered(tools.thread(overruled), asked); await holding(tools, overruled, chose, 'Decided for you')(page); }, press: 'Decide it myself' },
        { act: 'chief_overrule', gone: 'Decide it myself', record: ({ decisions: [first] }) => first.status === 'waiting' },
      );
      // A landing goes on after its press, and writes on the task then: no other press begins on the same sample meanwhile.
      const lands = width === 'desk' ? [onMain, 'on main: blocked, the session rests', stopped] : ['the report was sent back, at rest', 'on main: landed', 'on main: stopped, waits on a fix'];
      const at = (index, record, shows) => holding(tools, lands[index], record, shows);
      press(
        { name: 'accept a report that lands on main', on: lands[0], steps: inTurn(at(0, task(onMain), 'Accept and merge into main'), button(/^Accept and merge into main/)), press: /Confirm/ },
        { act: 'built_decide', gone: /^Ask for changes/m, record: approved('built') },
      );
      for (const [index, label, act] of [[1, 'Let Claude fix it', 'land_fix'], [2, 'Try again as it is', 'land_again']]) {
        press(
          { name: `${label.toLowerCase()}, a landing that stopped`, on: lands[index], steps: inTurn(at(index, task(stopped), 'How far it got'), option(new RegExp(`^${label}`)), button(`Go on: ${label}`)), press: /Confirm/ },
          { act, gone: /^Confirm/m, record: ({ land }) => land?.ranBy === 'user' },
        );
      }
    },
  },
  'asks-answer': {
    reaches: [`${SHEETS}agree.tsx`, 'bb-plugin-visor/app/AnswerParts.tsx', 'bb-plugin-visor/app/mockup.ts', 'bb-plugin-visor/domains/build/'],
    walk(tools) {
      const { press, task } = tools;
      const on = 'ask: an answer';
      /** The plugin ends the task a moment after the answer is agreed: the next test opens it again. */
      const ends = (sample) => () => tools.until(async () => (await tools.threadOf(tools.thread(sample))).archivedAt !== null);
      const more = writeIn('Ask something else about it', 'Ask something else about it');
      const saying = (fields) => ({ ...task(on), answer: { ...task(on).answer, body: { ...task(on).answer.body, ...fields } } });
      const change = 'Add a sign-in link';
      press(
        { name: 'end the task on its answer', on, press: /^End the task/ },
        { act: 'answer_decide', gone: /^End the task/m, record: approved('answer'), kept: ends(on) },
      );
      press(
        { name: 'ask something else about an answer', on, steps: more, press: 'Send it to Claude' },
        { act: 'answer_decide', gone: /^Send it to Claude/m, record: sentBack('answer') },
      );
      neverMind(tools, on, unlessThere('Never mind', button('Ask something else about it')), 'Ask something else about it');
      const mockups = [{ file: 'one.html', caption: 'A link' }, { file: 'two.html', caption: 'A code' }];
      /** The first mockup stands in the thread's storage folder. The second does not, and its press says so. */
      let pressedOn = null;
      const drawnOne = async (page) => {
        pressedOn = page;
        const storage = path.join(process.env.PRESS_WALK_ROOT, 'data/thread-storage', tools.thread(on));
        fs.mkdirSync(storage, { recursive: true });
        fs.writeFileSync(path.join(storage, 'one.html'), '<h1>A link</h1>');
        await holding(tools, on, saying({ mockups }), 'How it would look')(page);
      };
      press(
        { name: 'look at another mockup', on, steps: holding(tools, on, saying({ mockups }), 'How it would look'), press: (page) => page.getByRole('radio', { name: 'A code', checked: false }) },
        { act: null, shows: 'two.html' },
      );
      press(
        { name: 'open a mockup larger', on, steps: drawnOne, press: 'Open it larger' },
        { act: null, shows: ['one.html', 'Raw'], gone: 'did not load', kept: () => seen(pressedOn.frameLocator('iframe[title="one.html"]').getByRole('heading', { name: 'A link' })).waitFor(STEP) },
      );
      press(
        { name: 'build what an answer leads to', on, steps: holding(tools, on, saying({ change }), change), press: new RegExp(`^${change}`) },
        { act: 'answer_build', gone: /^End the task/m, record: ({ kind }) => kind === 'change' },
      );
      press(
        { name: 'end the task and build nothing', on, steps: holding(tools, on, saying({ change }), change), press: /^End the task/ },
        { act: 'answer_decide', gone: /^End the task/m, record: approved('answer'), kept: ends(on) },
      );
    },
  },
  'asks-pulls': {
    reaches: [`${SHEETS}open.tsx`, `${SHEETS}merge.tsx`, `${SHEETS}post.tsx`, `${SHEETS}ticked.tsx`, `${SHEETS}changes.tsx`, 'bb-plugin-visor/domains/pulls/'],
    walk(tools) {
      const { press, task } = tools;
      const [open, post, merge] = ['ask: one pull request draft', 'ask: a reply to post', 'ask: a merge'];
      giveOrigin('shop');
      const { pulls } = task(open);
      const [draft] = pulls.body.pulls;
      const drafts = (...held) => ({ ...task(open), pulls: { ...pulls, body: { pulls: held } } });
      const whole = { ...draft, body: 'The shop exports its entries.' };
      press(
        { name: 'open a pull request', on: open, steps: inTurn(holding(tools, open, drafts(whole), whole.body), tick), press: 'Open the pull request' },
        { act: 'pulls_decide', gone: /^Ask for changes/m, record: (now) => approved('pulls')(now) && now.opened.length === 1, calls: /^gh pr create/ },
      );
      press(
        { name: 'send a pull request draft back', on: open, steps: askChanges('What to change'), press: /^Send it back/ },
        { act: 'pulls_decide', gone: /^Send it back/m, record: sentBack('pulls') },
      );
      neverMind(tools, open, askChanges('What to change'), 'Tick it first');
      press(
        { name: 'leave one pull request out', on: open, steps: holding(tools, open, drafts(whole, { ...whole, repo: 'kit' }), 'Open 2 pull requests'), press: 'Leave out the pull request of kit' },
        { act: null, shows: ['Put it back', 'Open the pull request'] },
      );

      press(
        { name: 'post a reply', on: post, steps: tick, press: /^Post / },
        { act: 'replies_decide', gone: /^Ask for changes/m, record: approved('replies'), calls: /^gh api graphql .*mutation/ },
      );
      press(
        { name: 'send replies back', on: post, steps: askChanges('What to change'), press: /^Send it back/ },
        { act: 'replies_decide', gone: /^Send it back/m, record: sentBack('replies') },
      );
      neverMind(tools, post, askChanges('What to change'), 'Tick it first');
      const { replies } = task(post);
      const two = { ...task(post), replies: { ...replies, body: { ...replies.body, replies: [...replies.body.replies, { thread: 't2', where: 'b.ts:2', comment: 'y', reply: 'Left as it is.' }] } } };
      press(
        { name: 'post one reply of two', on: post, steps: inTurn(holding(tools, post, two, 'Left as it is.'), button('Leave out the reply on b.ts:2'), tick), press: 'Post 1 reply' },
        { act: 'replies_decide', gone: /^Ask for changes/m, record: (now) => approved('replies')(now) && now.replies.kept.join() === 'true,false' },
      );

      const [opened] = task(merge).opened;
      const pull = (fields) => ({ ...task(merge), opened: [{ ...opened, base: 'main', head: `abc${opened.number}`, ...fields }] });
      refused(tools, 'read GitHub before a merge', merge, button('Read GitHub'), 'Not everything was read: GitHub shows no shop pull request', { still: 'Not yet' });
      // This pull request is read, and another of the same task is not.
      const readsOne = async (page) => {
        await page.route('**/rpc/pulls_refresh', async (route) => {
          const drawn = page.waitForResponse(/rpc\/task_get$/, STEP);
          await tools.set(merge, { ...task(merge), opened: [{ ...opened, readAt: Date.now() }] });
          await drawn;
          await page.waitForTimeout(APART_MS);
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ ok: false, error: { message: 'The kit pull request was not read' } }) });
        });
        await button('Read GitHub')(page);
      };
      refused(tools, 'read GitHub, which gives one pull request of two', merge, readsOne, 'Not everything was read: The kit pull request was not read', { still: 'Not yet' });
      refused(tools, 'merge a pull request', merge, inTurn(holding(tools, merge, pull({}), 'Tick it first'), tick, button('Merge into main')), 'GitHub shows no shop pull request for the branch', { still: 'Tick it first' });
      press(
        { name: 'put a merge off', on: merge, press: 'Not yet' },
        { act: null, shows: 'Defer until' },
      );
      // gh says the text the page shows, or the plugin writes over nothing.
      const onGitHub = () => {
        const kept = path.join(process.env.PRESS_WALK_ROOT, 'pulls');
        fs.mkdirSync(kept, { recursive: true });
        const [url, held] = Object.entries(JSON.parse(fs.readFileSync(`${kept}.json`, 'utf8'))).find(([each]) => each === opened.url);
        fs.writeFileSync(path.join(kept, `${opened.number}.json`), JSON.stringify({ ...held, url, title: 'feat: another export', body: whole.body }));
      };
      const differing = holding(tools, merge, { ...pull({ differs: { title: 'feat: another export', body: null, reviewers: [], refused: null } }), pulls: { ...task(merge).pulls, body: { pulls: [whole] } } }, 'feat: another export');
      press(
        { name: 'leave a pull request as it is', on: merge, steps: differing, press: 'Leave it as it is' },
        { act: 'pull_update', gone: /^Leave it as it is/m, record: (now) => now.opened[0].differs === null },
      );
      press(
        { name: 'update a pull request', on: merge, steps: inTurn(onGitHub, differing, tick), press: 'Update the pull request' },
        { act: 'pull_update', gone: /^Leave it as it is/m, record: (now) => now.opened[0].differs === null, calls: /^gh pr edit/ },
      );
    },
  },
  'asks-message': {
    reaches: [`${SHEETS}send.tsx`],
    walk(tools) {
      const { press, task } = tools;
      const on = 'every step done, no report';
      const drafted = holding(tools, on, { ...task(on), outgoing: MESSAGE }, MESSAGE.body.text);
      press(
        { name: 'do not send a message', on, steps: drafted, press: 'Do not send it' },
        { act: 'outgoing_decide', gone: /^Do not send it/m, record: ({ outgoing }) => outgoing?.status !== 'waiting' },
      );
      press(
        { name: 'keep an edit of a message', on, steps: inTurn(drafted, button('Edit the text'), write('The message')), press: 'Keep this text' },
        { act: null, shows: [NOTE, 'Edit the text'], gone: 'Keep this text' },
      );
      // It may have been posted, so it does not wait again.
      refused(tools, 'send a message', on, inTurn(drafted, tick, button(/^Send it to/)), /the message may be posted/, { gone: 'Do not send it' });
    },
  },
};
