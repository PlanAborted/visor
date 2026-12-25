// What the surfaces that list all that waits share: an entry's key and name, and the press that opens its page.
import { useBbNavigate } from "@get-bb/plugin-sdk/app";
import { isBeside } from "../read/beside";
import { pagePath, TASK_PAGE_PATH } from "../read/page";
import { titleKeysOf } from "../read/tickets";
import type { WaitsEntry } from "./chief";

/** An item's place-independent name: its task and what waits there. */
export const keyOf = (entry: WaitsEntry): string => (isBeside(entry) ? entry.key : `${entry.thread.id}:${entry.item.key}`);
export const nameOf = (entry: WaitsEntry): string => (isBeside(entry) ? entry.name : titleKeysOf(entry.thread.displayTitle, entry.task?.keys ?? []).rest);
/** The page of what waits: the plugin's own, or the chat of the chief or of a thread with no task. */
export function useOpenEntry(): (entry: WaitsEntry) => void {
  const navigate = useBbNavigate();
  return (entry) =>
    isBeside(entry) ? entry.panel === "chat" ? navigate.toThread(entry.subPath) : navigate.toPluginPanel(entry.panel, { subPath: entry.subPath })
    : entry.task ? navigate.toPluginPanel(TASK_PAGE_PATH, { subPath: pagePath(entry.thread.id) })
    : navigate.toThread(entry.thread.id);
}
