// An ask for a new repo: the chief's start makes the folder a repo with one empty commit, adds it to bb as a
// project, and starts a change task on a worktree of it. The host's createRepo runs for real, on a temp folder.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { repoHandlers } from "../host/repos.js";
import plugin from "../server.js";
import { call, refusal, workHost } from "./support/host.js";
import { git, tempDir } from "./support/repo.js";

const CHIEF = "thr_chief";
const ASK = "The oven timer deserves a home of its own, open one on GitHub";
const LOGIN = "marie-dev";

const createRepo = repoHandlers.createRepo as unknown as (input: unknown) => Promise<unknown>;

async function host(t: TestContext, home: string) {
  const spawned: { projectId?: string; environment: unknown }[] = [];
  const created: unknown[] = [];
  const projects: { id: string; name: string; sources: { type: string; hostId: string; path: string; isDefault: boolean }[] }[] = [
    { id: "proj_setup", name: "setup", sources: [{ type: "local_path", hostId: "host_1", path: join(home, "setup"), isDefault: true }] },
  ];
  const { bb, harness } = workHost(t, {
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, projectId: "proj_new", parentThreadId: CHIEF, status: "idle", archivedAt: null }),
        timeline: async () => ({ rows: [{ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text: ASK, createdAt: 1 }], timelinePage: { olderCursor: null } }),
        list: async () => [],
        update: async () => ({}),
        spawn: async (args: { projectId?: string; environment: unknown }) => (spawned.push(args), { id: `thr_new${spawned.length}` }),
        send: async () => ({}),
      },
      projects: {
        list: async () => projects,
        create: async (args: { name: string; source: { type: string; hostId: string; path: string } }) => {
          created.push(args);
          const project = { id: "proj_new", name: args.name, sources: [{ ...args.source, isDefault: true }] };
          projects.push(project);
          return project;
        },
      },
    } as never,
    settings: { ghLogins: JSON.stringify({ [home]: LOGIN }) },
    experimental_callHostRpc: (rpc: { method: string; input: unknown }) => {
      if (rpc.method === "createRepo") return createRepo(rpc.input);
      throw new Error(`no stub for ${rpc.method}`);
    },
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await plugin(bb);
  return { harness, spawned, created };
}

const start = (newRepo: object, more: object = {}) => ({ goal: { fit: "none" }, title: "Start a task", ask: ASK, kind: "change", quote: ASK, newRepo, ...more });

test("a new repo with github starts a change task on a worktree of a fresh repo whose origin names the folder's login", async (t) => {
  const home = tempDir(t, "newrepo-");
  const path = join(home, "oven-timer");
  const { harness, spawned, created } = await host(t, home);
  assert.match(await call(harness, "visor_chief_start", start({ path, github: true }), { threadId: CHIEF }), /Started a change task on thread thr_new1/);
  assert.equal(git(path, "rev-parse", "--abbrev-ref", "HEAD"), "main");
  assert.equal(git(path, "rev-list", "--count", "HEAD"), "1");
  assert.equal(git(path, "ls-tree", "HEAD"), "");
  assert.equal(git(path, "remote", "get-url", "origin"), `https://${LOGIN}@github.com/${LOGIN}/oven-timer.git`);
  assert.deepEqual(created, [{ name: "oven-timer", source: { type: "local_path", hostId: "host_1", path } }]);
  assert.equal(spawned[0]?.projectId, "proj_new");
  assert.deepEqual(spawned[0]?.environment, { type: "host", hostId: "host_1", workspace: { type: "managed-worktree", baseBranch: { kind: "default" } } });
});

test("a new repo with no github ask has no origin, and an empty folder that exists takes it", async (t) => {
  const home = tempDir(t, "newrepo-");
  const path = join(home, "notes");
  mkdirSync(path);
  const { harness } = await host(t, home);
  assert.match(await call(harness, "visor_chief_start", start({ path }), { threadId: CHIEF }), /Started a change task/);
  assert.equal(git(path, "remote"), "");
  assert.equal(git(path, "rev-list", "--count", "HEAD"), "1");
});

test("a new repo is refused for a folder with files, a folder inside a repo, a project at the folder, or a task that is not a change", async (t) => {
  const home = tempDir(t, "newrepo-");
  const { harness, spawned, created } = await host(t, home);
  const full = join(home, "full");
  mkdirSync(full);
  writeFileSync(join(full, "timer.txt"), "");
  assert.match(await refusal(harness, "visor_chief_start", start({ path: full }), { threadId: CHIEF }), /holds files/);
  const outer = join(home, "outer");
  mkdirSync(outer);
  git(outer, "init", "--quiet");
  assert.match(await refusal(harness, "visor_chief_start", start({ path: join(outer, "inner") }), { threadId: CHIEF }), /inside the repo at/);
  assert.match(await refusal(harness, "visor_chief_start", start({ path: join(home, "setup") }), { threadId: CHIEF }), /The bb project setup is at/);
  const fresh = join(home, "fresh");
  assert.match(await refusal(harness, "visor_chief_start", start({ path: fresh }, { kind: "mechanic" }), { threadId: CHIEF }), /newRepo starts only a change task/);
  assert.match(await refusal(harness, "visor_chief_start", start({ path: fresh }, { project: "setup" }), { threadId: CHIEF }), /leave project out/);
  for (const odd of [`${home}/new/..`, `${fresh}/`, `${home}/./x`]) {
    await assert.rejects(harness.callAgentTool("visor_chief_start", start({ path: odd }), { threadId: CHIEF }), /no \. or \.\./, odd);
  }
  assert.match(await refusal(harness, "visor_chief_start", start({ path: fresh }, { quote: null }), { threadId: CHIEF }), /only on the user's quoted ask/);
  assert.deepEqual([spawned.length, created.length], [0, 0]);
});

test("a new repo with github is refused where no GitHub login is set for the folder", async (t) => {
  const home = tempDir(t, "newrepo-");
  const { harness, created } = await host(t, join(home, "elsewhere"));
  assert.match(await refusal(harness, "visor_chief_start", start({ path: join(home, "tool"), github: true }), { threadId: CHIEF }), /No GitHub login is set/);
  assert.deepEqual(created, []);
});
