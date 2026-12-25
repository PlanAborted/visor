// How a view stays current: it reads again on the server's signals, and when bb's connection returns.
import { useEffect, useRef, useState } from "react";
import { useRealtime, useRealtimeConnectionState } from "@get-bb/plugin-sdk/app";

/**
 * Calls `read` on each signal of the channels, and once when the connection returns: bb never sends again a signal it
 * sent while the page was cut off. `heard` takes a signal in place of `read`, for a view whose signal names what
 * changed. A view passes the same number of channels on every render, as each one is a hook. The lint
 * (.oxlintrc.json) refuses useRealtime in every other file.
 */
export function useLive(channels: readonly string[], read: () => void, heard: (payload: unknown) => void = read): void {
  for (const channel of channels) useRealtime(channel, heard);
  const connection = useRealtimeConnectionState();
  const before = useRef(connection);
  useEffect(() => {
    // The first connection comes from "connecting", and the view's own first read covers it.
    const returned = before.current === "reconnecting" && connection === "connected";
    before.current = connection;
    if (returned) read();
  }, [connection, read]);
}

/** A shorter break is not said: a laptop that wakes has bb's connection back in a moment. Our choice, not measured. */
const BREAK_SAID_MS = 5000;
/** When the window last knew what stands, while it does not know it now: shared, so every view names one moment. */
let blindFrom: number | null = null;

/**
 * Since when what the window shows is not known to be true, in ms, or null while it is: bb gives no answer, or `failed`
 * (the read of every task) says so. No view says then that nothing needs the user.
 */
export function useBlindSince(failed: boolean): number | null {
  const connection = useRealtimeConnectionState();
  const lost = connection === "reconnecting" || failed;
  const [since, setSince] = useState<number | null>(lost ? blindFrom : null);
  useEffect(() => {
    if (!lost) {
      blindFrom = null;
      return;
    }
    const from = (blindFrom ??= Date.now());
    const timer = setTimeout(() => setSince(from), Math.max(0, from + BREAK_SAID_MS - Date.now()));
    return () => {
      clearTimeout(timer);
      setSince(null);
    };
  }, [lost]);
  return lost ? since : null;
}
