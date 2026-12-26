// A task saved for later: one act of the chief makes it, it runs nothing, and only the user's word takes it up.
// bb is the SDK's fake host.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { taskSchema, type Task } from "../model/index.js";
import plugin from "../server.js";
import { makeMessageDispatchHookContext, makeQueueEntry, makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import { until } from "./support/until.js";
import { moveOf } from "../read/move.js";
import { rowSaid } from "../read/row.js";
import { workflowOf } from "../read/workflow.js";
import { aRepo, call, refusal, workHost } from "./support/host.js";

const CHIEF = "thr_chief";
const SAVED = "thr_new1";
const OTHER = "thr_other";
const ASK = "Show the price list as a table";
const IDEA = "For later: the price list would read better as a table";
/** The longest delay a timer takes: past it, it fires at once. */
const TIMER_MAX_MS = 2 ** 31 - 1;
const GO = "Do the price table now";
const DAY_MS = 24 * 60 * 60_000;

type Row = ReturnType<typeof makeQueueEntry>;
const typedRow = (text: string, createdAt: number) => ({ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text, createdAt });

const askRow = (text: string, sendAt: number): Row => makeQueueEntry({ id: "queued_ask", threadId: SAVED, sendAt, state: "scheduled", content: [{ type: "text", text, mentions: [] }] } as never);

/** The plugin over a bb, with the saved task as it was kept when the plugin loads, if any. */
async function host(t: TestContext, kept: { hold: object; sendAt: number | null; status?: string } | null = null) {
  const spawned: { prompt?: string; sendAt?: number }[] = [];
  const sent: { threadId: string; input: { text: string }[] }[] = [];
  // bb's queue of the saved thread, its status, what the user wrote to the chief, and what bb refuses.
  const now = { queue: [] as Row[], status: kept?.status ?? "pending", closed: [] as string[], said: [typedRow(IDEA, 1)], refuses: false, claimed: false, behind: 0, fetched: Promise.resolve(), holdsSetup: false };
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId === OTHER ? "New prices" : threadId, projectId: "proj_shop", parentThreadId: CHIEF, status: threadId === SAVED ? now.status : "idle", archivedAt: now.closed.includes(threadId) ? 5 : null }),
        timeline: async ({ threadId }: { threadId: string }) => ({ rows: threadId === CHIEF ? now.said : [], timelinePage: { olderCursor: null } }),
        list: async ({ threadIds = [] }: { threadIds?: string[] } = {}) => threadIds.map((id) => ({ id, archivedAt: now.closed.includes(id) ? 5 : null, status: "idle", activity: {} })),
        update: async () => ({}),
        spawn: async (args: { prompt?: string; sendAt?: number }) => {
          spawned.push(args);
          if (args.sendAt) now.queue.push(askRow(args.prompt!, args.sendAt));
          return { id: `thr_new${spawned.length}` };
        },
        send: async (args: (typeof sent)[number]) => (sent.push(args), {}),
        archive: async ({ threadId }: { threadId: string }) => ({ archivedThreadIds: [threadId] }),
        interactions: { list: async () => [] },
        queuedMessages: {
          list: async ({ threadId }: { threadId: string }) => (threadId === SAVED && !now.claimed ? now.queue : []),
          update: async ({ queuedMessageId, sendAt }: { queuedMessageId: string; sendAt: number | null }) => {
            if (now.refuses) throw new Error("bb is busy");
            now.queue = now.queue.map((row) => (row.id === queuedMessageId ? { ...row, sendAt } : row));
            return {};
          },
        },
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [{ id: "proj_shop", name: "shop", sources: [{ type: "local_path", hostId: "host_1", path: "/code/shop", isDefault: true }] }] },
    } as never,
    settings: { projects: "{}" },
    experimental_callHostRpc: (async ({ method, input }: { method: string; input: unknown }) => {
      if (method === "repoRoot") return aRepo(input);
      if (method === "originAhead") return now.fetched.then(() => ({ base: "main", ahead: now.behind }));
      if (method === "missingFiles") return { missing: now.holdsSetup ? [] : ["bb-plugin-visor/package.json"] };
      return {};
    }) as never,
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await bb.storage.kv.set(`task:${OTHER}`, taskSchema.parse({ hold: { how: "paused", by: "user", why: "Later", at: 1 } }));
  await bb.storage.kv.set("index", kept ? [OTHER, SAVED] : [OTHER]);
  if (kept) {
    await bb.storage.kv.set(`task:${SAVED}`, taskSchema.parse({ hold: { how: "deferred", by: "chief", why: "Later", at: 1, quote: IDEA, saved: true, ...kept.hold } }));
    if (kept.sendAt !== null) now.queue.push(askRow(`/run-task ${ASK}`, kept.sendAt));
  }
  await plugin(bb);
  const task = async (id = SAVED) => (await harness.callRpc("task_get", { threadId: id } as never)) as Task;
  /** What the plugin answers bb on a message to the saved thread: the ask itself, or one typed or sent by another. */
  const onSend = async (from: object, ask = false) => {
    // bb claims a queued message before it asks about it, and its queue then leaves the message out.
    now.claimed = ask;
    const decision = await harness.registrations.hooks["message.dispatch"]!(makeMessageDispatchHookContext({ thread: makeThreadResponse({ id: SAVED, parentThreadId: CHIEF, status: now.status } as never), queuedMessages: ask ? now.queue : [], ...from } as never));
    now.claimed = false;
    return decision;
  };
  const save = (change: object = {}) => call(harness, "visor_chief_start", { ...START, ...change }, { threadId: CHIEF });
  return { bb, harness, spawned, sent, task, now, onSend, save };
}

const START = { goal: { fit: "none" }, project: "shop", title: "Price table", summary: "The price list reads as a table.", ask: ASK, kind: "change", quote: IDEA, later: {} };

test("an idea put off in the words that give it is saved in one act: its ask waits in bb, deferred on the user's words, and nothing is sent", async (t) => {
  const { harness, spawned, sent, task } = await host(t);
  const before = Date.now();
  assert.match(await call(harness, "visor_chief_start", START, { threadId: CHIEF }), /^Saved a change task for later on thread thr_new1/);
  assert.equal(spawned.length, 1);
  const ahead = (spawned[0]!.sendAt ?? 0) - before;
  assert.ok(ahead > 0 && ahead < TIMER_MAX_MS, "bb's timer for the send date fires at once");
  assert.equal(spawned[0]!.prompt, `/run-task ${ASK}\n\nThe user's own words, when they saved it for later: "${IDEA}"`);
  const { hold } = await task();
  assert.deepEqual({ ...hold, at: 0 }, { how: "deferred", by: "chief", why: "The user saved it for later.", at: 0, resumes: "user", quote: IDEA, saved: true });
  assert.deepEqual(sent, []);
  assert.deepEqual((await task()).phases, [], "the time to landing counts the days it was saved");
});

test("a saved task keeps what it waits for first, in its record and its ask", async (t) => {
  const { harness, spawned, task } = await host(t);
  const first = "The new prices are in";
  assert.match(await call(harness, "visor_chief_start", { ...START, later: { first, on: OTHER } }, { threadId: CHIEF }), /tells you once ::task\{id="thr_other"\} lands or closes/);
  assert.deepEqual((await task()).asked?.first, { text: first, on: OTHER, onName: "New prices", metAt: null });
  assert.ok(spawned[0]!.prompt?.includes(first));
  assert.match(await refusal(harness, "visor_chief_start", { ...START, later: { first, on: "thr_gone" } }, { threadId: CHIEF }), /holds no open task/);
});

test("only the user's word saves a task, and nothing that acts now goes with it", async (t) => {
  const { harness, spawned } = await host(t);
  const refused = (change: object) => refusal(harness, "visor_chief_start", { ...START, ...change }, { threadId: CHIEF });
  assert.match(await refused({ quote: null }), /Only the user saves work for later/);
  assert.match(await refused({ quote: "Save the footer for later" }), /not in what the user wrote/);
  assert.match(await refused({ project: undefined, newRepo: { path: "/code/new" } }), /later saves no new repo/);
  assert.match(await refused({ unblocks: [OTHER] }), /later saves no fix/);
  assert.match(await refused({ slack: ["C0123ABCD:1700000000.000100"] }), /later routes no Slack/);
  assert.equal(spawned.length, 0);
});

test("a start with no later sends its ask at once and holds nothing", async (t) => {
  const { harness, spawned, task } = await host(t);
  const { later: _later, ...now } = START;
  assert.match(await call(harness, "visor_chief_start", now, { threadId: CHIEF }), /^Started a change task/);
  assert.equal(spawned[0]!.sendAt, undefined);
  assert.equal(spawned[0]!.prompt, `/run-task ${ASK}`);
  assert.equal((await task()).hold, null);
});

test("the user's own message on a saved task starts it with its ask first, and goes behind it", async (t) => {
  const { now, onSend, save, task, harness } = await host(t);
  await save();
  assert.equal((await onSend({}, true)).action, "wait", "the ask goes with no word of the user's");
  const typed = await onSend({});
  assert.equal(typed.action, "wait");
  await until(() => now.queue[0]!.sendAt, (sendAt) => sendAt === null, "bb is told to send the ask now");
  await until(async () => (await task()).hold, (hold) => hold === null, "the deferral ends");
  assert.ok(harness.recheckCount > 0, "an ask that waits on the plugin is asked about again");
  assert.equal((await onSend({}, true)).action, "proceed", "the ask still waits");
  assert.equal((await onSend({})).action, "wait", "the message overtakes the ask");
  now.queue = [];
  now.status = "active";
  assert.equal((await onSend({})).action, "proceed");
});

test("a message of another thread or of a plugin never reaches a saved task, and leaves it saved", async (t) => {
  const { now, onSend, save, task } = await host(t);
  await save();
  for (const from of [{ initiator: "agent", senderThreadId: OTHER }, { originPluginId: "visor" }, { initiator: "system" }]) {
    assert.equal((await onSend(from)).action, "reject", JSON.stringify(from));
  }
  assert.equal((await task()).hold?.saved, true);
  assert.notEqual(now.queue[0]!.sendAt, null);
});

test("a saved task bb refuses to start stays saved, and starts once the user's message is asked about again", async (t) => {
  const { now, onSend, save, task, harness } = await host(t);
  await save();
  now.refuses = true;
  await assert.rejects(harness.callRpc("task_take_up", { threadId: SAVED } as never), /bb is busy/);
  assert.equal((await task()).hold?.saved, true);
  now.refuses = false;
  await onSend({});
  await until(async () => (await task()).hold, (hold) => hold === null, "the deferral ends");
  assert.equal(now.queue[0]!.sendAt, null);
});

test("the press that brings a saved task back sends its ask alone", async (t) => {
  const { now, save, task, harness, sent } = await host(t);
  await save();
  await harness.callRpc("task_take_up", { threadId: SAVED } as never);
  assert.equal(now.queue[0]!.sendAt, null);
  assert.equal((await task()).hold, null);
  assert.deepEqual(sent, []);
});

test("the ask the user sends from bb's own queue ends the deferral", async (t) => {
  const { now, save, task, harness } = await host(t);
  await save();
  now.queue = [];
  now.status = "active";
  await harness.emitThreadEvent("thread.active", { thread: makeThreadResponse({ id: SAVED }) } as never);
  await until(async () => (await task()).hold, (hold) => hold === null, "the deferral ends");
});

test("the chief starts a saved task on words the user wrote since, never on the words that saved it", async (t) => {
  const { now, save, task, harness, sent } = await host(t);
  await save();
  assert.match(await refusal(harness, "visor_chief_tell", { task: SAVED, quote: IDEA }, { threadId: CHIEF }), /deferred this task/);
  assert.match(await refusal(harness, "visor_chief_hold", { task: SAVED, reason: "Stop it", now: true }, { threadId: CHIEF }), /nothing to stop/);
  now.said.push(typedRow(GO, Date.now() + 1000));
  await call(harness, "visor_chief_tell", { task: SAVED, quote: GO }, { threadId: CHIEF });
  assert.equal(now.queue[0]!.sendAt, null);
  assert.equal((await task()).hold, null);
  await until(() => sent.length, (count) => count === 1, "the user's words go behind the ask");
  assert.ok(sent[0]!.input[0]!.text.includes(GO));
});

test("the send date of a saved task moves ahead before it comes, and a far one stays", async (t) => {
  const { now, save, harness } = await host(t);
  await save();
  const far = now.queue[0]!.sendAt!;
  await harness.runSchedule("saved-tasks");
  assert.equal(now.queue[0]!.sendAt, far);
  now.queue[0]!.sendAt = Date.now() + DAY_MS;
  await harness.runSchedule("saved-tasks");
  assert.ok(now.queue[0]!.sendAt! >= far);
  // An ask whose date came has none: without the plugin, bb would send it at once.
  now.queue[0]!.sendAt = null;
  await harness.runSchedule("saved-tasks");
  assert.ok(now.queue[0]!.sendAt! >= far);
});

test("the chief hears once that what a saved task waits for first happened, and the task stays saved", async (t) => {
  const { now, save, task, harness, sent } = await host(t);
  await save({ later: { first: "The new prices are in", on: OTHER } });
  now.closed.push(OTHER);
  const closed = () => harness.emitThreadEvent("thread.archived", { thread: makeThreadResponse({ id: OTHER }) } as never);
  await closed();
  const told = () => sent.filter((each) => each.input[0]!.text.includes("waits for first happened"));
  await until(() => told().length, (count) => count === 1, "the chief hears it");
  assert.equal(told()[0]!.threadId, CHIEF);
  assert.match(told()[0]!.input[0]!.text, /The new prices are in[^]*New prices[^]*is closed[^]*thr_new1[^]*Never start it/);
  await closed();
  assert.equal(told().length, 1);
  const after = await task();
  assert.equal(after.hold?.saved, true);
  assert.notEqual(after.asked?.first?.metAt, null);
});

test("the chief reads that a task was saved for later, and what it waits for first", async (t) => {
  const { save, harness } = await host(t);
  await save({ later: { first: "The new prices are in" } });
  const { tasks } = JSON.parse(await call(harness, "visor_chief_tasks", {}, { threadId: CHIEF })) as { tasks: { task: string; onWhom: string; may: unknown; deferred: object }[] };
  const row = tasks.find((each) => each.task === SAVED)!;
  assert.deepEqual({ ...row.deferred, at: "" }, { at: "", quote: IDEA, by: "chief", saved: true, first: { text: "The new prices are in", on: null, metAt: null } });
  assert.deepEqual([row.onWhom, row.may], ["waiting", null]);
});

test("a saved task's row says that it never started, or what it waits for first, and its page gives the user's words", () => {
  const at = 1_000_000;
  const thread = { working: false, pending: false, archived: false };
  const read = (first: object | null) => {
    const task = taskSchema.parse({ asked: { quote: IDEA, ask: ASK, first }, hold: { how: "deferred", by: "chief", why: "Later", at, quote: IDEA, saved: true } });
    const held = workflowOf(task, thread, at + 2 * DAY_MS).find((row) => row.acts === "bring-back");
    return [rowSaid({ task, move: moveOf(task, thread) }).say, held?.lead, held?.about];
  };
  const first = { text: "The new prices are in", on: null, onName: null, metAt: null };
  const lead = "Saved 2 d ago. Nothing started.";
  assert.deepEqual(read(null), ["Not started yet", lead, `“${IDEA}”`]);
  assert.deepEqual(read(first), ["First: The new prices are in", lead, `“${IDEA}” First: The new prices are in.`]);
  assert.deepEqual(read({ ...first, metAt: at }), ["Ready to start", lead, `“${IDEA}” It happened: The new prices are in.`]);
});

test("at its load the plugin goes on with a start its reload cut, and moves the near date of a saved task ahead", async (t) => {
  const cut = await host(t, { hold: { takenUp: true }, sendAt: Date.now() + 20 * DAY_MS });
  await until(async () => (await cut.task()).hold, (hold) => hold === null, "the start goes on");
  assert.equal(cut.now.queue[0]!.sendAt, null);
  const saved = await host(t, { hold: {}, sendAt: Date.now() + DAY_MS });
  await until(() => saved.now.queue[0]!.sendAt!, (sendAt) => sendAt > Date.now() + 20 * DAY_MS, "the date moves ahead");
  assert.equal((await saved.task()).hold?.saved, true);
});

test("a saved task of the setup starts only once its main is in step with origin, and says why until then", async (t) => {
  const { now, harness, save, task, onSend } = await host(t);
  now.holdsSetup = true;
  now.behind = 2;
  await save();
  await assert.rejects(harness.callRpc("task_take_up", { threadId: SAVED } as never), /lacks 2 commits that origin's main holds/);
  const { hold } = await task();
  assert.deepEqual([hold?.saved, hold?.takenUp], [true, false]);
  const told = await onSend({});
  assert.match(told.action === "wait" ? (told.reason ?? "") : "", /lacks 2 commits/);
  await until(async () => (await task()).hold?.takenUp, (taken) => taken === false, "that start fails too");
  now.said.push(typedRow(GO, Date.now() + 1000));
  assert.match(await refusal(harness, "visor_chief_tell", { task: SAVED, quote: GO }, { threadId: CHIEF }), /does not start: .*lacks 2 commits/);
  now.behind = 0;
  await harness.callRpc("task_take_up", { threadId: SAVED } as never);
  assert.equal((await task()).hold, null);
});

test("a second word during a start hears how that start ends", async (t) => {
  const { now, harness, save, sent } = await host(t);
  now.holdsSetup = true;
  now.behind = 2;
  await save();
  let fetched = () => {};
  now.fetched = new Promise((resolve) => (fetched = resolve));
  const pressed = assert.rejects(harness.callRpc("task_take_up", { threadId: SAVED } as never), /lacks 2 commits/);
  const again = assert.rejects(harness.callRpc("task_take_up", { threadId: SAVED } as never), /lacks 2 commits/);
  now.said.push(typedRow(GO, Date.now() + 1000));
  const told = refusal(harness, "visor_chief_tell", { task: SAVED, quote: GO }, { threadId: CHIEF });
  setTimeout(fetched, 50);
  await Promise.all([pressed, again]);
  assert.match(await told, /does not start: .*lacks 2 commits/);
  assert.deepEqual(sent, []);
});

test("a saved task whose session ran while the plugin was away is saved no more", async (t) => {
  for (const hold of [{ takenUp: true }, {}]) {
    const { task } = await host(t, { hold, sendAt: null, status: "active" });
    await until(async () => (await task()).hold, (kept) => kept === null, "the deferral ends");
  }
});

test("a wait that is over already, or that says nothing, saves no task", async (t) => {
  const { bb, now, harness, spawned } = await host(t);
  await bb.storage.kv.set(`task:${OTHER}`, taskSchema.parse({ land: { state: "landed", tries: 1, at: 5, detail: null } }));
  assert.match(await refusal(harness, "visor_chief_start", { ...START, later: { first: "The new prices are in", on: OTHER } }, { threadId: CHIEF }), /landed its work on main already/);
  now.closed.push(OTHER);
  assert.match(await refusal(harness, "visor_chief_start", { ...START, later: { first: "The new prices are in", on: OTHER } }, { threadId: CHIEF }), /holds no open task/);
  await assert.rejects(call(harness, "visor_chief_start", { ...START, later: { on: OTHER } }, { threadId: CHIEF }), /later\.on needs first/);
  assert.ok(!spawned.some((each) => each.prompt?.startsWith("/run-task")), "a task was made");
});

test("the chief archives a saved task on the user's words, with no stop", async (t) => {
  const { save, harness, now } = await host(t);
  await save();
  now.said.push(typedRow("Drop the price table idea", Date.now() + 1000));
  assert.match(await call(harness, "visor_chief_hold", { task: SAVED, reason: "They drop it", now: true, archive: true, quote: "Drop the price table idea" }, { threadId: CHIEF }), /^Archived thr_new1, which was saved for later and never ran/);
});
