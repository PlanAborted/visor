// What notifies the user: an item of a task as it enters their On you, and nothing else.
// The notifier runs on a bb stand-in that records each notification it sends.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { taskSchema, type ChiefState, type Task } from "../model/index.js";
import { moveOf, sentKeyOf } from "../read/move.js";
import { saidOf } from "../read/queue.js";
import { FACT_STATES, TASK_STATES } from "./support/states.js";
import { createNotifier, onYouItem } from "../domains/tasks/notify.js";
import { channelsOn, setChannels } from "../kernel/index.js";
import { waitsOnBackground } from "../domains/sessions/index.js";

const CHIEF = "thr_chief";
const TASK = "thr_task";
const idle = { working: false, pending: false };
/** How long the notifier waits for a burst of changes to settle (SETTLE_MS in notify.ts). */
const SETTLE_MS = 2000;

const chief = (over: Partial<ChiefState> = {}): ChiefState => ({ threadId: CHIEF, brought: [], asks: [], carry: [], sent: {}, handed: {}, automatic: false, crunch: [], ...over });
const asking = (reversible: boolean | null) =>
  taskSchema.parse({
    steps: [{ title: "Build it", owner: "claude" }],
    decisions: [{ id: "q1", question: "Which colour?", options: [{ label: "Red", effect: "Red." }, { label: "Blue", effect: "Blue." }], reversible, status: "waiting", askedAt: 1 }],
  });
/** A row of a personal task: the store reads its project's work flag as false. */
const row = (task: Task, state = idle, parentThreadId: string | null = CHIEF) => ({
  thread: { id: TASK, parentThreadId, hasPendingInteraction: state.pending, status: state.working ? "active" : "idle" },
  task: { ...task, work: false },
  move: moveOf(task, state),
});

test("a question that is the user's notifies, by its item", () => {
  assert.equal(onYouItem(row(asking(false)), chief()), "question:q1");
});

/** What the chief was handed of the task. */
const handed = (item: string, state: "waits" | "told" = "told") => ({ [TASK]: { item, state } });

test("a question the chief can still answer notifies once the chief brings it, or at once when nobody told the chief", () => {
  for (const automatic of [false, true]) {
    for (const state of ["waits", "told"] as const) assert.equal(onYouItem(row(asking(true)), chief({ automatic, handed: handed("question:q1", state) })), null);
    assert.equal(onYouItem(row(asking(true)), chief({ automatic })), "question:q1", "a wake that failed");
  }
  const brought = chief({ handed: handed("question:q1"), brought: [{ threadId: TASK, item: "question:q1", guess: null, why: "Yours.", at: 1 }] });
  assert.equal(onYouItem(row(asking(true)), brought), "question:q1");
});

test("a Go behind a question the chief can still answer notifies, as the first item that is the user's", () => {
  const both = asking(true);
  const go = taskSchema.parse({ decisions: [{ ...both.decisions[0], id: "g1", question: "Run the backfill?", command: "aws s3 ls" }] }).decisions[0]!;
  assert.equal(onYouItem(row({ ...both, decisions: [...both.decisions, go] }), chief({ handed: handed("question:q1") })), "question:g1");
  assert.equal(onYouItem(row({ ...both, decisions: [go, asking(false).decisions[0]!] }), chief()), "question:q1");
});

test("an intent the chief was woken for and left notifies once the plugin brings it at the chief's turn end", () => {
  const rewritten = taskSchema.parse({
    interview: {
      ask: "Add an export",
      branches: [{ id: "format", title: "Format", question: "Which format?", take: "CSV.", state: "answered", answer: "CSV.", at: 1, takeAt: 1 }],
      understanding: { purpose: "Export the entries as CSV.", done: ["A CSV downloads."] },
      statedAt: 1795460981438,
      changedAt: 2,
    },
  });
  const item = "move:Agree or correct the intent@1795460981438";
  assert.equal(onYouItem(row(rewritten), chief({ automatic: true, handed: handed(item) })), null);
  const left = chief({ automatic: true, handed: handed(item), brought: [{ threadId: TASK, item, guess: null, why: "The chief was woken for it and left it waiting.", at: 1 }] });
  assert.equal(onYouItem(row(rewritten), left), item);
});

test("a session that works, or a move the chief presses, notifies nothing", () => {
  const steps = taskSchema.parse({ steps: [{ title: "Build it", owner: "claude" }] });
  assert.equal(onYouItem(row(steps, { working: true, pending: false }), chief()), null);
  assert.equal(onYouItem(row(steps), chief()), null);
  // A move the plugin already sent the session on with, and it stopped on again, is the user's.
  assert.equal(onYouItem(row(steps), chief({ sent: { [TASK]: "Start step 1" } })), "move:Start step 1");
});

test("a card of bb's own in a task's thread notifies", () => {
  const steps = taskSchema.parse({ steps: [{ title: "Build it", owner: "claude" }] });
  assert.equal(onYouItem(row(steps, { working: true, pending: true }), chief()), "move:Answer the card in the thread");
});

/** A notifier on a bb stand-in, with the world it reads held in `state`, on a clock the test moves. */
function notifierOn(t: TestContext) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const state = { task: asking(false), chief: chief(), status: "idle", card: false, background: 0, reads: 0, deferred: false, channels: { mobileEnabled: true, webEnabled: true, desktopEnabled: true } as Record<string, boolean> };
  const sent: unknown[] = [];
  const kv = new Map<string, unknown>();
  const bb = {
    storage: { kv: { get: async (key: string) => kv.get(key), set: async (key: string, value: unknown) => void kv.set(key, value), delete: async (key: string) => void kv.delete(key) } },
    sdk: {
      threads: {
        get: async () => ({ id: TASK, title: "Paint the shed", parentThreadId: CHIEF, status: state.status, archivedAt: null, visibility: "visible" }),
        interactions: { list: async () => (state.card ? [{ status: "pending" }] : []) },
        list: async () => [{ id: TASK, activity: { activeBackgroundCommandCount: state.background, activeBackgroundAgentCount: 0 } }],
      },
      plugins: {
        callRpc: async ({ input }: { input: unknown }) => (sent.push(input), { ok: true, channels: ["web"] }),
        getSettings: async () => ({ ok: true, schema: {}, values: { ...state.channels } }),
        updateSettings: async ({ values }: { values: Record<string, boolean> }) => void Object.assign(state.channels, values),
      },
    },
    log: { info: () => undefined, warn: (line: string) => assert.fail(line) },
  } as unknown as BbPluginApi;
  const notifier = createNotifier({ bb, readTask: async () => (state.reads++, state.task), chief: async () => state.chief, waitsOnBackground: (threadId) => waitsOnBackground(bb, threadId), turnOf: async () => null, isDeferred: async () => state.deferred });
  /** Schedule a look, let it settle, and let the check it starts run to its end. */
  const settle = async () => {
    notifier.schedule(TASK);
    t.mock.timers.tick(SETTLE_MS);
    await new Promise((resolve) => setImmediate(resolve));
  };
  return { notifier, state, sent, settle, bb };
}

test("an item notifies once while it stays in the On you", async (t) => {
  const { sent, settle } = notifierOn(t);
  await settle();
  await settle();
  assert.deepEqual(sent, [{ title: "Paint the shed", body: "Which colour?", threadId: TASK }]);
});

test("a report the chief brought, or never heard of, notifies while its session still works", async (t) => {
  const item = "built:1";
  const brought = { handed: handed(item), brought: [{ threadId: TASK, item, guess: null, why: "Yours.", at: 1 }] };
  for (const [name, over] of [["brought", brought], ["unsent", { handed: { [TASK]: { item, state: "unsent" as const } } }], ["told", { handed: handed(item) }]] as const) {
    const { state, sent, settle } = notifierOn(t);
    state.task = { ...taskSchema.parse({ built: { kind: "built", version: 1, status: "waiting", body: { outcome: "o", changes: [{ text: "c" }], tryIt: ["t"], visible: false } } }), work: false };
    state.status = "active";
    state.chief = chief({ automatic: true, ...over });
    await settle();
    assert.equal(sent.length, name === "told" ? 0 : 1, name);
    t.mock.timers.reset();
  }
});

test("an item notifies again after it left the On you and came back", async (t) => {
  const { state, sent, settle } = notifierOn(t);
  await settle();
  state.task = taskSchema.parse({ steps: [{ title: "Build it", owner: "claude" }] });
  await settle();
  state.task = asking(false);
  await settle();
  assert.equal(sent.length, 2);
});

test("a report hidden while its session works notifies no more when it comes back unchanged, and a new one notifies", async (t) => {
  const { state, sent, settle } = notifierOn(t);
  const report = (version: number) =>
    taskSchema.parse({ built: { kind: "built", version, status: "waiting", body: { outcome: "o", changes: [{ text: "c" }], tryIt: ["t"], visible: false } } });
  state.task = report(1);
  await settle();
  state.status = "active";
  await settle();
  state.status = "idle";
  await settle();
  assert.equal(sent.length, 1);
  state.status = "active";
  await settle();
  state.task = report(2);
  state.status = "idle";
  await settle();
  assert.equal(sent.length, 2);
});

test("a second card in the thread after a working stretch notifies again", async (t) => {
  const { state, sent, settle } = notifierOn(t);
  state.task = taskSchema.parse({ steps: [{ title: "Build it", owner: "claude", state: "doing" }] });
  state.card = true;
  await settle();
  state.card = false;
  state.status = "active";
  await settle();
  state.status = "idle";
  state.card = true;
  await settle();
  assert.equal(sent.length, 2);
});

test("a thread set aside notifies nothing until it returns, and then once", async (t) => {
  const { state, sent, settle } = notifierOn(t);
  state.deferred = true;
  await settle();
  await settle();
  assert.equal(sent.length, 0);
  state.deferred = false;
  await settle();
  await settle();
  assert.deepEqual(sent, [{ title: "Paint the shed", body: "Which colour?", threadId: TASK }]);
});

test("an item notified before its thread was set aside notifies once more at its return", async (t) => {
  const { state, sent, settle } = notifierOn(t);
  await settle();
  // Defer looks at the thread once: aside, its item is forgotten.
  state.deferred = true;
  await settle();
  state.deferred = false;
  await settle();
  await settle();
  assert.equal(sent.length, 2);
});

test("while every channel is off nothing notifies, and turning them on sends nothing for the items that came meanwhile", async (t) => {
  const { state, sent, settle, bb } = notifierOn(t);
  await setChannels(bb, false);
  assert.equal(await channelsOn(bb), false);
  await settle();
  assert.equal(sent.length, 0);
  await setChannels(bb, true);
  await settle();
  assert.equal(sent.length, 0);
  // A new item, once the channels are on, notifies.
  state.task = taskSchema.parse({ ...asking(false), decisions: [{ ...asking(false).decisions[0], id: "q2" }] });
  await settle();
  assert.deepEqual(sent, [{ title: "Paint the shed", body: "Which colour?", threadId: TASK }]);
});

test("the channels count as on while any one of them is on", async (t) => {
  const { state, sent, settle, bb } = notifierOn(t);
  state.channels.mobileEnabled = false;
  state.channels.webEnabled = false;
  assert.equal(await channelsOn(bb), true);
  await settle();
  assert.equal(sent.length, 1);
});

test("a move the plugin sent notifies only once no background command of the session runs", async (t) => {
  const { state, sent, settle } = notifierOn(t);
  state.task = taskSchema.parse({ steps: [{ title: "Build it", owner: "claude" }] });
  state.chief = chief({ sent: { [TASK]: "Start step 1" } });
  state.background = 1;
  await settle();
  assert.equal(sent.length, 0);
  state.background = 0;
  await settle();
  assert.deepEqual(sent, [{ title: "Paint the shed", body: "Rests on step 1, no reason given", threadId: TASK }]);
});

test("a burst of changes looks once, a settle after the last one", async (t) => {
  const { notifier, state } = notifierOn(t);
  notifier.schedule(TASK);
  t.mock.timers.tick(SETTLE_MS - 1);
  notifier.schedule(TASK);
  t.mock.timers.tick(SETTLE_MS - 1);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(state.reads, 0);
  t.mock.timers.tick(1);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(state.reads, 1);
});

test("the mute skips a deleted thread and a level the user set, and mutes the rest, a chief's child included", async () => {
  const set: unknown[] = [];
  const bb = {
    sdk: {
      // thr_gone is deleted: bb lists only the threads that still exist.
      threads: { list: async () => [{ id: "thr_a" }, { id: "thr_mine" }, { id: "thr_child" }] },
      plugins: {
        callRpc: async ({ method, input }: { method: string; input: unknown }) =>
          method === "threadNotifications.list" ? { threads: { thr_mine: { own: "all", ancestorCap: null }, thr_child: { own: "inherit", ancestorCap: { level: "muted", threadId: "thr_chief" } } } } : (set.push(input), {}),
      },
    },
  } as unknown as BbPluginApi;
  await createNotifier({ bb, readTask: async () => null, chief: async () => null, waitsOnBackground: (threadId) => waitsOnBackground(bb, threadId), turnOf: async () => null, isDeferred: async () => false }).mute(["thr_a", "thr_gone", "thr_mine", "thr_child"]);
  assert.deepEqual(set, [{ threadId: "thr_a", level: "muted" }, { threadId: "thr_child", level: "muted" }]);
});

test("under Automatic, a plan on the chief's own task notifies nothing, and one on another task notifies the user", () => {
  const plan = { ...taskSchema.parse({}), plan: { kind: "plan", version: 3, status: "waiting", body: { steps: [] } } } as unknown as Task;
  assert.equal(onYouItem(row(plan), chief({ automatic: true, handed: handed("plan:3") })), null);
  assert.equal(onYouItem(row(plan, idle, null), chief({ automatic: true })), "plan:3");
});

test("a push that fails leaves its item unnotified, and the next check sends it", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const sent: unknown[] = [];
  const warned: string[] = [];
  const kv = new Map<string, unknown>();
  let fail = true;
  const bb = {
    storage: { kv: { get: async (key: string) => kv.get(key), set: async (key: string, value: unknown) => void kv.set(key, value), delete: async (key: string) => void kv.delete(key) } },
    sdk: {
      threads: {
        get: async () => ({ id: TASK, title: "Paint the shed", parentThreadId: CHIEF, status: "idle", archivedAt: null, visibility: "visible" }),
        interactions: { list: async () => [] },
        list: async () => [{ id: TASK, activity: { activeBackgroundCommandCount: 0, activeBackgroundAgentCount: 0 } }],
      },
      plugins: {
        callRpc: async ({ input }: { input: unknown }) => {
          if (fail) throw new Error("push service down");
          sent.push(input);
          return { ok: true, channels: ["web"] };
        },
        getSettings: async () => ({ ok: true, schema: {}, values: {} }),
      },
    },
    log: { info: () => undefined, warn: (line: string) => void warned.push(line) },
  } as unknown as BbPluginApi;
  const notifier = createNotifier({ bb, readTask: async () => asking(false), chief: async () => chief(), waitsOnBackground: (threadId) => waitsOnBackground(bb, threadId), turnOf: async () => null, isDeferred: async () => false });
  const settle = async () => {
    notifier.schedule(TASK);
    context.mock.timers.tick(2000);
    // The check awaits its reads one by one: let each of them resolve.
    for (let turn = 0; turn < 20; turn++) await new Promise((resolve) => setImmediate(resolve));
  };
  await settle();
  assert.equal(sent.length, 0);
  assert.match(warned.join("\n"), /push service down/);
  fail = false;
  await settle();
  assert.deepEqual(sent, [{ title: "Paint the shed", body: "Which colour?", threadId: TASK }]);
});

test("a notification says the task's row, word for word, in every state that asks", async (t) => {
  const { state, sent, settle, bb } = notifierOn(t);
  const asked = [...TASK_STATES, ...FACT_STATES].filter(({ task, thread }) => task && !thread.archived && !thread.turn && !thread.settling && !thread.slotWait);
  let told = 0;
  for (const { name, task: record, thread } of asked) {
    const task = { ...record!, work: false };
    const again = moveOf(task, thread).action ? sentKeyOf(moveOf(task, thread)) : undefined;
    Object.assign(state, { task, card: thread.pending, status: thread.working ? "active" : "idle", background: thread.background ? 1 : 0, chief: chief(again ? { sent: { [TASK]: again } } : {}) });
    const read = { thread: { id: TASK, parentThreadId: CHIEF, hasPendingInteraction: thread.pending, status: state.status }, task, move: moveOf(task, thread) };
    await bb.storage.kv.delete(`notified:${TASK}`);
    sent.length = 0;
    await settle();
    const wanted = onYouItem(read, state.chief) ? [saidOf(read, state.chief).say] : [];
    told += wanted.length;
    assert.deepEqual(sent.map((each) => (each as { body: string }).body), wanted, name);
  }
  assert.ok(told > 30, `${told} states ask`);
});

test("a rest whose session still runs a command notifies once the command ended", async (t) => {
  const { state, sent, settle } = notifierOn(t);
  const task = TASK_STATES.concat(FACT_STATES).find((each) => each.name === "it rests on the user's reaction")!.task!;
  Object.assign(state, { task: { ...task, work: false }, background: 1 });
  await settle();
  assert.deepEqual(sent, []);
  state.background = 0;
  await settle();
  assert.deepEqual(sent.map((each) => (each as { body: string }).body), ["Your reaction to round two"]);
});
