// The chief's last act, as its row says it: the newest task it started, or the newest decision it took in the user's place.
import type { DecisionRecord, Task } from "../model/index.js";
import { titleKeysOf } from "./tickets.js";

type Started = { thread: { parentThreadId: string | null; displayTitle: string }; task: Pick<Task, "phases" | "keys"> | undefined };

export interface ChiefAct {
  say: string;
  at: number;
}

/** Null while nothing it did is recorded. A decision the user took back is no act that stands. */
export function chiefLastOf(rows: readonly Started[], records: readonly DecisionRecord[], chiefId: string | null): ChiefAct | null {
  const acts: ChiefAct[] = [];
  for (const { thread, task } of rows) {
    const at = task?.phases[0]?.at;
    if (at && chiefId !== null && thread.parentThreadId === chiefId) acts.push({ say: `Started ${titleKeysOf(thread.displayTitle, task.keys).rest}`, at });
  }
  for (const record of records) {
    if (record.by === "chief" && !record.overruled) acts.push({ say: `Decided on ${titleKeysOf(record.task, record.keys).rest || record.choice}`, at: record.at });
  }
  return acts.reduce<ChiefAct | null>((last, act) => (last && last.at >= act.at ? last : act), null);
}
