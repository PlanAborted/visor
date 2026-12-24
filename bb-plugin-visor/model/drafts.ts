import { z } from "zod";
import { frame } from "./artifact.js";
import { line, repoName } from "./line.js";
import { riskSchema } from "./plan.js";

// ── Pull request drafts and review replies ───────────────────────────────

/** One section of the repo's pull request template, filled: by its heading, with the pane field it carries and the text the session writes. */
export const pullSectionSchema = z.object({
  /** The template's heading, as it reads; empty for the text before the first heading. */
  heading: z.string().trim(),
  /** The pane field this section carries, put before its text. */
  carries: z.enum(["why", "changes", "qa"]).nullable().default(null),
  /** Markdown for the section, from the diff and the ticket: one paragraph or list item per line. */
  text: z.string().trim().default(""),
  /** The template's checklist items this change meets, each as the template words it. */
  checked: z.array(z.string().trim().min(1)).max(20).default([]),
});
export type PullSection = z.infer<typeof pullSectionSchema>;

/** The longest pull request title: a team's CI check of its titles refuses a longer one. */
export const TITLE_MAX = 72;

/** A GitHub login, as GitHub allows one. */
export const githubLogin = z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9-]*$/, "A GitHub login.");
/** The most reviewers a session names on one draft: a team asks a handful, and more is a session listing everyone. */
export const SESSION_REVIEWERS_MAX = 6;
/** The most reviewers the projects setting names on one folder, on the same ground as the session's. */
export const FOLDER_REVIEWERS_MAX = 6;

/** One pull request, drafted. The body is built from these fields, in the repo's own template. */
export const pullDraftSchema = z.object({
  repo: repoName,
  title: z
    .string()
    .trim()
    .min(8)
    .max(TITLE_MAX, `A title has at most ${TITLE_MAX} characters.`)
    .refine((text) => !/[—\n]/.test(text), "No em dash and no line break in a title.")
    .describe(`At most ${TITLE_MAX} characters, starting with the ticket key when the task has one.`),
  /** Why the work is happening, for a reader who does not know the history. */
  why: line,
  changes: z.array(line).min(1).max(6),
  risk: riskSchema,
  /** What a tester does and what they must see, in order. */
  qa: z.array(line).max(8).default([]),
  /** GitHub logins asked for review when the pull request opens. */
  reviewers: z.array(githubLogin).max(SESSION_REVIEWERS_MAX).default([]),
  base: z.string().trim().min(1).default("main"),
  /** One per section of the repo's pull request template, in its order; none when the repo has no template. */
  sections: z.array(pullSectionSchema).max(20).default([]),
});
export type PullDraft = z.infer<typeof pullDraftSchema>;

/** A draft as the plugin keeps it: with the template it follows, and the body that opens. */
export const keptDraftSchema = pullDraftSchema.extend({
  /** The template's path in the repo; null when the repo has none and the body takes the plugin's own shape. */
  template: z.string().nullable().default(null),
  /** The body as it opens; empty for a draft made before bodies followed the template. */
  body: z.string().default(""),
  /** The session's reviewers with the folder's own from the projects setting, the author left out. */
  reviewers: z.array(githubLogin).max(SESSION_REVIEWERS_MAX + FOLDER_REVIEWERS_MAX).default([]),
});
export type KeptDraft = z.infer<typeof keptDraftSchema>;

export const pullsArtifactSchema = z.object({
  kind: z.literal("pulls"),
  ...frame,
  body: z.object({ pulls: z.array(keptDraftSchema).min(1).max(6) }),
  /** The repos whose draft the user left out: their pull request is not opened, and no later version needs their draft. */
  left: z.array(repoName).default([]),
});
export type PullsArtifact = z.infer<typeof pullsArtifactSchema>;

/** One reviewer's comment, answered: the reply to post, and what changed for it. */
export const replySchema = z.object({
  /** The review thread, by the id visor_review_comments gave. */
  thread: z.string().trim().min(1),
  /** The file and line the comment is on. */
  where: z.string().trim(),
  /** What the reviewer asked, in short. */
  comment: line,
  /** The reply to post, as the user would write it. */
  reply: line,
  /** What the new commits changed for it; null when nothing changed. */
  change: line.nullable().default(null),
  /**
   * True only when the reply asks the reviewer something back and needs their
   * answer: the conversation then stays open. Every other reply resolves its
   * conversation when it is posted.
   */
  asks: z.boolean().default(false),
});

/** Who wrote a review comment, as GitHub knows them: null when GitHub names no author (a deleted account). */
export const reviewerSchema = z.object({
  login: z.string().min(1),
  /** The name on their GitHub profile; null when they set none. */
  name: z.string().min(1).nullable(),
  /** Their GitHub picture, as GitHub gave its address. */
  avatar: z.string().url(),
});
export type Reviewer = z.infer<typeof reviewerSchema>;

/** A reply as the task keeps it: the session's draft, with the reviewer the plugin read from GitHub for its comment. */
export const storedReplySchema = replySchema.extend({ reviewer: reviewerSchema.nullable().default(null) });
export type Reply = z.infer<typeof storedReplySchema>;

/** One passage of a pull request's description that is no longer true, and its corrected text; an empty text takes the passage out. */
export const correctionSchema = z.object({
  /** The passage exactly as GitHub holds it, long enough to be found once. */
  was: z.string().min(1),
  now: z.string().refine((text) => !text.includes("\u2014"), "No em dash."),
});
export type Correction = z.infer<typeof correctionSchema>;

/**
 * A description with each correction made, in order, and the passages not found exactly once, which change nothing.
 * Only the passages change: a bot can add its own part to a description at each push, and a whole body written over it would erase that.
 */
export function corrected(description: string, corrections: readonly Correction[]): { text: string; notFound: string[] } {
  const notFound: string[] = [];
  let text = description;
  for (const { was, now } of corrections) {
    const [before, after, ...again] = text.split(was);
    if (after === undefined || again.length > 0) notFound.push(was);
    else text = `${before}${now}${after}`;
  }
  return { text, notFound };
}

export const repliesArtifactSchema = z.object({
  kind: z.literal("replies"),
  ...frame,
  body: z.object({
    repo: repoName,
    /** None when a review asked for changes with no comment, and only the description needs a correction. */
    replies: z.array(storedReplySchema).max(30),
    /** The corrections of the pull request's description, which go out with the replies. */
    description: z.array(correctionSchema).default([]),
  }),
  /** Whether the user posts each reply, by index. */
  kept: z.array(z.boolean()).default([]),
  /** Whether the corrections are on GitHub: a post that failed after them does not write them again. */
  described: z.boolean().default(false),
});
export type RepliesArtifact = z.infer<typeof repliesArtifactSchema>;
