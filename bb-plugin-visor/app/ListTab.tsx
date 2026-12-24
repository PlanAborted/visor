// What stands around a task's sheet: its facts (TaskFacts.tsx), what it is for, its four stages with one short line
// each (read/parts.ts, drawn by ui/Stages), and what ends it or sets it aside (TaskEnds.tsx). A row shows its stage, or the drafted message (LIST_TAB_VIEWS): beside the list on the task page (TaskPage.tsx), or as a closable
// tab of the thread view's side panel, which closes once what waited on the user in it was decided (panel.tsx's
// useCloseDecided).
import { useContext, type FunctionComponent } from "react";
import { useBbNavigate, type ExperimentalThreadTabProps } from "@get-bb/plugin-sdk/app";
import type { Task } from "../model";
import { headOf } from "../read/asked";
import { homeOf, isDeferredHold, panesOf } from "../read/move";
import { readsReplaced } from "../read/page";
import { talksOf } from "../read/slack";
import { landingRows, type ListTab as ListTabId } from "../read/workflow";
import { askSheet } from "./asks";
import { AnswerTab, useAnswerTabVisible } from "./AnswerTab";
import { BuiltTab, LandOnMain, useBuiltTabVisible } from "./BuiltTab";
import { useChief, useIsChief } from "./chief";
import { useParts, useTask, useTaskClosed, useThreadState } from "./data";
import { PaneFrame } from "./frame";
import { IntentTab, useIntentTabVisible } from "./IntentTab";
import { RowSelector, useCloseDecided, useOpenStage, usePaneDefaults, useWaitingTabs } from "./panel";
import { PlanTab } from "./PlanTab";
import { useOpenOnPage } from "./route";
import { PullsTab } from "./PullsTab";
import { TaskEnds } from "./TaskEnds";
import { TaskFacts } from "./TaskFacts";
import { TaskTab } from "./TaskTab";
import { ColumnBody, PartActs, PartLine, Purpose, QuietPress, Stages } from "./ui";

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

/** The Build tab: the plan while it is the build's draft, the steps with their checks once they run. */
export function BuildView(props: ExperimentalThreadTabProps) {
  const task = useTask(props.threadId);
  if (!task) return null;
  return homeOf(task) === "plan" ? <PlanTab {...props} /> : <TaskTab {...props} />;
}

function useBuildVisible({ threadId }: ExperimentalThreadTabProps): boolean {
  const isChief = useIsChief(threadId);
  const panes = panesOf(useTask(threadId));
  return !isChief && (panes.includes("plan") || panes.includes("task"));
}

/** The Land tab: the pull requests, or, for a landing on main, where that landing stands. */
function LandView(props: ExperimentalThreadTabProps) {
  const task = useTask(props.threadId);
  const onPage = useContext(RowSelector) !== null;
  if (!task) return null;
  if (panesOf(task).includes("pulls")) return <PullsTab {...props} />;
  // On the task page a landing on main shows where it is and what is left: the Evaluate view holds the report.
  return onPage ? <LandOnMain threadId={props.threadId} task={task} /> : <BuiltTab {...props} />;
}

function useLandVisible({ threadId }: ExperimentalThreadTabProps): boolean {
  const isChief = useIsChief(threadId);
  const task = useTask(threadId);
  return !isChief && (panesOf(task).includes("pulls") || Boolean(task?.built && (task.land || landingRows(task).length > 0)));
}

/** The message the session drafted for Slack, on its sheet. */
function MessageView({ threadId }: ExperimentalThreadTabProps) {
  const task = useTask(threadId);
  return task ? <PaneFrame>{askSheet("send", threadId, task)}</PaneFrame> : null;
}

/** The message shows while it waits on the user: a deferred task and a closed one ask nothing. */
function useMessageVisible({ threadId }: ExperimentalThreadTabProps): boolean {
  const task = useTask(threadId);
  const closed = useTaskClosed(threadId);
  return !closed && task?.outgoing?.status === "waiting" && !isDeferredHold(task.hold);
}

/** Each closable tab's view, and whether the thread has anything for it to show. */
export const LIST_TAB_VIEWS: Record<ListTabId, { component: FunctionComponent<ExperimentalThreadTabProps>; useVisible: (props: ExperimentalThreadTabProps) => boolean }> = {
  intent: { component: IntentTab, useVisible: useIntentTabVisible },
  build: { component: BuildView, useVisible: useBuildVisible },
  built: { component: BuiltTab, useVisible: useBuiltTabVisible },
  land: { component: LandView, useVisible: useLandVisible },
  answer: { component: AnswerTab, useVisible: useAnswerTabVisible },
  message: { component: MessageView, useVisible: useMessageVisible },
};
