// What the plugin does when a thread is archived, and what its reviews schedule reads. bb is the SDK's fake
// host; its host calls are stand-ins that record what they were asked.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import { peerReviewSchema, taskSchema, type PeerReview, type Task } from "../model/index.js";
import plugin from "../server.js";
import { RESUME_SERVICE } from "../domains/landing/index.js";
import { workHost, listedOpen } from "./support/host.js";

const CLOSED = "thr_closed";
const WAITER = "thr_waiter";
const SOURCE = { gh: "gh", cwd: "", login: "me" };
const pull = (number: number) => ({
  url: `https://github.com/acme/api/pull/${number}`,
  repo: "acme/api",
  number,
  title: `Change ${number}`,
  author: "colleague",
  updatedAt: "",
  isDraft: false,
});

async function settled(done: () => boolean | Promise<boolean>): Promise<void> {
  for (let turn = 0; turn < 200 && !(await done()); turn += 1) await new Promise((resolve) => setImmediate(resolve));
}

/** The plugin on one machine with the api project; `asked` is what GitHub asks the user to review. */
async function setUp(t: TestContext, asked: ReturnType<typeof pull>[] = [], environment: Record<string, unknown> = { id: "env_1", hostId: "host_1", path: "/work/api" }) {
  const calls: { method: string; input: Record<string, unknown> }[] = [];
  const sent: { threadId: string; text: string }[] = [];
  const archived: string[] = [];
  /** The threads bb lists as closed. */
  const closed = new Set<string>();
  /** The visible children bb lists under each thread, and every parent the plugin gave a thread, in order with the archives. */
  const children: Record<string, { id: string; status: string }[]> = {};
  const moves: string[] = [];
  const answers: Record<string, (input: Record<string, unknown>) => unknown> = {
    repoRoot: ({ path }) => ({ root: path, checkout: "/code/api", name: "api", branch: "task" }),
    unlinkRepo: () => ({ removed: true }),
    clearStrayRebase: () => ({ cleared: true }),
    workLeft: () => ({ branch: "task", base: "main", files: 2, commits: 1 }),
    peerRequests: () => ({ pulls: asked }),
    missingFiles: () => ({ missing: [] }),
    readFiles: (input) => ({ files: (input.paths as string[]).map((path) => ({ path, text: null })) }),
  };
  const { bb, harness } = workHost(t, {
    experimental_callHostRpc: async ({ method, input }: { method: string; input: Record<string, unknown> }) => {
      calls.push({ method, input });
      const answer = answers[method];
      if (!answer) throw new Error(`no stand-in for ${method}`);
      return answer(input);
    },
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_api", environmentId: "env_1", title: threadId, status: "idle", archivedAt: null, parentThreadId: null }),
        update: async ({ threadId, parentThreadId }: { threadId: string; parentThreadId?: string | null }) => (parentThreadId !== undefined && moves.push(`${threadId} under ${parentThreadId}`), {}),
        list: async (args: { threadIds?: string[]; parentThreadId?: string }) =>
          args.parentThreadId
            ? (children[args.parentThreadId] ?? [])
            : (await listedOpen(args)).map((thread) => (closed.has(thread.id) ? { ...thread, archivedAt: 1 } : thread)),
        archive: async ({ threadId }: { threadId: string }) => void (archived.push(threadId), moves.push(`${threadId} archived`)),
        send: async ({ threadId, input }: { threadId: string; input: { text: string }[] }) => (sent.push({ threadId, text: input[0]?.text ?? "" }), {}),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
        context: async () => ({ usage: null }),
        interactions: { list: async () => [] },
      },
      environments: { get: async () => environment },
      projects: { list: async () => [{ id: "proj_api", name: "api", sources: [{ type: "local_path", hostId: "host_1", path: "/code/api" }] }] },
    } as never,
  } as never);
  const called = (method: string) => calls.filter((call) => call.method === method);
  /** Load the plugin on what the store holds, reading reviews from the one source. */
  const load = async () => {
    await plugin(bb);
    await harness.setSettings({ reviewSources: JSON.stringify([SOURCE]) });
  };
  return { bb, harness, load, called, sent, archived, closed, answers, children, moves };
}

test("an archived task gives its linked worktrees back, and the step that waited on it wakes", async (t) => {
  const { bb, harness, load, called, sent, closed: closedThreads } = await setUp(t);
  await bb.storage.kv.set(`task:${CLOSED}`, taskSchema.parse({ repos: [{ name: "api", path: "/work/api-task", base: "main" }] }));
  const waiting = { title: "Build on the closed task", owner: "claude", state: "waiting", note: "It lands first", onUser: false, waitsOn: CLOSED };
  await bb.storage.kv.set(`task:${WAITER}`, taskSchema.parse({ steps: [waiting] }));
  await bb.storage.kv.set("index", [CLOSED, WAITER]);
  await load();
  const step = async () => ((await harness.callRpc("task_get", { threadId: WAITER } as never)) as Task).steps[0];

  closedThreads.add(CLOSED);
  await harness.emitThreadEvent("thread.archived", { thread: makeThreadResponse({ id: CLOSED }) } as never);
  await settled(async () => called("unlinkRepo").length > 0 && (await step())?.state === "todo" && sent.length > 0);
  assert.deepEqual(called("unlinkRepo").map((call) => call.input), [{ source: "/code/api", path: "/work/api-task" }]);
  assert.equal((await step())?.state, "todo");
  assert.match(sent.find((each) => each.threadId === WAITER)?.text ?? "", new RegExp(`Step 1 waited on .*${CLOSED}.*, which is closed`));
});

for (const [what, repoRoot, source] of [
  ["a repo no project names, from the checkout git names", () => ({ root: "/work/tools-task", checkout: "/code/tools", name: "tools", branch: "task" }), "/code/tools"],
  ["a repo whose worktree folder is gone, from its project's folder", () => { throw new Error("ENOENT"); }, "/code/api"],
] as const) {
  test(`an archived task gives back the worktree of ${what}`, async (t) => {
    const { bb, harness, load, called, answers } = await setUp(t);
    answers.repoRoot = repoRoot;
    await bb.storage.kv.set(`task:${CLOSED}`, taskSchema.parse({ repos: [{ name: "api", path: "/work/linked", base: "main" }] }));
    await load();
    await harness.emitThreadEvent("thread.archived", { thread: makeThreadResponse({ id: CLOSED }) } as never);
    await settled(() => called("unlinkRepo").length > 0);
    assert.deepEqual(called("unlinkRepo").map((call) => call.input), [{ source, path: "/work/linked" }]);
  });
}

const NO_WORK = () => ({ branch: "task", base: "main", files: 0, commits: 0 });
const ARCHIVED_TASKS: [string, Record<string, unknown>][] = [
  ["no task", {}],
  ["a landed task", { land: { state: "landed", tries: 1, detail: null, at: 1 } }],
  ["a merged task", { opened: [{ repo: "api", url: "https://github.com/acme/api/pull/1", state: "merged" }] }],
  ["a task closed before it ended", { steps: [{ title: "Build", owner: "claude", state: "doing" }] }],
];
for (const [what, shape] of ARCHIVED_TASKS) {
  test(`an archived thread with ${what} loses a stray REBASE_HEAD from its own worktree when it holds no work`, async (t) => {
    const worktree = { id: "env_1", hostId: "host_1", path: "/worktrees/thr_closed-1/api", managed: true, isWorktree: true, defaultBranch: "main" };
    const { bb, harness, load, called, answers } = await setUp(t, [], worktree);
    answers.workLeft = NO_WORK;
    if (what !== "no task") await bb.storage.kv.set(`task:${CLOSED}`, taskSchema.parse(shape));
    await load();
    await harness.emitThreadEvent("thread.archived", { thread: makeThreadResponse({ id: CLOSED }) } as never);
    await settled(() => called("clearStrayRebase").length > 0);
    assert.deepEqual(called("clearStrayRebase").map((call) => call.input), [{ path: "/worktrees/thr_closed-1/api" }]);
  });
}

test("an archived thread whose own worktree holds work keeps its REBASE_HEAD, and still gives its linked worktrees back", async (t) => {
  const worktree = { id: "env_1", hostId: "host_1", path: "/worktrees/thr_closed-1/api", managed: true, isWorktree: true, defaultBranch: "main" };
  const { bb, harness, load, called } = await setUp(t, [], worktree);
  await bb.storage.kv.set(`task:${CLOSED}`, taskSchema.parse({ repos: [{ name: "api", path: "/work/api-task", base: "main" }] }));
  await load();
  await harness.emitThreadEvent("thread.archived", { thread: makeThreadResponse({ id: CLOSED }) } as never);
  await settled(() => called("unlinkRepo").length > 0);
  await settled(() => false);
  assert.equal(called("clearStrayRebase").length, 0, "a worktree that holds work lost its REBASE_HEAD");
  assert.equal(called("unlinkRepo").length, 1);
});

test("an archived thread in a checkout leaves its git state alone", async (t) => {
  const { harness, load, called } = await setUp(t, [], { id: "env_1", hostId: "host_1", path: "/code/api", managed: false, isWorktree: false });
  await load();
  await harness.emitThreadEvent("thread.archived", { thread: makeThreadResponse({ id: CLOSED }) } as never);
  await settled(() => false);
  assert.equal(called("clearStrayRebase").length, 0);
});

test("a landed task and a merged task that a one-time trigger left open close once the plugin starts", async (t) => {
  const { bb, harness, load, archived } = await setUp(t);
  const done = [{ title: "Build", owner: "claude", state: "done", proof: "seen" }];
  await bb.storage.kv.set("task:thr_landed", taskSchema.parse({ steps: done, built: { kind: "built", version: 1, status: "approved", body: { outcome: "The api lists prices.", visible: false } }, land: { state: "landed", tries: 1, detail: null, at: 1 } }));
  await bb.storage.kv.set("task:thr_merged", taskSchema.parse({ steps: done, opened: [{ repo: "api", url: "https://github.com/acme/api/pull/1", state: "merged" }] }));
  await bb.storage.kv.set("task:thr_working", taskSchema.parse({ steps: [{ title: "Build", owner: "claude", state: "doing" }] }));
  await bb.storage.kv.set("index", ["thr_landed", "thr_merged", "thr_working"]);
  await load();
  await harness.setSettings({ projects: JSON.stringify({ "/code/api": { landing: "main", check: "none" } }) });
  harness.runService(RESUME_SERVICE);
  const tasks = () => archived.filter((id) => ["thr_landed", "thr_merged", "thr_working"].includes(id)).sort();
  await settled(() => tasks().length >= 2);
  assert.deepEqual(tasks(), ["thr_landed", "thr_merged"]);
});

test("a landed task and a merged task close, and each child still open or at work moves under the chief first", async (t) => {
  const { bb, harness, load, archived, children, moves } = await setUp(t);
  await bb.storage.kv.set("chief", { threadId: "thr_chief" });
  const done = [{ title: "Build", owner: "claude", state: "done", proof: "seen" }];
  const doing = taskSchema.parse({ steps: [{ title: "Plan", owner: "claude", state: "doing" }] });
  await bb.storage.kv.set("task:thr_landed", taskSchema.parse({ steps: done, built: { kind: "built", version: 1, status: "approved", body: { outcome: "The api lists prices.", visible: false } }, land: { state: "landed", tries: 1, detail: null, at: 1 } }));
  await bb.storage.kv.set("task:thr_merged", taskSchema.parse({ steps: done, opened: [{ repo: "api", url: "https://github.com/acme/api/pull/1", state: "merged" }] }));
  for (const open of ["thr_open_child", "thr_grandchild", "thr_merged_child"]) await bb.storage.kv.set(`task:${open}`, doing);
  await bb.storage.kv.set("index", ["thr_landed", "thr_merged", "thr_open_child", "thr_grandchild", "thr_merged_child"]);
  children.thr_landed = [
    { id: "thr_open_child", status: "idle" },
    { id: "thr_busy_child", status: "active" },
    { id: "thr_done_child", status: "idle" },
  ];
  // A finished child closes with its parent, and the walk finds the open task under it.
  children.thr_done_child = [{ id: "thr_grandchild", status: "idle" }];
  children.thr_merged = [
    { id: "thr_merged_child", status: "idle" },
    { id: "thr_merged_busy", status: "pending" },
    { id: "thr_merged_done", status: "idle" },
  ];
  await load();
  await harness.setSettings({ projects: JSON.stringify({ "/code/api": { landing: "main", check: "none" } }) });
  harness.runService(RESUME_SERVICE);
  await settled(() => archived.includes("thr_landed") && archived.includes("thr_merged"));
  const before = (parent: string, child: string) => moves.indexOf(`${child} under thr_chief`) >= 0 && moves.indexOf(`${child} under thr_chief`) < moves.indexOf(`${parent} archived`);
  for (const child of ["thr_open_child", "thr_busy_child", "thr_grandchild"]) assert.ok(before("thr_landed", child), `${child} not moved before its landed parent closed: ${moves.join(", ")}`);
  for (const child of ["thr_merged_child", "thr_merged_busy"]) assert.ok(before("thr_merged", child), `${child} not moved before its merged parent closed: ${moves.join(", ")}`);
  for (const finished of ["thr_done_child", "thr_merged_done"]) assert.ok(!moves.some((move) => move.startsWith(`${finished} under`)), `${finished}, finished, left its parent`);
  const childThreads = ["thr_open_child", "thr_busy_child", "thr_done_child", "thr_grandchild", "thr_merged_child", "thr_merged_busy", "thr_merged_done"];
  assert.deepEqual(archived.filter((id) => childThreads.includes(id)), [], "the plugin archived a child itself");
});

test("work left in a finished task's worktree keeps it open, and the chief hears once what each worktree holds", async (t) => {
  const { bb, harness, load, archived, sent } = await setUp(t);
  const LEFT = "thr_left";
  await bb.storage.kv.set("chief", { threadId: "thr_chief" });
  await bb.storage.kv.set(`task:${LEFT}`, taskSchema.parse({
    steps: [{ title: "Build", owner: "claude", state: "done", proof: "seen" }],
    built: { kind: "built", version: 1, status: "approved", body: { outcome: "The api lists prices.", visible: false } },
    land: { state: "landed", tries: 1, detail: null, at: 1 },
    repos: [{ name: "web", path: "/work/web-task", base: "main" }],
  }));
  await bb.storage.kv.set("index", [LEFT]);
  await load();
  await harness.setSettings({ projects: JSON.stringify({ "/code/api": { landing: "main", check: "none" } }) });
  const toChief = () => sent.filter((each) => each.threadId === "thr_chief" && each.text.includes("Work left keeps this finished task open"));
  for (let close = 0; close < 2; close += 1) {
    await harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: LEFT }), lastAssistantText: null } as never);
    await settled(() => toChief().length > 0);
  }
  await settled(() => false);
  assert.equal(toChief().length, 1, toChief().map((each) => each.text).join("\n---\n"));
  assert.match(toChief()[0]?.text ?? "", /web, on task: files not committed: 2, commits that main lacks: 1/);
  assert.match(toChief()[0]?.text ?? "", /end the task anyway from the menu on its page/);
  assert.ok(!archived.includes(LEFT), "a task with work left was closed");
});

test("the reviews schedule lists what asks for the user's review and archives the session of a review no longer asked", async (t) => {
  const { bb, harness, load, called, archived } = await setUp(t, [pull(2)]);
  const gone = peerReviewSchema.parse({ ...pull(1), source: SOURCE, requested: true, status: "drafting", threadId: "thr_review_1" });
  const posted = peerReviewSchema.parse({ ...pull(3), source: SOURCE, status: "submitted", threadId: "thr_review_3" });
  await bb.storage.kv.set("reviews", [gone, posted]);
  await load();

  await harness.runSchedule("reviews");
  assert.deepEqual(called("peerRequests").map((call) => call.input), [SOURCE]);
  const { reviews } = (await harness.callRpc("reviews_list", { refresh: false } as never)) as { reviews: PeerReview[] };
  assert.deepEqual(reviews.map((each) => each.number).sort(), [2, 3]);
  assert.equal(reviews.find((each) => each.number === 2)?.requested, true);
  assert.deepEqual(archived, ["thr_review_1"]);
});

test("the reviews schedule keeps the list when GitHub cannot be read", async (t) => {
  const { bb, harness, load, called, archived } = await setUp(t);
  const asked = peerReviewSchema.parse({ ...pull(1), source: SOURCE, requested: true, status: "drafting", threadId: "thr_review_1" });
  await bb.storage.kv.set("reviews", [asked]);
  await load();
  await harness.setSettings({ reviewSources: "not json" });
  await harness.runSchedule("reviews");
  assert.equal(called("peerRequests").length, 0);
  const { reviews } = (await harness.callRpc("reviews_list", { refresh: false } as never)) as { reviews: PeerReview[] };
  assert.deepEqual(reviews.map((each) => each.number), [1]);
  assert.deepEqual(archived, []);
});
