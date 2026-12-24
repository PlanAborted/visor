// A group: several tasks that build one thing at once. The chief's start checks the written split, cuts each part's
// worktree from the group's own branch, ties what a part needs as waits, and keeps the last task until every part landed.
// The host's branch cut runs for real, on a repo in a temporary folder.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import entry from "../host.js";
import { landsOn, storedTaskSchema, taskSchema, type SplitPart, type Task } from "../model/index.js";
import { givesRefusal, splitProblem } from "../read/split.js";
import { readWaitEnd } from "../read/waits.js";
import plugin from "../server.js";
import { call, refusal, workHost } from "./support/host.js";
import { commit, git, tempDir } from "./support/repo.js";
import { TASK, taskOnMain } from "./support/task-on-main.js";

const CHIEF = "thr_chief";
const ASK = "Build the price list with several tasks at once";
const BRANCH = "swarm/price-list";
const part = (name: string, owns: string[], needs: SplitPart["needs"] = []): SplitPart => ({ name, builds: `The ${name}.`, owns, needs });
/** The page takes the store's commits, and the search rests on neither. */
const SPLIT = [part("store", ["src/store"]), part("page", ["src/page"], [{ part: "store", step: "Serve the prices" }]), part("search", ["src/search"])];

test("a split is refused when two parts claim one file with no order between them, and each other fault is named", () => {
  assert.equal(splitProblem(SPLIT), null);
  assert.match(splitProblem([part("store", ["src/store"]), part("page", ["src/store/prices.ts", "src/page"])])!, /store and page both claim src\/store:/);
  assert.match(splitProblem([part("page", ["src/store/prices.ts"]), part("store", ["src/store"])])!, /both claim src\/store\/prices\.ts/);
  assert.equal(splitProblem([part("a", ["src/store"]), part("b", ["src/store-page"])]), null, "a longer name is no folder inside");
  // One that needs the other, through a third, comes after it: they never change the file at once.
  assert.equal(splitProblem([part("a", ["x"]), part("b", ["y"], [{ part: "a", step: "A" }]), part("c", ["x"], [{ part: "b", step: "B" }])]), null);
  assert.match(splitProblem([part("a", ["x"], [{ part: "z", step: "Z" }]), part("b", ["y"])])!, /a needs z, which is no part/);
  assert.match(splitProblem([part("a", ["x"], [{ part: "b", step: "B" }]), part("b", ["y"], [{ part: "a", step: "A" }])])!, /no order builds them/);
  assert.match(splitProblem([part("a", ["x"]), part("a", ["y"])])!, /Two parts are named a/);
  assert.match(splitProblem([part("a", ["x"])])!, /two parts at least/);
});

test("a wait on a part's step holds while that part has no plan, and ends once the step is done", () => {
  const at = (steps: object[]) => ({ thread: { archivedAt: null }, task: taskSchema.parse({ steps }) });
  const wait = { until: "step" as const, step: "Serve the prices" };
  assert.equal(readWaitEnd(wait, at([])), null);
  assert.equal(readWaitEnd(wait, at([{ title: "Serve the prices", owner: "claude", state: "doing" }])), null);
  assert.match(readWaitEnd(wait, at([{ title: "Serve the prices", owner: "claude", state: "done" }]))!, /marked its step/);
  assert.match(readWaitEnd(wait, at([{ title: "Another step", owner: "claude" }]))!, /dropped its step/);
});

/** A chief on a project whose folder is a real repo, with the threads its starts made. */
async function chiefOn(t: TestContext, project: Record<string, unknown> = { landing: "main", check: "true", quickCheck: "true" }, settings: Record<string, unknown> = {}) {
  const repo = join(tempDir(t, "group-"), "shop");
  git(join(repo, ".."), "init", "-q", "-b", "main", repo);
  commit(repo, "README.md", "one\n");
  const spawned: { environment: unknown; prompt: string }[] = [];
  const archived = new Set<string>();
  const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<unknown>>;
  const threadOf = (id: string) => ({ id, title: id, projectId: "proj_shop", environmentId: null, parentThreadId: id === CHIEF ? null : CHIEF, status: "idle", archivedAt: archived.has(id) ? 1 : null, createdAt: 1 });
  const { bb, harness } = workHost(t, {
    settings: { projects: JSON.stringify({ [repo]: project }), ...settings },
    experimental_callHostRpc: ({ method, input }: { method: string; input: unknown }) => handlers[method]!(input),
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => threadOf(threadId),
        list: async ({ threadIds = [] }: { threadIds?: string[] }) => threadIds.map(threadOf),
        timeline: async () => ({ rows: [{ kind: "conversation", role: "user", initiator: "user", senderThreadId: null, text: ASK, createdAt: 1 }], timelinePage: { olderCursor: null } }),
        update: async () => ({}),
        spawn: async (args: { environment: unknown; prompt: string }) => (spawned.push(args), { id: `thr_new${spawned.length}` }),
        send: async () => ({}),
      },
      projects: { list: async () => [{ id: "proj_shop", name: "shop", sources: [{ type: "local_path", hostId: "host_1", path: repo, isDefault: true }] }] },
    } as never,
  });
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await plugin(bb);
  const input = (group: object, more: object = {}) => ({ goal: { fit: "none" }, project: "shop", title: "Build a part", summary: "The shop shows its price list.", ask: "Build it", kind: "change", quote: ASK, group: { branch: BRANCH, ...group }, ...more });
  const start = (group: object, more?: object) => call(harness, "visor_chief_start", input(group, more), { threadId: CHIEF });
  const refused = (group: object, more?: object) => refusal(harness, "visor_chief_start", input(group, more), { threadId: CHIEF });
  const taskOf = async (id: string) => (await harness.callRpc("task_get", { threadId: id })) as Task;
  /** The task's report was accepted and landed on the group's branch. */
  const landed = async (id: string) => {
    const held = (await bb.storage.kv.get(`task:${id}`)) as object;
    await bb.storage.kv.set(`task:${id}`, { ...held, land: { state: "landed", tries: 1, detail: null, commits: [], ranBy: null, stages: [], ahead: null, line: null, lines: [], at: 1 } });
  };
  return { repo, spawned, archived, start, refused, taskOf, landed };
}

test("a group's parts start on their own branch with their brief and waits, and its last task only once each landed", async (t) => {
  const { repo, spawned, start, refused, taskOf, landed } = await chiefOn(t);
  const main = git(repo, "rev-parse", "main");
  assert.match(await refused({ part: "store" }), /give its split/);
  assert.match(await refused({ part: "store", split: [part("store", ["src"]), part("page", ["src/page"])] }), /both claim src:/);
  assert.equal(git(repo, "branch", "--list", BRANCH), "", "a refused split cuts no branch");
  assert.match(await refused({ part: "page", split: SPLIT }), /page needs store: start that part first/);

  assert.match(await start({ part: "store", split: SPLIT }), /thr_new1\. It builds the part store, and lands on swarm\/price-list\./);
  assert.equal(git(repo, "rev-parse", BRANCH), main);
  const cut = { type: "host", hostId: "host_1", workspace: { type: "managed-worktree", baseBranch: { kind: "named", name: BRANCH } } };
  assert.deepEqual(spawned[0]!.environment, cut);
  assert.deepEqual((await taskOf("thr_new1")).group, { branch: BRANCH, part: "store", owns: ["src/store"], gives: ["Serve the prices"], needs: [] });
  assert.match(spawned[0]!.prompt, /Change only `src\/store`/);
  assert.match(spawned[0]!.prompt, /Another part waits on your step "Serve the prices"/);
  assert.match(await refused({ part: "store" }), /The part store runs already/);
  assert.match(await refused({ part: "page", split: SPLIT }), /has its split already/);

  assert.match(await start({ part: "page" }), /It waits on store's step "Serve the prices"/);
  assert.deepEqual((await taskOf("thr_new2")).waits.map(({ on, until, step }) => ({ on, until, step })), [{ on: "thr_new1", until: "step", step: "Serve the prices" }]);
  assert.match(spawned[1]!.prompt, /store \(thr_new1\): The store\. It owns `src\/store`/);
  assert.match(await refused({ part: null }), /search is not started/);
  await start({ part: "search" });
  assert.deepEqual((await taskOf("thr_new3")).waits, []);
  await landed("thr_new1");
  await landed("thr_new2");
  assert.match(await refused({ part: null }), /search \(::task\{id="thr_new3"\}\) is still open/);
  await landed("thr_new3");

  assert.match(await start({ part: null }), /last task of the group on swarm\/price-list, and brings it to main/);
  assert.deepEqual(spawned[3]!.environment, cut);
  assert.equal((await taskOf("thr_new4")).group, null, "the last task lands on main");
  assert.match(await refused({ part: null }), /last task runs already/);
  assert.equal(spawned.length, 4);
});

test("a part closed without landing holds the last task up no more, which is told so, and starts again only while no last task runs", async (t) => {
  const { spawned, archived, start, refused, landed } = await chiefOn(t);
  const two = [part("store", ["src/store"]), part("page", ["src/page"])];
  await start({ part: "store", split: two });
  await start({ part: "page" });
  archived.add("thr_new1");
  await landed("thr_new2");
  await start({ part: null });
  assert.match(spawned[2]!.prompt, /The store\. It closed without landing/);
  assert.doesNotMatch(spawned[2]!.prompt, /The page\. It closed/);
  assert.match(await refused({ part: "store" }), /last task runs, and brings the branch to main without this part/);
  archived.add("thr_new3");
  assert.match(await start({ part: "store" }), /start a new last task once it landed/);
});

test("a part that rests on a dropped one and never started holds the last task up no more, and a landed part never starts again", async (t) => {
  const { spawned, archived, start, refused, landed } = await chiefOn(t);
  await start({ part: "store", split: SPLIT });
  await start({ part: "search" });
  await landed("thr_new2");
  assert.match(await refused({ part: null }), /page is not started/);
  assert.match(await refused({ part: "search" }), /search landed on the group's branch already/);
  archived.add("thr_new1");
  await start({ part: null });
  assert.match(spawned[2]!.prompt, /The page\. It never started, as a part it needs was dropped/);
});

test("a part started again takes over the waits on its first thread, and one that needs it cannot start in between", async (t) => {
  const { archived, start, refused, taskOf } = await chiefOn(t);
  await start({ part: "store", split: SPLIT });
  await start({ part: "page" });
  archived.add("thr_new1").add("thr_new2");
  assert.match(await refused({ part: "page" }), /page needs store: start that part first/);
  archived.delete("thr_new2");
  await start({ part: "store" });
  const page = await taskOf("thr_new2");
  assert.deepEqual(page.waits.map((wait) => wait.on), ["thr_new3"]);
  assert.deepEqual(page.group?.needs, [{ part: "store", thread: "thr_new3" }]);
});

test("a part whose needed part landed starts with no wait, on a branch that holds the commits", async (t) => {
  const { spawned, start, taskOf, landed } = await chiefOn(t);
  await start({ part: "store", split: SPLIT });
  await landed("thr_new1");
  assert.doesNotMatch(await start({ part: "page" }), /It waits on/);
  assert.deepEqual((await taskOf("thr_new2")).waits, []);
  assert.match(spawned[1]!.prompt, /They landed on `swarm\/price-list`, so your branch holds them/);
  assert.doesNotMatch(spawned[1]!.prompt, /tied a wait|worktree list/);
});

test("a group refuses a branch that holds commits main lacks, and takes one main holds whole", async (t) => {
  const { repo, start, refused } = await chiefOn(t);
  git(repo, "checkout", "-q", "-b", BRANCH);
  commit(repo, "OLD.md", "old\n");
  git(repo, "checkout", "-q", "main");
  assert.match(await refused({ part: "store", split: SPLIT }), /holds commits main lacks/);
  git(repo, "branch", "-f", BRANCH, "main");
  commit(repo, "NEW.md", "new\n");
  assert.match(await start({ part: "store", split: SPLIT }), /It builds the part store/);
  assert.equal(git(repo, "rev-parse", BRANCH), git(repo, "rev-parse", "main"), "a branch left behind main starts from main as it is now");
});

test("a part reports only once each part it needs landed", async (t) => {
  const { worktree, bb, checkout, report } = await taskOnMain(t);
  git(checkout, "branch", BRANCH);
  const stored = (await bb.storage.kv.get(`task:${TASK}`)) as object;
  await bb.storage.kv.set(`task:${TASK}`, { ...stored, group: { branch: BRANCH, part: "page", owns: ["src/page"], gives: [], needs: [{ part: "store", thread: "thr_store" }] } });
  commit(worktree, "PRICES.md", "a price\n");
  const store = { land: null as unknown };
  await bb.storage.kv.set("task:thr_store", taskSchema.parse(store));
  await assert.rejects(report(), /store \(thr_store\), not landed on swarm\/price-list yet/);
  await bb.storage.kv.set("task:thr_store", taskSchema.parse({ land: { state: "landed", tries: 1, detail: null, commits: [], ranBy: null, stages: [], ahead: null, line: null, lines: [], at: 1 } }));
  assert.ok((await report()) > 0);
});

test("a stored group that cannot be read never reads as a task that lands on main", () => {
  const read = (group: unknown) => storedTaskSchema.shape.group.parse(group);
  assert.equal(read(undefined), null);
  assert.equal(read(null), null);
  assert.equal(landsOn({ group: read({ branch: BRANCH }) }), "visor-unread-group");
});

test("starts of one group that come together run one after another", async (t) => {
  const { start, taskOf } = await chiefOn(t);
  const [, second] = await Promise.all([start({ part: "store", split: SPLIT }), start({ part: "page" })]);
  assert.match(second, /It waits on store's step/);
  assert.equal((await taskOf("thr_new2")).group?.part, "page");
});

test("a group runs only on a project that lands on main with a quick check, and the chief hears when its parts pass the session cap", async (t) => {
  const pulls = await chiefOn(t, { landing: "pull-request", check: "true", quickCheck: "true" });
  assert.match(await pulls.refused({ part: "store", split: SPLIT }), /only in a project that lands on main/);
  const whole = await chiefOn(t, { landing: "main", check: "true" });
  assert.match(await whole.refused({ part: "store", split: SPLIT }), /names no quickCheck/);
  const capped = await chiefOn(t, undefined, { sessionCap: 2 });
  assert.match(await capped.refused({ part: "store", split: SPLIT }, { kind: "answer" }), /group starts only a change task/);
  assert.match(await capped.refused({ branch: "main", part: "store", split: SPLIT }), /never on main/);
  assert.match(await capped.start({ part: "store", split: SPLIT }), /3 parts and the session cap is 2/);
});

test("a part's plan is refused until it names the step another part waits on", async (t) => {
  assert.equal(givesRefusal(["Serve the prices"], ["Serve the prices", "Show them"]), null);
  const { harness, bb } = await taskOnMain(t);
  const stored = (await bb.storage.kv.get(`task:${TASK}`)) as Record<string, unknown> & { plan: { body: Record<string, unknown> } };
  await bb.storage.kv.set(`task:${TASK}`, { ...stored, group: { branch: BRANCH, part: "store", owns: ["src/store"], gives: ["Serve the prices"], needs: [] } });
  const { diagram: _diagram, ...body } = stored.plan.body;
  assert.match(await refusal(harness, "visor_propose_plan", { ...body, revision: "The page waits." }, { threadId: TASK }), /your step "Serve the prices": give the plan a step with exactly that title/);
});
