// The deferrals domain: the threads the user set aside until a date, from a thread's right-click menu.
//
// A thread set aside is quiet until its date: no push, no On you item, no chief wake (the tasks and chief domains ask
// isDeferred). At its date, by one timer, at the user's Undefer, or at the write of its task that changes its phase, it
// returns and is looked at once, so what it still waits on notifies then. A thread with no task has bb's own notices muted while it is aside.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { PUSH } from "../../kernel/index.js";
import { deferralOutgrown } from "../../read/sidebar.js";
import { DEFERRALS_CHANGED, deferralSchema, type Deferral, type RpcInput, type Task } from "../../model/index.js";

const PREFIX = "deferred:";
const deferralKey = (threadId: string) => `${PREFIX}${threadId}`;
const MUTED = "muted";
const levelsSchema = z.object({ threads: z.record(z.string(), z.object({ own: z.string() })) });
/** The longest wait one timer holds, 2^31 - 1 ms (about 24.8 days): Node runs a longer one at once, so a later date waits in turns. */
const MAX_TIMER_MS = 2_147_483_647;

export interface DeferralsDeps {
  readTask(threadId: string): Promise<Task | null>;
  /** Mark a task's wait on the user since it was set aside, until it came back, as held time (read/flow.ts, withAside). */
  keepAside(threadId: string, from: number, back: number): Promise<void>;
  /** Look at a thread's On you once it settles (the tasks domain's notifier). */
  notify(threadId: string): void;
  /** Wake the chief for a thread when it can act on it (the chief domain). */
  wakeChief(threadId: string): Promise<boolean>;
  /** Forget what the chief was last woken for on a thread, so its return wakes it again (the chief domain). */
  forgetWake(threadId: string): Promise<void>;
  /** The chief's thread, which is never set aside: every task is its child. */
  chiefId(): string | null;
}

export function createDeferrals(bb: BbPluginApi, deps: DeferralsDeps) {
  const read = async (threadId: string): Promise<Deferral | null> => {
    const stored = await bb.storage.kv.get<unknown>(deferralKey(threadId));
    return stored === undefined ? null : deferralSchema.parse(stored);
  };

  async function all(): Promise<Record<string, Deferral>> {
    const deferrals: Record<string, Deferral> = {};
    for (const key of await bb.storage.kv.list(PREFIX)) {
      deferrals[key.slice(PREFIX.length)] = deferralSchema.parse(await bb.storage.kv.get<unknown>(key));
    }
    return deferrals;
  }

  /** Whether a thread is set aside now. A deferral its task outgrew ends here, as its caller looks at the thread anyway. */
  async function isDeferred(threadId: string): Promise<boolean> {
    const lead = (await deps.readTask(threadId))?.part?.lead;
    if (lead && (await isDeferred(lead))) return true;
    const deferral = await read(threadId);
    if (!deferral || deferral.until <= Date.now()) return false;
    if (!deferralOutgrown(deferral, await deps.readTask(threadId))) return true;
    await end(threadId, deferral);
    return false;
  }

  const setLevel = (threadId: string, level: string) =>
    bb.sdk.plugins.callRpc({ pluginId: PUSH, method: "threadNotifications.set", input: { threadId, level }, outputSchema: z.unknown() });

  /** A thread with no task keeps bb's own notices: mute them while it is aside, keeping its own level to restore. */
  async function muteOwn(threadId: string): Promise<string | null> {
    if (await deps.readTask(threadId)) return null;
    const { threads } = await bb.sdk.plugins.callRpc({ pluginId: PUSH, method: "threadNotifications.list", input: { threadIds: [threadId] }, outputSchema: levelsSchema });
    const own = threads[threadId]?.own ?? "inherit";
    if (own !== MUTED) await setLevel(threadId, MUTED);
    return own;
  }

  async function end(threadId: string, deferral: Deferral): Promise<void> {
    // A thread deleted while aside has no level to restore: its deferral still ends.
    if (deferral.ownLevel !== null && deferral.ownLevel !== MUTED) {
      await setLevel(threadId, deferral.ownLevel).catch((cause) => bb.log.warn(`${threadId}'s own notices are not restored: ${String(cause)}`));
    }
    await bb.storage.kv.delete(deferralKey(threadId));
    // After the deferral is gone: the task's write looks for one it outgrew.
    if (deferral.at !== null) await deps.keepAside(threadId, deferral.at, Date.now()).catch((cause) => bb.log.warn(`${threadId}'s time aside is not marked as held: ${String(cause)}`));
    bb.realtime.publish(DEFERRALS_CHANGED, { threadId });
    bb.log.info(`${threadId} is back from its deferral`);
    rearm();
  }

  async function bringBack(threadId: string, deferral: Deferral): Promise<void> {
    await end(threadId, deferral);
    deps.notify(threadId);
    await deps.wakeChief(threadId);
  }

  const notBack = (threadId: string) => (cause: unknown) => bb.log.warn(`${threadId} is not back from its deferral yet: ${String(cause)}`);

  async function returnDue(): Promise<void> {
    for (const [threadId, deferral] of Object.entries(await all())) {
      if (deferral.until <= Date.now()) await bringBack(threadId, deferral).catch(notBack(threadId));
    }
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  /**
   * Wake once, at the earliest date of a thread set aside, and arm again from there. The timer counts the machine's
   * sleep: a date that passed while it slept returns its thread at the wake.
   */
  async function arm(): Promise<void> {
    const dates = Object.values(await all()).map((each) => each.until);
    clearTimeout(timer);
    timer = undefined;
    if (dates.length === 0) return;
    const wait = Math.min(Math.max(Math.min(...dates) - Date.now(), 0), MAX_TIMER_MS);
    timer = setTimeout(() => void returnDue().catch((cause) => bb.log.warn(`the threads set aside are not read for their return: ${String(cause)}`)).finally(rearm), wait);
  }
  const rearm = () => void arm().catch((cause) => bb.log.warn(`the return of the threads set aside is not armed: ${String(cause)}`));
  bb.onDispose(() => clearTimeout(timer));
  rearm();

  /** A thread's task was written: a deferral it outgrew, by a change of phase after it, ends now. */
  async function outgrow(threadId: string): Promise<void> {
    await (async () => {
      const deferral = await read(threadId);
      if (deferral && deferralOutgrown(deferral, await deps.readTask(threadId))) await bringBack(threadId, deferral);
    })().catch(notBack(threadId));
  }

  const handlers = {
    deferrals_all: () => all(),
    defer_set: async ({ threadId, until }: RpcInput<"defer_set">) => {
      if (threadId === deps.chiefId()) throw new Error("The chief is never deferred: every task is its child");
      // A thread deferred again keeps the level it had before its first deferral, and its time aside counts from that one.
      const first = await read(threadId);
      const ownLevel = first?.ownLevel ?? (await muteOwn(threadId));
      const deferral: Deferral = { until, ownLevel, at: first?.at ?? Date.now() };
      await bb.storage.kv.set(deferralKey(threadId), deferral);
      bb.realtime.publish(DEFERRALS_CHANGED, { threadId });
      rearm();
      // What the thread was notified of or woke the chief for is forgotten, so it notifies and wakes again at its return.
      deps.notify(threadId);
      await deps.forgetWake(threadId);
      return deferral;
    },
    defer_clear: async ({ threadId }: RpcInput<"defer_clear">) => {
      const deferral = await read(threadId);
      if (deferral) await bringBack(threadId, deferral);
      return null;
    },
  };

  return { handlers, all, isDeferred, bringBack, outgrow };
}
