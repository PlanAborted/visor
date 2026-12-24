// The second visor's whole pages, bb's side panel closed, as they open. node shots.mjs <worktree> <gate data dir>
import fs from 'node:fs'; import { createRequire } from 'node:module';
const [tree, data, ...only] = process.argv.slice(2); const { chromium } = createRequire(`${tree}/ui-gallery/fast.mjs`)('playwright-core');
const HERE = process.env.OUT; const { threads } = JSON.parse(fs.readFileSync(`${data}/seeded.json`, 'utf8'));
const b = await chromium.launch({ channel: 'chrome', args: ['--window-size=1600,1200'] });
const lanes = async (list, n, run) => { const rest = [...list]; await Promise.all(Array.from({ length: n }, async () => { while (rest.length) await run(rest.shift()); })); };
await Promise.all([1440, 390].map(async (width) => { const phone = width < 500;
  const ctx = await b.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, colorScheme: 'dark' });
  await lanes(['heavy-plan', 'built', 'question', 'interview', 'go', 'x-merge-ready', 'pulls', 'replies', 'message', 'understanding', 'answer', 'working', 'waiting-review', 'merged', 'your-step', 'land-stopped', 'x-pulls-differs', 'x-pulls-opened', 'x-answer-replaced', 'held-report'].filter((seed) => !only.length || only.includes(seed)), 4, async (seed) => { const p = await ctx.newPage();
    await p.goto(`http://127.0.0.1:38970/plugins/visor/task/${threads[seed]}`); await p.locator('[data-sheet]').first().waitFor({ state: 'attached', timeout: 20000 }); await p.waitForTimeout(1500);
    const hide = p.locator('button[aria-label^="Hide right panel"]'); if (!phone && await hide.first().waitFor({ timeout: 4000 }).then(() => true, () => false)) { await hide.first().click(); await p.waitForTimeout(600); }
    await p.waitForFunction(() => [...document.querySelectorAll('[data-sheet] img')].every((i) => i.complete && i.getBoundingClientRect().height > 20), null, { timeout: 8000 }).catch(() => console.log('no picture', seed, width));
    await p.screenshot({ path: `${HERE}now-${seed}-${width}.png` }); await p.close(); }); }));
await b.close();
