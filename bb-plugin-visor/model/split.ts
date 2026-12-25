// A swarm: one task that several sessions build at once. Its lead's plan holds the split, who builds what, and each session under
// it builds one part, on a branch where the parts meet.
import { z } from "zod";
import { line, repoName } from "./line.js";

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
    repo: repoName.nullable().default(null).describe("The repo the part changes, by its bb project's name or its folder's; null for the task's own. The plugin links another repo to the task by itself."),
    owns: z.array(ownedPath).min(1).describe("The files and folders the part changes, from that repo's root."),
    needs: z
      .array(z.object({ part: line, step: line.describe("The title of the other part's step whose commits this part needs, word for word as that part's plan must name it.") }).strict())
      .default([]),
    // Optional, never defaulted: a stored split that does not use it reads the same on a plugin that does not know it.
    wholeRuns: z.boolean().optional().describe("true only on a part whose own work is the gallery or a whole suite: it can then run that in full until it passes once. Every other part runs only what its change reaches, and the lead runs the whole once, at the swarm's end."),
  })
  .strict();
export type SplitPart = z.infer<typeof splitPartSchema>;

/** A swarm, on its lead's task: one task that several sessions build at once, each a part of its split. */
export const swarmSchema = z.object({
  /** The branch where the parts meet, on this laptop alone. */
  branch: z.string().min(1),
  /** The split in force, from the lead's last approved plan; empty until the first one is approved. */
  split: z.array(splitPartSchema),
  /** The thread each started part last ran on, by the part's name. */
  threads: z.record(z.string(), z.string()),
  /** When its first part started; null before, and on a swarm started before it was kept. */
  startedAt: z.number().nullable().default(null),
  /** The parts whose accepted work the branch holds, by name: what the lead still waits on is the rest of the split. */
  landed: z.array(z.string()).default([]),
  /** Whether a proposed split changed a repo of a work folder: the swarm's decisions are then the user's, whatever folder its lead is in. */
  work: z.boolean().default(false),
  /** Each whole test run that failed at the swarm's end, first to last, which the report tells: its repo, the last line it printed and when. */
  failedRuns: z.array(z.object({ repo: z.string(), line: z.string(), at: z.number() })).default([]),
});
export type Swarm = z.infer<typeof swarmSchema>;
/** What a stored swarm that cannot be read stands as: its lead reports and lands nothing (read/split.ts#leadRefusal). */
export const UNREAD_SWARM: Swarm = { branch: "visor-unread-swarm", split: [], threads: {}, startedAt: null, landed: [], work: false, failedRuns: [] };

/** How many parts of one swarm are open at once: five, as each part needs the lead's eye and a slot of the machine. */
export const SWARM_PARTS_MAX = 5;

/** The part of a swarm a session builds: it lands on the swarm's branch, never on main. */
export const partSchema = z.object({
  /** The thread of the swarm's lead. */
  lead: z.string().min(1),
  /** The swarm's branch, which the part's worktree is cut from and lands on. */
  branch: z.string().min(1),
  /** The part's name in the split. */
  name: z.string().min(1),
  /** What it builds, as the split in force says it; null on a part started before the record kept it. */
  builds: z.string().nullable().default(null),
  /** The repo it changes; null for the lead's own. */
  repo: repoName.nullable(),
  /** The files and folders the split gives the part, from the repo's root. */
  owns: z.array(z.string().min(1)),
  /** The titles of the part's steps that other parts wait on: its plan names each word for word. */
  gives: z.array(z.string().min(1)),
  /** Each part whose commits this one takes, with its thread, null while that part has not started: this one reports only once each landed. */
  needs: z.array(z.object({ part: z.string().min(1), thread: z.string().min(1).nullable() })),
  /** Whether the split lets it run the gallery or a suite in full until it passes once, as its own work: bin/ui-gallery asks for it (bb visor part). */
  wholeRuns: z.boolean().default(false),
});
export type Part = z.infer<typeof partSchema>;
/** What a stored part that cannot be read stands as: its branch does not exist, so its landing stops, never on main. */
export const UNREAD_PART: Part = { lead: "unread", branch: "visor-unread-part", name: "unread", builds: null, repo: null, owns: [], gives: [], needs: [], wholeRuns: false };
/** The branch a task lands on, on a project that lands on main. */
export const landsOn = (task: { part: Part | null }): string => task.part?.branch ?? "main";
