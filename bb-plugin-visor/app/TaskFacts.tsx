// The facts over what a task is for: each ticket by its key and where it stands for the team, the project, whether it is
// urgent, and at a desk the press that opens what the user can do with it (TaskMenu.tsx).
import { useCallback, useEffect, useState } from "react";
import { experimental_useSidebarThreads as useSidebarThreads, ThreadTitle } from "@get-bb/plugin-sdk/app";
import { useIsCompactViewport } from "@/components/ui/hooks/use-compact-viewport";
import { cn } from "@/lib/utils";
import { NO_TRACKER, PRIORITY, type Task } from "../model";
import { ticketProblems, ticketUrlOf } from "../read/tickets";
import { useRanks } from "./data";
import { TaskMenu, TASK_MENU } from "./TaskMenu";
import { FactLine, Mark, MenuPress, QUIET_LINK, QuietPress, sheetInk, space, STILL_MS } from "./ui";

/** Urgent, once it is, with the task it unblocks when a wait set it. */
function Urgent({ threadId }: { threadId: string }) {
  const { ranks, failed, retry } = useRanks();
  if (failed) return <QuietPress aria-label={`The priority is not read: ${failed}. Read again`} onClick={retry}>Priority not read, read again</QuietPress>;
  const place = ranks?.get(threadId);
  if (!place) return null;
  return (
    <>
      {place.level === PRIORITY.urgent ? <span className={cn("font-semibold", sheetInk[1])}>Urgent</span> : null}
      {place.blocks ? <span>Unblocks <ThreadTitle threadId={place.blocks} /></span> : null}
    </>
  );
}

export function TaskFacts({ threadId, task, closed }: { threadId: string; task: Task; closed: boolean }) {
  const { threads, projects } = useSidebarThreads();
  const projectId = threads.find((thread) => thread.id === threadId)?.projectId;
  const project = projects.find((each) => each.id === projectId)?.name;
  // On a phone the press stands in bb's title bar, and the menu over the page.
  const compact = useIsCompactViewport();
  const [open, setOpen] = useState(false);
  const shut = useCallback(() => setOpen(false), []);
  // The menu that ended the task stays a moment: the second press of a double one would reach the stages under it.
  const [lasts, setLasts] = useState(!closed);
  if (!closed && !lasts) setLasts(true);
  useEffect(() => {
    if (!closed) return;
    const timer = setTimeout(() => setLasts(false), STILL_MS);
    return () => clearTimeout(timer);
  }, [closed]);
  const menu = lasts && !compact;
  return (
    <>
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
      {menu ? <MenuPress label={TASK_MENU} open={open} onClick={() => setOpen(!open)} /> : null}
    </FactLine>
    {menu && open ? <TaskMenu threadId={threadId} task={task} label={TASK_MENU} shut={shut} /> : null}
    </>
  );
}
