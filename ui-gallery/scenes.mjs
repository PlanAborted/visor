// The gallery's scenes and the record of those that passed (bin/passes.mjs), so that a run after a fix draws first what
// failed and leaves out what still holds. The fast path and the full gallery both draw through it.
//
// A scene is one surface in one state, at one size and in one theme, with every capture and press made on it. It
// passes when nothing it did added a failure and the checks find nothing on its captures, and its line is written at
// that moment. A run goes over its units twice. First it draws the due scenes: those with no pass, or that failed. Then, once
// these hold, it draws the stale ones together, each once: those that passed before a file they reach changed. While a due scene fails
// where main's own baseline does not, the stale ones wait, as the next fix can reach them again.
//
// A scene reaches every file of the plugin that draws or answers a read, and the gallery's own, less the components
// that only other surfaces import (SURFACE_ROOTS). A component no listed surface imports counts for all of them.
import { AsyncLocalStorage } from 'node:async_hooks';
import fs from 'node:fs';
import path from 'node:path';
import { importsOf } from '../bin/imports.mjs';
import { Case, openPasses } from '../bin/passes.mjs';
import { failureKey, findings, guarded } from './checks.mjs';

/** Every stage of a task draws the one sheet, as a tab of the thread view. */
const STAGE = { from: ['StageSheet'], alone: ['ListTab'] };
/**
 * The files each surface is drawn from, by the surface's name: `from` with all they import, `alone` without, as
 * app/ListTab.tsx registers the stages' tabs and draws what stands around them too.
 */
export const SURFACE_ROOTS = {
  intent: STAGE,
  task: { from: ['ListTab', 'TaskPage'] },
  build: STAGE,
  built: STAGE,
  answer: STAGE,
  land: STAGE,
  message: STAGE,
  'messages-tab': { from: ['MessagesTab'] },
  chief: { from: ['ChiefTab', 'StatusLine'] },
  sidebar: { from: ['TaskList', 'DeferDialog'] },
  overview: { from: ['OverviewPage'] },
  reviews: { from: ['ReviewsPage'] },
  messages: { from: ['MessagesPage'] },
  decisions: { from: ['DecisionsPage'] },
};
const PLUGIN = 'bb-plugin-visor/';
/** What a scene can depend on: the plugin but what draws nothing, the gallery but its tests, and the scripts that run it. */
const DRAWS = /^(bb-plugin-visor\/(?!docs\/|skills\/|test\/|lint\/)|ui-gallery\/(?!.*\.test\.mjs$)|bin\/(imports\.mjs|passes\.mjs|worktree-files|ui-gallery|practice-bb)$)/;
/** What the other path of the gallery alone runs. */
const OTHER_PATH = { fast: /^ui-gallery\/(gallery|stall|docs)\.mjs$/, full: /^ui-gallery\/(fast\.mjs$|fast\/)/ };

/** The components each surface draws from, by their paths from the checkout's root. */
function componentsOf(pluginDir) {
  const file = (name) => path.join(pluginDir, 'app', `${name}.tsx`);
  return new Map(Object.entries(SURFACE_ROOTS).map(([surface, { from, alone = [] }]) => {
    const reached = [...from.flatMap((name) => [...importsOf(pluginDir, file(name))]), ...alone.map((name) => `app/${name}.tsx`)];
    return [surface, new Set(reached.filter((each) => /^(app|components)\//.test(each)).map((each) => PLUGIN + each))];
  }));
}

/** An array that tells `added` of each item pushed to it. */
function told(added) {
  const list = [];
  list.push = (...items) => { items.forEach(added); return Array.prototype.push.apply(list, items); };
  return list;
}

/**
 * The scenes of one run. `mode` is 'fast' or 'full', which names its passes apart; `version` is what a pass depends on
 * beside the files (the browser, bb); `seeded` holds the seeds' counts findings() reads; `out` is the run's folder.
 *
 * bin/ui-gallery sets UI_GALLERY_PASSES to the checkout whose record the run keeps, UI_GALLERY_SINCE to a file
 * written as the run began, before the plugin was built, and UI_GALLERY_BASELINE to the report of main's baseline. With no
 * UI_GALLERY_PASSES every scene is due and none is kept.
 */
export function openScenes({ mode, pluginDir, version, seeded, out }) {
  const { UI_GALLERY_PASSES: checkout, UI_GALLERY_SINCE: since, UI_GALLERY_BASELINE: baseline } = process.env;
  const passes = checkout ? openPasses(checkout, version, fs.statSync(since).mtimeMs) : null;
  const components = componentsOf(pluginDir);
  const owned = new Set([...components.values()].flatMap((files) => [...files]));
  const draws = (passes?.files ?? []).filter((file) => DRAWS.test(file) && !OTHER_PATH[mode].test(file));
  const reached = new Map();
  // bb draws the sidebar's list beside every page and thread of the full gallery, where the checks read it too.
  const beside = mode === 'full' ? ['sidebar'] : [];
  /** The files a scene of these surfaces reaches. */
  const reach = (drawnFrom) => {
    const surfaces = [...drawnFrom, ...beside];
    const key = surfaces.join();
    if (!reached.has(key)) reached.set(key, draws.filter((file) => !owned.has(file) || surfaces.some((surface) => components.get(surface).has(file))));
    return reached.get(key);
  };

  /** Each scene this run drew, with the time it took, in the order they ended. */
  const times = [];
  const current = new AsyncLocalStorage();
  const drawing = new Set();
  /** The scenes this run kept a pass of. */
  const kept = new Set();
  // A failure outside any scene comes from a page event or a route: any scene being drawn can be its cause, and with
  // none being drawn, any scene drawn before it.
  const failures = told((line) => {
    const own = current.getStore();
    for (const scene of own ? [own] : drawing) scene.failures.push(line);
    if (own || drawing.size > 0) return;
    for (const label of kept) passes?.fail(`${mode}/${label}`);
    kept.clear();
  });
  const captures = told((capture) => current.getStore()?.captures.push(capture));
  const moves = told((move) => current.getStore()?.moves.push(move));

  const cases = new Map();
  let wave = Case.due;
  let drawn = new Set();
  const caseOf = (label, surfaces) => {
    if (!cases.has(label)) cases.set(label, passes ? passes.caseOf(`${mode}/${label}`, reach(surfaces)) : Case.due);
    return cases.get(label);
  };
  /** The scene being drawn here, or undefined outside any. */
  const labelOf = () => current.getStore()?.label;
  /** Whether this wave draws a scene: a unit asks before it opens a page for its scenes. */
  const wants = (label, surfaces) => caseOf(label, surfaces) === wave;

  /** Draws a scene, when it is of this wave, and keeps its pass. `surfaces` names what it draws, `label` the scene alone. */
  async function scene(label, surfaces, draw) {
    if (!wants(label, surfaces)) return;
    if (drawn.has(label)) throw new Error(`two scenes are named ${label}`);
    drawn.add(label);
    const own = { label, captures: [], moves: [], failures: [] };
    drawing.add(own);
    const at = Date.now();
    await current.run(own, () => guarded(failures, label, draw));
    times.push({ label, ms: Date.now() - at });
    drawing.delete(own);
    const lines = [...own.failures, ...findings(own.captures, own.moves, seeded)];
    if (lines.length === 0) {
      kept.add(label);
      passes?.pass(`${mode}/${label}`, reach(surfaces));
      return;
    }
    passes?.fail(`${mode}/${label}`);
    // Said at once: the report comes at the end, and a run that is stopped writes none.
    console.log(`failed: ${label}: ${lines[0]}`);
  }

  /** Whether what was drawn so far fails only as main's baseline does. A crash checked nothing after it, so it never counts as main's. */
  function failsAsMain() {
    const lines = [...failures, ...findings(captures, moves, seeded)];
    if (lines.length === 0) return true;
    if (!baseline || !fs.existsSync(baseline) || lines.some((line) => line.startsWith('crashed: '))) return false;
    const held = new Set(fs.readFileSync(baseline, 'utf8').split('\n').filter((line) => line.startsWith('- ')).map((line) => failureKey(line.slice(2))));
    return lines.every((line) => held.has(failureKey(line)));
  }

  const inCase = (which) => [...cases].filter(([, each]) => each === which).map(([label]) => label);
  let waited = false;
  /** Runs the units over the due scenes, then over the stale ones once the due ones hold. */
  async function waves(units) {
    await units();
    const stale = inCase(Case.stale);
    waited = stale.length > 0 && !failsAsMain();
    if (stale.length === 0 || waited) return;
    console.log(`Every scene that was due is drawn. ${stale.length} that passed before a file they reach changed are drawn again.`);
    wave = Case.stale;
    drawn = new Set();
    await units();
  }

  /** What the run left out, as lines of its report, also in <out>/rests for bin/ui-gallery's stamp. */
  function rests() {
    const passed = inCase(Case.passed);
    const runs = [...new Set(passed.map((label) => passes.runOf(`${mode}/${label}`)))].sort();
    const lines = [
      ...(passed.length ? [`${passed.length} scenes passed on the same files in the runs of ${runs.join(', ')}, and were not drawn`] : []),
      ...(waited ? [`${inCase(Case.stale).length} scenes passed before a file they reach changed, and wait until the ones above pass`] : []),
    ];
    if (passed.length) fs.writeFileSync(path.join(out, 'rests'), lines[0]);
    return lines.length ? ['## Not drawn', '', ...lines.map((line) => `${line}.`), ''] : [];
  }

  return { captures, moves, failures, labelOf, wants, scene, waves, rests, times };
}
