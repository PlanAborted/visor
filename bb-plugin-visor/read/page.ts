// The task page's address, /plugins/visor/task/<thread id>.

/** The page's path under the plugin's panels: the thread's id follows it. */
export const TASK_PAGE_PATH = "task";

/** The plugin's id, as bb's routes name it: the page lives at /plugins/<id>/<path>/<thread id>. */
const PLUGIN_ID = "visor";

/** The address of a task's page, for a link that opens it in a new tab as the press opens it here. */
export function taskPageHref(threadId: string): string {
  return `/plugins/${PLUGIN_ID}/${TASK_PAGE_PATH}/${encodeURIComponent(threadId)}`;
}

/** The thread a page's address names: the first segment of its subPath, which bb keeps percent-encoded. */
export function threadOfPage(subPath: string): string {
  return decodeURIComponent(subPath.split("/")[0] ?? "");
}

/** The thread whose page bb shows, from bb's route: null on any other screen. */
export function pageThreadOf(page: { pluginId: string; path: string; subPath: string } | null): string | null {
  return page?.pluginId === PLUGIN_ID && page.path === TASK_PAGE_PATH ? threadOfPage(page.subPath) || null : null;
}

/** The panel id of the task page, which bb's side panel tabs of the page name as their context. */
export const TASK_PAGE_ID = "task";

/** What the page shows beside the task's list: one of its stages, or the chat. */
export type PageView<Stage extends string> = Stage | "chat";

/**
 * The view the page shows: the one kept for the task while the task still has it, else the first view (the Intent)
 * when the task has it, else its first stage, else the chat. `has` says which stages the task has, in the list's order.
 */
export function viewOf<Stage extends string>(kept: string | null, has: Readonly<Record<Stage, boolean>>, first: NoInfer<Stage>): PageView<Stage> {
  const stages = Object.keys(has) as Stage[];
  if (kept === "chat") return "chat";
  if (kept !== null && stages.includes(kept as Stage) && has[kept as Stage]) return kept as Stage;
  if (has[first]) return first;
  return stages.find((stage) => has[stage]) ?? "chat";
}
