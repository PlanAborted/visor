// The ::task lines a chief reply holds, which bb draws as a task's card (app/StatusLine.tsx), and what is wrong with
// one: it names no task, or a decision that is none of the task's questions. The Stop hook gate-chief-status.sh sends
// the chief back once with `sendBackOf`'s words. bb drew the reply by then, so they say what the user already sees.
import type { Task } from "../model/index.js";
import { FENCE } from "./claims.js";

/** A bb thread id. A line's attributes are untrusted text. */
export const THREAD_ID = /^thr_[a-z0-9]+$/;

/** The line the chief writes for a task, or one of its questions: bb draws its status line from its record when the user reads it. */
export const taskRef = (threadId: string, decision: string | null = null) => `::task{id="${threadId}"${decision === null ? "" : ` decision="${decision}"`}}`;

export interface TaskLine {
  /** The line as the reply holds it, with no list or quote mark before it. */
  text: string;
  id: string | null;
  decision: string | null;
}

export interface WrongLine {
  text: string;
  /** What is wrong, then what the user sees in the line's place. */
  why: string;
  /** Each line that is right for the task, with what it draws; empty when the line names no task. */
  right: { line: string; draws: string }[];
}

/** bb draws the card also when words follow the line on its row. */
const TASK_LINE = /^(?:[ \t]*(?:>|[-*+]|\d+[.)]))*[ \t]*(::task(?![\w-])(?:\[[^\]\n]*\])?(?:\{([^}\n]*)\})?)/gm;

const attributeOf = (attributes: string, name: string) => {
  const found = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"']+))`).exec(attributes);
  return found ? (found[1] ?? found[2] ?? found[3] ?? "") : null;
};

/** Each different ::task line of a reply, in its order; a line in a code block draws nothing and is left out. */
export function taskLinesOf(reply: string): TaskLine[] {
  const lines = [...reply.replace(FENCE, "").matchAll(TASK_LINE)].map(([, text = "", attributes = ""]) => ({ text, id: attributeOf(attributes, "id"), decision: attributeOf(attributes, "decision") }));
  return lines.filter((line, index) => lines.findIndex((each) => each.text === line.text) === index);
}

/** What is wrong with a line, given the task its thread holds (null when it holds none), or null when it is right. */
export function wrongLine(line: TaskLine, task: Task | null): WrongLine | null {
  const { text, id, decision } = line;
  if (id === null || task === null) return { text, why: "It names no task, so the user sees one sentence that says Visor cannot find it.", right: [] };
  if (decision === null || task.decisions.some((each) => each.id === decision)) return null;
  return {
    text,
    why: `"${decision}" is none of the task's questions, so the user sees the task's card with no question on it.`,
    right: [{ line: taskRef(id), draws: "the task: its plan, its Built report, its landing or its intent" }, ...task.decisions.map((each) => ({ line: taskRef(id, each.id), draws: `its question "${each.question}"` }))],
  };
}

/** What the chief is told of its wrong lines, or null when it wrote none. */
export function sendBackOf(wrong: readonly WrongLine[]): string | null {
  if (wrong.length === 0) return null;
  const each = wrong.map(({ text, why, right }, index) => {
    const told = right.length > 0 && wrong.slice(0, index).some((before) => before.right[0]?.line === right[0]?.line);
    if (told) return `${text} is wrong. ${why} The lines that are right for its task stand above.`;
    const lines = right.length > 0 ? ["The lines that are right for it:", ...right.map(({ line, draws }) => `- ${line} draws ${draws}`)] : ["Take the task's ref from visor_chief_tasks."];
    return [`${text} is wrong. ${why}`, ...lines].join("\n");
  });
  return [
    ...each,
    "Your reply is on the user's screen already. When the card they see is the one you meant, write no text at all. Otherwise reply with the right line alone, and repeat nothing else. A question you asked in prose still needs its own card: ask it with visor_chief_ask, and write its ::ask line.",
  ].join("\n\n");
}
