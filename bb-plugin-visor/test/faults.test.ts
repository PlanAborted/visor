// What is stuck or at risk, for the Overview's tile: each fault, the open tasks it holds, its order, and what ends it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { taskSchema, type MainHealth, type OverviewSlot, type ProviderUsage } from "../model/index.js";
import { faultsOf, tasksHeldBy, type FaultInput, type FaultRow } from "../read/faults.js";
import { usageOf } from "../domains/overview/index.js";

const MIN = 60_000;
const HOUR = 60 * MIN;
const NOW = 1_000 * HOUR;
const row = (id: string, task: Record<string, unknown> | null, status = "idle", statusAt = NOW): FaultRow => ({ id, name: id.replace("thr_", ""), status, statusAt, task: task ? taskSchema.parse(task) : undefined });
const none: Omit<FaultInput, "rows"> = { mains: [], slots: [], usage: [], now: NOW };
const waitsOn = (threadId: string) => ({ steps: [{ title: "Wait", owner: "claude", state: "waiting", note: "its fix", onUser: false, waitsOn: threadId, since: NOW }] });
const summary = (input: FaultInput) => faultsOf(input).map((fault) => [fault.key, fault.holds.length, fault.fate.kind]);

test("a failed task, a held task, a wait with no link and a stopped landing each need the user, and hold the tasks that wait on them", () => {
  const rows = [
    row("thr_failed", {}, "error", NOW - 3 * HOUR),
    row("thr_held", { hold: { how: "paused", by: "user", why: "Waits for the release.", at: NOW - HOUR } }),
    row("thr_unlinked", { steps: [{ title: "QA", owner: "claude", state: "waiting", note: "QA", onUser: false, since: NOW - 48 * HOUR }] }),
    row("thr_stopped", { land: { state: "stopped", tries: 3, detail: null, at: NOW - HOUR } }),
    row("thr_on_failed", waitsOn("thr_failed")),
  ];
  const faults = faultsOf({ rows, ...none });
  assert.deepEqual(faults.map((fault) => [fault.key, fault.holds, fault.fate.kind]), [
    ["failed:thr_failed", ["thr_on_failed"], "you"],
    ["landing:thr_stopped", [], "you"],
    ["held:thr_held", [], "you"],
    ["unlinked:thr_unlinked", [], "you"],
  ]);
  assert.equal(faults[0]?.detail, "the session stopped on an error, 3 h ago");
  assert.equal(faults.find((fault) => fault.key === "held:thr_held")?.detail, "Waits for the release, 1 h ago");
  assert.deepEqual(faults.find((fault) => fault.key === "unlinked:thr_unlinked")?.detail, '"QA", for 2 d');
  // A hold the chief took resumes on the chief's word, a landing its session fixes is a fix under way.
  const byChief = faultsOf({ rows: [row("thr_a", { hold: { how: "stopped", by: "chief", why: "Cap", at: NOW, resumes: "chief" } }), row("thr_b", { land: { state: "blocked", tries: 1, detail: null, at: NOW } })], ...none });
  assert.deepEqual(byChief.map((fault) => fault.fate), [{ kind: "fix", by: "the chief" }, { kind: "fix", by: "its session" }]);
});

test("a waiting step an open wait holds is no fault, and one that wait does not hold still is", () => {
  const step = (title: string) => ({ title, owner: "claude", state: "waiting", note: title, onUser: false, since: NOW - HOUR });
  const held = { on: "thr_other", onName: "CS-1", until: "lands", holds: "QA", reason: "test it", since: NOW };
  const faults = (steps: object[]) => faultsOf({ rows: [row("thr_other", {}), row("thr_a", { steps, waits: [held] })], ...none }).map((fault) => fault.detail);
  assert.deepEqual(faults([step("QA")]), []);
  assert.deepEqual(faults([step("QA"), step("Copy")]), ['"Copy", for 1 h']);
});

const health = (passed: boolean, tasks: string[], fixes: MainHealth["fixes"] = []): MainHealth => ({ checkout: "/w/mono", name: "svc-mono-repo", commit: "abc", passed, output: "ok\nFAIL test api/orders", at: NOW - HOUR, tasks, fixes });

test("a red main holds the open tasks in its repo, and a task whose commit passes is the fix in flight", () => {
  const rows = [row("thr_a", {}), row("thr_b", {}), row("thr_fix", {})];
  const [red] = faultsOf({ rows, ...none, mains: [health(false, ["thr_a", "thr_b", "thr_fix", "thr_closed"], [{ threadId: "thr_fix", commit: "def", passed: true }])] });
  assert.deepEqual([red?.what, red?.detail, red?.holds, red?.fate], ["Main of svc-mono-repo is red", "FAIL test api/orders", ["thr_a", "thr_b"], { kind: "fix", by: "fix" }]);
  // With no fix, it needs the user; a passing main is no fault.
  assert.deepEqual(faultsOf({ rows, ...none, mains: [health(false, ["thr_a"])] })[0]?.fate, { kind: "you" });
  assert.deepEqual(faultsOf({ rows, ...none, mains: [health(true, ["thr_a"])] }), []);
});

const run = (state: "holds" | "waits", task: string | null, minutes: number): OverviewSlot => ({ slot: "heavy", state, since: (NOW - minutes * MIN) / 1000, command: "bin/ui-gallery", task, folder: "/w/thr_x-1/.config", name: task ?? "a gallery draw outside any task" });

test("a slot held while others wait past the chief's limit holds the waiting tasks, and clears by itself", () => {
  const rows = [row("thr_holder", {}), row("thr_a", {}), row("thr_b", {})];
  const slots = [run("holds", "thr_holder", 34), run("waits", "thr_a", 6), run("waits", "thr_b", 1)];
  const [slot] = faultsOf({ rows, ...none, slots });
  assert.deepEqual([slot?.what, slot?.detail, slot?.holds, slot?.fate], ["Heavy slot held 34 min", "by holder: bin/ui-gallery", ["thr_a", "thr_b"], { kind: "clears", at: null }]);
  // One short wait holds no one up for long: no fault.
  assert.deepEqual(faultsOf({ rows, ...none, slots: [run("holds", "thr_holder", 34), run("waits", "thr_a", 1)] }), []);
});

test("a spent usage window clears by itself at its reset", () => {
  const usage: ProviderUsage[] = [{ provider: "claude-code", status: "ok", plan: "Team", windows: [{ label: "Current session", usedPercent: 100, resetsAt: NOW + 90 * MIN, lengthMs: 5 * HOUR, model: null }, { label: "Weekly limit", usedPercent: 65, resetsAt: NOW, lengthMs: null, model: null }] }];
  const faults = faultsOf({ rows: [], ...none, usage });
  assert.deepEqual(faults.map((fault) => [fault.what, fault.detail, fault.fate]), [["Current session of claude-code is spent", "no turn starts for 2 h", { kind: "clears", at: NOW + 90 * MIN }]]);
});

test("the faults are ordered by the tasks they hold, faults before risks among equals, and the tasks held count once", () => {
  const rows = [row("thr_failed", {}, "error"), row("thr_held", { hold: { how: "paused", by: "user", why: "x", at: NOW } }), row("thr_a", waitsOn("thr_held")), row("thr_b", { ...waitsOn("thr_held"), steps: [...waitsOn("thr_held").steps, ...waitsOn("thr_failed").steps] })];
  const input = { rows, ...none, mains: [health(false, ["thr_a", "thr_b", "thr_held"])] };
  assert.deepEqual(summary(input), [
    ["main:/w/mono", 3, "you"],
    ["held:thr_held", 2, "you"],
    ["failed:thr_failed", 1, "you"],
  ]);
  assert.equal(tasksHeldBy(faultsOf(input)), 3);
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

test("a task the user deferred is no fault: it asks nothing until their word", () => {
  assert.deepEqual(faultsOf({ rows: [row("thr_deferred", { hold: { how: "deferred", by: "user", why: "Later", at: NOW, quote: "after the release" } })], ...none }), []);
});
