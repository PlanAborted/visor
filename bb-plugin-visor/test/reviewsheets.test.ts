// What the Reviews page says of a pull request: its row, the order of the list, the question, and what its press does.
import { test } from "node:test";
import assert from "node:assert/strict";
import { listedReviewSchema, peerCommentSchema, REVIEW_STATE, type ListedReview } from "../model/index.js";
import { openReviews, pullSaid, reviewPath, reviewQuestion, reviewRow, sendWords, sentReviews } from "../read/reviewsheets.js";

const comment = (weight: string, line = 1) => ({ path: "src/refund.ts", line, weight, body: "Try once more on a timeout." });
const drafted = (verdict: string, comments: object[] = []) => ({ verdict, does: "It refunds a bake.", body: "It reads well.", checked: ["Read the diff."], comments });
const triage = (door: string) => ({ door, reach: "Customers", problem: "A refund is paid twice.", solution: "One key per refund." });
let made = 0;
const review = (state: string, over: object = {}): ListedReview =>
  listedReviewSchema.parse({ url: `https://github.com/acme/shop/pull/${++made}`, repo: "acme/shop", number: made, title: "Refund", author: "sam", source: { gh: "gh", cwd: "", login: "" }, state, ...over });

test("a row says what the review asks of the user, and every state has a mark", () => {
  assert.deepEqual(reviewRow(review("drafted", { draft: drafted("comment", [comment("must"), comment("note")]) }), "Sam"), { mark: "you", say: "Review for Sam: 1 thing to fix" });
  assert.equal(reviewRow(review("drafted", { draft: drafted("approve") }), "Sam").say, "Review for Sam: approve it");
  const marks = Object.fromEntries(Object.values(REVIEW_STATE).filter((state) => state !== "drafted").map((state) => [state, reviewRow(review(state), "Sam").mark]));
  assert.deepEqual(marks, { ask: "todo", starting: "work", drafting: "work", background: "work", "asks-you": "you", failed: "stop", stopped: "stop", submitted: "past" });
  assert.equal(pullSaid(review("ask", { number: 158 })), "shop #158");
  assert.equal(reviewPath(review("ask", { number: 158 })), "acme/shop/158");
});

test("the list opens on the user's move, and in each part on what a revert does not undo", () => {
  const list = [review("drafting", { title: "reads" }), review("ask", { title: "two", triage: triage("two-way") }), review("ask", { title: "unjudged" }), review("submitted", { title: "sent" }), review("ask", { title: "one", triage: triage("one-way") }), review("stopped", { title: "stopped" })];
  assert.deepEqual(openReviews(list).map((each) => each.title), ["stopped", "one", "unjudged", "two", "reads"]);
  const sent = (at: number) => review("submitted", { title: String(at), submitted: { event: "approve", at, comments: 0 } });
  assert.deepEqual(sentReviews([sent(1), sent(3), sent(2)]).map((each) => each.title), ["3", "2", "1"]);
});

test("the question is what Claude recommends, as the user would do it", () => {
  const asked = (verdict: string, comments: object[] = []) => reviewQuestion(review("drafted", { draft: drafted(verdict, comments) }).draft!, "Sam");
  assert.equal(asked("approve"), "Approve this pull request of Sam?");
  assert.equal(asked("comment", [comment("must")]), "Ask Sam to fix one thing before it merges?");
  assert.equal(asked("comment", [comment("must"), comment("must")]), "Ask Sam to fix 2 things before it merges?");
  assert.equal(asked("comment", [comment("note")]), "Send Sam 1 comment?");
  assert.equal(asked("comment"), "Send Sam a comment?");
});

test("a comment that must change never goes with an approval, and nothing at all is not sent", () => {
  const pull = review("drafted");
  const [must, note] = [comment("must"), comment("note")].map((each) => peerCommentSchema.parse(each));
  const held = sendWords(pull, "Sam", "approve", "Good.", [must!]);
  assert.deepEqual([held.event, held.other, held.press], ["comment", null, "Send the review"]);
  const free = sendWords(pull, "Sam", "approve", "Good.", [note!]);
  assert.deepEqual([free.event, free.other, free.follows], ["approve", "comment", "Sam gets your approval and 1 comment at once."]);
  assert.match(sendWords(pull, "Sam", "comment", " ", []).refusal ?? "", /nothing to send/);
  assert.equal(sendWords(pull, "Sam", "approve", "", []).refusal, null);
  // A tick given on one text never stands for another.
  assert.notEqual(free.target.key, sendWords(pull, "Sam", "approve", "Good!", [note!]).target.key);
});
