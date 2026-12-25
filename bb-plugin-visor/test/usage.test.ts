// The read of an account's windows: the time passed, where the pace ends, and when it runs out, what is said of an
// account with none to draw, and how the accounts of a provider stand together.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { UsageAccount, UsageWindow } from "../model/index.js";
import { accountSaid, PACE_FROM_MS, stopsOf, unreadSaid, usedOf, windowLine, windowReadOf } from "../read/usage.js";

const MIN = 60_000;
const HOUR = 60 * MIN;
const NOW = 1_000 * HOUR;
const FIVE = 5 * HOUR;
const window = (usedPercent: number, resetsIn: number | null, lengthMs: number | null = FIVE): UsageWindow => ({ label: "Current session", usedPercent, resetsAt: resetsIn === null ? null : NOW + resetsIn, lengthMs, model: null });

test("a window under its pace ends near where its pace takes it, and does not run out", () => {
  // 2 h of 5 passed, 20% used: 50% at the reset.
  const read = windowReadOf(window(20, 3 * HOUR), NOW);
  assert.deepEqual([read.passed, read.paceEnd, read.runsOutAt], [0.4, 50, null]);
  assert.equal(windowLine(read, NOW), "ends near 50% · resets in 3 h");
});

test("a window over its pace says when it runs out and how long before its reset", () => {
  // 2 h of 5 passed, 72% used: 100% in 47 min more, 2 h 13 before the reset.
  const read = windowReadOf(window(72, 3 * HOUR), NOW);
  assert.equal(Math.round(read.paceEnd!), 180);
  assert.equal(Math.round((read.runsOutAt! - NOW) / MIN), 47);
  assert.equal(windowLine(read, NOW), "runs out in 47 min, 2 h before the reset");
  // Spent: it ran out already.
  assert.equal(windowLine(windowReadOf(window(100, HOUR), NOW), NOW), "spent, resets in 1 h");
});

test("a window of unknown length draws no time passed and projects no pace, and a fresh window projects none yet", () => {
  const unknown = windowReadOf(window(40, 3 * HOUR, null), NOW);
  assert.deepEqual([unknown.passed, unknown.paceEnd, unknown.runsOutAt], [null, null, null]);
  assert.equal(windowLine(unknown, NOW), "resets in 3 h");
  const fresh = windowReadOf(window(9, FIVE - PACE_FROM_MS + MIN), NOW);
  assert.equal(fresh.paceEnd, null);
  assert.ok(fresh.passed !== null && fresh.passed > 0);
});

test("a window that reset since it was read says so, and neither its old use nor zero", () => {
  const read = windowReadOf(window(100, -MIN), NOW);
  assert.deepEqual([read.reset, read.runsOutAt, read.paceEnd, windowLine(read, NOW)], [true, null, null, "It reset since the last read."]);
  assert.equal(usedOf([account({ windows: [window(100, -MIN), window(30, HOUR)] })], NOW), 30);
  assert.equal(usedOf([account({ windows: [window(100, -MIN)] })], NOW), null);
});

let made = 0;
const account = (over: Partial<UsageAccount> = {}): UsageAccount => ({ id: `a${made++}`, provider: "claude-code", name: "Aleks", plan: "Max", state: "ok", why: null, readAt: NOW, windows: [], serves: true, active: false, refused: null, extra: false, ...over });
const using = (percent: number, over: Partial<UsageAccount> = {}) => account({ windows: [window(percent, 2 * HOUR, null)], ...over });

test("an account says its provider and plan, where new work starts, and the age of an old read", () => {
  assert.deepEqual(accountSaid(account({ active: true }), "Claude Code", NOW), { name: "Aleks", about: "Claude Code · Max · new work starts here" });
  assert.deepEqual(accountSaid(account({ readAt: NOW - 2 * HOUR }), "Claude Code", NOW), { name: "Aleks", about: "Claude Code · Max · read 2 h ago" });
  assert.deepEqual(accountSaid(account({ name: null, plan: "Team" }), "Claude Code", NOW), { name: "Claude Code", about: "Team" });
  assert.match(accountSaid(account({ name: null, serves: false }), "Claude Code", NOW).about, /not in use while the pool runs the work/);
  assert.match(accountSaid(account({ serves: false }), "Claude Code", NOW).about, /the pool does not run Claude Code now/);
});

test("an account with no window to draw says why, and only a failure is one", () => {
  const said = (over: Partial<UsageAccount>) => unreadSaid(account(over), "Claude Code");
  assert.equal(said({ windows: [window(1, HOUR)] }), null);
  assert.deepEqual(said({ state: "off", windows: [window(1, HOUR)] }), { fails: false, claim: "Aleks is turned off in the pool", proof: "No work runs on it." });
  assert.deepEqual(said({ state: "signed-out" }), { fails: true, claim: "Aleks cannot sign in", proof: "Sign in again, or replace its key, in the Account Pooler settings." });
  assert.deepEqual(said({ state: "signed-out", name: null }), { fails: true, claim: "Claude Code is signed out", proof: "Sign in to Claude Code again on this machine." });
  assert.deepEqual(said({ state: "unread", why: "Timed out" }), { fails: true, claim: "The usage of Aleks is not read", proof: "Timed out" });
  assert.deepEqual(said({}), { fails: false, claim: "Aleks reports no window", proof: "Max" });
});

test("the Usage line follows the account with the most room, and the fullest of the providers", () => {
  assert.equal(usedOf([account({ windows: [window(36, HOUR), window(65, HOUR)] })], NOW), 65);
  assert.equal(usedOf([using(100), using(12)], NOW), 12);
  assert.equal(usedOf([using(90, { serves: false }), using(40)], NOW), 40);
  assert.equal(usedOf([using(100), using(12), using(55, { provider: "codex" })], NOW), 55);
  assert.equal(usedOf([account()], NOW), null);
  // An account whose use is not known may have the most room, and one its provider refuses has none.
  assert.equal(usedOf([using(100), account({ plan: "API key" })], NOW), null);
  assert.equal(usedOf([using(20, { refused: { until: null } })], NOW), 100);
});

test("the work stops from when the last account runs out until the first has room again", () => {
  const spent = (resetsIn: number, over: Partial<UsageWindow> = {}): UsageWindow => ({ ...window(100, resetsIn), ...over });
  const stop = (accounts: UsageAccount[]) => stopsOf(accounts, NOW).map(({ model, at, until, window: held }) => [model, (at - NOW) / HOUR, until === null ? null : (until - NOW) / HOUR, held]);
  // Half used in an hour: it runs out in one more, and resets three hours after that.
  const soon = window(50, 4 * HOUR);
  assert.deepEqual(stop([account({ windows: [spent(HOUR)] }), using(12)]), []);
  assert.deepEqual(stop([account({ windows: [spent(3 * HOUR)] }), account({ windows: [spent(2 * HOUR)] })]), [[null, 0, 2, "Current session"]]);
  assert.deepEqual(stop([account({ windows: [spent(3 * HOUR)] }), account({ windows: [soon] })]), [[null, 1, 3, "Current session"]]);
  // The first is back before the second runs out.
  assert.deepEqual(stop([account({ windows: [spent(HOUR / 2)] }), account({ windows: [soon] })]), []);
  // A week's window holds an account past its session's reset.
  assert.deepEqual(stop([account({ windows: [spent(HOUR), spent(30 * HOUR, { label: "Weekly limit" })] })]), [[null, 0, 30, "Weekly limit"]]);
  // A model's window stops that model alone, and is not said beside a stop of all work.
  const fable = spent(5 * HOUR, { label: "Weekly · fable", model: "fable" });
  assert.deepEqual(stop([account({ windows: [fable] }), account({ windows: [fable, window(20, 3 * HOUR)] })]), [["fable", 0, 5, "Weekly · fable"]]);
  assert.deepEqual(stop([account({ windows: [fable, spent(HOUR)] })]), [[null, 0, 1, "Current session"]]);
  // An account whose use is not known may have room; one its provider refuses has none, with no end known.
  assert.deepEqual(stop([account({ windows: [spent(HOUR)] }), account({ state: "unread" })]), []);
  assert.deepEqual(stop([account({ refused: { until: null }, windows: [window(20, 3 * HOUR)] })]), [[null, 0, null, null]]);
  assert.deepEqual(stop([account({ refused: { until: NOW + 6 * HOUR }, windows: [spent(HOUR)] })]), [[null, 0, 6, null]]);
  assert.deepEqual(stop([account({ refused: { until: null }, windows: [spent(HOUR)] })]), [[null, 0, null, null]]);
  // One on extra usage goes on past its window.
  assert.deepEqual(stop([account({ extra: true, windows: [spent(HOUR)] })]), []);
  // Before the stop, the window named is the one that runs out, whichever holds longest after.
  assert.deepEqual(stop([account({ windows: [soon, { ...window(99, 30 * HOUR, 160 * HOUR), label: "Weekly limit" }] })]), [[null, 1, 30, "Current session"]]);
});
