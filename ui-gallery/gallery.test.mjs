// The full gallery draws a task's panes inside the app its lane loaded, each on the task's page drawn anew, and loads the
// app again only after a scene that failed: by a failure it said, or by one the checks found on its captures. A capture
// waits for a diagram in view that bb still renders. Under UI_GALLERY_COLD, as the nightly run asks, each pane has a load of its own.
// Run: node --test ui-gallery/gallery.test.mjs (it needs the gallery's node_modules and Chrome).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';
import { PICTURES } from './docs.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** The sizes a seed outside the light pass is drawn at: desktop, phone and 700 px. */
const SIZES = 3;
const PANES = ['task', 'build'];
/** The seed whose row is under a phone's touch target: a finding on a phone, and on no other size. */
const SMALL = 'small';
/** How long the stand-in's diagram renders: far past the frames a capture waits for after a fold opens. */
const RENDER_MS = 300;
/** The seed whose diagram never renders. */
const STUCK = 'stuck';
/** How the name of a task of the docs' pictures starts, and the one whose sheet holds, from the start, a diagram that never renders. */
const DOCS_TASK = 'docs-';
const UNDRAWN = `${DOCS_TASK}undrawn`;
/** The seed whose row is under a touch target only on the page the app was loaded on. */
const AT_LOAD = 'at-load';

/** Stands in for bb: one app that keeps its task page mounted until the address leaves that task, as bb's router does. */
const app = `<!doctype html><meta name="viewport" content="width=device-width"><body style="margin:0;font:16px sans-serif"><main></main><script>
  let mounted = null;
  // The docs' pictures open each stage: a task whose name starts with it has them all, and the row a command waits for.
  const loadedOn = location.pathname;
  const draw = () => {
    const task = /^\\/plugins\\/visor\\/task\\/(.+)$/.exec(location.pathname)?.[1] ?? null;
    if (mounted !== null && task === mounted) return;
    mounted = task;
    const all = task?.startsWith('${DOCS_TASK}');
    const STAGES = all ? ['intent', 'built', 'land', 'answer'].map((stage) => '<button data-opens="' + stage + '" style="display:block;width:200px;height:60px">' + stage + '</button>').join('') : '';
    document.querySelector('main').innerHTML = '<div data-bb-plugin="visor">' + (task === null ? 'Another page' :
      '<button data-opens="build" style="display:block;width:200px;height:' + (task === '${SMALL}' || (task === '${AT_LOAD}' && location.pathname === loadedOn) ? 20 : 60) + 'px">Build</button>' + STAGES + '<button data-fold-row aria-expanded="false" style="display:block;width:100%;height:60px"><b data-fold-title>Fold</b></button><div data-task-page-shows="task">' + (task === '${UNDRAWN}' ? '<p>Rendering diagram...</p>' : all ? '<p data-target>The target</p>' : 'The sheet') + '</div>') + '</div>';
    if (task === null) return;
    for (const row of document.querySelectorAll('[data-opens]')) row.onclick = () => { document.querySelector('[data-task-page-shows]').dataset.taskPageShows = row.dataset.opens; };
    // The fold stays open for as long as the page is mounted, and shows a diagram that renders late, as one step, which the checks count.
    document.querySelector('[aria-expanded]').onclick = ({ currentTarget }) => { currentTarget.setAttribute('aria-expanded', 'true'); currentTarget.insertAdjacentHTML('afterend', '<p style="font-size:12px">Rendering diagram...</p>');
      const diagram = currentTarget.nextElementSibling;
      if (task !== '${STUCK}') setTimeout(() => { diagram.dataset.step = ''; diagram.textContent = 'A step'; }, ${RENDER_MS});
    };
    fetch('/mounted/' + task);
  };
  addEventListener('popstate', draw);
  draw();
  fetch('/api/v1/plugins/visor/rpc/tasks_all', { method: 'POST' });
</script>`;

/** Draws the seeds' panes with gallery.mjs against the stand-in: its report, and how often a task's page was loaded and drawn anew. */
async function gallery(t, panes, setting = {}, surfaces = PANES, threads = Object.fromEntries(Object.keys(panes).map((name) => [name, name]))) {
  const seen = { loads: 0, mounts: 0 };
  const server = http.createServer((req, res) => {
    // The page's read states open a seed these tests do not hold: only the panes' own pages count.
    const [, at, name] = /^\/(plugins\/visor\/task|mounted)\/(.+)$/.exec(req.url) ?? [];
    if (name in panes) seen[at === 'mounted' ? 'mounts' : 'loads']++;
    if (req.url.startsWith('/api/') || req.url === '/health' || at === 'mounted') return res.end('{}');
    res.setHeader('content-type', 'text/html');
    return res.end(app);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'gallery-test.'));
  t.after(() => { server.closeAllConnections(); server.close(); fs.rmSync(out, { recursive: true, force: true }); });
  const seeded = path.join(out, 'seeded.json');
  fs.writeFileSync(seeded, JSON.stringify({ projects: {}, threads, chief: 'chief', panes, steps: {}, pictures: {} }));
  const { UI_GALLERY_PASSES: _, UI_GALLERY_COLD: __, ...env } = process.env;
  const run = spawn(process.execPath, [path.join(HERE, 'gallery.mjs'), `http://127.0.0.1:${server.address().port}`, path.join(HERE, '../bb-plugin-visor'), seeded, out, ...surfaces], { env: { ...env, ...setting }, stdio: ['ignore', 'ignore', 'inherit'] });
  await new Promise((resolve) => run.on('exit', resolve));
  const report = fs.readFileSync(path.join(out, 'report.md'), 'utf8').split('\n');
  const failures = report.filter((line) => line.startsWith('- '));
  const read = JSON.parse(fs.readFileSync(path.join(out, 'captures.json'), 'utf8'));
  const docs = path.join(out, 'docs');
  return { ...seen, failures, pictures: fs.existsSync(docs) ? fs.readdirSync(docs) : [], unrendered: report.filter((line) => line.startsWith('Not rendered: ')), captures: Array.isArray(read) ? read : read.captures };
}

describe('the lanes', { concurrency: true }, () => {
  test('each pane is drawn on a page mounted anew, and a lane loads the app again only after a finding', async (t) => {
    // Four lanes: the first draws SMALL, then the fifth seed.
    const names = [SMALL, 'b', 'c', 'd', 'e'];
    const panes = Object.fromEntries(names.map((name) => [name, PANES]));
    const { loads, mounts, failures, captures } = await gallery(t, panes);
    assert.ok(failures.length > 0 && failures.every((line) => /^- target: .*phone\/small--/.test(line)), failures.join('\n'));
    // A pane is first read with the fold shut, though the full capture of the pane before it opened that fold.
    const stepsIn = (variant) => captures.filter((each) => each.variant === variant && each.name in panes).map((each) => each.read.steps);
    assert.deepEqual([...new Set(stepsIn('seen'))], [0]);
    assert.deepEqual([...new Set(stepsIn('full'))], [1]);
    assert.equal(mounts, names.length * PANES.length * SIZES);
    // One load a lane and size, and on a phone one more after each of SMALL's two panes.
    assert.equal(loads, 4 * SIZES + PANES.length);
  });

  test('a scene that says a failure has the app loaded again for the next one', async (t) => {
    const { loads, failures } = await gallery(t, { drifted: [...PANES, 'land'] });
    assert.ok(failures.length > 0 && failures.every((line) => line.startsWith('- panes: ')), failures.join('\n'));
    assert.equal(loads, PANES.length * SIZES);
  });

  test('a fault that shows only when bb first loads on one task fails the nightly form alone', async (t) => {
    // Four lanes: the first draws 'a', then AT_LOAD.
    const panes = Object.fromEntries(['a', 'b', 'c', 'd', AT_LOAD].map((name) => [name, PANES]));
    const [plain, cold] = await Promise.all([gallery(t, panes), gallery(t, panes, { UI_GALLERY_COLD: '1' })]);
    assert.deepEqual(plain.failures, []);
    assert.ok(cold.failures.length > 0 && cold.failures.every((line) => /^- target: .*phone\/at-load--/.test(line)), cold.failures.join('\n'));
    assert.equal(cold.loads, Object.keys(panes).length * PANES.length * SIZES);
  });

  test('a capture of a diagram that bb leaves unrendered is named in the report', async (t) => {
    const { unrendered } = await gallery(t, { [STUCK]: ['task'] });
    assert.ok(unrendered.length > 0 && unrendered.every((line) => line.includes(`/${STUCK}--task--full.png`)), unrendered.join('\n'));
  });

  test('a picture of the docs with a diagram bb leaves unrendered fails the run and is not kept', async (t) => {
    const threads = { ...Object.fromEntries(PICTURES.filter(({ seed }) => seed).map(({ seed }) => [seed, `${DOCS_TASK}${seed}`])), 'heavy-plan': UNDRAWN };
    const { failures, pictures } = await gallery(t, {}, {}, ['docs'], threads);
    assert.deepEqual(failures, ['- no capture: plan-approval.png: bb left a piece of HTML or a diagram undrawn']);
    assert.deepEqual(pictures.sort(), PICTURES.map(({ file }) => file).filter((file) => file !== 'plan-approval.png').sort());
  });
});
