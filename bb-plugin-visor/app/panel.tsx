// How the side panel behaves on a task: it is open when the user arrives, on
// the pane their move is taken in, and it comes forward when something new
// waits for their decision. On a phone the panel covers the chat, so there it
// opens only when the user opens it.
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { experimental_useAppPanel as useAppPanel, experimental_usePanelTabs as usePanelTabs } from "@get-bb/plugin-sdk/app";
import { useIsCompactViewport } from "@/components/ui/hooks/use-compact-viewport";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { Task } from "../model";
import { runningGoTerminal, TASK_PANES, waitingKey, waitingPanes, type TaskTabId, type ThreadState } from "../read/move";
import { decidedTabs, LIST_TAB_IDS, staysOnTab, tabOfPane, workflowOf, type ListTab } from "../read/workflow";
import { fill, line, radius, space, Toggle } from "./ui";
import { waitingTabCss } from "./strip";

/** The thread's fixed tabs: the task's list (its id is "task") and the chief's pane. */
export type FixedTab = "task" | "chief";

export function tabReference(id: FixedTab) {
  return { id, context: { kind: "thread" as const }, availability: "fixed" as const };
}

/** The tabs a row of the task's list opens, closable, each with its name and its icon in bb's strip. */
export const LIST_TABS = {
  intent: { title: "Intent", icon: "Target" },
  build: { title: "Build", icon: "FileText" },
  built: { title: "Evaluate", icon: "Eye" },
  land: { title: "Land", icon: "GitPullRequest" },
  answer: { title: "Answer", icon: "Search" },
  message: { title: "Message", icon: "Mail" },
} as const satisfies Record<ListTab, { title: string; icon: string }>;

export function listTabReference(id: ListTab) {
  return { id, context: { kind: "thread" as const }, availability: "action" as const };
}

/** Opens a closable tab of the task, or brings it forward when it is open: one instance per tab and thread. An answer task's Build is its Research, as its list names it. */
export function openListTab(panel: ReturnType<typeof useAppPanel>, id: ListTab, kind: Task["kind"] | null = null): boolean {
  return panel.openTab({ tab: listTabReference(id), title: id === "build" && kind === "answer" ? "Research" : LIST_TABS[id].title });
}

/** Opens what holds a pane of the task: the closable tab its content lives in, or a fixed tab. */
function openPane(panel: ReturnType<typeof useAppPanel>, id: TaskTabId | FixedTab): boolean {
  return id === "chief" ? panel.openTab({ tab: tabReference(id) }) : openListTab(panel, tabOfPane(id));
}

/** Opens a fixed tab of the thread: the task's list, or the chief's pane. */
const openFixed = (panel: ReturnType<typeof useAppPanel>, id: FixedTab): boolean => panel.openTab({ tab: tabReference(id) });

/** Turns the list tab's icon yellow while something of the task waits on the user, for the thread on view; grey again once nothing waits. */
export function useWaitingTabs(task: Task | null | undefined, thread: ThreadState): void {
  const css = waitingTabCss(waitingPanes(task, thread).length > 0);
  useEffect(() => {
    if (!css) return;
    const style = document.createElement("style");
    style.dataset.workPlugin = "waiting-tabs";
    style.textContent = css;
    document.head.appendChild(style);
    return () => style.remove();
  }, [css]);
}

/** Whether a side panel tab is bb's Info or Diff, whose buttons leave bb's tab strip (app.tsx's QUIET_PANEL_CSS). */
function isOffStrip(detail: ReturnType<typeof usePanelTabs>["tabs"][number]["detail"] | undefined): boolean {
  return detail?.kind === "info" || (detail?.kind === "plugin" && detail.pluginId === "bb--git");
}

/**
 * Runs in the thread's view whether the panel shows or not. On arrival it opens the panel on the thread's home, the
 * task's list (or the chief's pane), whatever tab the thread was left on; after that the user's own closing stands
 * until they come back. A new question or artifact waiting on them brings the list forward, where its row is yellow,
 * unless it is decided in the tab they are on, which stays: the next question comes in the same tab.
 * On a compact viewport (bb's phone layout) it opens nothing: the chat shows. When the user opens the panel there on
 * bb's Info or Diff, which have no button in the strip, it turns to the list.
 */
export function usePaneDefaults(task: Task | null | undefined, thread: ThreadState, home: FixedTab = "task"): void {
  const panel = useAppPanel();
  const compact = useIsCompactViewport();
  const { open, tabs, selectedKey } = usePanelTabs();
  const arrived = useRef(false);
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), PANEL_SETTLE_MS);
    return () => clearTimeout(timer);
  }, []);
  const shown = useRef<string | null>(null);
  const wasOpen = useRef(open);
  const turnToHome = useRef(false);
  const key = waitingKey(task);
  // The list joins the strip a moment after the task is read, so the strip's length is part of what this waits on:
  // an open that fails is tried again.
  const tabCount = tabs.length;
  useEffect(() => {
    if (task === undefined) return;
    const selected = tabs.find((tab) => tab.key === selectedKey)?.detail;
    if (compact) {
      if (open && !wasOpen.current) turnToHome.current = isOffStrip(selected);
      wasOpen.current = open;
      if (!open) turnToHome.current = false;
      else if (turnToHome.current && openFixed(panel, home)) turnToHome.current = false;
      return;
    }
    wasOpen.current = open;
    if (!arrived.current) {
      const onHome = selected?.kind === "plugin" && selected.pluginId === "visor" && selected.tab.id === home;
      if ((!open || !onHome) && !openFixed(panel, home)) return;
      // Right after a switch, the panel still shows the thread left, and bb then selects this thread's tab: the
      // arrival watches until the panel settled, as a task read from the window's copy is known before then.
      if (!settled) return;
      arrived.current = true;
      shown.current = key;
      return;
    }
    if (key === shown.current) return;
    // Nothing waits any more (waitingKey gives ""): the user stays where they are. A new wait decided in the tab the
    // user is on, such as the interview's next question, keeps them there too: it comes in the same tab.
    const onTab = selected?.kind === "plugin" && selected.pluginId === "visor" ? selected.tab.id : null;
    if (key === "" || staysOnTab(onTab, waitingPanes(task, thread), task?.outgoing?.status === "waiting") || openFixed(panel, home)) shown.current = key;
  }, [task, thread, key, open, panel, tabCount, tabs, selectedKey, home, compact, settled]);

  // The user's Go runs its command in a bb terminal, which joins the strip a moment later. While its command runs, it
  // may wait on the user's answer: it comes to the front once the panel is open, on the phone too, where the panel
  // opens only when the user opens it.
  const goTerminal = runningGoTerminal(task);
  const goShown = useRef<string | null>(null);
  useEffect(() => {
    // Before the panel settled, the arrival above turns it to the thread's home: the Go comes forward after that.
    if (!goTerminal || !open || !settled || goShown.current === goTerminal) return;
    const tab = tabs.find((each) => each.detail.kind === "terminal" && each.detail.terminalId === goTerminal);
    if (tab && panel.selectTab(tab.key)) goShown.current = goTerminal;
  }, [goTerminal, open, settled, tabs, panel]);
}

/**
 * Runs in the thread's view whether the panel shows or not, and closes each closable tab whose decision was taken,
 * wherever the user took it (read/workflow.ts's decidedTabs); a tab closed in front shows the list. What waits is kept
 * per thread in localStorage, so a decision taken on the chief's card or on the phone closes the tab here on arrival.
 */
export function useCloseDecided(threadId: string, task: Task | null | undefined, thread: ThreadState): void {
  const panel = useAppPanel();
  const compact = useIsCompactViewport();
  const { open, tabs, selectedKey } = usePanelTabs();
  // The strip lists the thread's tabs a moment after the view mounts: nothing is forgotten before it settled.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), PANEL_SETTLE_MS);
    return () => clearTimeout(timer);
  }, []);
  const key = `work:waited-tabs:${threadId}`;
  useEffect(() => {
    if (!task || !settled) return;
    const { decided, waiting } = decidedTabs(waitedIn(key), workflowOf(task, thread), task);
    const shut = decided.flatMap((id) => {
      const reference = listTabReference(id);
      return tabs.filter((tab) => tab.detail.kind === "plugin" && tab.detail.pluginId === "visor" && tab.detail.tab.id === reference.id && tab.detail.tab.availability === reference.availability);
    });
    for (const tab of shut) panel.closeTab(tab.key);
    // The list takes the place of a closed tab in front, in a panel the user has open: never on a phone, where the panel
    // opens only when the user opens it.
    if (open && !compact && shut.some((tab) => tab.key === selectedKey)) openFixed(panel, "task");
    if (waiting.length > 0) window.localStorage.setItem(key, waiting.join(" "));
    else window.localStorage.removeItem(key);
  }, [task, thread, settled, tabs, selectedKey, panel, key, open, compact]);
}

/** The tabs a decision of the user's waited in when the thread was last on view. */
function waitedIn(key: string): ListTab[] {
  return (window.localStorage.getItem(key) ?? "").split(" ").filter((id): id is ListTab => (LIST_TAB_IDS as readonly string[]).includes(id));
}

/** How long a thread's arrival watches bb's panel after the view mounts; after it, the user's own choice of tab stands. */
const PANEL_SETTLE_MS = 600;

/** The words in every box that tells the task's session something. */
export const TELL = "Tell Claude about this task...";

/**
 * How the task's list opens a stage: a closable tab of the side panel in the thread view, or the view beside the list
 * on the task page, which provides it through this context (TaskPage.tsx).
 */
export const StageOpener = createContext<((id: ListTab) => void) | null>(null);

/** The row of the list the user selected on the task page, which its stage's view scrolls to and marks (TaskPage.tsx). */
export const RowSelector = createContext<{ selected: string | null; select: (key: string, focus?: boolean) => void } | null>(null);

/**
 * Whether a stage's view draws its short form, on the task page only: with no row selected, its stage's own row, or a
 * row whose item the short form `holds`. Any other row opens the stage's whole pane, where its item lives.
 */
export function useShortView(holds: (key: string) => boolean): boolean {
  const selection = useContext(RowSelector);
  if (!selection) return false;
  const key = selection.selected;
  return key === null || (LIST_TAB_IDS as readonly string[]).includes(key) || holds(key);
}

export function useOpenStage(kind: Task["kind"] | null = null): (id: ListTab) => void {
  const panel = useAppPanel();
  const provided = useContext(StageOpener);
  return provided ?? ((id) => void openListTab(panel, id, kind));
}

/**
 * How a pane opens another pane of the same task. In the chief's pane it is the pane drawn there, which the chief's
 * pane provides through this context. Elsewhere it is the stage that holds the pane, on the task page or in the side panel.
 */
export const PaneOpener = createContext<((id: TaskTabId) => void) | null>(null);

export function useOpenPane(): (id: TaskTabId) => void {
  const panel = useAppPanel();
  const provided = useContext(PaneOpener);
  const stage = useContext(StageOpener);
  if (provided) return provided;
  if (stage) return (id) => stage(tabOfPane(id));
  return (id) => void openPane(panel, id);
}

/** Each pane's icon: bb's strip draws it from the pane's registration, and the chief's switch draws the same. */
export const PANE_ICONS = {
  intent: "Target",
  task: "ListTodo",
  plan: "FileText",
  chief: "Star",
  built: "Eye",
  answer: "Search",
  pulls: "GitPullRequest",
} as const satisfies Record<TaskTabId | "chief", string>;

/**
 * The switch between a task's panes inside the chief's pane, where bb's strip
 * holds only the chief: each pane's icon as bb's strip draws it, the pane in
 * view, and a dot on the one the user's move is taken in. A task with one pane
 * has no switch.
 */
export function PaneStrip({
  panes,
  shown,
  marked,
  onOpen,
}: {
  panes: readonly TaskTabId[];
  shown: TaskTabId;
  marked: TaskTabId | null;
  onOpen: (id: TaskTabId) => void;
}) {
  if (panes.length < 2) return null;
  return (
    <div role="radiogroup" aria-label="Pane" className={cn("flex shrink-0", space.bar, space.gap[2], line.bottom)}>
      {panes.map((each) => (
        <Toggle key={each} chosen={shown === each} onClick={() => onOpen(each)} aria-label={TASK_PANES[each]} title={TASK_PANES[each]}>
          <Icon name={PANE_ICONS[each]} aria-hidden="true" className="size-4" />
          {each === marked ? <span className={cn("inline-block size-1.5", radius.dot, fill.you)} /> : null}
        </Toggle>
      ))}
    </div>
  );
}
