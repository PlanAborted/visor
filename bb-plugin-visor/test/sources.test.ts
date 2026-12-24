// The standing context a task's session is handed at its start, read from real files under a temporary home, and what is
// refused until it holds it. bb is the SDK's fake host.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import entry from "../host.js";
import plugin from "../server.js";
import { BRIEF, DRAWN, GROUNDING, call, workHost } from "./support/host.js";
import { git, tempDir } from "./support/repo.js";

const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<unknown>>;

function write(path: string, text: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

/** A home with the user's files, and a git repo two folders under a workspace that has its own CLAUDE.md. */
function machine(t: TestContext, agentsMode: string | null) {
  const root = tempDir(t, "sources-");
  const home = join(root, "home");
  write(join(home, ".claude", "CLAUDE.md"), "# Me\n\n@~/.claude/ENGINEERING.md\n\nTagged `@Claude` and a@b.c are no imports.\n");
  write(join(home, ".claude", "ENGINEERING.md"), "# Principles\n");
  write(join(home, ".claude", "rules", "papercuts.md"), "# Log\n");
  write(join(home, ".claude", "rules", "migrations.md"), "---\npaths:\n  - 'src/migrations/**/*.ts'\n---\n# Migrations\n");
  write(join(home, ".claude", "rules", "views.md"), "---\npaths: src/views/**, src/pages/**\n---\n# Views\n");
  if (agentsMode) write(join(home, ".claude", "settings.json"), JSON.stringify({ pluginConfigs: { "cc-plugin-agents-md@builtin": { options: { instructionFiles: agentsMode } } } }));
  const workspace = join(root, "work");
  write(join(workspace, "CLAUDE.md"), "# Workspace\n\n@CONTEXT.md\n");
  write(join(workspace, "CONTEXT.md"), "# Words\n");
  const repo = join(workspace, "shop");
  write(join(repo, "CLAUDE.md"), "# Shop\n\nSee @docs/how.md for more.\n");
  write(join(repo, "docs", "how.md"), "# How\n");
  write(join(repo, "AGENTS.md"), "# Agent rules\n");
  write(join(repo, "apps", "web", "CLAUDE.md"), "# Web\n");
  write(join(repo, "apps", "web", "AGENTS.md"), "@CLAUDE.md\n");
  write(join(repo, "apps", "admin", "AGENTS.md"), "# Admin agents\n");
  write(join(repo, "apps", "api", ".claude", "rules", "grants.md"), "---\npaths:\n  - 'src/**'\n---\n# Grants\n");
  write(join(repo, "docs", "adr", "0001-thin.md"), "# 1. Keep handlers thin\n");
  git(repo, "init", "-q", "-b", "main");
  git(repo, "add", ".");
  git(repo, "commit", "-qm", "start");
  return { home, workspace, repo };
}

/** The plugin on a fake bb whose host calls run the real host with the given home, installed from the given source. */
/**
 * HOME is one variable of the process: the host calls of every plugin this file loads run one at a time, so a call
 * that ends never restores it under one that still runs. The plugin's own calls (the ranks on a task's write) run
 * beside a test's, and a plugin of an earlier test can still call once that test ended.
 */
let hostQueue: Promise<unknown> = Promise.resolve();

async function pluginOn(t: TestContext, home: string, repo: string, source = `path:${process.cwd()}`) {
  const { bb, harness } = workHost(t, {
    settings: { contextFiles: JSON.stringify({ change: [join(home, ".claude", "STANDARDS.md")] }) },
    experimental_callHostRpc: ({ method, input }: { method: string; input: unknown }) => {
      const handler = handlers[method];
      if (!handler) throw new Error(`no host method ${method}`);
      const answer = hostQueue.then(async () => {
        const saved = process.env.HOME;
        process.env.HOME = home;
        try {
          return await handler(input);
        } finally {
          process.env.HOME = saved;
        }
      });
      hostQueue = answer.catch(() => undefined);
      return answer;
    },
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, projectId: "proj_shop", environmentId: "env_1", title: threadId, parentThreadId: null }),
        update: async () => ({}),
        list: async () => [],
        send: async () => ({}),
        timeline: async () => ({ rows: [] }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: repo }) },
      projects: { list: async () => [{ id: "proj_shop", name: "shop", sources: [{ type: "local_path", hostId: "host_1", path: repo }] }] },
      // npm test runs in the plugin's folder, the folder bb installs it from.
      plugins: { getSource: async () => ({ requested: source, resolved: source }) },
    } as never,
  } as never);
  await plugin(bb);
  return { bb, harness };
}

function machineWithStandards(t: TestContext) {
  const made = machine(t, "claude-md-and-agents-md");
  for (const name of ["correctness-critic", "verification-skeptic"]) write(join(made.home, ".claude", "agents", `${name}.md`), `# ${name}\n`);
  write(join(made.home, ".claude", "STANDARDS.md"), "# Standards\n");
  return made;
}

test("a change task's visor_begin hands STANDARDS.md whole, and its steps are refused until the session holds it", async (t) => {
  const { home, repo } = machineWithStandards(t);
  const standards = join(home, ".claude", "STANDARDS.md");
  const { bb, harness } = await pluginOn(t, home, repo);
  const begun = String(await harness.callAgentTool("visor_begin", { title: "Show the price list", kind: "change" }, { threadId: "thr_task" }));
  assert.ok(begun.includes(`===== ${standards} =====\n# Standards`), begun);
  await call(harness, "visor_ground", GROUNDING, { threadId: "thr_task" });
  await call(harness, "visor_brief", BRIEF, { threadId: "thr_task" });
  await call(harness, "visor_intent", { ask: "Show the price list", asStated: true }, { threadId: "thr_task" });
  // A reset clears what the session holds: the plugin forgets that it handed the files.
  await bb.storage.kv.delete("context:thr_task");
  const steps = { intent: "The shop shows its prices.", steps: [{ title: "Show the prices", owner: "claude", check: "They show." }], changesData: false, renames: [], realSystems: [], ...DRAWN, risk: { reversible: true, undo: "A revert undoes it.", reach: "One page." }, stakes: { approachOpen: false, wideReach: false } };
  assert.match(JSON.stringify(await harness.callAgentTool("visor_propose_plan", steps, { threadId: "thr_task" })), /Call visor_context first/);
  assert.ok(String(await harness.callAgentTool("visor_context", {}, { threadId: "thr_task" })).includes(`===== ${standards} =====`));
  assert.match(String(await harness.callAgentTool("visor_propose_plan", steps, { threadId: "thr_task" })), /Plan v1 \(light\) proceeds/);
});

test("a context visor_begin could not read is said in its answer, and the steps stay refused until the session holds it", async (t) => {
  const { home, repo } = machineWithStandards(t);
  const records = join(repo, "docs", "adr");
  chmodSync(records, 0o000);
  try {
    const { harness } = await pluginOn(t, home, repo);
    assert.match(String(await harness.callAgentTool("visor_begin", { title: "Show the price list", kind: "change" }, { threadId: "thr_task" })), /standing context could not be read/);
    await call(harness, "visor_ground", GROUNDING, { threadId: "thr_task" });
    await call(harness, "visor_brief", BRIEF, { threadId: "thr_task" });
    await call(harness, "visor_intent", { ask: "Show the price list", asStated: true }, { threadId: "thr_task" });
    const steps = { intent: "The shop shows its prices.", steps: [{ title: "Show the prices", owner: "claude", check: "They show." }], changesData: false, renames: [], realSystems: [], ...DRAWN, risk: { reversible: true, undo: "A revert undoes it.", reach: "One page." }, stakes: { approachOpen: false, wideReach: false } };
    assert.match(JSON.stringify(await harness.callAgentTool("visor_propose_plan", steps, { threadId: "thr_task" })), /Call visor_context first/);
  } finally {
    chmodSync(records, 0o755);
  }
});

