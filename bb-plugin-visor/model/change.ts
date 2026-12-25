// What the user did on the page of a task's change, on any device: the files they read.
import { z } from "zod";

export const changeStateSchema = z.object({
  /** Each file the user opened, by its repo's name and path, with what its change was then (read/patch.ts, patchMark): a file that changed since is not read. */
  read: z.record(z.string(), z.string()).default({}),
});
export type ChangeState = z.infer<typeof changeStateSchema>;

/** A file of a change by the name its marks keep. */
export const changeKey = (file: { repo: string; path: string }): string => `${file.repo}/${file.path}`;
