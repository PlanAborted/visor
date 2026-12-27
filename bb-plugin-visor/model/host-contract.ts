import { defineRpcContract, type BbPluginApi } from "@get-bb/plugin-sdk";
import type { ExperimentalHostRpcHandlers } from "@get-bb/plugin-sdk/host";
import { z } from "zod";

/** An absolute folder written as path.resolve writes it: no . or .. part, no doubled or trailing slash, not the root. */
export const isNormalFolder = (path: string): boolean => /^(\/[^/]+)+$/.test(path) && !/\/\.\.?(\/|$)/.test(path);
import { landWaitSchema } from "./built.js";
import { storeNeedSchema } from "./decisions.js";
import { prioritySchema } from "./rank.js";
import { correctionSchema, reviewerSchema } from "./drafts.js";
import { differsSchema, seenTextSchema, leftSchema, pullSchema, pullThreadSchema, WaitsOn } from "./repos.js";
import { peerPullSchema, reviewEventSchema } from "./reviews.js";
import { slackLinkSchema, slackMessageSchema, slackPersonSchema, slackPostSchema } from "./slack.js";
import { sleepSpanSchema } from "./sleep.js";
import { checkItemSchema, ticketAttachmentSchema, ticketCommentSchema, trackerSchema } from "./tickets.js";
import { SHOW_FOLDER, SHOW_WAIT_SLICE_MS, showFolderSchema, showResultSchema } from "./show.js";

/** The most paths one call reads or watches: a contextFiles setting and a session's instruction files name a few dozen at most. */
const MAX_PATHS = 40;
/** The shortest timeout a host command takes: a second, as a check or a land command never finishes in less. */
const MIN_TIMEOUT_MS = 1000;

/** A show's folder, as an absolute path with no `..` that ends in /show/<showId>: the only folder a show call writes or deletes. */
const showFolderPath = z
  .string()
  .regex(/^\//)
  .regex(SHOW_FOLDER, "A show's folder ends in /show/<showId>.")
  .refine((path) => !path.split("/").includes(".."), "A show's folder path holds no `..`.");

/** States of a check job. */
export const CheckJobState = { running: "running", ended: "ended", lost: "lost" } as const;
/** How long one checkWait host call waits on a check job: far under bb's 300 s cut of a host call. */
export const CHECK_WAIT_SLICE_MS = 60_000;
/** How much longer than its wait a host call on a check job may take: the reads around the wait. */
export const CHECK_HOST_MARGIN_MS = 60_000;
/**
 * What mainCheck prepared: nothing for a known commit, one that conflicts with main, or a main checkout behind its
 * upstream that cannot fast-forward, else a scratch worktree to check.
 */
export const MainScratchState = { known: "known", conflict: "conflict", behind: "behind", ready: "ready" } as const;

/** A check job as the host reads it: its last line while it runs, its exit and the end of its output once it ended; exit null when it was stopped or lost. */
const checkJobSchema = z.object({
  state: z.enum([CheckJobState.running, CheckJobState.ended, CheckJobState.lost]),
  exit: z.number().int().nullable(),
  output: z.string(),
  /** The last line it printed while it runs, else null. */
  line: z.string().nullable().default(null),
});

/** The env name a crunch project's own scripts (its commit gate, its land command) read to skip their heavy checks. */
export const CRUNCH_ENV = "BB_CRUNCH";
/** The branch a swarm's part counts its change from, given to its check: a check with none counts from main. */
export const CHECK_BASE_ENV = "BB_CHECK_BASE";
/** Set to 1 for the check of a whole swarm, at its lead's report: visor's own check then asks for a gallery run of every surface. */
export const CHECK_SWARM_ENV = "BB_CHECK_SWARM";
/** The full id of the commit the whole check passed on, given to a land command that runs that same check: it skips it while the head is still that commit. */
export const CHECKED_HEAD_ENV = "BB_CHECKED_HEAD";

/** One repo of a task's landing: its worktree, its main checkout, and how it lands. */
const landRepoSchema = z.object({
  name: z.string().min(1),
  worktree: z.string().min(1),
  checkout: z.string().min(1),
  /** The check to run, or null when the project names none. */
  check: z.string().min(1).nullable(),
  /** The commit the check already passed on, at hand-over. */
  checked: z.string().nullable(),
  /** The branch it lands on, for a linked repo; null for the thread's own, which lands on its remote's default. */
  base: z.string().min(1).nullable(),
  /** True for a part of a swarm: its base is the swarm's branch, which no checkout holds, so the landing moves the branch alone. */
  part: z.boolean().default(false),
  /** The project's own land command, run in the worktree instead of the rebase, check and fast-forward; null for the plugin's. */
  land: z.string().min(1).nullable(),
  /** True in crunch mode: its land command runs with BB_CRUNCH=1, to skip its own recheck. */
  crunch: z.boolean(),
  /** The squash title its land command reads from git config branch.<branch>.landTitle, or null when its project asks for none. */
  title: z.string().min(1).nullable().default(null),
  /** The title the plugin makes the branch one commit under before it lands, or null when it lands the branch's own commits. */
  squash: z.string().min(1).nullable().default(null),
  /** How long its check or its land command may run. */
  timeoutMs: z.number().int().min(MIN_TIMEOUT_MS),
});

// ── Calls ────────────────────────────────────────────────────────────────

export const changesSchema = z.object({
  branch: z.string(),
  files: z.array(z.object({ path: z.string(), patch: z.string() })),
  /** The same changes on the repo's host (a GitHub commit or compare page), null when the host holds none of them. */
  link: z.string().nullable().default(null),
});
/** One file whole, before and after a change. */
export const fileSidesSchema = z.object({ was: z.string(), now: z.string() });
export type RepoChanges = z.infer<typeof changesSchema>;

/** Where GitHub finds a repo's single pull request template, in its order; the file name in any case. */
export const TEMPLATE_PLACES = [".github", "", "docs"] as const;
export const TEMPLATE_NAME = "pull_request_template.md";

const templateSchema = z.object({ path: z.string(), text: z.string() });

/** A work org of the user's policy file: its writes run as login, known by the org in a command or by its folder. */
export const workAccountSchema = z.object({
  org: z.string().min(1),
  login: z.string().min(1),
  /** The absolute folder its repos live under, or null when only the org in a command names it. */
  folder: z.string().min(1).nullable(),
});
export type WorkAccount = z.infer<typeof workAccountSchema>;

/** One run on a heavy-suite slot: the one that holds it, or one that waits, by the folder it runs in. */
export const slotRunSchema = z.object({
  slot: z.enum(["heavy", "commit", "gallery"]),
  state: z.enum(["holds", "waits"]),
  pid: z.number().int(),
  /** Since when, in epoch seconds: the hold's start, or the wait's. */
  since: z.number().int(),
  rank: z.number().int(),
  folder: z.string(),
  command: z.string(),
  /** The bb thread that started the run, or empty: one started outside bb, or by a heavy-suite from before the field. */
  thread: z.string(),
  /** The lead's thread of the swarm whose own slots it is in, or empty: one in the slots every other task shares. */
  swarm: z.string(),
});
export type SlotRun = z.infer<typeof slotRunSchema>;
export type Template = z.infer<typeof templateSchema>;

const openInput = z.object({
  path: z.string().min(1),
  title: z.string().min(1),
  body: z.string(),
  base: z.string().min(1),
  reviewers: z.array(z.string()).default([]),
  /** The GitHub login the write must run as; empty skips the check. */
  login: z.string(),
  gh: z.string().min(1),
});

/** One wait for the machine's heavy-suite slot: when it started and when it got the slot (epoch ms), and the folder it ran in. */
export const slotWaitSchema = z.object({ start: z.number().int(), got: z.number().int(), folder: z.string() });
export type SlotWait = z.infer<typeof slotWaitSchema>;

export const hostContract = defineRpcContract({
  repoChanges: {
    input: z.object({ path: z.string().min(1), base: z.string().min(1) }).strict(),
    output: changesSchema,
    experimental_retryable: true,
  },
  /**
   * The commit a main checkout's branch held before it took a landed head, from its reflog; null when the reflog has
   * no such entry. The branch is a linked repo's base, else the remote's default, else the one the checkout is on.
   */
  landedBase: {
    input: z.object({ path: z.string().min(1), head: z.string().min(1), branch: z.string().min(1).nullable() }).strict(),
    output: z.object({ base: z.string().nullable() }),
    experimental_retryable: true,
  },
  /** The commit a merged pull request put on its base, as GitHub names it; null when it did not merge. */
  pullMergeCommit: {
    input: z.object({ path: z.string().min(1), gh: z.string().min(1), url: z.string().min(1) }).strict(),
    output: z.object({ commit: z.string().nullable() }),
    experimental_retryable: true,
  },
  /** What a landing changed on main: the diff from its base to its head, read in the main checkout. */
  landedChanges: {
    input: z.object({ path: z.string().min(1), base: z.string().min(1), head: z.string().min(1) }).strict(),
    output: changesSchema,
    experimental_retryable: true,
  },
  /** One changed file whole, as it was and as it is, so a pane can show the lines around a change. head: a landed range's; null for a worktree's own changes. */
  fileSides: {
    input: z.object({ path: z.string().min(1), base: z.string().min(1), head: z.string().min(1).nullable(), was: z.string().min(1), now: z.string().min(1) }).strict(),
    output: fileSidesSchema,
    experimental_retryable: true,
  },
  reviewThreads: {
    /** login: the account the folder posts replies as (the ghLogins setting), whose word is the user's; empty for gh's active account. */
    input: z.object({ path: z.string().min(1), gh: z.string().min(1), login: z.string() }).strict(),
    output: z.object({
      /** The pull request's description as GitHub holds it, with \n line ends. */
      description: z.string(),
      threads: z.array(
        pullThreadSchema.extend({
          // A host on an older plugin reads no reviewer.
          reviewer: reviewerSchema.nullable().default(null),
          body: z.string(),
          // A host on an older plugin reads no reply.
          replies: z.array(z.object({ author: z.string(), body: z.string() })).default([]),
          // A host on an older plugin reads only the conversations that wait on the user.
          waitsOn: pullThreadSchema.shape.waitsOn.default(WaitsOn.user),
        }),
      ),
    }),
    experimental_retryable: true,
  },
  /** Correct passages of the pull request's description, and write nothing when one is not found exactly once. */
  correctDescription: {
    input: z.object({ path: z.string().min(1), login: z.string(), gh: z.string().min(1), corrections: z.array(correctionSchema).min(1) }).strict(),
    output: z.object({}),
  },
  postReplies: {
    input: z
      .object({
        path: z.string().min(1),
        login: z.string(),
        gh: z.string().min(1),
        replies: z.array(z.object({ thread: z.string().min(1), body: z.string().min(1), resolve: z.boolean().default(false) })),
      })
      .strict(),
    output: z.object({ posted: z.number().int(), resolved: z.number().int().default(0) }),
  },
  /** Who merged or closed a pull request, and when, as GitHub records it. */
  pullFacts: {
    input: z.object({ path: z.string().min(1), gh: z.string().min(1) }).strict(),
    output: z.object({ facts: z.string() }),
    experimental_retryable: true,
  },
  /**
   * A ticket's summary, status, link, and description as plain text, and the tickets it links to:
   * each in both directions, named from this ticket's side ("blocks", "is blocked by"), and its parent.
   * urls are the web addresses its description links to. A Trello card has no links, and no urls.
   * comments are every comment, oldest first, as plain text. attachments are every file or link added to it:
   * file is the path of the laptop's copy of an uploaded file, made only when copyFiles asks for it, and null for a link.
   */
  ticketRead: {
    input: z.object({ key: z.string().min(1), tracker: trackerSchema, copyFiles: z.boolean().default(false) }).strict(),
    output: z.object({
      summary: z.string(),
      status: z.string(),
      url: z.string().nullable(),
      text: z.string(),
      urls: z.array(z.string()),
      links: z.array(z.object({ key: z.string().min(1), summary: z.string(), relation: z.string().min(1) })),
      comments: z.array(ticketCommentSchema).default([]),
      attachments: z.array(ticketAttachmentSchema).default([]),
    }),
    experimental_retryable: true,
  },
  /**
   * Make a ticket the user's and in progress: assign it to the tracker's signed-in
   * account and move it forward to the in-progress status its own transitions or
   * lists name, then read both back. A ticket someone else holds is left as it is.
   */
  ticketTake: {
    input: z.object({ key: z.string().min(1), tracker: trackerSchema }).strict(),
    output: z.object({ taken: z.boolean(), note: z.string() }),
  },
  /**
   * Move a Trello card forward to the list its tracker names done, then read it back. A card already at or past
   * that list, in the board's order, stays. A tracker that names no done list, or a name the board lacks, fails
   * with why.
   */
  ticketDone: {
    input: z.object({ key: z.string().min(1), tracker: trackerSchema }).strict(),
    output: z.object({ moved: z.boolean(), note: z.string() }),
  },
  /**
   * Create a card on a Trello tracker's board, in the open list named list (any case) or else its first,
   * with the description desc when given, then name it
   * `[<prefix>-<idShort>] <title>`, as its number is known only once it exists, and read
   * the name back. The key is `<prefix>-<idShort>`.
   */
  ticketCreate: {
    input: z.object({ title: z.string().min(1), tracker: trackerSchema, list: z.string().min(1).optional(), desc: z.string().min(1).optional() }).strict(),
    output: z.object({ key: z.string().min(1), url: z.string().nullable() }),
  },
  /**
   * Write a Trello card's description, only when the card holds none or holds last, the text the plugin wrote
   * before, then read it back. A description someone else wrote stays: written is false, and text is what the card holds.
   */
  ticketDescribe: {
    input: z.object({ key: z.string().min(1), tracker: trackerSchema, text: z.string().min(1), last: z.string().nullable() }).strict(),
    output: z.object({ written: z.boolean(), text: z.string() }),
  },
  /**
   * Make the Steps checklist on a Trello card hold items, in order, then read it back. checklist is the id the
   * plugin recorded for it; when the card no longer holds that checklist, or none was recorded, a new Steps is
   * created, as a checklist of the same name may be one someone wrote by hand. Answers the checklist's id, and
   * problem: why the items were not written once the checklist existed, or null.
   */
  ticketChecklist: {
    input: z.object({ key: z.string().min(1), tracker: trackerSchema, checklist: z.string().min(1).nullable(), items: z.array(checkItemSchema) }).strict(),
    output: z.object({ checklist: z.string().min(1), items: z.array(checkItemSchema), problem: z.string().nullable() }),
  },
  ticketMove: {
    input: z.object({ key: z.string().min(1), status: z.string().min(1), acli: z.string().min(1) }).strict(),
    output: z.object({ moved: z.boolean() }),
  },
  ticketComment: {
    input: z.object({ key: z.string().min(1), body: z.string().min(1), tracker: trackerSchema }).strict(),
    output: z.object({ posted: z.boolean() }),
  },
  /** Each wait for the machine's heavy-suite slot that ended since a time (epoch ms): when it started, when it got the slot, and its folder. */
  slotWaits: {
    input: z.object({ since: z.number().int() }).strict(),
    output: z.object({ waits: z.array(slotWaitSchema) }),
    experimental_retryable: true,
  },
  /**
   * The tokens these sessions of Claude Code used together, their subagents' included, each reply counted once. Null when
   * a session has no transcript here, as a part of a use is never given as the whole, and when no reply can be read.
   */
  tokensOf: {
    input: z.object({ sessions: z.array(z.string().min(1)) }).strict(),
    output: z.object({ tokens: z.number().nullable() }),
    experimental_retryable: true,
  },
  /** Of the absolute paths given, those that are not a non-empty file on the machine, or, with folders, a non-empty folder. */
  unseenFiles: {
    input: z.object({ paths: z.array(z.string().min(1)).max(MAX_PATHS), folders: z.boolean().default(false) }).strict(),
    output: z.object({ missing: z.array(z.string()) }),
    experimental_retryable: true,
  },
  missingFiles: {
    input: z.object({ root: z.string().min(1), files: z.array(z.string()) }).strict(),
    output: z.object({ missing: z.array(z.string()) }),
    experimental_retryable: true,
  },
  linkRepo: {
    input: z
      .object({
        /** The repo's main checkout. */
        source: z.string().min(1),
        /** The thread's own worktree, whose settings gain the new folder. */
        primary: z.string().min(1),
        branch: z.string().min(1),
        threadId: z.string().min(1),
      })
      .strict(),
    output: z.object({ name: z.string(), path: z.string(), base: z.string(), copied: z.array(z.string()) }),
  },
  unlinkRepo: {
    input: z.object({ source: z.string().min(1), path: z.string().min(1) }).strict(),
    output: z.object({ removed: z.boolean(), reason: z.string().nullable() }),
  },
  /**
   * Delete the REBASE_HEAD that git leaves in a worktree after a rebase that stopped on a conflict is continued,
   * when no rebase is in progress: bb's teardown reads it as a Git operation in progress and refuses the worktree.
   */
  clearStrayRebase: {
    input: z.object({ path: z.string().min(1) }).strict(),
    output: z.object({ cleared: z.boolean() }),
  },
  /** Write each task's worktree folder, its rank, its thread and its swarm's lead (empty outside a swarm) where heavy-suite reads them (bin/heavy-suite), whole or not at all. */
  writeRanks: {
    input: z.object({ entries: z.array(z.object({ folder: z.string().min(1), rank: z.number().int().min(1), level: prioritySchema, thread: z.string().min(1), swarm: z.string() })) }).strict(),
    output: z.object({ written: z.number().int() }),
  },
  /**
   * Stop a heavy-suite run that holds its slot, for an urgent waiter: SIGUSR1 to its pid, only while that pid is still a
   * heavy-suite (SIGUSR1 to a node process starts its inspector). The run queues again and runs after the urgent one.
   */
  slotYield: {
    input: z.object({ pid: z.number().int().min(1) }).strict(),
    output: z.object({ sent: z.boolean() }),
  },
  /** Each heavy-suite slot's holder, then its waiters in the order they take it, as heavy-suite --queue prints them. */
  slotQueue: {
    input: z.object({ heavySuite: z.string().min(1) }).strict(),
    output: z.object({ runs: z.array(slotRunSchema) }),
  },
  /**
   * Prepare a project's main check: a scratch worktree the host adds beside the main checkout, never the checkout
   * itself, on main's head, or a task worktree's last commit merged onto it. The check runs there as a check job
   * (checkStart), and mainCheckDone removes it. A commit equal to known, or one that conflicts with main, adds none.
   * A read of main alone first fetches main's upstream and fast-forwards a clean checkout on main to it; a checkout
   * that cannot follow is behind, and adds none.
   */
  mainCheck: {
    input: z
      .object({
        checkout: z.string().min(1),
        /** The branch the repo lands on, as the task names it, or null for the checkout's default. */
        base: z.string().nullable(),
        /** The task worktree whose last commit is checked, merged onto main's head, or null for main's head alone. */
        worktree: z.string().min(1).nullable(),
        known: z.string().nullable(),
      })
      .strict(),
    output: z.discriminatedUnion("state", [
      z.object({ state: z.literal(MainScratchState.known), commit: z.string() }),
      z.object({ state: z.literal(MainScratchState.conflict), commit: z.string() }),
      /** The main checkout's own head, which cannot fast-forward to its upstream's, and why. */
      z.object({ state: z.literal(MainScratchState.behind), commit: z.string(), why: z.string() }),
      z.object({ state: z.literal(MainScratchState.ready), commit: z.string(), scratch: z.string().min(1) }),
    ]),
  },
  /**
   * How many commits origin's default branch holds that the checkout's own branch of that name lacks, read after a
   * fetch of origin. A fetch that fails throws.
   */
  originAhead: {
    input: z.object({ checkout: z.string().min(1) }).strict(),
    output: z.object({ base: z.string(), ahead: z.number().int().min(0) }),
  },
  /** Cut a swarm's branch from the commit its lead's worktree is on, unless the repo holds the branch already. */
  swarmBranch: {
    input: z.object({ worktree: z.string().min(1), branch: z.string().min(1) }).strict(),
    output: z.object({ created: z.boolean() }),
  },
  /** Delete a swarm's branch from a repo, merged or not, and answer the commit it was on: null where the repo has no such branch. */
  dropSwarmBranch: {
    input: z.object({ checkout: z.string().min(1), branch: z.string().min(1) }).strict(),
    output: z.object({ commit: z.string().nullable() }),
  },
  /** Each file a worktree's commits change since they left a branch, from the repo's root; a rename names both paths. */
  changedSince: {
    input: z.object({ worktree: z.string().min(1), branch: z.string().min(1) }).strict(),
    output: z.object({ files: z.array(z.string()) }),
  },
  /** How many commits of a branch a worktree never held, at any time: a rebase after it took the branch counts as held. None where the repo has no such branch. */
  neverHeld: {
    input: z.object({ worktree: z.string().min(1), branch: z.string().min(1) }).strict(),
    output: z.object({ commits: z.number().int() }),
  },
  /** Remove a main check's scratch worktree once its job ended. */
  mainCheckDone: {
    input: z.object({ checkout: z.string().min(1), scratch: z.string().min(1) }).strict(),
    output: z.object({}),
  },
  /**
   * Start a project's check on a worktree's last commit, as a job that outlives the host worker, and answer at once.
   * One job runs per worktree: a start on the commit it runs finds it running, a start on another commit stops it first,
   * and a commit whose check passed answers its end without a new run. With files not committed it starts nothing.
   */
  checkStart: {
    input: z.object({ path: z.string().min(1), command: z.string().min(1), timeoutMs: z.number().int().min(MIN_TIMEOUT_MS), base: z.string().min(1).nullable().default(null), swarm: z.boolean().default(false) }).strict(),
    output: z.object({ commit: z.string(), files: z.number().int(), job: checkJobSchema }),
  },
  /** A worktree's check job on a commit, once it ends within waitMs, else running; lost when it ended with no exit. */
  checkWait: {
    input: z.object({ path: z.string().min(1), commit: z.string().min(1), waitMs: z.number().int().min(0) }).strict(),
    output: checkJobSchema,
  },
  /**
   * Start landing a task's branches on main, as a job of the host worker, and
   * answer at once: landWait reads its end. The job rebases each worktree on
   * its main, runs its check when the commit is not the one already checked,
   * then fast-forwards every main checkout. Nothing lands unless every repo is
   * ready. A repo that names its own land command runs it instead, after the
   * others are ready. A job of that name the host still holds is left as it is.
   */
  land: {
    input: z
      .object({
        /** The plugin's name for this try of the task's landing, never used for another. */
        job: z.string().min(1),
        repos: z.array(landRepoSchema).min(1),
      })
      .strict(),
    output: z.object({ state: z.literal("started") }),
  },
  /**
   * The end of a landing job, once it ends within waitMs, else queued while a job before it on one of its
   * checkouts runs, else running. Each answer from the host that holds the job carries its progress: its stages,
   * each one it entered with when, the job it waits behind, and its running command's last line.
   * With no job (the host worker restarted), the repos tell: a check or land
   * command still alive is running, every base holding its worktree's head is
   * landed, and anything else is lost.
   */
  landWait: {
    input: z
      .object({
        job: z.string().min(1),
        repos: z.array(landRepoSchema.pick({ name: true, worktree: true, checkout: true, base: true })).min(1),
        waitMs: z.number().int().min(0),
      })
      .strict(),
    output: landWaitSchema,
  },
  /** End the commands a landing runs in each repo, with every process they started: the job then ends stopped. */
  landStop: {
    input: z.object({ repos: z.array(landRepoSchema.pick({ name: true, worktree: true, checkout: true, base: true })).min(1) }).strict(),
    output: z.object({ stopped: z.number().int() }),
  },
  /** What a worktree still holds: files not committed, and commits whose change its base branch lacks, local or remote. */
  workLeft: {
    input: z.object({ path: z.string().min(1), base: z.string().min(1) }).strict(),
    output: leftSchema.pick({ branch: true, base: true, files: true, commits: true }),
    experimental_retryable: true,
  },
  /** The files of a repo's base branch that hold a name, in any case, by their path from the repo's root. */
  namesIn: {
    input: z.object({ path: z.string().min(1), base: z.string().min(1), name: z.string().min(1) }).strict(),
    output: z.object({ files: z.array(z.string()) }),
    experimental_retryable: true,
  },
  /**
   * A new repo at an absolute folder that holds no file and lies in no repo: main with one empty commit,
   * and origin when one is given. Refused, with the reason, for a folder with files or inside a repo.
   */
  createRepo: {
    input: z.object({ path: z.string().refine(isNormalFolder, "an absolute folder, with no . or .. and no trailing slash"), origin: z.string().min(1).nullable() }).strict(),
    output: z.object({ path: z.string() }),
  },
  /** The address of a repo's origin remote, or null when it has none. */
  remoteOf: {
    input: z.object({ path: z.string().min(1) }).strict(),
    output: z.object({ origin: z.string().nullable() }),
    experimental_retryable: true,
  },
  /**
   * Add a folder's entry to the projects of a settings profile (a laptop's local.json), its folder written under
   * {{HOME}} when it lies in the home folder. A profile with no file starts as an empty one; an entry the profile holds
   * for the folder already stays as it is.
   */
  addProfileProject: {
    input: z.object({ profile: z.string().min(1), folder: z.string().min(1), entry: z.record(z.string(), z.unknown()) }).strict(),
    output: z.object({ added: z.boolean() }),
  },
  repoRoot: {
    input: z.object({ path: z.string().min(1) }).strict(),
    output: z.object({ root: z.string(), checkout: z.string(), name: z.string(), branch: z.string() }),
    experimental_retryable: true,
  },
  /** The repo's pull request template, where GitHub finds it; null when it has none. */
  pullTemplate: {
    input: z.object({ path: z.string().min(1) }).strict(),
    output: templateSchema.nullable(),
    experimental_retryable: true,
  },
  openPull: {
    input: openInput.strict(),
    /** The pull request opened, or the user's own one already open on the branch (adopted), and how it differs from the draft; differs is null when it matches. */
    output: z.object({ url: z.string(), number: z.number().int(), adopted: z.boolean(), differs: differsSchema.nullable() }),
  },
  pullStatus: {
    /**
     * login: as reviewThreads takes it. draft: the draft to compare the pull request with, and gh's answer when asking
     * its reviewers failed; null when the task records no difference to read again.
     */
    input: z
      .object({
        path: z.string().min(1),
        gh: z.string().min(1),
        login: z.string(),
        draft: z.object({ title: z.string(), body: z.string(), reviewers: z.array(z.string()), refused: z.string().nullable() }).nullable(),
      })
      .strict(),
    /** differs is how the pull request differs from the draft given: null when it matches, and when no draft was given. */
    output: pullSchema.omit({ repo: true, readAt: true, outside: true, draftVersion: true }).nullable(),
    experimental_retryable: true,
  },
  /** Read text files of the machine, for the context the plugin hands to sessions. A file that cannot be read comes back null. */
  readFiles: {
    input: z.object({ paths: z.array(z.string().min(1)).max(MAX_PATHS) }).strict(),
    output: z.object({ files: z.array(z.object({ path: z.string(), text: z.string().nullable() })) }),
    experimental_retryable: true,
  },
  /**
   * Watch these files, in place of any watched before: a change of one sends the contextChanged signal. Each file's
   * folder is watched at its top level only. A folder that does not exist is not watched, and is named.
   */
  watchContext: {
    input: z.object({ paths: z.array(z.string().min(1)).max(MAX_PATHS) }).strict(),
    output: z.object({ unwatched: z.array(z.string()) }),
  },
  /** The records of decision in each folder's docs/adr/, by their file and their first heading. A folder with no docs/adr/ has none. */
  records: {
    input: z.object({ folders: z.array(z.string().min(1)).max(10) }).strict(),
    output: z.object({
      folders: z.array(z.object({ folder: z.string(), records: z.array(z.object({ path: z.string(), title: z.string() })) })),
    }),
    experimental_retryable: true,
  },
  peerRequests: {
    input: z.object({ gh: z.string().min(1), cwd: z.string(), login: z.string().default("") }).strict(),
    output: z.object({
      pulls: z.array(peerPullSchema),
    }),
    experimental_retryable: true,
  },
  /**
   * One pull request the user named, by its link, or by its number in the repo of cwd: whether it is open,
   * and whether the login's own account opened it.
   */
  peerPull: {
    input: z.object({ gh: z.string().min(1), cwd: z.string(), login: z.string(), pull: z.string().min(1) }).strict(),
    output: peerPullSchema.extend({ open: z.boolean(), mine: z.boolean() }),
    experimental_retryable: true,
  },
  peerRead: {
    input: z.object({ gh: z.string().min(1), cwd: z.string(), url: z.string().min(1) }).strict(),
    output: z.object({
      title: z.string(),
      body: z.string(),
      author: z.string(),
      base: z.string(),
      head: z.string(),
      files: z.array(z.object({ path: z.string(), additions: z.number(), deletions: z.number() })),
      diff: z.string(),
      /** True when the diff was cut to fit. */
      cut: z.boolean(),
    }),
    experimental_retryable: true,
  },
  /**
   * The folder a review session reads: a worktree of the checkout on a local branch named as the pull
   * request's head branch, at its head commit, so bb shows that pull request on the session. When the
   * checkout already has a branch of that name, the worktree is detached and bb shows none.
   */
  peerCheckout: {
    input: z.object({ gh: z.string().min(1), cwd: z.string(), url: z.string().min(1), source: z.string().min(1), id: z.string().min(1) }).strict(),
    output: z.object({ path: z.string(), branch: z.string().nullable(), copied: z.array(z.string()) }),
  },
  /**
   * Give a review's worktree back, never forced, and the branch peerCheckout made for it when the branch
   * still sits at the commit it was made at. Any folder peerCheckout did not make stays.
   */
  dropPeerCheckout: {
    input: z.object({ path: z.string().min(1) }).strict(),
    output: z.object({ removed: z.boolean(), reason: z.string().nullable() }),
  },
  peerSubmit: {
    input: z
      .object({
        gh: z.string().min(1),
        cwd: z.string(),
        login: z.string(),
        url: z.string().min(1),
        event: reviewEventSchema,
        body: z.string(),
        comments: z.array(z.object({ path: z.string(), line: z.number().int(), body: z.string() })),
      })
      .strict(),
    output: z.object({ url: z.string() }),
  },
  /** Push the worktree's branch to its pull request, with a lease on the head the worktree last saw; seen tells whether GitHub showed the pushed head before the push returned. */
  pushPull: {
    input: z.object({ path: z.string().min(1), gh: z.string().min(1) }).strict(),
    output: z.object({ pushed: z.string(), seen: z.boolean() }),
  },
  /** Write the draft's title and body on the pull request and ask the draft's reviewers it lacks; answers how it still differs, null once it matches. */
  updatePull: {
    input: z
      .object({ path: z.string().min(1), url: z.string().min(1), title: z.string().min(1), body: z.string(), reviewers: z.array(z.string()), seen: seenTextSchema.nullable(), login: z.string(), gh: z.string().min(1) })
      .strict(),
    output: z.object({ differs: differsSchema.nullable(), unseen: z.literal(true).optional() }),
  },
  /** Squash-merge this pull request at this head: GitHub refuses the merge when its head is another. */
  mergePull: {
    input: z
      .object({ path: z.string().min(1), url: z.string().min(1), head: z.string().min(1), login: z.string(), gh: z.string().min(1) })
      .strict(),
    output: z.object({ merged: z.boolean() }),
  },
  /** A Socket Mode link's URL, the user its token reads as, and that user's groups, from the tokens in the keychain. */
  slackConnect: {
    input: z.object({}).strict(),
    output: slackLinkSchema,
  },
  /** A Slack thread's every message, oldest first, each with its author's Slack name. */
  slackThread: {
    input: z.object({ channel: z.string().min(1), ts: z.string().min(1) }).strict(),
    output: z.array(slackPostSchema),
  },
  /**
   * A conversation's top-level posts before a ts (else up to now), and after one when after is given, oldest first,
   * each with its author's Slack name and its reply count: the newest of them, as many as limit, else as many as the
   * host bounds.
   */
  slackHistory: {
    input: z.object({ channel: z.string().min(1), before: z.string().min(1).optional(), after: z.string().min(1).optional(), limit: z.number().int().positive().optional() }).strict(),
    output: z.array(slackPostSchema),
  },
  /** Post a message as the user: in a thread when thread names its root's ts, else as a new message in the channel. */
  slackPost: {
    input: z.object({ channel: z.string().min(1), thread: z.string().min(1).nullable(), text: z.string().min(1) }).strict(),
    output: z.object({ ts: z.string() }),
  },
  /** Open the user's DM with a person, a write run only after the user's presses, and give back its channel. */
  slackOpen: {
    input: z.object({ user: z.string().regex(/^[UW][A-Z0-9]+$/, "A Slack user id reads like U0123ABCD.") }).strict(),
    output: z.object({ channel: z.string() }),
  },
  /** A colleague a new DM can go to, as Slack names them: refused for a bot, a deleted account or someone outside the workspace. */
  slackPerson: {
    input: z.object({ user: z.string().regex(/^[UW][A-Z0-9]+$/, "A Slack user id reads like U0123ABCD.") }).strict(),
    output: slackPersonSchema,
  },
  /**
   * When the machine last woke from sleep, in epoch ms (0 when it never slept): a call that started before it was cut by
   * the sleep. fullWake is false in a DarkWake, which runs without the display and sleeps again within seconds.
   */
  lastWake: {
    input: z.object({}).strict(),
    output: z.object({ at: z.number().int().min(0), fullWake: z.boolean() }),
  },
  /**
   * The machine's sleeps that ended at or after `since` (epoch ms), oldest first, from its power log. A sleep lasts until
   * the next full wake: the DarkWakes inside it belong to it. The log keeps about a week:
   * of what came before knownFrom it says nothing. It takes about half a minute.
   */
  sleeps: {
    input: z.object({ since: z.number().int() }).strict(),
    output: z.object({ knownFrom: z.number().int(), spans: z.array(sleepSpanSchema) }),
  },
  /** Whether the real-system hook at hook (the tools setting) holds a command for the user's Go, asked as on the session's thread, in its folder. */
  gateHolds: {
    input: z.object({ threadId: z.string().min(1), command: z.string().min(1), folder: z.string().regex(/^\//), hook: z.string().min(1) }).strict(),
    output: z.object({ held: z.boolean() }),
  },
  /** The work accounts of the user's policy file on this machine (~/.claude/bb-policy.json): none with no file. */
  workAccounts: {
    input: z.object({}).strict(),
    output: z.object({ accounts: z.array(workAccountSchema) }),
  },
  /**
   * The real-system hook's class of a command (gate-real-systems.sh --asked), asked as on the thread, in its folder: pass, or
   * asked, press or state with what holds it.
   */
  gateClass: {
    input: z.object({ threadId: z.string().min(1), command: z.string().min(1), folder: z.string().regex(/^\//), hook: z.string().min(1) }).strict(),
    output: z.object({ kind: z.enum(["pass", "asked", "press", "state"]), what: z.string() }),
  },
  /** The password stores a command needs, as the real-system hook reads them from its folder (gate-real-systems.sh --stores). */
  gateStores: {
    input: z.object({ threadId: z.string().min(1), command: z.string().min(1), folder: z.string().regex(/^\//), hook: z.string().min(1) }).strict(),
    output: z.object({ stores: z.array(storeNeedSchema) }),
  },
  /** Run an act the user's typed words asked for, or a read around it, in zsh in its folder: its exit code and what it printed. */
  actRun: {
    input: z.object({ command: z.string().min(1), folder: z.string().regex(/^\//) }).strict(),
    output: z.object({ exitCode: z.number().int(), stdout: z.string(), stderr: z.string() }),
  },
  /**
   * Start show-tell on the Mac: its pill shows, it records into `out` (a folder of the thread's storage), and on
   * Escape it brings bb back and writes out/result.json. Fails when show-tell is not built.
   */
  showStart: {
    input: z.object({ out: z.string().regex(/^\//), label: z.string().min(1), bin: z.string().min(1) }).strict(),
    output: z.object({}),
  },
  /** A show's result once it ended, waiting up to waitMs for it; null while it still records or processes. */
  showWait: {
    input: z.object({ out: z.string().regex(/^\//), waitMs: z.number().int().min(0).max(SHOW_WAIT_SLICE_MS) }).strict(),
    output: z.object({ result: showResultSchema.nullable() }),
  },
  /** A sent show's frames, each file's bytes in base64, in the order asked: the server uploads them as attachments. */
  showFrames: {
    input: z.object({ paths: z.array(z.string().regex(/^\//)) }).strict(),
    output: z.object({ frames: z.array(z.string()) }),
  },
  /** Every show folder under the thread storage `root` (<root>/<threadId>/show/<showId>), with its started tasks. */
  showFolders: {
    input: z.object({ root: z.string().regex(/^\//) }).strict(),
    output: z.object({ shows: z.array(showFolderSchema) }),
  },
  /** Delete a show's folder and every file in it; a folder already gone is no error. */
  showDelete: {
    input: z.object({ out: showFolderPath }).strict(),
    output: z.object({}),
  },
  /** Add a task thread to the tasks a show started (its started.json), once. */
  showStarted: {
    input: z.object({ out: showFolderPath, taskId: z.string().min(1) }).strict(),
    output: z.object({}),
  },
  /** Whether a message's author is a bot or an app user, as their Slack profile says: such a message never counts. */
  slackBot: {
    input: z.object({ user: z.string().min(1) }).strict(),
    output: z.object({ bot: z.boolean() }),
  },
  /** Every active person of the workspace, as Slack names them, bots and deleted accounts left out. */
  slackPeople: {
    input: z.object({}).strict(),
    output: z.array(slackPersonSchema),
  },
  /** What Slack's search holds after a message's ts, oldest first: a link's catch-up after it was down. */
  slackSince: {
    input: z.object({ after: z.string().min(1) }).strict(),
    output: z.array(slackMessageSchema),
  },
});

/** The client of the host entry (host.ts), for this contract. */
/** What the host entry tells the server on its own: a standing context file changed. */
export const hostSignals = {
  /** A standing context file changed, or the watch of its folder failed, with bb's message. */
  contextChanged: { payload: z.object({ failed: z.string().optional() }).strict() },
} as const;

export const hostClient = (bb: BbPluginApi) => bb.hosts.experimental_client({ contract: hostContract, experimental_signals: hostSignals });
export type HostClient = ReturnType<typeof hostClient>;
/** The handlers the host entry serves for this contract; each file of host/ serves a part of them. */
export type HostHandlers = ExperimentalHostRpcHandlers<typeof hostContract, typeof hostSignals>;
