// The stall clock: how long the practice bb answered nothing. A busy laptop can hold bb's process off the CPU for many
// seconds (its log names event-loop stalls of up to 14 s with a few ms of its own CPU), and a wait bounded by wall time
// then fails for a plugin that draws. The clock asks bb's /health, served on bb's event loop in about 2 ms, once a
// PROBE_MS, and counts the whole time of each probe slower than ANSWER_MS, a probe still in flight included.
import http from 'node:http';

/** How often the clock asks bb: a stall shorter than this is not a cause a wait of a minute fails on. */
const PROBE_MS = 1000;
/** A probe answered within this counts no stall, and one slower counts its whole time: /health answers in about 2 ms on an idle bb (measured 2026-12-07). */
const ANSWER_MS = 1000;
/**
 * The most tries a patient wait makes. Each try is a whole wait, so three tries let a 60 s wait outlast a stall of two
 * minutes; a bb stalled longer than that is a run to fail, not to wait on.
 */
const MAX_TRIES = 3;

/** The ms a probe sent at `sentAt` waited, when that is longer than ANSWER_MS; else none. */
const silence = (sentAt) => (Date.now() - sentAt > ANSWER_MS ? Date.now() - sentAt : 0);

/**
 * Starts asking `base`/health and gives back `stalled()`, the ms bb answered nothing since the clock started, and
 * `stop()`. Each probe opens a socket of its own and closes it, so a keep-alive socket bb closes never fails one.
 */
export function stallClock(base) {
  let total = 0;
  let sentAt = null;
  let request = null;
  let timer = null;
  let stopped = false;
  const probe = () => {
    sentAt = Date.now();
    const ended = () => {
      if (sentAt === null) return;
      total += silence(sentAt);
      sentAt = null;
      request = null;
      if (!stopped) timer = setTimeout(probe, PROBE_MS);
    };
    request = http.get(`${base}/health`, { agent: false }, (res) => res.resume().on('end', ended).on('error', ended));
    request.on('error', ended);
  };
  probe();
  return {
    stalled: () => total + (sentAt === null ? 0 : silence(sentAt)),
    stop() {
      stopped = true;
      clearTimeout(timer);
      sentAt = null;
      request?.destroy();
    },
  };
}

/**
 * Runs `wait`, a wait that gives back whether its thing happened in time, and runs it again while bb stalled during
 * the try it lost, up to MAX_TRIES. Gives back whether it happened, and the ms bb answered nothing during the wait.
 */
export async function patiently(clock, wait) {
  const from = clock.stalled();
  for (let tries = 1; ; tries++) {
    const before = clock.stalled();
    if (await wait()) return { done: true, stalled: clock.stalled() - from };
    if (clock.stalled() === before || tries === MAX_TRIES) return { done: false, stalled: clock.stalled() - from };
  }
}
