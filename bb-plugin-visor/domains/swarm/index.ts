// The swarm domain: one task that several sessions build at once (model/split.ts). Its lead's plan holds the split. Once
// that plan is in force, the plugin cuts the swarm's branch from the lead's own commit and starts each part under the
// lead, on a worktree of that branch: at most SWARM_PARTS_MAX open at once, in the split's order, and a part that needs
// another's step only once that step is done. A part of another repo starts in that repo's project, on a branch of the
// same name cut there. No turn of the lead starts a part. What a part asks, reports or stops on
// goes to the lead (wake.ts), which decides it with its own tools (tools.ts), never to the user or the chief. Once main
// holds the swarm's work and its parts are closed, the plugin deletes its branch.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { SWARM_PARTS_MAX, type Hold, type SplitPart, type Swarm, type Task, type Tier } from "../../model/index.js";
import { messageOf, serial, typedWords, type Kernel, type Notice } from "../../kernel/index.js";
import { asksOf } from "../../read/asks.js";
import { hasLanded } from "../../read/move.js";
import { withoutAsked } from "../../read/takeback.js";
import { keepingNeeds, NeedState, outsideRefusal, partBrief, partChanges, partOf, partsLeft } from "../../read/split.js";
import { worktreeFrom, type TaskStart } from "../sessions/index.js";
import type { Repos } from "../repos/index.js";
import type { Tasks } from "../tasks/index.js";
import { createSwarmHolds } from "./holds.js";
import { handedOverWhole, reposOnMain } from "./rules.js";
import { LEAD_TOOLS, registerLeadTools, type LeadHandlers } from "./tools.js";
import { createLeadWake } from "./wake.js";

/** The tier a part starts at: its split was approved, so its own plan is a light one. */
const PART_TIER: Tier = { level: "light", why: "one part of a swarm, whose approved split says what it builds" };

export interface SwarmDeps {
  readTask: Tasks["readTask"];
  updateTask: Tasks["updateTask"];
  /** A part's thread as bb lists it now, and its task (the tasks domain). */
  waitTarget: Tasks["waitTargetOf"];
  /** Where a part starts from: the lead's own worktree of its repo, null for the lead's own repo (the repos domain). */
  leadPlace(leadId: string, repo: string | null): Promise<{ projectId: string; hostId: string; worktree: string }>;
  /** The machine and folder a thread works in (the repos domain). */
  placeOf(threadId: string): Promise<{ hostId: string; path: string }>;
  /** Each repo's main checkout by its name (the repos domain). */
  checkouts: Repos["checkouts"];
  /** Cut the swarm's branch from a worktree's own commit, unless the repo holds it already (the host's swarmBranch). */
  cutBranch(at: { hostId: string; worktree: string; branch: string }): Promise<unknown>;
  /** Delete the swarm's branch from a repo's main checkout, and answer the commit it was on, null when it held none (the host's dropSwarmBranch). */
  dropBranch(at: { hostId: string; checkout: string; branch: string }): Promise<string | null>;
  /** Start a task, and answer its thread (the sessions domain). */
  startTask(start: TaskStart): Promise<string>;
  notice: Kernel["notice"];
  /** Each file a worktree's commits change since they left a branch (the host's changedSince). */
  changedSince(at: { hostId: string; worktree: string; branch: string }): Promise<string[]>;
  /** Run a pane's decision as the lead's, with its reason. */
  asLead<T>(reason: string, work: () => Promise<T>): Promise<T>;
  /** What a lead decides on a part, as the panes decide it. */
  handlers: LeadHandlers;
  /** Whether a session rests on background work of its own (the sessions domain). */
  waitsOnBackground(threadId: string): Promise<boolean>;
  /** Whether a thread's context is about to be cleared: a notice sent now would go with it (the sessions domain). */
  resetAsked(threadId: string): Promise<boolean>;
  /** A task's move changed while its session rests: send it on, or wake who takes the move (the sessions domain). */
  moved(threadId: string): Promise<void>;
  /** Whether a hold is the session cap's, which frees a place and says nothing of the task (the chief domain). */
  isCapHold(hold: Hold): boolean;
  /** Stop a held part's merge, and read its rest again once the hold ends (the landing domain). */
  stopLanding(threadId: string): Promise<unknown>;
  landRested(threadId: string): void;
  /** Forget the move a session was last sent on, so the same move is sent again (the sessions domain). */
  forgetSent(threadId: string): Promise<void>;
  /** Close a task, refused while its worktree holds work unless anyway (the tasks domain). */
  closeTask: Tasks["closeTask"];
  /** Tell the chief about a task of its own. */
  notifyChief(threadId: string, content: Notice): Promise<void>;
}

type Need = SplitPart["needs"][number];
/** Up to when the lead heard what the user typed in a part. */
const heardKey = (partThread: string) => `swarm-heard:${partThread}`;

export function createSwarm(bb: BbPluginApi, deps: SwarmDeps) {
  const wake = createLeadWake(bb, deps);
  const holds = createSwarmHolds(bb, deps);
  registerLeadTools(bb, deps, wake, { holds, take });
  /** The threads that lead a swarm: bb asks for a session's tools with no wait, so they are kept here (load, changed). */
  const leads = new Set<string>();

  /** Whether a thread is archived in bb, or gone from it. */
  const closedIn = ({ thread }: Awaited<ReturnType<SwarmDeps["waitTarget"]>>) => !thread || thread.archivedAt != null;
  const isClosed = async (threadId: string) => closedIn(await deps.waitTarget(threadId));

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
    const { projectId, hostId, worktree } = await deps.leadPlace(leadId, part.repo);
    await deps.cutBranch({ hostId, worktree, branch: swarm.branch });
    const threadId = await deps.startTask({
      projectId,
      kind: "change",
      tier: PART_TIER,
      environment: worktreeFrom(hostId, swarm.branch),
      title: part.name,
      ask: partBrief(swarm, part.name, lead.intent, (need) => states.get(need)!),
      part: partOf(swarm, leadId, part.name)!,
    });
    // What the user types in the part from here on is told to the lead: the ask it starts on is the lead's own.
    await bb.storage.kv.set(heardKey(threadId), Date.now());
    let kept = false;
    const written = await deps.updateTask(leadId, (latest) => {
      kept = Boolean(latest.swarm?.split.some((each) => each.name === part.name));
      return kept ? { ...latest, swarm: { ...latest.swarm!, startedAt: latest.swarm!.startedAt ?? Date.now(), threads: { ...latest.swarm!.threads, [part.name]: threadId } } } : latest;
    });
    // The split changed while bb made the thread: a session for a part it holds no more builds nothing.
    if (!kept) await deps.closeTask(threadId, true);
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
      // The split in force can change while an earlier part starts.
      if (swarm.threads[part.name] || !swarm.split.some((each) => each.name === part.name)) continue;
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

  /** Keep on the lead's record each part whose work the swarm's branch now holds. True when the last one just came in, which ends the lead's wait. */
  async function keepLanded(leadId: string): Promise<boolean> {
    const swarm = (await deps.readTask(leadId))?.swarm;
    if (!swarm) return false;
    const landed: string[] = [];
    for (const [name, threadId] of Object.entries(swarm.threads)) {
      if (swarm.landed.includes(name)) continue;
      const { task } = await deps.waitTarget(threadId);
      if (task && hasLanded(task)) landed.push(name);
    }
    if (landed.length === 0) return false;
    const written = await deps.updateTask(leadId, (latest) => ({ ...latest, swarm: latest.swarm && { ...latest.swarm, landed: [...new Set([...latest.swarm.landed, ...landed])] } }));
    return partsLeft(written).length === 0;
  }

  /** Bring each open part's record in step with the split in force, and tell its session what changed for it. A held part hears it once its hold ends. */
  async function writeThrough(leadId: string): Promise<void> {
    const lead = await deps.readTask(leadId);
    if (!lead?.swarm || lead.plan?.status !== "approved") return;
    for (const { thread, task } of await holds.openParts(lead)) {
      const given = task.part && partOf(lead.swarm, leadId, task.part.name);
      const now = given && keepingNeeds(task.part!, given);
      if (!task.part || !now || task.hold || JSON.stringify(now) === JSON.stringify(task.part)) continue;
      const lines = partChanges(task.part, now);
      if (lines.length > 0) {
        await deps.notice(
          thread,
          { title: "The lead of your swarm changed the split", lines: lines.map((each) => `- ${each}`), next: "Take it into your work, and say in your final response what you changed for it." },
          { mode: "steer-if-active" },
        );
      }
      await deps.updateTask(thread, (latest) => ({ ...latest, part: now }));
    }
  }

  /** Why each branch of a landed swarm stays, as the log was told since the load: each read finds the same again. */
  const saidKept = new Set<string>();
  function sayKept(branch: string, why: string): void {
    const line = `${branch} not deleted: ${why}`;
    if (saidKept.has(line)) return;
    saidKept.add(line);
    bb.log.warn(line);
  }

  /**
   * Delete the swarm's branch in each repo whose main holds its work, and log why it stays in any other. An open part
   * keeps it: the close of a part counts its commits from that branch. The close of a lead closes its parts. Work that
   * landed on the branch after the lead's report keeps it too: no main holds that work.
   */
  async function dropBranch(leadId: string): Promise<void> {
    const lead = await deps.readTask(leadId);
    if (!lead?.swarm || !hasLanded(lead)) return;
    const { branch, threads } = lead.swarm;
    const parts = await Promise.all(Object.values(threads).map((threadId) => deps.waitTarget(threadId)));
    if (!(await isClosed(leadId)) && !parts.every(closedIn)) return;
    if (!handedOverWhole(lead, parts.map((part) => part.task))) return sayKept(branch, "the lead's last passed report does not hold the work of every part");
    const repos = reposOnMain(lead);
    for (const repo of lead.built?.ahead ?? []) if (!repos.includes(repo)) sayKept(branch, `no merged pull request holds its work in ${repo}`);
    const checkoutOf = await deps.checkouts();
    for (const repo of repos) {
      const place = checkoutOf(repo);
      if (!place) {
        sayKept(branch, `no bb project folder is named ${repo}`);
        continue;
      }
      try {
        const commit = await deps.dropBranch({ hostId: place.hostId, checkout: place.path, branch });
        // The commit is what makes the branch again.
        if (commit) bb.log.info(`${branch} deleted in ${place.path}: it was on ${commit}`);
      } catch (cause) {
        bb.log.warn(`${branch} not deleted in ${place.path}: ${messageOf(cause)}`);
      }
    }
  }

  /** One start at a time for each swarm: each reads the threads the one before it kept, so no part starts twice. */
  const starting = serial();
  /**
   * Bring a swarm in step with its parts, and start those that can run. What came in is kept before the swarm's turn, and
   * the lead is sent on after it: a lead that is not sent on rests, which starts its parts again, and a turn that
   * waited for that would wait for itself.
   */
  async function startReady(leadId: string): Promise<void> {
    const failed = (cause: unknown) => bb.log.error(`the swarm of ${leadId} not read to its end: ${messageOf(cause)}`);
    const last = await keepLanded(leadId).catch((cause: unknown) => (failed(cause), false));
    await starting(leadId, async () => {
      await holds.follow(leadId);
      await writeThrough(leadId);
      await start(leadId);
      await dropBranch(leadId);
    }).catch(failed);
    if (last) await deps.moved(leadId).catch((cause: unknown) => bb.log.error(`the lead ${leadId} not sent on: ${messageOf(cause)}`));
  }

  /** A task changed (its plan, a step, its landing, its hold, its thread): start what that lets start in its swarm. */
  async function changed(threadId: string): Promise<void> {
    const task = await deps.readTask(threadId);
    if (task?.swarm) leads.add(threadId);
    const leadId = task?.swarm ? threadId : task?.part?.lead;
    if (!task || !leadId) return;
    await startReady(leadId);
    // A lead whose hold ended is told what waited on it meanwhile.
    if (task.swarm) await wake.wake(leadId);
  }
  /** A part that closed frees its place, and one whose work was not in waits on its lead (wake.ts). */
  async function closed(threadId: string): Promise<void> {
    await changed(threadId);
    const part = (await deps.readTask(threadId))?.part;
    if (part) await wake.wake(part.lead);
  }
  for (const event of ["thread.archived", "thread.deleted"] as const) {
    bb.events.on(event, ({ thread }) => void closed(thread.id).catch((cause: unknown) => bb.log.warn(`the swarm of ${thread.id} not read: ${messageOf(cause)}`)));
  }

  /** What changed while the plugin was not loaded sent no event: each open lead is read once. */
  async function startAll(threadIds: readonly string[]): Promise<void> {
    const startOne = async (threadId: string) => {
      if (!(await deps.readTask(threadId))?.swarm) return;
      await startReady(threadId);
      await wake.wake(threadId);
    };
    // All at once: a slow start in one swarm holds up no other.
    await Promise.all(threadIds.map((threadId) => startOne(threadId).catch((cause: unknown) => bb.log.warn(`the swarm of ${threadId} not read at load: ${messageOf(cause)}`))));
  }

  /** End the branch of each swarm that landed: a closed lead sends no event, so a delete that failed, or that a reload cut off, is tried again here. */
  async function dropLeft(threadIds: readonly string[]): Promise<void> {
    for (const threadId of threadIds) await dropBranch(threadId).catch((cause: unknown) => bb.log.warn(`the branch of the swarm of ${threadId} not read at load: ${messageOf(cause)}`));
  }

  /** Read which open tasks lead a swarm, before a session asks for its tools. */
  async function load(threadIds: readonly string[]): Promise<void> {
    for (const threadId of threadIds) {
      const task = await deps.readTask(threadId).catch((cause: unknown) => (bb.log.warn(`${threadId} not read for the swarm it may lead: ${messageOf(cause)}`), null));
      if (task?.swarm) leads.add(threadId);
    }
  }

  /**
   * Take a part off its lead's record: its session closes, and the plugin starts it again from the split, or, when
   * drop, the split in force holds it no more. Answers what its worktree still holds when that keeps it open.
   */
  async function take(leadId: string, name: string, how: { drop: boolean; anyway: boolean }): Promise<Awaited<ReturnType<Tasks["closeTask"]>>["left"] | null> {
    const thread = (await deps.readTask(leadId))?.swarm?.threads[name];
    const { thread: listed, task: part } = thread ? await deps.waitTarget(thread) : { thread: null, task: null };
    if (thread) {
      if (listed && listed.archivedAt == null) {
        const { closed: done, left } = await deps.closeTask(thread, how.anyway);
        if (!done) return left;
      }
      await wake.forget(leadId, thread);
    }
    await deps.updateTask(leadId, (latest) => {
      if (!latest.swarm) return latest;
      const { [name]: _taken, ...threads } = latest.swarm.threads;
      return { ...(part ? withoutAsked(latest, { task: part, name }, true) : latest), swarm: { ...latest.swarm, threads, split: how.drop ? latest.swarm.split.filter((part) => part.name !== name) : latest.swarm.split } };
    });
    await startReady(leadId);
    return null;
  }

  const hearing = serial();
  /** Tell a part's lead, once, what the user typed in the part's own thread: the part follows it at once, and the lead adjusts the others. */
  function hearWords(threadId: string): Promise<void> {
    return hearing(threadId, async () => {
      const part = (await deps.readTask(threadId))?.part;
      if (!part) return;
      const since = (await bb.storage.kv.get<number>(heardKey(threadId))) ?? 0;
      const words = await typedWords(bb, threadId, since);
      if (words.length === 0) return;
      await wake.fault(part.lead, { part: part.name, thread: threadId, title: "The user typed in its thread, and it follows their words.", lines: ["Adjust the other parts and the split where the words change them."], data: words.map((each) => each.text) });
      await bb.storage.kv.set(heardKey(threadId), Math.max(...words.map((each) => each.at)));
    });
  }
  // Words that start a turn are heard as it starts, and those typed into a running turn at its end.
  for (const event of ["thread.active", "thread.idle"] as const) bb.events.on(event, ({ thread }) => void hearWords(thread.id).catch((cause: unknown) => bb.log.warn(`the words typed in ${thread.id} not read for its lead: ${messageOf(cause)}`)));

  /** A question the user took back from the lead, and that ended in the part's own thread, asks them nothing more on the lead's record. */
  async function settleAsked(threadId: string): Promise<void> {
    const task = await deps.readTask(threadId);
    if (!task?.part) return;
    const { lead: leadId, name } = task.part;
    const lead = await deps.readTask(leadId);
    if (lead && withoutAsked(lead, { task, name }) !== lead) await deps.updateTask(leadId, (latest) => withoutAsked(latest, { task, name }));
  }
  // At each rest, one the plugin sends the part on from included.
  bb.events.on("thread.idle", ({ thread }) => void settleAsked(thread.id).catch((cause: unknown) => bb.log.warn(`the questions taken back in ${thread.id} not settled: ${messageOf(cause)}`)));

  /**
   * A session rests, and the plugin did not send it on: a part's rest wakes its lead, and a lead's own rest tells it
   * what waits on it. True when that is all there is to do, so the chief is not woken for it.
   */
  async function rested(threadId: string): Promise<boolean> {
    const task = await deps.readTask(threadId);
    if (task?.part) {
      await wake.wake(task.part.lead);
      return true;
    }
    if (!task?.swarm) return false;
    // A part that failed to start is tried again here: with no part at work, nothing else of the swarm changes.
    await startReady(threadId);
    return wake.wake(threadId, true);
  }

  /** A task was written: a part's ask reaches its lead at once. True when the thread is a part, whose asks the chief never hears. */
  async function asked(threadId: string): Promise<boolean> {
    const task = await deps.readTask(threadId);
    if (!task?.part) return false;
    if (asksOf(task).length > 0) await wake.wake(task.part.lead);
    return true;
  }

  /** Bring a part's fault to its lead: true when the thread is a part, whose faults the chief never hears. */
  async function takeFault(threadId: string, content: Notice): Promise<boolean> {
    const part = (await deps.readTask(threadId))?.part;
    if (!part) return false;
    await wake.fault(part.lead, { part: part.name, thread: threadId, title: content.title, lines: [...(content.lines ?? [])], data: [...(content.data?.lines ?? [])] });
    return true;
  }

  /** Why a part's work is not merged as it stands, or null: a file it changed that the split in force does not give it. */
  async function outsideOf(threadId: string, task: Task): Promise<string | null> {
    if (!task.part) return null;
    const { lead, name, branch } = task.part;
    const { hostId, path } = await deps.placeOf(threadId);
    const changed = await deps.changedSince({ hostId, worktree: path, branch });
    return outsideRefusal((await deps.readTask(lead))?.swarm, name, changed);
  }

  /** The tools a thread gets for the swarm it leads; none for any other thread. */
  const toolsOf = (threadId: string): readonly string[] => (leads.has(threadId) ? LEAD_TOOLS : []);

  return { startReady, changed, startAll, dropLeft, load, rested, asked, told: () => wake.toldOf([...leads]), takeFault, outsideOf, toolsOf };
}
