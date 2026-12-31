// A project that names no check: the hand-over is refused, and the refusal
// sends the session to pick and set the check itself, never to ask the user.
// bb is the SDK's fake host; its host calls run the plugin's own host on a
// real repo in a temporary folder.
import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";

import entry from "../host.js";
import plugin from "../server.js";
import { commit, git, tempDir } from "./support/repo.js";
import { BRIEF, call, DRAWN, GROUNDING, settled, workHost } from "./support/host.js";

const TASK = "thr_task";

test("a project with no check sends the session to pick and set one, and never to the user", async (t) => {
  const dir = tempDir(t, "check-");
  git(dir, "init", "-q", "-b", "main", "shop");
  const repo = join(dir, "shop");
  commit(repo, "README.md", "shop\n");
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
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: repo }) },
      projects: { list: async () => [{ id: "proj_shop", name: "shop", sources: [{ type: "local_path", hostId: "host_1", path: repo }] }] },
    } as never,
  } as never);
  await plugin(bb);
  await call(harness, "visor_begin", { title: "Show the price list" }, { threadId: TASK });
  await call(harness, "visor_ground", GROUNDING, { threadId: TASK });
  await call(harness, "visor_brief", BRIEF, { threadId: TASK });
  await call(harness, "visor_intent", { ask: "Show the price list in the shop", asStated: true }, { threadId: TASK });
  await call(harness,
    "visor_propose_plan",
    {
      intent: "The shop shows its price list.",
      steps: [{ title: "Show the price list", owner: "claude", check: "The list loads." }],
      changesData: false, renames: [], realSystems: [],
      ...DRAWN, risk: { reversible: true, undo: "A revert undoes it.", reach: "One page." },
      stakes: { approachOpen: false, wideReach: false },
    },
    { threadId: TASK },
  );
  const done = await harness.callAgentTool("visor_step", { number: 1, state: "done", proof: "Opened the page and saw the list." }, { threadId: TASK });
  assert.equal(typeof done, "string", JSON.stringify(done));

  const result = await harness.callAgentTool(
    "visor_report_built",
    {
      ...DRAWN, drafts: [], outcome: "The shop shows its price list.",
      result: [{ what: "The page", now: "It shows each price", was: "No page" }],
      approach: ["The page reads the prices from the shop."],
      changes: [{ text: "The page lists each price." }],
      tryIt: ["Open the shop."],
      visible: false,
      doneWhen: [{ line: 1, met: true, proof: "The page listed each price.", evidence: [{ kind: "run", command: "curl -s localhost:3000/prices", output: "coffee 2.00" }] }],
      checks: [{ command: "npm test", passed: true, saw: "All tests pass." }],
      reviewedBy: [{ agent: "verification-skeptic", verdict: "Holds." }],
    },
    { threadId: TASK },
  );
  assert.notEqual(typeof result, "string", "the report goes through with no check");
  const refusal = (result as { content: { text?: string }[] }).content.map((part) => part.text ?? "").join("");
  assert.match(refusal, /names no check/);
  assert.match(refusal, /yours to pick/);
  assert.match(refusal, /settings profile/);
  assert.match(refusal, /do not ask them/);
  assert.doesNotMatch(refusal, /Tell the user/);
  const task = (await harness.callRpc("task_get", { threadId: TASK })) as { built: unknown };
  assert.equal(task.built, null, "a refused report is not recorded");
});

test("a task in a worktree of another repo than its bb project runs that repo's check", async (t) => {
  const dir = tempDir(t, "check-");
  git(dir, "init", "-q", "-b", "main", "old");
  const old = join(dir, "old");
  commit(old, "README.md", "old\n");
  git(dir, "init", "-q", "-b", "main", "shop");
  const shop = join(dir, "shop");
  commit(shop, "README.md", "shop\n");
  const worktree = join(dir, "task", "shop");
  git(shop, "worktree", "add", "-q", "-b", "task", worktree);
  const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<unknown>>;
  const { bb, harness } = workHost(t, {
    settings: {
      projects: JSON.stringify({
        [old]: { landing: "main", check: "echo old-check && false" },
        [shop]: { landing: "main", check: "echo shop-check" },
      }),
    },
    experimental_callHostRpc: ({ method, input }: { method: string; input: unknown }) => {
      const handler = handlers[method];
      if (!handler) throw new Error(`no host method ${method}`);
      return handler(input);
    },
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_old", environmentId: "env_1", title: threadId }),
        update: async () => ({}),
        list: async () => [],
        send: async () => ({}),
        timeline: async () => ({ rows: [] }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: worktree, defaultBranch: "main" }) },
      projects: { list: async () => [{ id: "proj_old", name: "old", sources: [{ type: "local_path", hostId: "host_1", path: old }] }] },
    } as never,
  } as never);
  await plugin(bb);
  await call(harness, "visor_begin", { title: "Show the price list" }, { threadId: TASK });
  await call(harness, "visor_ground", GROUNDING, { threadId: TASK });
  await call(harness, "visor_brief", BRIEF, { threadId: TASK });
  await call(harness, "visor_intent", { ask: "Show the price list in the shop", asStated: true }, { threadId: TASK });
  await call(harness,
    "visor_propose_plan",
    {
      intent: "The shop shows its price list.",
      steps: [{ title: "Show the price list", owner: "claude", check: "The list loads." }],
      changesData: false, renames: [], realSystems: [],
      ...DRAWN, risk: { reversible: true, undo: "A revert undoes it.", reach: "One page." },
      stakes: { approachOpen: false, wideReach: false },
    },
    { threadId: TASK },
  );
  const done = await harness.callAgentTool("visor_step", { number: 1, state: "done", proof: "Opened the page and saw the list." }, { threadId: TASK });
  assert.equal(typeof done, "string", JSON.stringify(done));

  const result = await harness.callAgentTool(
    "visor_report_built",
    {
      ...DRAWN, drafts: [], outcome: "The shop shows its price list.",
      result: [{ what: "The page", now: "It shows each price", was: "No page" }],
      approach: ["The page reads the prices from the shop."],
      changes: [{ text: "The page lists each price." }],
      tryIt: ["Open the shop."],
      visible: false,
      doneWhen: [{ line: 1, met: true, proof: "The page listed each price.", evidence: [{ kind: "run", command: "curl -s localhost:3000/prices", output: "coffee 2.00" }] }],
      reviewedBy: [{ agent: "verification-skeptic", verdict: "Holds." }],
    },
    { threadId: TASK },
  );
  assert.equal(typeof result, "string", JSON.stringify(result));
  await settled(harness, result, TASK);
  const task = (await harness.callRpc("task_get", { threadId: TASK })) as { built: { ran: { repo: string; command: string; exit: number; output: string }[] } };
  assert.deepEqual(
    task.built.ran.map(({ repo, command, exit }) => ({ repo, command, exit })),
    [{ repo: "shop", command: "echo shop-check", exit: 0 }],
  );
  assert.match(task.built.ran[0]!.output, /shop-check/);
});

test("a report runs the project's quick check at every tier", async (t) => {
  const reportOn = async (named: boolean) => {
    const dir = tempDir(t, "check-");
    git(dir, "init", "-q", "-b", "main", "shop");
    const repo = join(dir, "shop");
    commit(repo, "README.md", "shop\n");
    const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<unknown>>;
    const { bb, harness } = workHost(t, {
      settings: { projects: JSON.stringify({ [repo]: { landing: "main", check: "echo whole-check", quickCheck: "echo quick-check" } }) },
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
        environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: repo, defaultBranch: "main" }) },
        projects: { list: async () => [{ id: "proj_shop", name: "shop", sources: [{ type: "local_path", hostId: "host_1", path: repo }] }] },
      } as never,
    } as never);
    await plugin(bb);
    await call(harness, "visor_begin", { title: "Show the price list" }, { threadId: TASK });
    await call(harness, "visor_ground", GROUNDING, { threadId: TASK });
    await call(harness, "visor_brief", BRIEF, { threadId: TASK });
    await call(harness, "visor_intent", { ask: "Show the price list in the shop", asStated: true }, { threadId: TASK });
    await call(
      harness,
      "visor_propose_plan",
      {
        intent: "The shop shows its price list.",
        steps: [{ title: "Show the price list", owner: "claude", check: "The list loads." }],
        changesData: false,
        renames: [], realSystems: [],
        ...DRAWN, risk: { reversible: true, undo: "A revert undoes it.", reach: "One page." },
        stakes: { approachOpen: false, wideReach: false, named },
      },
      { threadId: TASK },
    );
    await call(harness, "visor_step", { number: 1, state: "done", proof: "Opened the page and saw the list." }, { threadId: TASK });
    const taken = await call(
      harness,
      "visor_report_built",
      {
        ...DRAWN, drafts: [], outcome: "The shop shows its price list.",
        result: [{ what: "The page", now: "It shows each price", was: "No page" }],
        approach: ["The page reads the prices from the shop."],
        changes: [{ text: "The page lists each price." }],
        tryIt: ["Open the shop."],
        visible: false,
        doneWhen: [{ line: 1, met: true, proof: "The page listed each price.", evidence: [{ kind: "run", command: "curl -s localhost:3000/prices", output: "coffee 2.00" }] }],
        reviewedBy: [{ agent: "verification-skeptic", verdict: "Holds." }],
      },
      { threadId: TASK },
    );
    await settled(harness, taken, TASK);
    const task = (await harness.callRpc("task_get", { threadId: TASK })) as { tier: { level: string }; built: { ran: { command: string }[] } };
    return [task.tier.level, task.built.ran.map((each) => each.command)];
  };
  assert.deepEqual(await reportOn(true), ["quick", ["echo quick-check"]]);
  assert.deepEqual(await reportOn(false), ["light", ["echo quick-check"]]);
});
