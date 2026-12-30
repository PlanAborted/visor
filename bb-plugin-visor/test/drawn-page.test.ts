// The frame of a page a session made (app/ui/drawn-page.ts): the size it takes from what the page says, and the document it
// loads. The gallery's scene drawn-pages draws a page of each kind in a real browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { withPictures } from "../app/mockup.js";
import { documentOf, fitAgain, fitIn, fitTo, fromPage, themeCss, vwOf, type Fit } from "../app/ui/drawn-page.js";

/** The frame once a page that needs `needs(width, vw)` has said its size until nothing changes. */
function settled(fit: Fit, needs: (at: number, vw: number) => number, height = 100): Fit {
  for (let said = 0; said < 50 && fit.height === null; said++) fit = fitTo(fit, { at: fit.wide, width: Math.max(fit.wide, needs(fit.wide, vwOf(fit) ?? fit.wide)), height, vw: vwOf(fit), anew: false });
  return fit;
}

test("a page that adapts keeps the width of its room, at its own height", () => {
  assert.deepEqual(settled(fitIn(342, 400), () => 300, 912.4), { ...fitIn(342, 913), height: 913 });
});

test("a page of a fixed width is laid out at it, its room is as tall as it is drawn, and a share of its window is one of that width", () => {
  const fit = settled(fitIn(360, 400), () => 1440, 800);
  assert.equal(fit.wide, 1440);
  assert.equal(fit.shown, 200);
  assert.equal(vwOf(fit), null);
});

test("a page centred in a frame too narrow says half of what it lacks each time, and is whole at the third width", () => {
  const widths = new Set<number>();
  const fit = settled(fitIn(342, 400), (at) => { widths.add(at); return at + (1440 - at) / 2; });
  assert.equal(widths.size, 3);
  assert.ok(fit.wide >= 1438 && fit.wide <= 1441, `${fit.wide}`);
});

test("a page wider than any window is whole once a share of its window is one of the room, in a new room too", () => {
  const needs = (_: number, vw: number) => vw + 48;
  const fit = settled(fitIn(342, 400), needs);
  assert.equal(fit.wide, 390);
  assert.equal(vwOf(fit), 342);
  const turned = settled(fitAgain(fit, 390), needs);
  assert.equal(turned.wide, 438);
  assert.equal(vwOf(turned), 390);
});

test("a page that runs past its frame whatever visor does stops the search, and still has a height", () => {
  const fit = settled(fitIn(342, 400), (at) => at * 1.1);
  assert.equal(fit.height, 100);
  assert.ok(fit.wide < 342 * 1.5, `${fit.wide}`);
});

test("a new room starts anew, holds the look it had, and hears nothing measured in the old one", () => {
  const before = settled(fitIn(360, 400), () => 1440, 800);
  const turned = fitAgain(before, 800);
  assert.equal(turned.wide, 800);
  assert.equal(turned.shown, 200);
  assert.equal(turned.scale, 0.25);
  assert.equal(fitTo(turned, { at: 1440, width: 1440, height: 800, vw: null, anew: false }), turned);
  assert.equal(fitTo(turned, { at: 800, width: 800, height: 800, vw: 360, anew: false }), turned);
});

test("a room as wide as the page is laid out already keeps its height, as the page says nothing new", () => {
  const fit = fitAgain(settled(fitIn(360, 400), () => 800, 1376), 800);
  assert.equal(fit.height, 1376);
  assert.equal(fit.shown, 1376);
  assert.equal(fit.scale, 1);
});

test("a page that changed is laid out at its room again, as it may need less than it did, and one that said so before its frame widened is once it has the new width", () => {
  const wide = settled(fitIn(360, 400), () => 1200, 300);
  const changed = { width: 1200, height: 21, vw: null, anew: true };
  assert.equal(fitTo(wide, { ...changed, at: 1200 }).wide, 360);
  const early = fitTo(wide, { ...changed, at: 360 });
  assert.equal(early.wide, 1200);
  const again = fitTo(early, { ...changed, at: 1200, anew: false });
  assert.equal(again.wide, 360);
  assert.equal(settled(again, () => 300).wide, 360);
});

test("only visor's own words are read from a page, which can send anything", () => {
  const size = { at: 342, width: 342, height: 90, vw: null, anew: false };
  assert.deepEqual(fromPage({ "visor-page": size }), { size });
  assert.deepEqual(fromPage({ "visor-page": { link: "https://example.com/a" } }), { link: "https://example.com/a" });
  for (const other of [null, "x", {}, size, { "visor-page": null }, { "visor-page": { ...size, height: Infinity } }, { "visor-page": { ...size, width: "1" } }, { "visor-page": { link: "javascript:alert(1)" } }]) assert.equal(fromPage(other), null);
});

test("a share of the window is one of the screen or the room, in styles alone, and a class's name keeps its letters", () => {
  const page = `<style>.h-100vh{height:100vh;top:calc(50vh - -10dvh)}.min-h-\\[100vh\\]{min-height:.5vh}</style><p class="h-100vh" style="height:20svh;width:calc(100vw - 8px)">100vh</p>`;
  const drawn = documentOf(page, { base: "http://bb/a?b=1&c", theme: ":root{}", css: "", screen: 800 });
  assert.ok(drawn.endsWith(`<style>.h-100vh{height:800px;top:calc(400px - -80px)}.min-h-\\[100vh\\]{min-height:4px}</style><p class="h-100vh" style="height:160px;width:calc(calc(100 * var(--visor-page-vw, 1vw)) - 8px)">100vh</p>`), drawn.slice(-320));
  assert.ok(drawn.startsWith('<base href="http://bb/a?b=1&amp;c">'));
});

test("the theme goes under the names pages use, and a value cannot end its rule", () => {
  const css = themeCss(true, (name) => (name === "--foreground" ? " #fff" : name === "--radius" ? "8px;}</style>" : ""));
  assert.match(css, /^:root\{color-scheme:dark;.*\}$/);
  assert.match(css, /--card-foreground:#fff;/);
  assert.match(css, /--radius:8px\/style;/);
  assert.doesNotMatch(css, /--background/);
});

const FOLDER = "http://bb/api/v1/threads/thr_a/thread-storage/files/";
/** The page with each picture given as its file's name, and what was asked for. One named gone does not load. */
async function pictured(page: string) {
  const asked: string[] = [];
  const drawn = await withPictures(page, `${FOLDER}mockups/phone/index.html`, async (address) => {
    asked.push(address.slice(FOLDER.length));
    if (address.includes("gone")) throw new Error("404");
    return `data:${address.slice(address.lastIndexOf("/") + 1)}`;
  });
  return { drawn, asked };
}

test("a page gets its pictures inside it, from a src, a style or a script", async () => {
  const cases = [
    [`<img src="1.png">`, `<img src="data:1.png">`],
    [`<img src=1.png>`, `<img src=data:1.png>`],
    [`<img src="a (1).png?v=2">`, `<img src="data:a%20(1).png?v=2">`],
    [`<img src="today's.png">`, `<img src="data:today's.png">`],
    [`<p style="background:url(../top.jpg)">`, `<p style="background:url(data:top.jpg)">`],
    [`<style>p{background:url('1.svg')}</style>`, `<style>p{background:url('data:1.svg')}</style>`],
    ['<script>const at={"shots":["1.png",`2.png`]}</script>', '<script>const at={"shots":["data:1.png",`data:2.png`]}</script>'],
    [`<script>const at={"chip":"","note":"The user's list","shots":["1.png"]}</script>`, `<script>const at={"chip":"","note":"The user's list","shots":["data:1.png"]}</script>`],
    [`<script>a.style.background="url(1.png)";b.innerHTML='<img src=2.png>'</script>`, `<script>a.style.background="url(data:1.png)";b.innerHTML='<img src=data:2.png>'</script>`],
    [`<button onclick="big.src='2.png'">`, `<button onclick="big.src='data:2.png'">`],
    [`<svg><image x="1" href="1.png"/></svg>`, `<svg><image x="1" href="data:1.png"/></svg>`],
    [`<video poster="1.png">`, `<video poster="data:1.png">`],
  ] as const;
  for (const [page, drawn] of cases) assert.equal((await pictured(page)).drawn, drawn);
});

test("a picture's name in a text, a link or a label stays, and so does one that does not load", async () => {
  for (const page of [`<p>The sheet (1.png) shows "1.png"</p>`, `<a href="1.png">Whole</a>`, `<b title="1.png">`, `<i alt='1.png'>`]) assert.deepEqual(await pictured(page), { drawn: page, asked: [] });
  assert.equal((await pictured(`<img src="gone.png">`)).drawn, `<img src="gone.png">`);
});

test("a page cannot have visor read what is no picture of its thread's folder", async () => {
  for (const name of ["../notes.md?.png", "../plan.json#.png", "..%2f..%2fx.png", "../../../../thr_b/thread-storage/files/b.png", "/api/v1/x.png", "https://example.com/a.png"]) assert.deepEqual((await pictured(`<script>const s="${name}"</script><img src="${name}">`)).asked, [], name);
});

test("a picture inside a style is no size of the window", () => {
  const page = `<p style="background:url(data:image/png;base64,A/5vh+B);height:50vh">`;
  assert.ok(documentOf(page, { base: "", theme: "", css: "", screen: 800 }).endsWith(`url(data:image/png;base64,A/5vh+B);height:400px">`));
});
