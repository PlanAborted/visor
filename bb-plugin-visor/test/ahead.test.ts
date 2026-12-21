// After what was built is accepted, a pull request is drafted only for each repo
// whose branch holds commits ahead of its base: a task with none rests and closes,
// one with some drafts only those. bb is the SDK's fake host; its host calls run
// the plugin's own host on real repos in a temporary folder.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import type { Task } from "../model/index.js";
import entry from "../host.js";
import { moveOf } from "../read/move.js";
import plugin from "../server.js";
import { commit, fixture, git } from "./support/repo.js";
import { DRAWN, settled, WORK_PLUGIN_THREAD, workHost } from "./support/host.js";

const TASK = "thr_task";

/** The checkouts of shop and api, each with one commit on main, and an origin: itself, so a fetch reads it. */
const checkouts = fixture("ahead-", (dir) => {
  for (const name of ["shop", "api"]) {
    git(dir, "init", "-q", "-b", "main", name);
    commit(join(dir, name), "README.md", `${name}\n`);
    git(join(dir, name), "remote", "add", "origin", ".");
  }
});

/** The close runs without being awaited, and reads the worktrees with git: wait for it, up to two seconds. */
/** Resolves once the plugin closes the task: its close runs real git reads, slower under a full suite. A minute without one fails. */
function closing(archived: Promise<void>): Promise<void> {
  return Promise.race([archived, new Promise<void>((_, reject) => setTimeout(() => reject(new Error("the task did not close within a minute")), 60_000).unref())]);
}

type Refusal = { isError?: boolean; content?: { text: string }[] };
const refusal = (result: unknown) => ((result as Refusal).isError ? ((result as Refusal).content?.[0]?.text ?? "") : null);

/** A task in two repos, shop (the thread's own) and api (linked), on a project that lands by pull request, every step done. */
async function taskInTwoRepos(t: TestContext, folder: { reviewers?: string[]; login?: string } = {}) {
  const dir = checkouts(t);
  const worktrees: Record<string, string> = {};
  for (const name of ["shop", "api"]) {
    worktrees[name] = join(dir, `${name}-task`);
    git(join(dir, name), "worktree", "add", "-q", "-b", "task", worktrees[name]!);
  }
  // A folder setting lists each main checkout, as bb's worktrees sit outside them; else the folder holding both.
  const listed = folder.reviewers || folder.login ? [join(dir, "shop"), join(dir, "api")] : [dir];
  const project = { landing: "pull-request", check: "true", ...(folder.reviewers ? { reviewers: folder.reviewers } : {}) };
  const sent: string[] = [];
  const closed: string[] = [];
  let onArchived: () => void = () => undefined;
  const archived = new Promise<void>((resolve) => (onArchived = resolve));
  const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<unknown>>;
  const { bb, harness } = workHost(t, {
    settings: {
      projects: JSON.stringify(Object.fromEntries(listed.map((each) => [each, project]))),
      ...(folder.login ? { ghLogins: JSON.stringify(Object.fromEntries(listed.map((each) => [each, folder.login]))) } : {}),
    },
    experimental_callHostRpc: ({ method, input }: { method: string; input: unknown }) => handlers[method]!(input),
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_shop", environmentId: "env_1", title: threadId, status: "idle", archivedAt: null, parentThreadId: null }),
        update: async () => ({}),
        list: async () => [],
        send: async ({ input }: { input: { text: string }[] }) => void sent.push(input[0]?.text ?? ""),
        // The Visor plugin thread, made and archived for the report's notice, is not the task's close.
        archive: async ({ threadId }: { threadId: string }) => {
          if (threadId !== WORK_PLUGIN_THREAD) {
            closed.push(threadId);
            onArchived();
          }
          return { archivedThreadIds: [threadId] };
        },
        stop: async () => ({}),
        timeline: async () => ({ rows: [], timelinePage: { olderCursor: null } }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: worktrees.shop, managed: true, isWorktree: true, defaultBranch: "main" }) },
      projects: {
        list: async () => [
          { id: "proj_shop", name: "shop", sources: [{ type: "local_path", hostId: "host_1", path: join(dir, "shop") }] },
          { id: "proj_api", name: "api", sources: [{ type: "local_path", hostId: "host_1", path: join(dir, "api") }] },
        ],
      },
    } as never,
  } as never);
  await plugin(bb);
  const task = {
    intent: "The shop shows its price list.",
    steps: [{ title: "Show the price list", owner: "claude", state: "done", proof: "Opened the page and saw the list." }],
    repos: [{ name: "api", path: worktrees.api, base: "main" }],
  };
  assert.equal((await harness.runCli(["set", TASK, JSON.stringify(task)])).exitCode, 0);

  const taskNow = async () => (await harness.callRpc("task_get", { threadId: TASK })) as Task;
  /** The session's Built report: what it did not see work makes it wait on an Accept, as SHOP-2934's QA report did. */
  const report = async (unverified: string[] = []) => {
    const result = await harness.callAgentTool(
      "visor_report_built",
      {
        ...DRAWN, outcome: "The shop shows its price list.",
        approach: ["The page reads the prices from the shop."],
        changes: [{ text: "The page lists each price." }],
        visible: false,
        doneWhen: [{ line: 1, met: true, proof: "The page listed each price.", evidence: [{ kind: "run", command: "curl -s localhost:3000/prices", output: "coffee 2.00" }] }],
        unverified,
        reviewedBy: [
          { agent: "verification-skeptic", verdict: "Holds." },
          { agent: "correctness-critic", verdict: "Holds." },
        ],
      },
      { threadId: TASK },
    );
    assert.equal(typeof result, "string", JSON.stringify(result));
    return String(await settled(harness, result, TASK));
  };
  const draft = (repo: string) => ({
    repo,
    title: `feat: show the price list in ${repo}`,
    why: "Buyers ask for the prices.",
    changes: ["The page lists each price."],
    risk: { reversible: true, undo: "A revert removes the list.", reach: "The shop's buyers." },
  });
  const propose = (repos: string[], reviewers: string[] = []) => harness.callAgentTool("visor_propose_pulls", { pulls: repos.map((repo) => ({ ...draft(repo), reviewers })) }, { threadId: TASK });
  return { worktrees, sent, closed, archived, harness, taskNow, report, propose };
}

test("a task whose repos hold no commit rests as No repo changed after the Accept, and closes, with no draft asked", async (t) => {
  const { sent, closed, archived, harness, taskNow, report, propose } = await taskInTwoRepos(t);
  await report(["The ticket comment on the live board."]);
  const reported = await taskNow();
  assert.deepEqual(reported.built?.ahead, []);
  assert.equal(reported.built?.status, "waiting");

  // The report's outcome reached the session as a notice: what follows is the Accept's.
  sent.length = 0;
  await harness.callRpc("built_decide", { threadId: TASK, version: 1, decision: "approve", drifts: [], note: null });
  const accepted = await taskNow();
  assert.deepEqual(moveOf(accepted, { working: false, pending: false }), { group: "resting", text: "No repo changed", ask: null, action: null, tab: "built", since: null, timed: null });
  // The Accept asks nothing of the session: it closes the task.
  assert.deepEqual(sent, []);
  await closing(archived);
  assert.deepEqual(closed, [TASK]);
  assert.equal(moveOf(accepted, { working: false, pending: false, archived: true }).text, "No repo changed");

  assert.match(refusal(await propose(["shop"])) ?? "", /shop: its branch holds no commit ahead of its base/);
});

test("a report with no commit that proceeds by itself closes once its session rests", async (t) => {
  const { closed, archived, harness, taskNow, report } = await taskInTwoRepos(t);
  assert.match(await report(), /No repo of this task holds a commit ahead of its base: draft nothing/);
  assert.equal((await taskNow()).built?.status, "approved");
  await harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: TASK }) } as never);
  await closing(archived);
  assert.deepEqual(closed, [TASK]);
});

test("a task with commits in one repo of two is asked to draft that one alone, and a draft of the other is refused", async (t) => {
  const { worktrees, closed, harness, taskNow, report, propose } = await taskInTwoRepos(t);
  commit(worktrees.shop!, "PRICES.md", "coffee 2.00\n");
  assert.match(await report(), /of no other, with visor_propose_pulls: shop\. /);
  const task = await taskNow();
  assert.deepEqual(task.built?.ahead, ["shop"]);
  const move = moveOf(task, { working: false, pending: false });
  assert.equal(move.text, "Ask for the PR draft");
  assert.match(move.action?.message ?? "", /: shop\. Then end your turn/);

  assert.match(refusal(await propose(["shop", "api"])) ?? "", /api: its branch holds no commit ahead of its base/);
  assert.match(refusal(await propose(["api"])) ?? "", /shop: its branch holds commits ahead of its base, so it needs a draft/);
  assert.equal(refusal(await propose(["shop"])), null);
  assert.deepEqual((await taskNow()).pulls?.body.pulls.map((each) => each.repo), ["shop"]);
  await harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id: TASK }) } as never);
  // What the idle event starts is given the two seconds the close takes alone; a close in them would fail this.
  await new Promise((resolve) => setTimeout(resolve, 2000));
  assert.deepEqual(closed, [], "a task with a draft waiting does not close");
});

test("a repo with no origin remote gets no pull request draft", async (t) => {
  const { worktrees, taskNow, report, propose } = await taskInTwoRepos(t);
  commit(worktrees.shop!, "PRICES.md", "coffee 2.00\n");
  await report();
  git(worktrees.shop!, "remote", "remove", "origin");
  assert.match(refusal(await propose(["shop"])) ?? "", /shop: it has no origin remote, so a pull request has nowhere to open/);
  assert.equal((await taskNow()).pulls, null);
});

test("a task with commits in every repo drafts each of them", async (t) => {
  const { worktrees, taskNow, report, propose } = await taskInTwoRepos(t);
  commit(worktrees.shop!, "PRICES.md", "coffee 2.00\n");
  commit(worktrees.api!, "prices.ts", "export const coffee = 2;\n");
  await report();
  assert.deepEqual((await taskNow()).built?.ahead, ["shop", "api"]);
  assert.match(refusal(await propose(["shop"])) ?? "", /api: its branch holds commits ahead of its base, so it needs a draft/);
  assert.equal(refusal(await propose(["shop", "api"])), null);
});

test("a repo whose commits cannot be read counts as ahead, so its draft is still asked", async (t) => {
  const { worktrees, taskNow, report } = await taskInTwoRepos(t);
  // With its base branch gone, api's commits cannot be counted.
  git(worktrees.api!, "branch", "-q", "-m", "main", "gone");
  await report();
  assert.deepEqual((await taskNow()).built?.ahead, ["api"]);
});

test("a draft asks the folder's reviewers beside the session's own, each once, and never the folder's own login", async (t) => {
  const { worktrees, taskNow, report, propose } = await taskInTwoRepos(t, { reviewers: ["sam-dev", "nina-dev", "Work-Login"], login: "work-login" });
  commit(worktrees.shop!, "PRICES.md", "coffee 2.00\n");
  await report();
  assert.equal(refusal(await propose(["shop"], ["omar-dev", "Nina-Dev"])), null);
  assert.deepEqual((await taskNow()).pulls?.body.pulls[0]?.reviewers, ["omar-dev", "Nina-Dev", "sam-dev"]);
});
