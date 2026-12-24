// A group: several tasks that build one thing at once, each a part of a split written before the first one starts.
// Each part's worktree is cut from the group's own branch and lands back on it (domains/landing); the group's last
// task, which is no part, is cut from that branch too and brings it to main with the whole check.
import { z } from "zod";
import { count, groupRecordSchema, line, splitPartSchema, waitUntilSchema, type Group, type GroupRecord, type SplitPart, type Wait } from "../../../model/index.js";
import { hasLanded } from "../../../read/move.js";
import { givesOf, lastBrief, neededBy, NeedState, partBrief, splitProblem } from "../../../read/split.js";
import { readWaitEnd } from "../../../read/waits.js";
import { worktreeFrom, type SpawnEnvironment } from "../../sessions/index.js";
import type { ChiefDeps } from "../index.js";
import { taskRef } from "./tasks.js";

export const groupStartSchema = z
  .object({
    branch: z.string().trim().min(1).describe("The group's own branch, such as swarm/price-list: the plugin cuts it from the laptop's main at the group's first start."),
    part: line.nullable().describe("The part of the split this task builds, by its name; null for the group's last task, which brings the branch to main."),
    split: z.array(splitPartSchema).optional().describe("Who builds what, on the group's first start alone."),
  })
  .strict();
export type GroupStart = z.infer<typeof groupStartSchema>;

/** The project a group's task starts in. */
export interface GroupPlace {
  projectId: string;
  hostId: string;
  path: string;
}
/** A group's task ready to start: its record, what its ask gains, where it runs, and what to do once its thread is there. */
export interface ReadyTask {
  group: Group | null;
  brief: string;
  environment: SpawnEnvironment;
  /** Keep the task's thread in the group and tie its waits; answers what the chief is told. */
  started(threadId: string): Promise<string>;
}

const groupKey = ({ projectId }: GroupPlace, branch: string) => `group:${projectId}:${branch}`;

export function createGroups(deps: ChiefDeps) {
  const { bb } = deps;

  /** Whether a started task still builds: open, and not landed. A task closed without landing was dropped, and holds nothing up. */
  async function builds(threadId: string): Promise<boolean> {
    const { thread, task } = await deps.waitTarget(threadId);
    return Boolean(thread && thread.archivedAt == null && task && !hasLanded(task));
  }

  /** Whether a started task's report was accepted and landed. */
  async function landed(threadId: string): Promise<boolean> {
    const { task } = await deps.waitTarget(threadId);
    return Boolean(task && hasLanded(task));
  }

  /** Why the project cannot run a group, or null. */
  async function placeRefusal(place: GroupPlace, last: boolean): Promise<string | null> {
    const project = await deps.projectAt(place.path);
    if (project?.landing !== "main") return `A group runs only in a project that lands on main, as the visor plugin's projects setting names, and ${place.path} does not.`;
    if (last || project.quickCheck || project.crunch) return null;
    return `The project at ${place.path} names no quickCheck, so each part would run its whole check: set one in the projects setting first, the part of its check a change reaches, then start the group.`;
  }

  /** Why the group's last task cannot start yet, or null: a part that can still start is not started, or one still builds. */
  async function lastRefusal(record: GroupRecord): Promise<string | null> {
    const { parts, threads, last } = record;
    const dropped = await droppedOf(record);
    // A part that rests on a dropped one cannot start: it holds the last task up no more than the dropped one does.
    const left = parts.filter((part) => !threads[part.name] && !dropped.some((name) => neededBy(parts, part.name).has(name))).map((part) => part.name);
    if (left.length > 0) return `The group's last task starts once every part landed, and ${left.join(", ")} ${left.length === 1 ? "is" : "are"} not started.`;
    const open: string[] = [];
    for (const part of parts) if (await builds(threads[part.name]!)) open.push(`${part.name} (${taskRef(threads[part.name]!)})`);
    if (open.length > 0) return `The group's last task starts once every part landed, and ${open.join(", ")} ${open.length === 1 ? "is" : "are"} still open.`;
    return last && (await builds(last)) ? `The group's last task runs already: ${taskRef(last)}.` : null;
  }

  /** The started parts that closed without landing: nothing of them is on the group's branch. */
  async function droppedOf({ parts, threads }: GroupRecord): Promise<string[]> {
    const dropped: string[] = [];
    for (const { name } of parts) {
      if (!threads[name]) continue;
      const { thread, task } = await deps.waitTarget(threads[name]);
      if ((!thread || thread.archivedAt != null) && !(task && hasLanded(task))) dropped.push(name);
    }
    return dropped;
  }

  /** Why this part cannot start now, or null: no such part, it landed, it or the last task runs already, or a part it needs has no thread to wait on or was dropped. */
  async function partRefusal(record: GroupRecord, name: string): Promise<string | null> {
    const { parts, threads, last } = record;
    const part = parts.find((each) => each.name === name);
    if (!part) return `The group's split has no part ${name}. Its parts are: ${parts.map((each) => each.name).join(", ")}.`;
    if (threads[name] && (await landed(threads[name]))) return `The part ${name} landed on the group's branch already (${taskRef(threads[name])}): a change to it is the last task's.`;
    if (threads[name] && (await builds(threads[name]))) return `The part ${name} runs already: ${taskRef(threads[name])}.`;
    if (last && (await builds(last))) return `The group's last task runs, and brings the branch to main without this part: ${taskRef(last)}. Start the part once that task landed, and a new last task after it.`;
    const dropped = await droppedOf(record);
    const first = [...new Set(part.needs.map((need) => need.part))].filter((each) => !threads[each] || dropped.includes(each));
    return first.length > 0 ? `${name} needs ${first.join(" and ")}: start ${first.length === 1 ? "that part" : "those parts"} first, so its wait has a task to wait on.` : null;
  }

  /** The wait of a part on a step of another part it needs. */
  const waitOn = (on: string, need: SplitPart["needs"][number], reason: string): Wait => ({ on, onName: need.part, until: waitUntilSchema.enum.step, step: need.step, holds: null, reason, since: Date.now() });

  /** Where each step a part needs stands now. */
  async function needStates(record: GroupRecord, needs: SplitPart["needs"]): Promise<Map<SplitPart["needs"][number], NeedState>> {
    const states = new Map<SplitPart["needs"][number], NeedState>();
    for (const need of needs) {
      const target = await deps.waitTarget(record.threads[need.part]!);
      states.set(need, target.task && hasLanded(target.task) ? NeedState.landed : readWaitEnd({ until: waitUntilSchema.enum.step, step: need.step }, target) ? NeedState.done : NeedState.open);
    }
    return states;
  }

  /**
   * A part started again after its first thread closed: each open part that needs it takes the new thread, and waits
   * on it in place of the one that is gone.
   */
  async function moveDependents(record: GroupRecord, name: string, threadId: string): Promise<void> {
    for (const { name: other, needs } of record.parts) {
      const mine = needs.filter((need) => need.part === name);
      const thread = record.threads[other];
      if (mine.length === 0 || !thread || !(await builds(thread))) continue;
      const waits = mine.map((need) => waitOn(threadId, need, `build on ${name}'s new commits: it closed without landing and started again, so drop the ones you took from it`));
      await deps.updateTask(thread, (task) => ({
        ...task,
        group: task.group && { ...task.group, needs: task.group.needs.map((need) => (need.part === name ? { ...need, thread: threadId } : need)) },
        waits: [...task.waits.filter((wait) => wait.on !== record.threads[name]), ...waits],
      }));
    }
  }

  /** What the chief is told when a split holds more parts than sessions may work at once. */
  async function capNote(parts: number): Promise<string> {
    const cap = await deps.sessionCap();
    return cap > 0 && parts > cap ? ` The split has ${count(parts, "part")} and the session cap is ${cap}: under Automatic, the parts past it pause until a place frees.` : "";
  }

  /** A group's task made ready to start, its branch cut when the group has none yet; or why it cannot start. */
  async function ready(place: GroupPlace, { branch, part, split }: GroupStart): Promise<ReadyTask | string> {
    const refused = await placeRefusal(place, part === null);
    if (refused) return refused;
    const key = groupKey(place, branch);
    const stored = await bb.storage.kv.get<unknown>(key);
    const kept = stored == null ? null : groupRecordSchema.parse(stored);
    if (kept && split) return `The group on ${branch} has its split already: start its next part with part alone.`;
    if (!kept && !split) return `No group is on ${branch}: give its split, who builds what, on its first start.`;
    const wrong = split ? splitProblem(split) : null;
    if (wrong) return wrong;
    const record = kept ?? { parts: split!, threads: {}, last: null };
    const early = part === null ? await lastRefusal(record) : await partRefusal(record, part);
    if (early) return early;
    // The first start alone cuts the branch: one gone since would come back without the parts that landed on it.
    if (!kept) await deps.groupBranch({ hostId: place.hostId, path: place.path, branch });
    const environment = worktreeFrom(place.hostId, branch);
    const save = (change: (latest: GroupRecord) => GroupRecord) => bb.storage.kv.set(key, change(record));
    if (part === null) {
      return {
        group: null,
        brief: lastBrief(branch, record, await droppedOf(record)),
        environment,
        started: async (threadId) => (await save((latest) => ({ ...latest, last: threadId })), ` It is the last task of the group on ${branch}, and brings it to main.`),
      };
    }
    const own = record.parts.find((each) => each.name === part)!;
    const states = await needStates(record, own.needs);
    const open = own.needs.filter((need) => states.get(need) === NeedState.open);
    const needed = [...new Set(own.needs.map((need) => need.part))];
    return {
      group: { branch, part, owns: own.owns, gives: givesOf(record.parts, part), needs: needed.map((name) => ({ part: name, thread: record.threads[name]! })) },
      brief: partBrief(branch, part, record, (need) => states.get(need)!),
      environment,
      started: async (threadId) => {
        await save((latest) => ({ ...latest, threads: { ...latest.threads, [part]: threadId } }));
        if (open.length > 0) {
          const waits = open.map((need) => waitOn(record.threads[need.part]!, need, `build what rests on ${need.part}'s commits`));
          await deps.updateTask(threadId, (task) => ({ ...task, waits: [...task.waits, ...waits] }));
        }
        if (record.threads[part]) await moveDependents(record, part, threadId);
        const waiting = open.length > 0 ? ` It waits on ${open.map((need) => `${need.part}'s step "${need.step}"`).join(" and ")}, and grounds and plans meanwhile.` : "";
        const again = record.last ? " The group's last task ended before it: start a new last task once it landed." : "";
        return ` It builds the part ${part}, and lands on ${branch}.${waiting}${again}${split ? await capNote(split.length) : ""}`;
      },
    };
  }

  let turn: Promise<unknown> = Promise.resolve();
  /** One start of a group's task at a time: each reads the threads the one before it kept. */
  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const run = turn.then(work, work);
    turn = run.catch(() => undefined);
    return run;
  }

  return { ready, inTurn };
}
