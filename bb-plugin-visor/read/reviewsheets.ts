// What the Reviews page says of a colleague's pull request: its row in the list, the question of a review that waits on
// the user, and what a press of it does. Each review is worded from its draft and its state alone.
import { count, REVIEW_STATE, type ListedReview, type PeerComment, type PeerDraft, type PeerReview, type ReviewState } from "../model/index.js";
import type { Target } from "./pullsheets.js";
import { groupOf, isYourMove } from "./review.js";
import type { RowMark } from "./row.js";

export type ReviewEvent = PeerDraft["verdict"];

/** All that tells one draft from another: the page sends it with the press, so a draft Claude wrote again is never sent unread. */
export const signOf = (draft: PeerDraft): string => JSON.stringify([draft.verdict, draft.body, draft.comments]);

/** "shop #158": a pull request as a line names it. */
export const pullSaid = ({ repo, number }: Pick<PeerReview, "repo" | "number">): string => `${repo.split("/").pop()} #${number}`;

/** The page's address of a review, under the page's own. */
export const reviewPath = ({ repo, number }: Pick<PeerReview, "repo" | "number">): string => `${repo}/${number}`;

const mustsOf = (comments: readonly PeerComment[]): number => comments.filter((comment) => comment.weight === "must").length;

/** What Claude does on a review, or why it does nothing more. */
export const REVIEW_SAID: Record<ReviewState, string> = {
  ask: "Claude has not read it",
  starting: "Claude starts to read it",
  drafting: "Claude is reading it",
  background: "Claude is reading it, and a check runs",
  "asks-you": "Claude asks you a question in its chat",
  failed: "Claude failed, with no review",
  stopped: "Claude stopped, with no review",
  drafted: "The review waits for you",
  submitted: "You sent the review",
};

/** A review's row: its mark, and one sentence under its title. */
export function reviewRow(review: ListedReview, who: string): { mark: RowMark | "todo"; say: string } {
  const { state, draft, submitted } = review;
  if (state === REVIEW_STATE.drafted && draft) {
    const musts = mustsOf(draft.comments);
    const what = draft.verdict === "approve" ? "approve it" : musts > 0 ? `${count(musts, "thing")} to fix` : draft.comments.length > 0 ? count(draft.comments.length, "comment") : "one comment";
    return { mark: "you", say: `Review for ${who}: ${what}` };
  }
  if (state === REVIEW_STATE.submitted) return { mark: "past", say: sentSaid(submitted) };
  const mark = isYourMove(state) ? (state === REVIEW_STATE.asksYou ? "you" : "stop") : state === REVIEW_STATE.ask ? "todo" : "work";
  return { mark, say: REVIEW_SAID[state] };
}

/** How a review went out: "Approved", "3 comments". */
export const sentSaid = (submitted: PeerReview["submitted"]): string =>
  submitted === null ? "Sent" : submitted.event === "approve" ? (submitted.comments > 0 ? `Approved, with ${count(submitted.comments, "comment")}` : "Approved") : submitted.comments > 0 ? count(submitted.comments, "comment") : "One comment";

/** The order of the reviews still open: the user's move, then what nobody read, then what Claude reads. */
const MOVES = [(review: ListedReview) => isYourMove(review.state), (review: ListedReview) => groupOf(review.state) === "asked"];
/** In each of these, what a revert does not undo first, then what nobody judged, then the rest. */
const CARES = [({ triage }: ListedReview) => triage?.door === "one-way", ({ triage }: ListedReview) => triage === null];
/** The place of a review among the rules of an order: that of the first one it meets, else the last. */
const placeIn = (rules: readonly ((review: ListedReview) => boolean)[], review: ListedReview): number => {
  const met = rules.findIndex((rule) => rule(review));
  return met < 0 ? rules.length : met;
};

export const openReviews = (reviews: readonly ListedReview[]): ListedReview[] =>
  reviews.filter((review) => review.state !== REVIEW_STATE.submitted).sort((one, other) => placeIn(MOVES, one) - placeIn(MOVES, other) || placeIn(CARES, one) - placeIn(CARES, other));

/** The reviews sent, the last one first. */
export const sentReviews = (reviews: readonly ListedReview[]): ListedReview[] =>
  reviews.filter((review) => review.state === REVIEW_STATE.submitted).sort((one, other) => (other.submitted?.at ?? 0) - (one.submitted?.at ?? 0));

/** The question of a drafted review: what goes to its author, by the verb and the comments the user keeps. */
export function reviewQuestion(draft: PeerDraft, who: string): string {
  if (draft.verdict === "approve") return `Approve this pull request of ${who}?`;
  const musts = mustsOf(draft.comments);
  if (musts > 0) return `Ask ${who} to fix ${musts === 1 ? "one thing" : `${musts} things`} before it merges?`;
  return draft.comments.length > 0 ? `Send ${who} ${count(draft.comments.length, "comment")}?` : `Send ${who} a comment?`;
}

/** What the bar of a drafted review says, for the verb, the text and the comments the user keeps. */
export interface SendWords {
  /** The verb it goes out with: a comment that must change never goes with an approval. */
  event: ReviewEvent;
  /** The other verb the user can turn to; null while a comment that must change is kept. */
  other: ReviewEvent | null;
  press: string;
  follows: string;
  /** Why there is nothing to send; null when there is. */
  refusal: string | null;
  target: Target;
}

export function sendWords(review: PeerReview, who: string, wants: ReviewEvent, body: string, kept: readonly PeerComment[]): SendWords {
  const musts = mustsOf(kept);
  const event = musts > 0 ? "comment" : wants;
  const refusal = event === "comment" && body.trim() === "" && kept.length === 0 ? "There is nothing to send: write something, or keep a comment." : null;
  const comments = kept.length > 0 ? count(kept.length, "comment") : null;
  return {
    event,
    other: musts > 0 ? null : event === "approve" ? "comment" : "approve",
    press: event === "approve" ? "Approve it" : "Send the review",
    follows: event === "approve" ? `${who} gets your approval${comments ? ` and ${comments}` : ""} at once.` : `${who} gets ${comments ?? "your comment"} at once, and no approval.`,
    refusal,
    target: { label: "Goes to", name: pullSaid(review), detail: "On GitHub, under your name.", key: JSON.stringify([review.url, event, body, kept]) },
  };
}
