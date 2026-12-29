// What waits on the user beside the tasks: a colleague's review, a Slack conversation to answer, and a card of the
// chief's own. Each stands in the one list of what needs them, in its order, and opens where it is answered. Nothing here is sent or posted.
import { CHIEF_NAME } from "../model/index.js";
import type { ChiefState, ListedReview, SlackColleague, SlackTalkRow } from "../model/index.js";
import type { Move } from "./move.js";
import { nameOf } from "./people.js";
import type { Queued, QueueRow } from "./queue.js";
import { isYourMove } from "./review.js";
import { reviewPath, reviewRow } from "./reviewsheets.js";
import { RowMark, type RowSaid } from "./row.js";
import { lastSaid, titleOf } from "./slack.js";
import { plainWords } from "./spoken.js";

export const BesideKind = { review: "review", message: "message", ask: "ask" } as const;
export type BesideKind = (typeof BesideKind)[keyof typeof BesideKind];

/** One thing that waits and is no task: its name and its words as its row says them, since when, and the page it opens on. */
export interface Beside {
  key: string;
  beside: BesideKind;
  name: string;
  said: RowSaid;
  since: number | null;
  /** The plugin's page and the address under it; for "chat", the thread whose chat holds it. */
  panel: "reviews" | "messages" | "chat";
  subPath: string;
}

export type Waits<Row extends QueueRow> = Queued<Row> | Beside;
export const isBeside = <Row extends QueueRow>(entry: Waits<Row>): entry is Beside => "beside" in entry;

export const chiefAsksOf = (chief: Pick<ChiefState, "threadId" | "asks"> | null): Beside[] =>
  (chief?.asks ?? []).filter((ask) => ask.status === "waiting").map((ask): Beside => ({
    key: askKey(ask.id),
    beside: BesideKind.ask,
    name: CHIEF_NAME,
    said: { mark: RowMark.you, say: plainWords(ask.short), fact: "", at: null },
    since: ask.askedAt,
    panel: "chat",
    subPath: chief!.threadId ?? "",
  }));

/** What a chat waits on the user for, at its end: its task's own move, or the first open card of the chief's own, as the chief has no task. `said` words a wait that nobody is on, as the task's row does. */
export function chatAsksOf(threadId: string, move: Pick<Move, "group" | "text" | "nobody" | "since">, said: string | null, chief: Pick<ChiefState, "threadId" | "asks"> | null): { text: string; since: number | null } | null {
  if (move.group === "needs-you") return { text: move.nobody ? (said ?? move.text) : move.text, since: move.since };
  const [own] = chief?.threadId === threadId ? chiefAsksOf(chief) : [];
  return own ? { text: own.said.say, since: own.since } : null;
}
export const askKey = (id: string) => `ask:${id}`;

/** The chief's own cards, the reviews that wait on the user's press, and the conversations whose last post is a colleague's they did not see. */
export function besideOf(reviews: readonly ListedReview[], talks: readonly SlackTalkRow[], people: readonly SlackColleague[], chief: Pick<ChiefState, "threadId" | "asks"> | null = null): Beside[] {
  return [
    ...chiefAsksOf(chief),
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
