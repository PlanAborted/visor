// The ranks domain: each open task's priority, which the chief sets and the user overrides, and the one order of open
// tasks it gives. The order itself is read/rank.ts; this keeps the user's and the chief's levels, and reads each open
// task for it.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { HoldHow, PRIORITY, RANKS_CHANGED, SLOTS_CHANGED, prioritiesSchema, prioritySchema, repeatedRead, warnAwake, type FitTag, type HostClient, type Priorities, type Priority, type Ranked, type RpcInput, type SlotRun, type Task, type TaskSlotWait } from "../../model/index.js";
import type { Repos } from "../repos/index.js";
import { listedThreads, mapAtOnce, type Command } from "../../kernel/index.js";
import { code, type Notice } from "../../kernel/notice.js";
import { STAGES, hasLanded, stageOf } from "../../read/move.js";
import { rankTasks, type RankRow } from "../../read/rank.js";
import { waitedOn } from "../../read/waits.js";
import { bySlot, slotKey, slotQueues } from "../../read/slots.js";

/** How far a task with steps stands past one with its plan alone, on the same stage. */
const HALF_STAGE = 0.5;

const PRIORITY_KEY = "priority";

export interface RanksDeps {
  readTask(threadId: string): Promise<Task | null>;
  openThreads(): Promise<string[]>;
  /** The chief's thread, which holds no rank: it drives the tasks. */
  chiefId(): string | null;
  /** While a repo's main fails, the tasks each open task there waits on: those whose last commit passes (the main health domain). */
  mainWaits(): Promise<Map<string, string[]>>;
  host: HostClient;
  /** heavy-suite's path on each host, as the tools setting names it. */
  heavySuite(): Promise<string>;
  foldersOf: Repos["foldersOf"];
  /** The order changed: what serves by rank looks again (the chief's session cap). */
  changed(): void;
  /** Send the chief a notice: about a task, sent as from its thread, or, with null, from the plugin. */
  notifyChief(about: string | null, notice: Notice): Promise<void>;
}

const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60_000;
/** Whole minutes since a slot run's since, in epoch seconds, as the chief's notice and visor_chief_tasks both give them. */
export const minutesSince = (since: number): number => Math.floor((Date.now() - since * MS_PER_SECOND) / MS_PER_MINUTE);
/**
 * How often the slots are read for the sidebar: a wait shows on its row within this. --queue reads a few files, and a
 * gallery's draw takes minutes (one fast draw of every surface, 144 s on 2026-12-04), so 20 s shows a wait early in it.
 */
export const SLOT_READ_MS = 20_000;

interface Place {
  hostId: string;
  folder: string;
  threadId: string;
  /** The lead's thread of the swarm the task is part of, or leads; empty outside a swarm. */
  swarm: string;
}

/** A run on a heavy-suite slot, with the task that started it or whose folder it runs in, and its readable name. */
export interface SlotLine extends Omit<SlotRun, "folder" | "thread"> {
  task: string | null;
  folder: string;
  /** Its task's title; for a run no task holds, the title of the thread that started it, or what kind of run it is. */
  name: string;
  hostId: string;
}

/**
 * The slots an urgent light task's run takes from a run that is not urgent. Not the gallery's: a fast draw runs
 * beside one heavy run, and waits for no suite.
 */
const YIELDING_SLOTS: readonly SlotRun["slot"][] = ["heavy", "commit"];
/** The tiers whose runs are short enough to stop a longer one for: a quick or a light task's. */
const LIGHT_TIERS: readonly string[] = ["quick", "light"];
const OUTSIDE_NAME: Record<SlotRun["slot"], string> = {
  heavy: "a test run outside any task",
  commit: "a commit check outside any task",
  gallery: "a gallery draw outside any task",
};

export function createRanks(bb: BbPluginApi, deps: RanksDeps) {
  const read = async (): Promise<Priorities> => prioritiesSchema.parse((await bb.storage.kv.get<unknown>(PRIORITY_KEY)) ?? {});

  /** An open task as the order reads it, or null for the chief, an archived thread and a finished task: a landed one whose after-landing steps are left included, so it waits behind every live task. */
  async function rowOf(thread: { id: string; archivedAt: number | null; createdAt: number }, mainWaits: Map<string, string[]>): Promise<RankRow | null> {
    const threadId = thread.id;
    if (threadId === deps.chiefId() || thread.archivedAt) return null;
    const task = await deps.readTask(threadId);
    if (task && (hasLanded(task) || stageOf(task) === STAGES.length)) return null;
    // A stopped or deferred task makes nothing it waits on urgent: no one takes it up until the user's word. A paused one
    // goes on once a place frees, so its waits count.
    const putOff = task?.hold && task.hold.how !== HoldHow.paused;
    const waitsOn = putOff ? [] : [...(task ? waitedOn(task) : []), ...(mainWaits.get(threadId) ?? [])];
    // Nearer to done goes first: within Build, a task whose steps exist is past one whose plan alone does.
    const building = task !== null && stageOf(task) === STAGES.indexOf("Build") && task.steps.length > 0;
    return { threadId, stage: stageOf(task) + (building ? HALF_STAGE : 0), createdAt: thread.createdAt, waitsOn, lead: task?.part?.lead ?? null };
  }

  const rankReads = repeatedRead(bb.log);
  /** Every open task the order can read, a few at a time: one that cannot be read holds no rank, and the log says why. */
  async function rows(): Promise<RankRow[]> {
    const mainWaits = await deps.mainWaits();
    const open = await deps.openThreads();
    const listed = await listedThreads(bb, open);
    const unread = (threadId: string) => `${threadId} holds no rank`;
    for (const threadId of open) if (!listed.has(threadId)) rankReads.failed(unread(threadId), "bb lists no such thread");
    const read = await mapAtOnce([...listed.values()], async (thread) => {
      try {
        const row = await rowOf(thread, mainWaits);
        rankReads.landed(unread(thread.id));
        return row;
      } catch (cause) {
        rankReads.failed(unread(thread.id), cause);
        return null;
      }
    });
    return read.filter((row) => row !== null);
  }

  /** Keep only what names an open task: a closed task's level is gone with it. */
  async function write(priorities: Priorities, open: readonly string[]): Promise<void> {
    const kept = new Set(open);
    const fits = Object.fromEntries(Object.entries(priorities.fits).filter(([id]) => kept.has(id)));
    await bb.storage.kv.set(PRIORITY_KEY, {
      user: priorities.user.filter((each) => kept.has(each.threadId)),
      chief: priorities.chief.filter((each) => kept.has(each.threadId)),
      fits,
    });
    bb.realtime.publish(RANKS_CHANGED, {});
    deps.changed();
    // A new order reaches the slots' waiters at once. The level is kept by now, and the user's press does not wait for the
    // write of every task's folders. A write that fails is logged there.
    void republish();
  }

  /** Every open task's rank, 1 first. */
  async function ranks(): Promise<Ranked[]> {
    return rankTasks(await rows(), await read());
  }

  /** The user sets a task's level: their latest choice of it wins over the chief's. */
  async function setByUser(threadId: string, level: Priority): Promise<void> {
    const priorities = await read();
    await write({ ...priorities, user: [...priorities.user.filter((each) => each.threadId !== threadId), { threadId, level, at: Date.now() }] }, await deps.openThreads());
  }

  /** The chief sets the level of each task it names: each replaces its last level for that task, under the user's choice. */
  async function setByChief(levels: readonly { threadId: string; level: Priority }[]): Promise<void> {
    const priorities = await read();
    const named = new Set(levels.map((each) => each.threadId));
    await write({ ...priorities, chief: [...priorities.chief.filter((each) => !named.has(each.threadId)), ...levels] }, await deps.openThreads());
  }

  /** The chief's read of how tasks fit the goals: each one given replaces that task's last read. */
  async function setFits(fits: Readonly<Record<string, FitTag>>): Promise<void> {
    const order = await read();
    await write({ ...order, fits: { ...order.fits, ...fits } }, await deps.openThreads());
  }

  async function fits(): Promise<Record<string, FitTag>> {
    return (await read()).fits;
  }

  /** The user's choice from the menu or the command line: only a task with a place in the order holds a level. */
  async function choose(threadId: string, level: Priority): Promise<void> {
    if (threadId === deps.chiefId()) throw new Error("The chief holds no priority: it drives the tasks");
    const listed = (await deps.openThreads()).includes(threadId);
    if (!listed || !(await rowOf(await bb.sdk.threads.get({ threadId }), new Map()))) throw new Error("Only an open task not yet landed, merged or agreed holds a priority");
    await setByUser(threadId, level);
  }

  const handlers = {
    ranks_all: () => ranks(),
    slot_waits: async () => (landed ? waits : slotWaits()),
    priority_set: async ({ threadId, level }: RpcInput<"priority_set">) => {
      await choose(threadId, level);
      return null;
    },
  };

  const commands: Command[] = [
    {
      name: "priority",
      usage: [["bb visor priority <thread-id> <urgent|normal|later>", "Set the task's priority as the user"]],
      help: { summary: "Set a task's priority as the user", usage: "bb visor priority <thread-id> <urgent|normal|later>" },
      reads: false,
      thread: true,
      async run([threadId, given]) {
        const level = prioritySchema.safeParse(given);
        if (!level.success) return null;
        await choose(threadId!, level.data);
        return { exitCode: 0, stdout: "Set." };
      },
    },
  ];

  const folderReads = repeatedRead(bb.log);
  /** Each folder an open task works in: its own worktree and each repo it linked. One that cannot be read is logged. */
  async function places(): Promise<Place[]> {
    const listed = await listedThreads(bb, await deps.openThreads());
    const found = await mapAtOnce([...listed.values()], async ({ id: threadId, environmentHostId: hostId, environmentPath: path }): Promise<Place[]> => {
      if (threadId === deps.chiefId()) return [];
      const task = await deps.readTask(threadId);
      if (!task) return [];
      const unread = `${threadId}'s folders are not read for its rank`;
      if (!hostId || !path) {
        folderReads.failed(unread, "its thread has no folder");
        return [];
      }
      const folders = await deps.foldersOf({ hostId, path }, task).catch((cause) => {
        folderReads.failed(unread, cause);
        return null;
      });
      if (!folders) return [];
      folderReads.landed(unread);
      return folders.map((folder) => ({ hostId, folder, threadId, swarm: task.part?.lead ?? (task.swarm ? threadId : "") }));
    });
    return found.flat();
  }
  const byHost = (all: readonly Place[]) => {
    const grouped = new Map<string, Place[]>();
    for (const place of all) grouped.set(place.hostId, [...(grouped.get(place.hostId) ?? []), place]);
    return grouped;
  };

  /** Write each task's folders, rank, thread and swarm on each machine, where heavy-suite reads a run's slots and the order of its waiters. */
  async function publish(): Promise<void> {
    const rankOf = new Map((await ranks()).map((each) => [each.threadId, each] as const));
    for (const [hostId, here] of byHost(await places())) {
      const entries = here.flatMap((place) => {
        const ranked = rankOf.get(place.threadId);
        return ranked === undefined ? [] : [{ folder: place.folder, rank: ranked.rank, level: ranked.level, thread: place.threadId, swarm: place.swarm }];
      });
      await deps.host.call("writeRanks", { entries }, { hostId });
    }
  }
  let publishing: Promise<void> | null = null;
  let queued: Promise<void> | null = null;
  /**
   * Write the ranks again, on each change that can move them: a task's write (its stage, its waits), the set of open
   * tasks, a level, and main's health. A call while a write runs waits for one more write after it, which every call
   * in the meantime shares, so a burst of task writes costs two writes.
   */
  function republish(): Promise<void> {
    if (!publishing) {
      publishing = publish()
        .catch((cause) => warnAwake(bb.log, "the ranks are not written for heavy-suite", cause))
        .finally(() => {
          publishing = null;
        });
      return publishing;
    }
    queued ??= publishing.then(() => {
      queued = null;
      return republish();
    });
    return queued;
  }

  /**
   * A thread's title, or null for a thread this bb does not know (a practice bb's): the run is then named by its kind.
   */
  async function titleOf(threadId: string): Promise<string | null> {
    try {
      return (await bb.sdk.threads.get({ threadId })).title ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Each slot's holder, then its waiters in the order they take it. A run's task is the open task whose session started
   * it, or else the one whose longest folder holds the run's folder.
   */
  async function slots(): Promise<SlotLine[]> {
    const all = await places();
    const tasks = new Set(all.map((place) => place.threadId));
    const lines: SlotLine[] = [];
    for (const [hostId, here] of byHost(all)) {
      const taskOf = (folder: string) =>
        here
          .filter((place) => folder === place.folder || folder.startsWith(`${place.folder}/`))
          .sort((a, b) => b.folder.length - a.folder.length)[0]?.threadId ?? null;
      const { runs } = await deps.host.call("slotQueue", { heavySuite: await deps.heavySuite() }, { hostId });
      for (const { thread, ...each } of runs) {
        const task = tasks.has(thread) ? thread : taskOf(each.folder);
        const name = task ? ((await bb.sdk.threads.get({ threadId: task })).title ?? task) : ((thread ? await titleOf(thread) : null) ?? OUTSIDE_NAME[each.slot]);
        lines.push({ ...each, task, name, hostId });
      }
    }
    return lines;
  }

  let waits: TaskSlotWait[] = [];
  /** Whether the last read landed: the page is given its waits, and asks for a read of its own before the first one and after one that failed. */
  let landed = false;
  /** The slots whose queue the chief heard of: a queue reaches it once, until no counted run waits for the slot. */
  const told = new Set<string>();
  const slotName = ({ slot, swarm }: Pick<SlotLine, "slot" | "swarm">) => (swarm ? `${slot} slot of the swarm ${code(swarm)}` : `${slot} slot`);
  const nameOf = (line: SlotLine) => (line.task ? code(line.task) : line.name);
  /**
   * Tell the chief once of each slot whose queue holds other tasks up (read/slots.ts, slotQueues). The notice holds
   * the slot's holder and each counted waiter's minutes. A run that joins a queue the chief heard of wakes it no more.
   */
  async function tellChief(lines: readonly SlotLine[]): Promise<void> {
    const queues = slotQueues(lines, Date.now());
    for (const key of told) if (!queues.some((queue) => slotKey(queue) === key && queue.waiting.length > 0)) told.delete(key);
    for (const queue of queues) {
      const { holder, waiting, atRisk } = queue;
      if (!atRisk || told.has(slotKey(queue))) continue;
      await deps.notifyChief(waiting.find((line) => line.task)?.task ?? null, {
        title: `${waiting.length} ${waiting.length === 1 ? "run waits" : "runs wait"} for the ${slotName(queue)}, the longest ${Math.max(...waiting.map((line) => minutesSince(line.since)))} min`,
        lines: [
          holder ? `${nameOf(holder)} holds it for ${minutesSince(holder.since)} min, running ${code(holder.command)}.` : "No run holds it at this read.",
          ...waiting.map((line) => `${nameOf(line)} waits ${minutesSince(line.since)} min, to run ${code(line.command)}.`),
        ],
        next: "Read the slots with visor_chief_tasks, as your instructions on a slot queue say.",
      });
      told.add(slotKey(queue));
    }
  }

  /** The holders already asked to yield, by slot, pid and since: each is asked once. */
  let yielded = new Set<string>();
  /**
   * Stop the holder of a heavy or commit slot for an urgent light task whose run is first in line, unless the holder
   * runs for an urgent task too: heavy-suite stops it, queues it again, and runs it after (bin/heavy-suite). The
   * chief hears of each stop.
   */
  async function yieldSlot(lines: readonly SlotLine[]): Promise<void> {
    const keyOf = (line: SlotLine) => `${slotKey(line)}:${line.pid}:${line.since}`;
    const levelOf = new Map((await ranks()).map((each) => [each.threadId, each.level] as const));
    for (const own of bySlot(lines.filter((line) => YIELDING_SLOTS.includes(line.slot)))) {
      const holder = own.find((line) => line.state === "holds");
      const first = own.find((line) => line.state === "waits");
      if (!holder || !first?.task || yielded.has(keyOf(holder))) continue;
      if (levelOf.get(first.task) !== PRIORITY.urgent || (holder.task && levelOf.get(holder.task) === PRIORITY.urgent)) continue;
      if (!LIGHT_TIERS.includes((await deps.readTask(first.task))?.tier?.level ?? "")) continue;
      yielded.add(keyOf(holder));
      const { sent } = await deps.host.call("slotYield", { pid: holder.pid }, { hostId: holder.hostId });
      if (!sent) continue;
      await deps.notifyChief(first.task, {
        title: `An urgent light task took the ${slotName(holder)}`,
        lines: [
          `${nameOf(holder)} stopped its run of ${code(holder.command)} after ${minutesSince(holder.since)} min, for ${nameOf(first)}.`,
          "It runs again from its start once the urgent run ends, ahead of every run that is not urgent.",
        ],
        next: "Nothing waits on you: tell the user only if they ask about the slot.",
      });
    }
    const live = new Set(lines.map(keyOf));
    yielded = new Set([...yielded].filter((key) => live.has(key)));
  }

  /**
   * Read each task's wait for a slot, and its holder. The sidebar reads them again when they changed, and the chief
   * hears of a long one. A wait whose slot no run holds, between one holder and the next, or whose holder is its own
   * task, shows nothing.
   */
  async function readWaits(): Promise<TaskSlotWait[]> {
    const lines = await slots().catch((cause: unknown) => {
      landed = false;
      throw cause;
    });
    const found: TaskSlotWait[] = [];
    for (const line of lines) {
      if (line.state !== "waits" || !line.task) continue;
      const holder = lines.find((each) => slotKey(each) === slotKey(line) && each.state === "holds");
      if (!holder || holder.task === line.task) continue;
      found.push({ threadId: line.task, since: line.since * MS_PER_SECOND, holder: holder.name });
    }
    landed = true;
    if (JSON.stringify(found) !== JSON.stringify(waits)) {
      waits = found;
      bb.realtime.publish(SLOTS_CHANGED, {});
    }
    // A notice the chief does not get is logged on its own: the sidebar still gets the waits.
    await tellChief(lines).catch((cause) => warnAwake(bb.log, "the chief is not told of a slot queue", cause));
    await yieldSlot(lines).catch((cause) => warnAwake(bb.log, "no slot is yielded to an urgent run", cause));
    return found;
  }
  let reading: Promise<TaskSlotWait[]> | null = null;
  function slotWaits(): Promise<TaskSlotWait[]> {
    reading ??= readWaits().finally(() => {
      reading = null;
    });
    return reading;
  }
  /**
   * Read the slots every SLOT_READ_MS until the plugin is disposed: nothing tells the plugin when a run starts or stops
   * waiting. Each read then runs `alsoEach`, for another watch that needs a clock this fine.
   */
  function watchSlots(alsoEach: () => Promise<void>): void {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = async () => {
      await slotWaits().catch((cause) => warnAwake(bb.log, "the slots are not read for the sidebar", cause));
      await alsoEach().catch((cause) => warnAwake(bb.log, "a watch on the slot read failed", cause));
    };
    const next = () => {
      timer = setTimeout(() => void read().finally(next), SLOT_READ_MS);
      // The read keeps no process alive by itself: the plugin's host lives on its own work.
      timer.unref();
    };
    bb.onDispose(() => clearTimeout(timer));
    next();
  }
  return { handlers, commands, ranks, setByUser, setByChief, setFits, fits, republish, slots, slotWaits, watchSlots };
}

export type Ranks = ReturnType<typeof createRanks>;
