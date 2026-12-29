// The run of bin/feel: Playwright Test over the same fenced practice bb as the press tests, with nothing beside the page
// that costs it time, as a trace does.
import path from 'node:path';
import { defineConfig } from '@playwright/test';
import walk from '../walk.config.mjs';
import { SIZES } from './report.mjs';

/** Presses side by side, which wait more than they work: they give the times that one alone gives. With eight, a busy bb refused a connection in two runs of two (2026-12-28). */
const AT_ONCE = 6;
const TEST_MS = 90_000;
/** What WebKit takes in place of Chrome's own switches: it too reaches the practice bb alone. */
const fenced = { channel: '', launchOptions: {}, proxy: { server: 'http://127.0.0.1:9', bypass: '127.0.0.1' } };

export default defineConfig({
  ...walk,
  testDir: import.meta.dirname,
  testMatch: 'feel.spec.mjs',
  outputDir: path.join(process.env.PRESS_WALK_OUT ?? import.meta.dirname, 'tests'),
  workers: AT_ONCE,
  timeout: TEST_MS,
  reporter: [[path.join(import.meta.dirname, 'report.mjs')]],
  // One size for both widths, as a film's size is no test's own: report.mjs cuts the phone out of its corner.
  use: { ...walk.use, trace: 'off', ...(process.env.FEEL_FILM ? { video: { mode: 'on', size: SIZES.desk } } : {}) },
  // The widths are the tests' own (feel.spec.mjs): two projects would run one after the other, and the journeys have an order.
  projects: [{ name: 'chrome', grepInvert: /@webkit\b/ }, { name: 'webkit', grep: /@webkit\b/, use: { browserName: 'webkit', ...fenced } }],
});
