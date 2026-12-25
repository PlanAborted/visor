// What waits on the user beside the tasks: a colleague's review, and a Slack conversation to answer. Each stands in the
// one list of what needs them, in its order, and opens on its own page. Nothing here is sent or posted.
import type { ListedReview, SlackColleague, SlackTalkRow } from "../model/index.js";
import { nameOf } from "./people.js";
import type { Queued, QueueRow } from "./queue.js";
import { isYourMove } from "./review.js";
import { reviewPath, reviewRow } from "./reviewsheets.js";
import { RowMark, type RowSaid } from "./row.js";
import { lastSaid, titleOf } from "./slack.js";

export const BesideKind = { review: "review", message: "message" } as const;
export type BesideKind = (typeof BesideKind)[keyof typeof BesideKind];

/** One thing that waits and is no task: its name and its words as its row says them, since when, and the page it opens on. */
export interface Beside {
  key: string;
  beside: BesideKind;
  name: string;
  said: RowSaid;
  since: number | null;
  /** The plugin's page and the address under it. */
  panel: "reviews" | "messages";
  subPath: string;
}

/** A thing that waits, whichever it is. */
export type Waits<Row extends QueueRow> = Queued<Row> | Beside;
export const isBeside = <Row extends QueueRow>(entry: Waits<Row>): entry is Beside => "beside" in entry;

/** The reviews that wait on the user's press, and the conversations whose last post is a colleague's they did not see. */
export function besideOf(reviews: readonly ListedReview[], talks: readonly SlackTalkRow[], people: readonly SlackColleague[]): Beside[] {
  return [
    ...reviews.filter((review) => isYourMove(review.state)).map((review): Beside => {
      const { mark, say } = reviewRow(review, nameOf(people, review.author));
      return {
        key: `review:${review.url}`,
        beside: BesideKind.review,
        name: review.title,
        said: { mark: mark === "todo" ? RowMark.you : mark, say, fact: "", at: null },
        since: review.updatedAt ? Date.parse(review.updatedAt) : null,
        panel: "reviews",
        subPath: reviewPath(review),
      };
    }),
    ...talks.filter((talk) => talk.waits && talk.last).map((talk): Beside => ({
      key: `message:${talk.channel}`,
      beside: BesideKind.message,
      name: titleOf(talk).name,
      said: { mark: RowMark.you, say: lastSaid(talk), fact: "", at: null },
      since: talk.at,
      panel: "messages",
      subPath: talk.channel,
    })),
  ];
}
