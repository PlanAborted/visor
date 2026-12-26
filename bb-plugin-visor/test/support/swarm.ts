// A swarm on the real plugin: its lead's split waits, and the host runs for real, on a repo and the lead's worktree in a
// temporary folder.
import type { TestContext } from "node:test";
import { join } from "node:path";
import { makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import entry from "../../host.js";
import { taskSchema, type SplitPart, type Task } from "../../model/index.js";
import plugin from "../../server.js";
import { call, DRAWN, refusal, workHost } from "./host.js";
import { commit, git, tempDir } from "./repo.js";
import { until } from "./until.js";

export const CHIEF = "thr_chief";
export const LEAD = "thr_lead";
/** The lead of a second swarm, whose record a test stores. */
export const LEAD_2 = "thr_lead_2";
const isLead = (id: string | undefined) => id === LEAD || id === LEAD_2;
export const BRANCH = "swarm/thr_lead";
export const part = (name: string, needs: SplitPart["needs"] = []): SplitPart => ({ name, builds: `The ${name} serves the shop.`, repo: null, owns: [`src/${name}`], needs });
export const LANDED = { state: "landed", tries: 1, detail: null, commits: [], ranBy: null, stages: [], ahead: null, line: null, lines: [], at: 1 };

/**
 * A lead whose split waits on the user, in a worktree one commit ahead of the checkout's main. `stored` holds records the
 * plugin finds as it loads, a part's session among them at rest, `closed` the threads bb closed by then, `cut` that both repos hold the swarm's branch by then, and `projects` the setup of a repo by its folder's name.
 */
export async function swarmOn(t: TestContext, split: SplitPart[], settings: Record<string, unknown> = {}, project: Record<string, unknown> = {}, { stored = {}, closed = [], cut = false, projects = {} }: { stored?: Record<string, object>; closed?: string[]; cut?: boolean; projects?: Record<string, object> } = {}) {
  const dir = tempDir(t, "swarm-");
  const checkout = join(dir, "shop");
  const worktree = join(dir, "lead");
  git(dir, "init", "-q", "-b", "main", checkout);
  commit(checkout, "README.md", "one\n");
  git(checkout, "worktree", "add", "-q", "-b", "lead", worktree);
  commit(worktree, "AHEAD.md", "origin had this\n");
  const handlers = entry.handlers as unknown as Record<string, (input: unknown, context?: unknown) => Promise<unknown>>;
  const spawned: { projectId?: string; environment: unknown; prompt: string; parentThreadId?: string; title?: string }[] = [];
  const archived = new Set<string>(closed);
  /** Each notice, by the thread it reached. */
  const told: { threadId: string; text: string }[] = [];
  const failing = { spawn: false, meanwhile: async (_title?: string): Promise<void> => undefined };
  /** The rows of a thread's timeline: what the user typed there. */
  const typed = new Map<string, object[]>();
  const say = (id: string, text: string) => typed.set(id, [...(typed.get(id) ?? []), { kind: "conversation", role: "user", initiator: "user", text, createdAt: Date.now() + 1 }]);
  /** A thread's status when it is not the usual one, and a part's own worktree. */
  const status = new Map<string, "idle" | "active">();
  /** The background commands a thread still runs after its turn. */
  const background = new Map<string, number>();
  const worktrees = new Map<string, string>();
  const threadOf = (id: string) => ({
    ...makeThreadResponse({ id }),
    title: id, projectId: "proj_shop", environmentId: `env_${id}`, status: status.get(id) ?? (id === CHIEF || isLead(id) ? ("idle" as const) : ("active" as const)),
    parentThreadId: id === CHIEF ? null : isLead(id) ? CHIEF : LEAD, archivedAt: archived.has(id) ? 1 : null, createdAt: 1,
    activity: { activeBackgroundCommandCount: background.get(id) ?? 0, activeBackgroundAgentCount: 0 },
  });
  // A second project, whose repo the lead's task does not hold yet.
  const api = join(dir, "api");
  git(dir, "init", "-q", "-b", "main", api);
  commit(api, "README.md", "api\n");
  if (cut) for (const repo of [checkout, api]) git(repo, "branch", BRANCH);
  const { bb, harness } = workHost(t, {
    settings: { projects: JSON.stringify({ [dir]: { landing: "main", check: "true", quickCheck: "true", ...project }, ...Object.fromEntries(Object.entries(projects).map(([name, setup]) => [join(dir, name), setup])) }), resetAt: 0, ...settings },
    experimental_callHostRpc: ({ method, input }: { method: string; input: unknown }) => handlers[method]!(input, { experimental_paths: { dataDir: join(dir, "data") } }),
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => threadOf(threadId),
        list: async ({ threadIds, parentThreadId }: { threadIds?: string[]; parentThreadId?: string }) =>
          (threadIds ?? (parentThreadId === LEAD ? spawned.map((_, at) => `thr_new${at + 1}`) : [])).map(threadOf),
        interactions: { list: async () => [] },
        timeline: async ({ threadId }: { threadId: string }) => ({ rows: typed.get(threadId) ?? [], timelinePage: { olderCursor: null } }),
        context: async () => ({ usage: null }),
        update: async () => ({}),
        // bb archives a thread's children with it.
        archive: async ({ threadId }: { threadId: string }) => {
          for (const id of [threadId, ...(threadId === LEAD ? spawned.map((_, at) => `thr_new${at + 1}`) : [])]) archived.add(id);
          return {};
        },
        stop: async () => ({}),
        spawn: async (args: { environment: unknown; prompt: string; parentThreadId?: string }) => {
          // The plugin's own thread, which its notices come from, is no part.
          if (!isLead(args.parentThreadId)) return { id: "thr_plugin" };
          if (failing.spawn) throw new Error("bb took no thread");
          spawned.push(args);
          const id = `thr_new${spawned.length}`;
          await failing.meanwhile((args as { title?: string }).title);
          return { id };
        },
        send: async ({ threadId, input }: { threadId: string; input: { text: string }[] }) => (told.push({ threadId, text: input.map((each) => each.text).join("\n") }), {}),
      },
      environments: { get: async ({ environmentId }: { environmentId: string }) => ({ id: environmentId, hostId: "host_1", path: worktrees.get(environmentId.replace("env_", "")) ?? worktree, managed: true, isWorktree: true, isGitRepo: true, defaultBranch: "main" }) },
      projects: { list: async () => [{ id: "proj_shop", name: "shop", sources: [{ type: "local_path", hostId: "host_1", path: checkout }] }, { id: "proj_api", name: "Prices API", sources: [{ type: "local_path", hostId: "host_1", path: api }] }] },
    } as never,
  } as never);
  const body = {
    intent: "The shop shows its price list.", split,
    steps: [{ title: "Bring the parts together", owner: "claude" }],
    risk: { reversible: true, undo: "A revert undoes it.", reach: "One page." },
  };
  await bb.storage.kv.set("chief", { threadId: CHIEF });
  await bb.storage.kv.set(`task:${LEAD}`, taskSchema.parse({ intent: body.intent, tier: { level: "medium", why: "a swarm" }, swarm: { branch: BRANCH, split: [], threads: {} }, plan: { kind: "plan", version: 1, status: "waiting", body } }));
  for (const [id, record] of Object.entries(stored)) {
    await bb.storage.kv.set(`task:${id}`, { ...((await bb.storage.kv.get(`task:${id}`)) as object), ...record });
    if (id !== LEAD) status.set(id, "idle");
  }
  await bb.storage.kv.set("index", [LEAD, ...Object.keys(stored).filter((id) => id !== LEAD)]);
  await plugin(bb);
  const taskOf = async (id: string) => (await harness.callRpc("task_get", { threadId: id })) as Task;
  const settled = async () => {
    for (let turn = 0; turn < 300; turn += 1) await new Promise((resolve) => setImmediate(resolve));
  };
  /** Write a part's record as its session or a landing does, then tell the plugin of the change as bb's archive event does. */
  const change = async (id: string, more: object) => {
    await bb.storage.kv.set(`task:${id}`, { ...((await bb.storage.kv.get(`task:${id}`)) as object), ...more });
    await harness.emitThreadEvent("thread.archived", { thread: makeThreadResponse({ id }) } as never);
  };
  /** A session's turn ends: it rests, and bb says so. */
  const rest = async (id: string) => {
    status.set(id, "idle");
    await harness.emitThreadEvent("thread.idle", { thread: makeThreadResponse({ id }) } as never);
    await settled();
  };
  /** A started part works in a worktree of its own, cut from the swarm's branch. */
  const partTree = (name: string, id: string, repo = checkout) => {
    const path = join(dir, `tree-${name}`);
    git(repo, "worktree", "add", "-q", "-b", name, path, BRANCH);
    worktrees.set(id, path);
    return path;
  };
  const kept = async (id: string, more: object) => bb.storage.kv.set(`task:${id}`, { ...((await bb.storage.kv.get(`task:${id}`)) as object), ...more });
  const heard = (id: string) => told.filter((each) => each.threadId === id).map((each) => each.text);
  const tool = (name: string, input: object, threadId = LEAD) => call(harness, name, input, { threadId });
  const refused = (name: string, input: object, threadId = LEAD) => refusal(harness, name, input, { threadId });
  return {
    bb, say, status, background, rest, partTree, kept, heard, tool, refused,
    api, checkout, worktree, spawned, archived, told, failing, harness, taskOf, settled, change,
    approve: () => harness.callRpc("plan_decide", { threadId: LEAD, version: 1, decision: "approve", choices: [], note: null }),
    started: (count: number) => until(async () => spawned.length, (now) => now >= count, `${count} parts to start`),
    threads: async () => (await taskOf(LEAD)).swarm!.threads,
  };
}

export const STORE = part("store");
export const PAGE = part("page", [{ part: "store", step: "Serve the prices" }]);

export const DECISION = { plain: "Which money?", question: "Which currency does the store serve?", options: [{ label: "CAD", effect: "The page shows dollars." }, { label: "EUR", effect: "The page shows euros." }], reversible: true, status: "waiting", askedAt: 5 };
export const asks = (id: string, more: object = {}) => ({ decisions: [{ ...DECISION, id, ...more }] });
export const REPORT = {
  kind: "built", version: 1, status: "waiting", ran: [], ahead: ["shop"],
  body: { outcome: "The part works.", visible: false, ...DRAWN, doneWhen: [], risk: { reversible: true, undo: "A revert undoes it.", reach: "One page." } },
};
export const draft = (repo: string) => ({ repo, title: "feat: show the price list", why: "The shop shows no price.", changes: ["The shop lists its prices."], risk: { reversible: true, undo: "A revert undoes it.", reach: "One page." }, qa: [], reviewers: [], sections: [] });
export const DONE = [{ title: "Serve the prices", owner: "claude", state: "done" }];
