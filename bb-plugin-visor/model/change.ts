// What the user did on the page of a task's change, on any device: the files they read, and the notes they left on its lines.
import { z } from "zod";

/** The side of the change a line is on: a removed line is numbered as the file was, any other as it is. */
export const LineSide = { old: "old", new: "new" } as const;

export const changeLineSchema = z.object({
  side: z.enum([LineSide.old, LineSide.new]),
  line: z.number().int().min(1),
  /** The line's own text. */
  code: z.string(),
});
export type ChangeLine = z.infer<typeof changeLineSchema>;

export const changeNoteSchema = changeLineSchema.extend({
  id: z.string(),
  repo: z.string().min(1),
  path: z.string().min(1),
  /** What the user wrote. */
  text: z.string().trim().min(1),
});
export type ChangeNote = z.infer<typeof changeNoteSchema>;

export const changeStateSchema = z.object({
  /** Each file the user opened, by its repo's name and path, with what its change was then (model/patch.ts, patchMark): a file that changed since is not read. */
  read: z.record(z.string(), z.string()).default({}),
  /** The notes not sent yet, oldest first. */
  notes: z.array(changeNoteSchema).default([]),
});
export type ChangeState = z.infer<typeof changeStateSchema>;

/** A file of a change by the name its marks keep. */
export const changeKey = (file: { repo: string; path: string }): string => `${file.repo}/${file.path}`;
