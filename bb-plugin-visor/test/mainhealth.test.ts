// Main's health on real repos: the main check runs on main's head and, while main fails, on each open task's last
// commit, in a scratch worktree the host removes after; the main checkout stays as it was. The task that fixes main
// ranks above the others in its repo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { taskSchema } from "../model/index.js";
import entry from "../host.js";
import plugin from "../server.js";
import { commit, fixture, git } from "./support/repo.js";
import { listing, workHost } from "./support/host.js";

const CHIEF = "thr_chief";
const FIX = "thr_fix";
const OTHER = "thr_other";
/** A task that branched before main broke: its own commit passes, but its landing would not fix main. */
const OLD = "thr_old";
/** An answer task: it reads a worktree of its own and commits nothing, so it never fixes main. */
const READ = "thr_read";
/** A swarm's part: its commit passes, but it lands on the swarm's branch, so it fixes no main. */
const PART = "thr_part";
/** A check that writes a file, prints the state, and passes only when the state is green. */
const MAIN_CHECK = 'touch written.txt; echo "state is $(cat state)"; test "$(cat state)" = green';

/** The main checkout of shop: green, then a commit that breaks it, on a branch "before" kept at the green one. */
const shop = fixture("mainhealth-", (dir) => {
  git(dir, "init", "-q", "-b", "main", "shop");
  commit(join(dir, "shop"), "state", "green\n");
  git(join(dir, "shop"), "branch", "before");
  commit(join(dir, "shop"), "state", "red\n");
});

test("a red main shows its failing lines, names the task whose commit passes, ranks it first, and leaves the main checkout clean", async (t) => {
  const dir = shop(t);
  const checkout = join(dir, "shop");
  const worktrees = { [FIX]: join(dir, "fix"), [OTHER]: join(dir, "other"), [OLD]: join(dir, "old"), [READ]: join(dir, "read"), [PART]: join(dir, "part") };
  git(checkout, "worktree", "add", "-q", "-b", "fix", worktrees[FIX]);
  git(checkout, "worktree", "add", "-q", "-b", "other", worktrees[OTHER]);
  git(checkout, "worktree", "add", "-q", "-b", "old", worktrees[OLD], "before");
  git(checkout, "worktree", "add", "-q", "-b", "read", worktrees[READ]);
  git(checkout, "worktree", "add", "-q", "-b", "part", worktrees[PART]);
  commit(worktrees[FIX], "state", "green\n");
  commit(worktrees[PART], "state", "green\n");
  commit(worktrees[OTHER], "notes.md", "a note\n");
  commit(worktrees[OLD], "older.md", "an older note\n");
  const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<unknown>>;
  /** Each main check the host ran: the commit it checked. */
  const ran: string[] = [];
  const { bb, harness } = workHost(t, {
    settings: { projects: JSON.stringify({ [checkout]: { landing: "main", check: "true", mainCheck: MAIN_CHECK } }) },
    experimental_callHostRpc: async ({ method, input, timeoutMs }: { method: string; input: unknown; timeoutMs?: number }) => {
      // The slots are the machine's own: this test reads none of them.
      if (method === "slotQueue") return { runs: [] };
      // A wait on the check's job outlasts its wait: bb's default deadline is far shorter.
      if (method === "checkWait") assert.ok((timeoutMs ?? 0) > (input as { waitMs: number }).waitMs, `checkWait's host call waits ${timeoutMs} ms`);
      const answer = await handlers[method]!(input);
      if (method === "mainCheck" && (answer as { state: string }).state !== "known") ran.push((answer as { commit: string }).commit);
      return answer;
    },
    sdk: {
      threads: listing({
        interactions: { list: async () => [] },
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, projectId: "proj_shop", environmentId: `env_${threadId}`, parentThreadId: threadId === CHIEF ? null : CHIEF, status: "idle", archivedAt: null, createdAt: [OTHER, FIX, OLD, READ].indexOf(threadId) }),
      }),
      environments: { get: async ({ environmentId }: { environmentId: string }) => ({ id: environmentId, hostId: "host_1", path: worktrees[environmentId.slice(4) as keyof typeof worktrees] }) },
      projects: { list: async () => [{ id: "proj_shop", name: "shop", sources: [{ type: "local_path", hostId: "host_1", path: checkout }] }] },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await bb.storage.kv.set("index", [OTHER, FIX, OLD, READ, PART]);
  await bb.storage.kv.set(`task:${PART}`, taskSchema.parse({ steps: [{ title: "Do it", owner: "claude" }], part: { lead: OTHER, branch: "swarm/shop", name: "store", builds: null, repo: null, owns: ["state"], gives: [], needs: [] } }));
  for (const id of [OTHER, FIX, OLD]) await bb.storage.kv.set(`task:${id}`, taskSchema.parse({ steps: [{ title: "Do it", owner: "claude" }] }));
  await bb.storage.kv.set(`task:${READ}`, taskSchema.parse({ kind: "answer", steps: [{ title: "Read it", owner: "claude" }] }));
  await plugin(bb);
  // With nothing else to go by, the older task goes first.
  const order = async () => ((await harness.callRpc("ranks_all", null)) as { threadId: string; rule: string }[]).filter((each) => each.threadId !== PART).map((each) => [each.threadId, each.rule]);
  assert.deepEqual(await order(), [[OTHER, "default"], [FIX, "default"], [OLD, "default"], [READ, "default"]]);

  await harness.runSchedule("main-health");
  const listed = JSON.parse((await harness.callAgentTool("visor_chief_tasks", {}, { threadId: CHIEF })) as string) as {
    mains: { repo: string; passes: boolean; failing: string | null; fixedBy: { task: string }[] }[];
  };
  assert.equal(listed.mains.length, 1);
  assert.equal(listed.mains[0]!.passes, false);
  assert.match(listed.mains[0]!.failing ?? "", /state is red/);
  assert.deepEqual(listed.mains[0]!.fixedBy.map((each) => each.task), [FIX]);
  // The old task's own commit passes, but merged onto main it is still red: only the fix goes first, urgent while the others wait on it.
  assert.deepEqual(await order(), [[FIX, "blocks"], [OTHER, "default"], [OLD, "default"], [READ, "default"]]);
  // The checks ran in scratch worktrees: the main checkout holds no file they wrote, and git lists no scratch worktree.
  assert.equal(git(checkout, "status", "--porcelain", "--untracked-files=all"), "");
  assert.equal(git(checkout, "worktree", "list", "--porcelain").split("\n").filter((line) => line.startsWith("worktree ")).length, 6);
  assert.equal(ran.length, 4, "main, then each change task's commit: never the answer task's or the part's");

  // Nothing moved: a second read runs no check again.
  await harness.runSchedule("main-health");
  assert.equal(ran.length, 4);
});

test("a main check whose job ended with no exit keeps the last health, and the next read runs it again", async (t) => {
  const dir = shop(t);
  const checkout = join(dir, "shop");
  const worktree = join(dir, "fix");
  git(checkout, "worktree", "add", "-q", "-b", "fix", worktree);
  const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<unknown>>;
  let lose = true;
  let checked = 0;
  const { bb, harness } = workHost(t, {
    settings: { projects: JSON.stringify({ [checkout]: { landing: "main", check: "true", mainCheck: MAIN_CHECK } }) },
    experimental_callHostRpc: async ({ method, input }: { method: string; input: unknown }) => {
      if (method === "slotQueue") return { runs: [] };
      if (method === "mainCheck") checked += 1;
      // The host or the machine went down under the job: it ended with no exit.
      if (method === "checkWait" && lose) return { state: "lost", exit: null, output: "" };
      return handlers[method]!(input);
    },
    sdk: {
      threads: listing({
        interactions: { list: async () => [] },
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, projectId: "proj_shop", environmentId: threadId === "thr_gone" ? "env_gone" : "env_fix", parentThreadId: threadId === CHIEF ? null : CHIEF, status: "idle", archivedAt: null, createdAt: 0 }),
      }),
      environments: { get: async ({ environmentId }: { environmentId: string }) => ({ id: environmentId, hostId: "host_1", path: environmentId === "env_gone" ? join(dir, "gone") : worktree }) },
      projects: { list: async () => [{ id: "proj_shop", name: "shop", sources: [{ type: "local_path", hostId: "host_1", path: checkout }] }] },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await bb.storage.kv.set("index", [FIX, "thr_gone"]);
  await bb.storage.kv.set("task:thr_gone", taskSchema.parse({ steps: [{ title: "Do it", owner: "claude" }] }));
  await bb.storage.kv.set(`task:${FIX}`, taskSchema.parse({ steps: [{ title: "Do it", owner: "claude" }] }));
  await plugin(bb);
  const health = () => bb.storage.kv.get(`main:${checkout}`);

  await harness.runSchedule("main-health");
  assert.equal(await health(), undefined, "a lost job stores no health");
  lose = false;
  await harness.runSchedule("main-health");
  assert.equal(((await health()) as { passed: boolean } | undefined)?.passed, false, "the next read runs the check again and reads main red");
  // The first read stops at main; the second reads main again, red, then the task's commit.
  assert.equal(checked, 3);
  // Each lost or ended job's scratch worktree is gone: the checkout and the task's worktree are left.
  assert.equal(git(checkout, "worktree", "list", "--porcelain").split("\n").filter((line) => line.startsWith("worktree ")).length, 2);
  const unread = harness.logEntries.filter(({ message }) => message.startsWith("thr_gone's repos are not read"));
  assert.equal(unread.length, 1, "a worktree that is gone is said once over the two reads");
});

/** A main checkout cloned from shop while shop's main was red, with a task worktree; shop's main then turns green. */
async function behindOrigin(t: Parameters<typeof shop>[0]) {
  const dir = shop(t);
  const origin = join(dir, "shop");
  const checkout = join(dir, "clone");
  const worktree = join(dir, "fix");
  git(dir, "clone", "-q", origin, checkout);
  git(checkout, "worktree", "add", "-q", "-b", "fix", worktree);
  commit(origin, "state", "green\n");
  const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<unknown>>;
  const { bb, harness } = workHost(t, {
    settings: { projects: JSON.stringify({ [checkout]: { landing: "main", check: "true", mainCheck: MAIN_CHECK } }) },
    experimental_callHostRpc: async ({ method, input }: { method: string; input: unknown }) => (method === "slotQueue" ? { runs: [] } : handlers[method]!(input)),
    sdk: {
      threads: listing({
        interactions: { list: async () => [] },
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, projectId: "proj_shop", environmentId: "env_fix", parentThreadId: threadId === CHIEF ? null : CHIEF, status: "idle", archivedAt: null, createdAt: 0 }),
      }),
      environments: { get: async ({ environmentId }: { environmentId: string }) => ({ id: environmentId, hostId: "host_1", path: worktree }) },
      projects: { list: async () => [{ id: "proj_shop", name: "shop", sources: [{ type: "local_path", hostId: "host_1", path: checkout }] }] },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await bb.storage.kv.set("index", [FIX]);
  await bb.storage.kv.set(`task:${FIX}`, taskSchema.parse({ steps: [{ title: "Do it", owner: "claude" }] }));
  await plugin(bb);
  const health = async () => (await bb.storage.kv.get(`main:${checkout}`)) as { commit: string; passed: boolean; output: string; fixes: unknown[] };
  return { origin, checkout, harness, health };
}

test("a main checkout behind its upstream fast-forwards to what landed there, and the check reads that", async (t) => {
  const { origin, checkout, harness, health } = await behindOrigin(t);
  await harness.runSchedule("main-health");
  const landed = git(origin, "rev-parse", "main");
  assert.equal(git(checkout, "rev-parse", "main"), landed);
  assert.equal((await health()).commit, landed);
  assert.equal((await health()).passed, true);
});

test("a main checkout behind its upstream that holds changes stays as it is, reads red with why, and reads green once it follows", async (t) => {
  const { origin, checkout, harness, health } = await behindOrigin(t);
  const before = git(checkout, "rev-parse", "main");
  commit(checkout, "notes.md", "a note\n");
  git(checkout, "reset", "-q", "--soft", "HEAD~1");
  await harness.runSchedule("main-health");
  assert.equal(git(checkout, "rev-parse", "main"), before);
  assert.equal((await health()).commit, before);
  assert.equal((await health()).passed, false);
  assert.match((await health()).output, /behind origin, and the checkout holds changes/);
  assert.deepEqual((await health()).fixes, [], "a main that is not read names no fix");
  // The change is set aside: the next read follows origin and checks what landed there.
  git(checkout, "reset", "-q", "--hard");
  await harness.runSchedule("main-health");
  assert.equal((await health()).commit, git(origin, "rev-parse", "main"));
  assert.equal((await health()).passed, true);
});

test("a main checkout that diverged from its upstream reads red with why", async (t) => {
  const { checkout, harness, health } = await behindOrigin(t);
  commit(checkout, "notes.md", "a note\n");
  await harness.runSchedule("main-health");
  assert.equal((await health()).passed, false);
  assert.match((await health()).output, /main diverged from origin/);
});

test("originAhead counts what origin's main holds that the checkout's lacks, after a fetch, and throws on a fetch that fails", async (t) => {
  const dir = shop(t);
  const origin = join(dir, "shop");
  const checkout = join(dir, "clone");
  git(dir, "clone", "-q", origin, checkout);
  const originAhead = (entry.handlers as unknown as Record<string, (input: unknown) => Promise<unknown>>).originAhead!;
  assert.deepEqual(await originAhead({ checkout }), { base: "main", ahead: 0 });
  commit(origin, "state", "green\n");
  commit(origin, "notes.md", "a note\n");
  assert.deepEqual(await originAhead({ checkout }), { base: "main", ahead: 2 });
  git(checkout, "remote", "set-url", "origin", join(dir, "gone"));
  await assert.rejects(originAhead({ checkout }));
});
