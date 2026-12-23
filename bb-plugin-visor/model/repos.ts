import { z } from "zod";
import { repoName } from "./line.js";

// ── Repos and their pull requests ────────────────────────────────────────

export const repoSchema = z.object({
  name: repoName,
  path: z.string().min(1),
  /** The ref its changes are compared against. */
  base: z.string().min(1),
});
export type Repo = z.infer<typeof repoSchema>;

/**
 * A repo whose diff a task shows: a worktree against its base, or once landed or merged, its main checkout from base
 * to the landed head, with the merged pull request's page as its link. A landed or merged repo whose range cannot be
 * read says why in missing, and its path and base are then empty.
 */
export const diffRepoSchema = repoSchema.extend({
  path: z.string(),
  base: z.string(),
  head: z.string().nullable().default(null),
  link: z.string().nullable().default(null),
  missing: z.string().nullable().default(null),
});
export type DiffRepo = z.infer<typeof diffRepoSchema>;

/** What a worktree of a task still holds when the user closes the task. */
export const leftSchema = z.object({
  repo: repoName,
  branch: z.string(),
  /** The branch its commits are counted against. */
  base: z.string(),
  /** Files that are not committed. */
  files: z.number().int(),
  /** Commits that are not on the base branch. */
  commits: z.number().int(),
  /** Why the worktree could not be read. It then counts as holding work. */
  problem: z.string().nullable(),
});
export type Left = z.infer<typeof leftSchema>;

/**
 * How a pull request on GitHub differs from the task's draft of it: GitHub's title and body where
 * they differ (null where they match), the draft's reviewers GitHub neither asked nor holds a
 * review from, and gh's answer when asking them failed.
 */
export const differsSchema = z.object({
  title: z.string().nullable(),
  body: z.string().nullable(),
  reviewers: z.array(z.string()),
  refused: z.string().nullable(),
});
export type Differs = z.infer<typeof differsSchema>;

/** The title and body of GitHub's the user read before an update: null where they matched the draft. */
export const seenTextSchema = differsSchema.pick({ title: true, body: true });
export type SeenText = z.infer<typeof seenTextSchema>;

/** Whether a difference names no title, body or reviewer: a refused ask alone, with every reviewer asked, is no difference. */
export const differsInNothing = (differs: Differs): boolean => differs.title === null && differs.body === null && differs.reviewers.length === 0;

/** Whose word an open review conversation waits on: the user's when someone else spoke last, the reviewer's when the user did. */
export const WaitsOn = { user: "user", reviewer: "reviewer" } as const;

/** An unresolved review conversation on a pull request: where it is, who opened it, and whose word it waits on. */
export const pullThreadSchema = z.object({
  /** GitHub's id of the thread, as visor_review_comments and the replies name it. */
  thread: z.string(),
  where: z.string(),
  url: z.string(),
  author: z.string(),
  waitsOn: z.enum([WaitsOn.user, WaitsOn.reviewer]),
  /** GitHub's id of the conversation's last comment: a new word in it is a new id. A read stored before the plugin kept it has none. */
  last: z.string().nullable().default(null),
});
export type PullThread = z.infer<typeof pullThreadSchema>;

export const pullSchema = z.object({
  repo: repoName,
  url: z.string(),
  number: z.number().int().nullable().default(null),
  state: z.enum(["open", "draft", "merged", "closed"]).default("open"),
  checks: z.enum(["none", "running", "passing", "failing"]).default("none"),
  review: z.enum(["none", "waiting", "approved", "changes"]).default("none"),
  /** The GitHub logins whose latest review approves it. A read stored before the plugin kept them has none. */
  approvedBy: z.array(z.string()).default([]),
  /** Every unresolved review conversation, as the latest read found them. A task stored before held only a count, read again at the next read. */
  comments: z.preprocess((stored) => (typeof stored === "number" ? [] : stored), z.array(pullThreadSchema).default([])),
  /** GitHub refuses the merge: a rule of the branch is not met (often a conversation left unresolved). */
  blocked: z.boolean().default(false),
  /** The branch it merges into, as GitHub names it. */
  base: z.string().nullable().default(null),
  /** The branch conflicts with its base (GitHub's mergeStateStatus DIRTY). */
  conflict: z.boolean().default(false),
  /** A reviewer's latest review requests changes, and no commit came after it. */
  changesAsked: z.boolean().default(false),
  /**
   * The worktree holds commits the pull request lacks: GitHub's head (from), the worktree's (to),
   * and whether the push replaces the branch's history, as after a rebase. Null when there is
   * nothing to push, or when the worktree never held GitHub's head, so a push could drop a commit it did not see.
   */
  push: z.object({ from: z.string(), to: z.string(), forced: z.boolean() }).nullable().default(null),
  /** Which run of the checks failed: the head commit and each failed check's link; null when none fails. */
  failedRun: z.string().nullable().default(null),
  /**
   * The session's record that the failed checks wait on someone outside the task (a person, a
   * billing limit), with what it read. It holds only while failedRun is still the run it names.
   */
  outside: z
    .object({ who: z.string().min(1), evidence: z.string().min(1), run: z.string().min(1), at: z.number() })
    .nullable()
    .default(null),
  /** How the pull request on GitHub differs from the task's draft, read when the press opened or found it and again at each read while its draft is approved; null once it matches or the user kept it as it is. */
  differs: differsSchema.nullable().default(null).transform((differs) => (differs && differsInNothing(differs) ? null : differs)),
  /** The version of the pull request drafts the user last approved onto it; null on one opened before the plugin kept it. */
  draftVersion: z.number().int().nullable().default(null),
  /** The commit the merge put on its base branch, as GitHub names it; null until it merged. */
  mergeCommit: z.string().nullable().default(null),
  /** The pull request's head commit on GitHub at the last read; null before a read. */
  head: z.string().nullable().default(null),
  readAt: z.number().nullable().default(null),
});
export type Pull = z.infer<typeof pullSchema>;
