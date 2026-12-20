// What the chief learns of its tasks beside the moves it can take (wake.ts): a task's landing, merge and close, and a
// new turn after a failed one. None asks the chief to act, so none starts a chief turn: each is kept for its next
// read of visor_chief_tasks, so it never tells the user where a task stands from a picture that aged.
import { messageOf } from "../../kernel/cli.js";
import type { ChiefDeps } from "./index.js";
import type { ChiefStore } from "./state.js";

/** An event in a task's life the chief learns of: none asks it to act. */
export const TaskEvent = { landed: "landed", merged: "merged", closed: "closed", restarted: "restarted" } as const;
export type TaskEvent = (typeof TaskEvent)[keyof typeof TaskEvent];

/** A thread whose last turn failed: its next turn's start is a restart. */
const failedKey = (threadId: string) => `failed-turn:${threadId}`;

export function createEvents(deps: ChiefDeps, store: ChiefStore) {
  const { bb } = deps;

  /** Keep an event of a task of the chief's own: a thread under the chief that holds a task. */
  async function heard(threadId: string, event: TaskEvent): Promise<void> {
    const chiefId = store.id();
    if (!chiefId || threadId === chiefId) return;
    const thread = await bb.sdk.threads.get({ threadId });
    if (thread.parentThreadId !== chiefId || !(await deps.readTask(threadId))) return;
    await store.hear({ threadId, event, at: Date.now() });
  }

  /** Keep an event for the chief, logging one not kept: the event stands whatever the keeping does. */
  async function tell(threadId: string, event: TaskEvent): Promise<void> {
    await heard(threadId, event).catch((cause) => bb.log.warn(`the chief's record of ${threadId} ${event} not kept: ${messageOf(cause)}`));
  }

  /** Keep that a thread failed its turn: bb tells the chief of a task's failure itself, and its restart is kept here (heard reads whose task it is). */
  async function failed(threadId: string): Promise<void> {
    const chiefId = store.id();
    if (!chiefId || threadId === chiefId) return;
    await bb.storage.kv.set(failedKey(threadId), Date.now());
  }

  /** A turn started on a task that failed its last one: whoever restarted it (bb's retry, the user, the chief), the chief learns it. */
  async function started(threadId: string): Promise<void> {
    if ((await bb.storage.kv.get(failedKey(threadId))) === undefined) return;
    await bb.storage.kv.delete(failedKey(threadId));
    await tell(threadId, TaskEvent.restarted);
  }

  bb.events.on("thread.archived", ({ thread }) => void tell(thread.id, TaskEvent.closed));
  bb.events.on("thread.failed", ({ thread }) => void failed(thread.id).catch((cause) => bb.log.warn(`failed turn of ${thread.id} not kept: ${messageOf(cause)}`)));
  bb.events.on("thread.active", ({ thread }) => void started(thread.id).catch((cause) => bb.log.warn(`restart of ${thread.id} not kept: ${messageOf(cause)}`)));

  return { tell };
}
