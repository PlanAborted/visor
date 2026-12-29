// The Automatic switch, the bell and the tool calls switch in the chief thread's header (read/switches.ts): which thread shows them, and
// what each says of its state.
import { test } from "node:test";
import assert from "node:assert/strict";
import { automaticItemOf, bellItemOf, toolCallsItemOf } from "../read/switches.js";

const CHIEF = "thr_chief";
const TASK = "thr_task";

test("Automatic shows on the chief's thread only, once the chief is read, and says its state", () => {
  assert.deepEqual(
    [
      automaticItemOf(CHIEF, { threadId: CHIEF, automatic: true })?.label,
      automaticItemOf(CHIEF, { threadId: CHIEF, automatic: false })?.label,
      automaticItemOf(TASK, { threadId: CHIEF, automatic: true }),
      automaticItemOf(CHIEF, { threadId: null, automatic: true }),
      automaticItemOf(CHIEF, null),
    ],
    ["Automatic: on", "Automatic: off", null, null, null],
  );
});

test("the bell shows on the chief's thread only, says its state, and once its read failed shows the reason with no state", () => {
  const failed = { on: null, readFailed: "Notifications not read: HTTP 404" };
  assert.deepEqual(
    [
      bellItemOf(CHIEF, CHIEF, { on: true, readFailed: null })?.label,
      bellItemOf(CHIEF, CHIEF, { on: false, readFailed: null })?.label,
      bellItemOf(CHIEF, CHIEF, failed),
      bellItemOf(CHIEF, CHIEF, { on: null, readFailed: null }),
      bellItemOf(TASK, CHIEF, { on: true, readFailed: null }),
      bellItemOf(CHIEF, null, { on: true, readFailed: null }),
    ],
    [
      "Notifications: on",
      "Notifications: off",
      { label: "Notifications: not read", detail: "Notifications not read: HTTP 404", on: null },
      null,
      null,
      null,
    ],
  );
});

test("the tool calls switch shows on the chief's thread only, and says its state", () => {
  assert.deepEqual(
    [toolCallsItemOf(CHIEF, CHIEF, true)?.label, toolCallsItemOf(CHIEF, CHIEF, false)?.label, toolCallsItemOf(TASK, CHIEF, true), toolCallsItemOf(CHIEF, null, true)],
    ["Tool calls: shown", "Tool calls: folded", null, null],
  );
});
