// The task store's writes on one task run one at a time: two writers that overlap both land.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createStore } from "../domains/tasks/store.js";
import { workHost } from "./support/host.js";

const TASK = "thr_task";

test("two updates of one task that overlap both land: neither writes over the other", async (t) => {
  const { bb } = workHost(t);
  const store = createStore(bb, {
    projectOf: async () => null,
    runAs: async () => undefined,
    waitFactsChanged: async () => undefined,
    keysChanged: async () => undefined,
    notifier: () => ({ mute: async () => undefined, schedule: () => undefined }) as never,
    changed: () => undefined,
  });
  await store.updateTask(TASK, (task) => ({ ...task, intent: "A task two writers change." }));
  await Promise.all([
    store.updateTask(TASK, (task) => ({ ...task, intent: "The intent a session wrote." })),
    store.updateTask(TASK, (task) => ({ ...task, keys: ["WORK-1"] })),
  ]);
  const task = await store.readTask(TASK);
  assert.equal(task?.intent, "The intent a session wrote.");
  assert.deepEqual(task?.keys, ["WORK-1"]);
});

test("two tasks saved for the first time at once both join the index of the open tasks", async (t) => {
  const { bb } = workHost(t);
  const store = createStore(bb, {
    projectOf: async () => null,
    runAs: async () => undefined,
    waitFactsChanged: async () => undefined,
    keysChanged: async () => undefined,
    notifier: () => ({ mute: async () => undefined, schedule: () => undefined }) as never,
    changed: () => undefined,
  });
  await Promise.all([
    store.updateTask("thr_one", (task) => ({ ...task, intent: "The first task." })),
    store.updateTask("thr_two", (task) => ({ ...task, intent: "The second task." })),
  ]);
  assert.deepEqual([...(await store.openThreads())].sort(), ["thr_one", "thr_two"]);
});
