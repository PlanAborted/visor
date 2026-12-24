// The order of open tasks: each holds a priority, urgent, normal or later. A task others wait on is urgent, unless the
// user chose its level, and goes before its waiters in its level; within a level, nearness to done and then age decide.
import { test } from "node:test";
import assert from "node:assert/strict";
import { prioritiesSchema, type Priorities } from "../model/index.js";
import { rankTasks, type RankRow } from "../read/rank.js";
import { taskSchema } from "../model/index.js";
import plugin from "../server.js";
import { listedOpen, workHost } from "./support/host.js";
import { call, refusal } from "./support/tools.js";

const row = (threadId: string, stage: number, createdAt: number, waitsOn: string[] = [], lead: string | null = null): RankRow => ({ threadId, stage, createdAt, waitsOn, lead });
const levels = (given: Partial<Priorities> = {}) => prioritiesSchema.parse(given);
const ids = (rows: RankRow[], given: Priorities = levels()) => rankTasks(rows, given).map((each) => each.threadId);

test("with no level set, every task is normal, and the task nearer to done goes first, then the older one", () => {
  // Listed youngest and least done first: the order is the rule's, never the list's.
  const rows = [row("new-plan", 1, 30), row("old-plan", 1, 10), row("built", 3, 20)];
  assert.deepEqual(ids(rows), ["built", "old-plan", "new-plan"]);
  assert.deepEqual(rankTasks(rows, levels()).map((each) => [each.rank, each.level, each.rule]), [[1, "normal", "default"], [2, "normal", "default"], [3, "normal", "default"]]);
});

test("urgent goes before normal and normal before later, whatever the nearness to done or the age", () => {
  // The least done and youngest is urgent, the most done and oldest is later.
  const rows = [row("done-most", 3, 10), row("middle", 2, 20), row("done-least", 0, 30)];
  const given = levels({ chief: [{ threadId: "done-least", level: "urgent" }, { threadId: "done-most", level: "later" }] });
  assert.deepEqual(ids(rows, given), ["done-least", "middle", "done-most"]);
  assert.deepEqual(rankTasks(rows, given)[0], { threadId: "done-least", rank: 1, level: "urgent", rule: "chief", blocks: null });
});

test("a swarm's part takes its lead's place, whatever its own age and stage, and a wait inside the swarm raises none of it", () => {
  // The lead is the youngest, and its parts would each stand elsewhere on their own.
  const swarm = [row("lead", 2, 30, ["part-b"]), row("part-a", 3, 40, ["part-b"], "lead"), row("part-b", 0, 50, [], "lead")];
  const rows = [row("other-near", 3, 10), row("other-far", 1, 20), ...swarm];
  assert.deepEqual(ids(rows), ["other-near", "lead", "part-a", "part-b", "other-far"]);
  assert.ok(rankTasks(rows, levels()).every((each) => each.level === "normal"));
  // What raises or lowers the lead moves its parts with it: a level, or a task outside that waits on it.
  assert.deepEqual(ids(rows, levels({ chief: [{ threadId: "lead", level: "later" }] })), ["other-near", "other-far", "lead", "part-a", "part-b"]);
  const awaited = rankTasks([...rows, row("waiter", 0, 60, ["lead"])], levels());
  assert.deepEqual(awaited.slice(0, 3).map((each) => [each.threadId, each.level, each.blocks]), [["lead", "urgent", "waiter"], ["part-a", "urgent", "waiter"], ["part-b", "urgent", "waiter"]]);
  // The user's own choice on a part wins over its lead's.
  assert.equal(ids(rows, levels({ user: [{ threadId: "part-b", level: "urgent", at: 1 }] }))[0], "part-b");
});

test("the user's latest choice wins over the chief's level, and the chief's later level changes nothing under it", () => {
  const rows = [row("a", 3, 10), row("b", 3, 20)];
  const given = levels({
    chief: [{ threadId: "b", level: "urgent" }, { threadId: "a", level: "urgent" }],
    user: [
      { threadId: "a", level: "urgent", at: 1 },
      { threadId: "a", level: "later", at: 2 },
    ],
  });
  assert.deepEqual(rankTasks(rows, given).map((each) => [each.threadId, each.level, each.rule]), [["b", "urgent", "chief"], ["a", "later", "user"]]);
  // Listed out of time order: the latest choice counts, not the last listed.
  const reversed = levels({ user: [{ threadId: "a", level: "later", at: 2 }, { threadId: "a", level: "urgent", at: 1 }] });
  assert.equal(rankTasks(rows, reversed).find((each) => each.threadId === "a")?.level, "later");
});

test("a normal task waited on by a normal task reads urgent, and drops back once no wait points at it", () => {
  const waited = rankTasks([row("waiter", 3, 10, ["fix"]), row("fix", 0, 20), row("other", 3, 5)], levels());
  assert.deepEqual(waited.map((each) => [each.threadId, each.level, each.rule, each.blocks]), [
    ["fix", "urgent", "blocks", "waiter"],
    ["other", "normal", "default", null],
    ["waiter", "normal", "default", null],
  ]);
  // The wait ended: the order reads the waits as they are now, so fix is normal again, behind the nearer tasks.
  const ended = rankTasks([row("waiter", 3, 10), row("fix", 0, 20), row("other", 3, 5)], levels());
  assert.deepEqual(ended.map((each) => [each.threadId, each.level, each.rule]), [["other", "normal", "default"], ["waiter", "normal", "default"], ["fix", "normal", "default"]]);
});

test("the user's level of a waited-on task wins, the chief's does not", () => {
  const rows = [row("waiter", 3, 10, ["fix"]), row("fix", 0, 20)];
  const byUser = levels({ user: [{ threadId: "fix", level: "later", at: 1 }] });
  assert.deepEqual(rankTasks(rows, byUser).map((each) => [each.threadId, each.level, each.rule, each.blocks]), [["waiter", "normal", "default", null], ["fix", "later", "user", null]]);
  const byChief = levels({ chief: [{ threadId: "fix", level: "later" }] });
  assert.deepEqual(rankTasks(rows, byChief).map((each) => [each.threadId, each.level, each.rule]), [["fix", "urgent", "blocks"], ["waiter", "normal", "default"]]);
});

test("through a chain, each blocker is urgent and the deeper one goes first, ahead of the other urgent tasks", () => {
  const rows = [row("other-urgent", 3, 5), row("top", 1, 10, ["fix"]), row("normal", 3, 20), row("fix", 0, 30, ["base"]), row("base", 0, 40)];
  const given = levels({ user: [{ threadId: "top", level: "urgent", at: 1 }], chief: [{ threadId: "other-urgent", level: "urgent" }] });
  const ranked = rankTasks(rows, given);
  assert.deepEqual(ranked.map((each) => each.threadId), ["base", "fix", "other-urgent", "top", "normal"]);
  assert.deepEqual(ranked.slice(0, 2).map((each) => [each.level, each.rule, each.blocks]), [["urgent", "blocks", "fix"], ["urgent", "blocks", "top"]]);
});

test("in a cycle of waits both tasks are urgent, and a user-set urgent blocker keeps the user's rule", () => {
  assert.deepEqual(
    rankTasks([row("a", 3, 10, ["b"]), row("b", 1, 20, ["a"]), row("c", 2, 30)], levels()).map((each) => [each.threadId, each.level, each.rule]),
    [["b", "urgent", "blocks"], ["a", "urgent", "blocks"], ["c", "normal", "default"]],
  );
  const both = levels({ user: [{ threadId: "waiter", level: "urgent", at: 1 }, { threadId: "fix", level: "urgent", at: 2 }] });
  assert.deepEqual(rankTasks([row("waiter", 3, 10, ["fix"]), row("fix", 0, 20)], both).map((each) => [each.threadId, each.rule, each.blocks]), [["fix", "user", null], ["waiter", "user", null]]);
});

test("a ring of tasks that each wait on all the others ranks at once", () => {
  // Every task waits on every other: walking each path through such a ring took seconds at 11 tasks.
  const ring = Array.from({ length: 40 }, (_, index) => `t${index}`);
  const rows = ring.map((id, index) => row(id, 2, index, ring.filter((other) => other !== id)));
  const started = performance.now();
  const ranked = rankTasks(rows, levels());
  assert.equal(ranked.length, 40);
  assert.ok(performance.now() - started < 100, `ranking a ring of 40 took ${performance.now() - started} ms`);
});

test("the menu's Priority sets a task's level and its place, and the chief holds no priority", async (t) => {
  const tasks = ["thr_a", "thr_b", "thr_c"];
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        list: listedOpen,
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, projectId: "proj_1", parentThreadId: null, status: "idle", archivedAt: null, createdAt: tasks.indexOf(threadId) }),
      },
      projects: { list: async () => [] },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: "thr_chief" });
  await bb.storage.kv.set("index", tasks);
  for (const id of tasks) await bb.storage.kv.set(`task:${id}`, taskSchema.parse({}));
  await plugin(bb);
  const order = async () => ((await harness.callRpc("ranks_all", null)) as { threadId: string; level: string }[]).map((each) => [each.threadId, each.level]);
  assert.deepEqual(await order(), [["thr_a", "normal"], ["thr_b", "normal"], ["thr_c", "normal"]], "oldest first with nothing else to go by");
  await harness.callRpc("priority_set", { threadId: "thr_c", level: "urgent" });
  await harness.callRpc("priority_set", { threadId: "thr_a", level: "later" });
  assert.deepEqual(await order(), [["thr_c", "urgent"], ["thr_b", "normal"], ["thr_a", "later"]]);
  await assert.rejects(harness.callRpc("priority_set", { threadId: "thr_chief", level: "urgent" }), /holds no priority/);
  // bb visor priority sets it as the user too, and refuses a level that is none of the three.
  assert.equal((await harness.runCli(["priority", "thr_a", "urgent"])).exitCode, 0);
  assert.deepEqual((await order())[0], ["thr_a", "urgent"]);
  assert.equal((await harness.runCli(["priority", "thr_a", "first"])).exitCode, 1);
  // A task that landed holds no place, so a level on it is refused, never stored to change nothing.
  await bb.storage.kv.set("task:thr_b", taskSchema.parse({ land: { state: "landed", tries: 1, detail: null, commits: [], at: 1 } }));
  await assert.rejects(harness.callRpc("priority_set", { threadId: "thr_b", level: "urgent" }), /not yet landed/);
});

test("a wait tied with visor_wait makes the task it waits on urgent, as a step's wait does", async (t) => {
  const tasks = ["thr_waiter", "thr_fix", "thr_other"];
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        list: listedOpen,
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, projectId: "proj_1", parentThreadId: null, status: "idle", archivedAt: null, createdAt: tasks.indexOf(threadId) }),
      },
      projects: { list: async () => [] },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: "thr_chief" });
  await bb.storage.kv.set("index", tasks);
  const wait = { on: "thr_fix", onName: null, until: "lands", reason: "go on once the fix lands", since: 1 };
  await bb.storage.kv.set("task:thr_waiter", taskSchema.parse({ waits: [wait] }));
  for (const id of ["thr_fix", "thr_other"]) await bb.storage.kv.set(`task:${id}`, taskSchema.parse({}));
  await plugin(bb);
  const order = async () => ((await harness.callRpc("ranks_all", null)) as { threadId: string; level: string; rule: string; blocks: string | null }[]).map((each) => [each.threadId, each.level, each.rule, each.blocks]);
  assert.deepEqual(await order(), [
    ["thr_fix", "urgent", "blocks", "thr_waiter"],
    ["thr_waiter", "normal", "default", null],
    ["thr_other", "normal", "default", null],
  ]);
  // A paused waiter goes on once a place frees: its wait still counts.
  const held = (how: string) => ({ how, by: "user", why: "Not now.", at: 2 });
  await bb.storage.kv.set("task:thr_waiter", taskSchema.parse({ waits: [wait], hold: held("paused") }));
  assert.equal((await order())[0]?.[1], "urgent");
  // The user deferred the waiter: no one takes it up, so the fix is normal again, behind the older tasks.
  await bb.storage.kv.set("task:thr_waiter", taskSchema.parse({ waits: [wait], hold: held("deferred") }));
  assert.deepEqual((await order()).map((each) => each.slice(0, 2)), [["thr_waiter", "normal"], ["thr_fix", "normal"], ["thr_other", "normal"]]);
});

test("visor_chief_start with unblocks ties the stuck task a wait on the new task, which ranks urgent; an id with no open task is refused", async (t) => {
  const STUCK = "thr_stuck";
  const OTHER = "thr_other";
  const ASK = "Fix the fault the stuck task hit";
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        list: listedOpen,
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, projectId: "proj_setup", parentThreadId: null, status: "idle", archivedAt: null, createdAt: threadId === "thr_new1" ? 30 : threadId === STUCK ? 10 : 20 }),
        timeline: async () => ({ rows: [{ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text: ASK, createdAt: 1 }], timelinePage: { olderCursor: null } }),
        update: async () => ({}),
        spawn: async () => ({ id: "thr_new1" }),
        send: async () => ({}),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: process.cwd() }) },
      projects: { list: async () => [{ id: "proj_setup", name: "setup", sources: [{ type: "local_path", hostId: "host_1", path: "/code/setup", isDefault: true }] }] },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: "thr_chief" });
  await bb.storage.kv.set("index", [STUCK, OTHER]);
  for (const id of [STUCK, OTHER]) await bb.storage.kv.set(`task:${id}`, taskSchema.parse({}));
  await plugin(bb);
  const start = { goal: { fit: "none" }, project: "setup", title: "Start a task", summary: "The work you asked for is done.", ask: ASK, kind: "change", quote: ASK };
  assert.match(await refusal(harness, "visor_chief_start", { ...start, unblocks: ["thr_nowhere"] }, { threadId: "thr_chief" }), /holds no open task/);
  assert.match(await call(harness, "visor_chief_start", { ...start, unblocks: [STUCK] }, { threadId: "thr_chief" }), /thr_stuck waits on it/);
  const waits = taskSchema.parse(await bb.storage.kv.get(`task:${STUCK}`)).waits;
  assert.deepEqual(waits.map((wait) => [wait.on, wait.until]), [["thr_new1", "lands"]]);
  const order = (await harness.callRpc("ranks_all", null)) as { threadId: string; level: string; rule: string; blocks: string | null }[];
  assert.deepEqual(order[0], { threadId: "thr_new1", rank: 1, level: "urgent", rule: "blocks", blocks: STUCK });
});

test("within one level, goal fit goes before nearness to done: limit, then goal, then none, then off", () => {
  // Listed by stage the other way round, so only the fit band puts them in this order; urgent stays above every fit.
  const rows = [row("off", 4, 10), row("none", 3, 20), row("goal", 2, 30), row("limit", 1, 40), row("urgent-off", 0, 50)];
  const given = levels({
    fits: { off: { serves: null, fit: "off" }, goal: { serves: "proj_cs", fit: "goal" }, limit: { serves: "proj_cs", fit: "limit" }, "urgent-off": { serves: null, fit: "off" } },
    user: [{ threadId: "urgent-off", level: "urgent", at: 1 }],
  });
  assert.deepEqual(ids(rows, given), ["urgent-off", "limit", "goal", "none", "off"]);
  // Fit orders within a level and sets no level: the rule stays the one that set the level.
  assert.deepEqual(rankTasks(rows, given).map((each) => each.rule), ["user", "default", "default", "default", "default"]);
});

test("a landed, merged or agreed task holds no place, so the live tasks read 1 and 2 beside them", async (t) => {
  const landed = { land: { state: "landed", tries: 1, detail: null, commits: [], at: 1 } };
  const stepLeft = { title: "Run the backfill", owner: "claude", state: "todo", check: "It ran.", afterLanding: true };
  const seeded: Record<string, unknown> = {
    thr_landed: landed,
    thr_after: { ...landed, steps: [stepLeft] },
    thr_merged: { opened: [{ repo: "dotfiles", url: "https://github.com/o/dotfiles/pull/1", state: "merged" }] },
    thr_agreed: { kind: "answer", answer: { kind: "answer", version: 1, status: "approved", body: { answer: "Found it.", findings: [{ text: "It is there.", source: "a.ts:1" }], read: ["The code."] } } },
    thr_live1: {},
    thr_live2: {},
  };
  // The finished tasks are the oldest, so with a place each they would take 1 to 4.
  const tasks = Object.keys(seeded);
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        list: listedOpen,
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, projectId: "proj_1", parentThreadId: null, status: "idle", archivedAt: null, createdAt: tasks.indexOf(threadId) }),
      },
      projects: { list: async () => [] },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: "thr_chief" });
  await bb.storage.kv.set("index", tasks);
  for (const id of tasks) await bb.storage.kv.set(`task:${id}`, taskSchema.parse(seeded[id]));
  await plugin(bb);
  const ranked = (await harness.callRpc("ranks_all", null)) as { threadId: string; rank: number }[];
  assert.deepEqual(ranked.map((each) => [each.threadId, each.rank]), [["thr_live1", 1], ["thr_live2", 2]]);
});
