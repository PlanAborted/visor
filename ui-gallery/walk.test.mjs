// The press tests find the faults they are there for, on a page of this test's own: a press that ends nowhere, a dead one, one
// that names no act, one with no mark under the finger, one that is not stored, a page read too soon, and a run the time cut to nothing. A fault names its press and leaves its trace.
// It needs the installed Chrome. Run: node --test ui-gallery/walk.test.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';

const HERE = import.meta.dirname;
const root = mkdtempSync(join(tmpdir(), 'walk-'));
/** Each button by what it does. `send` makes the plugin's call. */
const PAGE = `<!doctype html><div data-bb-plugin="visor"><p id="said">Nothing yet</p><div id="buttons"></div></div><script>
const said = document.getElementById('said'), buttons = document.getElementById('buttons');
const WORKS = 'Working\\u2026';
const send = (name) => fetch('/api/v1/plugins/visor/rpc/' + name + '?' + location.pathname + (innerWidth < 1440 ? ' phone' : ' desk'), { method: 'POST' });
const button = (does) => { const b = document.createElement('button'); b.textContent = 'Save'; b.onclick = () => { window.visorPressed?.('Save'); does(b); }; buttons.append(b); };
if (!location.pathname.endsWith('unmarked')) addEventListener('pointerdown', (event) => event.target.setAttribute('data-pressed', ''));
const late = () => { said.textContent = 'Reading the tasks\\u2026'; setTimeout(() => send('tasks_all').then(() => { said.textContent = 'The task is drawn'; }), 1500); };
const DOES = {
  saves: () => button(() => send('save').then(() => { said.textContent = 'Saved'; })),
  unmarked: () => button(() => send('save').then(() => { said.textContent = 'Saved'; })),
  loses: () => button(() => send('save')),
  works: () => button((b) => { b.textContent = WORKS; send('late').then(() => { b.textContent = 'Saved'; }); }),
  redraws: () => button((b) => { b.textContent = WORKS; send('save'); setTimeout(() => { b.textContent = 'Save'; }, 1500); }),
  rereads: () => button(() => { said.textContent = 'Saved'; const again = () => send('slow').then(again); again(); setTimeout(again, 100); }),
  flashes: () => button(() => { said.textContent = 'Saved'; setTimeout(() => { said.textContent = 'Nothing more'; }, 500); send('late'); }),
  hides: () => button(() => { said.textContent = 'Saved'; send('save'); }),
  forgets: () => button(() => send('forget').then(() => { said.textContent = 'Saved'; })),
  refused: () => button(() => { said.textContent = 'Saved'; send('refuse'); }),
  mute: () => button(() => { said.textContent = 'Saved'; send('mute'); }),
  other: () => button(() => { said.textContent = 'Saved'; send('forget'); }),
  dead: () => button(() => {}),
  late,
  busy: () => { said.textContent = 'The task is drawn'; const again = () => send('slow').then(again); again(); setTimeout(again, 100); },
};
DOES[location.pathname.split('/').pop()]?.();
</script>`;
/** How long the read of a page that never stops reading takes: two of them side by side leave no quiet between. */
const SLOW_MS = 300;
/** How long each call waits for its answer. late: well past the first look at the page. mute: past the time a press has to end. */
const ANSWERS_MS = { slow: SLOW_MS, late: 1000, mute: 11_000 };
/** What the server stored, by the page and the width that asked. */
const stored = new Set();
const server = createServer(async (request, response) => {
  const { pathname, search } = new URL(request.url, 'http://127.0.0.1');
  const isCall = pathname.startsWith('/api/');
  const call = pathname.split('/').pop();
  const by = decodeURIComponent(search.slice(1));
  if (pathname === '/stored') return void response.end(String(stored.has(by)));
  await new Promise((done) => { setTimeout(done, isCall ? ANSWERS_MS[call] ?? 0 : 0); });
  if (isCall && call !== 'forget') stored.add(by);
  response.writeHead(call === 'refuse' ? 500 : 200, { 'content-type': isCall ? 'application/json' : 'text/html' }).end(isCall ? '{"ok":true}' : PAGE);
});

const gallery = join(root, 'ui-gallery');
mkdirSync(join(gallery, 'walk'), { recursive: true });
for (const file of ['walk.mjs', 'walk.spec.mjs', 'walk.config.mjs', 'walk-reporter.mjs', 'package.json']) cpSync(join(HERE, file), join(gallery, file));
symlinkSync(join(HERE, 'node_modules'), join(gallery, 'node_modules'));
symlinkSync(join(HERE, '..', 'bb-plugin-visor'), join(root, 'bb-plugin-visor'));
writeFileSync(join(root, 'tasks.json'), '{}');
writeFileSync(join(root, 'states.json'), '{"uncovered":[]}');
writeFileSync(join(root, 'seeded.json'), '{"chief":"thr_chief"}');
const pressOf = (page, ends) => `${page}: { walk: ({ press, width }) => press({ name: 'save', on: '/plugins/visor/${page}', press: 'Save' }, ${ends}) }`;
const KEPT = (page) => `kept: async () => { const held = await (await fetch('http://127.0.0.1:' + process.env.PRESS_WALK_PORT + '/stored?/plugins/visor/${page} ' + width)).text(); if (held !== 'true') throw new Error('the press was not stored'); }`;
const drawnOf = (page) => `${page}: { walk: ({ trial, shown }) => trial('drawn', '/plugins/visor/${page}', async (at, fault) => { const text = await shown(at); if (!text.includes('The task is drawn')) fault(text); }) }`;
writeFileSync(join(gallery, 'walk', 'pages.mjs'), `export const screens = {
  ${[pressOf('saves', "{ act: 'save', shows: 'Saved' }"), pressOf('unmarked', "{ act: 'save', shows: 'Saved' }"), pressOf('loses', "{ act: 'save', shows: 'Saved' }"), pressOf('dead', "{ act: null, shows: 'Nothing yet' }"), pressOf('unsaid', "{ shows: 'Saved' }"), pressOf('works', `{ act: 'late', gone: /^Save$/m, ${KEPT('works')} }`), pressOf('rereads', "{ act: 'slow', shows: 'Saved' }"), pressOf('flashes', "{ act: 'late', says: 'Saved' }"), pressOf('hides', "{ act: null, shows: 'Saved' }"), pressOf('redraws', "{ act: 'save', gone: /^Save$/m }"), pressOf('forgets', `{ act: 'forget', shows: 'Saved', ${KEPT('forgets')} }`), pressOf('refused', "{ act: 'refuse', shows: 'Saved' }"), pressOf('mute', "{ act: 'mute', shows: 'Saved' }"), pressOf('other', "{ act: 'save', shows: 'Saved' }"), drawnOf('late'), drawnOf('busy')].join(',\n  ')},
};`);

/** A run of these screens: its exit code, what it printed, and what each test left for press-walk --list. */
async function walk(name, screens, env = {}) {
  const out = join(root, name);
  const run = spawn(join(HERE, 'node_modules/.bin/playwright'), ['test', '-c', join(gallery, 'walk.config.mjs')], { env: { ...process.env, PRESS_WALK_PORT: String(server.address().port), PRESS_WALK_ROOT: root, PRESS_WALK_OUT: out, PRESS_WALK_TRIED: join(out, 'tried'), PRESS_WALK_SCREENS: screens.join(' '), ...env } });
  let printed = '';
  for (const stream of [run.stdout, run.stderr]) stream.on('data', (each) => { printed += each; });
  const status = await new Promise((done) => { run.on('close', done); });
  return { status, printed, tried: (screen) => JSON.parse(readFileSync(join(out, 'tried', `${screen}.json`), 'utf8')).results };
}

describe('the press tests', { concurrency: true }, () => {
  before(() => new Promise((done) => { server.listen(0, '127.0.0.1', done); }));
  after(() => { server.close(); rmSync(root, { recursive: true, force: true }); });

  test('a press that ends where its walk says passes at both widths, and a page is read once drawn', async () => {
    const { status, printed, tried } = await walk('good', ['saves', 'late', 'busy']);
    assert.equal(status, 0, printed);
    assert.match(printed, /^6 results, 0 with a fault: /m);
    assert.deepEqual(tried('saves').map(({ width, name, on, kind, pressed, ok }) => ({ width, name, on, kind, pressed, ok })).sort((a, b) => a.width.localeCompare(b.width)),
      ['desk', 'phone'].map((width) => ({ width, name: 'save', on: '/plugins/visor/saves', kind: 'press', pressed: ['Save'], ok: true })));
  });

  test('a press that ends nowhere, a dead one, one that names no act and one with no mark under the finger each fail by name, with a trace', async () => {
    const { status, printed, tried } = await walk('bad', ['loses', 'dead', 'unsaid', 'unmarked']);
    assert.equal(status, 1, printed);
    assert.match(printed, /^FAULT loses desk save\n +.*does not show Saved/m);
    assert.match(printed, /^FAULT dead phone save\n +.*a dead press would pass/m);
    assert.match(printed, /^FAULT unsaid desk save\n +.*its walk says no act/m);
    assert.match(printed, /^FAULT unmarked phone save\n +.*a mark shows under the finger/m);
    assert.match(printed, /^8 results, 8 with a fault: /m);
    for (const { trace } of tried('loses')) assert.ok(existsSync(trace), `no trace at ${trace}`);
  });

  test('a press is judged once its call is answered and its page no longer says that it works', async () => {
    const { status, printed } = await walk('answered', ['works', 'rereads', 'flashes']);
    assert.equal(status, 0, printed);
  });

  test('a press that is not stored, refused, never answered, makes another call or one its walk does not name, or stands there again once it worked fails by name', async () => {
    const { status, printed } = await walk('lost', ['forgets', 'refused', 'mute', 'other', 'redraws', 'hides']);
    assert.equal(status, 1, printed);
    assert.match(printed, /^FAULT forgets desk save\n +.*the press was not stored/m);
    assert.match(printed, /^FAULT refused phone save\n +.*refuse failed/m);
    assert.match(printed, /^FAULT mute desk save\n +.*mute has no answer yet/m);
    assert.match(printed, /^FAULT other phone save\n +.*made no call save, but forget/m);
    assert.match(printed, /^FAULT hides phone save\n +.*made the call save, which its walk does not name/m);
    assert.match(printed, /^FAULT redraws desk save\n +.*still shows/m);
    assert.match(printed, /^12 results, 12 with a fault: /m);
  });

  test('a run with no time for any test names them and fails, and says nothing of what was tried', async () => {
    const { status, printed, tried } = await walk('cut', ['saves'], { PRESS_WALK_UNTIL: '1' });
    assert.equal(status, 1);
    assert.match(printed, /^The time was up before 2 of them, which the nightly walk takes: saves desk save; saves phone save$/m);
    assert.throws(() => tried('saves'));
  });

  test('a screen that no walk has fails the run, and names the ones there are', async () => {
    const { status, printed } = await walk('gone', ['saves', 'savse']);
    assert.equal(status, 1);
    assert.match(printed, /no screen savse; the screens are states-stand, saves, unmarked, loses, dead/);
  });
});
