// The parts of a swarm on its lead's page: how each stands, as a row that opens its own page. The task list draws them
// under the lead from the same facts (TaskList.tsx).
import { useEffect } from "react";
import { experimental_useSidebarThreads as useSidebarThreads, useBbNavigate } from "@get-bb/plugin-sdk/app";
import { count, SWARM_PARTS_MAX, type ChiefState, type SplitPart, type Task } from "../model";
import { landedAt } from "../read/move";
import { pagePath, TASK_PAGE_PATH } from "../read/page";
import { takenBy } from "../read/queue";
import { RowMark, rowSaid, type RowSaid } from "../read/row";
import { partKey, partStands, PartState, RecordRead, type PartStand } from "../read/swarm";
import { agoAt, clockOf } from "../read/time";
import { tokensSaid } from "../read/tokens";
import { LIFECYCLES, rowOf, useChief, type TaskRow } from "./chief";
import { useAllTasks, useMinute, useSlotWaits, useTurnWaits, useUses, type AllTasks } from "./data";
import { useSettling } from "./settling";
import { ClaimRow, Claims, Mark, RowNumber, RowPress, SheetPart, type FoldPart } from "./ui";

/** What a part's session says; null once its thread closed. One the sidebar does not hold yet only starts. */
export function partSaid(row: TaskRow | undefined, chief: ChiefState | null): RowSaid | null {
  if (row?.thread.isArchived) return null;
  return row ? rowSaid(row, takenBy(row, chief)) : { mark: RowMark.work, say: "Starts", fact: "starts", at: null };
}

/** Read the record of each part of these swarms that is not among the open tasks: it alone says whether its work is in, and since when. It gives back their threads. */
export function useClosedParts(leads: readonly (Task | null | undefined)[], tasks: Record<string, Task> | null, readClosed: (threadId: string) => void): string[] {
  const closed = tasks === null ? "" : leads.flatMap((lead) => Object.values(lead?.swarm?.threads ?? {})).filter((threadId) => tasks[threadId] === undefined).join(" ");
  useEffect(() => closed.split(" ").filter(Boolean).forEach((threadId) => readClosed(threadId)), [closed, readClosed]);
  return closed.split(" ").filter(Boolean);
}

/** Whether a closed part's record is read, from the window's copy of the tasks. */
export const recordRead = (threadId: string, { tasks, failedOf }: Pick<AllTasks, "tasks" | "failedOf">): RecordRead =>
  tasks?.[threadId] ? RecordRead.read : failedOf(threadId) === null ? RecordRead.reading : RecordRead.failed;

export interface PartNow extends PartStand {
  /** When its work came in, or since when it stands so; null when no record says. */
  since: number | null;
}

/** Each part of the swarm a task leads, from its split's approval on; none on any other task. */
export function useSwarmParts(task: Task | null | undefined): PartNow[] {
  const { threads } = useSidebarThreads(LIFECYCLES);
  const { tasks, readClosed, failedOf } = useAllTasks();
  const chief = useChief();
  const slots = useSlotWaits().waits;
  const turns = useTurnWaits();
  const settling = useSettling(threads, (id) => tasks?.[id]);
  const swarm = task?.swarm;
  useClosedParts([task], tasks, readClosed);
  if (!task || !swarm) return [];
  const rowAt = (threadId: string) => {
    const thread = threads.find((each) => each.id === threadId);
    return thread && rowOf(thread, tasks?.[threadId], { slots, turns, settling });
  };
  return partStands({ ...task, swarm }, (threadId) => partSaid(rowAt(threadId), chief), (threadId) => recordRead(threadId, { tasks, failedOf })).map((part) => {
    const own = part.thread === null ? undefined : tasks?.[part.thread];
    const since = part.state === PartState.in ? (own ? landedAt(own) : null) : part.state === PartState.open ? (rowAt(part.thread!)?.move.since ?? null) : null;
    return { ...part, since };
  });
}

/** Where a part stands, with its time. */
function standSaid({ state, said, since }: PartNow, now: number): string {
  if (state === PartState.in) return since === null ? "Done" : `Done at ${clockOf(since)}`;
  return since === null ? said.say : `${said.say}, for ${agoAt(since, now)}`;
}

/** A row for each part given: its name opens its page, and beside it stands where it is, and once it is in what it used. */
export function PartRows({ parts }: { parts: readonly PartNow[] }) {
  const navigate = useBbNavigate();
  const now = useMinute();
  const uses = useUses(parts.flatMap((part) => (part.state === PartState.in && part.thread ? [part.thread] : [])), now);
  const usedSaid = ({ thread }: PartNow) => {
    const use = thread ? uses[thread] : undefined;
    return use === undefined ? "" : `, ${use ? tokensSaid(use.tokens) : "its tokens could not be read"}`;
  };
  return (
    <Claims>
      {parts.map((part) => (
        <ClaimRow
          key={part.name}
          item={partKey(part.name)}
          mark={<Mark name={part.said.mark} />}
          claim={part.thread ? <RowPress onClick={() => navigate.toPluginPanel(TASK_PAGE_PATH, { subPath: pagePath(part.thread!) })}>{part.name}</RowPress> : part.name}
          proof={`${standSaid(part, now)}${usedSaid(part)}`}
        />
      ))}
    </Claims>
  );
}

/** The parts of a swarm behind a sheet, once all of them are in; null on any other task. */
export const partsFold = (parts: readonly PartNow[]): FoldPart | null =>
  parts.length === 0 ? null : { title: "The parts", holds: count(parts.length, "part"), body: <PartRows parts={parts} /> };

/** What each part of a split builds, what it alone changes, and what it waits for. */
export function SplitRows({ split }: { split: readonly SplitPart[] }) {
  return (
    <Claims>
      {split.map((part, index) => {
        const after = [...new Set(part.needs.map((need) => need.part))];
        return (
          <ClaimRow
            key={part.name}
            mark={<RowNumber>{index + 1}</RowNumber>}
            claim={<><b className="font-semibold">{part.name}</b>: {part.builds}</>}
            proof={
              <>
                <p>Changes {part.owns.join(", ")}{part.repo ? ` in ${part.repo}` : ""}.</p>
                <p>{after.length > 0 ? `Starts after ${after.join(" and ")}.` : "Waits for no other part."}</p>
                {part.wholeRuns ? <p>Runs its whole gallery or suite itself, until it passes once.</p> : null}
              </>
            }
          />
        );
      })}
    </Claims>
  );
}

/** How a swarm runs, for the user who approves its split. */
export function HowItRuns({ split }: { split: readonly SplitPart[] }) {
  const lines = [
    split.length > SWARM_PARTS_MAX ? `Up to ${SWARM_PARTS_MAX} parts at once, each in a session of its own.` : "Each part in a session of its own, at the same time where none waits for another.",
    split.some((part) => part.wholeRuns) ? "The whole test run at the end, and before it only in a part whose own work it is." : "The whole test run, once at the end.",
    "One report to you, on all of it.",
  ];
  return <SheetPart label="How it runs"><Claims>{lines.map((line) => <ClaimRow key={line} state="said" claim={line} />)}</Claims></SheetPart>;
}

/** What still comes once the parts are in. */
export function AfterTheParts() {
  const lines = ["The whole test run, once, on the finished branch.", "The fixes of what it finds, and their review.", "One report, for you to accept."];
  return <SheetPart label="What is left after them"><Claims>{lines.map((line) => <ClaimRow key={line} mark={<Mark name="todo" />} claim={line} />)}</Claims></SheetPart>;
}
