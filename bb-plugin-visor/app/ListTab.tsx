// The task's own tab: its tickets, tier and priority (TaskFacts.tsx), what it does (TaskHead.tsx), then its workflow as one list
// (read/workflow.ts, drawn by ui/StepList), and Close and Defer at its foot. A row shows its stage, or the drafted message (LIST_TAB_VIEWS): beside the list on the task page (TaskPage.tsx), or as a closable
// tab of the thread view's side panel, which closes once what waited on the user in it was decided (panel.tsx's
// useCloseDecided).
import { useContext, type FunctionComponent } from "react";
import type { ExperimentalThreadTabProps } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import { homeOf, isDeferredHold, moveOf, panesOf } from "../read/move";
import { landingRows, showsFromTop, workflowOf, type ListTab as ListTabId, type StepRow } from "../read/workflow";
import { askSheet } from "./asks";
import { AnswerTab, useAnswerTabVisible } from "./AnswerTab";
import { BuiltTab, LandOnMain, useBuiltTabVisible } from "./BuiltTab";
import { useChief, useIsChief } from "./chief";
import { useSay, useTask, useTaskClosed, useThreadState } from "./data";
import { PaneFrame } from "./frame";
import { IntentTab, useIntentTabVisible } from "./IntentTab";
import { RowSelector, useCloseDecided, useOpenStage, usePaneDefaults, useWaitingTabs } from "./panel";
import { PlanTab } from "./PlanTab";
import { useOpenOnPage } from "./route";
import { PullsTab } from "./PullsTab";
import { StageClose } from "./StageParts";
import { TaskFacts } from "./TaskFacts";
import { TaskHead } from "./TaskHead";
import { GO_ON } from "./TaskMove";
import { TaskTab } from "./TaskTab";
import { Failed, ink, space, StepList, TextLink, type, useAct } from "./ui";

export function ListTab({ threadId }: ExperimentalThreadTabProps) {
  const task = useTask(threadId);
  const thread = useThreadState(threadId);
  const openStage = useOpenStage(task?.kind ?? null);
  const say = useSay(threadId);
  const press = useAct();
  const selection = useContext(RowSelector);
  if (!task) return null;
  const rows = workflowOf(task, thread);
  // A press that acts in place says the user's word in the thread: the move's own act, or Go on for a held task.
  const open = (row: StepRow) => {
    if (!row.opens) return;
    openStage(row.opens);
    selection?.select(row.key);
  };
  // A press that acts in place is taken once on its move, as MoveAction takes it: a second press sends nothing more.
  const move = moveOf(task, thread);
  const act = (row: StepRow) => {
    if (!row.acts) {
      if (!row.opens) return;
      openStage(row.opens);
      // A See press selects its row as a row's press does, and takes the keyboard to the item's first button.
      selection?.select(row.key, true);
      return;
    }
    if (press.pendingOn(move.text) || press.doneOn(move.text)) return;
    const message = row.acts === "send" ? (move.action?.message ?? null) : GO_ON;
    if (message) press.run(() => say(message), { key: move.text, keep: true });
  };
  return (
    <div className={cn("flex h-full min-h-0 flex-col overflow-y-auto", space.pane, space.gap[4])}>
      <TaskFacts threadId={threadId} task={task} />
      <TaskHead task={task} />
      <StepList rows={rows} on={{ open, press: act }} selected={selection?.selected} itemOf={(key) => !showsFromTop(key)} />
      <Failed reason={press.error} />
      {/* A task switched from research keeps the research's answer, for reading: its list has no Answer row. */}
      {task.kind !== "answer" && task.replaced ? (
        <div>
          <TextLink data-opens="answer" onClick={() => openStage("answer")} className={cn(type.label, ink[2])}>
            Read the research&apos;s answer
          </TextLink>
        </div>
      ) : null}
      <StageClose threadId={threadId} task={task} />
    </div>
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
