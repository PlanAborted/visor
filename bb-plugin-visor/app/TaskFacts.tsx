// The facts over what a task is for: each ticket by its key and where it stands for the team, the project, and the
// press that marks the task urgent, or takes that back.
import { experimental_useSidebarThreads as useSidebarThreads, ThreadTitle, useRpc } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import { NO_TRACKER, PRIORITY, type Task } from "../model";
import { ticketProblems, ticketUrlOf } from "../read/tickets";
import type { rpcContract } from "../server";
import { useRanks } from "./data";
import { FactLine, Failed, Mark, QUIET_LINK, QuietPress, sheetInk, space, useAct } from "./ui";

/** Mark urgent, or Urgent once it is; with the task it unblocks when a wait set it. */
function Urgent({ threadId }: { threadId: string }) {
  const rpc = useRpc<typeof rpcContract>();
  const { ranks, failed, retry } = useRanks();
  const press = useAct();
  if (failed) return <QuietPress aria-label={`The priority is not read: ${failed}. Read again`} onClick={retry}>Priority not read, read again</QuietPress>;
  const place = ranks?.get(threadId);
  if (!place) return null;
  const urgent = place.level === PRIORITY.urgent;
  const set = () => press.run(() => rpc.call("priority_set", { threadId, level: urgent ? PRIORITY.normal : PRIORITY.urgent }));
  return (
    <>
      <QuietPress aria-pressed={urgent} disabled={press.pending} onClick={set} className={cn(urgent && cn("font-semibold no-underline", sheetInk[1]))}>
        {urgent ? "Urgent" : "Mark urgent"}
      </QuietPress>
      {place.blocks ? <span>Unblocks <ThreadTitle threadId={place.blocks} /></span> : null}
      <Failed reason={press.error} />
    </>
  );
}

export function TaskFacts({ threadId, task, closed }: { threadId: string; task: Task; closed: boolean }) {
  const { threads, projects } = useSidebarThreads();
  const projectId = threads.find((thread) => thread.id === threadId)?.projectId;
  const project = projects.find((each) => each.id === projectId)?.name;
  return (
    <FactLine data-task-facts="">
      {task.keys.map((key) => {
        const url = ticketUrlOf(task.tickets, key);
        const status = task.tickets.find((ticket) => ticket.key === key)?.status;
        return (
          <span key={key} className={cn("inline-flex items-center", space.gapX[2])}>
            {url ? <a href={url} target="_blank" rel="noreferrer" className={QUIET_LINK}>{key}</a> : key}
            {status ? <span>{status}</span> : null}
          </span>
        );
      })}
      {project ? <span>Project {project}</span> : null}
      {closed ? null : <Urgent threadId={threadId} />}
      {ticketProblems(task.tickets, task.cardText).filter(({ text }) => !text.includes(NO_TRACKER)).map(({ text, keys }) => (
        <span key={text} className={cn("inline-flex basis-full items-start", space.gapX[2], sheetInk[1])}>
          <Mark name="gap" small />
          <span className="min-w-0 [overflow-wrap:anywhere]">{keys.length > 0 ? `${keys.join(", ")}: ` : ""}{text}</span>
        </span>
      ))}
    </FactLine>
  );
}
