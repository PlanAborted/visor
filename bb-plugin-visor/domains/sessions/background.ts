// A background command or agent of a resting session that runs past its bound. While it runs, the plugin sends the
// session nothing and the chief is not woken for it (waitsOnBackground), as Claude Code starts the session's next turn
// when it ends. One that never ends, such as a dev server or a watcher that matches itself, would hold the task with
// nobody told. bb reports a background task's start and status, never its output, progress or start time, so the
// watch reads only how long each one has run since it first saw it: past the bound it sends the session once to read
// it and stop it if it hangs, and tells the chief once when it still runs a while after that. The watch runs on the
// plugin's 20-second slot read (domains/ranks, watchSlots), so the bound fires within that read of its time.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import type { Task } from "../../model/index.js";
import { code, type Notice } from "../../kernel/index.js";
import { isWorking } from "../../read/move.js";

/**
 * How long a background command or agent of a resting session may run before it counts as one that never ends. The
 * longest commit gate measured ran 38 minutes (a project's whole suite, 2026-12-04, every test it reached).
 */
export const BACKGROUND_WAIT_MS = 45 * 60_000;
/**
 * How long a background task may still run after the session was sent to it before the chief is told: the 30 minutes
 * of the plugin's slow read, on which the watch first ran, so the session has had that long to act.
 */
const CHIEF_AFTER_MS = 30 * 60_000;
/** The background tasks of each thread the watch saw running, by bb's item id: when it first saw each, and what it did when. */
const seenKey = (threadId: string) => `background-seen:${threadId}`;
/** What the watch did about a background task past its bound: nothing yet, the session sent to it, the chief told. */
const Stage = { seen: 0, sessionSent: 1, chiefTold: 2 } as const;
type Seen = Record<string, { seen: number; stage: (typeof Stage)[keyof typeof Stage]; sentAt?: number }>;
/** bb's status of a background task that still runs. */
const RUNNING = "running";
const MINUTE_MS = 60_000;

export interface BackgroundWatchDeps {
  openThreads(): Promise<readonly string[]>;
  readTask(threadId: string): Promise<Task | null>;
  /** The chief's thread (the chief domain), or null before it loads. */
  chiefId(): string | null;
  /** Send the chief a notice about a task (the chief domain); it throws while there is no chief to tell. */
  notifyChief(threadId: string, content: Notice): Promise<void>;
  /** Send a resting session a notice once per key, past its own background work (the sessions domain). */
  sendOnce(threadId: string, key: string, content: Notice, options: { despiteBackground: true }): Promise<boolean>;
}

type BackgroundTask = { itemId: string; taskType: string; description: string };

/** How to stop a background task from a shell: bb's own command. */
const stopCommand = (threadId: string, itemId: string) => code(`bb thread background-tasks stop ${itemId} ${threadId}`);

function sessionNotice(threadId: string, task: BackgroundTask, minutes: number): Notice {
  return {
    title: `Your background ${task.taskType} has run ${minutes} minutes while you rest`,
    data: { intro: "Its description, quoted", lines: [task.description] },
    next: `Read its output. If it hangs, waits on input or never ends by itself, stop it (Claude Code's own stop, or ${stopCommand(threadId, task.itemId)}) and go on with the task. If it still makes progress, end your turn in one line.`,
  };
}

function chiefNotice(threadId: string, task: BackgroundTask, minutes: number): Notice {
  return {
    title: `A background ${task.taskType} still runs after ${minutes} minutes`,
    lines: [`${code(threadId)}: the plugin sent the session to check it past ${BACKGROUND_WAIT_MS / MINUTE_MS} minutes, and ${CHIEF_AFTER_MS / MINUTE_MS} minutes later it still runs while the session rests.`],
    data: { intro: "Its description, quoted", lines: [task.description] },
    next: `Steer the session with ${code("visor_chief_tell")} to stop it and go on, or stop it with ${stopCommand(threadId, task.itemId)}.`,
  };
}

/** The watch over every open task's background work, run once per read of the clock it is tied to. */
export function createBackgroundWatch(bb: BbPluginApi, deps: BackgroundWatchDeps): () => Promise<void> {
  /** Read one task's background work, and act on what ran past the bound while its session rests. */
  async function watch(threadId: string): Promise<void> {
    const thread = await bb.sdk.threads.get({ threadId });
    const task = await deps.readTask(threadId);
    if (thread.archivedAt || !task) return void (await bb.storage.kv.delete(seenKey(threadId)));
    const { backgroundTasks } = await bb.sdk.threads.experimental_backgroundTasks.list({ threadId });
    const running = backgroundTasks.filter((each) => each.taskStatus === RUNNING);
    const before = (await bb.storage.kv.get<Seen>(seenKey(threadId))) ?? {};
    const now = Date.now();
    // A task no longer listed ended: it leaves the record.
    const seen: Seen = Object.fromEntries(running.map((each) => [each.itemId, before[each.itemId] ?? { seen: now, stage: Stage.seen }]));
    // A working session reads its own work: only a resting one is sent to it.
    if (!isWorking(thread) && !task.hold) {
      for (const each of running) {
        const mark = seen[each.itemId]!;
        const minutes = Math.round((now - mark.seen) / MINUTE_MS);
        if (now - mark.seen < BACKGROUND_WAIT_MS || mark.stage === Stage.chiefTold) continue;
        if (mark.stage === Stage.seen) {
          if (await deps.sendOnce(threadId, `background:${each.itemId}`, sessionNotice(threadId, each, minutes), { despiteBackground: true })) {
            mark.stage = Stage.sessionSent;
            mark.sentAt = now;
          }
          continue;
        }
        if (now - (mark.sentAt ?? mark.seen) < CHIEF_AFTER_MS) continue;
        await deps.notifyChief(threadId, chiefNotice(threadId, each, minutes));
        mark.stage = Stage.chiefTold;
      }
    }
    if (Object.keys(seen).length === 0) await bb.storage.kv.delete(seenKey(threadId));
    else await bb.storage.kv.set(seenKey(threadId), seen);
  }

  // One list of every open task gives bb's count of each one's background work: only a task with some, or one the
  // watch still holds a record of, is read further.
  return async () => {
    const ids = (await deps.openThreads()).filter((id) => id !== deps.chiefId());
    const listed = await bb.sdk.threads.list({ threadIds: ids, includeHidden: true, limit: ids.length });
    const busy = new Set(listed.filter((each) => each.activity.activeBackgroundCommandCount + each.activity.activeBackgroundAgentCount > 0).map((each) => each.id));
    for (const threadId of ids) {
      if (!busy.has(threadId) && (await bb.storage.kv.get<Seen>(seenKey(threadId))) === undefined) continue;
      await watch(threadId).catch((cause) => bb.log.warn(`background work of ${threadId} not read: ${String(cause)}`));
    }
  };
}
