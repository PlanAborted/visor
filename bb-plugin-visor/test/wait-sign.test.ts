// The late sign of a wait (app/ui/late.ts), on a clock moved by hand.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { useHeldSign, useLateSign, type LateSign } from "../app/ui/late.js";
import { DIM_LATE } from "../components/ui/motion.js";

Object.assign(globalThis, {
  IS_REACT_ACT_ENVIRONMENT: true,
  window: Object.assign(globalThis, { HTMLIFrameElement: class {} }),
  document: { addEventListener() {}, removeEventListener() {} },
});

/** The sign as a view draws it: what it says now, whether it waits, and the clock. */
async function sign() {
  mock.timers.enable({ apis: ["setTimeout"] });
  const node = { nodeType: 1, nodeName: "DIV", tagName: "DIV", namespaceURI: "http://www.w3.org/1999/xhtml", addEventListener() {}, ownerDocument: { nodeType: 9, addEventListener() {} } };
  const root = createRoot(node as unknown as Element);
  let says: LateSign | null = null;
  let held = false;
  const View = ({ waits }: { waits: boolean }) => {
    says = useLateSign(waits);
    held = useHeldSign(waits);
    return null;
  };
  return {
    says: () => says,
    held: () => held,
    waits: (waits: boolean) => React.act(async () => root.render(React.createElement(View, { waits }))),
    pass: (ms: number) => React.act(async () => mock.timers.tick(ms)),
    end: async () => {
      await React.act(async () => root.unmount());
      mock.timers.reset();
    },
  };
}

test("a wait says nothing for 300 ms, and a short one never does", async () => {
  const it = await sign();
  await it.waits(false);
  assert.equal(it.says(), "ready");
  await it.waits(true);
  await it.pass(299);
  assert.equal(it.says(), "quiet");
  await it.waits(false);
  await it.pass(1000);
  assert.equal(it.says(), "ready");
  await it.waits(true);
  await it.pass(299);
  assert.equal(it.says(), "quiet");
  await it.pass(1);
  assert.equal(it.says(), "waiting");
  await it.end();
});

test("a sign that shows stays 300 ms in all, also when its wait ends meanwhile", async () => {
  const it = await sign();
  await it.waits(true);
  await it.pass(300);
  await it.pass(100);
  await it.waits(false);
  await it.pass(199);
  assert.equal(it.says(), "waiting");
  await it.pass(1);
  assert.equal(it.says(), "ready");
  await it.end();
});

test("a long wait keeps its sign to its end, and the next one starts quiet", async () => {
  const it = await sign();
  await it.waits(true);
  await it.pass(300);
  await it.pass(5000);
  assert.equal(it.says(), "waiting");
  await it.waits(false);
  assert.equal(it.says(), "ready");
  await it.waits(true);
  assert.equal(it.says(), "quiet");
  await it.end();
});

test("a view holds the sign of a read that lands right after it showed, and draws a quick read at once", async () => {
  const it = await sign();
  await it.waits(true);
  await it.pass(299);
  await it.waits(false);
  assert.equal(it.held(), false);
  await it.waits(true);
  await it.pass(300);
  await it.pass(10);
  await it.waits(false);
  await it.pass(289);
  assert.equal(it.held(), true);
  await it.pass(1);
  assert.equal(it.held(), false);
  await it.end();
});

test("a press that is off dims no earlier than the word shows", async () => {
  const dims = Number(/disabled:delay-(\d+)/.exec(DIM_LATE)?.[1]);
  const it = await sign();
  await it.waits(true);
  await it.pass(dims - 1);
  assert.equal(it.says(), "quiet");
  await it.pass(1);
  assert.equal(it.says(), "waiting");
  await it.end();
});
