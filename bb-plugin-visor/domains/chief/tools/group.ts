// A group: several tasks that build one thing at once, each a part of a split written before the first one starts.
// Each part's worktree is cut from the group's own branch and lands back on it (domains/landing); the group's last
// task, which is no part, is cut from that branch too and brings it to main with the whole check.
import { z } from "zod";
import { count, groupRecordSchema, line, splitPartSchema, waitUntilSchema, type Group, type GroupRecord, type Wait } from "../../../model/index.js";
import { hasLanded } from "../../../read/move.js";
import { givesOf, lastBrief, partBrief, splitProblem } from "../../../read/split.js";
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

  /** Why the project cannot run a group, or null. */
  async function placeRefusal(place: GroupPlace, last: boolean): Promise<string | null> {
    const project = await deps.projectAt(place.path);
    if (project?.landing !== "main") return `A group runs only in a project that lands on main, as the visor plugin's projects setting names, and ${place.path} does not.`;
    if (last || project.quickCheck || project.crunch) return null;
    return `The project at ${place.path} names no quickCheck, so each part would run its whole check: set one in the projects setting first, the part of its check a change reaches, then start the group.`;
  }

  /** Why the group's last task cannot start yet, or null: a part is not started, or still builds. */
  async function lastRefusal({ parts, threads, last }: GroupRecord): Promise<string | null> {
    const left = parts.filter((part) => !threads[part.name]).map((part) => part.name);
    if (left.length > 0) return `The group's last task starts once every part landed, and ${left.join(", ")} ${left.length === 1 ? "is" : "are"} not started.`;
    const open: string[] = [];
    for (const part of parts) if (await builds(threads[part.name]!)) open.push(`${part.name} (${taskRef(threads[part.name]!)})`);
    if (open.length > 0) return `The group's last task starts once every part landed, and ${open.join(", ")} ${open.length === 1 ? "is" : "are"} still open.`;
    return last && (await builds(last)) ? `The group's last task runs already: ${taskRef(last)}.` : null;
  }

  /** Why this part cannot start now, or null: no such part, it runs already, or a part it needs has no thread to wait on. */
  async function partRefusal({ parts, threads }: GroupRecord, name: string): Promise<string | null> {
    const part = parts.find((each) => each.name === name);
    if (!part) return `The group's split has no part ${name}. Its parts are: ${parts.map((each) => each.name).join(", ")}.`;
    if (threads[name] && (await builds(threads[name]))) return `The part ${name} runs already: ${taskRef(threads[name])}.`;
    const first = [...new Set(part.needs.map((need) => need.part))].filter((each) => !threads[each]);
    return first.length > 0 ? `${name} needs ${first.join(" and ")}: start ${first.length === 1 ? "that part" : "those parts"} first, so its wait has a task to wait on.` : null;
  }

  /** Tie the new task's wait on each step its part needs, but one that is done or whose task closed. */
  async function tieNeeds(threadId: string, record: GroupRecord, name: string): Promise<string> {
    const waits: Wait[] = [];
    for (const need of record.parts.find((part) => part.name === name)!.needs) {
      const on = record.threads[need.part]!;
      const wait = { on, onName: need.part, until: waitUntilSchema.enum.step, step: need.step, holds: null, reason: `build what rests on ${need.part}'s commits`, since: Date.now() };
      if (!readWaitEnd(wait, await deps.waitTarget(on))) waits.push(wait);
    }
    if (waits.length === 0) return "";
    await deps.updateTask(threadId, (task) => ({ ...task, waits: [...task.waits, ...waits] }));
    return ` It waits on ${waits.map((wait) => `${wait.onName}'s step "${wait.step}"`).join(" and ")}, and grounds and plans meanwhile.`;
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
    await deps.groupBranch({ hostId: place.hostId, path: place.path, branch });
    const environment = worktreeFrom(place.hostId, branch);
    const save = (change: (latest: GroupRecord) => GroupRecord) => bb.storage.kv.set(key, change(record));
    if (part === null) {
      return {
        group: null,
        brief: lastBrief(branch, record),
        environment,
        started: async (threadId) => (await save((latest) => ({ ...latest, last: threadId })), ` It is the last task of the group on ${branch}, and brings it to main.`),
      };
    }
    return {
      group: { branch, part, owns: record.parts.find((each) => each.name === part)!.owns, gives: givesOf(record.parts, part) },
      brief: partBrief(branch, part, record),
      environment,
      started: async (threadId) => {
        await save((latest) => ({ ...latest, threads: { ...latest.threads, [part]: threadId } }));
        return ` It builds the part ${part}, and lands on ${branch}.${await tieNeeds(threadId, record, part)}${split ? await capNote(split.length) : ""}`;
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
