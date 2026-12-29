// Whether the chats keep their tool calls shown, and the switch that turns it: the plugin's showToolCalls setting, as
// bb pushes it to every window.
import { useEffect, useSyncExternalStore } from "react";
import { useRpc, useSettings } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import { shownAtOnce } from "./put-offs";

/** What the last press asked for, shown in every place at once until the setting says the same or the press failed. */
let wanted: boolean | null = null;
const listeners = new Set<() => void>();
function setWanted(next: boolean | null): void {
  wanted = next;
  for (const listener of listeners) listener();
}
const listen = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The tool calls are hidden until the setting is read, as they are by default. */
export function useToolCalls() {
  const rpc = useRpc<typeof rpcContract>();
  const setting = useSettings().values?.["showToolCalls"] === true;
  const asked = useSyncExternalStore(listen, () => wanted);
  useEffect(() => {
    if (asked === setting) setWanted(null);
  }, [asked, setting]);
  const shown = asked ?? setting;
  return {
    shown,
    turn: () => {
      setWanted(!shown);
      return shownAtOnce("The tool calls did not switch", () => setWanted(null), () => rpc.call("tool_calls_set", { shown: !shown }));
    },
  };
}
