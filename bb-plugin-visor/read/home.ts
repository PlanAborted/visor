// The Overview's words: the day since the user left, when what it shows was read, the question of the ask that stands
// first and its press, and what will need them next.
import type { DecisionRecord, DoneTask, SlackColleague, Task } from "../model/index.js";
import type { AskKind } from "./asks.js";
import { livePulls } from "./asks.js";
import { postWords } from "./going.js";
import { standsAlone } from "./decided.js";
import { waitingDecisions } from "./held.js";
import { waitingRound } from "./brainstorm.js";
import { awaitsAgreement, currentOf, provenLines } from "./interview.js";
import { progressOf, type Move } from "./move.js";
import { partsToStart, planQuestion } from "./presses.js";
import { mergeWords, openWords } from "./pullsheets.js";
import type { Queued, QueueRow } from "./queue.js";
import { reportQuestion, reportRows } from "./report.js";
import { rowSaid } from "./row.js";
import { plainWords } from "./spoken.js";
import { leftSaid, whenSaid } from "./time.js";

/** What went on while the user was away. */
export interface Day {
  since: number;
  /** The tasks that ended since, newest first. */
  done: DoneTask[];
  /** What the chief decided for them since, newest first, what they took back included. */
  decided: DecisionRecord[];
}

/** The chief's decisions in the user's place. A plan's choices and a report's departures go with the plan or the report: Take it back reopens the whole. */
export const chiefDecided = (records: readonly DecisionRecord[]): DecisionRecord[] =>
  records.filter((record) => record.by === "chief" && record.threadId !== null && standsAlone(record));

export function dayOf(since: number, done: readonly DoneTask[], records: readonly DecisionRecord[]): Day {
  return {
    since,
    done: done.filter((task) => task.end >= since).sort((a, b) => b.end - a.end),
    decided: chiefDecided(records).filter((record) => record.at >= since).sort((a, b) => b.at - a.at),
  };
}

/** The day in one sentence; null when nothing went on. */
export function daySaid({ since, done, decided }: Day, now: number): string | null {
  const stands = decided.filter((record) => !record.overruled).length;
  const parts = [done.length > 0 ? `${done.length} done` : null, stands > 0 ? `the chief decided ${stands} for you` : null].filter((part) => part !== null);
  return parts.length > 0 ? `Since ${leftSaid(since, now)}: ${parts.join(", ")}` : null;
}

/** How a task of the week ended, and when: "Merged at 14:58". */
export function endSaid(task: Pick<DoneTask, "ended" | "how" | "end">, now: number): string {
  return `${task.ended === "closed" ? "Ended" : task.how === "main" ? "On main" : "Merged"} ${whenSaid(task.end, now)}`;
}

/** When GitHub was last read for the open tasks: the oldest read of an open pull request, as that one can be stale. Null with none open. */
export function githubReadAt(tasks: readonly Task[]): number | null {
  const reads = tasks.flatMap((task) => livePulls(task).flatMap((pull) => (pull.readAt === null ? [] : [pull.readAt])));
  return reads.length > 0 ? Math.min(...reads) : null;
}

/** The question of an ask as its session wrote it; null where its row's sentence is the question. */
function writtenQuestion({ task, kind, item }: Queued<QueueRow>, name: string, people: readonly SlackColleague[]): string | null {
  if (!task || kind === null) return null;
  switch (kind) {
    case "question":
    case "go": {
      const open = waitingDecisions(task).filter((each) => (each.command === null) === (kind === "question"));
      const asked = open.find((each) => item.kind === "question" && each.id === item.id) ?? open[0];
      return asked?.plain ?? asked?.question ?? null;
    }
    case "react": {
      const round = waitingRound(task.interview)?.round;
      return (round?.scenes.length === 0 ? round.draft?.purpose.replace(/\.$/, "") : round?.title) ?? null;
    }
    case "answer": {
      if (awaitsAgreement(task.interview)) return task.interview?.understanding?.purpose.replace(/\.$/, "") ?? null;
      const current = task.interview && currentOf(task.interview);
      return current ? (current.plain ?? current.question) : null;
    }
    case "plan": return task.plan ? planQuestion(task.plan.body, partsToStart(task)) : null;
    case "built": return task.built && task.land?.state !== "stopped" ? reportQuestion(reportRows(task.built, provenLines(task)), task.built.body.names?.replace(/[.?]$/, "") ?? `“${name}”`) : null;
    case "agree": return task.answer?.body.answer ?? null;
    case "open": return openWords(task, "", name, people).question;
    case "post": return task.replies ? postWords(task.replies, [], task.opened, people, name).question : null;
    case "merge": {
      const [pull] = livePulls(task);
      return pull ? mergeWords(task, pull, "", name).question : null;
    }
    case "send": return null;
  }
}

/** What the first ask's own sheet asks, so a page that names the ask says the same question. */
export function questionOf(entry: Queued<QueueRow>, name: string, people: readonly SlackColleague[]): string {
  const written = writtenQuestion(entry, name, people);
  return written === null ? rowSaid(entry).say : plainWords(written);
}

/** The press that opens the first ask, by what the user does there. */
const OPENS: Record<AskKind, string> = {
  question: "Answer it",
  go: "Read the command",
  react: "Look at them",
  answer: "Answer it",
  plan: "Read the plan",
  built: "Read the result",
  agree: "Read the answer",
  open: "Read the pull request",
  post: "Read the replies",
  send: "Read the message",
  merge: "See the pull request",
};
export const opensSaid = (kind: AskKind | null): string => (kind === null ? "Open the task" : OPENS[kind]);

/** The task whose finished work comes to the user next: of the ones Claude builds, the one with the fewest steps left. */
export function nextForYou<Row extends { task?: Task | undefined; move: Move }>(rows: readonly Row[]): { row: Row; last: number } | null {
  const building = rows.flatMap((row) => {
    const { task } = row;
    if (!task || task.kind !== "change" || task.built || task.hold || row.move.group !== "working" || task.steps.length === 0) return [];
    const { next, total } = progressOf(task.steps, false);
    // A step of the user's comes first: that is what needs them, and their list says so.
    return next && next.step.owner === "claude" ? [{ row, last: total, left: total - next.number }] : [];
  });
  const [first] = building.sort((a, b) => a.left - b.left);
  return first ? { row: first.row, last: first.last } : null;
}
