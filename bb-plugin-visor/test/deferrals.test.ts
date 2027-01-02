// A thread the user sets aside from its right-click menu: the server keeps until when, lists it, and brings it back,
// at its date or at the user's Undefer. A thread with no task has bb's own notices muted while it is aside.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import plugin from "../server.js";
import { createDeferrals } from "../domains/deferrals/index.js";
import { taskSchema, type Task } from "../model/index.js";
import { deferralOutgrown } from "../read/sidebar.js";
import { workHost } from "./support/host.js";
import { until } from "./support/until.js";

/** Let the work a moved clock started run to its end: it awaits storage and the host, never a timer. */
async function settled(): Promise<void> {
  const TURNS = 50;
  for (let turn = 0; turn < TURNS; turn += 1) await new Promise((resolve) => setImmediate(resolve));
}

const THREAD = "thr_aside";
const OTHER = "thr_other";
const CHIEF = "thr_chief";
const MONDAY = new Date(2026, 10, 30).getTime();
const DEFERRED_AT = new Date(2026, 10, 26, 15, 41).getTime();
const MINUTE = 60_000;
const phased = (...entries: [Task["phases"][number]["phase"], number][]) =>
  taskSchema.parse({ phases: entries.map(([phase, at]) => ({ phase, at })) });

async function host(t: TestContext) {
  const levels: { threadId: string; level: string }[] = [];
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        list: async () => [],
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, projectId: "proj_1", parentThreadId: null, status: "idle", archivedAt: null }),
      },
      projects: { list: async () => [] },
      plugins: {
        callRpc: async ({ method, input }: { method: string; input: { threadId: string; level: string } }) =>
          method === "threadNotifications.list" ? { threads: { [THREAD]: { own: "all" }, [OTHER]: { own: "inherit" } } } : (levels.push(input), {}),
        getSettings: async () => ({ ok: true, schema: {}, values: {} }),
      },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await plugin(bb);
  return { harness, levels, bb };
}

test("Defer keeps a thread aside until its date, and Undefer brings it back with its own notices", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: DEFERRED_AT });
  const { harness, levels } = await host(t);
  assert.deepEqual(await harness.callRpc("defer_set", { threadId: THREAD, until: MONDAY }), { until: MONDAY, ownLevel: "all", at: DEFERRED_AT });
  await harness.callRpc("defer_set", { threadId: OTHER, until: MONDAY + 1 });
  // A thread deferred again keeps the level it had before.
  await harness.callRpc("defer_set", { threadId: THREAD, until: MONDAY + 2 });
  assert.deepEqual(await harness.callRpc("deferrals_all", null), { [THREAD]: { until: MONDAY + 2, ownLevel: "all", at: DEFERRED_AT }, [OTHER]: { until: MONDAY + 1, ownLevel: "inherit", at: DEFERRED_AT } });
  assert.deepEqual(levels, [{ threadId: THREAD, level: "muted" }, { threadId: OTHER, level: "muted" }]);

  await harness.callRpc("defer_clear", { threadId: THREAD });
  assert.deepEqual(await harness.callRpc("deferrals_all", null), { [OTHER]: { until: MONDAY + 1, ownLevel: "inherit", at: DEFERRED_AT } });
  assert.deepEqual(levels.at(-1), { threadId: THREAD, level: "all" });
});

test("the chief's own thread is never set aside: every task is its child", async (t) => {
  const { harness } = await host(t);
  await assert.rejects(harness.callRpc("defer_set", { threadId: CHIEF, until: MONDAY }), /never deferred/);
  assert.deepEqual(await harness.callRpc("deferrals_all", null), {});
});

test("a thread returns by one wake-up at its date, with no schedule, and one still aside stays", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: DEFERRED_AT });
  const { harness, levels } = await host(t);
  await harness.callRpc("defer_set", { threadId: THREAD, until: MONDAY });
  await harness.callRpc("defer_set", { threadId: OTHER, until: MONDAY + MINUTE });
  const aside = async () => Object.keys((await harness.callRpc("deferrals_all", null)) as object);
  // The clock moves to a moment before the date: nothing returns.
  t.mock.timers.tick(MONDAY - DEFERRED_AT - 1);
  await settled();
  assert.deepEqual(await aside(), [THREAD, OTHER]);
  t.mock.timers.tick(1);
  await settled();
  assert.deepEqual(await aside(), [OTHER]);
  assert.deepEqual(levels.at(-1), { threadId: THREAD, level: "all" });
  // The next date was armed when the first returned.
  t.mock.timers.tick(MINUTE);
  await settled();
  assert.deepEqual(await aside(), []);
});

test("Defer's dates are local midnights: tomorrow, the coming Monday, and a picked day", async () => {
  const { CHOICES, midnightOf, tomorrowDay } = await import("../app/defer-dates.js");
  const thursday = new Date(2026, 10, 26, 15, 30);
  const monday = new Date(2026, 10, 30, 9, 0);
  assert.equal(CHOICES.tomorrow.until(thursday), new Date(2026, 10, 27).getTime());
  assert.equal(CHOICES["next-week"].until(thursday), new Date(2026, 10, 30).getTime());
  assert.equal(CHOICES["next-week"].until(monday), new Date(2026, 11, 7).getTime());
  assert.equal(tomorrowDay(new Date(2026, 11, 31, 23, 0)), "2027-01-01");
  assert.equal(midnightOf("2027-01-01"), new Date(2027, 0, 1).getTime());
});

test("a deferral is outgrown once its task changes phase after it, and only then", () => {
  const deferral = { until: MONDAY, ownLevel: null, at: DEFERRED_AT };
  const waitedBefore = phased(["building", DEFERRED_AT - 2 * MINUTE], ["user", DEFERRED_AT - MINUTE]);
  assert.equal(deferralOutgrown(deferral, waitedBefore), false);
  // A new Built report that waits on the user, and a landing that runs.
  assert.equal(deferralOutgrown(deferral, phased(["user", DEFERRED_AT - MINUTE], ["building", DEFERRED_AT + MINUTE], ["user", DEFERRED_AT + 2 * MINUTE])), true);
  assert.equal(deferralOutgrown(deferral, phased(["user", DEFERRED_AT - MINUTE], ["landing", DEFERRED_AT + MINUTE])), true);
  // A hold of it, and its end, are no change of phase.
  const paused = [{ phase: "user", at: DEFERRED_AT - MINUTE }, { phase: "user", at: DEFERRED_AT + MINUTE, held: true }, { phase: "user", at: DEFERRED_AT + 2 * MINUTE }];
  assert.equal(deferralOutgrown(deferral, taskSchema.parse({ phases: paused })), false);
  // A thread with no task, and a deferral stored before it recorded its time, hold until their date.
  assert.equal(deferralOutgrown(deferral, null), false);
  assert.equal(deferralOutgrown({ ...deferral, at: null }, phased(["landing", DEFERRED_AT + MINUTE])), false);
});

test("a deferred task whose landing then runs reads as not deferred and leaves Deferred; one with no change stays", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: DEFERRED_AT });
  const tasks: Record<string, Task> = { [THREAD]: phased(["user", DEFERRED_AT - MINUTE]), [OTHER]: phased(["user", DEFERRED_AT - MINUTE]) };
  const { bb } = workHost(t, {
    sdk: { plugins: { callRpc: async () => ({}) } } as never,
  });
  const deferrals = createDeferrals(bb, {
    readTask: async (threadId) => tasks[threadId] ?? null,
    keepAside: async () => {},
    notify: () => {},
    wakeChief: async () => false,
    forgetWake: async () => {},
    chiefId: () => CHIEF,
  });
  await deferrals.handlers.defer_set({ threadId: THREAD, until: MONDAY });
  await deferrals.handlers.defer_set({ threadId: OTHER, until: MONDAY });
  assert.equal(await deferrals.isDeferred(THREAD), true);

  tasks[THREAD] = phased(["user", DEFERRED_AT - MINUTE], ["landing", DEFERRED_AT + MINUTE]);
  t.mock.timers.setTime(DEFERRED_AT + 2 * MINUTE);
  assert.equal(await deferrals.isDeferred(THREAD), false);
  assert.equal(await deferrals.isDeferred(OTHER), true);
  assert.deepEqual(Object.keys(await deferrals.all()), [OTHER]);
});

test("a task's write that changes its phase after its deferral brings it back at once", async (t) => {
  // The clock is fixed: a phase change in the deferral's own millisecond is no change after it.
  t.mock.timers.enable({ apis: ["Date"], now: DEFERRED_AT });
  const { harness, bb } = await host(t);
  const waiting = taskSchema.parse({
    steps: [{ title: "Say which copy", owner: "you", state: "waiting", onUser: true }],
    phases: [{ phase: "user", at: DEFERRED_AT - MINUTE }],
  });
  await bb.storage.kv.set(`task:${THREAD}`, waiting);
  await harness.callRpc("defer_set", { threadId: THREAD, until: MONDAY });
  await harness.callRpc("defer_set", { threadId: OTHER, until: MONDAY });
  // The user starts their step a minute later: the task builds again, a change of phase after the deferral.
  t.mock.timers.setTime(DEFERRED_AT + MINUTE);
  await harness.callRpc("step_set", { threadId: THREAD, index: 0, state: "doing" });
  await until(async () => Object.keys((await harness.callRpc("deferrals_all", null)) as object), (aside) => aside.length === 1, "the outgrown deferral ended");
  assert.deepEqual(Object.keys((await harness.callRpc("deferrals_all", null)) as object), [OTHER]);
});

test("the days a task was set aside until a date are held time once it is back, and a thread with no task gets none", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: DEFERRED_AT });
  const { harness, bb } = await host(t);
  const waits = { phase: "user", at: DEFERRED_AT - MINUTE };
  await bb.storage.kv.set(`task:${THREAD}`, taskSchema.parse({ decisions: [{ id: "q1", question: "Which copy?", options: [{ label: "Short", effect: "The short one." }, { label: "Long", effect: "The long one." }], status: "waiting", askedAt: 1 }], phases: [waits] }));
  await harness.callRpc("defer_set", { threadId: THREAD, until: MONDAY });
  await harness.callRpc("defer_set", { threadId: OTHER, until: MONDAY });
  t.mock.timers.setTime(DEFERRED_AT + MINUTE);
  // Set aside for longer: the time aside still counts from the first press.
  await harness.callRpc("defer_set", { threadId: THREAD, until: MONDAY + MINUTE });
  t.mock.timers.setTime(DEFERRED_AT + 9 * MINUTE);
  await harness.callRpc("defer_clear", { threadId: THREAD });
  await harness.callRpc("defer_clear", { threadId: OTHER });
  const stored = await bb.storage.kv.get<Task>(`task:${THREAD}`);
  assert.deepEqual(stored?.phases, [waits, { phase: "user", at: DEFERRED_AT, held: true }, { phase: "user", at: DEFERRED_AT + 9 * MINUTE }]);
  assert.equal(await bb.storage.kv.get(`task:${OTHER}`), undefined);
});

test("For later offers this evening until the evening begins, then an hour and Monday alone", async () => {
  const { laterChoices } = await import("../app/defer-dates.js");
  // A Thursday.
  const at = (hour: number, minute = 0) => new Date(2026, 11, 24, hour, minute);
  const before = laterChoices(at(17, 59));
  assert.deepEqual(before.map((each) => each.label), ["In an hour", "This evening", "Monday"]);
  assert.deepEqual(before.map((each) => each.until), [at(18, 59).getTime(), at(18).getTime(), new Date(2026, 11, 28).getTime()]);
  assert.deepEqual(laterChoices(at(18)).map((each) => each.label), ["In an hour", "Monday"]);
});

test("a task set aside says the hour it returns today, and the day on a later one", async () => {
  const { returnSaid } = await import("../app/defer-dates.js");
  const now = new Date(2026, 11, 27, 14, 21).getTime();
  assert.equal(returnSaid(new Date(2026, 11, 27, 15, 21).getTime(), now), "15:21");
  assert.equal(returnSaid(new Date(2026, 11, 28).getTime(), now), "Mon 28 Dec");
  assert.equal(returnSaid(new Date(2026, 11, 28, 0, 30).getTime(), now), "Mon 28 Dec, 00:30");
});

test("a swarm's part is set aside with its lead, and back with it", async (t) => {
  const { bb } = workHost(t, {});
  const tasks: Record<string, Task> = {
    [THREAD]: taskSchema.parse({ swarm: { branch: "swarm/lead", split: [], threads: { page: OTHER } } }),
    [OTHER]: taskSchema.parse({ part: { lead: THREAD, branch: "swarm/lead", name: "page", repo: null, owns: ["src/page"], gives: [], needs: [] } }),
  };
  const deferrals = createDeferrals(bb, { readTask: async (id) => tasks[id] ?? null, keepAside: async () => undefined, notify: () => undefined, wakeChief: async () => false, forgetWake: async () => undefined, chiefId: () => CHIEF });
  await deferrals.handlers.defer_set({ threadId: THREAD, until: Date.now() + MINUTE });
  assert.equal(await deferrals.isDeferred(OTHER), true);
  await deferrals.handlers.defer_clear({ threadId: THREAD });
  assert.equal(await deferrals.isDeferred(OTHER), false);
});
