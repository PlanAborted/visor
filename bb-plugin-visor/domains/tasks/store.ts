// The task store: each thread's task under its own key, its interview under another, the index of every task,
// and the index of the open ones.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { interviewSchema, storedTaskSchema, taskSchema, TASKS_CHANGED, type Interview, type Task } from "../../model/index.js";
import { serial } from "../../kernel/index.js";
import { isAgreed } from "../../read/interview.js";
import { withPhase } from "../../read/flow.js";
import { withoutPastRest } from "../../read/rest.js";
import { withLandTrail } from "../../read/landing.js";
import { settlingOf } from "../../read/held.js";
import { withdrawLater } from "../../read/withdraw.js";
import { isPart } from "../../read/swarm.js";
import { waitFacts } from "../../read/waits.js";
import { withoutTypedWaits } from "../../read/typedwait.js";
import type { SessionKind } from "../sessions/index.js";
import { sessionKindOf } from "../../read/tier.js";
import type { Settings } from "../settings/index.js";
import type { Notifier } from "./notify.js";

const INDEX_KEY = "index";
/** The tasks whose thread is not archived (a closed task) or deleted, written only in INDEX_KEY's turn. */
const OPEN_KEY = "index:open";
const taskKey = (threadId: string) => `task:${threadId}`;
type Part = keyof typeof storedTaskSchema.shape;

/** The parts of a stored task its schema cannot read, each read as its fallback: the raw value of each, by part. */
function droppedParts(stored: unknown): Map<Part, unknown> {
  const dropped = new Map<Part, unknown>();
  if (!stored || typeof stored !== "object") return dropped;
  const held = stored as Record<string, unknown>;
  for (const part of Object.keys(storedTaskSchema.shape) as Part[]) {
    if (held[part] === undefined) continue;
    if (!storedTaskSchema.shape[part].unwrap().safeParse(held[part]).success) dropped.set(part, held[part]);
  }
  return dropped;
}

/** A task that counts as one: a swarm's lead or a task of one session, never a part. */
export interface WholeTask {
  threadId: string;
  task: Task;
}

export interface StoreDeps {
  projectOf: Settings["projectOf"];
  /** Put a thread on a session kind's model and effort from its next turn (the sessions domain). */
  runAs: (threadId: string, kind: SessionKind) => Promise<void>;
  notifier: () => Notifier;
  /** The task's landing, a step's state or its hold changed: end the waits this ends (the sessions domain). */
  waitFactsChanged: (threadId: string) => Promise<void>;
  /** The task's ticket keys changed: the waits on it take its new name (the tasks domain). */
  keysChanged: (threadId: string) => Promise<void>;
  /** A thread's task, or with null the set of open tasks, changed (the ranks and deferrals domains, and with null each window's copy of the chief's state). */
  changed: (threadId: string | null) => void;
}

export function createStore(bb: BbPluginApi, deps: StoreDeps) {
  const { projectOf } = deps;
  /** Each thread's part already logged as dropped, so a task read on every pane refresh logs it once. */
  const warned = new Set<string>();
  /**
   * Every write of a thread's task or interview runs in that thread's turn, one at a time, so a change reads
   * what the last write left. One queue holds both: a task write moves an older interview, and an interview
   * write creates a missing task, so two queues would wait on each other. Inside a turn the store calls only
   * the plain putTask and moveInterview, never a queued function of its own thread. The index of every task,
   * which every thread's first write extends, has its own turn under INDEX_KEY, and so has the index of the open tasks.
   *
   * The interview lives under its own key. Two writers share it, the session's tool and the user's presses
   * in the pane, often at the same moment, and a write of the rest of the task never carries an old
   * interview over it.
   */
  const turn = serial();
  const interviewKey = (threadId: string) => `interview:${threadId}`;
  async function readInterview(threadId: string, stored: unknown): Promise<Interview | null> {
    const own = await bb.storage.kv.get<unknown>(interviewKey(threadId));
    // An interview recorded before it had its own key was kept inside the task.
    const held = own ?? (stored && typeof stored === "object" ? (stored as { interview?: unknown }).interview : null) ?? null;
    if (held == null) return null;
    const parsed = interviewSchema.safeParse(held);
    if (!parsed.success) throw new Error(`The interview of ${threadId} cannot be read`);
    return parsed.data;
  }
  /** Change a thread's interview, in the thread's turn: the change reads the interview as the last write left it. */
  function updateInterview<Out>(threadId: string, change: (current: Interview | null) => { interview: Interview | null; out: Out }): Promise<Out> {
    return turn(threadId, async () => {
      const stored = await bb.storage.kv.get<unknown>(taskKey(threadId));
      const { interview, out } = change(await readInterview(threadId, stored));
      if (interview) {
        await bb.storage.kv.set(interviewKey(threadId), interview);
        if (stored == null) await putTask(threadId, taskSchema.parse({}));
        else {
          // A question opened again withdraws the later asks, and an interview that moves on ends the reason of a rest:
          // each a write of the whole task. Otherwise a question opened or
          // answered can move the task to or from the user: its phase is written beside it.
          const task = await readTask(threadId);
          if (task && (withdrawLater(task) !== task || withoutPastRest(task) !== task)) await putTask(threadId, task);
          else {
            const phased = task ? withPhase(task, Date.now()) : task;
            if (phased && phased !== task) await bb.storage.kv.set(taskKey(threadId), { ...(stored as object), phases: phased.phases });
          }
          bb.realtime.publish(TASKS_CHANGED, { threadId });
          deps.changed(threadId);
        }
      }
      return out;
    });
  }

  /** Move an interview kept inside the task by an older plugin to its own key, once. Runs inside the thread's turn. */
  async function moveInterview(threadId: string): Promise<void> {
    if ((await bb.storage.kv.get<unknown>(interviewKey(threadId))) != null) return;
    const held = await readInterview(threadId, await bb.storage.kv.get<unknown>(taskKey(threadId)));
    if (held) await bb.storage.kv.set(interviewKey(threadId), held);
  }

  async function readTask(threadId: string): Promise<Task | null> {
    const stored = await bb.storage.kv.get<unknown>(taskKey(threadId));
    if (stored == null) return null;
    // A stored task that cannot be read at all is an error, never an empty
    // task: a write on top of it would erase what is there.
    const parsed = storedTaskSchema.safeParse(stored);
    if (!parsed.success) throw new Error(`The stored task of ${threadId} cannot be read`);
    for (const [part, raw] of droppedParts(stored)) {
      if (warned.has(`${threadId}:${part}`)) continue;
      warned.add(`${threadId}:${part}`);
      bb.log.warn(`the ${part} of ${threadId} cannot be read and reads as empty; its stored value stays until a new one replaces it: ${JSON.stringify(raw).slice(0, 300)}`);
    }
    // The landing and whether it is work are the project's, as the setting names them now: a task never keeps old ones.
    const project = await projectOf(threadId).then(
      (named) => ({ landing: named?.landing ?? null, work: named?.work === true }),
      (cause) => {
        bb.log.warn(`no project setting read for ${threadId}: ${String(cause)}`);
        return { landing: null, work: null };
      },
    );
    // A swarm's part lands on the swarm's branch, whatever its project lands on.
    const landing = parsed.data.part ? "main" : project.landing;
    // A split that takes in a work repo makes the lead's decisions the user's, in whatever folder the lead is.
    const work = parsed.data.swarm?.work || project.work;
    const interview = await readInterview(threadId, stored);
    // The intent the user agreed is the task's intent: a plan's or a step list's own line never replaces it.
    const intent = isAgreed(interview) ? (interview?.understanding?.purpose ?? parsed.data.intent) : parsed.data.intent;
    return withoutTypedWaits({ ...parsed.data, landing, work, interview, intent });
  }
  /** Write a thread's task. Runs inside the thread's turn. */
  async function putTask(threadId: string, given: Task): Promise<Task> {
    // A step back to an earlier phase withdraws the later asks before the phase is read: they no longer wait on the user.
    const phased = withLandTrail(withPhase(withoutPastRest(withdrawLater(given)), Date.now()), Date.now());
    const before = await bb.storage.kv.get<Pick<Task, "kind" | "tier" | "swarm">>(taskKey(threadId));
    const factsBefore = before ? storedTaskSchema.safeParse(before) : null;
    // A question that stops waiting, however it was answered, holds what was handed over before it until the session rests.
    const task = factsBefore?.success ? { ...phased, settling: settlingOf({ ...withoutTypedWaits(factsBefore.data), landing: null, work: null }, phased, Date.now()) } : phased;
    // A part read as its fallback and written back unchanged keeps its stored value, so a write never erases what a read could not parse.
    const kept: Record<string, unknown> = {};
    for (const [part, raw] of droppedParts(before)) {
      const fallback = storedTaskSchema.shape[part].parse(raw);
      if (JSON.stringify(task[part as keyof Task]) === JSON.stringify(fallback)) kept[part] = raw;
    }
    // A part the read would drop is refused, never written: every reader would see its fallback, and its writer would hear it stored.
    const written = { ...task, ...kept };
    const unreadable = (Object.keys(storedTaskSchema.shape) as Part[]).flatMap((part) => {
      if (part in kept || written[part as keyof Task] === undefined) return [];
      const parsed = storedTaskSchema.shape[part].unwrap().safeParse(written[part as keyof Task]);
      return parsed.success ? [] : parsed.error.issues.map((issue) => `${[part, ...issue.path].join(".")}: ${issue.message}`);
    });
    if (unreadable.length > 0) throw new Error(`Nothing was written: the task of ${threadId} would not read back. ${unreadable.join(" ")}`);
    // A task that starts, or whose tier rises, runs on its kind's model and effort from its next turn.
    if (!before || sessionKindOf(before) !== sessionKindOf(task)) {
      await deps.runAs(threadId, sessionKindOf(task)).catch((cause) => bb.log.warn(`${threadId} not set to its session kind: ${String(cause)}`));
    }
    // The interview is written only under its own key (updateInterview, updateTask). One kept inside an older task moves to its own key first.
    if (task.interview) await moveInterview(threadId);
    // The first write with a step out of todo stamps the build's start, which no later write takes back.
    const buildStarted = task.buildStarted ?? (task.steps.some((step) => step.state !== "todo") ? Date.now() : null);
    await bb.storage.kv.set(taskKey(threadId), { ...task, ...kept, interview: null, buildStarted });
    const added = await turn(INDEX_KEY, async () => {
      const index = (await bb.storage.kv.get<string[]>(INDEX_KEY)) ?? [];
      if (index.includes(threadId)) return false;
      await bb.storage.kv.set(INDEX_KEY, [...index, threadId]);
      await bb.storage.kv.set(OPEN_KEY, [...((await bb.storage.kv.get<string[]>(OPEN_KEY)) ?? []), threadId]);
      return true;
    });
    if (added) {
      // A task notifies through its On you alone: bb's own notices of its thread are muted.
      await deps.notifier().mute([threadId]).catch((cause) => bb.log.warn(`bb's notices of ${threadId} not muted: ${String(cause)}`));
    }
    bb.realtime.publish(TASKS_CHANGED, { threadId });
    deps.notifier().schedule(threadId);
    // Outside this thread's turn: the waiters' writes run in their own turns, and read this task as written.
    if (!factsBefore?.success || waitFacts(factsBefore.data) !== waitFacts(task)) {
      void deps.waitFactsChanged(threadId).catch((cause) => bb.log.warn(`the waits on ${threadId} not read: ${String(cause)}`));
    }
    if (factsBefore?.success && factsBefore.data.keys.join() !== task.keys.join()) {
      void deps.keysChanged(threadId).catch((cause) => bb.log.warn(`the waits on ${threadId} not renamed: ${String(cause)}`));
    }
    deps.changed(threadId);
    return task;
  }
  /** Replace a thread's task whole, in the thread's turn, without reading it: a stored task that cannot be read is replaced too. */
  function replaceTask(threadId: string, task: Task): Promise<Task> {
    return turn(threadId, () => putTask(threadId, task));
  }
  /**
   * Change a thread's task, in the thread's turn: the change reads the task as the last write left it. An interview the
   * change moved, as a yes taken back does, is written under its own key: putTask leaves it out of the task.
   */
  function updateTask(threadId: string, change: (task: Task) => Task): Promise<Task> {
    return turn(threadId, async () => {
      const task = (await readTask(threadId)) ?? taskSchema.parse({});
      const changed = change(task);
      if (changed.interview && changed.interview !== task.interview) await bb.storage.kv.set(interviewKey(threadId), changed.interview);
      return putTask(threadId, changed);
    });
  }
  /**
   * Change a thread's task and drop its interview, in the thread's turn: the task then finds its intent again
   * from a new ask. The change reads the interview still held; one that throws writes nothing and drops nothing.
   * The answers given in the old interview stay in the decision record.
   */
  function restartTask(threadId: string, change: (task: Task) => Task): Promise<Task> {
    return turn(threadId, async () => {
      const task = await readTask(threadId);
      if (!task) throw new Error("This thread has no task yet");
      const changed = change(task);
      await bb.storage.kv.delete(interviewKey(threadId));
      return putTask(threadId, { ...changed, interview: null });
    });
  }
  async function requireTask(threadId: string): Promise<Task> {
    const task = await readTask(threadId);
    if (!task) throw new Error("This thread has no task yet");
    return task;
  }

  /** The interview of a thread, as its own key or the task an older plugin wrote holds it. */
  async function interviewOf(threadId: string): Promise<Interview | null> {
    return readInterview(threadId, await bb.storage.kv.get<unknown>(taskKey(threadId)));
  }
  function changeOpen(change: (open: string[]) => Promise<string[]> | string[]): Promise<void> {
    return turn(INDEX_KEY, async () => {
      const open = (await bb.storage.kv.get<string[]>(OPEN_KEY)) ?? [];
      const next = await change(open);
      if (next === open) return;
      await bb.storage.kv.set(OPEN_KEY, next);
      deps.changed(null);
    });
  }
  const without = (threadId: string) => (open: string[]) => (open.includes(threadId) ? open.filter((id) => id !== threadId) : open);
  const warnOf = (threadId: string) => (cause: unknown) => bb.log.warn(`the index of the open tasks not changed for ${threadId}: ${String(cause)}`);
  bb.events.on("thread.archived", ({ thread }) => changeOpen(without(thread.id)).catch(warnOf(thread.id)));
  bb.events.on("thread.deleted", ({ thread }) => changeOpen(without(thread.id)).catch(warnOf(thread.id)));
  bb.events.on("thread.unarchived", ({ thread }) =>
    changeOpen(async (open) => (!open.includes(thread.id) && (await bb.storage.kv.get<unknown>(taskKey(thread.id))) != null ? [...open, thread.id] : open)).catch(
      warnOf(thread.id),
    ),
  );
  /**
   * The index of the open tasks, built again from bb's threads when the plugin starts, as an archive or a deletion
   * made while it was down sends it no event. A build that fails keeps the index written before; with none, every
   * task reads as open.
   */
  const built = turn(INDEX_KEY, async () => {
    const index = (await bb.storage.kv.get<string[]>(INDEX_KEY)) ?? [];
    try {
      const listed = new Set<string>();
      for (let at = 0; at < index.length; at += 200) {
        const ids = index.slice(at, at + 200);
        for (const thread of await bb.sdk.threads.list({ threadIds: ids, includeHidden: true, limit: ids.length })) {
          if (thread.archivedAt == null) listed.add(thread.id);
        }
      }
      await bb.storage.kv.set(OPEN_KEY, index.filter((id) => listed.has(id)));
    } catch (cause) {
      bb.log.warn(`the index of the open tasks not built again: ${String(cause)}`);
      if ((await bb.storage.kv.get<string[]>(OPEN_KEY)) == null) await bb.storage.kv.set(OPEN_KEY, index);
    }
  });
  /** The threads of the open tasks, in the order they started or came back from the archive. */
  async function openThreads(): Promise<string[]> {
    await built;
    return (await bb.storage.kv.get<string[]>(OPEN_KEY)) ?? [];
  }

  /** The threads of every task the plugin has kept, open or closed, in the order they started. */
  async function allThreads(): Promise<string[]> {
    return (await bb.storage.kv.get<string[]>(INDEX_KEY)) ?? [];
  }

  /** Every task the plugin has kept, open or closed, a swarm once as its lead: what a count of tasks reads. */
  async function wholeTasks(): Promise<WholeTask[]> {
    const whole: WholeTask[] = [];
    for (const threadId of await allThreads()) {
      const task = await readTask(threadId);
      if (task && !isPart(task)) whole.push({ threadId, task });
    }
    return whole;
  }

  return { readTask, replaceTask, updateTask, restartTask, requireTask, interviewOf, updateInterview, openThreads, allThreads, wholeTasks };
}
