// The Overview's words: the day since the user left, when what it shows was read, the question of the ask that stands
// first and its press, and what will need them next.
import type { DecisionRecord, DoneTask, SlackColleague, Task } from "../model/index.js";
import type { AskKind } from "./asks.js";
import { livePulls } from "./asks.js";
import { postWords } from "./going.js";
import { waitingDecisions } from "./held.js";
import { awaitsAgreement, currentOf, provenLines } from "./interview.js";
import { progressOf, type Move } from "./move.js";
import { planQuestion } from "./presses.js";
import { mergeWords, openWords } from "./pullsheets.js";
import type { Queued, QueueRow } from "./queue.js";
import { reportQuestion, reportRows } from "./report.js";
import { rowSaid } from "./row.js";
import { clockOf, whenSaid } from "./time.js";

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
  records.filter((record) => record.by === "chief" && record.threadId !== null && record.kind !== "plan-choice" && record.kind !== "drift");

export function dayOf(since: number, done: readonly DoneTask[], records: readonly DecisionRecord[]): Day {
  return {
    since,
    done: done.filter((task) => task.end >= since).sort((a, b) => b.end - a.end),
    decided: chiefDecided(records).filter((record) => record.at >= since).sort((a, b) => b.at - a.at),
  };
}

/** When the user left, after "Since" or "Since you left at": the hour today, the day and the hour before that. */
export const leftSaid = (since: number, now: number): string =>
  new Date(since).toDateString() === new Date(now).toDateString() ? clockOf(since) : `${whenSaid(since, now).replace(/^on /, "")} ${clockOf(since)}`;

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

/** The kinds of the chief's decisions, as headings over them, in the order they are listed. */
const KIND_SAID: Partial<Record<DecisionRecord["kind"], string>> = {
  question: "Questions of a task",
  intent: "What a task is for",
  plan: "Plans",
  built: "Finished work",
  answer: "Answers",
  pulls: "Pull requests",
  replies: "Replies to reviews",
  reply: "Replies to reviews",
  outgoing: "Messages",
};

/** The chief's decisions under their kinds, each kind once. */
export function byKind(records: readonly DecisionRecord[]): { kind: string; records: DecisionRecord[] }[] {
  const kinds = [...new Set(Object.values(KIND_SAID))];
  return kinds.map((kind) => ({ kind, records: records.filter((record) => KIND_SAID[record.kind] === kind) })).filter((each) => each.records.length > 0);
}

/** When GitHub was last read for the open tasks: the oldest read of an open pull request, as that one can be stale. Null with none open. */
export function githubReadAt(tasks: readonly Task[]): number | null {
  const reads = tasks.flatMap((task) => livePulls(task).flatMap((pull) => (pull.readAt === null ? [] : [pull.readAt])));
  return reads.length > 0 ? Math.min(...reads) : null;
}

/** What the first ask's own sheet asks, so a page that names the ask says the same question. */
export function questionOf(entry: Queued<QueueRow>, name: string, people: readonly SlackColleague[]): string {
  const { task, kind, item } = entry;
  const said = rowSaid(entry).say;
  if (!task || kind === null) return said;
  switch (kind) {
    case "question":
    case "go": {
      const open = waitingDecisions(task).filter((each) => (each.command === null) === (kind === "question"));
      const asked = open.find((each) => item.kind === "question" && each.id === item.id) ?? open[0];
      return asked?.plain ?? asked?.question ?? said;
    }
    case "answer": {
      if (awaitsAgreement(task.interview)) return task.interview?.understanding?.purpose.replace(/\.$/, "") ?? said;
      const current = task.interview && currentOf(task.interview);
      return current ? (current.plain ?? current.question) : said;
    }
    case "plan": return task.plan ? planQuestion(task.plan.body) : said;
    case "built": return task.built && task.land?.state !== "stopped" ? reportQuestion(reportRows(task.built, provenLines(task)), task.built.body.names?.replace(/[.?]$/, "") ?? `“${name}”`) : said;
    case "agree": return task.answer?.body.answer ?? said;
    case "open": return openWords(task, "", name, people).question;
    case "post": return task.replies ? postWords(task.replies, [], task.opened, people, name).question : said;
    case "merge": {
      const [pull] = livePulls(task);
      return pull ? mergeWords(task, pull, "", name).question : said;
    }
    case "send": return said;
  }
}

/** The press that opens the first ask, by what the user does there. */
const OPENS: Record<AskKind, string> = {
  question: "Answer it",
  go: "Read the command",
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
    const { next, total } = progressOf(task.steps.filter((step) => !step.afterLanding), false);
    // A step of the user's comes first: that is what needs them, and their list says so.
    return next && next.step.owner === "claude" ? [{ row, last: total, left: total - next.number }] : [];
  });
  const [first] = building.sort((a, b) => a.left - b.left);
  return first ? { row: first.row, last: first.last } : null;
}
