// The swarm domain: one task that several sessions build at once (model/split.ts). Its lead's plan holds the split. Once
// that plan is in force, the plugin cuts the swarm's branch from the lead's own commit and starts each part under the
// lead, on a worktree of that branch: at most SWARM_PARTS_MAX open at once, in the split's order, and a part that needs
// another's step only once that step is done. No turn of the lead starts a part.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { SWARM_PARTS_MAX, type SplitPart, type Swarm, type Task, type Tier } from "../../model/index.js";
import { messageOf, type Kernel } from "../../kernel/index.js";
import { hasLanded } from "../../read/move.js";
import { givesOf, NeedState, partBrief } from "../../read/split.js";
import { worktreeFrom, type TaskStart } from "../sessions/index.js";
import type { Tasks } from "../tasks/index.js";

/** The tier a part starts at: its split was approved, so its own plan is a light one. */
const PART_TIER: Tier = { level: "light", why: "one part of a swarm, whose approved split says what it builds" };

export interface SwarmDeps {
  readTask: Tasks["readTask"];
  updateTask: Tasks["updateTask"];
  /** A part's thread as bb lists it now, and its task (the tasks domain). */
  waitTarget: Tasks["waitTargetOf"];
  /** The machine and folder a thread works in (the repos domain). */
  placeOf(threadId: string): Promise<{ hostId: string; path: string }>;
  /** Cut the swarm's branch from a worktree's own commit, unless the repo holds it already (the host's swarmBranch). */
  cutBranch(at: { hostId: string; worktree: string; branch: string }): Promise<unknown>;
  /** Start a task, and answer its thread (the sessions domain). */
  startTask(start: TaskStart): Promise<string>;
  notice: Kernel["notice"];
}

type Need = SplitPart["needs"][number];

export function createSwarm(bb: BbPluginApi, deps: SwarmDeps) {
  /** Whether a started part still builds: open, and not in the swarm's branch yet. */
  async function builds(threadId: string): Promise<boolean> {
    const { thread, task } = await deps.waitTarget(threadId);
    return Boolean(thread && thread.archivedAt == null && task && !hasLanded(task));
  }

  /** Where the step a part needs stands: open too while its part has not started, or closed without landing. */
  async function needState({ threads }: Swarm, need: Need): Promise<NeedState> {
    const threadId = threads[need.part];
    if (!threadId) return NeedState.open;
    const target = await deps.waitTarget(threadId);
    if (target.task && hasLanded(target.task)) return NeedState.landed;
    if (!target.thread || target.thread.archivedAt != null) return NeedState.open;
    return target.task?.steps.some((step) => step.title === need.step && step.state === "done") ? NeedState.done : NeedState.open;
  }

  /** Where each step a part needs stands, or null while one is still to come. */
  async function needsMet(swarm: Swarm, part: SplitPart): Promise<Map<Need, NeedState> | null> {
    const states = new Map<Need, NeedState>();
    for (const need of part.needs) {
      const state = await needState(swarm, need);
      if (state === NeedState.open) return null;
      states.set(need, state);
    }
    return states;
  }

  /** Start one part under its lead, on a worktree of the swarm's branch, and keep its thread on the lead's record. */
  async function startPart(leadId: string, lead: Task, swarm: Swarm, part: SplitPart, states: ReadonlyMap<Need, NeedState>): Promise<Swarm> {
    if (part.repo) throw new Error(`it changes ${part.repo}, and a part starts only in the lead's own repo`);
    const { hostId, path } = await deps.placeOf(leadId);
    await deps.cutBranch({ hostId, worktree: path, branch: swarm.branch });
    const { projectId } = await bb.sdk.threads.get({ threadId: leadId });
    const threadId = await deps.startTask({
      projectId,
      kind: "change",
      tier: PART_TIER,
      environment: worktreeFrom(hostId, swarm.branch),
      title: part.name,
      ask: partBrief(swarm, part.name, lead.intent, (need) => states.get(need)!),
      part: {
        lead: leadId,
        branch: swarm.branch,
        name: part.name,
        repo: part.repo,
        owns: part.owns,
        gives: givesOf(swarm.split, part.name),
        needs: [...new Set(part.needs.map((need) => need.part))].map((name) => ({ part: name, thread: swarm.threads[name]! })),
      },
    });
    const written = await deps.updateTask(leadId, (latest) => ({ ...latest, swarm: latest.swarm && { ...latest.swarm, threads: { ...latest.swarm.threads, [part.name]: threadId } } }));
    return written.swarm ?? swarm;
  }

  /** What each lead was told of a part that could not start: a try at each later change tells it no second time. */
  const told = new Set<string>();
  async function tellFailed(leadId: string, part: string, why: string): Promise<void> {
    const key = `${leadId}:${part}:${why}`;
    if (told.has(key)) return;
    told.add(key);
    bb.log.warn(`the part ${part} of ${leadId} not started: ${why}`);
    await deps.notice(leadId, {
      title: `The part ${part} did not start`,
      lines: [why],
      next: "The plugin tries again at the next change of the swarm. Fix what stops it, or change the split.",
    });
  }

  /** Start each part of a lead's split that can run now. */
  async function start(leadId: string): Promise<void> {
    const lead = await deps.readTask(leadId);
    // Only a plan in force starts parts: one that waits, or that the user took back, may no longer hold this split.
    if (!lead?.swarm || lead.plan?.status !== "approved" || lead.hold || hasLanded(lead)) return;
    const { thread } = await deps.waitTarget(leadId);
    if (!thread || thread.archivedAt != null) return;
    let swarm = lead.swarm;
    let open = 0;
    for (const threadId of Object.values(swarm.threads)) if (await builds(threadId)) open += 1;
    for (const part of swarm.split) {
      if (open >= SWARM_PARTS_MAX) return;
      if (swarm.threads[part.name]) continue;
      const states = await needsMet(swarm, part);
      if (!states) continue;
      try {
        swarm = await startPart(leadId, lead, swarm, part, states);
        open += 1;
      } catch (cause) {
        await tellFailed(leadId, part.name, messageOf(cause));
      }
    }
  }

  let turn: Promise<void> = Promise.resolve();
  /** One start at a time: each reads the threads the one before it kept, so no part starts twice. */
  function startReady(leadId: string): Promise<void> {
    turn = turn.then(() => start(leadId)).catch((cause: unknown) => bb.log.error(`the parts of ${leadId} not started: ${messageOf(cause)}`));
    return turn;
  }

  /** A task changed (its plan, a step, its landing, its hold, its thread): start what that lets start in its swarm. */
  async function changed(threadId: string): Promise<void> {
    const task = await deps.readTask(threadId);
    const leadId = task?.swarm ? threadId : task?.part?.lead;
    if (leadId) await startReady(leadId);
  }
  // A part that closes frees its place.
  for (const event of ["thread.archived", "thread.deleted"] as const) {
    bb.events.on(event, ({ thread }) => void changed(thread.id).catch((cause: unknown) => bb.log.warn(`the swarm of ${thread.id} not read: ${messageOf(cause)}`)));
  }

  /** What changed while the plugin was not loaded sent no event: each open lead is read once. */
  async function startAll(threadIds: readonly string[]): Promise<void> {
    for (const threadId of threadIds) {
      await deps
        .readTask(threadId)
        .then((task) => (task?.swarm ? startReady(threadId) : undefined))
        .catch((cause: unknown) => bb.log.warn(`the swarm of ${threadId} not read at load: ${messageOf(cause)}`));
    }
  }

  return { startReady, changed, startAll };
}
