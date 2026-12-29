// craftOf's rule "twice": two rows of the task list can stand in the same state, and a sheet that says one line in two
// places is still named.
// Run: node --test ui-gallery/twice.test.mjs (it needs the gallery's node_modules and Chrome).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { craftOf } from './checks.mjs';

const STATE = 'Closed before it landed';
/** A row of the task list, with the attributes the rule reads (app/ui/TaskRow.tsx): a short row has its state in its fact alone. */
const row = (name, { fact = '9 min', say = null }) => `<div data-task-row="asks"><div data-row-name>${name}</div><div data-row-fact>${fact}</div>${say === null ? '' : `<div data-row-say>${say}</div>`}</div>`;
const list = (...rows) => `<div data-list-flat>${rows.join('')}</div>`;

async function twiceIn(t, inside) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.setContent(`<div data-bb-plugin="visor"><div data-sheet><div data-sheet-body>${inside}</div></div></div>`);
  return (await craftOf(page, true)).filter((each) => each.rule === 'twice').map((each) => each.label);
}

test('two rows in the same state are no line said twice', async (t) => {
  assert.deepEqual(await twiceIn(t, list(row('Fix double bookings', { say: STATE }), row('Export the prices', { say: STATE }))), []);
  assert.deepEqual(await twiceIn(t, list(row('Price table', { fact: 'fixing its checks' }), row('Receipt', { fact: 'fixing its checks' }))), []);
});

test('a row that says its state twice is named', async (t) => {
  assert.deepEqual(await twiceIn(t, list(row('Export the prices', { fact: STATE, say: STATE }))), [STATE]);
});

test('a line on the sheet and in a row, and one name in two rows, are named', async (t) => {
  assert.deepEqual(await twiceIn(t, `<p>${STATE}</p>${list(row('Export the prices', { say: STATE }))}`), [STATE]);
  assert.deepEqual(await twiceIn(t, list(row('Export the prices', { say: STATE }), row('Export the prices', { say: 'Step 1 of 2' }))), ['Export the prices']);
});
