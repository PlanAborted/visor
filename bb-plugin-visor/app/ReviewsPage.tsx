// The Reviews page: the pull requests of colleagues that ask for the user's review, as the task list draws tasks, beside
// the sheet of one (ReviewSheet.tsx). Claude writes each review in a session of its own; the user sends it from its
// sheet. The address names the one that is open, and a phone shows the list alone at the page's own address.
import { useCallback, useEffect, useState } from "react";
import { useBbNavigate, useRpc, type PluginNavPanelProps } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import { useIsCompactViewport } from "@/components/ui/hooks/use-compact-viewport";
import type { rpcContract } from "../server";
import { REVIEWS_CHANGED, type ListedReview } from "../model";
import { nameOf } from "../read/people";
import { draftsToSend, isYourMove } from "../read/review";
import { openReviews, pullSaid, reviewPath, reviewRow, sentReviews } from "../read/reviewsheets";
import { agoAt, clockOf } from "../read/time";
import { ChiefTell } from "./ChiefTell";
import { useKept, useMinute, usePeople } from "./data";
import { FirstRead } from "./frame";
import { useLive } from "./live";
import { useKeptPlace, useWayBack } from "./route";
import { ReviewSheet } from "./ReviewSheet";
import { ColumnHead, BackRow, ColumnBody, ColumnNote, ColumnRow, EmptyState, Failed, Fold, Hung, PageRoom, PageWord, reasonOf, Sheet, SheetAround, SheetFoot, SheetLink, SheetSays, space, TaskFrame, TellPress, useHeldSign, useLateSign } from "./ui";

const REVIEWS_PATH = "reviews";
/** The address that shows the list where the place is narrow. */
const LIST = "list";

/** How the page's read of GitHub stands. `listed`: the reviews it answered with, drawn until the window's copy holds another answer than `over`. */
interface GitHubRead {
  reading: boolean;
  problems: string[];
  readAt: number | null;
  listed: { reviews: ListedReview[]; over: unknown } | null;
}

/** The reviews that are stored, from the window's copy, and the read of GitHub behind them, which starts as the page opens. */
function useReviews() {
  const rpc = useRpc<typeof rpcContract>();
  const [{ answer, failed }, copy] = useKept("reviews_list", { refresh: false });
  const [gitHub, setGitHub] = useState<GitHubRead>({ reading: true, problems: [], readAt: null, listed: null });
  const load = useCallback(() => {
    rpc.call("reviews_list", { refresh: true }).then(
      ({ reviews, problems }) => {
        setGitHub({ reading: false, problems, readAt: Date.now(), listed: { reviews, over: copy.get().answer } });
        // A read of what is stored that failed before is over too.
        if (copy.get().failed !== null) copy.read(true);
      },
      (cause) => setGitHub((was) => ({ ...was, reading: false, problems: [reasonOf(cause)] })),
    );
  }, [rpc, copy]);
  useEffect(load, [load]);
  useLive([REVIEWS_CHANGED], copy.changed);
  const refresh = () => {
    setGitHub((was) => ({ ...was, reading: true }));
    load();
  };
  const { reading, readAt, listed } = gitHub;
  const reviews = (listed?.over === answer ? listed : answer?.data)?.reviews ?? null;
  const problems = failed === null ? gitHub.problems : [...new Set([failed, ...gitHub.problems])];
  const first = useHeldSign(reviews === null && (reading || problems.length === 0));
  // It counts from where the page can show it: one that ran behind the first read would leave as it came.
  const sign = useLateSign(reading && !first);
  // What an earlier read said stands until the next one lasts. Before the first one nothing is known, and the page is quiet.
  const unread = readAt === null && gitHub.problems.length === 0;
  return { reading, readAt, says: unread ? reading : sign === "waiting", quiet: unread && sign === "quiet", first, reviews, problems, refresh };
}
type ReviewsRead = ReturnType<typeof useReviews>;

function ReviewRow({ review, who, chosen, onOpen }: { review: ListedReview; who: string; chosen: boolean; onOpen: () => void }) {
  const now = useMinute();
  const { mark, say } = reviewRow(review, who);
  const at = review.submitted?.at ?? (review.updatedAt ? Date.parse(review.updatedAt) : null);
  return <ColumnRow mark={mark} name={review.title} say={say} fact={at === null ? "" : agoAt(at, now)} loud={isYourMove(review.state)} chosen={chosen} label={`${review.title}, ${pullSaid(review)}`} onOpen={onOpen} />;
}

const NOT_READ = "GitHub is not read yet";
const readSaid = ({ problems, readAt }: ReviewsRead): string | null =>
  readAt === null ? null : problems.length > 0 ? `GitHub gave no whole answer at ${clockOf(readAt)}` : `GitHub was read at ${clockOf(readAt)}`;

function GitHubLine({ read }: { read: ReviewsRead }) {
  const { problems, reading, refresh } = read;
  const said = readSaid(read);
  return (
    <ColumnNote>
      {/* Each on its own line, so the press stays where it is as the read lands. */}
      <span>{said ?? NOT_READ}</span>
      <SheetLink disabled={reading} onClick={refresh}>{read.says && !read.quiet ? "Reading GitHub" : "Read it again"}</SheetLink>
      {problems.map((problem) => <Failed key={problem} reason={`Not read: ${problem}`} />)}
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
        {open.length > 0 ? <ul>{open.map(row)}</ul> : <EmptyState className={cn(read.quiet && "invisible")}>{read.says ? "Reading GitHub…" : read.problems.length > 0 ? "Whether a colleague asks is not known." : "No pull request asks for your review."}</EmptyState>}
        {sent.length > 0 ? <Hung><Fold title="Sent" holds={String(sent.length)}><ul>{sent.map(row)}</ul></Fold></Hung> : null}
        <GitHubLine read={read} />
      </ColumnBody>
      <ChiefTell />
    </>
  );
}

/** The sheet where no review stands: what the read says, and never that nobody asks while a read failed. */
function NothingSheet({ read }: { read: ReviewsRead }) {
  const known = !read.says && read.problems.length === 0;
  return (
    <div data-waits={read.quiet ? "" : undefined} className={cn("contents", read.quiet && "invisible")}>
    <Sheet
      calm
      sign={!read.says && !known ? "bad" : null}
      quiet={[readSaid(read) ?? NOT_READ]}
      question={read.says ? "Reading GitHub" : known ? "Nobody asks for your review" : "Whether a colleague asks for your review is not known"}
      why={known ? "A pull request that asks for it opens here." : null}
      bar={<SheetSays says={known ? "Nothing here needs you." : ""}><SheetLink disabled={read.reading} onClick={read.refresh}>Read GitHub again</SheetLink></SheetSays>}
    />
    </div>
  );
}

export function ReviewsPage({ subPath }: PluginNavPanelProps) {
  const compact = useIsCompactViewport();
  const navigate = useBbNavigate();
  const read = useReviews();
  const { reviews, problems, reading, refresh } = read;
  const [held, setHeld] = useState<string | null>(null);
  const place = useKeptPlace(read.first || reviews === null ? null : `${REVIEWS_PATH}/${subPath}`);
  const back = useWayBack();
  const go = (path?: string) => navigate.toPluginPanel(REVIEWS_PATH, path === undefined ? undefined : { subPath: path });
  if (read.first || reviews === null) {
    return <PageRoom><FirstRead what="The reviews" failed={!reading && problems.length > 0 ? problems.join(" ") : null} onRetry={refresh} className={space.m[4]} /></PageRoom>;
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
      {compact ? null : <PageWord><TellPress aria-pressed={list} onClick={() => (list ? back(REVIEWS_PATH) : go(LIST))}>Colleagues ask for your review</TellPress></PageWord>}
      <div ref={place} className="min-h-0 flex-1">
        <TaskFrame label="The reviews" side={list} wide={false} column={<ReviewsColumn read={read} chosen={shown ? reviewPath(shown) : null} onOpen={go} />}>
          <SheetAround.Provider value={compact ? { over: <BackRow onClick={() => back(REVIEWS_PATH)}>Reviews</BackRow> } : null}>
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
