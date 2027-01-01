// A resting session that nothing sends on: its row says it goes on by itself, and no turn's end comes to make it true.
// A clear whose ask never reached the session, a read or a send that threw at the rest, and a rest the plugin missed
// while it reloaded all end there. The watch runs on the plugin's 20-second slot read (domains/ranks, watchSlots). Its
// second look at the same stall does the rest's work again; past the bound it drops the clear and sends the
// session on in the context it has. So the session goes on, or its row says it rests, within two minutes of the rest. A
// landing that waits for the rest is started again at least once a minute until it runs.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { isWorking } from "../../read/move.js";
import { turnOf } from "../../read/turn.js";

/** How long after its first look the watch still waits for the clear: two more looks. A look is 20 seconds apart, and a rest's own work takes a few. */
export const STALL_MS = 60_000;

export interface StalledWatchDeps {
  openThreads(): Promise<readonly string[]>;
  chiefId(): string | null;
  /** What the thread would stand on if nothing sent it on: its asked clear, the move it was not sent, or its landing. Null when it waits on someone. */
  stalledOn(threadId: string): Promise<string | null>;
  /** Whether the work of the thread's last rest still runs, or the plugin's restart of it does. */
  atRestWork(threadId: string): boolean;
  /** Do the work of the rest again. */
  retry(threadId: string): Promise<void>;
  /** Drop an asked clear and send the session on; a send that fails leaves the row saying that it rests. */
  goOnUncleared(threadId: string): Promise<void>;
}

/** `watch` looks at each resting session once. `forget`: the session's task was replaced, so what was seen of it before says nothing. */
export function createStalledWatch(bb: BbPluginApi, deps: StalledWatchDeps): { watch: () => Promise<void>; forget: (threadId: string) => void } {
  const stalls = new Map<string, { on: string; since: number }>();

  async function look(threadId: string): Promise<void> {
    const on = await deps.stalledOn(threadId);
    if (on === null) return void stalls.delete(threadId);
    const stall = stalls.get(threadId);
    // A press writes the task, then sends its own notice: the first look leaves it the time to.
    if (stall?.on !== on) return void stalls.set(threadId, { on, since: Date.now() });
    if (Date.now() - stall.since >= STALL_MS) {
      stalls.delete(threadId);
      return deps.goOnUncleared(threadId);
    }
    if (!deps.atRestWork(threadId)) await deps.retry(threadId);
  }

  async function watch(): Promise<void> {
    const ids = (await deps.openThreads()).filter((id) => id !== deps.chiefId());
    const listed = ids.length === 0 ? [] : await bb.sdk.threads.list({ threadIds: ids, includeHidden: true, limit: ids.length });
    const resting = new Set(
      listed
        // A turn on its way, or one that failed, is what the row says.
        .filter((each) => !each.archivedAt && !isWorking(each) && turnOf({ ...each, runtimeStatus: each.runtime?.displayStatus }) === null)
        .filter((each) => each.activity.activeBackgroundCommandCount + each.activity.activeBackgroundAgentCount === 0)
        .map((each) => each.id),
    );
    for (const threadId of stalls.keys()) if (!resting.has(threadId)) stalls.delete(threadId);
    for (const threadId of resting) {
      await look(threadId).catch((cause) => bb.log.warn(`${threadId} rests with nothing sending it on, and is not sent on yet: ${String(cause)}`));
    }
  }

  return { watch, forget: (threadId) => void stalls.delete(threadId) };
}
