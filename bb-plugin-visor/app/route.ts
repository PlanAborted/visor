// How every way into a task lands on its page (read/page.ts): a sidebar row links to the page, and bb's thread view of
// a task sends itself on to the page (a link from the chief's pane, a notification, a thread mention).
import { useEffect } from "react";
import { useBbNavigate } from "@get-bb/plugin-sdk/app";
import type { Task } from "../model";
import { TASK_PAGE_PATH } from "../read/page";

/**
 * Runs in every thread view, and sends a task's thread on to its page, in place of the thread view in the history so
 * Back does not return to it. A thread with no task and the chief (whose task is null here) stay in the thread view.
 */
export function useOpenOnPage(threadId: string, task: Task | null | undefined): void {
  const navigate = useBbNavigate();
  const hasTask = Boolean(task);
  useEffect(() => {
    if (hasTask) navigate.toPluginPanel(TASK_PAGE_PATH, { subPath: threadId, replace: true });
  }, [hasTask, threadId, navigate]);
}
