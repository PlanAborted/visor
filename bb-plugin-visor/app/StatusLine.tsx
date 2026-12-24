// The status lines bb draws inside the chief's messages: ::task{id="thr_x"} for one task, with decision="<id>" for one
// of its questions, and ::on-you for what waits on the user first. Each is read from the task's record when the message
// is drawn, and drawn again when the record changes, so a message read hours later says where the task stands then.
import type { ReactNode } from "react";
import { experimental_useSidebarThreads as useSidebarThreads, type PluginMessageDirectiveProps } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import type { Task } from "../model";
import { queueOf } from "../read/queue";
import { asideUntil } from "../read/sidebar";
import { statusLine, statusWords } from "../read/statusline";
import { useChief, useShownMove, useTaskRows } from "./chief";
import { useAllTasks, useDeferrals, useMinute, useRanks, useTask } from "./data";
import { untilText } from "./deferrals";
import { ReadFailed } from "./frame";
import { KeyedTaskLink } from "./KeyedTitle";
import { MoveLine } from "./TaskMove";
import { control, line, radius, space, Text, type } from "./ui";

/** A task reference: a bb thread id. Directive attributes are untrusted text. */
const THREAD_ID = /^thr_[a-z0-9]+$/;
/** A question's id in a task's record. */
const DECISION_ID = /^[a-z0-9]+$/;
/** The threads a message can name: a task closed since the message was written keeps its name. */
const LIFECYCLES = { experimental_lifecycles: ["active", "archived"] } as const;

/**
 * The frame every status line sits in, apart from the message's prose around it. bb sets a directive in a paragraph's
 * place with no spacing of its own, so the frame keeps a paragraph's 8 px under it (bb's p is mb-2).
 */
function Frame({ children }: { children: ReactNode }) {
  return <div className={cn("flex flex-col", space.gap[1], space.row, space.mb[2], radius.box, line.all)}>{children}</div>;
}

/** A line bb cannot draw from a record, which says why in place of a state. */
function NotDrawn({ why }: { why: string }) {
  return (
    <Frame>
      <Text as="p" ink={3}>{why}</Text>
    </Frame>
  );
}

/** The task's name as the lists print it, a link to its thread: its title, else its keys. */
function TaskName({ threadId, task }: { threadId: string; task: Task }) {
  const { threads } = useSidebarThreads(LIFECYCLES);
  const title = threads.find((each) => each.id === threadId)?.displayTitle ?? task.keys.join(" ");
  return (
    <span className={cn("flex min-w-0 flex-wrap items-baseline", space.gap[1], type.section)}>
      <KeyedTaskLink threadId={threadId} title={title} keys={task.keys} tickets={task.tickets} linkClassName={control.fingerPull} />
    </span>
  );
}

/** One task's line, read live: its name, its move as On you reads it, then its step, landing, hold, date set aside and question. */
function TaskStatusLine({ threadId, decisionId }: { threadId: string; decisionId: string | null }) {
  const task = useTask(threadId);
  const move = useShownMove(threadId, task);
  const { failedOf, retry, readClosed } = useAllTasks();
  const deferred = useDeferrals();
  const now = useMinute();
  const failed = failedOf(threadId);
  // A closed task is read on its own: the read of every task holds the open ones.
  if (failed) return <ReadFailed className={space.mb[2]} what="The task" why={failed} onRetry={() => (retry(), readClosed(threadId, true))} />;
  if (deferred.failed) return <ReadFailed className={space.mb[2]} what="The dates tasks are set aside until" why={deferred.failed} onRetry={deferred.retry} />;
  if (task === undefined || deferred.deferrals === null) return <NotDrawn why="Reading the task…" />;
  if (task === null) return <NotDrawn why={`${threadId} holds no task.`} />;
  const until = asideUntil({ id: threadId, parentThreadId: null }, { deferrals: deferred.deferrals, now });
  const status = statusLine(task, decisionId, until > now ? until : null);
  return (
    <Frame>
      <TaskName threadId={threadId} task={task} />
      <MoveLine move={move} />
      {statusWords(status, untilText).map((words) => (
        <Text key={words} as="p" ink={2}>{words}</Text>
      ))}
    </Frame>
  );
}

/** ::task{id="thr_x" decision="<id>"}: one task's status line. */
export function TaskDirective({ attributes }: PluginMessageDirectiveProps) {
  const { id, decision } = attributes;
  if (!id || !THREAD_ID.test(id)) return <NotDrawn why={`Not a task reference: ${id ?? "no id"}`} />;
  if (decision !== undefined && !DECISION_ID.test(decision)) return <NotDrawn why={`Not a question id: ${decision}`} />;
  return <TaskStatusLine threadId={id} decisionId={decision ?? null} />;
}

/** ::on-you: what waits on the user first, as the chief's On you shows it now, and how many items wait. */
export function OnYouDirective() {
  const chief = useChief();
  const { rows, failed, retry } = useTaskRows();
  const { ranks } = useRanks();
  if (failed) return <ReadFailed className={space.mb[2]} what="The tasks" why={failed} onRetry={retry} />;
  if (rows === null || chief === null) return <NotDrawn why="Reading what waits on you…" />;
  const queue = queueOf(rows, chief, ranks);
  const first = queue[0];
  if (!first) return <NotDrawn why="Nothing waits on you." />;
  return (
    <div className={cn("flex flex-col", space.gap[1])}>
      <Text as="p" role="label" ink={2}>
        {queue.length === 1 ? "1 item waits on you. First:" : `${queue.length} items wait on you. First:`}
      </Text>
      <TaskStatusLine threadId={first.thread.id} decisionId={null} />
    </div>
  );
}
