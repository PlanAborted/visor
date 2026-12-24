// Draws the mockup's Overview, with its sidebar, in each of its scenes, dark, at 1440 and 390 px. From the repo's root:
//   git show docs/ui-research:docs/research/ui-redesign/mockup/index.html > <folder>/mockup.html
//   node docs/handover/sidebar-overview/mock.mjs <folder>      the pictures go beside mockup.html, <scene>-<width>.png
// It needs ui-gallery's packages (bin/ui-gallery installs them on its first run) and Google Chrome.
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const { chromium } = createRequire(new URL('../../../ui-gallery/fast.mjs', import.meta.url))('playwright-core');
const folder = path.resolve(process.argv[2] ?? '');
const mockup = pathToFileURL(path.join(folder, 'mockup.html')).href;
const browser = await chromium.launch({ channel: 'chrome' });
await Promise.all([[1440, 1000], [390, 844]].map(async ([width, height]) => {
  const page = await (await browser.newContext({ viewport: { width, height }, isMobile: width < 500, hasTouch: width < 500, colorScheme: 'dark' })).newPage();
  const shot = async (name, scene, at) => {
    await page.goto('about:blank');
    await page.goto(`${mockup}?scene=${scene}&theme=dark&bare=1#/${at}`);
    await page.waitForTimeout(200);
    // In its bare mode the mockup's window has no size of its own at a desk: without this the page is empty.
    await page.evaluate(([w, h]) => { document.body.style.margin = 0; Object.assign(document.getElementById('win').style, { position: 'fixed', inset: '0', width: `${w}px`, height: `${h}px`, borderRadius: 0 }); }, [width, height]);
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(folder, `${name}-${width}.png`) });
  };
  for (const scene of ['day', 'one', 'calm', 'back', 'down', 'fresh', 'all']) await shot(scene, scene, 'overview');
  for (const at of ['since', 'week']) await shot(at, 'day', at);
}));
await browser.close();
