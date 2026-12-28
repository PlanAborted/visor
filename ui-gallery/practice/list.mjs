// list.mjs - every press and every state in the code, beside what the walks tried: bin/press-walk --list.
//
//   node --import <plugin>/test/support/ts-resolve.mjs list.mjs <plugin dir> <walk folder> <tried folder> <states.json>
//
// The presses are read from the code (presses.mjs) and the states from the model (seeds.mjs), never from the walks, so a
// press no walk takes stands here as left out. A walk's file says why one cannot be walked: `uncovered`, a reason by the
// press's id or the state's name. A walk leaves what its last run tried in the tried folder, a file per screen (walk-reporter.mjs).
// It exits 1 when an `uncovered` names nothing in the code: the press moved, and its reason went with it.
import { existsSync, globSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pressesOf } from './presses.mjs';

const [plugin, walks, triedFolder, statesFile] = process.argv.slice(2).map((each) => resolve(each));
const { seeds, uncovered } = JSON.parse(readFileSync(statesFile, 'utf8'));
const reasons = new Map(uncovered.map(({ state, reason }) => [state, reason]));
const screens = new Set();
for (const file of globSync('*.mjs', { cwd: walks }).sort()) {
  const area = await import(join(walks, file));
  for (const name of Object.keys(area.screens)) screens.add(name);
  for (const [name, reason] of Object.entries(area.uncovered ?? {})) reasons.set(name, reason);
}
/** What each walk tried, by the name of the press or state: where, and whether it held. A walk that is gone tried nothing. */
const tried = new Map();
for (const screen of screens) {
  const file = join(triedFolder, `${screen}.json`);
  if (!existsSync(file)) continue;
  for (const { width, name, ok, pressed, kind, on } of JSON.parse(readFileSync(file, 'utf8')).results) {
    for (const each of new Set([...(pressed ?? []), ...(kind === 'state' ? [name] : []), ...(kind === 'press' ? [on] : [])])) {
      const held = tried.get(each) ?? new Map();
      held.set(`${screen} ${width}`, (held.get(`${screen} ${width}`) ?? true) && ok);
      tried.set(each, held);
    }
  }
}

const TRIED = 'tried';
const REASON = 'not covered';
const LEFT_OUT = 'LEFT OUT';
const row = (name) => {
  const by = tried.get(name);
  if (by) return { how: TRIED, more: [...by].map(([where, ok]) => `${where}${ok ? '' : ' (a fault)'}`).join(', ') };
  return reasons.has(name) ? { how: REASON, more: reasons.get(name) } : { how: LEFT_OUT, more: '' };
};
function print(title, names, group) {
  const rows = names.map((name) => ({ name, ...row(name) }));
  const count = (how) => rows.filter((each) => each.how === how).length;
  console.log(`\n${title}: ${rows.length} in the code, ${count(TRIED)} tried, ${count(REASON)} not covered, ${count(LEFT_OUT)} left out`);
  let last = null;
  for (const { name, how, more } of rows) {
    const [head, said] = group(name);
    if (head !== last && head) console.log(`\n  ${head}`);
    last = head;
    console.log(`  ${how.padEnd(REASON.length)}  ${said}${more ? `  [${more}]` : ''}`);
  }
}

const presses = pressesOf(plugin).map(({ id }) => id);
const states = [...Object.values(seeds).map(({ state }) => state), ...uncovered.map(({ state }) => state)];
print('Presses', presses, (id) => { const at = id.indexOf('#'); return [id.slice(0, at), id.slice(at + 1)]; });
print('States', states, (name) => [null, name]);
const known = new Set([...presses, ...states]);
const gone = [...reasons.keys()].filter((name) => !known.has(name));
for (const name of gone) console.log(`\nA reason names what the code no longer holds: ${name}`);
process.exit(gone.length > 0 ? 1 : 0);
