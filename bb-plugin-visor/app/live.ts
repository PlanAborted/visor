// How a view stays current: it reads again on the server's signals, and when bb's connection returns.
import { useEffect, useRef } from "react";
import { useRealtime, useRealtimeConnectionState } from "@get-bb/plugin-sdk/app";
import { outage } from "./outage.js";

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
    outage.connection(connection === "connected");
    if (returned) read();
  }, [connection, read]);
}
