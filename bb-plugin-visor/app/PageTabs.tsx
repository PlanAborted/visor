// bb's side panel on the task page: the thread's Info, the task's Diff and its Messages, as tabs of the page, and the
// thread's terminals, which bb's own terminal tabs draw there. With bb's browser and file tabs beside them, the panel
// holds on the page what the thread view's panel holds.
import { useEffect, useRef, useState, type ComponentType } from "react";
import { experimental_ThreadInfo as ThreadInfo, experimental_usePanelTabs as usePanelTabs, experimental_useThread as useThread, useBbNavigate, useSdk, type ExperimentalThreadTabProps, type PluginNavPanelProps } from "@get-bb/plugin-sdk/app";
import { useIsCompactViewport } from "@/components/ui/hooks/use-compact-viewport";
import type { Task } from "../model";
import { runningGoTerminal } from "../read/goes";
import { terminalsToOpen } from "../read/move";
import { threadOfPage } from "../read/page";
import { ChangeTab } from "./ChangePage";
import { useTask } from "./data";
import { MessagesTab, useMessagesTabVisible } from "./MessagesTab";
import { outage } from "./outage";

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
  { id: "page-diff", title: "Diff", icon: "GitCompare", layout: "padded", component: onPage(ChangeTab), useVisible: ({ subPath }: PluginNavPanelProps) => useTask(threadOfPage(subPath))?.kind === "change" },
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
 * How often the page reads the thread's terminals again: bb's app SDK sends no event when a terminal starts, and a
 * command that waits on the user's answer must show within a few seconds. One local read per tick of an open page.
 */
const TERMINALS_READ_MS = 5_000;

/**
 * Shows the thread's terminals in bb's side panel on the page, each running one at the first read that finds it: at a
 * desk at once, and on a phone, where the panel covers the page, when the user opens the panel. A running Go's
 * terminal stays in front of the others, so the user sees the command run where they pressed Go.
 * Gives back why the thread's terminals could not be read, or null.
 */
export function useThreadTerminals(threadId: string, task: Task | null | undefined): string | null {
  const sdk = useSdk();
  const navigate = useBbNavigate();
  const compact = useIsCompactViewport();
  const { open } = usePanelTabs();
  const [failed, setFailed] = useState<string | null>(null);
  // The thread's running terminals at the last read; null before the first read ends, so a Go's terminal comes after them.
  const [running, setRunning] = useState<readonly string[] | null>(null);
  const goTerminal = runningGoTerminal(task);
  useEffect(() => {
    let left = false;
    let asking = false;
    const read = () => {
      // One that waits for bb's answer goes on asking by itself.
      if (asking) return;
      asking = true;
      outage.read(() => sdk.terminals.list({ scope: { kind: "thread", threadId } }), () => !left).finally(() => (asking = false)).then(
        ({ sessions }) => {
          if (left) return;
          setFailed(null);
          const ids = sessions.filter((one) => one.status === "running").map((one) => one.id);
          // The same list keeps its value, so a read that finds nothing new draws nothing.
          setRunning((was) => (was && was.join(" ") === ids.join(" ") ? was : ids));
        },
        (error: unknown) => {
          if (left) return;
          setFailed(error instanceof Error ? error.message : String(error));
          setRunning((was) => was ?? []);
        },
      );
    };
    read();
    const timer = setInterval(read, TERMINALS_READ_MS);
    return () => {
      left = true;
      clearInterval(timer);
    };
    // A new Go reads again at once: its terminal has just started.
  }, [sdk, threadId, goTerminal]);
  const opened = useRef(new Set<string>());
  useEffect(() => {
    if (!running) return;
    const next = terminalsToOpen(running, opened.current, goTerminal, { compact, panelOpen: open });
    for (const id of next) opened.current.add(id);
    // The user can move to another task's page while these open, and a page takes any terminal: none opens there.
    let left = false;
    void (async () => {
      for (const id of next) {
        if (left) return;
        if (!(await navigate.experimental_openTerminal({ terminalId: id }))) opened.current.delete(id);
      }
    })();
    return () => {
      left = true;
    };
  }, [running, goTerminal, compact, open, navigate]);
  return failed;
}
