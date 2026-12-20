// The task page's address (read/page.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { pageThreadOf, TASK_PAGE_PATH, taskPageHref, threadOfPage, viewOf } from "../read/page.js";

test("a task page's address names its thread, and reads back to it", () => {
  assert.equal(taskPageHref("thr_abc"), `/plugins/visor/${TASK_PAGE_PATH}/thr_abc`);
  assert.equal(threadOfPage("thr_abc"), "thr_abc");
  assert.equal(threadOfPage("thr%20a/more"), "thr a");
  assert.equal(threadOfPage(""), "");
});

test("bb's route names a thread only on the visor plugin's task page", () => {
  assert.equal(pageThreadOf({ pluginId: "visor", path: TASK_PAGE_PATH, subPath: "thr_abc" }), "thr_abc");
  assert.equal(pageThreadOf({ pluginId: "visor", path: "reviews", subPath: "thr_abc" }), null);
  assert.equal(pageThreadOf({ pluginId: "notes", path: TASK_PAGE_PATH, subPath: "thr_abc" }), null);
  assert.equal(pageThreadOf({ pluginId: "visor", path: TASK_PAGE_PATH, subPath: "" }), null);
  assert.equal(pageThreadOf(null), null);
});

test("the page shows the view kept for a task while the task has it, else the Intent, else its first stage, else the chat", () => {
  const all = { intent: true, build: true, land: false };
  assert.equal(viewOf(null, all, "intent"), "intent");
  assert.equal(viewOf("build", all, "intent"), "build");
  assert.equal(viewOf("chat", all, "intent"), "chat");
  // A kept stage the task no longer has, or a value the page never wrote, falls back.
  assert.equal(viewOf("land", all, "intent"), "intent");
  assert.equal(viewOf("junk", all, "intent"), "intent");
  // The Intent comes first whatever the stages' order.
  assert.equal(viewOf(null, { build: true, intent: true }, "intent"), "intent");
  assert.equal(viewOf(null, { intent: false, build: true, land: false }, "intent"), "build");
  assert.equal(viewOf(null, { intent: false, build: false, land: false }, "intent"), "chat");
});
