// The time in which bb gives the window no answer (app/outage.ts): what counts towards it, what it says, and the reads
// that wait for its end.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { createOutage } from "../app/outage.js";
import { reasonOf } from "../app/ui/reason.js";

const START = new Date(2026, 11, 25, 12, 32).getTime();
const SECOND = 1000;
const HOUR = 3_600_000;

/** A window on a page the test shows and hides, with a clock the test moves. */
function windowAt(t: TestContext) {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: START });
  const running = Date.now;
  let frozen = 0;
  t.mock.method(Date, "now", () => running() + frozen);
  const heard = new Set<() => void>();
  const page = { visibilityState: "visible", addEventListener: (_: string, on: () => void) => heard.add(on), removeEventListener: (_: string, on: () => void) => heard.delete(on) };
  Object.assign(globalThis, { document: page });
  const outage = createOutage();
  outage.connection(true);
  return {
    outage,
    pass: (seconds: number) => t.mock.timers.tick(seconds * SECOND),
    /** The clock goes on while the page runs nothing, as in a pocket or a laptop asleep. */
    freeze: (ms: number) => void (frozen += ms),
    show: (visible: boolean) => {
      page.visibilityState = visible ? "visible" : "hidden";
      for (const on of heard) on();
    },
  };
}
const settled = () => new Promise<void>((resolve) => setImmediate(resolve));
const unanswered = () => Object.assign(new Error("Failed to fetch"), { code: "transport_error" });

/** A read the test answers by hand, each try on its own. */
function byHand<T>() {
  const tries: { resolve: (value: T) => void; reject: (cause: Error) => void }[] = [];
  return { tries, call: () => new Promise<T>((resolve, reject) => void tries.push({ resolve, reject })) };
}
/** What came of a read so far. */
function followed<T>(read: Promise<T>) {
  const came: { answer?: T; refused?: string } = {};
  read.then((answer) => (came.answer = answer), (cause: Error) => (came.refused = cause.message));
  return came;
}

test("an outage says nothing for a moment, then that bb reconnects since it began, and is a fault only after 32 seconds in view", (t) => {
  const { outage, pass } = windowAt(t);
  outage.connection(false);
  pass(1);
  assert.deepEqual(outage.get(), { at: "known" });
  pass(1);
  assert.deepEqual(outage.get(), { at: "reconnecting", asOf: START });
  pass(29);
  assert.equal(outage.get().at, "reconnecting");
  pass(1);
  assert.deepEqual(outage.get(), { at: "lost", asOf: START, why: null });
  outage.connection(true);
  assert.deepEqual(outage.get(), { at: "known" });
});

test("a page frozen in an outage has its whole time left once it wakes", (t) => {
  const { outage, pass, freeze } = windowAt(t);
  outage.connection(false);
  freeze(HOUR);
  pass(2);
  assert.deepEqual(outage.get(), { at: "reconnecting", asOf: START });
  pass(29);
  assert.equal(outage.get().at, "reconnecting");
  pass(1);
  assert.equal(outage.get().at, "lost");
});

test("an outage a page finds as it wakes is as of the moment before it froze, unless the tasks were read since", async (t) => {
  const { outage, pass, freeze } = windowAt(t);
  pass(20);
  freeze(HOUR);
  outage.connection(false);
  pass(2);
  assert.deepEqual(outage.get(), { at: "reconnecting", asOf: START + 20 * SECOND });
  outage.connection(true);
  freeze(HOUR);
  pass(1);
  await outage.tasks(async () => ({}), reasonOf);
  const read = Date.now();
  outage.connection(false);
  pass(2);
  assert.deepEqual(outage.get(), { at: "reconnecting", asOf: read });
});

test("time with the page hidden does not count, and the return to it gives the whole time again", (t) => {
  const { outage, pass, show } = windowAt(t);
  outage.connection(false);
  pass(20);
  show(false);
  pass(600);
  assert.equal(outage.get().at, "reconnecting");
  show(true);
  pass(29);
  assert.equal(outage.get().at, "reconnecting");
  pass(1);
  assert.equal(outage.get().at, "lost");
});

test("what is shown stays as old as it was until the tasks are read after the return", async (t) => {
  const { outage, pass } = windowAt(t);
  const tasks = byHand<object>();
  outage.onReturn(() => void outage.tasks(tasks.call, reasonOf));
  outage.connection(false);
  pass(3);
  outage.connection(true);
  assert.deepEqual(outage.get(), { at: "reconnecting", asOf: START });
  tasks.tries[0]!.resolve({});
  await settled();
  assert.deepEqual(outage.get(), { at: "known" });
});

test("a read with no answer is asked again until bb answers, and never reads as failed", async (t) => {
  const { outage, pass } = windowAt(t);
  const read = byHand<string>();
  const came = followed(outage.read(read.call));
  read.tries[0]!.reject(unanswered());
  await settled();
  pass(5);
  assert.equal(read.tries.length, 2);
  assert.equal(outage.get().at, "reconnecting");
  read.tries[1]!.reject(Object.assign(new Error("Bad gateway"), { status: 502, code: "handler_error" }));
  await settled();
  pass(5);
  read.tries[2]!.resolve("the order");
  await settled();
  assert.deepEqual(came, { answer: "the order" });
  assert.deepEqual(outage.get(), { at: "known" });
});

test("a read that hangs on the network that is gone is asked again on the return, and its late failure is dropped", async (t) => {
  const { outage } = windowAt(t);
  const read = byHand<string>();
  const came = followed(outage.read(read.call));
  outage.connection(false);
  outage.connection(true);
  assert.equal(read.tries.length, 2);
  read.tries[0]!.reject(new Error("late"));
  await settled();
  assert.deepEqual(came, {});
  read.tries[1]!.resolve("fresh");
  await settled();
  assert.deepEqual(came, { answer: "fresh" });
});

test("a read bb refuses fails at once, and is asked no more", async (t) => {
  const { outage, pass } = windowAt(t);
  const read = byHand<string>();
  const came = followed(outage.read(read.call));
  read.tries[0]!.reject(new Error("no such task"));
  await settled();
  pass(60);
  assert.deepEqual(came, { refused: "no such task" });
  assert.equal(read.tries.length, 1);
  assert.deepEqual(outage.get(), { at: "known" });
});

test("a refused read of every task is a fault at once, with bb's reason, until one lands", async (t) => {
  const { outage } = windowAt(t);
  await assert.rejects(outage.tasks(async () => { throw new Error("the store is locked"); }, reasonOf));
  assert.deepEqual(outage.get(), { at: "lost", asOf: START, why: "the store is locked" });
  await outage.tasks(async () => ({}), reasonOf);
  assert.deepEqual(outage.get(), { at: "known" });
});

test("a read nobody waits for any more is asked no more, and ends its part of the outage", async (t) => {
  const { outage, pass } = windowAt(t);
  const read = byHand<string>();
  let wanted = true;
  const came = followed(outage.read(read.call, () => wanted));
  read.tries[0]!.reject(unanswered());
  await settled();
  pass(3);
  assert.equal(outage.get().at, "reconnecting");
  wanted = false;
  pass(5);
  await settled();
  assert.equal(read.tries.length, 1);
  assert.deepEqual(came, {});
  assert.deepEqual(outage.get(), { at: "known" });
});
