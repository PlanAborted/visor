// The user's visit: each touch of a window in view tells the server, at most once a minute, and the Overview counts from
// when they left before it.
import { useCallback, useEffect, useState } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import { VISIT_CHANGED } from "../model";
import { useLive } from "./live";

/** Between two marks of one visit, in ms: far under the gap that ends one (model/visit.ts), so a mark missed ends none. */
const MARK_MS = 60_000;

export function MarkVisit() {
  const rpc = useRpc<typeof rpcContract>();
  useEffect(() => {
    let marked = 0;
    const touch = () => {
      if (document.visibilityState !== "visible" || Date.now() - marked < MARK_MS) return;
      marked = Date.now();
      // A mark that fails is made again at the next touch.
      rpc.call("visit_touch", null).catch(() => (marked = 0));
    };
    touch();
    const events = ["pointerdown", "keydown", "wheel", "touchmove"] as const;
    for (const event of events) window.addEventListener(event, touch, { capture: true, passive: true });
    document.addEventListener("visibilitychange", touch);
    return () => {
      for (const event of events) window.removeEventListener(event, touch, { capture: true });
      document.removeEventListener("visibilitychange", touch);
    };
  }, [rpc]);
  return null;
}

/** When the user left before this visit; null in their first one, and until it is read. Not a kept read: the count of an earlier visit would read as this one's. */
export function useLeftAt(): number | null {
  const rpc = useRpc<typeof rpcContract>();
  const [left, setLeft] = useState<number | null>(null);
  const read = useCallback(() => {
    // A read that fails leaves the line of the day without its count: it is no part of what waits.
    rpc.call("visit_left", null).then(setLeft, () => undefined);
  }, [rpc]);
  useEffect(read, [read]);
  useLive([VISIT_CHANGED], read);
  return left;
}
