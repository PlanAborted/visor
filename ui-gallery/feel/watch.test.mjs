// What watch.mjs sees, on a small page made for it in Chrome: a press that answers at once and one that answers late, a sign
// that flashes and one that stays, what moves by itself and what a press moves.
// Run: node --test ui-gallery/feel/*.test.mjs
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium } from '@playwright/test';
import { isFlash, isLate } from './report.mjs';
import { watch } from './watch.mjs';

/** The page's clock moves by hand, a frame at a time, so a busy Mac changes no number: each is right to two frames. */
const FRAMES_MS = 34;
const STARTS = 1000;
const HOLD_MS = 90;
const PAGE = `<style>button { display: block; background: rgb(1, 1, 1); } #tints:active { background: rgb(9, 9, 9); } #marks:active::after { content: "."; }</style>
<div data-sidebar="sidebar"><div data-bb-plugin="visor"><p id="side">list</p></div></div>
<div data-bb-plugin="visor">
  <div id="top"></div>
  <button id="tints">Tints</button><button id="marks">Marks</button><button id="late">Late</button><button id="dead">Dead</button>
  <div data-list-flat><button id="row">Row</button><p id="other">A task</p></div>
  <p id="said"></p><p id="below">What stands below</p>
  <div data-bb-plugin="navigation"><div id="over"></div><p id="rail">A part of another plugin</p></div>
</div>`;

let browser;
before(async () => { browser = await chromium.launch({ channel: 'chrome' }); });
after(() => browser.close());

/** The page with a script of its own, one press of a thing held down as a hand holds it, and what was seen once `until` ms are over. */
async function pressed(id, script, { end = {}, until = 0, byHand = true } = {}) {
  const page = await browser.newPage();
  const pass = (ms) => (byHand ? page.clock.runFor(ms) : page.waitForTimeout(ms));
  if (byHand) await page.clock.install({ time: 0 });
  await page.addInitScript(watch);
  await page.route('http://feel.test/', (route) => route.fulfill({ contentType: 'text/html', body: PAGE }));
  await page.goto('http://feel.test/');
  if (byHand) await page.clock.pauseAt(STARTS);
  await page.evaluate(script);
  const thing = page.locator(`#${id}`);
  await thing.hover();
  const held = await thing.evaluate((each, wanted) => window.feel.arm(each, wanted), end);
  await pass(FRAMES_MS);
  await page.mouse.down();
  await pass(HOLD_MS);
  await page.mouse.up();
  await pass(until + 2 * FRAMES_MS);
  const seen = await page.evaluate(() => window.feel.read());
  await page.close();
  return { ...seen, held, by: 'finger' };
}
const near = (ms, wanted) => assert.ok(ms !== null && Math.abs(ms - wanted) <= FRAMES_MS, `${ms} ms is not about ${wanted}`);

test('a thing that tints under the finger answers at once, by its own look or by what CSS draws on it', async () => {
  for (const id of ['tints', 'marks']) {
    const seen = await pressed(id, '');
    near(seen.answered, 0);
    assert.equal(seen.where, 'what was pressed');
    assert.equal(isLate(seen), false);
    assert.ok(seen.plain > seen.tinted, 'the tint leaves with the finger');
  }
});

test('a press answers when the page does, its end is timed apart, and a dead one never answers', async () => {
  const seen = await pressed('late', `late.onclick = () => { setTimeout(() => { said.textContent = 'Half'; }, 200); setTimeout(() => { said.textContent = 'Whole'; }, 500); }`, { end: { shows: 'Whole' }, until: 600 });
  near(seen.answered, HOLD_MS + 200);
  near(seen.ended, HOLD_MS + 500);
  assert.equal(seen.where, 'the page');
  assert.equal(seen.held, false);
  assert.equal(isLate(seen), true);
  const dead = await pressed('dead', `dead.onclick = () => { side.textContent = 'another task'; }`, { until: 100 });
  assert.equal(dead.answered, null, 'the sidebar changes for other reasons');
  assert.equal(isLate(dead), true);
  const row = await pressed('row', `row.onpointerdown = () => { other.textContent = 'another task'; }; row.onclick = () => { said.textContent = 'Opened'; }`);
  near(row.answered, HOLD_MS);
});

test('an end that already holds is said before the press', async () => {
  assert.equal((await pressed('dead', '', { end: { shows: 'What stands below' } })).held, true);
});

test('a sign that goes at once is a flash, one that stays is none, and one that still shows has no end', async () => {
  const shows = (ms) => `late.onclick = () => { said.textContent = 'Working…'; ${ms ? `setTimeout(() => { said.textContent = ''; }, ${ms});` : ''} }`;
  const [short] = (await pressed('late', shows(120), { until: 200 })).signs;
  near(short.ms, 120);
  assert.equal(short.sign, 'Working…');
  assert.equal(isFlash(short), true);
  const [long] = (await pressed('late', shows(400), { until: 450 })).signs;
  near(long.ms, 400);
  assert.equal(isFlash(long), false);
  const [on] = (await pressed('late', shows(null))).signs;
  assert.equal(on.over, false);
  assert.equal(isFlash(on), false);
});

// Chrome times a jump by its own clock, so this one waits.
test('what moves by itself is a jump, and what a press moves is none', async () => {
  const pushes = (ms) => `late.onclick = () => { setTimeout(() => { document.getElementById('top').style.height = '40px'; }, ${ms}); }`;
  const [jump] = (await pressed('late', pushes(700), { until: 800, byHand: false })).jumps;
  assert.equal(jump.px, 40);
  assert.ok(jump.at >= HOLD_MS + 700, `${jump.at} ms after the press`);
  const [aside] = (await pressed('late', `late.onclick = () => { setTimeout(() => { below.style.marginLeft = '30px'; }, 700); }`, { until: 800, byHand: false })).jumps;
  assert.equal(aside.px, 30);
  const pushesRail = `late.onclick = () => { setTimeout(() => { over.style.height = '40px'; }, 700); }`;
  assert.deepEqual((await pressed('late', pushesRail, { until: 800, byHand: false })).jumps, [], 'what moves in another plugin is not of visor');
  assert.deepEqual((await pressed('late', pushes(50), { until: 200, byHand: false })).jumps, []);
});
