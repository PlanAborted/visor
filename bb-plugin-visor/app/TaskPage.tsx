// The task page, /plugins/visor/task/<thread id>: a task as a whole page, in place of bb's thread view. What is around
// the task stands at the start (ListTab.tsx): what it is for, its stages, and the box that tells Claude something. The
// sheet of one stage stands beside it (StageSheet.tsx). The address opens the chat in the place of the first,
// /<thread id>/chat, bb's own with its composer. In a narrow place one shows at a time, and /<thread id>/about shows what is
// around the task. The page keeps the stage shown per task, and opens on what waits on the user, once for each new ask
// (read/page.ts, openingOf). bb's side panel on the page holds the task's terminals, Info, Diff and Messages (PageTabs.tsx).
import { useEffect, useRef, useState } from "react";
import { experimental_useSidebarThreads as useSidebarThreads, ThreadChat, useBbNavigate, type ExperimentalPageTitle, type PluginNavPanelProps } from "@get-bb/plugin-sdk/app";
import { useIsCompactViewport } from "@/components/ui/hooks/use-compact-viewport";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { notReadSince } from "../read/blind";
import { isDeferredHold } from "../read/move";
import { fileOfPage, openingOf, pageAsks, PagePart, pagePath, partOfPage, readsReplaced, rowOfPage, rowPath, TASK_PAGE_PATH, threadOfPage, viewOf, type ChangeFile } from "../read/page";
import { ownSheetOf } from "../read/parts";
import { titleKeysOf } from "../read/tickets";
import { showsFromTop, type ListTab as ListTabId } from "../read/workflow";
import { LIFECYCLES, useBlocks, useFirstBecause } from "./chief";
import { useKeptPlace, useReturn, useWayBack } from "./route";
import { useMarkSeen } from "./seen";
import { useAllTasks, useMinute, useParts, useSay, useStands, useTask, useTaskClosed, useThreadState } from "./data";
import { FirstRead, WithAsOf } from "./frame";
import { ShowBack, useShowSend } from "./ShowAction";
import { ListTab } from "./ListTab";
import { useThreadTerminals } from "./PageTabs";
import { RowSelector, StageOpener, TELL } from "./panel";
import { ChangePage } from "./ChangePage";
import { StageSheet } from "./StageSheet";
import { TaskWay } from "./TaskWay";
import { AsOfLine, Blocks, Failed, FirstBecause, frame, mark, PageName, PageWord, space, TaskFrame, TellBox, TellPress, Text, useHeldSign } from "./ui";

/** A second press's flash of the selected item's mark: it dims and comes back twice. */
const FLASH: Keyframe[] = [{ opacity: 1 }, { opacity: 0.35 }, { opacity: 1 }, { opacity: 0.35 }, { opacity: 1 }];
/** How long the flash runs: long enough to catch the eye, short enough not to hold it. */
const FLASH_MS = 700;
/** A person who asked their device for less movement sees the mark alone: STILL_CSS reaches no movement a script starts. */
const LESS_MOTION = "(prefers-reduced-motion: reduce)";

/** Where the page keeps each task's stage, so a task with no new ask shows what the user left open when they come back. */
const viewKey = (threadId: string) => `work:task-page:${threadId}`;
export const openOnStage = (threadId: string, stage: ListTabId): void => window.localStorage.setItem(viewKey(threadId), stage);
/** Where the page keeps the asks of each task the user has had in front of them: a report hidden while the session works comes back as one of them. */
const seenKey = (threadId: string) => `${viewKey(threadId)}:asks`;
const seenAsks = (threadId: string): Set<string> => new Set(JSON.parse(window.localStorage.getItem(seenKey(threadId)) ?? "[]") as string[]);


export function TaskPage({ subPath }: PluginNavPanelProps) {
  const threadId = threadOfPage(subPath);
  const compact = useIsCompactViewport();
  if (!threadId) return <Text as="p" className={space.m[6]}>No thread in the address.</Text>;
  // bb keeps the page mounted from one task to the next: each task reads its own view.
  return (
    <div className="flex h-full min-h-0 flex-col">
      {compact ? <TaskWay subPath={subPath} /> : null}
      <div className="min-h-0 flex-1"><TaskOnPage key={threadId} threadId={threadId} part={partOfPage(subPath)} file={fileOfPage(subPath)} row={rowOfPage(subPath)} /></div>
    </div>
  );
}

/** `row`: the small row whose own sheet the address names. A phone has a page for each, so its way back leads to the stage. */
function TaskOnPage({ threadId, part, file, row }: { threadId: string; part: PagePart | null; file: ChangeFile | null; row: string | null }) {
  const task = useTask(threadId);
  const thread = useThreadState(threadId);
  const closed = useTaskClosed(threadId);
  const navigate = useBbNavigate();
  const compact = useIsCompactViewport();
  const terminalsFailed = useThreadTerminals(threadId, task);
  const because = useFirstBecause(threadId);
  const blocks = useBlocks(threadId);
  const [kept, setKept] = useState(() => window.localStorage.getItem(viewKey(threadId)));
  const [selected, setSelected] = useState<string | null>(null);
  // Each press counts: a second press on the same row scrolls to its item again.
  const [presses, setPresses] = useState(0);
  // Each move of the user on the page: an ask they decided stays in front of them until the next one.
  const [moves, setMoves] = useState(0);
  const scrolledFor = useRef(-1);
  const openRef = useRef<HTMLDivElement>(null);
  const pressedKey = useRef<string | null>(null);
  // The window's copy of the task when the page came, until the read the arrival starts replaces it with a new one.
  const copyOnArrival = useRef(task);
  // Whether the arrival is over: the page opened, or the user touched it first.
  const arrived = useRef(false);
  // A first read that failed is no task that does not exist, and a page bb no longer answers says so over its sheet.
  const { failedOf, retry, readClosed } = useAllTasks();
  const unread = failedOf(threadId);
  const reads = useHeldSign(task === undefined && !unread);
  const readAgain = () => (retry(), readClosed(threadId, true));
  const { stands } = useStands();
  const now = useMinute();
  const back = useWayBack();
  const shut = () => back(TASK_PAGE_PATH, pagePath(threadId));
  const go = (to: PagePart | null) => navigate.toPluginPanel(TASK_PAGE_PATH, { subPath: pagePath(threadId, to) });
  const holdStage = (stage: ListTabId) => {
    openOnStage(threadId, stage);
    setKept(stage);
  };
  const keep = (stage: ListTabId) => {
    holdStage(stage);
    setSelected(null);
    setMoves((count) => count + 1);
  };
  const parts = useParts(threadId, task);
  /** Shows a small row: its own sheet has an address on a phone, and any other row is marked on its stage's sheet. It gives back whether it opened an address. */
  const select = (key: string): boolean => {
    setMoves((count) => count + 1);
    const sheet = compact && task ? ownSheetOf(task, parts, key) : null;
    if (sheet) {
      // The way back from it leads to the stage the row stands in.
      holdStage(sheet.stage);
      setSelected(null);
      navigate.toPluginPanel(TASK_PAGE_PATH, { subPath: rowPath(threadId, key), replace: part === PagePart.about });
      return true;
    }
    setSelected(key);
    setPresses((count) => count + 1);
    return false;
  };
  // A press on a row shows its sheet, which stands behind what is around the task in a narrow place.
  const show = (stage: ListTabId, key?: string) => {
    keep(stage);
    const opened = key !== undefined && select(key);
    if (!opened && (part === PagePart.about || row !== null)) shut();
  };
  const inHand = parts.find((each) => each.mark === "stop") ?? parts.find((each) => !["past", "todo"].includes(each.mark)) ?? parts.filter((each) => each.mark === "past").at(-1) ?? parts[0];
  const waitsMessage = !closed && task?.outgoing?.status === "waiting" && !isDeferredHold(task.hold);
  const stages: ListTabId[] = [...parts.map((each) => each.opens), ...(waitsMessage ? (["message"] as const) : []), ...(readsReplaced(task) ? (["answer"] as const) : [])];
  const own = task && row !== null ? ownSheetOf(task, parts, row) : null;
  // The page of the change covers the sheet at every width, and on a phone what is around the task, the chat and a small row's own sheet do too.
  const sheetInView = (part === null && own === null) || (!compact && part !== PagePart.change);
  const view = own?.stage ?? viewOf(kept, stages, inHand?.opens ?? "intent");
  // The row the sheet belongs to: the small one pressed, else its stage's own, which for a drafted message is the stage that lists it, or its own on a mechanic task.
  const chosen = selected ?? (own ? row : null) ?? parts.find((each) => each.opens === view || each.subs.some((sub) => sub.opens === view))?.key ?? view;
  // On arrival the page takes the press of a new ask itself, once: when the read the arrival starts has landed, as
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
    const opening = arrived.current || part !== null || own ? null : openingOf(asks, seen);
    arrived.current = true;
    if (opening) keep(opening.opens);
    const inFront = sheetInView ? (opening?.opens ?? view) : null;
    // An ask in front of the user keeps its stage: once they decide it, its sheet stays, wherever the work goes on.
    if (kept !== view && inFront === view && asks.some((ask) => ask.opens === view)) holdStage(view);
    const fresh = asks.filter((ask) => ask.opens === inFront && !seen.has(ask.key)).map((ask) => ask.key);
    if (fresh.length > 0) window.localStorage.setItem(seenKey(threadId), JSON.stringify([...seen, ...fresh]));
  });
  const waiting = task && status === "ready" ? pageAsks(task, thread) : [];
  useMarkSeen(threadId, sheetInView ? waiting.filter((ask) => ask.opens === view).map((ask) => ask.key) : [], waiting.map((ask) => ask.key));
  // Away for hours, the user comes back to a new visit: to what waits now, with no sheet of what they decided before.
  useReturn(() => {
    arrived.current = false;
    copyOnArrival.current = task;
    readAgain();
  });
  useReturn(() => setMoves((count) => count + 1), !waiting.some((ask) => ask.opens === view));
  // A row the user pressed is brought into view itself, and bb keeps the place in a chat.
  const keepsPlace = part === null || part === PagePart.about;
  const place = useKeptPlace(reads || !task || !keepsPlace ? null : `${TASK_PAGE_PATH}/${threadId}/${part ?? row ?? ""}/${view}`, waiting.filter((ask) => ask.opens === view).map((ask) => ask.key).join(), selected === null);
  // The sheet draws its items as their data arrives: each render marks the selected one, and scrolls to it once a press.
  useEffect(() => {
    const root = openRef.current;
    if (!root) return;
    root.querySelectorAll("[data-selected]").forEach((each) => each.removeAttribute("data-selected"));
    if (!selected || showsFromTop(selected)) {
      const body = root.querySelector("[data-sheet-body]");
      if (body && selected && scrolledFor.current !== presses) body.scrollTop = 0;
      if (selected) scrolledFor.current = presses;
      pressedKey.current = selected;
      return;
    }
    const markItem = (): boolean => {
      const item = root.querySelector(`[data-item="${CSS.escape(selected)}"]`);
      if (!item) return false;
      item.setAttribute("data-selected", "");
      if (scrolledFor.current === presses) return true;
      scrolledFor.current = presses;
      item.scrollIntoView({ block: "nearest" });
      // A second press on the same row flashes its mark, so the user sees which item it is.
      if (pressedKey.current === selected && !window.matchMedia(LESS_MOTION).matches) item.animate(FLASH, FLASH_MS);
      pressedKey.current = selected;
      return true;
    };
    if (markItem()) return;
    // A sheet that reads its own data draws the item after this page drew: mark it then.
    const watch = new MutationObserver(() => {
      if (markItem()) watch.disconnect();
    });
    watch.observe(root, { childList: true, subtree: true });
    return () => watch.disconnect();
  });
  if (task === null && !unread) return <Text as="p" className={space.m[6]}>This thread carries no task.</Text>;
  if (reads || !task) return <FirstRead what="The task" failed={unread} onRetry={readAgain} className={space.m[6]} />;
  const lostLine = stands.at === "lost" ? <Failed reason={notReadSince(stands.asOf, stands.why, now)} className={space.m[4]} /> : null;
  const chat = part === PagePart.chat;
  const onChange = part === PagePart.change;
  return (
    <StageOpener.Provider value={show}>
      <RowSelector.Provider value={{ selected: chosen, select }}>
        <FirstBecause.Provider value={because}>
          <Blocks.Provider value={blocks}>
          <div className={cn("relative flex h-full min-h-0 flex-col", frame.letters)} onPointerDownCapture={touched} onKeyDownCapture={touched}>
            {/* The task's page stays under its change, so the way back finds it where the user left it. */}
            {onChange ? <div className="absolute inset-0 z-20"><ChangePage threadId={threadId} file={file} /></div> : null}
            {/* On a phone the row at its top and bb's own bar hold these two; a narrow page at a desk has them here. */}
            {compact || onChange ? null : (
              <PageWord>
                <TellPress aria-pressed={part === PagePart.about} onClick={() => (part === PagePart.about ? shut() : go(PagePart.about))}>About this task</TellPress>
                <TellPress aria-pressed={chat} onClick={() => (chat ? shut() : go(PagePart.chat))}>Chat</TellPress>
              </PageWord>
            )}
            <div ref={place} inert={onChange} className={cn("min-h-0 flex-1", onChange && "invisible")}>
              <TaskFrame
                side={part !== null && !onChange}
                wide={chat}
                column={
                  chat ? (
                    <>
                      <div className="min-h-0 flex-1"><ThreadChat threadId={threadId} variant="compact" /></div>
                      {compact ? null : <div className={cn("flex shrink-0", space.px[2])}><TellPress onClick={shut}><Icon name="ListTodo" aria-hidden="true" className="size-3.5" />Task</TellPress></div>}
                    </>
                  ) : (
                    <>
                      <div className="@2xl:hidden">{lostLine}</div>
                      {terminalsFailed ? <Failed reason={`The thread's terminals could not be read: ${terminalsFailed}`} className={space.m[4]} /> : null}
                      <ListTab threadId={threadId} environment={null} />
                      {/* Where the place is narrow (TaskFrame), the sheet that says it is out of view here. */}
                      <div className="@2xl:hidden"><WithAsOf><AsOfLine on="page" /></WithAsOf></div>
                      {closed ? null : <Tell threadId={threadId} openChat={() => go(PagePart.chat)} />}
                    </>
                  )
                }
              >
                <div ref={openRef} data-task-page-shows={view} className={cn("flex min-h-0 flex-1 flex-col", mark.item)}>
                  {lostLine}
                  <div className="min-h-0 flex-1">
                    <WithAsOf><StageSheet key={`${threadId} ${view}`} threadId={threadId} task={task} stage={view} moves={moves} /></WithAsOf>
                  </div>
                </div>
              </TaskFrame>
            </div>
          </div>
          </Blocks.Provider>
        </FirstBecause.Provider>
      </RowSelector.Provider>
    </StageOpener.Provider>
  );
}

/** The box under a task's stages: a note steers the running turn while Claude works. */
function Tell({ threadId, openChat }: { threadId: string; openChat: () => void }) {
  const say = useSay(threadId, "steer-if-active");
  const showSend = useShowSend(threadId);
  return (
    <TellBox placeholder={TELL} send={say}>
      {(text, clear) => (
        <>
          <TellPress onClick={openChat}><Icon name="MessageSquare" aria-hidden="true" className="size-3.5" />Chat</TellPress>
          <ShowBack threadId={threadId} note={text} clearNote={clear} sendBack={showSend} disabled={false} words="Show on screen" />
        </>
      )}
    </TellBox>
  );
}

function useTaskTitle(threadId: string): string | null {
  const { threads } = useSidebarThreads(LIFECYCLES);
  return threads.find((each) => each.id === threadId)?.displayTitle ?? null;
}

export function useTaskPageTitle({ subPath }: PluginNavPanelProps): ExperimentalPageTitle | null {
  const title = useTaskTitle(threadOfPage(subPath));
  return title ? { title } : null;
}

/** bb's title bar on the page: the task's name alone. */
export function TaskPageTitle({ subPath }: PluginNavPanelProps) {
  const threadId = threadOfPage(subPath);
  const task = useTask(threadId);
  const whole = useTaskTitle(threadId) ?? "";
  return <PageName>{task ? titleKeysOf(whole, task.keys).rest : whole}</PageName>;
}
