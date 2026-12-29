// The row at the top of a phone's page of a task: it names the page the user came from, or the level above where they came
// from none, and a press goes there (read/trail.ts). It stands over what scrolls, so it is there however far they read. At
// a desk bb's sidebar and the stages beside the sheet are in view, and there is no row.
import { experimental_useSidebarThreads as useSidebarThreads, useBbNavigate } from "@get-bb/plugin-sdk/app";
import type { Task } from "../model";
import { fileOfPage, OVERVIEW, PagePart, pagePath, PANEL_NAMES, partOfPage, rowOfPage, TASK_PAGE_PATH, threadOfPage } from "../read/page";
import { ownSheetOf, type Part } from "../read/parts";
import { titleKeysOf } from "../read/tickets";
import { PlaceKind, wayOf, WayTo, type Way } from "../read/trail";
import { LIFECYCLES } from "./chief";
import { useParts, useTask } from "./data";
import { entryNow, trailNow, useWayBack } from "./route";
import { OVER } from "./StageSheet";
import { BackBar, TellPress } from "./ui";

/** A page the row cannot name: bb's own, or a thread that is gone. */
const UNNAMED = "Back";

/** The name of what the row leads to; null while it is not read, as a word that changes under the eye is worse than none. */
function useWayName(way: Way, threadId: string, task: Task | null | undefined, parts: readonly Part[], row: string | null): string | null {
  const { threads, status } = useSidebarThreads(LIFECYCLES);
  const led = way.to === WayTo.out && "threadId" in way.place ? way.place.threadId : null;
  const other = useTask(led ?? threadId);
  if (way.to === WayTo.change) return "The change";
  if (way.to === WayTo.task) {
    const under = rowOfPage(way.path);
    if (under === null) return "Back to the task";
    return task ? (ownSheetOf(task, parts, under)?.stage === "intent" ? "Back to the question" : "Back to the step") : null;
  }
  if (way.to === WayTo.stage) {
    const stage = task && row !== null ? ownSheetOf(task, parts, row)?.stage : undefined;
    const part = parts.find((each) => each.opens === stage);
    return stage && part ? (part.mark === "past" ? OVER[stage] : part.name) : task ? "Back to the task" : null;
  }
  if (led !== null) {
    const title = threads.find((each) => each.id === led)?.displayTitle;
    if (title === undefined) return status === "ready" ? UNNAMED : null;
    return other === undefined ? null : titleKeysOf(title, other?.keys ?? []).rest || title;
  }
  // Until the task is read, whether a swarm's lead stands above it is not known.
  if (way.by === null && task === undefined) return null;
  return (way.place.kind === PlaceKind.panel ? PANEL_NAMES[way.place.panel] : null) ?? UNNAMED;
}

export function TaskWay({ subPath }: { subPath: string }) {
  const navigate = useBbNavigate();
  const back = useWayBack();
  const threadId = threadOfPage(subPath);
  const part = partOfPage(subPath);
  const task = useTask(threadId);
  const parts = useParts(threadId, task);
  const named = rowOfPage(subPath);
  // A step that is in hand by now has no sheet of its own any more: its address shows the stage's.
  const row = named !== null && task && !ownSheetOf(task, parts, named) ? null : named;
  const way = wayOf(trailNow(), entryNow(), { threadId, part, file: fileOfPage(subPath), row }, task?.part?.lead ?? null, OVERVIEW);
  const name = useWayName(way, threadId, task, parts, row);
  const go = () => {
    if (way.to !== WayTo.out) return back(TASK_PAGE_PATH, way.path);
    if (way.by !== null) return window.history.go(-way.by);
    if (way.place.kind === PlaceKind.task) return navigate.toPluginPanel(TASK_PAGE_PATH, { subPath: pagePath(way.place.threadId), replace: true });
    navigate.toPluginPanel(OVERVIEW, { replace: true });
  };
  const open = (to: PagePart | null) => navigate.toPluginPanel(TASK_PAGE_PATH, { subPath: pagePath(threadId, to), replace: to === null });
  return (
    <BackBar name={name} onBack={go}>
      {part === null ? <TellPress onClick={() => open(PagePart.about)}>About this task</TellPress> : null}
      {part !== null && way.to === WayTo.out ? <TellPress onClick={() => open(null)}>The task</TellPress> : null}
    </BackBar>
  );
}
