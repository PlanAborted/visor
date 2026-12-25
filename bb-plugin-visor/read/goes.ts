// The command of a Go the user pressed, while it runs in the thread's bb terminal: which one runs, and whether its
// terminal waits on the user's input (a password, a yes). The record holds both, so every surface and the plugin's own
// acts read the same.
import type { Decision, Task } from "../model/index.js";

/** The last Go the user pressed whose command still runs: the plugin has recorded no end for it. */
export function runningGo(task: Pick<Task, "decisions"> | null | undefined): (Decision & { terminal: string; answeredAt: number }) | null {
  const running = (task?.decisions ?? []).filter((each): each is Decision & { terminal: string; answeredAt: number } => each.terminal !== null && each.answeredAt !== null && each.goEnd === null);
  // One that asks the user something comes before one that only runs.
  return running.sort((a, b) => Number(b.goAsks !== null) - Number(a.goAsks !== null) || b.answeredAt - a.answeredAt)[0] ?? null;
}

/** The terminal of the running Go. */
export const runningGoTerminal = (task: Pick<Task, "decisions"> | null | undefined): string | null => runningGo(task)?.terminal ?? null;

/** What a terminal's codes for colour, the cursor and the title look like: no word of the command's. ESC starts each, BEL ends a title. */
const [ESC, BEL] = ["\\u001b", "\\u0007"];
const TERMINAL_CODES = new RegExp(`${ESC}\\][^${BEL}${ESC}]*(?:${BEL}|${ESC}\\\\)|${ESC}\\[[0-9;?]*[ -/]*[@-~]|${ESC}[@-_]`, "g");
/** The line the terminal's cursor stands on: what was printed after the last line end. */
export function openLine(printed: string): string {
  const line = printed.replace(TERMINAL_CODES, "").split("\n").at(-1)!;
  // A progress line draws itself again from its start.
  return line.split("\r").filter((part) => part.trim() !== "").at(-1)?.trim() ?? "";
}

/** How a command asks for input: a secret, a yes or no, a question, a key press. */
const ASKS_FOR_INPUT = [
  /\b(password|passphrase|passcode|pin|otp|verification code|one-time code|username)\b[^\n]*:$/i,
  /[[(]\s*y(es)?\s*\/\s*n(o)?\b[^\])]*[\])]\s*[:?]?$/i,
  /\?$/,
  /\b(press|hit)\s+(enter|return|any key)\b/i,
  /^(please )?(enter|type)\b[^\n]*:$/i,
];
/** The most characters of a prompt the record keeps: its row and its sheet show one line. */
const PROMPT_MAX = 120;

/**
 * What a command waits for the user to type, or null. A prompt leaves the cursor on its own line: the caller asks only
 * once the terminal printed nothing more, so a line half printed is no prompt.
 */
export function promptOf(printed: string): string | null {
  const line = openLine(printed);
  return ASKS_FOR_INPUT.some((asks) => asks.test(line)) ? line.slice(-PROMPT_MAX) : null;
}
