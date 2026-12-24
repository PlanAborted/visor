// The Reviews page: the pull requests that ask for the user's review. A
// session drafts each review; the user keeps or drops its comments and
// approves or comments from here. Both acts write to GitHub in their name,
// so each takes two presses and neither is the highlighted button.
import { useCallback, useEffect, useState } from "react";
import { useBbNavigate, useRpc } from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import { draftsToSend, groupOf, isYourMove, type ReviewGroup } from "../read/review";
import { REVIEW_STATE, REVIEWS_CHANGED, type ListedReview, type PeerComment, type PeerReview, type PeerTriage } from "../model";
import { RepoChip } from "./glyphs";
import { ago, ReadFailed } from "./frame";
import { useLive } from "./live";
import { Button, ButtonBar, Card, ChoiceRow, ConfirmHint, Disclosure, EmptyState, Failed, ink, KeepMark, Line, line, Lines, LINK, Markdown, NoteField, radius, reasonOf, Section, space, Tag, Text, TextLink, tone, type, useAct } from "./ui";
import { Pane } from "./Pane";
import { REVIEW_SECTIONS, sectionsOf } from "./sections";

function useReviews() {
  const rpc = useRpc<typeof rpcContract>();
  const [reviews, setReviews] = useState<ListedReview[] | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  // The first read refreshes from GitHub, so the page starts reading.
  const [reading, setReading] = useState(true);
  const load = useCallback(
    (refresh: boolean) => {
      rpc
        .call("reviews_list", { refresh })
        .then(
          (result) => {
            setReviews(result.reviews);
            if (refresh) setProblems(result.problems);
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
  return { reviews, problems, reading, refresh };
}

const WEIGHT_WORD: Record<PeerComment["weight"], string> = { must: "Must change", should: "Should change", note: "Note" };

type State = ListedReview["state"];

/** What a review's row says of where it stands. A request not drafted says nothing: its group says it. */
const STATE_LINE: Record<State, string> = {
  ask: "",
  starting: "Its session starts",
  drafting: "Claude is drafting the review",
  background: "Claude waits on its own background work",
  "asks-you": "Its session asks you a question",
  failed: "Its session failed with no draft",
  stopped: "Its session stopped with no draft",
  drafted: "The review waits for you",
  submitted: "Submitted",
};


const EVENT_WORD = { approve: "an approval", comment: "a comment review" } as const;

type Drafted = PeerReview & { draft: NonNullable<PeerReview["draft"]> };

/** The review's text and the two presses that send it to GitHub, each taking a second press that names what it writes. */
function SendReview({ review, body, setBody, kept }: { review: Drafted; body: string; setBody: (body: string) => void; kept: boolean[] }) {
  const rpc = useRpc<typeof rpcContract>();
  const { draft } = review;
  const press = useAct();
  const { pending, error } = press;
  const armed = press.armedOn("approve") ? "approve" : press.armedOn("comment") ? "comment" : null;
  const mustKept = draft.comments.some((comment, index) => comment.weight === "must" && kept[index]);
  const act = (event: "approve" | "comment") =>
    press.confirm(() => rpc.call("review_submit", { url: review.url, event, body: body.trim(), kept }), { key: event });
  const count = kept.filter(Boolean).length;
  const hintOf = (event: "approve" | "comment") =>
    `This writes to GitHub as ${review.source.login || "you"}: ${EVENT_WORD[event]} with ${count} ${count === 1 ? "comment" : "comments"}. Press again to confirm.`;
  return (
    <>
      <Section label={`Claude recommends: ${draft.verdict === "approve" ? "approve" : "comment, not approve"}`}>
        <NoteField value={body} onChange={(event) => setBody(event.target.value)} aria-label="The review's text" />
      </Section>
      <div className={cn("flex flex-col", space.gap[2])}>
        {mustKept ? <Text as="p" ink={2}>A comment marked Must change is kept, so this review cannot approve.</Text> : null}
        {/* Both hints lie in one cell at all times, the one armed in view: arming either press moves nothing at any width. */}
        {error ? (
          <ConfirmHint armed text={null} error={error} />
        ) : (
          <p aria-hidden={armed === null} className={cn("grid", type.body, ink[2])}>
            {(["comment", "approve"] as const).map((event) => (
              <span key={event} aria-hidden={armed !== event} className={cn("col-start-1 row-start-1", armed !== event && "invisible")}>
                {hintOf(event)}
              </span>
            ))}
          </p>
        )}
        <ButtonBar>
          <Button armed={armed === "comment"} pending={press.pendingOn("comment")} disabled={pending} onClick={() => act("comment")}>
            Comment
          </Button>
          <Button armed={armed === "approve"} pending={press.pendingOn("approve")} disabled={pending || mustKept} onClick={() => act("approve")}>
            Approve
          </Button>
        </ButtonBar>
      </div>
    </>
  );
}

/** The drafted comments, each kept or dropped by a press until the review is submitted. */
function DraftComments({ comments, kept, done, onToggle }: { comments: readonly PeerComment[]; kept: readonly boolean[]; done: boolean; onToggle: (index: number) => void }) {
  return (
    <div className={cn("flex flex-col", space.gap[1])}>
      {comments.map((comment, index) => (
        <ChoiceRow
          key={index}
          role="checkbox"
          aria-checked={kept[index]}
          locked={done}
          onClick={() => onToggle(index)}
          className={kept[index] ? "opacity-100" : "opacity-55"}
        >
          <KeepMark kept={kept[index] ?? true} />
          <span className="min-w-0 flex-1">
            <span className={cn("flex flex-wrap items-center", space.gap[2], type.label)}>
              <span className={comment.weight === "must" ? cn("font-semibold", tone.warn) : ink[2]}>{WEIGHT_WORD[comment.weight]}</span>
              <span className={cn("min-w-0 [overflow-wrap:anywhere]", type.code, ink[2])}>
                {comment.path}:{comment.line}
              </span>
            </span>
            <span className={cn("block [&_p]:m-0", ink[1], !kept[index] && "line-through")}>
              <Markdown content={comment.body} />
            </span>
          </span>
        </ChoiceRow>
      ))}
    </div>
  );
}

/** What was submitted: an approval or a comment review, and with how many comments. */
function SubmittedLine({ submitted }: { submitted: PeerReview["submitted"] }) {
  return (
    <p className={cn("flex items-center", space.gap[2], type.body, tone.ok)}>
      <Icon name="CircleCheck" aria-hidden="true" className="size-3.5" />
      {submitted?.event === "approve" ? "Approved" : "Commented"} with {submitted?.comments ?? 0}{" "}
      {submitted?.comments === 1 ? "comment" : "comments"}.
    </p>
  );
}

function Draft({ review }: { review: Drafted }) {
  const { draft } = review;
  const [body, setBody] = useState(draft.body);
  const [kept, setKept] = useState(() => draft.comments.map(() => true));
  const done = review.status === "submitted";
  return (
    <div data-draft="" className={cn("flex flex-col", space.pt[3], space.gap[4], line.top)}>
      <Pane
        goalLabel="What it does"
        goal={<Text as="p">{draft.does}</Text>}
        band={done ? { label: "Submitted", tone: "success" } : { tone: "attention" }}
        final={
          done
            ? null
            : { question: "Send this review, with the comments you keep?", action: <SendReview review={review} body={body} setBody={setBody} kept={kept} /> }
        }
        status={done ? <SubmittedLine submitted={review.submitted} /> : null}
        shown={sectionsOf(REVIEW_SECTIONS, draft)}
        draw={{
          comments: () => (
            <DraftComments
              comments={draft.comments}
              kept={kept}
              done={done}
              onToggle={(index) => setKept((current) => current.map((each, at) => (at === index ? !each : each)))}
            />
          ),
          unchecked: () => (
            <Lines>
              {draft.unchecked.map((text, index) => (
                <Line key={index} mark={<Icon name="AlertTriangle" aria-hidden="true" className={cn("size-3.5", tone.warn)} />}>
                  {text}
                </Line>
              ))}
            </Lines>
          ),
          checked: () => (
            <Lines>
              {draft.checked.map((text, index) => (
                <Line key={index} mark={<Icon name="Check" aria-hidden="true" className={cn("size-3.5", tone.ok)} />}>
                  {text}
                </Line>
              ))}
            </Lines>
          ),
        }}
      />
    </div>
  );
}

/** How closely to read it: who would notice a mistake, and the problem and its solution. */
function Triage({ triage }: { triage: PeerTriage }) {
  return (
    <div className={cn("flex flex-col", space.pl[4], type.body)}>
      <p className={ink[2]}>Reaches: {triage.reach}</p>
      <p className={ink[1]}>{triage.problem}</p>
      <p className={ink[1]}>{triage.solution}</p>
    </div>
  );
}

function ReviewCard({ review }: { review: ListedReview }) {
  const rpc = useRpc<typeof rpcContract>();
  const navigate = useBbNavigate();
  const press = useAct();
  const draft = review.draft;
  const state = review.state;
  // A session that failed or stopped with no draft drafts nothing more: the review is drafted again.
  const stalled = groupOf(state) === "stopped";
  const working = groupOf(state) === "drafting";
  return (
    <Card
      as="li"
      // A review waits on the user's press for a draft to send, a question, or Draft again.
      waits={isYourMove(state)}
      title={
        <>
          <a href={review.url} target="_blank" rel="noreferrer" className={cn(LINK, "no-underline hover:underline [overflow-wrap:anywhere]")}>
            {review.title}
          </a>
          <span className={cn(space.ml[2], type.label, type.mono, ink[3])}>#{review.number}</span>
        </>
      }
    >
      <div className={cn("flex flex-wrap items-center", space.gapX[2], space.gapY[1], type.body, ink[2])}>
        {review.triage ? <Tag tone={review.triage.door === "one-way" ? "warn" : "other"}>{review.triage.door}</Tag> : null}
        <RepoChip name={review.repo} />
        <span>by {review.author}</span>
        {review.updatedAt ? <span className={type.mono}>{ago(Date.parse(review.updatedAt))}</span> : null}
        {review.isDraft ? <span>draft</span> : null}
        {review.requested ? null : <span>no longer asks for your review</span>}
        {STATE_LINE[state] && !working ? <span className={isYourMove(state) ? ink[1] : undefined}>{STATE_LINE[state]}</span> : null}
        {review.threadId ? <TextLink onClick={() => navigate.toThread(review.threadId ?? "")}>Open its session</TextLink> : null}
      </div>
      {review.triage ? <Triage triage={review.triage} /> : null}
      <Failed reason={press.error} />
      <div>
        {state === REVIEW_STATE.ask || stalled ? (
          <Button pending={press.pending} disabled={press.pending} onClick={() => press.run(() => rpc.call("review_draft", { url: review.url }))}>
            {stalled ? "Draft again" : "Draft the review"}
          </Button>
        ) : working ? (
          <span className={cn("flex items-center", space.gap[2], type.body, state === REVIEW_STATE.asksYou ? ink[1] : ink[2])}>
            {state === REVIEW_STATE.asksYou ? (
              <Icon name="CircleQuestion" aria-hidden="true" className={cn("size-3.5", tone.you)} />
            ) : (
              <Icon name="Spinner" aria-hidden="true" className="size-3.5 animate-spin" />
            )}
            {STATE_LINE[state]}
          </span>
        ) : draft ? (
          // Keyed by the status, the fold opens again when a draft comes to wait on the user.
          <Disclosure key={review.status} label="The drafted review" defaultOpen={review.status === "waiting"}>
            <Draft review={{ ...review, draft }} />
          </Disclosure>
        ) : null}
      </div>
    </Card>
  );
}

/** One group of cards under its label and count. A group with no card shows nothing. */
function Group({ label, reviews }: { label: string; reviews: ListedReview[] }) {
  if (reviews.length === 0) return null;
  return (
    <Section label={label} trailing={reviews.length}>
      <ul className={cn("flex flex-col", space.gap[2])}>
        {reviews.map((review) => (
          <ReviewCard key={review.url} review={review} />
        ))}
      </ul>
    </Section>
  );
}

export function ReviewsPage() {
  const { reviews, problems, reading, refresh } = useReviews();
  if (reviews === null && !reading && problems.length > 0) {
    return <ReadFailed what="The reviews" why={problems.join(" ")} onRetry={refresh} className={space.m[6]} />;
  }
  const listed = reviews ?? [];
  const inGroup = (group: ReviewGroup) => listed.filter((review) => groupOf(review.state) === group);
  // What waits on the user's press comes first: a draft to send, then a review whose session stopped with none.
  const drafted = inGroup("drafted");
  const stopped = inGroup("stopped");
  const drafting = inGroup("drafting");
  // How closely to read a request decides its group: a one-way door first, one not triaged last.
  const asked = inGroup("asked");
  const oneWay = asked.filter((review) => review.triage?.door === "one-way");
  const twoWay = asked.filter((review) => review.triage?.door === "two-way");
  const untriaged = asked.filter((review) => !review.triage);
  const done = inGroup("submitted");
  return (
    <div className={cn("mx-auto flex h-full w-full max-w-3xl flex-col overflow-y-auto", space.page, space.gap[4])}>
      <header className={cn("flex flex-wrap items-start", space.gap[3])}>
        <div className={cn("flex min-w-0 flex-1 basis-60 flex-col", space.gap[1])}>
          <h1 className={cn(type.goal, ink[1])}>Reviews</h1>
          <Text as="p" ink={2}>
            Pull requests that ask for your review. Claude drafts each one; you approve or comment.
          </Text>
        </div>
        <Button kind="quiet" pending={reading} disabled={reading} onClick={refresh}>
          <Icon name="RotateCcw" aria-hidden="true" className="size-3.5" />
          Read GitHub again
        </Button>
      </header>
      {/* A source GitHub did not answer for: its whole reason, wrapped, as a phone shows no hover. */}
      {problems.map((problem, index) => (
        <p key={index} role="alert" className={cn("[overflow-wrap:anywhere]", space.row, radius.box, line.bad, type.body, tone.bad)}>
          Not read: {problem}
        </p>
      ))}
      {drafted.length + stopped.length + drafting.length + asked.length === 0 ? (
        <EmptyState className={space.py[4]}>{reading ? "Reading GitHub…" : "No pull request asks for your review."}</EmptyState>
      ) : null}
      <Group label="Drafted" reviews={drafted} />
      <Group label="Stopped" reviews={stopped} />
      <Group label="Drafting" reviews={drafting} />
      <Group label="One-way doors" reviews={oneWay} />
      <Group label="Two-way doors" reviews={twoWay} />
      <Group label="Not triaged yet" reviews={untriaged} />
      <Group label="Submitted" reviews={done} />
    </div>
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
