// The sheet of what waits beside the tasks, where the one list opens it in place: a card of the chief's
// own and a colleague's review are whole sheets, and a Slack conversation says who wrote what, and opens on its page. To open one marks it seen, so it is opened
// by a press alone.
import { useBbNavigate } from "@get-bb/plugin-sdk/app";
import type { ChiefAsk, ListedReview, SlackTalkRow } from "../model";
import { askKey, BesideKind, type Beside } from "../read/beside";
import { reviewPath } from "../read/reviewsheets";
import { lastSaid } from "../read/slack";
import { ChiefAskSheet } from "./ChiefAsk";
import { quietOf } from "./Conversations";
import { useMinute } from "./data";
import { ReviewSheet } from "./ReviewSheet";
import { Sheet, SheetFoot } from "./ui";

export function BesideSheet({ entry, asks, reviews, talks }: { entry: Beside; asks: readonly ChiefAsk[]; reviews: readonly ListedReview[]; talks: readonly SlackTalkRow[] }) {
  const navigate = useBbNavigate();
  const now = useMinute();
  if (entry.beside === BesideKind.ask) {
    const ask = asks.find((each) => askKey(each.id) === entry.key);
    return ask ? <ChiefAskSheet key={ask.id} ask={ask} /> : null;
  }
  if (entry.beside === BesideKind.review) {
    const review = reviews.find((each) => reviewPath(each) === entry.subPath);
    return review ? <ReviewSheet key={review.url} review={review} /> : null;
  }
  const talk = talks.find((each) => each.channel === entry.subPath);
  if (!talk) return null;
  return (
    <Sheet
      quiet={["Message to answer", ...quietOf(talk, now)]}
      question={`${entry.name} wrote to you`}
      why={lastSaid(talk)}
      bar={<SheetFoot sign="you" onClick={() => navigate.toPluginPanel("messages", { subPath: entry.subPath })}>Open it and answer</SheetFoot>}
    />
  );
}
