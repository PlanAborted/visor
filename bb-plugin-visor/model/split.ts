// A group's split: who builds what when several tasks build one thing on a branch of its own (domains/chief/tools/group.ts).
import { z } from "zod";
import { line } from "./line.js";

/** A file or folder of the repo, by its path from the root, with no trailing slash. */
const ownedPath = z
  .string()
  .trim()
  .transform((path) => path.replace(/\/+$/, ""))
  .refine((path) => path !== "" && !path.startsWith("/") && !path.split("/").some((part) => part === "" || part === "." || part === ".."), "owns holds paths from the repo's root, with no leading slash and no . or .. in them.");

/** One part of a split: what it builds, the files and folders it alone changes, and the steps of other parts it needs first. */
export const splitPartSchema = z
  .object({
    name: line.describe("The part's name in a few words, by which part and needs name it."),
    builds: line.describe("What the part builds, in one sentence."),
    owns: z.array(ownedPath).min(1).describe("The files and folders the part changes, from the repo's root."),
    needs: z
      .array(z.object({ part: line, step: line.describe("The title of the other part's step whose commits this part needs, word for word as that part's plan must name it.") }).strict())
      .default([]),
  })
  .strict();
export type SplitPart = z.infer<typeof splitPartSchema>;

/** A group as the plugin keeps it, by its project and branch: its split, and the thread each part, and its last task, started on. */
export const groupRecordSchema = z.object({
  parts: z.array(splitPartSchema),
  /** The thread each started part last ran on, by the part's name. */
  threads: z.record(z.string(), z.string()),
  /** The thread of the group's last task; null until it starts. */
  last: z.string().nullable(),
});
export type GroupRecord = z.infer<typeof groupRecordSchema>;
