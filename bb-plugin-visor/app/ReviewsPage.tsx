// The Reviews page: the pull requests of colleagues that ask for the user's review, as the task list draws tasks, beside
// the sheet of one (ReviewSheet.tsx). Claude writes each review in a session of its own; the user sends it from its
// sheet. The address names the one that is open, and a phone shows the list alone at the page's own address.
import { useCallback, useEffect, useState } from "react";
import { useBbNavigate, useRpc, type PluginNavPanelProps } from "@get-bb/plugin-sdk/app";
import { useIsCompactViewport } from "@/components/ui/hooks/use-compact-viewport";
import type { rpcContract } from "../server";
import { REVIEWS_CHANGED, type ListedReview } from "../model";
import { nameOf } from "../read/people";
import { draftsToSend, isYourMove } from "../read/review";
import { openReviews, pullSaid, reviewPath, reviewRow, sentReviews } from "../read/reviewsheets";
import { agoAt, clockOf } from "../read/time";
import { ChiefTell } from "./ChiefTell";
import { useMinute, usePeople } from "./data";
import { ReadFailed } from "./frame";
import { useLive } from "./live";
import { ReviewSheet } from "./ReviewSheet";
import { ColumnHead, BackRow, ColumnBody, ColumnNote, ColumnRow, EmptyState, Failed, Fold, Hung, PageRoom, PageWord, reasonOf, Sheet, SheetAround, SheetFoot, SheetLink, SheetSays, space, TaskFrame, TellPress } from "./ui";

const REVIEWS_PATH = "reviews";
/** The address that shows the list where the place is narrow. */
const LIST = "list";

function useReviews() {
  const rpc = useRpc<typeof rpcContract>();
  const [reviews, setReviews] = useState<ListedReview[] | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  // The first read refreshes from GitHub, so the page starts reading.
  const [reading, setReading] = useState(true);
  const [readAt, setReadAt] = useState<number | null>(null);
  const load = useCallback(
    (refresh: boolean) => {
      rpc
        .call("reviews_list", { refresh })
        .then(
          (result) => {
            setReviews(result.reviews);
            if (!refresh) return;
            setProblems(result.problems);
            setReadAt(Date.now());
          },
          (cause) => setProblems([reasonOf(cause)]),
        )
        .finally(() => refresh && setReading(false));
    },
    [rpc],
  );
  // What is stored shows at once; GitHub is read behind it.
  useEffect(() => {
    load(false);
    load(true);
  }, [load]);
  useLive([REVIEWS_CHANGED], () => load(false));
  const refresh = () => {
    setReading(true);
    load(true);
  };
  return { reviews, problems, reading, readAt, refresh };
}
type ReviewsRead = ReturnType<typeof useReviews>;

/** One review in the list. */
function ReviewRow({ review, who, chosen, onOpen }: { review: ListedReview; who: string; chosen: boolean; onOpen: () => void }) {
  const now = useMinute();
  const { mark, say } = reviewRow(review, who);
  const at = review.submitted?.at ?? (review.updatedAt ? Date.parse(review.updatedAt) : null);
  return <ColumnRow mark={mark} name={review.title} say={say} fact={at === null ? "" : agoAt(at, now)} loud={isYourMove(review.state)} chosen={chosen} label={`${review.title}, ${pullSaid(review)}`} onOpen={onOpen} />;
}

/** When GitHub was read last, or asked with no whole answer; null before the first read. */
const readSaid = ({ problems, readAt }: ReviewsRead): string | null =>
  readAt === null ? null : problems.length > 0 ? `GitHub gave no whole answer at ${clockOf(readAt)}` : `GitHub was read at ${clockOf(readAt)}`;

/** What GitHub did not answer, in full, and when it was read last. */
function GitHubLine({ read }: { read: ReviewsRead }) {
  const { problems, reading, refresh } = read;
  const said = readSaid(read);
  return (
    <ColumnNote>
      {problems.map((problem) => <Failed key={problem} reason={`Not read: ${problem}`} />)}
      <span>{said ? `${said}. ` : null}<SheetLink disabled={reading} onClick={refresh}>{reading ? "Reading GitHub" : "Read it again"}</SheetLink></span>
    </ColumnNote>
  );
}

function ReviewsColumn({ read, chosen, onOpen }: { read: ReviewsRead; chosen: string | null; onOpen: (path: string) => void }) {
  const { people } = usePeople();
  const open = openReviews(read.reviews ?? []);
  const sent = sentReviews(read.reviews ?? []);
  const row = (review: ListedReview) => <ReviewRow key={review.url} review={review} who={nameOf(people, review.author)} chosen={reviewPath(review) === chosen} onOpen={() => onOpen(reviewPath(review))} />;
  return (
    <>
      <ColumnBody>
        <ColumnHead>Colleagues ask for your review</ColumnHead>
        {open.length > 0 ? <ul>{open.map(row)}</ul> : <EmptyState>{read.reading ? "Reading GitHub…" : read.problems.length > 0 ? "Whether a colleague asks is not known." : "No pull request asks for your review."}</EmptyState>}
        {sent.length > 0 ? <Hung><Fold title="Sent" holds={String(sent.length)}><ul>{sent.map(row)}</ul></Fold></Hung> : null}
        <GitHubLine read={read} />
      </ColumnBody>
      <ChiefTell />
    </>
  );
}

/** The sheet where no review stands: what the read says, and never that nobody asks while a read failed. */
function NothingSheet({ read }: { read: ReviewsRead }) {
  const known = !read.reading && read.problems.length === 0;
  return (
    <Sheet
      calm
      sign={!read.reading && !known ? "bad" : null}
      quiet={[readSaid(read) ?? "GitHub is not read yet"]}
      question={read.reading ? "Reading GitHub" : known ? "Nobody asks for your review" : "Whether a colleague asks for your review is not known"}
      why={known ? "A pull request that asks for it opens here." : null}
      bar={<SheetSays says={known ? "Nothing here needs you." : ""}><SheetLink disabled={read.reading} onClick={read.refresh}>Read GitHub again</SheetLink></SheetSays>}
    />
  );
}

export function ReviewsPage({ subPath }: PluginNavPanelProps) {
  const compact = useIsCompactViewport();
  const navigate = useBbNavigate();
  const read = useReviews();
  const { reviews, problems, reading, refresh } = read;
  const [held, setHeld] = useState<string | null>(null);
  const go = (path?: string) => navigate.toPluginPanel(REVIEWS_PATH, path === undefined ? undefined : { subPath: path });
  if (reviews === null) {
    return <PageRoom>{!reading && problems.length > 0 ? <ReadFailed what="The reviews" why={problems.join(" ")} onRetry={refresh} className={space.m[4]} /> : <EmptyState className={space.m[4]}>Reading the reviews…</EmptyState>}</PageRoom>;
  }
  const named = reviews.find((review) => reviewPath(review) === subPath) ?? null;
  // GitHub merged or closed what this address names: another review never takes its place without a word. A read that failed knows of none.
  const names = named === null && Boolean(subPath) && subPath !== LIST;
  const gone = names && !reading && problems.length === 0;
  // A desk shows the first one that waits until the user opens another, and keeps it once its review is sent.
  const first = reviews.find((review) => review.url === held) ?? openReviews(reviews)[0] ?? null;
  const shown = named ?? (compact || names ? null : first);
  if (shown && shown.url !== held) setHeld(shown.url);
  const list = compact ? named === null && !gone : subPath === LIST;
  return (
    <PageRoom>
      {compact ? null : <PageWord><TellPress aria-pressed={list} onClick={() => go(list ? undefined : LIST)}>Colleagues ask for your review</TellPress></PageWord>}
      <div className="min-h-0 flex-1">
        <TaskFrame label="The reviews" side={list} wide={false} column={<ReviewsColumn read={read} chosen={shown ? reviewPath(shown) : null} onOpen={go} />}>
          <SheetAround.Provider value={compact ? { over: <BackRow onClick={() => go()}>Reviews</BackRow> } : null}>
            {shown ? <ReviewSheet key={shown.url} review={shown} />
            : gone ? <Sheet calm quiet={["Reviews"]} question="This review is no longer asked of you" why="Its pull request was merged or closed, or GitHub asks someone else." bar={<SheetFoot sign={null} onClick={() => go()}>See the reviews</SheetFoot>} />
            : <NothingSheet read={read} />}
          </SheetAround.Provider>
        </TaskFrame>
      </div>
    </PageRoom>
  );
}

/** How many drafted reviews wait for the user to send them. */
export function useReviewsBadge() {
  const rpc = useRpc<typeof rpcContract>();
  const [count, setCount] = useState(0);
  const load = useCallback(() => {
    rpc.call("reviews_list", { refresh: false }).then(
      (result) => setCount(draftsToSend(result.reviews)),
      () => undefined,
    );
  }, [rpc]);
  useEffect(load, [load]);
  useLive([REVIEWS_CHANGED], load);
  return count > 0 ? { count, label: `${count} drafted ${count === 1 ? "review" : "reviews"} to send` } : null;
}
