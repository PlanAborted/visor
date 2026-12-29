// What the surfaces that list all that waits share: an entry's key and name, and the press that opens its page.
import { useBbNavigate } from "@get-bb/plugin-sdk/app";
import { isBeside } from "../read/beside";
import { MESSAGE_KEY, tabOfPane } from "../read/workflow";
import { homePane } from "./acts";
import { useOpenAtStage } from "./route";
import { pagePath, TASK_PAGE_PATH } from "../read/page";
import { titleKeysOf } from "../read/tickets";
import type { WaitsEntry } from "./chief";

/** An item's place-independent name: its task and what waits there. */
export const keyOf = (entry: WaitsEntry): string => (isBeside(entry) ? entry.key : `${entry.thread.id}:${entry.item.key}`);
export const nameOf = (entry: WaitsEntry): string => (isBeside(entry) ? entry.name : titleKeysOf(entry.thread.displayTitle, entry.task?.keys ?? []).rest);
/** The page of what waits: the plugin's own, or the chat of the chief or of a thread with no task. */
export function useOpenEntry(): (entry: WaitsEntry) => void {
  const navigate = useBbNavigate();
  const openAt = useOpenAtStage();
  return (entry) =>
    isBeside(entry) ? entry.panel === "chat" ? navigate.toThread(entry.subPath) : navigate.toPluginPanel(entry.panel, { subPath: entry.subPath })
    : !entry.task ? navigate.toThread(entry.thread.id)
    // An ask is one exact thing: its press opens the stage that holds it, whatever else the task asks first.
    : entry.kind !== null ? openAt(entry.thread.id, entry.kind === "send" ? MESSAGE_KEY : tabOfPane(homePane(entry)))
    : navigate.toPluginPanel(TASK_PAGE_PATH, { subPath: pagePath(entry.thread.id) });
}
