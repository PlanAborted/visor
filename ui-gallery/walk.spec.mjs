// The list of the press tests: each screen of ui-gallery/walk/ at each width, in that order, as a desk's project and a
// phone's (walk.config.mjs) pick them by their tag. walk.mjs says how a screen is written, and walk/example.mjs is one.
import { globSync } from 'node:fs';
import path from 'node:path';
import { test } from '@playwright/test';
import { FACT_STATES, TASK_STATES } from '../bb-plugin-visor/test/support/states.ts';
import { noSample, statesStand, toolsAt } from './walk.mjs';

const STATES = 'states-stand';
/** The screens asked for by name, or all of them. */
const only = (process.env.PRESS_WALK_SCREENS ?? '').split(' ').filter(Boolean);
/** When a brief run starts no more tests (ms): what it leaves is named by walk-reporter.mjs. */
const UNTIL = Number(process.env.PRESS_WALK_UNTIL || Infinity);

/** The states of the model a practice bb must hold. */
const states = [...TASK_STATES, ...FACT_STATES].filter(({ name }) => !noSample.has(name));

const screens = {};
for (const file of globSync('walk/*.mjs', { cwd: import.meta.dirname }).sort()) {
  for (const [name, screen] of Object.entries((await import(path.join(import.meta.dirname, file))).screens)) {
    if (screens[name]) throw new Error(`two walks are named ${name}`);
    screens[name] = screen;
  }
}
const unknown = only.filter((name) => name !== STATES && !screens[name]);
if (unknown.length > 0) throw new Error(`no screen ${unknown.join(', ')}; the screens are ${STATES}, ${Object.keys(screens).join(', ')}`);
const asked = (name) => only.length === 0 || only.includes(name);

test.beforeEach(() => { test.skip(Date.now() > UNTIL, 'the time was up'); });
// Before any other test changes a sample.
if (asked(STATES)) test.describe(STATES, { tag: '@desk' }, () => statesStand('each state of the model stands in the practice bb', states));
for (const width of ['desk', 'phone']) {
  test.describe(width, { tag: `@${width}` }, () => {
    const tools = { ...toolsAt(width), states };
    for (const [name, screen] of Object.entries(screens)) if (asked(name)) test.describe(name, () => { screen.walk(tools); });
  });
}
