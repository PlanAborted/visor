// reached.mjs - the walks a change reaches, for bin/check: the screens on one line, then every path they rest on.
//
//   reached.mjs <walk folder> < <the changed files, a line each>
//
// A walk is reached by a change of a path its `reaches` names (a file, or a folder with all it holds), or of its own file;
// each walk is, by a change of what runs them all, or of a file of the plugin's screens that no walk names: a shared one,
// as a button or a read, which any press can rest on. With no walk reached it prints nothing.
import { globSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const RUNS_ALL = ['ui-gallery/walk.mjs', 'ui-gallery/walk.spec.mjs', 'ui-gallery/walk.config.mjs', 'ui-gallery/walk-reporter.mjs', 'ui-gallery/practice', 'ui-gallery/seed', 'ui-gallery/package.json', 'ui-gallery/package-lock.json', 'bin/press-walk', 'bin/practice-fence', 'bin/practice-bb',
  // Shared code of the screens, which a walk also names for a part of its own.
  ...['app.tsx', 'app/asks/index.ts', 'app/asks/sheet.ts', 'app/cache.ts', 'app/ui'].map((path) => `bb-plugin-visor/${path}`)];
/** The code of the screens. */
const SCREENS = ['bb-plugin-visor/app', 'bb-plugin-visor/app.tsx', 'bb-plugin-visor/components'];
/** The states of the model against the practice bb (walk.mjs, statesStand), which no file of a walk names. */
const STATES = { name: 'states-stand', paths: ['bb-plugin-visor/read', 'bb-plugin-visor/model', 'bb-plugin-visor/test/support/states.ts'] };

const folder = resolve(process.argv[2]);
const changed = readFileSync(0, 'utf8').split('\n').filter(Boolean);
const walks = [STATES];
for (const file of globSync('*.mjs', { cwd: folder }).sort()) {
  const { screens } = await import(join(folder, file));
  for (const [name, { reaches }] of Object.entries(screens)) {
    if (!reaches?.length) throw new Error(`${file}: the walk ${name} names no file it reaches`);
    walks.push({ name, paths: [`ui-gallery/walk/${file}`, ...reaches.map((path) => path.replace(/\/$/, ''))] });
  }
}
const isIn = (paths) => (file) => paths.some((path) => file === path || file.startsWith(`${path}/`));
const named = isIn(walks.flatMap(({ paths }) => paths));
const shared = changed.filter((file) => isIn(SCREENS)(file) && !named(file));
const reached = shared.length > 0 || changed.some(isIn(RUNS_ALL)) ? walks : walks.filter(({ paths }) => changed.some(isIn(paths)));
if (reached.length > 0) console.log(`${reached.map(({ name }) => name).join(' ')}\n${[...new Set([...RUNS_ALL, ...shared, ...reached.flatMap(({ paths }) => paths)])].join(' ')}`);
