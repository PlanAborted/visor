// The index of the open tasks (domains/tasks/store.ts): a task joins it on its first write, leaves it when its thread
// is archived or deleted, comes back when the thread does, and the plugin builds it again from bb's threads on start.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import { createStore } from "../domains/tasks/store.js";
import { workHost } from "./support/host.js";

const OPEN = "thr_open";
const CLOSED = "thr_closed";

/** A store over bb's threads as `threads` holds them: each id, archived or not. */
function storeOver(t: TestContext, threads: Record<string, { archived: boolean }> | "unreadable" = {}, seed: Record<string, unknown> = {}) {
  const host = workHost(t, {
    sdk: {
      threads: {
        list: async ({ threadIds }: { threadIds: string[] }) => {
          if (threads === "unreadable") throw new Error("bb did not answer");
          return threadIds.filter((id) => id in threads).map((id) => makeThreadResponse({ id, archivedAt: threads[id]!.archived ? 1 : null }));
        },
      },
    } as never,
  });
  const ready = Promise.all(Object.entries(seed).map(([key, value]) => host.bb.storage.kv.set(key, value)));
  const store = ready.then(() =>
    createStore(host.bb, {
      projectOf: async () => null,
      runAs: async () => undefined,
      waitFactsChanged: async () => undefined,
      keysChanged: async () => undefined,
      notifier: () => ({ mute: async () => undefined, schedule: () => undefined }) as never,
      changed: () => undefined,
    }),
  );
  return { ...host, store };
}

const event = (name: "thread.archived" | "thread.unarchived" | "thread.deleted", id: string) => ({ thread: makeThreadResponse({ id }) }) as never;

test("a task joins the open index on its first write, and an archive or a deletion of its thread takes it out", async (t) => {
  const { bb, harness, store: made } = storeOver(t);
  const store = await made;
  await store.updateTask(OPEN, (task) => ({ ...task, intent: "Open." }));
  await store.updateTask(CLOSED, (task) => ({ ...task, intent: "Closed." }));
  await store.updateTask("thr_gone", (task) => ({ ...task, intent: "Deleted." }));
  assert.deepEqual(await store.openThreads(), [OPEN, CLOSED, "thr_gone"]);
  await harness.emitThreadEvent("thread.archived", event("thread.archived", CLOSED));
  await harness.emitThreadEvent("thread.deleted", event("thread.deleted", "thr_gone"));
  assert.deepEqual(await store.openThreads(), [OPEN]);
  assert.deepEqual(await bb.storage.kv.get("index"), [OPEN, CLOSED, "thr_gone"]);
  // A write on a closed task never brings it back.
  await store.updateTask(CLOSED, (task) => ({ ...task, intent: "Closed, and written after." }));
  assert.deepEqual(await store.openThreads(), [OPEN]);
});

test("a task whose thread comes back from the archive is open again; a thread with no task stays out", async (t) => {
  const { harness, store: made } = storeOver(t);
  const store = await made;
  await store.updateTask(CLOSED, (task) => ({ ...task, intent: "Closed." }));
  await harness.emitThreadEvent("thread.archived", event("thread.archived", CLOSED));
  assert.deepEqual(await store.openThreads(), []);
  await harness.emitThreadEvent("thread.unarchived", event("thread.unarchived", CLOSED));
  await harness.emitThreadEvent("thread.unarchived", event("thread.unarchived", "thr_none"));
  assert.deepEqual(await store.openThreads(), [CLOSED]);
});

test("on start the open index holds the tasks whose thread bb lists and has not archived", async (t) => {
  const { store: made } = storeOver(
    t,
    { [OPEN]: { archived: false }, [CLOSED]: { archived: true } },
    // An archive and a deletion made while the plugin was down: the index written before still names both.
    { index: [OPEN, CLOSED, "thr_gone"], "index:open": [OPEN, CLOSED, "thr_gone"] },
  );
  const store = await made;
  assert.deepEqual(await store.openThreads(), [OPEN]);
});

test("on start a store with no open index yet builds it from the index of every task", async (t) => {
  const { store: made } = storeOver(t, { [OPEN]: { archived: false }, [CLOSED]: { archived: true } }, { index: [OPEN, CLOSED] });
  const store = await made;
  assert.deepEqual(await store.openThreads(), [OPEN]);
});

test("on start a build that cannot list bb's threads keeps the open index written before, or reads every task as open", async (t) => {
  const kept = storeOver(t, "unreadable", { index: [OPEN, CLOSED], "index:open": [OPEN] });
  assert.deepEqual(await (await kept.store).openThreads(), [OPEN]);
  const none = storeOver(t, "unreadable", { index: [OPEN, CLOSED] });
  assert.deepEqual(await (await none.store).openThreads(), [OPEN, CLOSED]);
});
