// What the user looked at, read and written: a page that shows an ask says so to the server, once, while it is in view.
import { useCallback, useEffect, useRef, useState } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import { SEEN_CHANGED, type Seen } from "../model";
import { unseenOf } from "../read/seen";
import { useLive } from "./live";

/** Every task's asks the user saw, by its thread. Null until the first read answers: no mark is quiet by a guess. */
export function useSeen(): Record<string, Seen> | null {
  const rpc = useRpc<typeof rpcContract>();
  const [seen, setSeen] = useState<Record<string, Seen> | null>(null);
  const read = useCallback(() => {
    // A read that fails leaves the marks as they were: a filled one asks for a look, which harms nothing.
    rpc.call("seen_all", null).then(setSeen, () => undefined);
  }, [rpc]);
  useEffect(read, [read]);
  useLive([SEEN_CHANGED], read);
  return seen;
}

/** Says that the user sees these asks of a task, among all that `waits` there. */
export function useMarkSeen(threadId: string, inFront: readonly string[], waits: readonly string[]): void {
  const rpc = useRpc<typeof rpcContract>();
  const seen = useSeen();
  const sent = useRef(new Set<string>());
  useEffect(() => {
    if (!seen || document.visibilityState !== "visible") return;
    const keys = unseenOf(inFront, seen[threadId], Date.now()).filter((key) => !sent.current.has(key));
    if (keys.length === 0) return;
    for (const key of keys) sent.current.add(key);
    rpc.call("seen_set", { threadId, keys, waits: [...waits] }).catch(() => keys.forEach((key) => sent.current.delete(key)));
  });
}
