import { z } from "zod";

// The one-line field: everything addressed to the user is one line per field, so a pane reads it as a line. Its
// length is the session's to keep short, by the tool's guidance: a field of any length is taken whole, except where
// a tool measures its own (visor_begin refuses a task name its sidebar row cannot hold).
export const line = z
  .string()
  .trim()
  .min(1)
  .refine((text) => !/[\n\r]/.test(text), "One line: no line breaks.");
/** A number and its noun, made plural past one: "1 file", "3 files". */
export const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
export const repoName = z.string().trim().min(1).max(60);
/** The most done-when lines an agreed intent holds, and so the highest line a step or a rule case can serve. */
export const MAX_DONE_LINES = 4;
