// walk.mjs finds the faults it is there for, on a page of this test's own: a press that does nothing, one whose second tap
// reaches another button, a failure nobody is told of, and a walk the time cut to nothing.
// It needs the installed Chrome. Run: node --test ui-gallery/walk.test.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';

const root = mkdtempSync(join(tmpdir(), 'walk-'));
/** Each button by what it does. `on` names itself as presses.mjs marks a press, and `send` makes the plugin's call. */
const PAGE = `<!doctype html><div data-bb-plugin="visor"><p role="alert">An old fault</p><p id="said">Nothing yet</p><div id="buttons"></div></div><script>
const said = document.getElementById('said'), buttons = document.getElementById('buttons');
const send = (name) => fetch('/api/v1/plugins/visor/rpc/' + name, { method: 'POST' }).then((answer) => { if (!answer.ok) throw new Error(name); });
const alertOf = (text) => { const p = document.createElement('p'); p.role = 'alert'; p.textContent = text; said.after(p); };
const button = (name, does) => { const b = document.createElement('button'); b.textContent = name; b.onclick = () => { window.visorPressed?.(name); does(b); }; buttons.append(b); return b; };
const saved = (b) => { b.disabled = false; localStorage.saved = 1; said.textContent = 'Saved'; b.remove(); };
const DOES = {
  saves: () => button('Save', (b) => { b.disabled = true; send('save').then(() => saved(b), () => { b.disabled = false; alertOf('Not saved'); }); }),
  silent: () => button('Save', (b) => { send('save').then(() => { said.textContent = 'Saved'; }, () => {}); }),
  dead: () => button('Save', () => {}),
  moves: () => button('Save', (b) => { b.remove(); button('Delete', () => {}); send('save').then(() => { said.textContent = 'Saved'; }, () => {}); }),
};
const late = () => { said.textContent = 'Reading the tasks\u2026'; setTimeout(() => send('tasks_all').then(() => { said.textContent = 'The task is drawn'; }), 1500); };
const draw = () => {
  const page = location.pathname.split('/').pop();
  said.textContent = localStorage.saved && page === 'saves' ? 'Saved' : 'Nothing yet';
  buttons.replaceChildren();
  if (page === 'late') late();
  if (page === 'busy') { said.textContent = 'The task is drawn'; const again = () => send('slow').then(again); again(); setTimeout(again, 100); }
  DOES[page]?.();
};
addEventListener('popstate', draw);
draw();
</script>`;
/** How long the read of a page that never stops reading takes: two of them side by side leave no quiet between. */
const SLOW_MS = 300;
const server = createServer(async (request, response) => {
  const isCall = request.url.startsWith('/api/');
  if (request.url.endsWith('/slow')) await new Promise((done) => setTimeout(done, SLOW_MS));
  response.writeHead(200, { 'content-type': isCall ? 'application/json' : 'text/html' }).end(isCall ? '{"ok":true}' : PAGE);
});
before(() => new Promise((done) => { server.listen(0, '127.0.0.1', done); }));
after(() => { server.close(); rmSync(root, { recursive: true, force: true }); });

cpSync(join(import.meta.dirname, 'walk.mjs'), join(root, 'walk.mjs'));
symlinkSync(join(import.meta.dirname, 'node_modules'), join(root, 'node_modules'));
writeFileSync(join(root, 'tasks.json'), '{}');
mkdirSync(join(root, 'walk'));
const pressOf = (page, ends) => `export const screens = { ${page}: { walk: ({ press }) => press({ name: 'save', on: '/plugins/visor/${page}', press: 'Save' }, ${ends}) } };`;
writeFileSync(join(root, 'walk', 'saves.mjs'), pressOf('saves', "{ act: 'save', shows: 'Saved', reload: { shows: 'Saved' } }"));
writeFileSync(join(root, 'walk', 'silent.mjs'), pressOf('silent', "{ act: 'save', shows: 'Saved', reload: {} }"));
writeFileSync(join(root, 'walk', 'dead.mjs'), pressOf('dead', "{ act: null, shows: 'Nothing yet' }"));
writeFileSync(join(root, 'walk', 'unsaid.mjs'), pressOf('unsaid', "{ shows: 'Saved' }"));
writeFileSync(join(root, 'walk', 'moves.mjs'), pressOf('moves', "{ act: 'save', shows: 'Saved', reload: {} }"));

for (const page of ['late', 'busy']) writeFileSync(join(root, 'walk', `${page}.mjs`), `export const screens = { ${page}: { async walk({ open, shown, record }) { const text = await shown(await open('/plugins/visor/${page}')); record({ name: '${page}', faults: text.includes('The task is drawn') ? [] : [text] }); } } };`);

/** What a walk of one screen found at the desk's width, with its exit code and what it printed. */
async function walk(screen, env = {}, name = screen) {
  const out = join(root, 'out', name);
  const run = spawn('node', [join(root, 'walk.mjs'), String(server.address().port), root, out, screen], { env: { ...process.env, ...env } });
  let printed = '';
  for (const stream of [run.stdout, run.stderr]) stream.on('data', (each) => { printed += each; });
  const status = await new Promise((done) => { run.on('close', done); });
  const result = JSON.parse(readFileSync(join(out, 'results.json'), 'utf8')).find((each) => each.width === 'desk');
  return { status, printed, get faults() { return result ? result.faults : assert.fail(`the walk recorded nothing: ${printed}`); } };
}

// Side by side, as each walk waits on its page and not on the processor.
describe('walk.mjs', { concurrency: true }, () => {
  test('a press that does what its walk says passes, with an old alert on the page', async () => {
    const { status, printed } = await walk('saves');
    assert.equal(status, 0, printed);
  });
  test('a failure nobody is told of is a fault, whatever alert stood there before', async () => {
    assert.ok((await walk('silent')).faults.includes('when it fails: the page says nothing'));
  });
  test('a dead press is a fault though what it should end in holds, and so is a press whose walk names no act', async () => {
    const { status, faults } = await walk('dead');
    assert.equal(status, 1);
    assert.match(faults.join('\n'), /before the press: all it ends in holds already/);
    assert.match((await walk('unsaid')).faults.join('\n'), /its walk says no act/);
  });
  test('a page is read once its first read landed, however late that read starts', async () => {
    const { status, printed, faults } = await walk('late');
    assert.deepEqual(faults, []);
    assert.equal(status, 0, printed);
  });
  test('a page that never stops reading, as other tasks change, is drawn once what it first asked for landed', async () => {
    const { status, printed, faults } = await walk('busy');
    assert.deepEqual(faults, []);
    assert.equal(status, 0, printed);
  });
  test('a second press that reaches another button is a fault', async () => {
    assert.match((await walk('moves')).faults.join('\n'), /pressed twice: the second press reached Delete/);
  });
  test('a walk with no time for any press names them and fails', async () => {
    const { status, printed } = await walk('saves', { PRESS_WALK_BRIEF: '1', PRESS_WALK_UNTIL: '1' }, 'cut');
    assert.equal(status, 1);
    assert.match(printed, /The time was up before 2 of them, which the nightly walk takes: saves desk save; saves phone save/);
  });
});
