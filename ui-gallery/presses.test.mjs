// The list of presses (practice/presses.mjs, practice/list.mjs): each press of the code is on it, its mark tells the browser
// which one ran, and a press or a reason that the code and the walks do not agree on shows.
// Run: node --test ui-gallery/presses.test.mjs
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { after, test } from 'node:test';
import { pressesOf } from './practice/presses.mjs';

const here = import.meta.dirname;
const root = mkdtempSync(join(tmpdir(), 'presses-'));
after(() => rmSync(root, { recursive: true, force: true }));
const plugin = join(root, 'plugin');
mkdirSync(join(plugin, 'app'), { recursive: true });
symlinkSync(join(here, '..', 'bb-plugin-visor', 'node_modules'), join(plugin, 'node_modules'));
writeFileSync(join(plugin, 'package.json'), '{}');
writeFileSync(join(plugin, 'app', 'row.tsx'), `
export function Row({ onClick, save, url }) {
  return <div onKeyDown={walk}>
    <button onClick={onClick}>Passed on</button>
    <button onClick={save}>Keep it</button>
    <button aria-label="Close" onClick={() => shut()}><Icon /></button>
    <button onClick={save}>Keep it</button>
    <a href={url}>Open the pull request</a>
  </div>;
}
`);
writeFileSync(join(plugin, 'app', 'menu.ts'), `
export const holdAction = {
  title: "Hold",
  item: ({ rpc, on, label }) => on
    ? { label: "Resume", run: async () => rpc.call("go_on") }
    : [{ label, run: () => rpc.call("task_hold") }, { label: "Off", disabled: true, run: () => undefined }],
};
export const reads = { run: (key) => key };
`);
const KEEP = 'app/row.tsx#Row onClick "Keep it"';
const ITEMS = ['app/menu.ts#holdAction run "Resume"', 'app/menu.ts#holdAction run "label"'];
const IDS = [...ITEMS, KEEP, 'app/row.tsx#Row onClick "Close"', `${KEEP} (2)`, 'app/row.tsx#Row href "Open the pull request"'];

test('each press of the code has an id of its own, an item of bb\'s menus too, and one passed on, a key or a disabled item has none', () => {
  assert.deepEqual(pressesOf(plugin).map(({ id }) => id), IDS);
});

test('a marked press says its id, then does what it did, and stays one function', () => {
  const copy = join(root, 'copy');
  execFileSync('cp', ['-R', plugin, copy]);
  execFileSync('node', [join(here, 'practice/presses.mjs'), 'mark', copy]);
  const marked = readFileSync(join(copy, 'app/row.tsx'), 'utf8');
  for (const id of IDS.filter((each) => !ITEMS.includes(each))) assert.ok(marked.includes(`__press(${JSON.stringify(id)}, (`), id);
  const menu = readFileSync(join(copy, 'app/menu.ts'), 'utf8');
  for (const id of ITEMS) assert.ok(menu.includes(`run: (globalThis as any).__press(${JSON.stringify(id)}, (`), id);
  const said = [];
  globalThis.visorPressed = (id) => said.push(id);
  new Function(stripTypeScriptTypes(marked.slice(0, marked.indexOf('\nexport function')), { mode: 'transform' }))();
  const save = (by) => said.push(`saved ${by}`);
  const wrapped = globalThis.__press(KEEP, save);
  wrapped('user');
  assert.deepEqual(said, [KEEP, 'saved user']);
  assert.equal(globalThis.__press(KEEP, save), wrapped);
  assert.equal(globalThis.__press(KEEP, undefined), undefined);
});

/** The list as printed, with this walk's file and what its last run tried. */
function listed(walk, results) {
  const folder = mkdtempSync(join(root, 'list-'));
  mkdirSync(join(folder, 'walk'));
  mkdirSync(join(folder, 'tried'));
  writeFileSync(join(folder, 'walk', 'area.mjs'), walk);
  writeFileSync(join(folder, 'tried', 'rows.json'), JSON.stringify({ results }));
  writeFileSync(join(folder, 'states.json'), JSON.stringify({ seeds: { a: { state: 'ask: the plan' } }, uncovered: [{ state: 'the session stops', reason: 'it stops at once' }] }));
  return spawnSync('node', [join(here, 'practice/list.mjs'), plugin, join(folder, 'walk'), join(folder, 'tried'), join(folder, 'states.json')], { encoding: 'utf8' });
}

test('the list says of each press and state what was tried, why not, or that it is left out', () => {
  const { stdout, status } = listed(`export const screens = { rows: {} }; export const uncovered = { ${JSON.stringify(IDS.at(-1))}: 'it leaves bb' };`,
    [{ width: 'phone', kind: 'press', on: 'ask: the plan', ok: true, pressed: [KEEP] }, { width: 'desk', kind: 'press', on: 'ask: the plan', ok: false, pressed: [KEEP] }]);
  assert.equal(status, 0);
  assert.match(stdout, /Presses: 6 in the code, 1 tried, 1 not covered, 4 left out/);
  assert.match(stdout, /tried +Row onClick "Keep it" +\[rows phone, rows desk \(a fault\)\]/);
  assert.match(stdout, /LEFT OUT +Row onClick "Close"\n/);
  assert.match(stdout, /not covered +Row href "Open the pull request" +\[it leaves bb\]/);
  assert.match(stdout, /States: 2 in the code, 1 tried, 1 not covered, 0 left out/);
});

test('a reason for a press the code no longer holds fails the list, and a walk that is gone tried nothing', () => {
  const { stdout, status } = listed(`export const screens = { others: {} }; export const uncovered = { 'app/row.tsx#Row onClick "Gone"': 'x' };`, [{ width: 'desk', kind: 'press', on: 'ask: the plan', ok: true, pressed: [KEEP] }]);
  assert.equal(status, 1);
  assert.match(stdout, /no longer holds: app\/row\.tsx#Row onClick "Gone"/);
  assert.match(stdout, /Presses: 6 in the code, 0 tried/);
});
