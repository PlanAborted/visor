import { z } from "zod";
import { line } from "./line.js";

// ── Reviews of other people's pull requests ──────────────────────────────

/** One entry of the reviewSources setting: the gh command, the folder it runs in, and the login its reviews are written as. */
export const reviewSourceSchema = z.object({ gh: z.string().min(1).default("gh"), cwd: z.string().default(""), login: z.string().default("") });

/** A colleague's pull request as GitHub lists it. */
export const peerPullSchema = z.object({
  url: z.string(),
  /** owner/name */
  repo: z.string(),
  number: z.number().int(),
  title: z.string(),
  author: z.string(),
  updatedAt: z.string(),
  isDraft: z.boolean(),
});

/** The owner/name of the repo a pull request's link names, or null when the text is no such link. */
export const repoOfPull = (link: string): string | null => /github\.com\/([^/\s]+\/[^/\s]+)\/pull\/\d+/i.exec(link)?.[1] ?? null;

/** How a review of a colleague's pull request is submitted: an approval, or comments alone. */
export const reviewEventSchema = z.enum(["approve", "comment"]);

/** One comment of a drafted review, on a line of the diff. */
export const peerCommentSchema = z.object({
  path: z.string().trim().min(1).max(300),
  /** A line of the new file that the diff shows. */
  line: z.number().int().min(1),
  /** must: it blocks approval. should: worth changing. note: a remark or a question. */
  weight: z.enum(["must", "should", "note"]).default("should"),
  /** The comment as the user would write it to a colleague. */
  body: z.string().trim().min(1),
});
export type PeerComment = z.infer<typeof peerCommentSchema>;

/** A review as a session drafts it. The user submits it, or not. */
export const peerDraftSchema = z.object({
  /** What the session recommends. */
  verdict: reviewEventSchema,
  /** What the pull request does, for the user, before they read the review. */
  does: line,
  /** The review's own text, as the user would post it. */
  body: z.string().trim().min(1),
  comments: z.array(peerCommentSchema).max(30).default([]),
  /** What the session checked, and how: read, ran, compared. */
  checked: z.array(line).min(1).max(6),
  /** What it could not check. */
  unchecked: z.array(line).max(4).default([]),
});
export type PeerDraft = z.infer<typeof peerDraftSchema>;

/** How closely the user must read a pull request, as the pr-triage routine judged it. */
export const peerTriageSchema = z.object({
  /** one-way: a revert does not undo a mistake. two-way: it does. */
  door: z.enum(["one-way", "two-way"]),
  /** Who or what would notice a mistake. */
  reach: line,
  /** The problem the pull request solves, in plain words. */
  problem: line,
  /** What it does about it. */
  solution: line,
});
export type PeerTriage = z.infer<typeof peerTriageSchema>;

/** A review the user posted. */
const postedSchema = z.object({
  event: reviewEventSchema,
  at: z.number(),
  comments: z.number().int(),
  /** The comments the user kept and posted. */
  kept: z.array(peerCommentSchema).default([]),
});

export const peerReviewSchema = z.object({
  url: z.string(),
  /** owner/name */
  repo: z.string(),
  number: z.number().int(),
  title: z.string(),
  author: z.string(),
  updatedAt: z.string().default(""),
  isDraft: z.boolean().default(false),
  /** Whether the review is still asked: by GitHub, or by the user who named the pull request to the chief. */
  requested: z.boolean().default(true),
  /** Whether the user named the pull request to the chief: it stays until it is merged or closed, whoever GitHub asks. */
  named: z.boolean().default(false),
  /** The source it was listed by: the gh command, the folder it runs in, the login its writes run as. */
  source: z.object({ gh: z.string(), cwd: z.string(), login: z.string() }),
  status: z.enum(["none", "drafting", "waiting", "submitted"]).default("none"),
  /** The session drafting it. */
  threadId: z.string().nullable().default(null),
  draft: peerDraftSchema.nullable().default(null),
  triage: peerTriageSchema.nullable().default(null),
  /** The last review the user posted. */
  submitted: postedSchema.nullable().default(null),
  /** The reviews they posted before it, oldest first. */
  earlier: z.array(postedSchema).default([]),
});
export type PeerReview = z.infer<typeof peerReviewSchema>;

/**
 * Where a review stands, read from its status and its session each time the list is read, never stored.
 * ask: nothing drafted. starting, drafting: its session starts, or works. background: the session ended
 * its turn while its agents or commands still run. asks-you: the session waits on the user's answer.
 * failed, stopped: the session failed, or stopped with no draft, so the review is drafted again.
 * drafted: the draft waits on the user. submitted: it is posted.
 */
export const REVIEW_STATE = {
  ask: "ask",
  starting: "starting",
  drafting: "drafting",
  background: "background",
  asksYou: "asks-you",
  failed: "failed",
  stopped: "stopped",
  drafted: "drafted",
  submitted: "submitted",
} as const;
export const reviewStateSchema = z.enum(Object.values(REVIEW_STATE) as [ReviewState, ...ReviewState[]]);
export type ReviewState = (typeof REVIEW_STATE)[keyof typeof REVIEW_STATE];
/** A review as the Reviews page reads it: with where it stands. */
export const listedReviewSchema = peerReviewSchema.extend({ state: reviewStateSchema });
export type ListedReview = z.infer<typeof listedReviewSchema>;
