// measureDock: a group of the task list that slides and turns back passes also where a frame takes most of a slide's time,
// as on a busy Mac, and one that jumps as it turns back is still named.
// Run: node --test ui-gallery/dock.test.mjs (it needs the gallery's node_modules and Chrome).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { measureDock } from './checks.mjs';

/** A list with one group at its foot, whose rows slide in 220 ms as the plugin's do (app/ui/Dock.tsx). */
const PAGE = `<style data-still></style><style>
  main { position: relative; height: 600px } [data-dock] { position: absolute; bottom: 0; width: 100% } h2 { margin: 0; height: 30px }
  [data-dock-rows] { display: grid; grid-template-rows: 0fr; transition: grid-template-rows 220ms linear } [data-dock-rows] > div { overflow: hidden }
  .open [data-dock-rows] { grid-template-rows: 1fr } .cut [data-dock-rows] { transition: none }
</style><main><div data-list-live><h2>Needs you</h2></div><div data-dock><section data-dock-group="done">
  <h2><button aria-expanded="false"><span>Done</span></button></h2><div data-dock-rows><div><p style="height: 200px; margin: 0"></p></div></div>
</section></div></main>`;
/** A frame that comes this late leaves two of them longer than the slide. */
const LATE_MS = 160;

async function wrongs(t, { turnsBack = true } = {}) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setContent(PAGE);
  await page.evaluate(([late, slidesBack]) => {
    const frame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (then) => setTimeout(() => frame(then), late);
    const group = document.querySelector('section');
    group.querySelector('button').onclick = () => { const open = group.classList.toggle('open'); group.classList.toggle('cut', !open && !slidesBack); };
  }, [LATE_MS, turnsBack]);
  return measureDock(page);
}

test('a slide that two late frames outlast is measured half way, and passes', async (t) => {
  assert.deepEqual(await wrongs(t), []);
});

test('a group that jumps shut as it is turned back is named', async (t) => {
  assert.match((await wrongs(t, { turnsBack: false })).join('\n'), /Done jumps \d+ px when it is turned back on the way/);
});
