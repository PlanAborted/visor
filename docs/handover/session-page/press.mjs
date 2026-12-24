// Presses the folds and rows no picture showed yet. node press.mjs <tree> <data>
import fs from 'node:fs'; import { createRequire } from 'node:module';
const [tree, data] = process.argv.slice(2); const { chromium } = createRequire(`${tree}/ui-gallery/fast.mjs`)('playwright-core');
const HERE = process.env.OUT; const { threads } = JSON.parse(fs.readFileSync(`${data}/seeded.json`, 'utf8'));
const b = await chromium.launch({ channel: 'chrome' });
await Promise.all([['fold', 'waiting-review', 'All that is recorded here'], ['foldi', 'interview', 'What Claude read'], ['later', 'interview', 'Show the '], ['step', 'question', 'Rename the tiers in the API'], ['past', 'built', 'Build']].map(async ([name, seed, press]) => {
  const p = await (await b.newContext({ viewport: { width: 1440, height: 850 }, colorScheme: 'dark' })).newPage();
  await p.goto(`http://127.0.0.1:38970/plugins/visor/task/${threads[seed]}`); await p.locator('[data-sheet]').first().waitFor({ timeout: 9000 });
  const hide = p.locator('button[aria-label^="Hide right panel"]'); if (await hide.first().waitFor({ timeout: 3000 }).then(() => true, () => false)) { await hide.first().click(); await p.waitForTimeout(500); }
  await p.locator('[data-bb-plugin="visor"] button').filter({ hasText: press }).filter({ visible: true }).last().click({ timeout: 4000 }).catch((e) => console.log(name, e.message.slice(0, 90))); await p.waitForTimeout(900);
  await p.screenshot({ path: `${HERE}y-${name}.png` }); }));
await b.close();
