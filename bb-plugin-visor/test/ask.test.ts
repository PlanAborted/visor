// One read of the plugin's server (app/ask.ts): what comes back of an answer, a refusal, and a connection that goes.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { ask } from "../app/ask.js";
import { createOutage } from "../app/outage.js";

const answers = (t: TestContext, given: () => Response | Promise<Response>) => t.mock.method(globalThis, "fetch", async () => given());
const asks = () => ask("tasks_all", null, new AbortController().signal);

test("an answer is its result, and a refusal has bb's words, its status and its code", async (t) => {
  answers(t, () => Response.json({ ok: true, result: { thr_a: 1 } }));
  assert.deepEqual(await asks(), { thr_a: 1 });
  t.mock.reset();
  answers(t, () => Response.json({ ok: false, error: { message: "the store is locked", code: "handler_error" } }, { status: 500 }));
  await assert.rejects(asks(), { message: "the store is locked", status: 500, code: "handler_error" });
  t.mock.reset();
  answers(t, () => new Response("<h1>Bad gateway</h1>", { status: 502 }));
  await assert.rejects(asks(), { status: 502 });
});

test("a connection that goes is no answer of bb's, in whatever words and also in the middle of one", async (t) => {
  const cut = new ReadableStream({ start: (body) => body.error(new Error("cut")) });
  for (const given of [() => Promise.reject(new TypeError("The Internet connection appears to be offline.")), () => new Response(cut)]) {
    t.mock.reset();
    answers(t, given);
    await assert.rejects(asks(), { code: "transport_error" });
    // The page then waits, and does not say that bb refused.
    Object.assign(globalThis, { document: { visibilityState: "visible", addEventListener: () => {}, removeEventListener: () => {} } });
    t.mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
    const outage = createOutage();
    void outage.tasks((signal) => ask("tasks_all", null, signal));
    for (let turn = 0; turn < 5; turn += 1) await new Promise((resolve) => setImmediate(resolve));
    assert.equal(outage.get().at, "known");
    t.mock.timers.tick(3000);
    assert.equal(outage.get().at, "reconnecting");
    t.mock.timers.reset();
  }
});
