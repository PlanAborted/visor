// What a task's session and its helper agents receive, as the Build tab lists it: what Claude
// Code loads for a folder (read from real files under a temporary home), what the plugin hands,
// the run-task skill's stage files and the agents of the task's tier. bb is the SDK's fake host.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { stageFiles, taskSources } from "../domains/context/index.js";
import entry from "../host.js";
import { importedPaths } from "../host/context.js";
import plugin from "../server.js";
import { BRIEF, DRAWN, GROUNDING, call, workHost } from "./support/host.js";
import { git, tempDir } from "./support/repo.js";

const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<unknown>>;
type Found = { start: string[]; later: { path: string; when: string }[]; agents: string; home: string };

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

async function sourcesWith(home: string, folder: string): Promise<Found> {
  const saved = process.env.HOME;
  process.env.HOME = home;
  try {
    return (await handlers.sources!({ folder })) as Found;
  } finally {
    process.env.HOME = saved;
  }
}

test("an import is an @path outside code that resolves from the file's folder or the home folder", () => {
  const paths = importedPaths("@~/.claude/ENGINEERING.md\nSee @docs/how.md, not `@Claude` or a@b.c.\n```\n@inside/code.md\n```\n", "/w/CLAUDE.md");
  assert.ok(paths[0]?.endsWith("/.claude/ENGINEERING.md"));
  assert.deepEqual(paths.slice(1), ["/w/docs/how.md"]);
});

test("Claude Code's files for a folder: the user's first, then the top folder down, each with its imports, and AGENTS.md beside CLAUDE.md", async (t) => {
  const { home, workspace, repo } = machine(t, "claude-md-and-agents-md");
  const found = await sourcesWith(home, repo);
  assert.deepEqual(found.start, [
    join(home, ".claude", "CLAUDE.md"),
    join(home, ".claude", "ENGINEERING.md"),
    join(home, ".claude", "rules", "papercuts.md"),
    join(workspace, "CLAUDE.md"),
    join(workspace, "CONTEXT.md"),
    join(repo, "CLAUDE.md"),
    join(repo, "docs", "how.md"),
    join(repo, "AGENTS.md"),
  ]);
  assert.deepEqual(found.later, [
    { path: join(home, ".claude", "rules", "migrations.md"), when: "when it reads a file matching src/migrations/**/*.ts" },
    { path: join(home, ".claude", "rules", "views.md"), when: "when it reads a file matching src/views/**, src/pages/**" },
    { path: join(repo, "apps", "admin", "AGENTS.md"), when: "when it reads a file under apps/admin/" },
    { path: join(repo, "apps", "api", ".claude", "rules", "grants.md"), when: "when it reads a file under apps/api/" },
    { path: join(repo, "apps", "web", "AGENTS.md"), when: "when it reads a file under apps/web/" },
    { path: join(repo, "apps", "web", "CLAUDE.md"), when: "when it reads a file under apps/web/" },
  ]);
  assert.equal(found.agents, join(home, ".claude", "agents"));
  assert.equal(found.home, home);
});

test("by Claude Code's default, AGENTS.md loads only where no CLAUDE.md sits in the folder or above, and claude-md loads none", async (t) => {
  const { home, repo } = machine(t, null);
  const found = await sourcesWith(home, repo);
  assert.ok(!found.start.includes(join(repo, "AGENTS.md")));
  // A part's AGENTS.md loads only when the part holds no CLAUDE.md of its own, whatever sits above it.
  assert.deepEqual(found.later.filter((each) => each.path.endsWith("AGENTS.md")).map((each) => each.path), [join(repo, "apps", "admin", "AGENTS.md")]);
  const bare = join(dirname(home), "bare");
  write(join(bare, "AGENTS.md"), "# Only agents\n");
  assert.ok((await sourcesWith(home, bare)).start.includes(join(bare, "AGENTS.md")));
  write(join(home, ".claude", "settings.json"), JSON.stringify({ pluginConfigs: { "cc-plugin-agents-md@builtin": { options: { instructionFiles: "claude-md" } } } }));
  const none = await sourcesWith(home, repo);
  assert.ok(![...none.start, ...none.later.map((each) => each.path)].some((path) => path.endsWith("AGENTS.md")));
});

test("a folder that is not a git repo lists no file deeper, and its own files still load", async (t) => {
  const { home, workspace } = machine(t, "claude-md-and-agents-md");
  const found = await sourcesWith(home, workspace);
  assert.ok(found.start.includes(join(workspace, "CLAUDE.md")));
  assert.deepEqual(found.later.map((each) => each.path), [join(home, ".claude", "rules", "migrations.md"), join(home, ".claude", "rules", "views.md")]);
});

const FOUND = { start: ["/h/.claude/CLAUDE.md"], later: [], skills: "/p/skills/run-task", agents: "/h/.claude/agents", home: "/h" };
const RECORD = { path: "/r/docs/adr/0001-thin.md", when: "when your work touches what it decides (1. Keep handlers thin)" };
const sources = (kind: "change" | "answer", level: "light" | "medium" | "heavy" | null, visible: boolean | null, work = false) =>
  taskSources({ hostId: "host_1", kind, level, visible, work, found: FOUND, handed: ["/h/.claude/STANDARDS.md"], records: [RECORD] });

test("each tier's helper agents, with what each reads beyond the session's start files", () => {
  const agents = (s: ReturnType<typeof sources>) => s.agents.map((agent) => [agent.name, agent.when]);
  assert.deepEqual(agents(sources("change", "light", null)), [
    ["verification-skeptic", "when it reviews its diff"],
    ["correctness-critic", "when the change shows on a screen"],
  ]);
  assert.deepEqual(agents(sources("change", "light", false)), [["verification-skeptic", "when it reviews its diff"]]);
  assert.deepEqual(agents(sources("change", "light", null, true)), [
    ["verification-skeptic", "when it reviews its diff"],
    ["correctness-critic", "when it reviews its diff"],
  ]);
  assert.deepEqual(agents(sources("change", "light", true)), [
    ["verification-skeptic", "when it reviews its diff"],
    ["correctness-critic", "when it reviews its diff"],
  ]);
  assert.deepEqual(agents(sources("change", "medium", null)), [
    ["verification-skeptic", "when it reviews its diff"],
    ["correctness-critic", "when it reviews its diff"],
  ]);
  assert.deepEqual(agents(sources("change", "heavy", false)), [
    ["verification-skeptic", "when it reviews its diff"],
    ["correctness-critic", "when it reviews its diff"],
    ["security-reviewer", "when it reviews its diff"],
    ["doubt-pass", "when it doubts the plan"],
  ]);
  assert.deepEqual(agents(sources("answer", "light", null)), []);
  assert.deepEqual(agents(sources("answer", "heavy", null)), [["doubt-pass", "when it doubts the plan"]]);
  const critic = sources("change", "medium", null).agents.find((agent) => agent.name === "correctness-critic");
  assert.deepEqual(critic?.reads.map((read) => [read.path, read.how]), [
    ["/h/.claude/agents/correctness-critic.md", "agent"],
    ["/h/.claude/STANDARDS.md", "pointer"],
    ["/r/docs/adr/0001-thin.md", "pointer"],
  ]);
  const skeptic = sources("change", "medium", null).agents.find((agent) => agent.name === "verification-skeptic");
  assert.deepEqual(skeptic?.reads.map((read) => read.path), ["/h/.claude/agents/verification-skeptic.md"]);
});

test("the session's sources in order: Claude Code's, the plugin's whole and pointed files, then the run-task skill's stage files", () => {
  const session = sources("change", "light", null).session.map((source) => [source.path, source.how]);
  assert.deepEqual(session, [
    ["/h/.claude/CLAUDE.md", "start"],
    ["/h/.claude/STANDARDS.md", "handed"],
    ["/r/docs/adr/0001-thin.md", "pointer"],
    ["/p/skills/run-task/SKILL.md", "skill"],
    ["/p/skills/run-task/stages/ground.md", "skill"],
    ["/p/skills/run-task/stages/intent.md", "skill"],
    ["/p/skills/run-task/stages/build.md", "skill"],
    ["/p/skills/run-task/stages/handover.md", "skill"],
    ["/p/skills/run-task/stages/land.md", "skill"],
  ]);
  const files = (kind: "change" | "answer" | "mechanic", level: "quick" | "light" | "medium" | "heavy" | null) => stageFiles(kind, level).map((stage) => stage.file).join(" ");
  const change = "stages/build.md stages/handover.md stages/land.md";
  assert.equal(files("change", "light"), `SKILL.md stages/ground.md stages/intent.md ${change}`);
  for (const level of ["medium", "heavy", null] as const) assert.equal(files("change", level), `SKILL.md stages/ground.md stages/intent.md stages/plan.md ${change}`);
  assert.equal(files("answer", "light"), "SKILL.md stages/ground.md stages/intent.md stages/answer.md");
  for (const level of ["medium", "heavy", null] as const) assert.equal(files("answer", level), "SKILL.md stages/ground.md stages/intent.md stages/plan.md stages/answer.md");
  // A mechanic task reads the skill and its own stage alone: it has no intent, plan or hand-over.
  assert.equal(files("mechanic", null), "SKILL.md stages/mechanic.md");
  // A quick change reads the skill and its own stage, which holds its build, review and hand-over.
  assert.equal(files("change", "quick"), "SKILL.md stages/quick.md");
  for (const stage of stageFiles("change", "heavy").concat(stageFiles("answer", "heavy"), stageFiles("mechanic", null), stageFiles("change", "quick"))) assert.ok(existsSync(join("skills", "run-task", stage.file)), `${stage.file} is not a file of the run-task skill`);
});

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

test("the Build tab's list: STANDARDS.md handed whole, and every file it names exists on the machine, so each opens", async (t) => {
  const { home, repo } = machineWithStandards(t);
  const { harness } = await pluginOn(t, home, repo);
  await call(harness, "visor_begin", { title: "Show the price list", kind: "change" }, { threadId: "thr_task" });
  const listed = (await harness.callRpc("task_sources", { threadId: "thr_task" })) as ReturnType<typeof sources>;
  assert.equal(listed.hostId, "host_1");
  assert.ok(listed.session.some((source) => source.path === join(home, ".claude", "STANDARDS.md") && source.how === "handed"));
  assert.ok(listed.session.some((source) => source.path === join(repo, "docs", "adr", "0001-thin.md") && source.how === "pointer"));
  assert.ok(listed.session.some((source) => source.path === join(repo, "AGENTS.md") && source.how === "start"));
  assert.ok(listed.session.some((source) => source.path === join(process.cwd(), "skills", "run-task", "stages", "build.md") && source.how === "skill"));
  const paths = [...listed.session, ...listed.agents.flatMap((agent) => agent.reads)].map((source) => source.path);
  for (const path of paths) assert.ok(existsSync(path), `${path} does not exist`);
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

test("the list is refused for a thread with no task, and for a plugin bb did not install from a folder", async (t) => {
  const { home, repo } = machineWithStandards(t);
  const { harness } = await pluginOn(t, home, repo, "git:https://example.com/work.git");
  await assert.rejects(harness.callRpc("task_sources", { threadId: "thr_none" }), /carries no task/);
  await call(harness, "visor_begin", { title: "Show the price list", kind: "change" }, { threadId: "thr_task" });
  await assert.rejects(harness.callRpc("task_sources", { threadId: "thr_task" }), /not a folder/);
});
