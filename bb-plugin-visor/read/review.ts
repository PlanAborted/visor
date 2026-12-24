// Where a review of a colleague's pull request stands, from its status and
// its drafting session, and the pull requests an ask orders a review of.
import { REVIEW_STATE, type PeerReview, type ReviewState } from "../model/reviews.js";

/** What the plugin reads of a review's session: a row of bb's thread list, or nothing once it is gone. */
export interface SessionRow {
  status: "pending" | "starting" | "active" | "stopping" | "idle" | "error";
  archivedAt: number | null;
  deletedAt: number | null;
  hasPendingInteraction: boolean;
  activity: { activeBackgroundAgentCount: number; activeBackgroundCommandCount: number };
}

/** Where a review's session stands. A session that ended its turn while its agents or commands still run waits on them, and is not stopped. */
export type SessionState = Exclude<ReviewState, typeof REVIEW_STATE.ask | typeof REVIEW_STATE.drafted | typeof REVIEW_STATE.submitted>;

export function sessionStateOf(row: SessionRow | undefined): SessionState {
  if (!row || row.archivedAt !== null || row.deletedAt !== null) return REVIEW_STATE.stopped;
  if (row.hasPendingInteraction) return REVIEW_STATE.asksYou;
  switch (row.status) {
    case "pending":
    case "starting":
      return REVIEW_STATE.starting;
    case "active":
    case "stopping":
      return REVIEW_STATE.drafting;
    case "error":
      return REVIEW_STATE.failed;
    case "idle": {
      const { activeBackgroundAgentCount, activeBackgroundCommandCount } = row.activity;
      return activeBackgroundAgentCount + activeBackgroundCommandCount > 0 ? REVIEW_STATE.background : REVIEW_STATE.stopped;
    }
  }
}

/** Whether a session still works on its review, so a fresh one must not replace it. */
export function isLive(session: SessionState): boolean {
  return session !== REVIEW_STATE.failed && session !== REVIEW_STATE.stopped;
}

/** The group of the Reviews page a review sits in. */
export type ReviewGroup = "drafted" | "stopped" | "drafting" | "asked" | "submitted";

/** Each state's group: a session still at work is drafting, one that failed or stopped waits on Draft again. */
export function groupOf(state: ReviewState): ReviewGroup {
  switch (state) {
    case REVIEW_STATE.ask:
      return "asked";
    case REVIEW_STATE.drafted:
      return "drafted";
    case REVIEW_STATE.submitted:
      return "submitted";
    default:
      return isLive(state) ? "drafting" : "stopped";
  }
}

/** Whether a review waits on the user's press: a draft to send, a question to answer, or Draft again. */
export function isYourMove(state: ReviewState): boolean {
  return state === REVIEW_STATE.drafted || state === REVIEW_STATE.asksYou || groupOf(state) === "stopped";
}

/** How many reviews hold a draft the user can send and did not send yet. */
export function draftsToSend(reviews: ReadonlyArray<{ state: ReviewState }>): number {
  return reviews.filter((review) => review.state === REVIEW_STATE.drafted).length;
}

/** What a review shows: its status decides, and while it is marked drafting, its session does. */
export function reviewStateOf(review: Pick<PeerReview, "status">, session: SessionState): ReviewState {
  switch (review.status) {
    case "none":
      return REVIEW_STATE.ask;
    case "waiting":
      return REVIEW_STATE.drafted;
    case "submitted":
      return REVIEW_STATE.submitted;
    case "drafting":
      return session;
  }
}

/** An ask that opens with an order to review, after its ticket keys: "Review …", "DEMO-1 Please do a fresh code review of …". */
const REVIEW_ORDER = /^\W*(?:[a-z][a-z0-9]*-\d+\W+)*(?:please\s+)?(?:(?:do|run|make|write|draft)\s+(?:an?|the)\s+)?(?:(?:peer|code|full|fresh|second)\s+)*(?:re-?)?review\b/i;
/** A pull request as an ask names it: by its link, or by its number after PR, pull request or #. */
const PULL_NAMED = /https?:\/\/github\.com\/[^/\s]+\/[^/\s]+\/pull\/\d+|(?:\bPR\s*#?|\bpull request\s*#?|(?<![\w/])#)(\d+)\b/gi;
/** What names a pull request without its number: the ask then holds the number or the link further down. */
const PULL_WORDS = /\bPRs?\b|\bpull requests?\b/i;
/** What the order may say before it names the pull request: for whom, how many, or that the review is of its code. */
const OF_IT = /^\s*(?:again\s+)?(?:for\s+(?:the\s+user|me)\s+)?(?:(?:all|both|each)\s+(?:(?:\d+|two|three|four|five)\s+)?)?(?:of\s+)?(?:the\s+(?:(?:full|whole|latest|new)\s+)?(?:code|changes?|diff|commits?)\s+(?:of|in|on|from)\s+)?/i;
/** A word that makes the review one of something else: the QA of a pull request, the comments on it, whether it can ship. */
const OF_ANOTHER = /\b(?:whether|if|how|why|what|of|on|in|for|from|against|with|and|to|at)\b/i;

const pullsIn = (text: string): string[] => [...new Set([...text.matchAll(PULL_NAMED)].map((found) => found[1] ?? found[0]))];

/**
 * The pull requests an ask orders a peer review of, each by its link or its number; none when its first line orders
 * no review of a pull request. It guards against a review started as a task by habit, not against an ask worded around it.
 */
export function pullsToReview(ask: string): string[] {
  const first = ask.trim().split("\n")[0] ?? "";
  const order = REVIEW_ORDER.exec(first);
  if (!order) return [];
  const rest = first.slice(order[0].length);
  const at = [rest.search(PULL_NAMED), rest.search(PULL_WORDS)].filter((index) => index >= 0);
  if (at.length === 0 || OF_ANOTHER.test(rest.slice(0, Math.min(...at)).replace(OF_IT, ""))) return [];
  const named = pullsIn(first);
  return named.length > 0 ? named : pullsIn(ask);
}
