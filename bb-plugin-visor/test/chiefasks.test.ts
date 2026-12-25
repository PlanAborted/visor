// The chief's own cards as they are kept (domains/chief/asks.ts): the one notification of each, and which ones stay.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { createAsks } from "../domains/chief/asks.js";
import type { Records } from "../domains/decisions/index.js";
import { until } from "./support/until.js";

const CARD = { question: "Is the phase over?", short: "Phase over?", options: [{ label: "Yes", effect: "It ends." }, { label: "No", effect: "It goes on." }], whyNow: "The end sign shows.", reason: "Its measure is met.", reversible: true };

function setUp({ on = true } = {}) {
  const kv = new Map<string, unknown>();
  const pushed: unknown[] = [];
  const recorded: unknown[] = [];
  let read = 0;
  const bb = {
    storage: { kv: { get: async (key: string) => kv.get(key), set: async (key: string, value: unknown) => void kv.set(key, value) } },
    realtime: { publish: () => undefined },
    log: { warn: () => undefined },
    sdk: {
      plugins: {
        getSettings: async () => (read++, { values: { mobileEnabled: on, webEnabled: on, desktopEnabled: on } }),
        callRpc: async ({ input }: { input: unknown }) => (pushed.push(input), { ok: true, channels: ["web"] }),
      },
    },
  } as unknown as BbPluginApi;
  const records = { add: async (entries: unknown[]) => void recorded.push(...entries) } as unknown as Records;
  return { asks: createAsks({ bb, records, chiefId: () => "thr_chief" }), kv, pushed, recorded, reads: () => read };
}

test("a card of the chief's notifies the user once, and never while every channel is off", async () => {
  const { asks, pushed } = setUp();
  await asks.ask(CARD);
  await until(() => pushed.length, (count) => count === 1, "the notification");
  assert.deepEqual(pushed, [{ title: "The chief", body: "Phase over?", threadId: "thr_chief" }]);
  const quiet = setUp({ on: false });
  await quiet.asks.ask(CARD);
  await until(quiet.reads, (count) => count === 1, "the channels' read");
  assert.deepEqual(quiet.pushed, []);
});

test("a card that waits is never dropped for the settled ones, and one that cannot be read takes no other with it", async () => {
  const { asks, kv } = setUp();
  const first = await asks.ask(CARD);
  for (let at = 0; at < 60; at++) await asks.close((await asks.ask(CARD)).id, "It no longer applies.");
  const kept = await asks.all();
  assert.deepEqual([kept[0]?.id, kept.length], [first.id, 51]);
  kv.set("chief-asks", [{ id: "broken" }, ...kept]);
  assert.equal((await asks.all()).length, 51);
  // The next write keeps the value it could not read.
  await asks.close(first.id, "It no longer applies.");
  assert.deepEqual((kv.get("chief-asks") as unknown[])[0], { id: "broken" });
  kv.set("chief-asks", "no list");
  assert.deepEqual(await asks.all(), []);
});

test("two presses on one card at once answer it once, and the record holds one", async () => {
  const { asks, recorded } = setUp();
  const { id } = await asks.ask(CARD);
  const presses = await Promise.allSettled([asks.answer({ id, choice: 0, note: null }), asks.answer({ id, choice: 1, note: null })]);
  assert.deepEqual(presses.map((each) => each.status), ["fulfilled", "rejected"]);
  assert.equal(recorded.length, 1);
});
