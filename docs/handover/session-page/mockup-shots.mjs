// Draws the mockup's sheet of each of the ten kinds of ask, at both widths, for the picture beside the plugin's.
import { createRequire } from 'node:module';
const require = createRequire(process.argv[2] + '/ui-gallery/fast.mjs');
const { chromium } = require('playwright-core');
import fs from 'node:fs';
const HERE = new URL('.', import.meta.url).pathname;
export const KINDS = { question: 'credits', go: 'backfill', answer: 'reminders', plan: 'refund', built: 'report', agree: 'stripe', open: 'prices', post: 'hours', send: 'gift', merge: 'bay', stopped: 'calendar', update: 'timer', yours: 'imports' };
const OUT = process.env.OUT;
fs.mkdirSync(`${OUT}mock`, { recursive: true });
const b = await chromium.launch({ channel: 'chrome' });
await Promise.all([[1440, 1500], [390, 1900]].map(async ([width, height]) => {
  const ctx = await b.newContext({ viewport: { width, height }, isMobile: width < 500, hasTouch: width < 500, colorScheme: 'dark' });
  const p = await ctx.newPage();
  for (const [kind, id] of Object.entries(process.argv[3] ? { working: 'tips', waiting: 'tv', github: 'sound', done: 'text' } : KINDS)) {
    await p.goto('about:blank');
    await p.goto(`file://${HERE}mockup.html?scene=all&theme=dark${width < 500 ? "&bare=1" : ""}#/task/${id}`);
    await p.waitForTimeout(300);
    if (width > 500) { await p.locator('.win, body').first().evaluate(() => {}); await p.locator(`[data-go="task/${id}"]`).first().click(); await p.waitForTimeout(300); }
    await p.screenshot({ path: `${OUT}mock/${kind}-${width}.png` });
  }
}));
await b.close();
