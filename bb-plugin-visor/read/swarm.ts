// Where each part of a swarm stands, read from its lead's task: one row for each part of the split, from the split's
// approval to the swarm's landing, in the task list under the lead (app/TaskList.tsx) and on the lead's page.
import type { Task } from "../model/index.js";
import { waitingDecisions } from "./held.js";
import { hasLanded, whoOf } from "./move.js";
import { RowMark, type RowSaid } from "./row.js";

/** What a part's row stands for: a question of its that waits on the user, an open session, one that closed before its work was in, a part to come, or one that is in. */
export const PartState = { asks: "asks", open: "open", closed: "closed", todo: "todo", in: "in" } as const;
export type PartState = (typeof PartState)[keyof typeof PartState];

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

/** Whether a task is a swarm whose split is in force and whose work is not on main yet. */
export const isSwarming = (task: Task | null | undefined): task is Task & { swarm: NonNullable<Task["swarm"]> } => Boolean(task?.swarm && task.swarm.split.length > 0 && !hasLanded(task));

/** The question a lead asks the user for one of its parts, while it waits. */
export const askedFor = (lead: Task, part: string) => waitingDecisions(lead).find((each) => each.part === part) ?? null;

/** A row for each part of a swarm, the ones that need the user first. `saidOf` says what an open session's row says, or null when the thread is not open. */
export function partStands(lead: Task & { swarm: NonNullable<Task["swarm"]> }, saidOf: (threadId: string) => RowSaid | null): PartStand[] {
  const { split, threads, landed } = lead.swarm;
  const stands = split.map((part): PartStand => {
    const thread = threads[part.name] ?? null;
    const stand = (state: PartState, row: RowSaid): PartStand => ({ name: part.name, builds: part.builds, thread, state, said: row });
    if (landed.includes(part.name)) return stand(PartState.in, said(RowMark.past, "In the swarm's branch", "in"));
    if (thread === null) {
      const before = part.needs.map((need) => need.part).filter((name, at, all) => !landed.includes(name) && all.indexOf(name) === at);
      // The row's few words name one part it comes after, cut to what a row's right end holds.
      const row = before.length > 0 ? said(RowMark.todo, `After ${before.join(" and ")}`, `after ${whoOf(before[0]!)}`) : said(RowMark.todo, "Starts soon", "starts soon");
      return stand(PartState.todo, row);
    }
    if (askedFor(lead, part.name)) return stand(PartState.asks, said(RowMark.you, "Waits on your answer", "your answer"));
    const row = saidOf(thread);
    return row ? stand(PartState.open, row) : stand(PartState.closed, said(RowMark.stop, "Closed before its work was in", "closed"));
  });
  return stands.sort((one, other) => ORDER.indexOf(one.state) - ORDER.indexOf(other.state));
}
