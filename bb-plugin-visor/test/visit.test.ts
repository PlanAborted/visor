// "Since you left": the visit before this one, counted on the server for every device.
import { test } from "node:test";
import assert from "node:assert/strict";
import plugin from "../server.js";
import { touched, VISIT_GAP_MS } from "../model/index.js";
import { workHost } from "./support/host.js";

const NOW = 1_798_000_000_000;

test("a visit goes on while the user touches visor, and the next one counts from its last touch", () => {
  const start = touched(null, NOW);
  assert.deepEqual(start, { last: NOW, left: null });
  const on = touched(start, NOW + VISIT_GAP_MS);
  assert.deepEqual(on, { last: NOW + VISIT_GAP_MS, left: null });
  const back = touched(on, on.last + VISIT_GAP_MS + 1);
  assert.equal(back.left, on.last);
  // A second device's older clock never moves the visit back.
  assert.equal(touched(back, back.last - 5).last, back.last);
});

test("the server keeps the visit across devices", async (t) => {
  const { bb, harness } = workHost(t, {});
  await plugin(bb);
  assert.equal(await harness.callRpc("visit_left", null), null);
  await bb.storage.kv.set("visit", { last: Date.now() - VISIT_GAP_MS - 1000, left: null });
  const before = ((await bb.storage.kv.get("visit")) as { last: number }).last;
  await harness.callRpc("visit_touch", null);
  await harness.callRpc("visit_touch", null);
  assert.equal(await harness.callRpc("visit_left", null), before);
});
