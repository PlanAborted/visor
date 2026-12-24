// The light theme, the chat beside the sheet, the phone's column and the Overview. node extra.mjs <tree> <data>
import fs from 'node:fs'; import { createRequire } from 'node:module';
const [tree, data] = process.argv.slice(2); const { chromium } = createRequire(`${tree}/ui-gallery/fast.mjs`)('playwright-core');
const HERE = process.env.OUT; const { threads } = JSON.parse(fs.readFileSync(`${data}/seeded.json`, 'utf8'));
const b = await chromium.launch({ channel: 'chrome', args: ['--window-size=1600,1200'] });
const task = (seed, part = '') => `task/${threads[seed]}${part}`;
await Promise.all([['light-built', 1440, 'light', task('built')], ['light-go', 390, 'light', task('go')], ['light-heavy', 390, 'light', task('heavy-plan')], ['chat', 1440, 'dark', task('built', '/chat')], ['about', 390, 'dark', task('built', '/about')], ['chat', 390, 'dark', task('built', '/chat')], ['overview', 1440, 'dark', 'overview'], ['overview', 390, 'dark', 'overview']].map(async ([name, width, colorScheme, path]) => {
  const phone = width < 500; const ctx = await b.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, colorScheme });
  const p = await ctx.newPage(); await p.goto(`http://127.0.0.1:38970/plugins/visor/${path}`); await p.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {}); await p.waitForTimeout(1500);
  const hide = p.locator('button[aria-label^="Hide right panel"]'); if (!phone && await hide.count()) { await hide.first().click(); await p.waitForTimeout(500); }
  await p.screenshot({ path: `${HERE}x-${name}-${width}.png` }); }));
await b.close();
