// fetchFresh: a route's read reaches the server on a socket no read used before, so a server that closes an idle
// keep-alive socket as a read arrives on it (bb closes one after 5 s) never resets that read, and a read the server
// fails is a crashed line in the run's failures and an aborted request, never a thrown handler that ends the run. closeBrowser: a route read
// still in flight in a context a failed unit left open is dropped when the browser closes, instead of ending the run.
// still (fast/still.mjs): a control that moves late, on a timer, after a read or on a resize, has moved before a press is measured.
// Run: node --test ui-gallery/states.test.mjs (it needs the gallery's node_modules and Chrome).
import assert from 'node:assert/strict';
import http from 'node:http';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { findings, measurePress } from './checks.mjs';
import { pictureAt } from './pictures.mjs';
import { SOON_MS, still, watchPage } from './fast/still.mjs';
import { closeBrowser, fetchFresh } from './states.mjs';

test('a route read on a socket the server closes as the read arrives still lands', async (t) => {
  // The race, forced: a socket's first request is answered and kept alive, and a second request on it finds the socket closed.
  const used = new WeakSet();
  const server = http.createServer((req, res) => {
    if (used.has(req.socket)) return req.socket.destroy();
    used.add(req.socket);
    req.resume().on('end', () => res.end(JSON.stringify({ ok: true })));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  const page = await browser.newPage();
  await page.route(`${url}/rpc`, async (route) => {
    const res = await fetchFresh(route, []);
    return route.fulfill({ response: res, json: await res.json() });
  });
  // An origin of the server's own, so the page's reads are same-origin and the route answers each.
  await page.route(`${url}/`, (route) => route.fulfill({ contentType: 'text/html', body: '<p>gallery</p>' }));
  await page.goto(`${url}/`);
  const read = () => page.evaluate((at) => fetch(at, { method: 'POST', body: '{}' }).then((r) => r.json()), `${url}/rpc`);
  assert.deepEqual(await read(), { ok: true });
  assert.deepEqual(await read(), { ok: true });
});

test('closing the browser while a route read is in flight in a context left open does not end the run', async (t) => {
  // The race, forced: the server never answers, so the read is in flight when the browser closes.
  const server = http.createServer(() => {});
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.closeAllConnections() || server.close());
  const url = `http://127.0.0.1:${server.address().port}`;
  const unhandled = [];
  const onUnhandled = (error) => unhandled.push(error);
  process.on('unhandledRejection', onUnhandled);
  t.after(() => process.off('unhandledRejection', onUnhandled));
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const ctx = await browser.newContext();
  const failures = [];
  const asked = new Promise((resolve) => ctx.route(`${url}/rpc`, async (route) => { resolve(); await fetchFresh(route, failures); }));
  await ctx.route(`${url}/`, (route) => route.fulfill({ contentType: 'text/html', body: '<p>gallery</p>' }));
  const page = await ctx.newPage();
  await page.goto(`${url}/`);
  page.evaluate((at) => { fetch(at, { method: 'POST', body: '{}' }); }, `${url}/rpc`);
  await asked;
  await closeBrowser(browser);
  await new Promise((resolve) => setTimeout(resolve, 200));
  assert.deepEqual(unhandled.map(String), []);
  assert.deepEqual(failures, []);
});

test('a route read the server fails is a crashed line and an aborted request, and the run goes on', async (t) => {
  // The failure, forced: the server drops every read's socket, as a stalled or busy bb does.
  const server = http.createServer((req) => req.socket.destroy());
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}`;
  const unhandled = [];
  const onUnhandled = (error) => unhandled.push(error);
  process.on('unhandledRejection', onUnhandled);
  t.after(() => process.off('unhandledRejection', onUnhandled));
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const failures = [];
  await page.route(`${url}/rpc/chief_get`, async (route) => {
    const res = await fetchFresh(route, failures); if (!res) return;
    return route.fulfill({ response: res });
  });
  await page.route(`${url}/`, (route) => route.fulfill({ contentType: 'text/html', body: '<p>gallery</p>' }));
  await page.goto(`${url}/`);
  const read = await page.evaluate((at) => fetch(at, { method: 'POST', body: '{}' }).then(() => 'answered', () => 'aborted'), `${url}/rpc/chief_get`);
  await new Promise((resolve) => setTimeout(resolve, 200));
  assert.equal(read, 'aborted');
  assert.equal(failures.length, 1);
  assert.match(failures[0], /^crashed: the \/rpc\/chief_get read failed: /);
  assert.deepEqual(unhandled.map(String), []);
});

/** What moves the control of the page below, once `late` ran after its press. */
const DROP = "document.querySelector('button').style.marginTop = '12px'";
/** What the check of a first press finds on a control that `late` moves after its press, waiting with still(). */
async function pressMoves(t, late) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.addInitScript(watchPage, SOON_MS);
  // The script stands in the page, so its timers are the ones watchPage counts.
  await page.route('http://gallery/', (route) => route.fulfill({ contentType: 'text/html', body: `<div data-bb-plugin="visor"><button>Send</button></div><script>document.querySelector('button').onclick = () => { ${late} };</script>` }));
  await page.route('http://gallery/late**', async (route) => { await new Promise((done) => setTimeout(done, 200)); return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"/>' }); });
  await page.goto('http://gallery/');
  const move = await measurePress(page, page.locator('button'), 'send', null, 'press.png', () => still(page));
  return findings([], [move], { steps: {}, pictures: {} }).filter((line) => line.startsWith('moved: '));
}
for (const [name, late] of [
  ['a timer of 150 ms', `setTimeout(() => { ${DROP}; }, 150)`],
  ['a timer that another starts', `setTimeout(() => setTimeout(() => { ${DROP}; }, 200), 100)`],
  ['a read', `window.reads.task_get = 1; const channel = new MessageChannel(); const end = Date.now() + 300; channel.port1.onmessage = () => { if (Date.now() < end) return channel.port2.postMessage(0); window.reads.task_get = 0; ${DROP}; }; channel.port2.postMessage(0)`],
  ['the first tick of an interval', `setInterval(() => { ${DROP}; }, 100)`],
  ["a read of the plugin's own", `fetch('/late/rpc/task_get').then((answer) => answer.text()).then(() => { ${DROP}; })`],
  ['a fetch past the plugin', `fetch('/late').then(() => { ${DROP}; })`],
  ['an image that lands', `const image = new Image(); image.style.display = 'block'; image.src = '/late.svg'; document.querySelector('div').prepend(image)`],
  ['an animation that starts late', `document.querySelector('button').animate([{ marginTop: '12px' }, { marginTop: '12px' }], { duration: 200, delay: 150, fill: 'forwards' })`],
  ['a transition', `const button = document.querySelector('button'); button.style.transition = 'margin-top 300ms'; button.getBoundingClientRect(); ${DROP}`],
]) {
  test(`a control that ${name} moves after its press is seen to have moved`, async (t) => {
    assert.equal((await pressMoves(t, late)).length, 1);
  });
}

test('a control that stays after its press is not said to have moved', async (t) => {
  assert.deepEqual(await pressMoves(t, ''), []);
});

test('a picture loads when its sample holds it, and one that does not load is a finding unless its sample means it gone', () => {
  const files = { thr_a: { 'proof/held.png': { png: [320, 200, [1, 2, 3]] }, 'proof/copy.png': { copy: 'gate-days.png' } } };
  const at = (rest) => pictureAt(`/api/v1/threads/thr_a/${rest}`, (thread) => files[thread]);
  assert.match(at('thread-storage/files/proof/held.png').body.toString(), /width="320" height="200"/);
  assert.equal(at('thread-storage/files/proof/unheld.png'), null);
  assert.equal(at('host-files/tmp/ui-gallery/gone/shelf.png'), null);
  assert.equal(at('host-files/any/checkout/ui-gallery/seed/scene-tray.png').type, 'image/png');
  assert.equal(at('host-files/any/checkout/ui-gallery/seed/scene-misnamed.png'), null);
  assert.equal(at('thread-storage/files/proof/copy.png').type, 'image/png');
  assert.equal(at('host-files/tmp/ui-gallery/receipt-design.png').type, 'image/svg+xml');
  assert.equal(pictureAt('/api/v1/threads/thr_a/thread-storage/files', () => undefined), null);
  const read = { overflow: [], emptyContrast: [], small: [], zoom: [], cut: [], heading: [], order: [], doubled: [], hostSpill: [], offCentre: [], unpressed: [], steps: 0, pictures: 0, failedPictures: ['proof/unheld.png', 'proof/gone/week.png'] };
  const said = findings([{ kind: 'phone', surface: 'answer', name: 'a', variant: 'seen', file: 'phone/a.png', read }], [], { steps: {}, pictures: {} }).filter((line) => line.startsWith('picture:'));
  assert.deepEqual(said, ['picture: proof/unheld.png does not load, and its sample does not mean it to (pictures.mjs) (phone/a.png)']);
});
