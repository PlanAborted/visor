// What reaches the user as a notification (bb's push-notifications plugin: phone, desktop and web).
// A task notifies only when an item enters the user's On you (queueOf in read/queue.ts), once per item.
// While every channel is off, an item that enters counts as notified and is never sent.
// bb's own notices are muted for the chief and every task, so this is the one notifier of a task;
// a thread with no task keeps bb's own level, which notifies on its cards and its errors, except a run of bb's
// automations, muted as bb creates it.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import type { ChiefState, Task } from "../../model/index.js";
import { asksOf } from "../../read/asks.js";
import { isWorking, MoveFact, moveOf, onceSent, type ThreadState } from "../../read/move.js";
import { handedOver, openMove, queueOf, type QueueRow } from "../../read/queue.js";
import { twiceSaid } from "../../read/row.js";
import { SETTLE_MS, type TurnFacts } from "../../read/turn.js";
import { channelsOn, push, PUSH } from "../../kernel/index.js";

const notifiedKey = (threadId: string) => `notified:${threadId}`;
const levelsSchema = z.object({ threads: z.record(z.string(), z.object({ own: z.string() })) });

/** bb's status of a thread whose session rests. */
const IDLE = "idle";

/**
 * The first item of a task that is the user's in their On you, by its key, or null. A question the
 * chief can still answer from the user's earlier decisions is theirs once the chief brings it, or at once when the
 * chief was not handed it.
 */
export function onYouItem(row: QueueRow, chief: ChiefState | null): string | null {
  return queueOf([row], chief).find((queued) => queued.may !== "decide" || queued.brought || !handedOver(row, chief, queued.item.key))?.item.key ?? null;
}

export interface NotifierDeps {
  bb: BbPluginApi;
  readTask(threadId: string): Promise<Task | null>;
  /** The chief's state as the On you reads it, with the moves the plugin sent each session on; null with no chief. */
  chief(): Promise<ChiefState | null>;
  /** Whether a session rests on background work of its own (the sessions domain). */
  waitsOnBackground(threadId: string): Promise<boolean>;
  /** What holds a session's next turn, as bb says it (the sessions domain); null when nothing does. */
  turnOf(threadId: string): Promise<TurnFacts | null>;
  /** Whether the user set the thread aside until a date (the deferrals domain): it asks nothing of them until then. */
  isDeferred(threadId: string): Promise<boolean>;
}

export function createNotifier({ bb, readTask, chief, waitsOnBackground, turnOf, isDeferred }: NotifierDeps) {
  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  async function check(threadId: string): Promise<void> {
    const task = await readTask(threadId);
    if (!task) return;
    const state = await chief();
    if (threadId === state?.threadId) return;
    const thread = await bb.sdk.threads.get({ threadId });
    const pending = (await bb.sdk.threads.interactions.list({ threadId })).some((each) => each.status === "pending");
    const working = isWorking(thread);
    const threadState = { working, pending, archived: Boolean(thread.archivedAt), turn: await turnOf(threadId) };
    const open = openMove(task, threadId, threadState, state);
    // Only a send-on waits on a background command: no other move reads it.
    const move = open.action && (await waitsOnBackground(threadId)) ? moveOf(task, { ...threadState, background: true }) : open;
    const row = { thread: { id: threadId, parentThreadId: thread.parentThreadId, hasPendingInteraction: pending, status: thread.status }, task, move };
    const quiet = Boolean(thread.archivedAt) || thread.visibility !== "visible" || (await isDeferred(threadId));
    const key = quiet ? null : onYouItem(row, state);
    const last = await bb.storage.kv.get<string>(notifiedKey(threadId));
    // An item that left the On you notifies again if it comes back, but for an ask the session's work alone hides
    // (asks.ts, whileWorking): it comes back unchanged at the rest, or as a new item.
    if (key === null) {
      if (last && !(!quiet && last === hiddenByWork(task, row, threadState, state))) await bb.storage.kv.delete(notifiedKey(threadId));
      return;
    }
    if (last === key) return;
    // While every channel is off the item counts as notified unsent, so turning them on sends no backlog.
    if (!(await channelsOn(bb))) {
      await bb.storage.kv.set(notifiedKey(threadId), key);
      bb.log.info(`On you kept quiet for ${threadId} (${key}): every channel is off`);
      return;
    }
    // The item counts as notified only once the push returns, so a failed push is sent again on the next check.
    const channels = await push(bb, { title: thread.title ?? (task.keys.join(" ") || "A task"), body: onceSent(state?.sent[threadId], move).fact === MoveFact.twice ? twiceSaid(task, move) : move.text, threadId });
    await bb.storage.kv.set(notifiedKey(threadId), key);
    bb.log.info(`On you notified for ${threadId} (${key}) on ${channels.length > 0 ? channels.join(", ") : "no channel"}`);
  }

  /** The item a task's On you shows at its rest when the session's work alone hides it there now, or null. */
  function hiddenByWork(task: Task, row: QueueRow, threadState: ThreadState, state: ChiefState | null): string | null {
    if (!threadState.working) return null;
    const rest = moveOf(task, { ...threadState, working: false });
    const hidden = asksOf(task, false).some((ask) => ask.text === rest.text) && !asksOf(task, true).some((ask) => ask.text === rest.text);
    return hidden ? onYouItem({ ...row, thread: { ...row.thread, status: IDLE }, move: rest }, state) : null;
  }

  return {
    /** Look at a task's On you once it settles: a burst of changes notifies once. */
    schedule(threadId: string): void {
      clearTimeout(timers.get(threadId));
      const timer = setTimeout(() => {
        timers.delete(threadId);
        check(threadId).catch((cause) => bb.log.warn(`On you not notified for ${threadId}: ${String(cause)}`));
      }, SETTLE_MS);
      timer.unref?.();
      timers.set(threadId, timer);
    },
    /**
     * Mute bb's own notices of these threads, leaving any level the user set on one: the plugin
     * notifies for them. An archived or deleted thread has none to mute.
     */
    async mute(threadIds: readonly string[]): Promise<void> {
      for (let at = 0; at < threadIds.length; at += 200) {
        const ids = threadIds.slice(at, at + 200);
        const listed = await bb.sdk.threads.list({ threadIds: ids, includeHidden: true, limit: ids.length });
        const chunk = listed.map((thread) => thread.id);
        if (chunk.length === 0) continue;
        const { threads } = await bb.sdk.plugins.callRpc({
          pluginId: PUSH,
          method: "threadNotifications.list",
          input: { threadIds: chunk },
          outputSchema: levelsSchema,
        });
        // A level muted only through a parent, the chief, holds no more once the task leaves it.
        for (const threadId of chunk.filter((id) => (threads[id]?.own ?? "inherit") === "inherit")) {
          await bb.sdk.plugins.callRpc({
            pluginId: PUSH,
            method: "threadNotifications.set",
            input: { threadId, level: "muted" },
            outputSchema: z.unknown(),
          });
        }
      }
    },
  };
}
export type Notifier = ReturnType<typeof createNotifier>;
