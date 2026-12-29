// What every press of visor shares, tested alone: an act runs once, says why it failed and can be pressed again
// (app/ui/act.ts, useAct), and the second tap of a double one reaches nothing that came under the finger
// (app/ui/tap.ts). The lint holds each press to it (design-system.test.ts), so the walks press each thing once.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { endActsWith, useAct } from "../app/ui/act.js";
import { guardTap } from "../app/ui/tap.js";

/** A press as the guard asks of it: the one named, in visor or in bb's own part of the page. */
class Thing {
  readonly visor: boolean;
  readonly control: Thing | null;
  readonly press: boolean;
  readonly textContent: string;
  constructor({ visor = true, press = true, control = null, label = "" }: { visor?: boolean; press?: boolean; control?: Thing | null; label?: string } = {}) {
    this.textContent = label;
    this.visor = visor;
    this.press = press;
    this.control = control;
  }
  getAttribute(): null {
    return null;
  }
  closest(selector: string): Thing | null {
    if (selector === "label") return this.control ? this : null;
    if (selector.startsWith("[data-bb-plugin")) return this.visor ? this : null;
    return this.press ? this : null;
  }
}
Object.assign(globalThis, {
  Element: Thing,
  IS_REACT_ACT_ENVIRONMENT: true,
  window: Object.assign(globalThis, { HTMLIFrameElement: class {} }),
  document: { addEventListener() {}, removeEventListener() {} },
});

let clock = 0;
performance.now = () => clock;
/** Clicks a thing `after` ms past the last click, and runs what it does unless the guard took the click. */
function tap(on: Thing, { after = 120, x = 100, y = 100, detail = 1, does = () => {} }: { after?: number; x?: number; y?: number; detail?: number; does?: () => void } = {}): boolean {
  clock += after;
  let reached = true;
  guardTap({ target: on, timeStamp: clock, clientX: x, clientY: y, detail, preventDefault: () => (reached = false), stopImmediatePropagation() {} } as unknown as MouseEvent);
  if (reached) does();
  return reached;
}
const APART = { after: 5000 };

test("the second tap of a double one reaches nothing that came under the finger, a press or the ground", () => {
  const [press, ground, ofBb] = [() => new Thing(), () => new Thing({ press: false }), () => new Thing({ visor: false })];
  // The ground of a popup closes it, and a press of bb's own menu can open one of visor.
  for (const [first, arrived] of [[press, press], [press, ground], [press, ofBb], [ground, press], [ofBb, press], [ofBb, ground]] as const) {
    assert.equal(tap(first(), APART), true);
    assert.equal(tap(arrived()), false);
  }
});

test("a tap later, or in another place, reaches what stands there", () => {
  tap(new Thing(), APART);
  assert.equal(tap(new Thing(), { after: 600 }), true);
  assert.equal(tap(new Thing(), { y: 160 }), true);
});

test("two taps on what still stands both count, when the first ran no act", () => {
  const pager = new Thing();
  tap(pager, APART);
  assert.equal(tap(pager), true);
  // The chief's queue draws its pager anew at each step.
  tap(new Thing({ label: "Next" }), APART);
  assert.equal(tap(new Thing({ label: "Next" })), true);
});

test("a label's tap reaches its control, a key's click is no tap, and what bb draws keeps its double taps", () => {
  const box = new Thing();
  tap(new Thing({ control: box }), APART);
  assert.equal(tap(box, { after: 0 }), true);
  tap(new Thing(), APART);
  assert.equal(tap(new Thing(), { detail: 0 }), true);
  tap(new Thing({ visor: false }), APART);
  assert.equal(tap(new Thing({ visor: false })), true);
});

/** useAct as a press holds it, in a view that draws nothing. */
async function press() {
  const held: { act?: ReturnType<typeof useAct> } = {};
  const node = { nodeType: 1, nodeName: "DIV", tagName: "DIV", namespaceURI: "http://www.w3.org/1999/xhtml", addEventListener() {}, ownerDocument: { nodeType: 9, addEventListener() {} } };
  const View = () => {
    held.act = useAct();
    return null;
  };
  await React.act(async () => createRoot(node as unknown as Element).render(React.createElement(View)));
  return () => held.act!;
}

test("two quick taps run an act once, however fast it ends", async () => {
  const act = await press();
  const button = new Thing();
  let ran = 0;
  const once = () => act().run(async () => (ran += 1));
  await React.act(async () => void tap(button, { ...APART, does: once }));
  assert.equal(act().pending, false);
  await React.act(async () => void tap(button, { does: once }));
  assert.equal(ran, 1);
  await React.act(async () => void tap(button, { ...APART, does: once }));
  assert.equal(ran, 2);
});

test("what a slow act puts under the finger takes no tap that comes as it lands", async () => {
  const act = await press();
  let end = () => {};
  await React.act(async () => void tap(new Thing(), { ...APART, does: () => act().run(() => new Promise<void>((done) => (end = done))) }));
  clock += 900;
  await React.act(async () => end());
  assert.equal(tap(new Thing()), false);
  assert.equal(tap(new Thing(), { after: 600 }), true);
  // The next sheet can come later still, once bb said that the task is closed.
  await React.act(async () => void tap(new Thing({ label: "End the task" }), { ...APART, does: () => act().run(async () => {}) }));
  clock += 1600;
  await press();
  assert.equal(tap(new Thing({ label: "End the task" })), false);
});

test("an armed press takes its second tap whatever comes elsewhere on the page meanwhile", async () => {
  const act = await press();
  const button = new Thing();
  await React.act(async () => void tap(button, { ...APART, does: () => act().confirm(async () => {}) }));
  clock += 3000;
  await press();
  assert.equal(tap(button), true);
  await React.act(async () => act().reset());
});

test("a press under way takes no other, by a key either", async () => {
  const act = await press();
  let ran = 0;
  let end = () => {};
  const slow = () => act().run(() => new Promise<void>((done) => { ran += 1; end = done; }));
  await React.act(async () => slow());
  assert.equal(act().pending, true);
  await React.act(async () => slow());
  assert.equal(ran, 1);
  await React.act(async () => end());
  assert.equal(act().pending, false);
});

/** Runs a test with a read that follows each act and lands when told to, and a clock moved by hand. */
async function withRead(run: (read: { asked: () => number; land: () => void; fail: () => void }) => Promise<void>) {
  let asked = 0;
  let land = () => {};
  let fail = () => {};
  endActsWith(() => new Promise<void>((done, failed) => { asked += 1; land = done; fail = () => failed(new Error("the read failed")); }));
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    await run({ asked: () => asked, land: () => land(), fail: () => fail() });
  } finally {
    mock.timers.reset();
    endActsWith(async () => {});
  }
}

test("an act is under way until the page read its result, and then takes no second tap at once", () =>
  withRead(async (read) => {
    const act = await press();
    await React.act(async () => void tap(new Thing(), { ...APART, does: () => act().run(async () => {}, { keep: true }) }));
    assert.deepEqual([read.asked(), act().pending, act().doneOn()], [1, true, false]);
    clock += 900;
    await React.act(async () => read.land());
    assert.deepEqual([act().pending, act().doneOn()], [false, true]);
    assert.equal(tap(new Thing()), false);
  }));

test("a result that never shows, or a read that fails, frees the press", () =>
  withRead(async (read) => {
    const act = await press();
    await React.act(async () => act().run(async () => {}));
    await React.act(async () => mock.timers.tick(2999));
    assert.equal(act().pending, true);
    await React.act(async () => mock.timers.tick(1));
    assert.equal(act().pending, false);
    await React.act(async () => act().run(async () => {}));
    await React.act(async () => read.fail());
    assert.deepEqual([act().pending, act().error], [false, null]);
  }));

test("an act that failed, or that shows its result itself, waits for no read", () =>
  withRead(async (read) => {
    const act = await press();
    await React.act(async () => act().run(() => Promise.reject(new Error("GitHub did not answer"))));
    assert.deepEqual([act().pending, act().error], [false, "GitHub did not answer"]);
    await React.act(async () => act().run(async () => {}, { ownResult: true }));
    assert.deepEqual([act().pending, read.asked()], [false, 0]);
  }));

test("a late result ends its own run alone, never the next one of the same press", () =>
  withRead(async (read) => {
    const act = await press();
    await React.act(async () => act().run(async () => {}));
    const landFirst = read.land;
    await React.act(async () => act().reset());
    let end = () => {};
    await React.act(async () => act().run(() => new Promise<void>((done) => (end = done))));
    await React.act(async () => landFirst());
    assert.equal(act().pending, true);
    await React.act(async () => end());
  }));

test("an act that fails says why, until it is pressed again and works", async () => {
  const act = await press();
  await React.act(async () => act().run(() => Promise.reject(new Error("GitHub did not answer")), { key: "merge" }));
  assert.equal(act().error, "GitHub did not answer");
  assert.equal(act().errorOn("merge"), "GitHub did not answer");
  assert.equal(act().errorOn("close"), null);
  assert.equal(act().pending, false);
  await React.act(async () => act().run(async () => {}));
  assert.equal(act().error, null);
});

test("an act that asks for two presses arms on the first, and falls back to rest", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const act = await press();
  let ran = 0;
  const confirm = () => act().confirm(async () => (ran += 1));
  await React.act(async () => confirm());
  assert.deepEqual([act().armedOn(), ran], [true, 0]);
  await React.act(async () => mock.timers.tick(8000));
  assert.equal(act().armedOn(), false);
  // The second tap of a double one could not have read what it would take.
  const button = new Thing();
  await React.act(async () => void tap(button, { ...APART, does: confirm }));
  await React.act(async () => void tap(button, { does: confirm }));
  assert.deepEqual([act().armedOn(), ran], [true, 0]);
  await React.act(async () => void tap(button, { ...APART, does: confirm }));
  assert.equal(ran, 1);
  mock.timers.reset();
});
