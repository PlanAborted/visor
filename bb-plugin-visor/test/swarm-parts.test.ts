// The parts of a swarm, through the real plugin: once the lead's split is approved, the plugin cuts the swarm's branch
// from the lead's own commit and starts each part under the lead, five open at most, one that needs a step after it.
// The host runs for real, on a repo and the lead's worktree in a temporary folder.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import entry from "../host.js";
import { CAP_WHY } from "../domains/chief/cap.js";
import { taskSchema, type SplitPart, type Task } from "../model/index.js";
import plugin from "../server.js";
import { workHost } from "./support/host.js";
import { commit, git, tempDir } from "./support/repo.js";
import { until } from "./support/until.js";

const CHIEF = "thr_chief";
const LEAD = "thr_lead";
const BRANCH = "swarm/thr_lead";
const part = (name: string, needs: SplitPart["needs"] = []): SplitPart => ({ name, builds: `The ${name} serves the shop.`, repo: null, owns: [`src/${name}`], needs });
const LANDED = { state: "landed", tries: 1, detail: null, commits: [], ranBy: null, stages: [], ahead: null, line: null, lines: [], at: 1 };

/** A lead whose split waits on the user, in a worktree one commit ahead of the checkout's main. */
async function swarmOn(t: TestContext, split: SplitPart[], settings: Record<string, unknown> = {}) {
  const dir = tempDir(t, "swarm-");
  const checkout = join(dir, "shop");
  const worktree = join(dir, "lead");
  git(dir, "init", "-q", "-b", "main", checkout);
  commit(checkout, "README.md", "one\n");
  git(checkout, "worktree", "add", "-q", "-b", "lead", worktree);
  commit(worktree, "AHEAD.md", "origin had this\n");
  const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<unknown>>;
  const spawned: { environment: unknown; prompt: string; parentThreadId?: string; title?: string }[] = [];
  const archived = new Set<string>();
  /** Each notice, by the thread it reached. */
  const told: { threadId: string; text: string }[] = [];
  const failing = { spawn: false };
  const threadOf = (id: string) => ({
    ...makeThreadResponse({ id }),
    title: id, projectId: "proj_shop", environmentId: "env_1", status: id === CHIEF || id === LEAD ? ("idle" as const) : ("active" as const),
    parentThreadId: id === CHIEF ? null : id === LEAD ? CHIEF : LEAD, archivedAt: archived.has(id) ? 1 : null, createdAt: 1,
    activity: { activeBackgroundCommandCount: 0, activeBackgroundAgentCount: 0 },
  });
  const { bb, harness } = workHost(t, {
    settings: { projects: JSON.stringify({ [dir]: { landing: "main", check: "true" } }), resetAt: 0, ...settings },
    experimental_callHostRpc: ({ method, input }: { method: string; input: unknown }) => handlers[method]!(input),
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => threadOf(threadId),
        list: async ({ threadIds = [] }: { threadIds?: string[] }) => threadIds.map(threadOf),
        interactions: { list: async () => [] },
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
        context: async () => ({ usage: null }),
        update: async () => ({}),
        spawn: async (args: { environment: unknown; prompt: string; parentThreadId?: string }) => {
          // The plugin's own thread, which its notices come from, is no part.
          if (args.parentThreadId !== LEAD) return { id: "thr_plugin" };
          if (failing.spawn) throw new Error("bb took no thread");
          spawned.push(args);
          return { id: `thr_new${spawned.length}` };
        },
        send: async ({ threadId, input }: { threadId: string; input: { text: string }[] }) => (told.push({ threadId, text: input.map((each) => each.text).join("\n") }), {}),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: worktree, isWorktree: true, isGitRepo: true, defaultBranch: "main" }) },
      projects: { list: async () => [{ id: "proj_shop", name: "shop", sources: [{ type: "local_path", hostId: "host_1", path: checkout }] }] },
    } as never,
  } as never);
  const body = {
    intent: "The shop shows its price list.", split,
    steps: [{ title: "Bring the parts together", owner: "claude" }],
    risk: { reversible: true, undo: "A revert undoes it.", reach: "One page." },
  };
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await bb.storage.kv.set("index", [LEAD]);
  await bb.storage.kv.set(`task:${LEAD}`, taskSchema.parse({ intent: body.intent, tier: { level: "medium", why: "a swarm" }, swarm: { branch: BRANCH, split: [], threads: {} }, plan: { kind: "plan", version: 1, status: "waiting", body } }));
  await plugin(bb);
  const taskOf = async (id: string) => (await harness.callRpc("task_get", { threadId: id })) as Task;
  const settled = async () => {
    for (let turn = 0; turn < 300; turn += 1) await new Promise((resolve) => setImmediate(resolve));
  };
  /** Write a part's record as its session or a landing does, then tell the plugin of the change as bb's archive event does. */
  const change = async (id: string, more: object) => {
    await bb.storage.kv.set(`task:${id}`, { ...((await bb.storage.kv.get(`task:${id}`)) as object), ...more });
    await harness.emitThreadEvent("thread.archived", { thread: makeThreadResponse({ id }) } as never);
  };
  return {
    checkout, worktree, spawned, archived, told, failing, harness, taskOf, settled, change,
    approve: () => harness.callRpc("plan_decide", { threadId: LEAD, version: 1, decision: "approve", choices: [], note: null }),
    started: (count: number) => until(async () => spawned.length, (now) => now >= count, `${count} parts to start`),
    threads: async () => (await taskOf(LEAD)).swarm!.threads,
  };
}

const STORE = part("store");
const PAGE = part("page", [{ part: "store", step: "Serve the prices" }]);

test("the approved split starts its free parts as children of the lead, on a branch cut from the lead's own commit", async (t) => {
  const { checkout, worktree, spawned, approve, started, settled, taskOf, threads, change } = await swarmOn(t, [STORE, PAGE, part("search")]);
  await settled();
  assert.equal(spawned.length, 0, "no part starts before the split is approved");
  assert.equal(git(checkout, "branch", "--list", BRANCH), "");
  await approve();
  await started(2);
  await settled();
  assert.equal(git(checkout, "rev-parse", BRANCH), git(worktree, "rev-parse", "HEAD"), "the branch holds what the lead's worktree does, and main lacks");
  assert.deepEqual(spawned.map((each) => [each.title, each.parentThreadId]), [["store", LEAD], ["search", LEAD]], "the page waits on the store's step");
  assert.deepEqual(spawned[0]!.environment, { type: "host", hostId: "host_1", workspace: { type: "managed-worktree", baseBranch: { kind: "named", name: BRANCH } } });
  assert.match(spawned[0]!.prompt, /The store serves the shop\.[^]*The shop shows its price list\.[^]*Change only `src\/store`[^]*starts once your step "Serve the prices" is done/);
  assert.deepEqual(await threads(), { store: "thr_new1", search: "thr_new2" });
  const store = await taskOf("thr_new1");
  assert.deepEqual([store.part, store.swarm, store.tier?.level], [{ lead: LEAD, branch: BRANCH, name: "store", repo: null, owns: ["src/store"], gives: ["Serve the prices"], needs: [] }, null, "light"]);

  // Another step of the store starts nothing: the page starts on the one it needs.
  await change("thr_new1", { steps: [{ title: "Read the prices", owner: "claude", state: "done" }, { title: "Serve the prices", owner: "claude", state: "doing" }] });
  await settled();
  assert.equal(spawned.length, 2);
  await change("thr_new1", { steps: [{ title: "Serve the prices", owner: "claude", state: "done" }] });
  await started(3);
  assert.match(spawned[2]!.prompt, /That step is done: take them before you build/);
  assert.deepEqual((await until(() => taskOf("thr_new3"), (task) => task.part !== null, "the page's record")).part?.needs, [{ part: "store", thread: "thr_new1" }]);
});

test("a sixth part waits for a place, which one that lands or closes frees", async (t) => {
  const { spawned, archived, approve, started, settled, change } = await swarmOn(t, ["a", "b", "c", "d", "e", "f", "g"].map((name) => part(name)));
  await approve();
  await started(5);
  await settled();
  assert.deepEqual(spawned.map((each) => each.title), ["a", "b", "c", "d", "e"]);
  await change("thr_new2", { land: LANDED });
  await started(6);
  await settled();
  assert.equal(spawned.length, 6, "one place frees one part");
  archived.add("thr_new1");
  await change("thr_new1", {});
  await started(7);
  assert.deepEqual(spawned.slice(5).map((each) => each.title), ["f", "g"]);
});

test("a part that cannot start is told to the lead once, and starts at the next change", async (t) => {
  const { spawned, told, failing, approve, started, settled, change } = await swarmOn(t, [STORE, part("search")]);
  failing.spawn = true;
  await approve();
  const failures = () => told.filter((each) => each.threadId === LEAD && /The part store did not start/.test(each.text));
  await until(async () => failures().length, (count) => count > 0, "the lead's notice");
  assert.match(failures()[0]!.text, /bb took no thread/);
  await change(LEAD, {});
  await settled();
  assert.equal(failures().length, 1);
  failing.spawn = false;
  await change(LEAD, {});
  await started(2);
  assert.equal(spawned.length, 2);
});

test("the session cap counts each part beside its lead", async (t) => {
  const { harness, approve, started, settled, taskOf } = await swarmOn(t, ["a", "b", "c"].map((name) => part(name)), { sessionCap: 3 });
  await harness.callRpc("chief_automatic", { on: true });
  await approve();
  await started(3);
  await harness.emitThreadEvent("thread.active", { thread: makeThreadResponse({ id: "thr_new3" }) } as never);
  await settled();
  const holds = await Promise.all(["thr_new1", "thr_new2", "thr_new3"].map(async (id) => (await taskOf(id)).hold?.why ?? null));
  assert.deepEqual(holds, [null, null, CAP_WHY], "the lead and two parts hold the three places");
});
