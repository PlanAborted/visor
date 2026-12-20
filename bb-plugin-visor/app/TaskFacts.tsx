// What the task is, over its list: each ticket by its key and its whole title, the tier, and the priority when it is
// not normal. The sidebar names a task in a few words; these are said here in full.
import { ThreadTitle } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import { PRIORITY, PRIORITY_LABEL, type Task } from "../model";
import { ticketUrlOf } from "../read/tickets";
import { useRanks, useTask } from "./data";
import { Button, ink, space, TicketKey, type } from "./ui";

/** The task a blocker unblocks, by its ticket keys, or by its title when it has none. */
function Waiter({ threadId }: { threadId: string }) {
  const keys = useTask(threadId)?.keys ?? [];
  return keys.length > 0 ? <>{keys.join(" ")}</> : <ThreadTitle threadId={threadId} />;
}

/** The task's priority in words, only when it is not normal: with the task it unblocks when that set it. */
function PriorityText({ threadId }: { threadId: string }) {
  const { ranks, failed, retry } = useRanks();
  if (failed) {
    return (
      <Button kind="quiet" aria-label={`The priority is not read: ${failed}. Retry`} onClick={retry}>
        Priority not read: retry
      </Button>
    );
  }
  const place = ranks?.get(threadId);
  if (!place || place.level === PRIORITY.normal) return null;
  return (
    <span className="min-w-0">
      {PRIORITY_LABEL[place.level]}
      {place.blocks ? (
        <>
          : unblocks <Waiter threadId={place.blocks} />
        </>
      ) : null}
    </span>
  );
}

/** The task's tickets, tier and priority on one wrapping line; nothing at all when it has none of them. */
export function TaskFacts({ threadId, task }: { threadId: string; task: Task }) {
  return (
    <div data-task-facts="" className={cn("flex flex-wrap items-baseline empty:hidden", space.gapX[2], space.gapY[1], type.label, ink[2])}>
      {task.keys.map((key) => {
        const summary = task.tickets.find((ticket) => ticket.key === key)?.summary ?? "";
        return (
          <span key={key} className="min-w-0 [overflow-wrap:anywhere]">
            <span className={type.code}>
              <TicketKey ticketKey={key} url={ticketUrlOf(task.tickets, key)} />
            </span>
            {summary ? <span className={ink[1]}> {summary}</span> : null}
          </span>
        );
      })}
      {task.tier ? <span className="shrink-0">{task.tier.level}</span> : null}
      <PriorityText threadId={threadId} />
    </div>
  );
}
