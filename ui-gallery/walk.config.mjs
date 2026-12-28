// Playwright Test over a fenced practice bb: bin/press-walk opens that bb and runs this (walk.spec.mjs lists the tests).
import path from 'node:path';
import { defineConfig } from '@playwright/test';

/** The tests side by side: the practice bb is one server, and a test times its press. */
const AT_ONCE = 4;
/** The most a page may take to draw, and a session to come to rest: on a busy Mac one took over 10 s (2026-12-27). */
const DRAW_MS = 30_000;
/** The most a step before a press may take: past it the walk is wrong, and waits no longer to say so. */
const STEP_MS = 15_000;
const TEST_MS = 90_000;
const OUT = process.env.PRESS_WALK_OUT ?? path.join(import.meta.dirname, 'test-results');

export default defineConfig({
  testDir: '.',
  testMatch: 'walk.spec.mjs',
  outputDir: path.join(OUT, 'tests'),
  // Each test then holds its locks for itself alone, never for its whole file.
  fullyParallel: true,
  workers: AT_ONCE,
  retries: 0,
  timeout: TEST_MS,
  expect: { timeout: STEP_MS },
  reporter: [['list'], ['html', { open: 'never', outputFolder: path.join(OUT, 'report') }], ['./walk-reporter.mjs']],
  use: {
    baseURL: `http://127.0.0.1:${process.env.PRESS_WALK_PORT}`,
    // A page reaches its practice bb alone: anything else goes to a proxy where nothing listens. A route would refuse it too, and
    // hold each request of the page, which then loads slower and loses one that bb's server resets.
    // Chrome is told itself: Playwright's own proxy setting would take a test's own calls to the bb as well.
    launchOptions: { args: ['--proxy-server=http://127.0.0.1:9', `--proxy-bypass-list=<-loopback>;127.0.0.1:${process.env.PRESS_WALK_PORT}`] },
    channel: 'chrome',
    colorScheme: 'dark',
    actionTimeout: STEP_MS,
    navigationTimeout: DRAW_MS,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desk', grep: /@desk\b/, use: { viewport: { width: 1440, height: 900 } } },
    { name: 'phone', grep: /@phone\b/, use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
});
