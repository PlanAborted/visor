// The task whose ask stands on the Overview, so the list marks its row as the one in view.
import { useEffect, useSyncExternalStore } from "react";

let shown: string | null = null;
const listeners = new Set<() => void>();
function set(threadId: string | null): void {
  if (shown === threadId) return;
  shown = threadId;
  for (const listener of listeners) listener();
}
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Says that the Overview shows this task's ask, until it shows another or goes; null says nothing. */
export function useShowOnHome(threadId: string | null): void {
  useEffect(() => {
    if (threadId === null) return;
    set(threadId);
    return () => set(null);
  }, [threadId]);
}

export const useShownOnHome = (): string | null => useSyncExternalStore(subscribe, () => shown);
