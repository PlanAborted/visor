// What stands around a task's sheet: its facts (TaskFacts.tsx), what it is for, its four stages with one short line
// each (read/parts.ts, drawn by ui/Stages), and what ends it or sets it aside (TaskEnds.tsx). A row shows its stage, or the drafted message (LIST_TAB_VIEWS): beside the list on the task page (TaskPage.tsx), or as a closable
// tab of the thread view's side panel, which closes once what waited on the user in it was decided (panel.tsx's
// useCloseDecided).
import { useContext, type FunctionComponent } from "react";
import { useBbNavigate, type ExperimentalThreadTabProps } from "@get-bb/plugin-sdk/app";
import type { Task } from "../model";
import { headOf } from "../read/asked";
import { isDeferredHold, panesOf, type TaskTabId } from "../read/move";
import { readsReplaced } from "../read/page";
import { talksOf } from "../read/slack";
import { landingRows, type ListTab as ListTabId } from "../read/workflow";
import { useChief, useIsChief } from "./chief";
import { useParts, useTask, useTaskClosed, useThreadState } from "./data";
import { RowSelector, useCloseDecided, useOpenStage, usePaneDefaults, useWaitingTabs } from "./panel";
import { useOpenOnPage } from "./route";
import { StageSheet } from "./StageSheet";
import { TaskEnds } from "./TaskEnds";
import { TaskUse } from "./TaskUse";
import { TaskFacts } from "./TaskFacts";
import { ColumnBody, PartActs, PartLine, Purpose, QuietPress, SheetRoom, Stages } from "./ui";

export function ListTab({ threadId }: ExperimentalThreadTabProps) {
  const task = useTask(threadId);
  const closed = useTaskClosed(threadId);
  const openStage = useOpenStage(task?.kind ?? null);
  const selection = useContext(RowSelector);
  const parts = useParts(threadId, task);
  if (!task) return null;
  const purpose = headOf(task);
  // A press on a stage shows its sheet; a small row's press shows its own part of it.
  const open = (row: { key: string; opens: ListTabId }) => {
    openStage(row.opens);
    selection?.select(row.key);
  };
  return (
    <ColumnBody>
      <TaskFacts threadId={threadId} task={task} closed={closed} />
      {purpose ? <Purpose>{purpose}</Purpose> : null}
      <Stages parts={parts} chosen={selection?.selected ?? null} open={open} />
      <OnSlack task={task} />
      {/* A task switched from research keeps the research's answer, for reading: its list has no Answer row. */}
      {readsReplaced(task) ? (
        <PartActs>
          <QuietPress data-opens="answer" onClick={() => openStage("answer")}>Read the research&apos;s answer</QuietPress>
        </PartActs>
      ) : null}
      <TaskUse threadId={threadId} task={task} closed={closed} />
      <TaskEnds threadId={threadId} task={task} closed={closed} />
    </ColumnBody>
  );
}

/** Whom the task talks with on Slack, each a press that opens the conversation. */
function OnSlack({ task }: { task: Task }) {
  const navigate = useBbNavigate();
  const talks = talksOf(task);
  if (talks.length === 0) return null;
  return (
    <PartLine>
      On Slack:
      {talks.map(({ channel, who }) => <QuietPress key={channel} onClick={() => navigate.toPluginPanel("messages", { subPath: channel })}>{who}</QuietPress>)}
    </PartLine>
  );
}

/**
 * The list shows on every thread that carries a task. A one-off session has no task, so it has no tab, and its panel
 * stays as the user left it. The probe is also where the panel's defaults run: a thread opens on its list, and a task's
 * thread is sent on to its page (route.ts).
 */
export function useListTabVisible({ threadId }: ExperimentalThreadTabProps): boolean {
  const chief = useChief();
  const isChief = chief?.threadId === threadId;
  const task = useTask(threadId);
  const thread = useThreadState(threadId);
  usePaneDefaults(chief === null ? undefined : isChief ? null : (task ?? undefined), thread, isChief ? "chief" : "task");
  useOpenOnPage(threadId, chief === null ? undefined : isChief ? null : task);
  useWaitingTabs(isChief ? null : task, thread);
  useCloseDecided(threadId, isChief ? null : task, thread);
  return !isChief && Boolean(task);
}

/** A closable tab of the thread view draws the stage's own sheet, as the task's page does. */
function stageTab(stage: ListTabId) {
  return function StageTab({ threadId }: ExperimentalThreadTabProps) {
    const task = useTask(threadId);
    return task ? <SheetRoom><StageSheet threadId={threadId} task={task} stage={stage} moves={0} /></SheetRoom> : null;
  };
}

const PANES_OF = { intent: ["intent"], build: ["plan", "task"], built: ["built"], answer: ["answer"] } as const satisfies Partial<Record<ListTabId, readonly TaskTabId[]>>;
const usePanes = ({ threadId }: ExperimentalThreadTabProps, of: readonly TaskTabId[]): boolean => {
  const isChief = useIsChief(threadId);
  const panes = panesOf(useTask(threadId));
  return !isChief && of.some((pane) => panes.includes(pane));
};

function useLandVisible({ threadId }: ExperimentalThreadTabProps): boolean {
  const isChief = useIsChief(threadId);
  const task = useTask(threadId);
  return !isChief && (panesOf(task).includes("pulls") || Boolean(task?.built && (task.land || landingRows(task).length > 0)));
}

/** The message shows while it waits on the user: a deferred task and a closed one ask nothing. */
function useMessageVisible({ threadId }: ExperimentalThreadTabProps): boolean {
  const task = useTask(threadId);
  const closed = useTaskClosed(threadId);
  return !closed && task?.outgoing?.status === "waiting" && !isDeferredHold(task.hold);
}

/** Each closable tab's view, and whether the thread has anything for it to show. */
export const LIST_TAB_VIEWS: Record<ListTabId, { component: FunctionComponent<ExperimentalThreadTabProps>; useVisible: (props: ExperimentalThreadTabProps) => boolean }> = {
  intent: { component: stageTab("intent"), useVisible: (props) => usePanes(props, PANES_OF.intent) },
  build: { component: stageTab("build"), useVisible: (props) => usePanes(props, PANES_OF.build) },
  built: { component: stageTab("built"), useVisible: (props) => usePanes(props, PANES_OF.built) },
  land: { component: stageTab("land"), useVisible: useLandVisible },
  answer: { component: stageTab("answer"), useVisible: (props) => usePanes(props, PANES_OF.answer) },
  message: { component: stageTab("message"), useVisible: useMessageVisible },
};
