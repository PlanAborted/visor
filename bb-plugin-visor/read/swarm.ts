// Where each part of a swarm stands, read from its lead's task: one row for each part of the split, from the split's
// approval to the swarm's landing, in the task list under the lead (app/TaskList.tsx) and on the lead's page.
import type { Swarm, Task } from "../model/index.js";
import { waitingDecisions } from "./held.js";
import { hasLanded, whoOf } from "./move.js";
import { RowMark, type RowSaid } from "./row.js";

/** What a part's row stands for: a question of its that waits on the user, an open session, one that closed before its work was in, a part to come (or a closed one whose record is not read), or one that is in. */
export const PartState = { asks: "asks", open: "open", closed: "closed", todo: "todo", in: "in" } as const;
export type PartState = (typeof PartState)[keyof typeof PartState];

/** Whether a closed part's own record is read: it alone says whether the part closed without its work. */
export const RecordRead = { read: "read", reading: "reading", failed: "failed" } as const;
export type RecordRead = (typeof RecordRead)[keyof typeof RecordRead];

export interface PartStand {
  name: string;
  builds: string;
  /** The session that builds it, or built it; null before it starts. */
  thread: string | null;
  state: PartState;
  said: RowSaid;
}

/** The key of a part's row on its lead's page. */
export const partKey = (name: string): string => `part-${name}`;

/** The order of the rows: what needs the user, what works, what comes, what is in. */
const ORDER: readonly PartState[] = [PartState.asks, PartState.closed, PartState.open, PartState.todo, PartState.in];

const said = (mark: RowMark, say: string, fact: string): RowSaid => ({ mark, say, fact, at: null });

/** Whether a task is one part of a swarm: its lead stands for it wherever tasks are counted. Its own record says so, whatever became of its lead. */
export const isPart = (task: Pick<Task, "part">): boolean => task.part !== null;

/** The open rows that count as a task each: a swarm once, as its lead. A row whose task is not read yet stays. */
export const withoutParts = <Row extends { task?: Task | null | undefined }>(rows: readonly Row[]): Row[] => rows.filter(({ task }) => !task || !isPart(task));

/** Whether a task is a swarm whose split is in force and whose work is not on main yet. */
export const isSwarming = (task: Task | null | undefined): task is Task & { swarm: NonNullable<Task["swarm"]> } => Boolean(task?.swarm && task.swarm.split.length > 0 && !hasLanded(task));

/** The question a lead asks the user for one of its parts, while it waits. */
export const askedFor = (lead: Task, part: string) => waitingDecisions(lead).find((each) => each.part === part) ?? null;

/**
 * A lead with each part whose work is in the swarm's branch on its record: the part's own record holds its landing first,
 * and the lead's follows. The same task when it leads no swarm, or when its record holds them all.
 */
export function withPartsIn(lead: Task, taskOf: (threadId: string) => Task | null | undefined): Task {
  if (!lead.swarm) return lead;
  const { threads, landed } = lead.swarm;
  const more = Object.keys(threads).filter((name) => !landed.includes(name) && isLanded(taskOf(threads[name]!)));
  return more.length > 0 ? { ...lead, swarm: { ...lead.swarm, landed: [...landed, ...more] } } : lead;
}
const isLanded = (task: Task | null | undefined): boolean => Boolean(task && hasLanded(task));

/** The same on the server, which reads each part it lacks. */
export async function readPartsIn(lead: Task, read: (threadId: string) => Promise<Task | null>): Promise<Task> {
  const missing = Object.entries(lead.swarm?.threads ?? {}).filter(([name]) => !lead.swarm!.landed.includes(name));
  const parts = new Map(await Promise.all(missing.map(async ([, threadId]) => [threadId, await read(threadId)] as const)));
  return withPartsIn(lead, (threadId) => parts.get(threadId));
}

/**
 * A row for each part of a swarm, the ones that need the user first. `saidOf` says what an open session's row says, or
 * null when the thread is not open, and `recordOf` whether a closed part's own record is read. The lead is one withPartsIn gave.
 */
export function partStands(lead: Task & { swarm: Swarm }, saidOf: (threadId: string) => RowSaid | null, recordOf: (threadId: string) => RecordRead): PartStand[] {
  const { split, threads, landed } = lead.swarm;
  const stands = split.map((part): PartStand => {
    const thread = threads[part.name] ?? null;
    const stand = (state: PartState, row: RowSaid): PartStand => ({ name: part.name, builds: part.builds, thread, state, said: row });
    if (landed.includes(part.name)) return stand(PartState.in, said(RowMark.past, "Done, in the swarm's branch", "done"));
    if (thread === null) {
      const before = part.needs.map((need) => need.part).filter((name, at, all) => !landed.includes(name) && all.indexOf(name) === at);
      // The row's few words name one part it comes after, cut to what a row's right end holds.
      const row = before.length > 0 ? said(RowMark.todo, `After ${before.join(" and ")}`, `after ${whoOf(before[0]!)}`) : said(RowMark.todo, "Starts soon", "starts soon");
      return stand(PartState.todo, row);
    }
    if (askedFor(lead, part.name)) return stand(PartState.asks, said(RowMark.you, "Waits on your answer", "asks you"));
    const row = saidOf(thread);
    if (row) return stand(PartState.open, row);
    const record = recordOf(thread);
    if (record === RecordRead.read) return stand(PartState.closed, said(RowMark.stop, "Closed before its work was done", "closed"));
    return stand(PartState.todo, record === RecordRead.failed ? said(RowMark.none, "Closed, and its record could not be read", "not read") : said(RowMark.none, "Reads its record", "closed"));
  });
  return stands.sort((one, other) => ORDER.indexOf(one.state) - ORDER.indexOf(other.state));
}
