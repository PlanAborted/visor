// A colleague's pull request on the sheet. A review Claude drafted asks: its comments, each kept or left out, the text the
// author reads first, and what was read. It goes to GitHub in the user's name, so the user ticks the pull request, then
// presses. Every other state is a calm sheet: what the pull request is about, and what follows.
import { useState } from "react";
import { useBbNavigate, useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import { REVIEW_STATE, type ListedReview, type PeerComment, type PeerDraft, type PeerReview, type PeerTriage } from "../model";
import { nameOf } from "../read/people";
import { groupOf } from "../read/review";
import { pullSaid, REVIEW_SAID, reviewQuestion, reviewRow, sendWords, sentSaid, type ReviewEvent } from "../read/reviewsheets";
import { agoAt, whenSaid } from "../read/time";
import { othersSee, warned } from "./asks/parts";
import { TickedPress, useTick } from "./asks/ticked";
import { useMinute, usePeople } from "./data";
import { useDraft } from "./draft";
import { Button, ClaimRow, Claims, Letter, Letters, Markdown, NoteField, OwnWordsPress, QuietPress, Sheet, SheetAnchor, SheetBar, SheetFoot, SheetLink, SheetPart, SheetSays, useAct, WayLinks, type FoldPart } from "./ui";

type Drafted = ListedReview & { draft: PeerDraft };

const WEIGHT_SAID: Record<PeerComment["weight"], string> = { must: "Must change", should: "Should change", note: "A remark" };
const NOT_UNDONE = "A revert does not undo a mistake";

/** What the quiet line says of the pull request, after the kind of ask when it asks. */
function useAbout(review: PeerReview, kind: string | null, who: string): string[] {
  const now = useMinute();
  const at = review.updatedAt ? agoAt(Date.parse(review.updatedAt), now) : null;
  return [kind, `${pullSaid(review)}, by ${who}`, at, review.isDraft ? "still a draft" : null, review.requested ? null : "no longer asks for your review"].filter((part) => part !== null);
}

/** The problem, what the pull request does about it, and who would notice a mistake. */
function About({ triage }: { triage: PeerTriage }) {
  return (
    <Claims>
      <ClaimRow state="said" claim={triage.problem} proof="The problem" />
      <ClaimRow state="said" claim={triage.solution} proof="What it does about it" />
      <ClaimRow state="said" claim={triage.reach} proof="Who would notice a mistake" />
    </Claims>
  );
}
const aboutPart = (triage: PeerTriage | null): FoldPart | null => (triage ? { title: "What it is about", body: <About triage={triage} /> } : null);

/** Where a comment stands: its file and line, which open the changed files on GitHub, and the folder under it. */
function CommentPlace({ url, comment }: { url: string; comment: PeerComment }) {
  return <SheetAnchor href={`${url}/files`}>{comment.path.split("/").pop()}, line {comment.line}</SheetAnchor>;
}
const folderOf = (path: string): string | null => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : null);

/** What the user changed on a draft and did not send yet: kept on this device, and only while Claude's draft is the same one. */
interface Edits {
  of: string;
  body: string;
  left: number[];
  wants: ReviewEvent;
}
function useEdits(url: string, draft: PeerDraft): [Edits, (change: Partial<Edits>) => void, () => void] {
  const [held, hold, forget] = useDraft(`visor.review:${url}`);
  const of = signOf(draft);
  const fresh: Edits = { of, body: draft.body, left: [], wants: draft.verdict };
  const read = held === "" ? null : (JSON.parse(held) as Edits);
  const edits = read?.of === of ? read : fresh;
  return [edits, (change) => hold(JSON.stringify({ ...edits, ...change })), forget];
}
/** All that tells one draft from another. */
export const signOf = (draft: PeerDraft): string => JSON.stringify([draft.verdict, draft.body, draft.comments]);

/** The ways out of the sheet: the pull request itself, and the chat where Claude read it. */
function Ways({ review: { url, threadId } }: { review: PeerReview }) {
  const navigate = useBbNavigate();
  return <WayLinks><SheetAnchor href={url}>Open it on GitHub</SheetAnchor>{threadId ? <SheetLink onClick={() => navigate.toThread(threadId)}>Open the chat where Claude read it</SheetLink> : null}</WayLinks>;
}

function DraftedSheet({ review }: { review: Drafted }) {
  const rpc = useRpc<typeof rpcContract>();
  const { people } = usePeople();
  const { draft, triage } = review;
  const who = nameOf(people, review.author);
  const [edits, change, forget] = useEdits(review.url, draft);
  const [editing, setEditing] = useState(false);
  const press = useAct();
  const isKept = (index: number) => !edits.left.includes(index);
  const kept = draft.comments.filter((_, index) => isKept(index));
  const words = sendWords(review, who, edits.wants, edits.body, kept);
  // The tick stands for the text, the comments and the verb: any change of them takes it away.
  const tick = useTick(words.refusal ? null : words.target);
  const quiet = useAbout(review, "Review to send", who);
  const send = async () => {
    await rpc.call("review_submit", { url: review.url, event: words.event, body: edits.body.trim(), kept: draft.comments.map((_, index) => isKept(index)) });
    forget();
  };
  return (
    <Sheet
      quiet={[...quiet, ...(triage?.door === "one-way" ? [warned(NOT_UNDONE)] : []), othersSee()]}
      question={reviewQuestion({ ...draft, verdict: words.event, comments: kept }, who)}
      why={draft.does}
      choice={
        draft.comments.length > 0 ? (
          <Letters>
            {draft.comments.map((comment, index) => (
              <Letter
                key={index}
                title={WEIGHT_SAID[comment.weight]}
                out={!isKept(index)}
                side={<CommentPlace url={review.url} comment={comment} />}
                shows={folderOf(comment.path)}
                action={
                  <QuietPress disabled={press.pending} aria-label={`${isKept(index) ? "Leave out" : "Put back"} the comment on ${comment.path}, line ${comment.line}`} onClick={() => change({ left: isKept(index) ? [...edits.left, index] : edits.left.filter((each) => each !== index) })}>
                    {isKept(index) ? "Leave this one out" : "Put it back"}
                  </QuietPress>
                }
              >
                <Markdown content={comment.body} />
              </Letter>
            ))}
          </Letters>
        ) : null
      }
      proof={
        <>
          <SheetPart label={`What ${who} reads first`}>
            <Letters>
              <Letter side={words.event === "approve" ? "An approval" : "Not an approval"} shows={words.other === null ? "A comment that must change holds it back." : null}>
                {editing ? <NoteField autoFocus whole value={edits.body} disabled={press.pending} onChange={(event) => change({ body: event.target.value })} aria-label="The review's text" /> : <Markdown content={edits.body} />}
                <OwnWordsPress disabled={press.pending} onClick={() => setEditing(!editing)} icon={editing ? "Check" : "Edit"}>{editing ? "Keep this text" : "Edit the text"}</OwnWordsPress>
              </Letter>
            </Letters>
          </SheetPart>
          <SheetPart label="What Claude read">
            <Claims>
              {draft.unchecked.map((text) => <ClaimRow key={text} state="unchecked" claim={text} proof="Not checked" />)}
              {draft.checked.map((text) => <ClaimRow key={text} claim={text} />)}
            </Claims>
          </SheetPart>
        </>
      }
      behind={[aboutPart(triage)]}
      end={<Ways review={review} />}
      bar={
        <SheetBar
          target={tick.row(press.pending)}
          lines={[words.refusal ?? words.follows]}
          error={press.error}
          quiet={words.other === null ? null : <Button kind="quiet" disabled={press.pending} onClick={() => change({ wants: words.other! })}>{words.other === "approve" ? "Approve instead" : "Only comment"}</Button>}
        >
          {words.refusal ? <Button aria-disabled="true">{words.press}</Button> : <TickedPress tick={tick} label={words.press} press={press} act={send} />}
        </SheetBar>
      }
    />
  );
}

/** The foot of a review nothing is drafted for: the press that starts Claude on it, the way to its question, or that nothing is asked. */
function CalmBar({ review }: { review: ListedReview }) {
  const rpc = useRpc<typeof rpcContract>();
  const navigate = useBbNavigate();
  const press = useAct();
  const { state, threadId } = review;
  if (state === REVIEW_STATE.asksYou && threadId) return <SheetFoot sign="you" onClick={() => navigate.toThread(threadId)}>Answer Claude in its chat</SheetFoot>;
  const again = groupOf(state) === "stopped";
  if (state !== REVIEW_STATE.ask && !again) return <SheetSays says="Nothing here needs you. The review comes to you once it is written." />;
  return (
    <SheetBar lines={["Claude reads the code and writes a review for you. Nobody else sees it."]} error={press.error}>
      <Button kind="primary" pending={press.pending} disabled={press.pending} onClick={() => press.run(() => rpc.call("review_draft", { url: review.url }))}>{again ? "Let Claude read it again" : "Let Claude read it"}</Button>
    </SheetBar>
  );
}

function CalmSheet({ review }: { review: ListedReview }) {
  const { people } = usePeople();
  const now = useMinute();
  const who = nameOf(people, review.author);
  const { submitted, triage } = review;
  const quiet = useAbout(review, null, who);
  const sent = review.state === REVIEW_STATE.submitted;
  return (
    <Sheet
      calm
      sign={reviewRow(review, who).mark}
      quiet={[...quiet, ...(!sent && triage?.door === "one-way" ? [warned(NOT_UNDONE)] : [])]}
      question={review.title}
      why={sent ? `${sentSaid(submitted)}${submitted ? `, ${whenSaid(submitted.at, now)}` : ""}.` : `${REVIEW_SAID[review.state]}.`}
      proof={
        <>
          {sent && submitted && submitted.kept.length > 0 ? (
            <SheetPart label={`What ${who} got`}>
              <Letters>
                {submitted.kept.map((comment, index) => <Letter key={index} title={WEIGHT_SAID[comment.weight]} side={<CommentPlace url={review.url} comment={comment} />} shows={folderOf(comment.path)}><Markdown content={comment.body} /></Letter>)}
              </Letters>
            </SheetPart>
          ) : null}
          {!sent && triage ? <SheetPart label="What it is about"><About triage={triage} /></SheetPart> : null}
        </>
      }
      behind={sent ? [aboutPart(triage)] : []}
      end={sent ? null : <Ways review={review} />}
      bar={sent ? <SheetFoot href={review.url}>See it on GitHub</SheetFoot> : <CalmBar review={review} />}
    />
  );
}

/** One pull request, by its state. A new draft mounts anew, so no tick and no open text carries to it. */
export function ReviewSheet({ review }: { review: ListedReview }) {
  const { draft } = review;
  if (review.state === REVIEW_STATE.drafted && draft) return <DraftedSheet key={signOf(draft)} review={{ ...review, draft }} />;
  return <CalmSheet review={review} />;
}
