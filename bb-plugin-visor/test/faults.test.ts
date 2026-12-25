// What stops work and no row of the list says: a red main nobody fixes, and a usage window that is spent or runs out soon.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { MainHealth, ProviderUsage } from "../model/index.js";
import { faultsOf, OUT_SOON_MS } from "../read/faults.js";
import { usageOf } from "../domains/overview/index.js";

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

const usage = (usedPercent: number, resetsIn: number, lengthMs: number | null = 5 * HOUR): ProviderUsage[] => [{ provider: "claude-code", status: "ok", plan: null, windows: [{ label: "Current session", usedPercent, resetsAt: NOW + resetsIn, lengthMs, model: null }] }];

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

test("bb's usage read is parsed at the boundary: a known kind gives the window's length, an unknown one none", () => {
  const read = {
    "claude-code": { status: "ok", planLabel: "Team", windows: [{ label: "Current session", usedPercent: 36, resetsAt: "2026-12-16T07:19:59.814Z", kind: "five-hour" }, { label: "Fable", usedPercent: 24, resetsAt: "2026-12-17T19:59:59.814Z", kind: "weekly", model: "fable" }, { label: "Monthly", usedPercent: 3, kind: "monthly" }] },
    "acp-grok": { status: "not_installed" },
    codex: { status: "unauthenticated" },
  };
  assert.deepEqual(usageOf(read), [
    {
      provider: "claude-code",
      status: "ok",
      plan: "Team",
      windows: [
        { label: "Current session", usedPercent: 36, resetsAt: Date.parse("2026-12-16T07:19:59.814Z"), lengthMs: 5 * HOUR, model: null },
        { label: "Fable", usedPercent: 24, resetsAt: Date.parse("2026-12-17T19:59:59.814Z"), lengthMs: 7 * 24 * HOUR, model: "fable" },
        { label: "Monthly", usedPercent: 3, resetsAt: null, lengthMs: null, model: null },
      ],
    },
    { provider: "codex", status: "unauthenticated", plan: null, windows: [] },
  ]);
});
