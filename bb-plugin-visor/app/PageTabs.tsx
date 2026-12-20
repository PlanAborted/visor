// bb's side panel on the task page: the thread's Info, the task's Diff and its Messages, as tabs of the page, and the
// thread's terminals, which bb's own terminal tabs draw there. With bb's browser and file tabs beside them, the panel
// holds on the page what the thread view's panel holds.
import { useEffect, useRef, useState, type ComponentType } from "react";
import { experimental_ThreadInfo as ThreadInfo, experimental_usePanelTabs as usePanelTabs, experimental_useThread as useThread, useBbNavigate, useSdk, type ExperimentalThreadTabProps, type PluginNavPanelProps } from "@get-bb/plugin-sdk/app";
import { useIsCompactViewport } from "@/components/ui/hooks/use-compact-viewport";
import type { Task } from "../model";
import { runningGoTerminal } from "../read/move";
import { threadOfPage } from "../read/page";
import { useTask } from "./data";
import { MessagesTab, useMessagesTabVisible } from "./MessagesTab";
import { TaskDiff } from "./TaskDiff";

/** A thread's tab drawn on the task page: it reads the thread from the page's address. */
function onPage(Tab: ComponentType<ExperimentalThreadTabProps>) {
  return function PageTab({ subPath }: PluginNavPanelProps) {
    const threadId = threadOfPage(subPath);
    const { thread } = useThread(threadId);
    if (!thread) return null;
    return <Tab threadId={threadId} environment={thread.environmentId ? { id: thread.environmentId } : null} />;
  };
}

/** The page's own tabs of bb's side panel, each with its name, icon and whether the task has it. */
export const PAGE_TABS = [
  { id: "page-info", title: "Info", icon: "Info", layout: "flush", component: onPage(ThreadInfo), useVisible: () => true },
  { id: "page-diff", title: "Diff", icon: "GitCompare", layout: "padded", component: onPage(({ threadId }) => <TaskDiff threadId={threadId} />), useVisible: ({ subPath }: PluginNavPanelProps) => useTask(threadOfPage(subPath))?.kind === "change" },
  {
    id: "page-messages",
    title: "Messages",
    icon: "MessageSquare",
    layout: "flush",
    component: onPage(MessagesTab),
    useVisible: ({ subPath }: PluginNavPanelProps) => useMessagesTabVisible({ threadId: threadOfPage(subPath), environment: null }),
  },
] as const;

/**
 * Shows the thread's terminals in bb's side panel on the page, at a desk: those running when the page opens, and a
 * Go's terminal while its command runs, in front of them, so the user sees the command run where they pressed Go. On
 * a phone the panel covers the page, so there it opens only on the user's press, on the running Go's terminal.
 * Gives back why the thread's terminals could not be read, or null.
 */
export function useThreadTerminals(threadId: string, task: Task | null | undefined): string | null {
  const sdk = useSdk();
  const navigate = useBbNavigate();
  const compact = useIsCompactViewport();
  const { open } = usePanelTabs();
  const [failed, setFailed] = useState<string | null>(null);
  // The thread whose terminals running at the page's open are in the panel: a Go's terminal comes forward only after them.
  const [listedFor, setListedFor] = useState<string | null>(null);
  const listed = listedFor === threadId;
  useEffect(() => {
    if (compact) return;
    // The read can land after the user moved to another task's page, which takes any terminal: it opens nothing then.
    let left = false;
    sdk.terminals
      .list({ scope: { kind: "thread", threadId } })
      .then(async ({ sessions }) => {
        for (const each of sessions.filter((one) => one.status === "running")) {
          if (left) return;
          await navigate.experimental_openTerminal({ terminalId: each.id });
        }
      })
      .catch((error: unknown) => setFailed(error instanceof Error ? error.message : String(error)))
      .finally(() => left || setListedFor(threadId));
    return () => {
      left = true;
    };
  }, [sdk, navigate, threadId, compact]);
  const goTerminal = runningGoTerminal(task);
  const shown = useRef<string | null>(null);
  useEffect(() => {
    if (!goTerminal || shown.current === goTerminal || (compact ? !open : !listed)) return;
    void navigate.experimental_openTerminal({ terminalId: goTerminal }).then((opened) => {
      if (opened) shown.current = goTerminal;
    });
  }, [compact, open, listed, goTerminal, navigate]);
  return failed;
}
