// The last line a running command printed to its output file, as a pane shows it: a landing's and a report's check.
import { open } from "node:fs/promises";

/**
 * How much of a running command's output its last line is read from: 4 KiB holds the last lines of a test runner's
 * output, and is read every 5 seconds. A line keeps 200 characters at most, more than a pane's line shows: the task
 * record keeps no long line of output.
 */
const TAIL_BYTES = 4096;
const LINE_MAX = 200;
/** A terminal's colour and cursor codes, which a line shown in a pane leaves out. */
// oxlint-disable-next-line no-control-regex -- the escape character is what starts each code
export const TERMINAL_CODES = /\x1b\[[0-9;?]*[A-Za-z]/g;

/** What a command printed as a terminal shows it: each line after its last carriage return, with no codes and no trailing blanks. */
export const asShown = (text: string) =>
  text
    .replace(TERMINAL_CODES, "")
    .split("\n")
    .map((line) => line.split("\r").at(-1)!.trimEnd())
    .join("\n");

/**
 * The last `count` lines a command printed, as a terminal shows them: each after its last carriage return, with no codes,
 * no blank line and only those `keeps` holds, each cut to 200 characters. Indents stay: they show a test runner's nesting.
 */
export function lastLines(text: string, count: number, keeps: (line: string) => boolean = () => true): string[] {
  const lines = asShown(text).split("\n");
  return lines.filter((line) => line.trim() !== "" && keeps(line.trim())).slice(-count).map((line) => line.slice(0, LINE_MAX));
}

/** The last `count` lines a running command printed, read from the end of its output file; none while the file is missing. */
export async function lastLinesOf(outFile: string, count: number, keeps: (line: string) => boolean = () => true): Promise<string[]> {
  const file = await open(outFile, "r").catch(() => null);
  if (!file) return [];
  try {
    const { size } = await file.stat();
    const length = Math.min(size, TAIL_BYTES);
    const { buffer } = await file.read(Buffer.alloc(length), 0, length, size - length);
    return lastLines(buffer.toString("utf8"), count, keeps);
  } finally {
    await file.close();
  }
}

/** The last line a running command printed, trimmed. Null while the file is missing or holds no such line. */
export async function lastLineOf(outFile: string, keeps: (line: string) => boolean = () => true): Promise<string | null> {
  return (await lastLinesOf(outFile, 1, keeps))[0]?.trim() ?? null;
}
