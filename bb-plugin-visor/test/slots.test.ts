// The heavy-suite slots through the real host and the real heavy-suite, on a cache folder of the test's own: the plugin
// writes each task's worktree and rank where heavy-suite reads them, and visor_chief_tasks names each slot's holder and
// waiters by task.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { SLOTS_CHANGED, taskSchema } from "../model/index.js";
import { SLOT_READ_MS } from "../domains/ranks/index.js";
import entry from "../host.js";
import plugin from "../server.js";
import { commit, fixture, git } from "./support/repo.js";
import { listing, workHost } from "./support/host.js";
import { until } from "./support/until.js";

const CHIEF = "thr_chief";
const HOLDER = "thr_holder";
const WAITER = "thr_waiter";
/** A session that is no task, and a thread of a practice bb, which this bb does not know. */
const SESSION = "thr_session";
const PRACTICE = "thr_practice";
const TITLES: Record<string, string> = { [HOLDER]: "Show Built pictures", [SESSION]: "Draw the gallery by hand" };
const HEAVY_SUITE = resolve(import.meta.dirname, "../../bin/heavy-suite");

/**
 * The test's clock, fixed at a whole second: the plugin counts each run's minutes from Date.now, so a loaded or sleeping
 * machine that passes real minutes during the test changes none of them. A holder's since is its lock's mtime, which
 * `hold` sets to this clock.
 */
function fixedNow(t: TestContext, apis: "setTimeout"[] = []): number {
  const now = Math.floor(Date.now() / 1000);
  t.mock.timers.enable({ apis: ["Date", ...apis], now: now * 1000 });
  return now;
}

/** Write a slot's lock as heavy-suite does, held since `since` (epoch seconds). */
function hold(lock: string, text: string, since: number) {
  writeFileSync(lock, text);
  utimesSync(lock, since, since);
}

/** A file's text, or null before it is written. */
const readIfAny = (path: string) => (existsSync(path) ? readFileSync(path, "utf8") : null);

/** What the page is told of the waits once the slots were read again: the chief's tool reads them anew, and the page is given what the last read found. */
async function readAgain(harness: ReturnType<typeof workHost>["harness"]) {
  await harness.callAgentTool("visor_chief_tasks", {}, { threadId: CHIEF });
  return (await harness.callRpc("slot_waits", null)) as { threadId: string; since: number; holder: string }[];
}

const shop = fixture("slots-", (dir) => {
  git(dir, "init", "-q", "-b", "main", "shop");
  commit(join(dir, "shop"), "README.md", "shop\n");
});

test("the plugin writes each task's worktree and rank for heavy-suite, and visor_chief_tasks names each slot's holder and waiter by task", async (t) => {
  const dir = shop(t);
  const checkout = join(dir, "shop");
  const worktrees = { [HOLDER]: join(dir, "holder"), [WAITER]: join(dir, "waiter") };
  git(checkout, "worktree", "add", "-q", "-b", "holder", worktrees[HOLDER]);
  git(checkout, "worktree", "add", "-q", "-b", "waiter", worktrees[WAITER]);
  const cache = join(dir, "cache");
  mkdirSync(cache);
  const before = { cache: process.env.XDG_CACHE_HOME, suite: process.env.HEAVY_SUITE };
  Object.assign(process.env, { XDG_CACHE_HOME: cache, HEAVY_SUITE });
  // Two live processes heavy-suite reads as its own runs: one holds the slot, one waits on a ticket.
  const runAs = () => spawn("bash", ["-c", "exec -a heavy-suite sleep 3600"], { stdio: "ignore" });
  const [holding, waiting] = [runAs(), runAs()];
  t.after(() => {
    holding.kill();
    waiting.kill();
    Object.assign(process.env, { XDG_CACHE_HOME: before.cache, HEAVY_SUITE: before.suite });
    if (before.cache === undefined) delete process.env.XDG_CACHE_HOME;
    if (before.suite === undefined) delete process.env.HEAVY_SUITE;
  });
  const lock = join(cache, "heavy-suite.lock");
  writeFileSync(lock, `${holding.pid}\t${worktrees[HOLDER]}\tvitest run\n`);
  const ticketAt = Math.floor(Date.now() / 1000);
  writeFileSync(`${lock}.q.0.${ticketAt}.${String(waiting.pid).padStart(10, "0")}`, `${worktrees[WAITER]}/apps\tplaywright test\n`);

  const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<unknown>>;
  const { bb, harness } = workHost(t, {
    experimental_callHostRpc: ({ method, input }: { method: string; input: unknown }) => handlers[method]!(input),
    sdk: {
      threads: listing({
        interactions: { list: async () => [] },
        // The waiter is older: with nothing else to go by, it ranks first.
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, projectId: "proj_shop", environmentId: `env_${threadId}`, parentThreadId: threadId === CHIEF ? null : CHIEF, status: "idle", archivedAt: null, createdAt: threadId === WAITER ? 1 : 2 }),
      }, (threadId) => worktrees[threadId as keyof typeof worktrees]),
      environments: { get: async ({ environmentId }: { environmentId: string }) => ({ id: environmentId, hostId: "host_1", path: worktrees[environmentId.slice(4) as keyof typeof worktrees] }) },
      projects: { list: async () => [{ id: "proj_shop", name: "shop", sources: [{ type: "local_path", hostId: "host_1", path: checkout }] }] },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await bb.storage.kv.set("index", [HOLDER, WAITER]);
  for (const id of [HOLDER, WAITER]) await bb.storage.kv.set(`task:${id}`, taskSchema.parse({ steps: [{ title: "Do it", owner: "claude" }] }));
  await plugin(bb);

  const ranksFile = join(cache, "bb-rank.tsv");
  // The plugin writes the ranks at load, each with the task's level, which heavy-suite reads for an urgent run.
  await until(() => readIfAny(ranksFile), (text) => text === `${worktrees[HOLDER]}\t2\tnormal\t${HOLDER}\t\n${worktrees[WAITER]}\t1\tnormal\t${WAITER}\t\n`, "the ranks written at load");
  // A task's write moves the order: the waiter now waits on the holder, which goes first and is urgent. No schedule runs.
  await harness.callAgentTool("visor_context", {}, { threadId: WAITER });
  await harness.callAgentTool("visor_step", { number: 1, state: "waiting", note: "the holder", onUser: false, waitsOn: HOLDER }, { threadId: WAITER });
  await until(() => readIfAny(ranksFile), (text) => text === `${worktrees[HOLDER]}\t1\turgent\t${HOLDER}\t\n${worktrees[WAITER]}\t2\tnormal\t${WAITER}\t\n`, "the ranks written again on the task's write");

  const listed = JSON.parse((await harness.callAgentTool("visor_chief_tasks", {}, { threadId: CHIEF })) as string) as {
    slots: { slot: string; swarm: string | null; state: string; task: string | null; rank: number | null; runs: string }[];
  };
  assert.deepEqual(
    listed.slots.map((run) => [run.slot, run.state, run.task, run.rank, run.runs]),
    [
      ["heavy", "holds", HOLDER, 1, "vitest run"],
      ["heavy", "waits", WAITER, 2, "playwright test"],
    ],
  );
  assert.deepEqual(listed.slots.map((run) => run.swarm), [null, null]);

  // The same two runs in a swarm's own slot: its waiter waits there, and the shared slot's holder is not its holder.
  const own = join(cache, `heavy-suite@${WAITER}.lock`);
  rmSync(`${lock}.q.0.${ticketAt}.${String(waiting.pid).padStart(10, "0")}`);
  writeFileSync(`${own}.q.0.${ticketAt}.${String(waiting.pid).padStart(10, "0")}`, `${worktrees[WAITER]}\tplaywright test\t${WAITER}\n`);
  assert.deepEqual(await readAgain(harness), []);
  writeFileSync(own, `${holding.pid}\t${worktrees[HOLDER]}\tvitest run\t${HOLDER}\n`);
  assert.deepEqual((await readAgain(harness)).map((each) => each.threadId), [WAITER]);
  const again = JSON.parse((await harness.callAgentTool("visor_chief_tasks", {}, { threadId: CHIEF })) as string) as typeof listed;
  assert.deepEqual(again.slots.map((run) => [run.state, run.swarm]), [["holds", null], ["holds", WAITER], ["waits", WAITER]]);
});

test("a task that waits for a slot reads its holder and since, and a queue wakes the chief once, only when a wait is long", async (t) => {
  const dir = shop(t);
  const checkout = join(dir, "shop");
  const worktrees = { [HOLDER]: join(dir, "holder"), [WAITER]: join(dir, "waiter") };
  git(checkout, "worktree", "add", "-q", "-b", "holder", worktrees[HOLDER]);
  git(checkout, "worktree", "add", "-q", "-b", "waiter", worktrees[WAITER]);
  const cache = join(dir, "cache");
  mkdirSync(cache);
  const before = { cache: process.env.XDG_CACHE_HOME, suite: process.env.HEAVY_SUITE };
  Object.assign(process.env, { XDG_CACHE_HOME: cache, HEAVY_SUITE });
  const runAs = () => spawn("bash", ["-c", "exec -a heavy-suite sleep 3600"], { stdio: "ignore" });
  const runs = [runAs(), runAs(), runAs(), runAs()];
  t.after(() => {
    for (const each of runs) each.kill();
    Object.assign(process.env, { XDG_CACHE_HOME: before.cache, HEAVY_SUITE: before.suite });
    if (before.cache === undefined) delete process.env.XDG_CACHE_HOME;
    if (before.suite === undefined) delete process.env.HEAVY_SUITE;
  });
  const [holding, waiting, other, late] = runs;
  const lock = join(cache, "heavy-suite.lock");
  const now = fixedNow(t);
  const ticket = (run: typeof holding, since: number) => `${lock}.q.1.${since}.${String(run!.pid).padStart(10, "0")}`;
  hold(lock, `${holding!.pid}\t${worktrees[HOLDER]}\tbin/ui-gallery --sharp built\n`, now);
  // One waiter, for a minute: no queue yet.
  writeFileSync(ticket(waiting, now - 60), `${worktrees[WAITER]}\tbin/ui-gallery --fast\n`);

  const sent: { threadId: string; text: string }[] = [];
  const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<unknown>>;
  const { bb, harness } = workHost(t, {
    experimental_callHostRpc: ({ method, input }: { method: string; input: unknown }) => handlers[method]!(input),
    sdk: {
      threads: listing({
        interactions: { list: async () => [] },
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId === HOLDER ? "Show Built pictures" : threadId, projectId: "proj_shop", environmentId: `env_${threadId}`, parentThreadId: threadId === CHIEF ? null : CHIEF, status: "idle", archivedAt: null, createdAt: 1 }),
        send: async ({ threadId, input }: { threadId: string; input: { text: string }[] }) => void sent.push({ threadId, text: input[0]!.text }),
      }, (threadId) => worktrees[threadId as keyof typeof worktrees]),
      environments: { get: async ({ environmentId }: { environmentId: string }) => ({ id: environmentId, hostId: "host_1", path: worktrees[environmentId.slice(4) as keyof typeof worktrees] }) },
      projects: { list: async () => [{ id: "proj_shop", name: "shop", sources: [{ type: "local_path", hostId: "host_1", path: checkout }] }] },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await bb.storage.kv.set("index", [HOLDER, WAITER]);
  for (const id of [HOLDER, WAITER]) await bb.storage.kv.set(`task:${id}`, taskSchema.parse({ steps: [{ title: "Do it", owner: "claude" }] }));
  await plugin(bb);
  // The chief hears of other things at load: the slot queue's notice is the one that names the slot.
  const toChief = () => sent.filter((each) => each.threadId === CHIEF && / slot, the longest /.test(each.text));

  assert.deepEqual(await readAgain(harness), [{ threadId: WAITER, since: (now - 60) * 1000, holder: "Show Built pictures" }]);
  assert.equal(toChief().length, 0);

  // A second waiter, a run no task holds: two short waits take turns, so the chief hears nothing.
  writeFileSync(ticket(other, now - 30), `${dir}/elsewhere\tpnpm check\n`);
  await readAgain(harness);
  assert.equal(toChief().length, 0);

  // One waits past five minutes: the queue wakes the chief, with the holder and each waiter's minutes.
  rmSync(ticket(waiting, now - 60));
  writeFileSync(ticket(waiting, now - 6 * 60), `${worktrees[WAITER]}\tbin/ui-gallery --fast\n`);
  await readAgain(harness);
  assert.equal(toChief().length, 1);
  assert.match(toChief()[0]!.text, /2 runs wait for the heavy slot, the longest 6 min/);
  assert.match(toChief()[0]!.text, /`thr_holder` holds it for 0 min, running `bin\/ui-gallery --sharp built`/);
  assert.match(toChief()[0]!.text, /`thr_waiter` waits 6 min, to run `bin\/ui-gallery --fast`/);
  assert.match(toChief()[0]!.text, /a test run outside any task waits 0 min, to run `pnpm check`/);

  // The same queue wakes it no more, neither read again nor with a new waiter past five minutes.
  rmSync(ticket(other, now - 30));
  writeFileSync(ticket(late, now - 7 * 60), `${dir}/elsewhere\tpnpm check\n`);
  await readAgain(harness);
  assert.equal(toChief().length, 1);

  // Once the queue is empty, the next long one wakes it again.
  rmSync(ticket(waiting, now - 6 * 60));
  rmSync(ticket(late, now - 7 * 60));
  await readAgain(harness);
  writeFileSync(ticket(other, now - 8 * 60), `${dir}/elsewhere\tpnpm check\n`);
  await readAgain(harness);
  assert.equal(toChief().length, 2);
});

test("one waiter past five minutes wakes the chief, and one under it does not", async (t) => {
  const dir = shop(t);
  git(join(dir, "shop"), "worktree", "add", "-q", "-b", "holder", join(dir, "holder"));
  const cache = join(dir, "cache");
  mkdirSync(cache);
  const before = { cache: process.env.XDG_CACHE_HOME, suite: process.env.HEAVY_SUITE };
  Object.assign(process.env, { XDG_CACHE_HOME: cache, HEAVY_SUITE });
  const runAs = () => spawn("bash", ["-c", "exec -a heavy-suite sleep 3600"], { stdio: "ignore" });
  const [holding, waiting] = [runAs(), runAs()];
  t.after(() => {
    holding.kill();
    waiting.kill();
    Object.assign(process.env, { XDG_CACHE_HOME: before.cache, HEAVY_SUITE: before.suite });
    if (before.cache === undefined) delete process.env.XDG_CACHE_HOME;
    if (before.suite === undefined) delete process.env.HEAVY_SUITE;
  });
  const lock = join(cache, "heavy-suite.lock");
  const now = fixedNow(t);
  hold(lock, `${holding.pid}\t${dir}/a\tpnpm e2e\n`, now);
  const ticket = (since: number) => `${lock}.q.1.${since}.${String(waiting.pid).padStart(10, "0")}`;
  writeFileSync(ticket(now - 4 * 60), `${dir}/b\tpnpm check\n`);
  const sent: string[] = [];
  const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<unknown>>;
  const { bb, harness } = workHost(t, {
    experimental_callHostRpc: ({ method, input }: { method: string; input: unknown }) => handlers[method]!(input),
    sdk: {
      threads: listing({ interactions: { list: async () => [] }, get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, projectId: "proj_shop", environmentId: `env_${threadId}`, parentThreadId: null, status: "idle", archivedAt: null, createdAt: 1 }), send: async ({ threadId, input }: { threadId: string; input: { text: string }[] }) => void sent.push(`${threadId}: ${input[0]!.text}`) }, () => join(dir, "holder")),
      environments: { get: async ({ environmentId }: { environmentId: string }) => ({ id: environmentId, hostId: "host_1", path: join(dir, "holder") }) },
      projects: { list: async () => [{ id: "proj_shop", name: "shop", sources: [{ type: "local_path", hostId: "host_1", path: join(dir, "shop") }] }] },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  // An open task, so the slots are read on this machine.
  await bb.storage.kv.set("index", [HOLDER]);
  await bb.storage.kv.set(`task:${HOLDER}`, taskSchema.parse({}));
  await plugin(bb);
  const toChief = () => sent.filter((each) => each.startsWith(CHIEF) && / slot, the longest /.test(each));
  await readAgain(harness);
  assert.deepEqual(toChief(), []);
  rmSync(ticket(now - 4 * 60));
  writeFileSync(ticket(now - 6 * 60), `${dir}/b\tpnpm check\n`);
  await readAgain(harness);
  assert.equal(toChief().length, 1);
  assert.match(toChief()[0]!, /1 run waits for the heavy slot, the longest 6 min/);
});

test("a holder's own waiters wake nobody, and a waiter from another task still wakes the chief", async (t) => {
  const dir = shop(t);
  const checkout = join(dir, "shop");
  const worktrees = { [HOLDER]: join(dir, "holder"), [WAITER]: join(dir, "waiter") };
  git(checkout, "worktree", "add", "-q", "-b", "holder", worktrees[HOLDER]);
  git(checkout, "worktree", "add", "-q", "-b", "waiter", worktrees[WAITER]);
  const cache = join(dir, "cache");
  mkdirSync(cache);
  const before = { cache: process.env.XDG_CACHE_HOME, suite: process.env.HEAVY_SUITE };
  Object.assign(process.env, { XDG_CACHE_HOME: cache, HEAVY_SUITE });
  const runAs = () => spawn("bash", ["-c", "exec -a heavy-suite sleep 3600"], { stdio: "ignore" });
  const runs = [runAs(), runAs(), runAs(), runAs(), runAs()];
  t.after(() => {
    for (const each of runs) each.kill();
    Object.assign(process.env, { XDG_CACHE_HOME: before.cache, HEAVY_SUITE: before.suite });
    if (before.cache === undefined) delete process.env.XDG_CACHE_HOME;
    if (before.suite === undefined) delete process.env.HEAVY_SUITE;
  });
  const [holding, own1, own2, own3, other] = runs;
  const lock = join(cache, "heavy-suite.lock");
  const now = fixedNow(t);
  const ticket = (run: typeof holding, since: number) => `${lock}.q.1.${since}.${String(run!.pid).padStart(10, "0")}`;
  hold(lock, `${holding!.pid}\t${worktrees[HOLDER]}\tvitest run\n`, now);
  // Three of the holder's own runs wait, one past five minutes: past the trigger, were it counted.
  writeFileSync(ticket(own1, now - 6 * 60), `${worktrees[HOLDER]}\tplaywright test\n`);
  writeFileSync(ticket(own2, now - 60), `${worktrees[HOLDER]}/apps\tplaywright test\n`);
  writeFileSync(ticket(own3, now - 30), `${worktrees[HOLDER]}\tplaywright test\n`);

  const sent: { threadId: string; text: string }[] = [];
  const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<unknown>>;
  const { bb, harness } = workHost(t, {
    experimental_callHostRpc: ({ method, input }: { method: string; input: unknown }) => handlers[method]!(input),
    sdk: {
      threads: listing({
        interactions: { list: async () => [] },
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, projectId: "proj_shop", environmentId: `env_${threadId}`, parentThreadId: threadId === CHIEF ? null : CHIEF, status: "idle", archivedAt: null, createdAt: 1 }),
        send: async ({ threadId, input }: { threadId: string; input: { text: string }[] }) => void sent.push({ threadId, text: input[0]!.text }),
      }, (threadId) => worktrees[threadId as keyof typeof worktrees]),
      environments: { get: async ({ environmentId }: { environmentId: string }) => ({ id: environmentId, hostId: "host_1", path: worktrees[environmentId.slice(4) as keyof typeof worktrees] }) },
      projects: { list: async () => [{ id: "proj_shop", name: "shop", sources: [{ type: "local_path", hostId: "host_1", path: checkout }] }] },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await bb.storage.kv.set("index", [HOLDER, WAITER]);
  for (const id of [HOLDER, WAITER]) await bb.storage.kv.set(`task:${id}`, taskSchema.parse({ steps: [{ title: "Do it", owner: "claude" }] }));
  await plugin(bb);
  const toChief = () => sent.filter((each) => each.threadId === CHIEF && / slot, the longest /.test(each.text));

  await readAgain(harness);
  assert.deepEqual(toChief(), []);

  // A run of another task waits past five minutes: the chief hears of it alone, behind the holder.
  writeFileSync(ticket(other, now - 7 * 60), `${worktrees[WAITER]}\tpnpm check\n`);
  await readAgain(harness);
  assert.equal(toChief().length, 1);
  assert.match(toChief()[0]!.text, /1 run waits for the heavy slot, the longest 7 min/);
  assert.match(toChief()[0]!.text, /`thr_holder` holds it for 0 min, running `vitest run`/);
  assert.match(toChief()[0]!.text, /`thr_waiter` waits 7 min, to run `pnpm check`/);
  assert.doesNotMatch(toChief()[0]!.text, /playwright test/);
});

test("with no holder, one task's own runs wake nobody, and a run of another task past five minutes still wakes the chief", async (t) => {
  const dir = shop(t);
  const checkout = join(dir, "shop");
  const worktrees = { [HOLDER]: join(dir, "holder"), [WAITER]: join(dir, "waiter") };
  git(checkout, "worktree", "add", "-q", "-b", "holder", worktrees[HOLDER]);
  git(checkout, "worktree", "add", "-q", "-b", "waiter", worktrees[WAITER]);
  const cache = join(dir, "cache");
  mkdirSync(cache);
  const before = { cache: process.env.XDG_CACHE_HOME, suite: process.env.HEAVY_SUITE };
  Object.assign(process.env, { XDG_CACHE_HOME: cache, HEAVY_SUITE });
  const runAs = () => spawn("bash", ["-c", "exec -a heavy-suite sleep 3600"], { stdio: "ignore" });
  const runs = [runAs(), runAs(), runAs(), runAs(), runAs()];
  t.after(() => {
    for (const each of runs) each.kill();
    Object.assign(process.env, { XDG_CACHE_HOME: before.cache, HEAVY_SUITE: before.suite });
    if (before.cache === undefined) delete process.env.XDG_CACHE_HOME;
    if (before.suite === undefined) delete process.env.HEAVY_SUITE;
  });
  const [own1, own2, own3, own4, other] = runs;
  const lock = join(cache, "heavy-suite.lock");
  const now = fixedNow(t);
  const ticket = (run: typeof own1, since: number) => `${lock}.q.1.${since}.${String(run!.pid).padStart(10, "0")}`;
  // No run holds the slot, and four runs of one task wait, one for 16 minutes: past the trigger, were it counted.
  writeFileSync(ticket(own1, now - 16 * 60), `${worktrees[HOLDER]}\tplaywright test\n`);
  writeFileSync(ticket(own2, now - 8 * 60), `${worktrees[HOLDER]}/apps\tplaywright test\n`);
  writeFileSync(ticket(own3, now - 2 * 60), `${worktrees[HOLDER]}\tplaywright test\n`);
  writeFileSync(ticket(own4, now - 30), `${worktrees[HOLDER]}\tplaywright test\n`);

  const sent: { threadId: string; text: string }[] = [];
  const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<unknown>>;
  const { bb, harness } = workHost(t, {
    experimental_callHostRpc: ({ method, input }: { method: string; input: unknown }) => handlers[method]!(input),
    sdk: {
      threads: listing({
        interactions: { list: async () => [] },
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, projectId: "proj_shop", environmentId: `env_${threadId}`, parentThreadId: threadId === CHIEF ? null : CHIEF, status: "idle", archivedAt: null, createdAt: 1 }),
        send: async ({ threadId, input }: { threadId: string; input: { text: string }[] }) => void sent.push({ threadId, text: input[0]!.text }),
      }, (threadId) => worktrees[threadId as keyof typeof worktrees]),
      environments: { get: async ({ environmentId }: { environmentId: string }) => ({ id: environmentId, hostId: "host_1", path: worktrees[environmentId.slice(4) as keyof typeof worktrees] }) },
      projects: { list: async () => [{ id: "proj_shop", name: "shop", sources: [{ type: "local_path", hostId: "host_1", path: checkout }] }] },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await bb.storage.kv.set("index", [HOLDER, WAITER]);
  for (const id of [HOLDER, WAITER]) await bb.storage.kv.set(`task:${id}`, taskSchema.parse({ steps: [{ title: "Do it", owner: "claude" }] }));
  await plugin(bb);
  const toChief = () => sent.filter((each) => each.threadId === CHIEF && / slot, the longest /.test(each.text));

  await readAgain(harness);
  assert.deepEqual(toChief(), []);

  // A run of another task waits past five minutes: the chief hears of it alone, behind the task that takes the slot next.
  writeFileSync(ticket(other, now - 6 * 60), `${worktrees[WAITER]}\tpnpm check\n`);
  await readAgain(harness);
  assert.equal(toChief().length, 1);
  assert.match(toChief()[0]!.text, /No run holds it at this read\./);
  assert.match(toChief()[0]!.text, /1 run waits for the heavy slot, the longest 6 min/);
  assert.match(toChief()[0]!.text, /`thr_waiter` waits 6 min, to run `pnpm check`/);
  assert.doesNotMatch(toChief()[0]!.text, /playwright test/);
});

test("a fast gallery's wait in the gallery slot is read, a holder is named by the thread that started it, and a wait shows only while another run holds its slot", async (t) => {
  const dir = shop(t);
  const checkout = join(dir, "shop");
  const worktrees = { [HOLDER]: join(dir, "holder"), [WAITER]: join(dir, "waiter") };
  git(checkout, "worktree", "add", "-q", "-b", "holder", worktrees[HOLDER]);
  git(checkout, "worktree", "add", "-q", "-b", "waiter", worktrees[WAITER]);
  const cache = join(dir, "cache");
  mkdirSync(cache);
  const before = { cache: process.env.XDG_CACHE_HOME, suite: process.env.HEAVY_SUITE };
  Object.assign(process.env, { XDG_CACHE_HOME: cache, HEAVY_SUITE });
  const runAs = () => spawn("bash", ["-c", "exec -a heavy-suite sleep 3600"], { stdio: "ignore" });
  const runs = [runAs(), runAs(), runAs()];
  t.after(() => {
    for (const each of runs) each.kill();
    Object.assign(process.env, { XDG_CACHE_HOME: before.cache, HEAVY_SUITE: before.suite });
    if (before.cache === undefined) delete process.env.XDG_CACHE_HOME;
    if (before.suite === undefined) delete process.env.HEAVY_SUITE;
  });
  const [holding, waiting, own] = runs;
  const now = fixedNow(t);
  const gallery = join(cache, "heavy-suite-gallery.lock");
  const heavy = join(cache, "heavy-suite.lock");
  const ticket = (lock: string, run: typeof holding, since: number) => `${lock}.q.1.${since}.${String(run!.pid).padStart(10, "0")}`;
  // The gallery slot: a run no task holds draws, and the waiter's fast gallery waits for it.
  hold(gallery, `${holding!.pid}\t${dir}/elsewhere\tnode fast.mjs\n`, now);
  writeFileSync(ticket(gallery, waiting, now - 3 * 60), `${worktrees[WAITER]}\tnode fast.mjs\n`);
  // The heavy slot: no run holds it, and the holder's task waits there: it shows no wait.
  writeFileSync(ticket(heavy, own, now - 60), `${worktrees[HOLDER]}\tpnpm check\n`);

  const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<unknown>>;
  const { bb, harness } = workHost(t, {
    experimental_callHostRpc: ({ method, input }: { method: string; input: unknown }) => handlers[method]!(input),
    sdk: {
      threads: listing({
        interactions: { list: async () => [] },
        get: async ({ threadId }: { threadId: string }) => {
          if (threadId === PRACTICE) throw new Error(`no thread ${threadId}`);
          return { id: threadId, title: TITLES[threadId] ?? threadId, projectId: "proj_shop", environmentId: `env_${threadId}`, parentThreadId: threadId === CHIEF ? null : CHIEF, status: "idle", archivedAt: null, createdAt: 1 };
        },
        send: async () => undefined,
      }, (threadId) => worktrees[threadId as keyof typeof worktrees]),
      environments: { get: async ({ environmentId }: { environmentId: string }) => ({ id: environmentId, hostId: "host_1", path: worktrees[environmentId.slice(4) as keyof typeof worktrees] }) },
      projects: { list: async () => [{ id: "proj_shop", name: "shop", sources: [{ type: "local_path", hostId: "host_1", path: checkout }] }] },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await bb.storage.kv.set("index", [HOLDER, WAITER]);
  for (const id of [HOLDER, WAITER]) await bb.storage.kv.set(`task:${id}`, taskSchema.parse({ steps: [{ title: "Do it", owner: "claude" }] }));
  await plugin(bb);
  const published: string[] = [];
  const publish = bb.realtime.publish.bind(bb.realtime);
  bb.realtime.publish = ((channel: string, payload: unknown) => (published.push(channel), publish(channel, payload as never))) as typeof bb.realtime.publish;

  assert.deepEqual(await readAgain(harness), [{ threadId: WAITER, since: (now - 3 * 60) * 1000, holder: "a gallery draw outside any task" }]);
  assert.deepEqual(published.filter((channel) => channel === SLOTS_CHANGED), [SLOTS_CHANGED]);
  // The same waits, read again, signal nothing.
  await readAgain(harness);
  assert.equal(published.filter((channel) => channel === SLOTS_CHANGED).length, 1);
  // visor_chief_tasks names the gallery slot, with each run's minutes.
  const listed = JSON.parse((await harness.callAgentTool("visor_chief_tasks", {}, { threadId: CHIEF })) as string) as { slots: { slot: string; state: string; task: string | null; minutes: number }[] };
  assert.deepEqual(
    listed.slots.map((run) => [run.slot, run.state, run.task, run.minutes]),
    [
      ["heavy", "waits", HOLDER, 1],
      ["gallery", "holds", null, 0],
      ["gallery", "waits", WAITER, 3],
    ],
  );

  // A run a task's session started, from a folder no task holds (a copy in /tmp), is named by that task.
  const holderOf = async (folder: string, thread: string) => {
    hold(gallery, `${holding!.pid}\t${folder}\tnode fast.mjs\t${thread}\n`, now);
    return (await readAgain(harness))[0]?.holder;
  };
  assert.equal(await holderOf(`${dir}/tmp-copy`, HOLDER), "Show Built pictures");
  const relisted = JSON.parse((await harness.callAgentTool("visor_chief_tasks", {}, { threadId: CHIEF })) as string) as { slots: { slot: string; state: string; task: string | null }[] };
  assert.equal(relisted.slots.find((run) => run.slot === "gallery" && run.state === "holds")?.task, HOLDER);
  // A thread that is no task is named by its title, and one this bb does not know by what the slot runs.
  assert.equal(await holderOf(`${dir}/elsewhere`, SESSION), "Draw the gallery by hand");
  assert.equal(await holderOf(`${dir}/elsewhere`, PRACTICE), "a gallery draw outside any task");
});

test("the slots are read on their own every 20 seconds, and a queue wakes the chief with no pane open", async (t) => {
  const dir = shop(t);
  const checkout = join(dir, "shop");
  git(checkout, "worktree", "add", "-q", "-b", "waiter", join(dir, "waiter"));
  const cache = join(dir, "cache");
  mkdirSync(cache);
  const before = { cache: process.env.XDG_CACHE_HOME, suite: process.env.HEAVY_SUITE };
  Object.assign(process.env, { XDG_CACHE_HOME: cache, HEAVY_SUITE });
  const runAs = () => spawn("bash", ["-c", "exec -a heavy-suite sleep 3600"], { stdio: "ignore" });
  const [elsewhere, waiting] = [runAs(), runAs()];
  t.after(() => {
    elsewhere.kill();
    waiting.kill();
    Object.assign(process.env, { XDG_CACHE_HOME: before.cache, HEAVY_SUITE: before.suite });
    if (before.cache === undefined) delete process.env.XDG_CACHE_HOME;
    if (before.suite === undefined) delete process.env.HEAVY_SUITE;
  });
  const lock = join(cache, "heavy-suite.lock");
  const queue = (run: typeof elsewhere, since: number) => `${lock}.q.1.${since}.${String(run.pid).padStart(10, "0")}`;
  const now = fixedNow(t, ["setTimeout"]);
  // Between two holders, the task's run waits behind a run no task holds.
  writeFileSync(queue(elsewhere, now - 7 * 60), `${dir}/elsewhere\tvitest run\n`);
  writeFileSync(queue(waiting, now - 6 * 60), `${join(dir, "waiter")}\tpnpm check\n`);
  const sent: string[] = [];
  const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<unknown>>;
  const { bb } = workHost(t, {
    experimental_callHostRpc: ({ method, input }: { method: string; input: unknown }) => handlers[method]!(input),
    sdk: {
      threads: listing({
        interactions: { list: async () => [] },
        get: async ({ threadId }: { threadId: string }) => ({ id: threadId, title: threadId, projectId: "proj_shop", environmentId: `env_${threadId}`, parentThreadId: threadId === CHIEF ? null : CHIEF, status: "idle", archivedAt: null, createdAt: 1 }),
        send: async ({ threadId, input }: { threadId: string; input: { text: string }[] }) => void sent.push(`${threadId}: ${input[0]!.text}`),
      }, () => join(dir, "waiter")),
      environments: { get: async ({ environmentId }: { environmentId: string }) => ({ id: environmentId, hostId: "host_1", path: join(dir, "waiter") }) },
      projects: { list: async () => [{ id: "proj_shop", name: "shop", sources: [{ type: "local_path", hostId: "host_1", path: checkout }] }] },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await bb.storage.kv.set("index", [WAITER]);
  await bb.storage.kv.set(`task:${WAITER}`, taskSchema.parse({}));
  await plugin(bb);
  // No run holds the slot at this read: the notice says so.
  const toChief = () => sent.filter((each) => each.startsWith(CHIEF) && / slot, the longest /.test(each));
  assert.deepEqual(toChief(), []);
  t.mock.timers.tick(SLOT_READ_MS);
  t.mock.timers.reset();
  await until(() => toChief(), (found) => found.length === 1, "the chief's notice from the timed read");
  assert.match(toChief()[0]!, /No run holds it at this read\./);
});
