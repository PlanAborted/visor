// What a press shows before the server answers: a task put off or brought back, over the deferrals as they were read.
import { useMemo, useSyncExternalStore } from "react";
import { experimental_showErrorToast as showErrorToast, type PluginRpcClient } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import { deferralsReadSince, useDeferrals } from "./data";
import { reasonOf } from "./ui/reason.js";

/**
 * Runs an act whose result the screen shows from its press on. A refusal takes it back and says why in bb's error toast,
 * as what held the press is often gone by then, and rejects, so the press ends as failed.
 */
export async function shownAtOnce(what: string, takeBack: () => void, call: () => Promise<unknown>): Promise<void> {
  try {
    await call();
  } catch (cause) {
    takeBack();
    const said = `${what}: ${reasonOf(cause)}`;
    showErrorToast({ error: new Error(said), fallbackMessage: said });
    throw cause;
  }
}

/** What a press asked for a thread, shown until a read that began after it ended: aside until a time, or back for null. */
interface Asked {
  until: number | null;
}
let asked: ReadonlyMap<string, Asked> = new Map();
const askedListeners = new Set<() => void>();
function setAsked(threadId: string, next: Asked | null): void {
  const all = new Map(asked);
  if (next) all.set(threadId, next);
  else all.delete(threadId);
  asked = all;
  for (const listener of askedListeners) listener();
}
const listenAsked = (listener: () => void) => {
  askedListeners.add(listener);
  return () => askedListeners.delete(listener);
};

/** Sets a thread aside until a time, or brings it back for null, on the screen at once. `takeBack` undoes what else the press showed. */
export async function putOff(rpc: PluginRpcClient<typeof rpcContract>, threadId: string, until: number | null, takeBack: () => void = () => {}): Promise<void> {
  const mine: Asked = { until };
  setAsked(threadId, mine);
  // A later press on the same thread stands: this one's end leaves it alone.
  const end = () => asked.get(threadId) === mine && setAsked(threadId, null);
  await shownAtOnce(until === null ? "Not brought back" : "Not put off", () => (end(), takeBack()), () => (until === null ? rpc.call("defer_clear", { threadId }) : rpc.call("defer_set", { threadId, until })));
  void deferralsReadSince(rpc).then(end);
}

/** Every deferral as the user's presses left it: what they just asked stands over what was read before it. */
export function useShownDeferrals(): ReturnType<typeof useDeferrals> {
  const read = useDeferrals();
  const wanted = useSyncExternalStore(listenAsked, () => asked);
  const { deferrals } = read;
  return useMemo(() => {
    if (!deferrals || wanted.size === 0) return read;
    const shown = { ...deferrals };
    for (const [threadId, { until }] of wanted) {
      if (until === null) delete shown[threadId];
      else shown[threadId] = { ...shown[threadId], until };
    }
    return { ...read, deferrals: shown };
  }, [read, deferrals, wanted]);
}
