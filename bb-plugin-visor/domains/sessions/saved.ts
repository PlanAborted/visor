// A task saved for later: bb holds its ask as a message with a send date, so its session has run no turn and bb has
// made no worktree. The task stands deferred until the user's word takes it up, and then its ask goes first.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import type { First, Task } from "../../model/index.js";
import { code, messageOf, SLOW_READ_CRON, type Notice, type SendRule } from "../../kernel/index.js";
import { TASK_COMMAND } from "../../read/move.js";
import { readWaitEnd, waitOfStep, type WaitTarget } from "../../read/waits.js";

const DAY_MS = 24 * 60 * 60_000;
/**
 * How far ahead bb is told to send a saved task's ask. bb 0.52 arms one timer for that date, and a timer past 2^31 - 1 ms
 * (24.8 days) fires at once and is armed again for ever, so the date stays nearer than that and moves ahead.
 */
const SAVE_AHEAD_DAYS = 21;
export const SAVE_AHEAD_MS = SAVE_AHEAD_DAYS * DAY_MS;
/** The date moves ahead once less than this is left: a laptop closed for two weeks still finds it in the future. */
const MOVE_AHEAD_DAYS = 14;
const MOVE_AHEAD_MS = MOVE_AHEAD_DAYS * DAY_MS;

/** bb's status of a thread that has run no turn. */
const PENDING = "pending";
/** The states of a queued row that bb gave up on: it never goes by itself. */
const FAILED = "failed_exhausted";
/** Why bb shows a saved task's ask still waits, should its date come. */
const SAVED_WAIT = "You saved this task for later: it starts on your word.";
/** Why bb shows the user's own message waits a moment on a task they take up. */
const ASK_FIRST = "The task starts: its ask goes first.";
/** How soon bb asks again about a message that waits behind the ask: a turn's start takes a few seconds. */
const ASK_FIRST_RECHECK_MS = 2_000;
const SAVED_REFUSAL = "The user saved this task for later, and only their word starts it: it takes no message before that.";

export interface SavedDeps {
  readTask(threadId: string): Promise<Task | null>;
  updateTask(threadId: string, change: (task: Task) => Task): Promise<Task>;
  openThreads(): Promise<readonly string[]>;
  waitTarget(threadId: string): Promise<WaitTarget>;
  notifyChief(threadId: string, content: Notice): Promise<void>;
  gateSends(rule: SendRule): void;
}

export function createSaved(bb: BbPluginApi, deps: SavedDeps) {
  const { readTask, updateTask } = deps;
  const queue = bb.sdk.threads.queuedMessages;

  /** The ask bb still holds for a thread that never ran, or undefined. */
  async function askOf(threadId: string) {
    return (await queue.list({ threadId })).find(
      (row) => row.state !== FAILED && row.content.some((part) => part.type === "text" && part.text.startsWith(`${TASK_COMMAND} `)),
    );
  }

  /** Let bb send the ask now. */
  async function release(threadId: string): Promise<void> {
    const ask = await askOf(threadId);
    if (!ask) throw new Error("bb no longer holds this task's ask, so it cannot start: save it again.");
    if (ask.sendAt !== null) await queue.update({ threadId, queuedMessageId: ask.id, expectedUpdatedAt: ask.updatedAt, sendAt: null });
  }

  /**
   * Start a saved task on the user's word: its ask goes to its session. False for a task that is not saved. The hold
   * ends before bb sends the ask, as the send rule below reads it, and stands again when bb refuses.
   */
  async function takeUp(threadId: string): Promise<boolean> {
    const hold = (await readTask(threadId))?.hold;
    if (!hold?.saved) return false;
    await updateTask(threadId, (latest) => (latest.hold?.saved ? { ...latest, hold: null } : latest));
    try {
      await release(threadId);
    } catch (cause) {
      await updateTask(threadId, (latest) => (latest.hold ? latest : { ...latest, hold }));
      throw cause;
    }
    return true;
  }

  // On a thread that never ran, bb starts the session with whichever message comes first. The ask goes first: a message
  // of the user's own takes the saved task up and waits behind it, and any other message is refused.
  deps.gateSends(async ({ thread, queuedMessages, senderThreadId, originPluginId, initiator }) => {
    if (thread.status !== PENDING) return null;
    const task = await readTask(thread.id);
    if (!task) return null;
    const ask = await askOf(thread.id);
    if (!ask) return null;
    const saved = task.hold?.saved === true;
    if (queuedMessages.some((row) => row.id === ask.id)) return saved ? { wait: SAVED_WAIT, recheckAt: Date.now() + SAVE_AHEAD_MS } : null;
    const users = initiator === "user" && senderThreadId === null && originPluginId === null;
    if (saved && !users) return SAVED_REFUSAL;
    // Not awaited: bb decides on this message meanwhile. A failure is tried again as bb asks about the message again.
    void (saved ? takeUp(thread.id) : release(thread.id)).catch((cause) => bb.log.warn(`the saved task ${thread.id} not started: ${messageOf(cause)}`));
    return { wait: ASK_FIRST, recheckAt: Date.now() + ASK_FIRST_RECHECK_MS };
  });

  /** End the hold of a saved task whose ask left bb's queue by the user's own press there: its session runs. */
  async function started(threadId: string): Promise<void> {
    if (!(await readTask(threadId))?.hold?.saved) return;
    if (await askOf(threadId)) return;
    await updateTask(threadId, (latest) => (latest.hold?.saved ? { ...latest, hold: null } : latest));
  }

  /** Move the send date of each saved task's ask ahead, before it comes. */
  async function moveAhead(): Promise<void> {
    const now = Date.now();
    for (const threadId of await deps.openThreads()) {
      if (!(await readTask(threadId))?.hold?.saved) continue;
      const ask = await askOf(threadId);
      if (ask && (ask.sendAt ?? 0) < now + MOVE_AHEAD_MS) await queue.update({ threadId, queuedMessageId: ask.id, expectedUpdatedAt: ask.updatedAt, sendAt: now + SAVE_AHEAD_MS });
    }
  }
  const keepAhead = () => moveAhead().catch((cause) => bb.log.warn(`the saved tasks' send dates not moved ahead: ${messageOf(cause)}`));
  bb.background.schedule("saved-tasks", SLOW_READ_CRON, keepAhead);

  const withFirst = (task: Task, first: First, metAt: number | null): Task => (task.asked ? { ...task, asked: { ...task.asked, first: { ...first, metAt } } } : task);

  /** Tell the chief once that what a saved task waits for first happened: the user hears it, and nothing starts. */
  async function readFirst(threadId: string): Promise<void> {
    const task = await readTask(threadId);
    const first = task?.hold?.saved ? task.asked?.first : null;
    if (!first?.on || first.metAt !== null) return;
    const target = await deps.waitTarget(first.on);
    const how = readWaitEnd(waitOfStep(target), target);
    if (!how) return;
    // The write claims the notice, so two reads at once tell the chief once.
    let claimed = false;
    await updateTask(threadId, (latest) => (!latest.hold?.saved || latest.asked?.first?.metAt !== null ? latest : ((claimed = true), withFirst(latest, first, Date.now()))));
    if (!claimed) return;
    try {
      await deps.notifyChief(threadId, {
        title: "What a task saved for later waits for first happened",
        lines: [`It waits for: ${first.text}`, `${first.onName ?? "That task"} (${code(first.on)}) ${how}.`],
        next: `Tell the user in one line, with the line ${code(`::task{id="${threadId}"}`)}. Never start it: only their word does.`,
      });
    } catch (cause) {
      await updateTask(threadId, (latest) => (latest.hold?.saved ? withFirst(latest, first, null) : latest));
      throw cause;
    }
  }

  return { takeUp, started, keepAhead, readFirst };
}
