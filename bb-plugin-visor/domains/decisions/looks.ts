// The log of looks at the earlier decisions: what each act was about and which decision it named, "none" included. It
// says how often a look finds the decision that matters, which the record alone cannot show.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { openDatabase } from "../../kernel/index.js";

export const LookAct = { Question: "question", Plan: "plan", Decide: "decide", Start: "start", Keep: "keep" } as const;
export type LookAct = (typeof LookAct)[keyof typeof LookAct];

export interface Look {
  threadId: string;
  act: LookAct;
  /** The task it was about; null when it was about none, as a start is. */
  task: string | null;
  about: string;
  at: number;
  /** The earlier decision it named; null when it said that none matters. */
  named: string | null;
  /** The earlier decision the act goes against; null when it goes against none. */
  against: string | null;
}

export function createLooks(bb: BbPluginApi) {
  /** A call made again on the same thing replaces its row. A look stands in the log whether or not the act went through after it. */
  function keep(looks: readonly Look[]): void {
    const db = openDatabase(bb);
    const statement = db.prepare("INSERT OR REPLACE INTO decision_looks (thread_id, act, task, about, at, named, against) VALUES (?, ?, ?, ?, ?, ?, ?)");
    db.transaction(() => {
      for (const { threadId, act, task, about, at, named, against } of looks) statement.run(threadId, act, task ?? "", about, at, named, against);
    })();
  }

  const all = (): Look[] =>
    openDatabase(bb).prepare("SELECT thread_id AS threadId, act, nullif(task, '') AS task, about, at, named, against FROM decision_looks ORDER BY at DESC").all() as Look[];

  return { keep, all };
}
export type Looks = ReturnType<typeof createLooks>;
