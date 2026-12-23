// The task page, /plugins/visor/task/<thread id>: a task as a whole page, in place of bb's thread view. Its list stays
// on the left, with a box under it that tells the session something, and one view always shows on the right (TwoPanes):
// the stage a row opened, or the chat, bb's own with its composer. The page keeps that view per task, and opens on what waits on
// the user, once for each new ask (read/page.ts, openingOf). In a narrow place
// one row of presses swaps the list, the view and the chat. bb's side panel on the page holds the task's terminals,
// Info, Diff and Messages (PageTabs.tsx).
import { useEffect, useRef, useState } from "react";
import { experimental_useSidebarThreads as useSidebarThreads, ThreadChat, type ExperimentalPageTitle, type PluginNavPanelProps } from "@get-bb/plugin-sdk/app";
import { useIsCompactViewport } from "@/components/ui/hooks/use-compact-viewport";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { waitingPanes } from "../read/move";
import { showsRunning } from "../read/now";
import { openingOf, pageAsks, threadOfPage, viewOf, type PageView } from "../read/page";
import { clockStep } from "../read/time";
import { LIST_TAB_IDS, showsFromTop, workflowOf, type ListTab as ListTabId } from "../read/workflow";
import { useClock, useNow, useSay, useTask, useTaskClosed, useThreadState } from "./data";
import { CheckNow, ClaudeNow } from "./NowView";
import { ShowBack, useShowSend } from "./ShowAction";
import { LIST_TAB_VIEWS, ListTab } from "./ListTab";
import { useThreadTerminals } from "./PageTabs";
import { LIST_TABS, RowSelector, StageOpener } from "./panel";
import { Failed, fill, ink, line, mark, NARROW_ONLY, radius, SendBox, space, Text, Toggle, TwoPanes, type } from "./ui";

/** What the right side shows: a stage of the task, or the chat. */
type View = PageView<ListTabId>;

/** The view a task shows when the user chose none, or chose one the task no longer has. */
const FIRST_VIEW: ListTabId = "intent";

/** A second press's flash of the selected item's mark: it dims and comes back twice. */
const FLASH: Keyframe[] = [{ opacity: 1 }, { opacity: 0.35 }, { opacity: 1 }, { opacity: 0.35 }, { opacity: 1 }];
/** How long the flash runs: long enough to catch the eye, short enough not to hold it. */
const FLASH_MS = 700;

/** Where the page keeps each task's view, so a task with no new ask shows what the user left open when they come back. */
const viewKey = (threadId: string) => `work:task-page:${threadId}`;
/** Where the page keeps each task's selected row, which its view scrolls to and marks. */
const rowKey = (threadId: string) => `${viewKey(threadId)}:row`;

/** Where the page keeps the asks of each task the user has had in front of them: a report hidden while the session works comes back as one of them. */
const seenKey = (threadId: string) => `${viewKey(threadId)}:asks`;
const seenAsks = (threadId: string): Set<string> => new Set(JSON.parse(window.localStorage.getItem(seenKey(threadId)) ?? "[]") as string[]);

/** The closed threads too: a task opened from Done keeps its title. */
const LIFECYCLES = { experimental_lifecycles: ["active", "archived"] } as const;

/** Where the task list's dragged width is kept: one width for every task page, not one per task. */
const LIST_WIDTH_KEY = "work:task-list-width";

export function TaskPage({ subPath }: PluginNavPanelProps) {
  const threadId = threadOfPage(subPath);
  if (!threadId) return <Text as="p" className={space.m[6]}>No thread in the address.</Text>;
  // bb keeps the page mounted from one task to the next: each task reads its own view.
  return <TaskOnPage key={threadId} threadId={threadId} />;
}

function TaskOnPage({ threadId }: { threadId: string }) {
  const task = useTask(threadId);
  const thread = useThreadState(threadId);
  const closed = useTaskClosed(threadId);
  const props = { threadId, environment: null };
  // Each stage's own test of whether the task has it, called for every stage in one order.
  const has = Object.fromEntries(LIST_TAB_IDS.map((id) => [id, LIST_TAB_VIEWS[id].useVisible(props)])) as Record<ListTabId, boolean>;
  const [kept, setKept] = useState(() => window.localStorage.getItem(viewKey(threadId)));
  // In a narrow place (bb's phone layout) the list shows on arrival, and the view behind its press; at a desk both show.
  const compact = useIsCompactViewport();
  const [listInFront, setListInFront] = useState(compact);
  const terminalsFailed = useThreadTerminals(threadId, task);
  const [selected, setSelected] = useState(() => window.localStorage.getItem(rowKey(threadId)));
  // Each press counts: a second press on the same row scrolls to its item again.
  const [presses, setPresses] = useState(0);
  const scrolledFor = useRef(-1);
  const focusItem = useRef(false);
  const openRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const pressedKey = useRef<string | null>(null);
  // The window's copy of the task when the page came, until the read the arrival starts replaces it with a new one.
  const copyOnArrival = useRef(task);
  // Whether the arrival is over: the page opened, or the user touched it first.
  const arrived = useRef(false);
  // A view's press shows it from where it was, with no row selected; a row's press selects the row after it.
  const show = (view: View) => {
    window.localStorage.setItem(viewKey(threadId), view);
    window.localStorage.removeItem(rowKey(threadId));
    setKept(view);
    setSelected(null);
    setListInFront(false);
  };
  // On a phone the list comes back where the selected row is.
  const showList = () => {
    setListInFront(true);
    requestAnimationFrame(() => listRef.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" }));
  };
  const select = (key: string, focus = false) => {
    focusItem.current = focus;
    window.localStorage.setItem(rowKey(threadId), key);
    setSelected(key);
    setPresses((count) => count + 1);
  };
  // A stage at work has a view even before it holds anything to read: what works on it now.
  const rows = task ? workflowOf(task, thread) : [];
  const atWork = (id: ListTabId) => rows.some((row) => row.key === id && row.state === "working");
  const shows = Object.fromEntries(LIST_TAB_IDS.map((id) => [id, has[id] || atWork(id)])) as Record<ListTabId, boolean>;
  const view: View = viewOf(kept, shows, FIRST_VIEW);
  // On arrival the page takes the See press of a new ask itself, once: when the read the arrival starts has landed, as
  // the window's copy may be old, and unless the user touched the page before. It never moves under a reader after that.
  const { status } = useSidebarThreads();
  const touched = () => {
    arrived.current = true;
  };
  useEffect(() => {
    // Before the sidebar is read, whether the session works is not known, and with it what waits.
    if (!task || task === copyOnArrival.current || status !== "ready") return;
    const asks = pageAsks(task, thread);
    const seen = seenAsks(threadId);
    const opening = arrived.current ? null : openingOf(asks, seen);
    arrived.current = true;
    if (opening) {
      show(opening.opens);
      select(opening.row);
    }
    const inFront = opening?.opens ?? (listInFront ? null : view);
    const fresh = asks.filter((ask) => ask.opens === inFront && !seen.has(ask.key)).map((ask) => ask.key);
    if (fresh.length > 0) window.localStorage.setItem(seenKey(threadId), JSON.stringify([...seen, ...fresh]));
  });
  // The view draws its items as their data arrives: each render marks the selected one, and scrolls to it once a press.
  useEffect(() => {
    const root = openRef.current;
    if (!root) return;
    root.querySelectorAll("[data-selected]").forEach((each) => each.removeAttribute("data-selected"));
    // A view shown with no row selected ends the run of presses: the next press is a first one.
    if (!selected) {
      pressedKey.current = null;
      return;
    }
    // A stage's row shows its view from the top.
    if (showsFromTop(selected)) {
      if (scrolledFor.current !== presses) root.scrollTop = 0;
      scrolledFor.current = presses;
      pressedKey.current = selected;
      return;
    }
    const mark = (): boolean => {
      const item = root.querySelector(`[data-item="${CSS.escape(selected)}"]`);
      if (!item) return false;
      item.setAttribute("data-selected", "");
      if (scrolledFor.current === presses) return true;
      scrolledFor.current = presses;
      item.scrollIntoView({ block: "nearest" });
      // A second press on the same row flashes its mark, so the user sees which item it is.
      if (pressedKey.current === selected) item.animate(FLASH, FLASH_MS);
      pressedKey.current = selected;
      if (focusItem.current) item.querySelector<HTMLElement>("button, a[href]")?.focus({ preventScroll: true });
      return true;
    };
    if (mark()) return;
    // A view that reads its own data (the Evaluate view's pictures) draws the item after this page drew: mark it then.
    const watch = new MutationObserver(() => {
      if (mark()) watch.disconnect();
    });
    watch.observe(root, { childList: true, subtree: true });
    return () => watch.disconnect();
  });
  if (task === null) return <Text as="p" className={cn(space.m[6], type.label, ink[3])}>This thread carries no task.</Text>;
  if (!task) return null;
  const stage = view === "chat" ? null : view;
  const Stage = stage && has[stage] ? LIST_TAB_VIEWS[stage].component : null;
  // The view of a row at work starts with what works on it: the stage's own row, or its step in hand.
  const stageRow = stage ? rows.find((row) => row.key === stage) : undefined;
  const stepAtWork = stageRow?.rows?.find((row) => row.state === "working");
  // A landing on main's Land view leads with what the landing does now itself (LandOnMain).
  const landsOnMain = stage === "land" && task.landing === "main";
  const live = !landsOnMain && stageRow?.state === "working" && (selected === null || selected === stage || selected === stepAtWork?.key);
  const stageTitle = stage ? (stage === "build" && task.kind === "answer" ? "Research" : LIST_TABS[stage].title) : null;
  const waits = waitingPanes(task, thread).length > 0;
  return (
    <StageOpener.Provider value={show}>
      <RowSelector.Provider value={{ selected, select }}>
      <div className="@container flex h-full min-h-0 flex-col" onPointerDownCapture={touched} onKeyDownCapture={touched}>
        <div role="radiogroup" aria-label="What shows" className={cn("flex shrink-0 items-center overflow-x-auto", space.bar, space.gap[1], line.bottom)}>
          <Toggle chosen={listInFront} onClick={showList} className={NARROW_ONLY}>
            <Icon name="ListTodo" aria-hidden="true" className="size-3.5" />
            Task
            {/* The list hides behind the view in a narrow place: a dot says something on it waits for the user. */}
            {!listInFront && waits ? <span className={cn("inline-block size-1.5", radius.dot, fill.you)} /> : null}
          </Toggle>
          {stage && stageTitle ? (
            <Toggle chosen={view === stage && !listInFront} onClick={() => show(stage)}>
              <Icon name={LIST_TABS[stage].icon} aria-hidden="true" className="size-3.5" />
              {stageTitle}
            </Toggle>
          ) : null}
          <Toggle chosen={view === "chat" && !listInFront} onClick={() => show("chat")}>
            <Icon name="MessageSquare" aria-hidden="true" className="size-3.5" />
            Chat
          </Toggle>
        </div>
        <div className="min-h-0 flex-1">
          <TwoPanes
            widthKey={LIST_WIDTH_KEY}
            showOpen={!listInFront}
            list={
              <div className="flex min-h-0 flex-1 flex-col">
                <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto">
                  {terminalsFailed ? <Failed reason={`The thread's terminals could not be read: ${terminalsFailed}`} className={space.m[4]} /> : null}
                  <ListTab {...props} />
                </div>
                {/* The list's foot already says a closed task is closed (StageClose). */}
                {closed ? null : (
                  <div className={cn(space.bar, line.top)}>
                    <QuickMessage threadId={threadId} />
                  </div>
                )}
              </div>
            }
            open={
              <div ref={openRef} data-task-page-shows={view} className={cn("min-h-0 flex-1 overflow-y-auto", mark.item)}>
                {view === "chat" ? <ThreadChat threadId={threadId} variant="full" /> : null}
                {live ? <NowOf threadId={threadId} task={task} /> : null}
                {Stage ? <Stage {...props} /> : null}
              </div>
            }
          />
        </div>
      </div>
      </RowSelector.Provider>
    </StageOpener.Provider>
  );
}

/** What works on the task now, over its stage's view: the plugin's check of the report while it runs, else Claude's thread.
 * Its clock reads the time each second while a row runs, so the row's seconds count up. */
function NowOf({ threadId, task }: { threadId: string; task: NonNullable<ReturnType<typeof useTask>> }) {
  const checking = task.checking?.state === "running" ? task.checking : null;
  const { now: live, failed } = useNow(threadId, checking === null);
  const now = useClock(clockStep(checking !== null || (live !== null && showsRunning(live))));
  if (!checking && !live && !failed) return null;
  return (
    <div className={cn(space.pane, "pb-0")}>
      {checking ? <CheckNow checking={checking} line={checking.line} now={now} /> : live ? <ClaudeNow live={live} now={now} /> : null}
      <Failed reason={failed && `What Claude does now is not read: ${failed}`} />
    </div>
  );
}

/** A note to the session from under the list: it steers the running turn while the session works. */
function QuickMessage({ threadId }: { threadId: string }) {
  const say = useSay(threadId, "steer-if-active");
  const showSend = useShowSend(threadId);
  return (
    <SendBox
      placeholder="Tell the session"
      label="Tell the session"
      send={say}
      beside={(text, clear, square) => <ShowBack threadId={threadId} note={text} clearNote={clear} sendBack={showSend} disabled={false} square={square} />}
    />
  );
}

/** bb's title bar on the page names the task's thread, as it does on the thread view. */
export function useTaskPageTitle({ subPath }: PluginNavPanelProps): ExperimentalPageTitle | null {
  const threadId = threadOfPage(subPath);
  const { threads } = useSidebarThreads(LIFECYCLES);
  const title = threads.find((each) => each.id === threadId)?.displayTitle;
  return title ? { title } : null;
}
