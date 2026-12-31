// A light task on a project that lands on main, on the SDK's fake host, whose host calls run the
// plugin's own host on real repos in a temporary folder: its session reports what was built, and the user accepts it.
import type { TestContext } from "node:test";
import { join } from "node:path";
import { makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import type { Task } from "../../model/index.js";
import entry from "../../host.js";
import plugin from "../../server.js";
import { commit, fixture, git } from "./repo.js";
import { BRIEF, DRAWN, GROUNDING, call, workHost } from "./host.js";
import { until } from "./until.js";

export { until };

export const TASK = "thr_task";
/** The title of the one commit main gets, as each report gives it unless its test names another. */
export const LAND_TITLE = "shop - show the price list";
/** The project's main checkout, shop, with one commit on main. */
const shop = fixture("landing-", (dir) => {
  git(dir, "init", "-q", "-b", "main", "shop");
  commit(join(dir, "shop"), "README.md", "one\ntwo\nthree\n");
});

/**
 * The longest a wait on the host lasts here, by its method. The plugin asks again after each answer that finds the work
 * still running, so a short wait changes no outcome, but for the one wait after it stopped a landing past its time
 * (LAND_STOP_WAIT_MS), which it asks once: a test of that stop must raise this first. A landing's wait answers at its end or after the 5 s the plugin asks
 * for, which a test of a middle stage would sit out. A check's wait looks every 250 ms, which each report would sit out.
 */
const LOOK_MS: Partial<Record<string, number>> = { landWait: 100, checkWait: 25 };

/** Whether bb lists the task's thread, as it does for every thread; off, the plugin reads no open task when it loads. */
let listsThreads = false;
/** Have bb list the task's thread from now on, as a reload of the plugin then reads its task as open; t.after turns it off. */
export function listThreads(t: TestContext): void {
  listsThreads = true;
  t.after(() => (listsThreads = false));
}
/** The task's session as bb reports it: its status, and how many background commands of its own still run. */
export interface Session {
  status: "idle" | "active";
  background: number;
}

/** A light task on a project that lands on main: its main checkout, its worktree, and the plugin. */
export async function taskOnMain(
  t: TestContext,
  steps: unknown[] = [{ title: "Show the price list", owner: "claude", check: "The list loads." }],
  /** Stands in for the host's answer to a call; real runs the host's own handler. */
  hostCall?: (method: string, input: { job?: string }, real: (input: unknown) => Promise<unknown>) => unknown,
  /** The project's checks in the projects setting, with its land command and crunch mode. */
  checks: { check: string; quickCheck?: string; land?: string; crunch?: boolean; tracker?: unknown; landTitle?: unknown } = { check: "true" },
  /** The setup of a repo beside the shop, by its folder's name. */
  beside: Record<string, object> = {},
) {
  /** What the plugin sent the session, each message as one text. */
  const sent: string[] = [];
  /** How long each of the plugin's waits on a landing asked the host to take, before LOOK_MS cut it. */
  const landWaits: number[] = [];
  const session: Session = { status: "idle", background: 0 };
  const threadOf = (threadId: string) => ({ id: threadId, projectId: "proj_shop", environmentId: "env_1", title: threadId, status: threadId === TASK ? session.status : ("idle" as const) });
  const listed = (threadId: string) => ({
    ...makeThreadResponse(threadOf(threadId)),
    activity: { activeBackgroundCommandCount: threadId === TASK ? session.background : 0, activeBackgroundAgentCount: 0 },
  });
  /** What the user did in the task's thread, their words and their stop, as bb's timeline rows. */
  const typed: Record<string, string | number>[] = [];
  const dir = shop(t);
  const checkout = join(dir, "shop");
  const worktree = join(dir, "task");
  git(checkout, "worktree", "add", "-q", "-b", "task", worktree);
  const handlers = entry.handlers as unknown as Record<string, (input: unknown) => Promise<unknown>>;
  const { bb, harness } = workHost(t, {
    // No context reset: a reset asked at the plan would hold the send-on until the session's turn ends.
    settings: { projects: JSON.stringify({ [dir]: { landing: "main", ...checks }, ...Object.fromEntries(Object.entries(beside).map(([name, setup]) => [join(dir, name), setup])) }), resetAt: 0 },
    experimental_callHostRpc: ({ method, input: asked }: { method: string; input: { job?: string; waitMs?: number } }) => {
      const answer = (input: typeof asked) => (hostCall ? hostCall(method, input, handlers[method]!) : handlers[method]!(input));
      const look = LOOK_MS[method];
      if (look === undefined) return answer(asked);
      if (method === "landWait") landWaits.push(asked.waitMs!);
      return answer({ ...asked, waitMs: Math.min(asked.waitMs!, look) });
    },
    sdk: {
      threads: {
        get: async ({ threadId }: { threadId: string }) => threadOf(threadId),
        update: async () => ({}),
        // Once a test lists its threads, a reload of the plugin reads its task as open. A background command lists the task's
        // thread too, as the read of the session's background work names it.
        list: async ({ threadIds }: { threadIds?: string[] }) =>
          listsThreads || session.background > 0 ? (threadIds ?? []).map(listed) : [],
        send: async ({ input }: { input: { text: string }[] }) => {
          sent.push(input.map((each) => each.text).join("\n"));
          return {};
        },
        timeline: async () => ({ rows: typed, timelinePage: { olderCursor: null } }),
      },
      environments: { get: async () => ({ id: "env_1", hostId: "host_1", path: worktree, defaultBranch: "main" }) },
      projects: { list: async () => [{ id: "proj_shop", name: "shop", sources: [{ type: "local_path", hostId: "host_1", path: checkout }] }] },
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
      steps,
      changesData: false, renames: [], realSystems: [],
      ...DRAWN, risk: { reversible: true, undo: "A revert undoes it.", reach: "One page." },
      stakes: { approachOpen: false, wideReach: false },
    },
    { threadId: TASK },
  );
  await call(harness, "visor_step", { number: 1, state: "done", proof: "Opened the page and saw the list." }, { threadId: TASK });

  const taskNow = async () => (await harness.callRpc("task_get", { threadId: TASK })) as Task;
  /** The session's Built report, as visor_report_built takes it, with the fields a test adds. */
  const reported = (extra: Record<string, unknown> = {}) => ({
    drafts: [],
    outcome: "The shop shows its price list.",
    result: [{ what: "The price list", now: "Each price on one page", was: "No page" }],
    approach: ["The page reads the prices from the shop."],
    changes: [{ text: "The page lists each price." }],
    tryIt: ["Open the shop."],
    visible: false,
    doneWhen: [{ line: 1, met: true, proof: "The page listed each price.", evidence: [{ kind: "run", command: "curl -s localhost:3000/prices", output: "coffee 2.00" }] }],
    checks: [{ command: "true", passed: true, saw: "It passed." }],
    reviewedBy: [{ agent: "verification-skeptic", verdict: "Holds." }],
    ...DRAWN,
    landTitle: LAND_TITLE,
    ...extra,
  });
  /** The session's Built report, which the plugin checks on the worktree's last commit, until it is recorded. */
  const report = async (extra: Record<string, unknown> = {}) => {
    await call(harness, "visor_report_built", reported(extra), { threadId: TASK });
    // The plugin takes the report at once and records it once its check, in the background, passed.
    const settled = await until(taskNow, (task) => task.checking?.state !== "running", "the report's check");
    if (settled.checking?.state === "refused") throw new Error(`the report was refused: ${settled.checking.outcome}`);
    return settled.built!.version;
  };
  /** The user's Accept, and the landing it starts, until that landing ends. */
  const accept = async (version: number) => {
    await harness.callRpc("built_decide", { threadId: TASK, version, decision: "approve", drifts: [], note: null });
    return until(async () => (await taskNow()).land?.state, (state) => state === "landed" || state === "stopped" || state === "blocked", "the landing's end");
  };
  /** The user types a message in the task's thread. */
  const say = (text: string) => typed.push({ kind: "conversation", role: "user", initiator: "user", text, createdAt: Date.now() });
  /** The user's stop press in the task's thread, as bb's timeline row. */
  const stop = () => typed.push({ kind: "system", systemKind: "operation", operationKind: "thread-interrupted", status: "completed", createdAt: Date.now() });
  return { checkout, worktree, harness, taskNow, reported, report, accept, sent, bb, say, stop, session, landWaits };
}
