// A plan that renames what a user or an agent sees names, in one step, every
// file that holds the old name. bb is the SDK's fake host; its host calls run
// the plugin's own host on a real repo in a temporary folder.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

import entry from "../host.js";
import plugin from "../server.js";
import { commit, git, tempDir } from "./support/repo.js";
import { briefed, call, DRAWN, refusal, workHost } from "./support/host.js";
import { sweepRefusal } from "../read/plan.js";

// A top-level folder named like the base branch: git must read the branch as a revision, never as a path.
const HITS = ["README.md", "app/TaskTab.tsx", "docs/guide.md", "main/notes.md"];

async function shop(t: TestContext, defaultBranch = "main") {
  const dir = tempDir(t, "sweep-");
  git(dir, "init", "-q", "-b", "main", "shop");
  const repo = join(dir, "shop");
  mkdirSync(join(repo, "app"));
  mkdirSync(join(repo, "docs"));
  mkdirSync(join(repo, "main"));
  commit(repo, "README.md", "Open the Task pane.\n");
  commit(repo, "app/TaskTab.tsx", "export const label = 'task pane';\n");
  commit(repo, "docs/guide.md", "The TASK PANE lists the steps.\n");
  commit(repo, "main/notes.md", "Rename the task pane.\n");
  commit(repo, "app/PlanTab.tsx", "export const label = 'Plan';\n");
  const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<unknown>>;
  const { bb, harness } = workHost(t, {
    experimental_callHostRpc: ({ method, input }: { method: string; input: unknown }) => {
      const handler = handlers[method];
      if (!handler) throw new Error(`no host method ${method}`);
      return handler(input);
    },
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_shop", environmentId: "env_1", title: threadId }),
        update: async () => ({}),
        list: async () => [],
        send: async () => ({}),
        timeline: async () => ({ rows: [] }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: repo, defaultBranch }) },
      projects: { list: async () => [{ id: "proj_shop", name: "shop", sources: [{ type: "local_path", hostId: "host_1", path: repo }] }] },
    } as never,
  } as never);
  await plugin(bb);
  return { harness, dir };
}

async function ready(harness: Awaited<ReturnType<typeof shop>>["harness"], threadId: string) {
  await briefed(harness, threadId, "Rename Task pane");
  await call(harness, "visor_intent", { ask: "Rename the Task pane to Intent", asStated: true }, { threadId });
}

const plan = (steps: { title: string; files?: string[] }[], renames: unknown[]) => ({
  intent: "The pane reads Intent everywhere.",
  steps: steps.map((step) => ({ owner: "claude", check: "No file says Task pane.", ...step })),
  changesData: false,
  renames,
  realSystems: [],
  ...DRAWN, risk: { reversible: true, undo: "A revert undoes it.", reach: "The shop repo only." },
  stakes: { approachOpen: false, wideReach: false },
});

test("a rename plan is refused until one step names every file that holds the old name", async (t) => {
  const { harness } = await shop(t);
  await ready(harness, "thr_a");
  const rename = [{ name: "Task pane" }];

  const none = await refusal(harness, "visor_propose_plan", plan([{ title: "Rename the pane" }], rename), { threadId: "thr_a" });
  assert.match(none, /"Task pane" is in 4 files, and no one step names them all/);
  for (const file of HITS) assert.match(none, new RegExp(file.replace(".", "\\.")));
  assert.doesNotMatch(none, /PlanTab/);

  const spread = await refusal(
    harness,
    "visor_propose_plan",
    plan([{ title: "Rename the code", files: ["app/TaskTab.tsx"] }, { title: "Rename the docs", files: ["README.md", "docs/guide.md", "main/notes.md"] }], rename),
    { threadId: "thr_a" },
  );
  assert.match(spread, /Missing from step "Rename the docs": app\/TaskTab\.tsx\./);

  const unknown = await refusal(harness, "visor_propose_plan", plan([{ title: "Rename the pane", files: HITS }], [{ name: "Ticket pane" }]), { threadId: "thr_a" });
  assert.match(unknown, /No file in the task's repos holds "Ticket pane"/);

  await call(harness, "visor_propose_plan", plan([{ title: "Rename the pane", files: HITS }, { title: "Try it" }], rename), { threadId: "thr_a" });
});

test("a file the plan keeps in left, by its path or its folder, needs no step", async (t) => {
  const { harness } = await shop(t);
  await ready(harness, "thr_b");
  const kept = [{ name: "Task pane", left: [{ path: "docs/", why: "The guide describes the old release." }, { path: "README.md", why: "The readme names the old release." }] }];
  await call(harness, "visor_propose_plan", plan([{ title: "Rename the pane", files: ["app/TaskTab.tsx", "main/notes.md"] }], kept), { threadId: "thr_b" });
});

test("a linked repo's hits start with its name", async (t) => {
  const { harness, dir } = await shop(t);
  git(dir, "init", "-q", "-b", "main", "api");
  const api = join(dir, "api");
  commit(api, "routes.ts", "// the task pane reads this route\n");
  await ready(harness, "thr_c");
  const linked = await harness.runCli(["link", "thr_c", "api", api, "main"]);
  assert.equal(linked.exitCode, 0, JSON.stringify(linked));
  const rename = [{ name: "Task pane" }];
  const missing = await refusal(harness, "visor_propose_plan", plan([{ title: "Rename the pane", files: HITS }], rename), { threadId: "thr_c" });
  assert.match(missing, /Missing from step "Rename the pane": api\/routes\.ts\./);
});

test("a repo whose base branch cannot be read refuses a rename plan", async (t) => {
  const { harness } = await shop(t, "trunk");
  await ready(harness, "thr_d");
  const unread = await refusal(harness, "visor_propose_plan", plan([{ title: "Rename the pane", files: HITS }], [{ name: "Task pane" }]), { threadId: "thr_d" });
  assert.match(unread, /were not searched/);
});

test("once the work landed, a name the plan in force swept may hold no file", () => {
  const swept = { renames: [{ name: "Task pane", left: [] }], steps: [{ ...planned, files: [] }] };
  assert.match(sweepRefusal(swept, [{ name: "Task pane", files: [] }]) ?? "", /No file in the task's repos holds "Task pane"/);
  assert.equal(sweepRefusal(swept, [{ name: "Task pane", files: [] }], ["Task pane"]), null);
  assert.match(sweepRefusal(swept, [{ name: "Task pane", files: ["README.md"] }], ["Task pane"]) ?? "", /is in 1 file, and/);
});

const planned = { title: "Rename the pane", owner: "claude" as const, inPerson: null, repo: null, check: null, serves: [], afterLanding: false, oneWay: false, ends: null };
