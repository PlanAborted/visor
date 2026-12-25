// An ask the user looked at goes quiet on every device: the server keeps which ones, and the list draws a ring until the ask changes or a day passed.
import { test } from "node:test";
import assert from "node:assert/strict";
import plugin from "../server.js";
import { taskSchema } from "../model/index.js";
import { pageAsks } from "../read/page.js";
import { isSeen, SEEN_QUIET_MS, unseenOf } from "../read/seen.js";
import { workHost } from "./support/host.js";

const REST = { working: false, pending: false };
const NOW = 1_798_000_000_000;
const asks = (question: string) => taskSchema.parse({ kind: "change", decisions: [{ id: question, question, options: [{ label: "Yes", effect: "It opens." }, { label: "No", effect: "It stays shut." }], status: "waiting", askedAt: NOW }] });

test("a mark goes quiet once all a task asks was seen, and stands out again when the ask changes or a day passed", () => {
  const task = asks("one");
  const [ask] = pageAsks(task, REST);
  const seen = { [ask!.key]: NOW };
  assert.equal(isSeen(task, REST, undefined, NOW), false);
  assert.equal(isSeen(task, REST, seen, NOW + 1), true);
  assert.equal(isSeen(asks("another"), REST, seen, NOW + 1), false);
  assert.equal(isSeen(task, REST, seen, NOW + SEEN_QUIET_MS), false);
  assert.equal(isSeen(taskSchema.parse({ kind: "change" }), REST, seen, NOW + 1), false);
  assert.deepEqual(unseenOf([ask!.key, "new"], seen, NOW + 1), ["new"]);
});

test("the server keeps what was seen of a task, and forgets an ask that waits no more", async (t) => {
  const { bb, harness } = workHost(t, {});
  await plugin(bb);
  await harness.callRpc("seen_set", { threadId: "thr_1", keys: ["a", "b"], waits: ["a", "b"] });
  await harness.callRpc("seen_set", { threadId: "thr_1", keys: ["c"], waits: ["b", "c"] });
  const all = (await harness.callRpc("seen_all", null)) as Record<string, Record<string, number>>;
  assert.deepEqual(Object.keys(all["thr_1"]!).sort(), ["b", "c"]);
});

test("two devices that mark an ask each at the same moment both count", async (t) => {
  const { bb, harness } = workHost(t, {});
  await plugin(bb);
  await Promise.all(["a", "b"].map((key) => harness.callRpc("seen_set", { threadId: "thr_1", keys: [key], waits: ["a", "b"] })));
  const all = (await harness.callRpc("seen_all", null)) as Record<string, Record<string, number>>;
  assert.deepEqual(Object.keys(all["thr_1"]!).sort(), ["a", "b"]);
});
