// The stall clock reads how long a server answered nothing, and a patient wait that lost its try to such a stall gets
// another. The stall, forced: the server holds every request for HOLD_MS, as a bb held off the CPU does. A wait of
// WAIT_MS ends a full probe interval past the probe sent in the hold, so that probe has waited past ANSWER_MS by then.
// Run: node --test ui-gallery/stall.test.mjs
import assert from 'node:assert/strict';
import http from 'node:http';
import { describe, test } from 'node:test';
import { patiently, stallClock } from './stall.mjs';

const HOLD_MS = 5000;
const WAIT_MS = 3000;
const after = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** A server that answers at once, but holds every request that arrives before `holdUntil()` until that time. */
async function server(t) {
  let until = 0;
  const srv = http.createServer((req, res) => setTimeout(() => res.end('{"ok":true}'), Math.max(0, until - Date.now())));
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  t.after(() => srv.closeAllConnections() || srv.close());
  return { base: `http://127.0.0.1:${srv.address().port}`, hold: () => { until = Date.now() + HOLD_MS; } };
}
/** A wait that gives back whether `base`/thing answers within WAIT_MS. */
const answers = (base) => () => fetch(`${base}/thing`, { signal: AbortSignal.timeout(WAIT_MS) }).then(() => true, () => false);

// Side by side, as each holds a server of its own and only waits.
describe('a held server', { concurrency: true }, () => {
  test('the clock reads a held server as a stall of about the hold', async (t) => {
    const { base, hold } = await server(t);
    const clock = stallClock(base);
    t.after(() => clock.stop());
    await after(1500);
    assert.equal(clock.stalled(), 0);
    hold();
    await after(HOLD_MS + 1500);
    assert.ok(Math.abs(clock.stalled() - HOLD_MS) < 1000, `read ${clock.stalled()} ms`);
  });

  test('a wait that times out in a stall gets another try and passes', async (t) => {
    const { base, hold } = await server(t);
    const clock = stallClock(base);
    t.after(() => clock.stop());
    await after(1500);
    hold();
    const results = [];
    const wait = answers(base);
    const { done, stalled } = await patiently(clock, async () => { results.push(await wait()); return results.at(-1); });
    assert.deepEqual({ done, results }, { done: true, results: [false, true] }, 'the first try times out in the stall, the second passes');
    assert.ok(stalled > 0);
  });
});

test('a wait that times out with no stall gets no other try', async (t) => {
  const { base } = await server(t);
  const clock = stallClock(base);
  t.after(() => clock.stop());
  let tries = 0;
  const { done, stalled } = await patiently(clock, async () => { tries++; return false; });
  assert.deepEqual({ done, stalled, tries }, { done: false, stalled: 0, tries: 1 });
});
