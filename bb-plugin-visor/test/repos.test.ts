// The repos whose diff a task shows (task_repos), and the diff of one of them (repo_changes). bb is the SDK's
// fake host; the host answers repoRoot with the own repo's name and repoChanges with the diff it was asked for.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { taskSchema, type Task } from "../model/index.js";
import plugin from "../server.js";
import { workHost } from "./support/host.js";

const TASK = "thr_task";
const LINKED = { name: "api", path: "/worktrees/api", base: "develop" };
/** The linked repo as task_repos gives it: a worktree, so no landed head. */
const LISTED = { ...LINKED, head: null, link: null, missing: null };

interface Environment {
  path?: string;
  defaultBranch?: string;
  mergeBaseBranch?: string;
}

/** A bb project folder: the main checkout a landed repo's diff is read in. */
type Source = { type: "local_path"; hostId: string; path: string };

async function plugged(t: TestContext, environment: Environment | null, landed: { land?: unknown; opened?: unknown[]; sources?: Source[] } = {}) {
  const asked: unknown[] = [];
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({
          id: threadId,
          title: threadId,
          projectId: "proj_1",
          environmentId: environment ? "env_1" : null,
          parentThreadId: null,
        }),
        list: async () => [],
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", managed: true, isWorktree: true, ...environment }) },
      projects: { list: async () => [{ id: "proj_1", name: "projects", sources: landed.sources ?? [] }] },
    } as never,
    experimental_callHostRpc: ({ method, input, hostId }) => {
      if (method === "repoRoot") return { root: "/checkouts/web", checkout: "/checkouts/web", name: "web", branch: "task" };
      if (method === "repoChanges" || method === "landedChanges") {
        asked.push({ method, ...(input as object), hostId });
        return { branch: "task", files: [{ path: "a.ts", patch: "+one" }] };
      }
      if (method === "fileSides") return asked.push({ method, ...(input as object), hostId }), { was: "one", now: "two" };
      if (method === "readFiles") return { files: [] };
      if (method === "landedBase") return { base: (input as { head: string }).head === "head2" ? "base2" : null };
      if (method === "pullMergeCommit") return { commit: "merge9" };
      throw new Error(`no host method ${method} in this test`);
    },
  });
  await bb.storage.kv.set(`task:${TASK}`, taskSchema.parse({ intent: "A task over two repos.", repos: [LINKED], land: landed.land ?? null, opened: landed.opened ?? [] }));
  await bb.storage.kv.set("index", [TASK]);
  await plugin(bb);
  return { harness, asked, bb };
}

test("task_repos gives the thread's own repo first, against bb's default branch, then the linked ones", async (t) => {
  const { harness } = await plugged(t, { path: "/worktrees/task", defaultBranch: "main", mergeBaseBranch: "release" });
  assert.deepEqual(await harness.callRpc("task_repos", { threadId: TASK }), [
    { name: "web", path: "/worktrees/task", base: "main", head: null, link: null, missing: null },
    LISTED,
  ]);
});

test("task_repos compares the own repo against the merge base when bb names no default branch", async (t) => {
  const { harness } = await plugged(t, { path: "/worktrees/task", mergeBaseBranch: "release" });
  assert.deepEqual(await harness.callRpc("task_repos", { threadId: TASK }), [
    { name: "web", path: "/worktrees/task", base: "release", head: null, link: null, missing: null },
    LISTED,
  ]);
});

test("task_repos gives only the linked repos when the own repo has no folder or no base", async (t) => {
  for (const environment of [null, { defaultBranch: "main" }, { path: "/worktrees/task" }]) {
    const { harness } = await plugged(t, environment);
    assert.deepEqual(await harness.callRpc("task_repos", { threadId: TASK }), [LISTED]);
  }
});

test("repo_changes reads the diff of a repo of the task against the base it is given", async (t) => {
  const { harness, asked } = await plugged(t, { path: "/worktrees/task", defaultBranch: "main" });
  assert.deepEqual(await harness.callRpc("repo_changes", { threadId: TASK, path: LINKED.path }), {
    branch: "task",
    files: [{ path: "a.ts", patch: "+one" }],
    link: null,
  });
  assert.deepEqual(asked, [{ method: "repoChanges", path: LINKED.path, base: "develop", hostId: "host_1" }]);
});

/** A task landed on main in two repos: web's base was read, docs' was not. */
const LANDED = {
  state: "landed",
  tries: 1,
  detail: null,
  commits: [
    { repo: "web", commit: "head1", base: "base1" },
    { repo: "docs", commit: "head2", base: null },
  ],
  at: 1,
};
const SOURCES: Source[] = [
  { type: "local_path", hostId: "host_2", path: "/code/web" },
  { type: "local_path", hostId: "host_2", path: "/code/docs" },
];

/** The row of a landed repo whose range cannot be read. */
const missingRow = (name: string, missing: string) => ({ name, path: "", base: "", head: null, link: null, missing });

test("a landed task's repos are their main checkouts from the landing's base to its head, and a repo with no base says so", async (t) => {
  const { harness } = await plugged(t, null, { land: LANDED, sources: SOURCES });
  assert.deepEqual(await harness.callRpc("task_repos", { threadId: TASK }), [
    { name: "web", path: "/code/web", base: "base1", head: "head1", link: null, missing: null },
    missingRow("docs", "The plugin did not record what it changed on main."),
  ]);
});

test("a landed repo with no bb project folder of its name says so", async (t) => {
  const land = { ...LANDED, commits: [LANDED.commits[0]] };
  const { harness } = await plugged(t, null, { land, sources: [{ type: "local_path", hostId: "host_2", path: "/code/website" }] });
  assert.deepEqual(await harness.callRpc("task_repos", { threadId: TASK }), [missingRow("web", "No bb project folder named web holds its commits.")]);
});

test("a task landed before the plugin kept its commits shows its worktrees", async (t) => {
  const { harness } = await plugged(t, null, { land: { ...LANDED, commits: [] }, sources: SOURCES });
  assert.deepEqual(await harness.callRpc("task_repos", { threadId: TASK }), [LISTED]);
});

test("repo_changes reads a landed repo's range in its main checkout, on the host that holds it", async (t) => {
  const { harness, asked } = await plugged(t, null, { land: LANDED, sources: SOURCES });
  await harness.callRpc("repo_changes", { threadId: TASK, path: "/code/web" });
  assert.deepEqual(asked, [{ method: "landedChanges", path: "/code/web", base: "base1", head: "head1", hostId: "host_2" }]);
});

test("file_sides reads a file over the range the task's record holds, and refuses a repo that is not the task's", async (t) => {
  const { harness, asked } = await plugged(t, null, { land: LANDED, sources: SOURCES });
  assert.deepEqual(await harness.callRpc("file_sides", { threadId: TASK, path: "/code/web", was: "a.ts", now: "b.ts" }), { was: "one", now: "two" });
  assert.deepEqual(asked, [{ method: "fileSides", path: "/code/web", base: "base1", head: "head1", was: "a.ts", now: "b.ts", hostId: "host_2" }]);
  await assert.rejects(harness.callRpc("file_sides", { threadId: TASK, path: "/elsewhere", was: "a.ts", now: "a.ts" }), /not one of this task's/);
});

test("repo_changes refuses a path that is not one of the task's repos, and reads nothing", async (t) => {
  const { harness, asked } = await plugged(t, { path: "/worktrees/task", defaultBranch: "main" });
  await assert.rejects(harness.callRpc("repo_changes", { threadId: TASK, path: "/elsewhere" }), /not one of this task's/);
  assert.deepEqual(asked, []);
});

/** Two merged pull requests: web's merge commit was read, docs' was not. */
const MERGED = [
  { repo: "web", url: "https://github.com/me/web/pull/343", state: "merged", mergeCommit: "merge1" },
  { repo: "docs", url: "https://github.com/me/docs/pull/9", state: "merged", mergeCommit: null },
];

test("a task whose pull requests all merged shows each merge commit from its first parent, linked to its pull request", async (t) => {
  const { harness, asked } = await plugged(t, null, { opened: MERGED, sources: SOURCES });
  assert.deepEqual(await harness.callRpc("task_repos", { threadId: TASK }), [
    { name: "web", path: "/code/web", base: "merge1^", head: "merge1", link: "https://github.com/me/web/pull/343", missing: null },
    missingRow("docs", "The plugin did not record what it changed on main."),
  ]);
  const changes = await harness.callRpc("repo_changes", { threadId: TASK, path: "/code/web" });
  assert.equal((changes as { link: string | null }).link, "https://github.com/me/web/pull/343");
  assert.deepEqual(asked, [{ method: "landedChanges", path: "/code/web", base: "merge1^", head: "merge1", hostId: "host_2" }]);
});

test("a task with a pull request not merged still shows its worktrees", async (t) => {
  const { harness } = await plugged(t, null, { opened: [MERGED[0], { ...MERGED[1], state: "open" }], sources: SOURCES });
  assert.deepEqual(await harness.callRpc("task_repos", { threadId: TASK }), [LISTED]);
});

/** The stored task once the plugin's load-time fill wrote it, read after each turn of the event loop, at most `turns` times. */
async function filled(bb: { storage: { kv: { get: <T>(key: string) => Promise<T | undefined> } } }, done: (task: Task) => boolean, turns = 200) {
  for (let turn = 0; turn < turns; turn += 1) {
    const task = taskSchema.parse(await bb.storage.kv.get(`task:${TASK}`));
    if (done(task)) return task;
    await new Promise((resolve) => setImmediate(resolve));
  }
  throw new Error("the fill did not write the task");
}

test("at load, a past landing's missing base and a merged pull request's missing merge commit are filled, and an unread one stays null", async (t) => {
  const land = { ...LANDED, commits: [{ repo: "web", commit: "head2", base: null }, { repo: "docs", commit: "head3", base: null }] };
  const { bb } = await plugged(t, null, { land, opened: [{ repo: "web", url: "https://github.com/me/web/pull/5", state: "merged" }], sources: SOURCES });
  const task = await filled(bb, (each) => each.land?.commits[0]?.base !== null);
  assert.deepEqual(task.land?.commits.map((commit) => commit.base), ["base2", null]);
  assert.deepEqual(task.opened.map((pull) => pull.mergeCommit), ["merge9"]);
});
