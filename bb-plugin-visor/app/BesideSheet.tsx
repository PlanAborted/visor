// The sheet of what waits beside the tasks, where the one list opens it in place: a colleague's review is its own whole
// sheet, and a Slack conversation says who wrote what, and opens on its page. To open one marks it seen, so it is opened
// by a press alone.
import { useBbNavigate } from "@get-bb/plugin-sdk/app";
import type { ListedReview, SlackTalkRow } from "../model";
import { BesideKind, type Beside } from "../read/beside";
import { reviewPath } from "../read/reviewsheets";
import { lastSaid } from "../read/slack";
import { quietOf } from "./Conversations";
import { useMinute } from "./data";
import { ReviewSheet } from "./ReviewSheet";
import { Sheet, SheetFoot } from "./ui";

export function BesideSheet({ entry, reviews, talks }: { entry: Beside; reviews: readonly ListedReview[]; talks: readonly SlackTalkRow[] }) {
  const navigate = useBbNavigate();
  const now = useMinute();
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
      bar={<SheetFoot sign="you" onClick={() => navigate.toPluginPanel(entry.panel, { subPath: entry.subPath })}>Open it and answer</SheetFoot>}
    />
  );
}
