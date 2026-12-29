// The user's presses that a session hears of (kernel/presses.ts): whom each answers, when, and who waits for its end.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createPresses } from "../kernel/index.js";

const THREAD = "thr_task";
const neverUnheard = (cause: unknown) => assert.fail(String(cause));

/** A press whose message to the thread is held until `arrive`. */
function held() {
  const presses = createPresses();
  let arrive = () => {};
  const onItsWay = new Promise<void>((resolve) => (arrive = resolve));
  const press = async (to = THREAD) => {
    presses.leaving(to);
    await onItsWay;
    return "sent";
  };
  const states = async (run: Promise<unknown>) => Promise.race([run.then(() => "over"), new Promise((resolve) => setImmediate(resolve, "waits"))]);
  return { presses, press, arrive, states };
}

test("a press answers once its message leaves, and what waits for the press waits for the message", async () => {
  const { presses, press, arrive, states } = held();
  assert.equal(await presses.run(THREAD, () => press(), async () => "kept", neverUnheard), "kept");
  const settled = presses.settled(THREAD);
  assert.equal(await states(settled), "waits");
  assert.equal(await states(presses.settled("thr_other")), "over");
  arrive();
  await settled;
});

test("a press run whole answers only once its message arrived, and is waited for too", async () => {
  const { presses, press, arrive, states } = held();
  const run = presses.whole(THREAD, () => press());
  assert.equal(await states(run), "waits");
  assert.equal(await states(presses.settled(THREAD)), "waits");
  arrive();
  assert.equal(await run, "sent");
});

test("a message to another thread answers no press", async () => {
  const { presses, press, arrive, states } = held();
  const run = presses.run(THREAD, () => press("thr_other"), async () => "kept", neverUnheard);
  assert.equal(await states(run), "waits");
  arrive();
  assert.equal(await run, "sent");
});

test("a press that fails before its message leaves is refused, and one that fails after is unheard", async () => {
  const presses = createPresses();
  const unheard: unknown[] = [];
  const fails = async () => {
    await Promise.resolve();
    throw new Error("fetch failed");
  };
  await assert.rejects(presses.run(THREAD, fails, async () => "kept", (cause) => unheard.push(cause)), /fetch failed/);
  assert.equal(await presses.run(THREAD, async () => (presses.leaving(THREAD), new Promise<string>((_, reject) => setImmediate(reject, new Error("fetch failed")))), async () => "kept", (cause) => unheard.push(cause)), "kept");
  await presses.settled(THREAD);
  assert.equal(unheard.length, 1);
});
