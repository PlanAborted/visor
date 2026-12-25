// A task's turn that the machine's sleep cut: Claude Code ends it with its sleep error, which carries no error
// category, so bb's provider-retry declines it as not-retryable. The plugin resumes such a turn once, after the machine
// is fully awake with its network up (never in a DarkWake, which sleeps again within seconds), and tells the chief
// when the resumed turn is cut again. While the resume waits, the chief's steer is refused: it would start a turn
// that a DarkWake can cut too.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { TURNS_CHANGED, awakeWithNetwork, type HostClient, type Task } from "../../model/index.js";
import { code, serial, type Notice, type SendRule } from "../../kernel/index.js";

/** What Claude Code's turn ends with when the machine slept mid-response ("API Error: Your computer went to sleep mid-response. ..."). */
export const SLEEP_CUT = "Your computer went to sleep mid-response";
/** What the chief reads when bb refuses its message to a task whose cut turn the plugin resumes. */
export const SLEEP_CUT_REFUSAL =
  "The laptop's sleep cut this task's turn, and the plugin resumes it by itself once the laptop is fully awake. A message now would start a turn that the next sleep can cut too.";
/**
 * How often the plugin asks the host whether the machine is fully awake while a resume waits. A full wake's network
 * is up within NETWORK_AFTER_WAKE_MS, so 15 s adds at most a quarter to that wait.
 */
export const SLEEP_CUT_READ_MS = 15_000;

/** The cut turns the plugin holds, by thread: when the sleep cut each, and when the plugin resumed it (null while it waits). */
const CUTS_KEY = "sleep-cuts";
type Cut = { cutAt: number; resumedAt: number | null };
type Cuts = Record<string, Cut>;

/** bb's status of a thread whose last turn failed: a resume re-submits that turn. */
const FAILED = "error";

export interface SleepCutDeps {
  host: HostClient;
  /** A thread's task (the tasks domain), or null for a thread that is no task. */
  readTask(threadId: string): Promise<Task | null>;
  /** The chief's thread (the chief domain), or null before it loads. */
  chiefId(): string | null;
  /** Send the chief a notice about a task (the chief domain); it throws while there is no chief to tell. */
  notifyChief(threadId: string, content: Notice): Promise<void>;
  gateSends(rule: SendRule): void;
}

export function createSleepCuts(bb: BbPluginApi, deps: SleepCutDeps): { isCut(threadId: string): Promise<boolean> } {
  const read = async (): Promise<Cuts> => (await bb.storage.kv.get<Cuts>(CUTS_KEY)) ?? {};
  const turn = serial();
  /**
   * Change one thread's cut, one change at a time, as one sleep cuts every running task at once: next gives the new
   * cut, null to drop it, or undefined to leave it.
   */
  function edit(threadId: string, next: (cut: Cut | undefined) => Cut | null | undefined): Promise<void> {
    return turn(CUTS_KEY, async () => {
      const cuts = await read();
      const cut = next(cuts[threadId]);
      if (cut === undefined) return;
      const { [threadId]: _dropped, ...rest } = cuts;
      await bb.storage.kv.set(CUTS_KEY, cut ? { ...rest, [threadId]: cut } : rest);
      bb.realtime.publish(TURNS_CHANGED, {});
    });
  }
  const waiting = (cuts: Cuts) => Object.entries(cuts).filter(([, cut]) => cut.resumedAt === null);

  let timer: ReturnType<typeof setTimeout> | undefined;
  bb.onDispose(() => clearTimeout(timer));
  /** Ask again in SLEEP_CUT_READ_MS while a resume waits; one timer serves every waiting cut. */
  function arm(): void {
    if (timer) return;
    timer = setTimeout(() => {
      timer = undefined;
      void resumeReady()
        .catch((cause) => bb.log.warn(`sleep-cut turns not resumed: ${String(cause)}`))
        .finally(async () => waiting(await read()).length > 0 && arm());
    }, SLEEP_CUT_READ_MS);
    // The wait keeps no process alive by itself: the plugin's host lives on its own work.
    timer.unref();
  }

  /**
   * Resume each waiting cut turn whose machine is fully awake with its network up; a thread that moved on is dropped,
   * and a held or deferred task waits for its release.
   */
  async function resumeReady(): Promise<void> {
    for (const [threadId] of waiting(await read())) {
      const thread = await bb.sdk.threads.get({ threadId });
      if (thread.archivedAt || thread.status !== FAILED) {
        await edit(threadId, () => null);
        continue;
      }
      if ((await deps.readTask(threadId))?.hold) continue;
      const environment = thread.environmentId ? await bb.sdk.environments.get({ environmentId: thread.environmentId }) : null;
      if (!environment || !(await awakeWithNetwork(deps.host, environment.hostId))) continue;
      // The claim is the write: two reads at once resume the turn once.
      let claimed = false;
      await edit(threadId, (cut) => (cut?.resumedAt === null ? ((claimed = true), { ...cut, resumedAt: Date.now() }) : undefined));
      if (!claimed) continue;
      await bb.sdk.threads.retry({ threadId, reason: "The laptop's sleep cut this turn; the visor plugin resumes it now that the laptop is awake." });
      bb.log.info(`sleep cut ${threadId}'s turn; resumed after a full wake`);
    }
  }

  /** A task's turn failed: a sleep cut waits for a full wake, a second cut reaches the chief, any other failure is bb's to tell. */
  async function failed(threadId: string, error: string | null): Promise<void> {
    if (deps.chiefId() === threadId || !(await deps.readTask(threadId))) return;
    if (!error?.includes(SLEEP_CUT)) return edit(threadId, (cut) => (cut ? null : undefined));
    // A cut the plugin resumed already is the second: it is dropped, and the chief hears of it.
    let second = false;
    await edit(threadId, (cut) => {
      if (!cut) return { cutAt: Date.now(), resumedAt: null };
      if (cut.resumedAt === null) return undefined;
      second = true;
      return null;
    });
    if (!second) return arm();
    await deps.notifyChief(threadId, {
      title: "The laptop's sleep cut this task's turn again",
      lines: [`The plugin resumed the first cut once the laptop was fully awake, and the sleep cut the resumed turn too. bb's account: ${code(`bb thread log ${threadId}`)}.`],
      next: "The plugin resumes it no more. Send the task on once the laptop stays awake.",
    });
  }

  bb.events.on("thread.failed", ({ thread, error }) => {
    void failed(thread.id, error).catch((cause) => bb.log.warn(`sleep cut not read for ${thread.id}: ${String(cause)}`));
  });
  // A turn that ended well closes its cut: a later cut is a first one again.
  bb.events.on("thread.idle", ({ thread }) => {
    void edit(thread.id, (cut) => (cut ? null : undefined))
      .catch((cause) => bb.log.warn(`sleep cut not closed for ${thread.id}: ${String(cause)}`));
  });
  deps.gateSends(async ({ thread, senderThreadId }) => {
    if (senderThreadId === null || senderThreadId !== deps.chiefId()) return null;
    return (await read())[thread.id]?.resumedAt === null ? SLEEP_CUT_REFUSAL : null;
  });
  // A resume that waited while the plugin was not loaded waits on.
  void read()
    .then((cuts) => waiting(cuts).length > 0 && arm())
    .catch((cause) => bb.log.warn(`sleep-cut turns not read at load: ${String(cause)}`));
  return { isCut: async (threadId) => (await read())[threadId]?.resumedAt === null };
}
