// Opens the Overview at a fresh start: once per window, on bb's start screen alone (read/start.ts). It draws nothing.
import { useEffect } from "react";
import { useBbContext, useBbNavigate } from "@get-bb/plugin-sdk/app";
import { OVERVIEW } from "../read/page";
import { opensOverview } from "../read/start";

/** This window went to the Overview once: Home pressed later shows bb's start screen. */
let went = false;

export function StartOnOverview() {
  const { threadId, projectId, experimental_pluginPanel } = useBbContext();
  const navigate = useBbNavigate();
  useEffect(() => {
    const place = { path: window.location.pathname, threadId, projectId, panel: experimental_pluginPanel !== null, went };
    // The first place the window draws decides: whatever it is, the window does not go to the Overview later.
    went = true;
    if (opensOverview(place)) navigate.toPluginPanel(OVERVIEW, { replace: true });
    // Only the first place decides: a later one never sends the user to the Overview.
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the window's first place, read once
  }, []);
  return null;
}
