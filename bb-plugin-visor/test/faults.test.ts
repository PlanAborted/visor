// What stops work and no row of the list says: a red main nobody fixes, and accounts that are all spent or soon will be.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { MainHealth, UsageAccount } from "../model/index.js";
import { faultsOf, OUT_SOON_MS } from "../read/faults.js";

const HOUR = 3_600_000;
const NOW = new Date(2026, 11, 24, 15, 42).getTime();
const read = (over: Partial<Parameters<typeof faultsOf>[0]>) => faultsOf({ mains: [], usage: [], open: new Set(["thr_fix", "thr_a"]), nameOf: () => "Claude Code", now: NOW, ...over });
const health = (passed: boolean, fixes: MainHealth["fixes"] = []): MainHealth => ({ checkout: "/w/mono", name: "mono", commit: "abc", passed, output: "ok\nFAIL test api/orders", at: NOW - HOUR, tasks: ["thr_a"], fixes });

test("a red main is said while no open task fixes it", () => {
  assert.deepEqual(read({ mains: [health(false)] }), [{ key: "main:/w/mono", what: "Main of mono fails its check, and nobody is on it.", detail: "FAIL test api/orders" }]);
  assert.equal(read({ mains: [health(false, [{ threadId: "thr_fix", commit: "def", passed: true }])] }).length, 0);
  // The task that fixed it closed, and main still fails: nobody is on it.
  assert.equal(read({ mains: [health(false, [{ threadId: "thr_gone", commit: "def", passed: true }])] }).length, 1);
  assert.equal(read({ mains: [health(true)] }).length, 0);
});

const usage = (usedPercent: number, resetsIn: number, lengthMs: number | null = 5 * HOUR): UsageAccount[] => [{ id: "a", provider: "claude-code", name: null, plan: null, state: "ok", why: null, readAt: NOW, serves: true, active: false, refused: null, extra: false, windows: [{ label: "Current session", usedPercent, resetsAt: NOW + resetsIn, lengthMs, model: null }] }];

test("a usage window is said once it is spent, and shortly before it runs out", () => {
  assert.deepEqual(read({ usage: usage(100, 2 * HOUR) }).map((each) => each.what), ["Current session of Claude Code is spent until 17:42."]);
  assert.deepEqual(read({ usage: usage(100, 30 * HOUR) }).map((each) => each.what), ["Current session of Claude Code is spent until Friday 21:42."]);
  // Half of it used in an hour, four hours left: it runs out in one more.
  assert.deepEqual(read({ usage: usage(50, 4 * HOUR) }).map((each) => each.what), ["Current session of Claude Code runs out in 1 h."]);
  assert.equal(read({ usage: usage(20, 1 * HOUR) }).length, 0);
  // A week's window that would run out in days is no warning of today.
  assert.ok(3 * 24 * HOUR > OUT_SOON_MS);
  assert.equal(read({ usage: usage(50, 4 * 24 * HOUR, 7 * 24 * HOUR) }).length, 0);
});

test("with several accounts, a stop is said only once none has room", () => {
  const [first] = usage(100, 2 * HOUR);
  const [second] = usage(100, 3 * HOUR);
  const [room] = usage(20, 1 * HOUR);
  assert.deepEqual(read({ usage: [first!, room!] }), []);
  assert.deepEqual(read({ usage: [first!, second!] }).map((each) => [each.what, each.detail]), [["Both accounts of Claude Code are spent until 17:42.", "No turn starts before that."]]);
  const [soon] = usage(50, 4 * HOUR);
  assert.deepEqual(read({ usage: [first!, soon!] }).map((each) => [each.what, each.detail]), [["Both accounts of Claude Code run out in 1 h.", "At this pace. No turn starts from then until 17:42."]]);
  assert.deepEqual(read({ usage: [first!, second!, soon!] }).map((each) => each.what), ["All 3 accounts of Claude Code run out in 1 h."]);
  const fable = (account: UsageAccount): UsageAccount => ({ ...account, windows: account.windows.map((window) => ({ ...window, model: "fable" })) });
  assert.deepEqual(read({ usage: [fable(first!), fable(second!)] }).map((each) => [each.what, each.detail]), [["Both accounts of Claude Code, for fable, are spent until 17:42.", "No turn on fable starts before that."]]);
});
