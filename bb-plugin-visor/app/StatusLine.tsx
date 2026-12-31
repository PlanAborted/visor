// The status lines bb draws inside the chief's messages: ::task{id="thr_x"} for one task, with decision="<id>" for one
// of its questions, ::on-you for what waits on the user first, and ::ask{id="..."} for a card of the chief's own, which
// is answered where it stands, and ::kept{id="..."} for a decision the user typed. Each is read from the task's record when the message
// is drawn, and drawn again when the record changes, so a message read hours later says where the task stands then.
import type { ReactNode } from "react";
import { experimental_useSidebarThreads as useSidebarThreads, type PluginMessageDirectiveProps } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import type { Task } from "../model";
import { askedSaid } from "../read/decided";
import { plainWords } from "../read/spoken";
import { replacedBy, stands } from "../read/stands";
import { notReadAgain } from "../read/blind";
import { askKey, chiefAsksOf, isBeside } from "../read/beside";
import { withBeside } from "../read/order";
import { THREAD_ID } from "../read/lines";
import { queueOf } from "../read/queue";
import { asideUntil } from "../read/sidebar";
import { statusLine, statusWords } from "../read/statusline";
import { titleKeysOf } from "../read/tickets";
import { AskInMessage } from "./ChiefAsk";
import { ReplacedBy } from "./asks/parts";
import { KeptPresses } from "./ChiefDecided";
import { LIFECYCLES, useChief, useRowSaid, useTaskRows } from "./chief";
import { useAllTasks, useMinute, useRanks, useRecords, useTask } from "./data";
import { untilText } from "./deferrals";
import { useShownDeferrals } from "./put-offs";
import { ReadFailed } from "./frame";
import { KeyedTaskLink } from "./KeyedTitle";
import { control, Late, line, Mark, radius, space, Text, type, useHeldSign, type MarkName } from "./ui";

/** Said in place of a card when the line names no thread, or one with no task. */
const NO_TASK = "The chief named a task here that Visor cannot find.";

/**
 * The frame every status line sits in, apart from the message's prose around it. bb sets a directive in a paragraph's
 * place with no spacing of its own, so the frame keeps a paragraph's 8 px under it (bb's p is mb-2).
 */
function Frame({ children }: { children: ReactNode }) {
  return <div className={cn("flex flex-col", space.gap[1], space.row, space.mb[2], radius.box, line.all)}>{children}</div>;
}

function NotDrawn({ why }: { why: string }) {
  return (
    <Frame>
      <Text as="p" ink={3}>{why}</Text>
    </Frame>
  );
}

function TaskName({ threadId, task }: { threadId: string; task: Task }) {
  const { threads } = useSidebarThreads(LIFECYCLES);
  const title = threads.find((each) => each.id === threadId)?.displayTitle ?? task.keys.join(" ");
  return (
    <span className={cn("flex min-w-0 flex-wrap items-baseline", space.gap[1], type.section)}>
      <KeyedTaskLink threadId={threadId} title={title} keys={task.keys} tickets={task.tickets} linkClassName={control.fingerPull} />
    </span>
  );
}

function TaskStatusLine({ threadId, decisionId }: { threadId: string; decisionId: string | null }) {
  const task = useTask(threadId);
  const said = useRowSaid(threadId, task);
  const { failedOf, retry, readClosed } = useAllTasks();
  const deferred = useShownDeferrals();
  const now = useMinute();
  const failed = failedOf(threadId);
  const reads = useHeldSign(!failed && !deferred.failed && (task === undefined || deferred.deferrals === null));
  // A closed task is read on its own: the read of every task holds the open ones.
  if (failed) return <ReadFailed className={space.mb[2]} what="The task" why={failed} onRetry={() => (retry(), readClosed(threadId, true))} />;
  if (deferred.failed) return <ReadFailed className={space.mb[2]} what="The dates tasks are set aside until" why={deferred.failed} onRetry={deferred.retry} />;
  if (reads || task === undefined || deferred.deferrals === null) return <Late><NotDrawn why="Reading the task…" /></Late>;
  if (task === null) return <NotDrawn why={NO_TASK} />;
  const until = asideUntil({ id: threadId, parentThreadId: null }, { deferrals: deferred.deferrals, now });
  const status = statusLine(task, decisionId, until > now ? until : null);
  return (
    <Frame>
      <TaskName threadId={threadId} task={task} />
      {said ? (
        <div className={cn("flex", space.gap[2])}>
          <Mark name={said.mark as MarkName} />
          <Text as="p">{said.say}</Text>
        </div>
      ) : null}
      {statusWords(status, untilText).map((words) => (
        <Text key={words} as="p" ink={2}>{words}</Text>
      ))}
    </Frame>
  );
}

/** ::task{id="thr_x" decision="<id>"}: one task's status line. A decision that is none of its questions still draws the task. */
export function TaskDirective({ attributes }: PluginMessageDirectiveProps) {
  const { id, decision } = attributes;
  if (!id || !THREAD_ID.test(id)) return <NotDrawn why={NO_TASK} />;
  return <TaskStatusLine threadId={id} decisionId={decision ?? null} />;
}

/** ::ask{id="..."}: a card of the chief's own, with its options to press. */
export function AskDirective({ attributes }: PluginMessageDirectiveProps) {
  const chief = useChief();
  const reads = useHeldSign(chief === null);
  if (reads || chief === null) return <Late><NotDrawn why="Reading the question…" /></Late>;
  const ask = chief.asks.find((each) => each.id === attributes.id);
  return ask ? <AskInMessage ask={ask} /> : <NotDrawn why="The chief no longer keeps this question. What you answered is on the Decisions page." />;
}

/** ::kept{id="..."}: a decision the user typed, as the chief kept it, with the one it took the place of and its presses. */
export function KeptDirective({ attributes }: PluginMessageDirectiveProps) {
  const { records, failed, retry } = useRecords();
  const reads = useHeldSign(records === null && failed === null);
  if (failed) return <ReadFailed className={space.mb[2]} what="The decision" why={failed} onRetry={retry} />;
  if (reads || records === null) return <Late><NotDrawn why="Reading the decision…" /></Late>;
  const record = records.find((each) => each.id === attributes.id);
  if (record?.kind !== "typed") return <NotDrawn why="The chief named a decision here that the record does not hold." />;
  const old = records.find((each) => each.id === record.replaces);
  return (
    <Frame>
      <Text as="p" role="section">Kept as your decision</Text>
      <Text as="p">“{record.choice}”</Text>
      <Text as="p" ink={2}>{plainWords(record.question)}</Text>
      {old && (!record.overruled || stands(old, records)) ? <Text as="p" ink={2}>{record.overruled ? "This one stands again" : "It takes the place of"}: {plainWords(`${askedSaid(old)} ${old.choice}`)}</Text> : null}
      {record.reason ? <Text as="p" ink={2}>{plainWords(record.reason)}</Text> : null}
      <ReplacedBy by={replacedBy(record, records)} />
      <KeptPresses record={record} records={records} />
    </Frame>
  );
}

/** ::on-you: what waits on the user first among the tasks and the chief's own cards, and how many items wait. */
export function OnYouDirective() {
  const chief = useChief();
  const { rows, failed, retry } = useTaskRows();
  const { failedOf, readClosed } = useAllTasks();
  const { ranks } = useRanks();
  const reads = useHeldSign(!failed && (rows === null || chief === null));
  if (failed) return <ReadFailed className={space.mb[2]} what="The tasks" why={failed} onRetry={retry} />;
  if (reads || rows === null || chief === null) return <Late><NotDrawn why="Reading what waits on you…" /></Late>;
  const queue = withBeside(queueOf(rows, chief, ranks), chiefAsksOf(chief), rows, ranks);
  const first = queue[0];
  // What a task asked before its read failed can be over, and what it asks now is not in the count. The first says so on its own line, and the chief has no task.
  const firstId = first && !isBeside(first) ? first.thread.id : null;
  const stale = rows.filter(({ thread }) => thread.id !== firstId && thread.id !== chief.threadId && failedOf(thread.id) !== null);
  const notRead = stale.length === 0 ? null : (
    <ReadFailed
      className={space.mb[2]}
      what="The tasks"
      said={notReadAgain(stale.map(({ thread, task }) => titleKeysOf(thread.displayTitle, task?.keys ?? []).rest))}
      why={failedOf(stale[0]!.thread.id) ?? ""}
      onRetry={() => stale.forEach(({ thread }) => readClosed(thread.id, true))}
    />
  );
  if (!first) return notRead ?? <NotDrawn why="Nothing waits on you." />;
  const ask = isBeside(first) ? chief.asks.find((each) => askKey(each.id) === first.key) : undefined;
  return (
    <div className={cn("flex flex-col", space.gap[1])}>
      {notRead}
      <Text as="p" role="label" ink={2}>
        {queue.length === 1 ? "1 item waits on you. First:" : `${queue.length} items wait on you. First:`}
      </Text>
      {isBeside(first) ? ask && <AskInMessage ask={ask} /> : <TaskStatusLine threadId={first.thread.id} decisionId={null} />}
    </div>
  );
}
