// Where a review of a colleague's pull request stands, from its status and
// its drafting session.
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
