// A thread that closes in front of the user (app/settling.ts#useSettling): bb says it before visor read what closed it, so
// it settles until a read that began after it, and work that just landed never reads as closed before it landed.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { useSettling } from "../app/settling.js";
import { SETTLE_MS } from "../read/turn.js";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true, window: Object.assign(globalThis, { HTMLIFrameElement: class {} }) });

const thread = (isArchived: boolean, status = "idle") => ({ id: "thr_a", status, isArchived });

/** A view of one thread that draws nothing. `drawn` is what each of its draws was told, and `land` ends the reads asked so far. */
function viewOf() {
  const node = { nodeType: 1, nodeName: "DIV", tagName: "DIV", namespaceURI: "http://www.w3.org/1999/xhtml", addEventListener() {}, ownerDocument: { nodeType: 9, addEventListener() {} } };
  const root = createRoot(node as unknown as Element);
  const drawn: { closed: boolean; settles: boolean }[] = [];
  const reads: (() => void)[] = [];
  const readSince = () => new Promise<void>((done) => void reads.push(done));
  const View = ({ of }: { of: ReturnType<typeof thread> }) => {
    const settles = useSettling([of], () => null, readSince).has("thr_a");
    React.useLayoutEffect(() => void drawn.push({ closed: of.isArchived, settles }));
    return null;
  };
  return {
    drawn,
    reads: () => reads.length,
    settles: () => drawn.at(-1)?.settles,
    show: (of: ReturnType<typeof thread>) => React.act(async () => root.render(React.createElement(View, { of }))),
    land: () => React.act(async () => reads.splice(0).forEach((done) => done())),
  };
}

test("a thread that closes settles from the first draw that shows it closed, until its task was read since", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const view = viewOf();
  await view.show(thread(false));
  assert.deepEqual([view.settles(), view.reads()], [false, 0]);
  await view.show(thread(true));
  await React.act(async () => t.mock.timers.tick(SETTLE_MS));
  assert.equal(view.reads(), 1);
  assert.ok(view.drawn.filter(({ closed }) => closed).every(({ settles }) => settles), "no draw takes it for closed before the read, however long that lasts");
  await view.land();
  assert.equal(view.settles(), false);
});

test("a thread first seen closed has settled, and nothing is read for it", async () => {
  const view = viewOf();
  await view.show(thread(true));
  assert.deepEqual([view.settles(), view.reads()], [false, 0]);
});

test("a thread opened again and closed again is read again", async () => {
  const view = viewOf();
  await view.show(thread(false));
  await view.show(thread(true));
  await view.land();
  await view.show(thread(false));
  assert.equal(view.settles(), false);
  await view.show(thread(true));
  assert.deepEqual([view.settles(), view.reads()], [true, 1]);
});

test("a session that comes to rest settles for the time the plugin has to send it on", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const view = viewOf();
  await view.show(thread(false, "active"));
  await view.show(thread(false));
  assert.equal(view.settles(), true);
  await React.act(async () => t.mock.timers.tick(SETTLE_MS));
  assert.deepEqual([view.settles(), view.reads()], [false, 0]);
});
