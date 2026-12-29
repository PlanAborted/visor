// A task saved for later: bb holds its ask as a message with a send date, so its session has run no turn and bb has
// made no worktree. The task stands deferred until the user's word takes it up, and then its ask goes first.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import type { First, Hold, Task } from "../../model/index.js";
import { code, messageOf, SLOW_READ_CRON, type Notice, type SendRule } from "../../kernel/index.js";
import { taskRef } from "../../read/lines.js";
import { TASK_COMMAND } from "../../read/move.js";
import { readWaitEnd, waitOfStep, type WaitTarget } from "../../read/waits.js";

const DAY_MS = 24 * 60 * 60_000;
/**
 * How far ahead bb is told to send a saved task's ask. bb 0.52.1 arms one timer for that date, and a timer past 2^31 - 1 ms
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
/** How soon a message whose task did not start tries again: each try fetches the setup's origin. */
const FAILED_RECHECK_MS = 60_000;
const SAVED_REFUSAL = "The user saved this task for later, and only their word starts it: it takes no message before that.";

export interface SavedDeps {
  readTask(threadId: string): Promise<Task | null>;
  updateTask(threadId: string, change: (task: Task) => Task): Promise<Task>;
  openThreads(): Promise<readonly string[]>;
  waitTarget(threadId: string): Promise<WaitTarget>;
  notifyChief(threadId: string, content: Notice): Promise<void>;
  /** Why a task started in a bb project now would build on old code, or null (where.ts, setupStale). */
  staleSetup(projectId: string): Promise<string | null>;
  gateSends(rule: SendRule): void;
}

export function createSaved(bb: BbPluginApi, deps: SavedDeps) {
  const { readTask, updateTask } = deps;
  const queue = bb.sdk.threads.queuedMessages;

  /** The reason the last take-up of a task failed, as its waiting message shows it. */
  const failures = new Map<string, string>();
  /** The start of each task on its way: a second word on the task shares it, and hears how it ends. */
  const starts = new Map<string, Promise<void>>();

  const isAsk = (row: { state: string; content: readonly { type: string; text?: string }[] }) =>
    row.state !== FAILED && row.content.some((part) => part.type === "text" && (part.text ?? "").startsWith(`${TASK_COMMAND} `));
  /** The ask bb still holds for a thread that never ran, or undefined. bb leaves it out while it decides on it. */
  const askOf = async (threadId: string) => (await queue.list({ threadId })).find(isAsk);

  /** Let bb send the ask now. */
  async function release(threadId: string): Promise<void> {
    const ask = await askOf(threadId);
    if (!ask) throw new Error("bb no longer holds this task's ask, so it cannot start: save it again.");
    if (ask.sendAt !== null) await queue.update({ threadId, queuedMessageId: ask.id, expectedUpdatedAt: ask.updatedAt, sendAt: null });
    // An ask whose date came waits on this plugin, and a cleared date does not end that wait: bb asks again now.
    await bb.experimental_hooks.recheck("message.dispatch");
  }

  /**
   * Release a saved task's ask, then end its hold. The mark is written first: the send rule lets the ask go on it, and a
   * reload in between finds it and goes on. A failure takes the mark back: the task stays saved.
   */
  async function start(threadId: string): Promise<void> {
    await updateTask(threadId, (latest) => (latest.hold?.saved ? { ...latest, hold: { ...latest.hold, takenUp: true } } : latest));
    try {
      const stale = await deps.staleSetup((await bb.sdk.threads.get({ threadId })).projectId);
      if (stale) throw new Error(stale);
      await release(threadId);
    } catch (cause) {
      failures.set(threadId, messageOf(cause));
      await updateTask(threadId, (latest) => (latest.hold?.takenUp ? { ...latest, hold: { ...latest.hold, takenUp: false } } : latest));
      throw cause;
    }
    failures.delete(threadId);
    await endHold(threadId);
  }

  const endHold = (threadId: string) => updateTask(threadId, (latest) => (latest.hold?.saved ? { ...latest, hold: null } : latest));

  /** Start a saved task on the user's word: its ask goes to its session. False for a task that is not saved. */
  async function takeUp(threadId: string): Promise<boolean> {
    if (!(await readTask(threadId))?.hold?.saved) return false;
    const starting = starts.get(threadId) ?? start(threadId).finally(() => starts.delete(threadId));
    starts.set(threadId, starting);
    await starting;
    return true;
  }

  // On a thread that never ran, bb starts the session with whichever message comes first. The ask goes first: a message
  // of the user's own takes the saved task up and waits behind it, and any other message is refused.
  deps.gateSends(async ({ thread, queuedMessages, senderThreadId, originPluginId, initiator }) => {
    if (thread.status !== PENDING) return null;
    const task = await readTask(thread.id);
    if (!task) return null;
    const saved = task.hold?.saved === true && !task.hold.takenUp;
    if (queuedMessages.some(isAsk)) return saved ? { wait: SAVED_WAIT, recheckAt: Date.now() + SAVE_AHEAD_MS } : null;
    if (!(await askOf(thread.id))) return null;
    if (!saved) return { wait: ASK_FIRST, recheckAt: Date.now() + ASK_FIRST_RECHECK_MS };
    if (initiator !== "user" || senderThreadId !== null || originPluginId !== null) return SAVED_REFUSAL;
    // Not awaited: bb decides on this message meanwhile, and asks about it again, which tries a failed start again.
    void takeUp(thread.id).catch((cause) => bb.log.warn(`the saved task ${thread.id} not started: ${messageOf(cause)}`));
    const failure = failures.get(thread.id);
    return failure ? { wait: failure, recheckAt: Date.now() + FAILED_RECHECK_MS } : { wait: ASK_FIRST, recheckAt: Date.now() + ASK_FIRST_RECHECK_MS };
  });

  /** End the hold of a saved task whose ask left bb's queue by the user's own press there: its session runs. */
  async function started(threadId: string): Promise<void> {
    if (!(await readTask(threadId))?.hold?.saved) return;
    if (await askOf(threadId)) return;
    await endHold(threadId);
  }

  /** Do this for each saved task among these: one that fails leaves the others theirs. */
  async function eachSaved(threadIds: readonly string[], act: (threadId: string, hold: Hold) => Promise<void>): Promise<void> {
    for (const threadId of threadIds) {
      try {
        const hold = (await readTask(threadId))?.hold;
        if (hold?.saved) await act(threadId, hold);
      } catch (cause) {
        bb.log.warn(`the saved task ${threadId} not kept: ${messageOf(cause)}`);
      }
    }
  }

  /** Move the send date of a saved task's ask ahead, before it comes. An ask whose date came gets a new one. */
  async function moveAhead(threadId: string): Promise<void> {
    const now = Date.now();
    const ask = await askOf(threadId);
    if (!ask || (ask.sendAt !== null && ask.sendAt >= now + MOVE_AHEAD_MS)) return;
    // Read after the ask: a start marks the task before it releases the ask, and a date would hold a released ask back.
    const hold = (await readTask(threadId))?.hold;
    if (!hold?.saved || hold.takenUp) return;
    await queue.update({ threadId, queuedMessageId: ask.id, expectedUpdatedAt: ask.updatedAt, sendAt: now + SAVE_AHEAD_MS });
  }

  /** Keep a saved task in step with bb: one whose session ran while the plugin was away is saved no more. */
  async function keep(threadId: string): Promise<void> {
    if ((await bb.sdk.threads.get({ threadId })).status === PENDING) await moveAhead(threadId);
    else await endHold(threadId);
  }
  bb.background.schedule("saved-tasks", SLOW_READ_CRON, async () => eachSaved(await deps.openThreads(), keep));

  /** At the plugin's start: keep each saved task, and go on with each take-up a reload cut. */
  const load = (threadIds: readonly string[]) =>
    eachSaved(threadIds, async (threadId, hold) => {
      await keep(threadId);
      if (hold.takenUp) await takeUp(threadId);
    });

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
        next: `Tell the user in one line, with the line ${code(taskRef(threadId))}. Never start it: only their word does.`,
      });
    } catch (cause) {
      await updateTask(threadId, (latest) => (latest.hold?.saved ? withFirst(latest, first, null) : latest));
      throw cause;
    }
  }

  return { takeUp, started, load, readFirst };
}
