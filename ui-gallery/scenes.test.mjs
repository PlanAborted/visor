// A gallery run after a fix draws the scene that failed first, then once the passes the fix reaches, and leaves out the
// rest (scenes.mjs). Each test holds a checkout of its own with one file per surface, and scenes that draw nothing but log
// their names.
// Run: node --test ui-gallery/scenes.test.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { SURFACE_ROOTS, openScenes } from './scenes.mjs';

const SPILL = { file: 'desktop/b.png', kind: 'desktop', surface: 'reviews', name: 'b', variant: 'seen' };
const read = (overflow = []) => ({ overflow, emptyContrast: [], small: [], zoom: [], cut: [], heading: [], order: [], doubled: [], hostSpill: [] });

/** A checkout whose app/ holds each surface's files, each importing app/ui.tsx, and a run() over three scenes. */
function gallery(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'scenes-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const write = (file, text) => { fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true }); fs.writeFileSync(path.join(root, file), text); };
  for (const { from, alone = [] } of Object.values(SURFACE_ROOTS)) for (const name of [...from, ...alone]) write(`bb-plugin-visor/app/${name}.tsx`, 'import "./ui";\n');
  write('bb-plugin-visor/app/ui.tsx', 'export const gap = 1;\n');
  write('bb-plugin-visor/app/Rail.tsx', 'export const rail = 1;\n');
  const git = (...args) => execFileSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args]);
  git('init', '-q', '-b', 'main'); git('add', '-A'); git('commit', '-qm', 'base');
  const record = path.join(root, '.git', 'passes');
  const began = path.join(root, '.git', 'began');
  /** Draws the scenes a (overview), b (reviews) and c (chief), each by its function when `draws` names one; gives back the order. */
  async function run(draws = {}, env = {}) {
    const order = [];
    fs.writeFileSync(began, '');
    Object.assign(process.env, { UI_GALLERY_PASSES: root, UI_GALLERY_SINCE: began, UI_GALLERY_BASELINE: '', ...env });
    const scenes = openScenes({ mode: 'fast', pluginDir: path.join(root, 'bb-plugin-visor'), version: 'v1', seeded: { steps: {}, pictures: {} }, out: root });
    await scenes.waves(async () => {
      for (const [name, surface] of [['a', 'overview'], ['b', 'reviews'], ['c', 'chief']]) {
        await scenes.scene(name, [surface], async () => { order.push(name); await draws[name]?.(scenes); });
      }
    });
    return { order: order.join(' '), notes: scenes.rests().join('\n'), scenes };
  }
  return { root, write, record, run };
}
const breaks = ({ failures }) => { failures.push('no capture: b'); };

test('the next run draws the scene that failed first, then once the pass the fix reaches', async (t) => {
  const { write, run } = gallery(t);
  assert.equal((await run({ b: breaks })).order, 'a b c');
  write('bb-plugin-visor/app/OverviewPage.tsx', 'import "./ui"; // the fix\n');
  const fixed = await run();
  assert.equal(fixed.order, 'b a');
  assert.deepEqual(fixed.scenes.times.map(({ label }) => label), ['b', 'a']);
  assert.match(fixed.notes, /1 scenes passed on the same files in the runs of [0-9-]+ [0-9:]+ [0-9a-f]+, and were not drawn/);
  assert.equal((await run()).order, '');
});

test('a fix in a shared component draws every pass again, and one in a file no surface imports does too', async (t) => {
  const { write, run } = gallery(t);
  await run();
  write('bb-plugin-visor/app/ui.tsx', 'export const gap = 2;\n');
  assert.equal((await run()).order, 'a b c');
  write('bb-plugin-visor/app/Rail.tsx', 'export const rail = 2;\n');
  assert.equal((await run()).order, 'a b c');
});

test('the passes a fix reaches wait while a scene fails, unless the baseline of main fails there too', async (t) => {
  const { root, write, run } = gallery(t);
  await run({ b: breaks });
  write('bb-plugin-visor/app/OverviewPage.tsx', 'import "./ui"; // a fix that misses\n');
  const missed = await run({ b: breaks });
  assert.equal(missed.order, 'b');
  assert.match(missed.notes, /1 scenes passed before a file they reach changed, and wait/);
  const baseline = path.join(root, '.git', 'report.md');
  fs.writeFileSync(baseline, '# UI gallery\n\n- no capture: b\n');
  assert.equal((await run({ b: breaks }, { UI_GALLERY_BASELINE: baseline })).order, 'b a');
});

test('a scene passes only when the checks find nothing on its captures', async (t) => {
  const { run } = gallery(t);
  await run({ b: ({ captures }) => { captures.push({ ...SPILL, read: read([{ what: 'div', label: 'Go', by: 3 }]) }); } });
  assert.equal((await run({ b: ({ captures }) => { captures.push({ ...SPILL, read: read() }); } })).order, 'b');
  assert.equal((await run()).order, '');
});

test('a failure from a page event, outside every scene, fails the scene being drawn', async (t) => {
  const { run } = gallery(t);
  let event;
  const outside = new Promise((done) => { event = done; });
  let target;
  const heard = outside.then(() => target.failures.push('crashed: a read of the plugin'));
  await run({ b: async (scenes) => { target = scenes; event(); await heard; } });
  assert.equal((await run()).order, 'b');
});

test('a failure that comes while no scene is drawn takes back the passes of the run', async (t) => {
  const { run } = gallery(t);
  const { scenes } = await run();
  scenes.failures.push('crashed: a late read of the plugin');
  assert.equal((await run()).order, 'a b c');
});

test('a pass is written as its scene ends, and none on a run that keeps no record', async (t) => {
  const { record, run } = gallery(t);
  let held = '';
  await run({ c: () => { held = fs.readFileSync(record, 'utf8'); } });
  assert.match(held, /\tfast\/a\n.*\tfast\/b\n$/);
  assert.equal((await run({}, { UI_GALLERY_PASSES: '' })).order, 'a b c');
  assert.equal(fs.readFileSync(record, 'utf8').split('\n').length, 4);
});
