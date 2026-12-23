// The replies to a review: the list of them, which the Land tab shows once they are decided, and the card that decides
// them in the chief's On you. While they wait, the Land tab draws them on the sheet (asks/post.tsx). Each comment has the reply drafted for it; the user
// keeps or drops each, then posts the kept ones, which also pushes the
// commits behind them and resolves each conversation whose reply asks nothing back. The corrections of the pull
// request's description go out with them. Once posted, the list folds into one line that says what went out.
import { useState, type ReactNode } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import type { Correction, RepliesArtifact, Reply, Reviewer, SlackColleague } from "../model";
import { reviewerLabel } from "../read/people";
import { useRead, useTaskClosed } from "./data";
import { DecideBar } from "./frame";
import { postedLine } from "./fold";
import { withdrawnLine } from "./sections";
import { Avatar, change, ChoiceRow, Disclosure, Failed, FilePath, ink, KeepMark, Markdown, radius, Section, space, surface, Text, type } from "./ui";

/**
 * Who wrote the comment a reply answers: their GitHub picture, with their name and role from the people list when their
 * login is on it, else their GitHub name and login.
 */
function ReviewerLine({ reviewer, people }: { reviewer: Reviewer; people: readonly SlackColleague[] }) {
  const { name, role, login } = reviewerLabel(people, reviewer);
  return (
    <span className={cn("flex min-w-0 items-center", space.gap[2])}>
      <Avatar name={name} src={reviewer.avatar} small />
      <span className={cn("min-w-0 [overflow-wrap:anywhere]", type.ask, ink[1])}>
        {name}
        {role ? <span className={cn("font-normal", ink[3])}> · {role}</span> : null}
        {login ? <span className={cn("font-normal", ink[3])}> @{login}</span> : null}
      </span>
    </span>
  );
}

/** What a press sends, as one sentence: "Pushes the branch to GitHub, posts the reply, and resolves 1 conversation". */
const IN_WORDS = new Intl.ListFormat("en", { type: "conjunction" });

/** What happens to one reply: posted, or not. */
type Fate = "post" | "drop";

function ReplyCard({
  reply,
  people,
  fate,
  locked,
  onFate,
}: {
  reply: Reply;
  people: readonly SlackColleague[];
  fate: Fate;
  locked: boolean;
  onFate: (fate: Fate) => void;
}) {
  // One checkbox row per reply: kept, the reply under it is posted.
  return (
    <li className={cn("flex min-w-0 flex-col", space.gap[2])}>
      <ChoiceRow
        role="checkbox"
        aria-checked={fate === "post"}
        aria-label="Post this reply"
        chosen={fate === "post"}
        locked={locked}
        onClick={() => onFate(fate === "post" ? "drop" : "post")}
        className={cn(space.py[2], fate === "drop" && "opacity-55")}
      >
        <KeepMark kept={fate === "post"} />
        <span className={cn("flex min-w-0 flex-1 flex-col", space.gap[2])}>
          {reply.reviewer ? <ReviewerLine reviewer={reply.reviewer} people={people} /> : null}
          <span>
            <FilePath path={reply.where} />
          </span>
          <span className={cn(space.px[2], space.py[1], radius.box, surface.box, type.label, ink[2])}>{reply.comment}</span>
        </span>
      </ChoiceRow>
      {/* Outside the press, as the reply can hold a link of its own. It draws what GitHub will, as it is posted as written. */}
      <div className={cn("flex min-w-0 flex-col", space.gap[1], space.px[3], fate === "drop" && "line-through opacity-55")}>
        <Markdown content={reply.reply} />
        {reply.asks ? <span className={cn(type.label, ink[2])}>Asks the reviewer back: the conversation stays open.</span> : null}
      </div>
    </li>
  );
}

/** Each passage of the pull request's description that is no longer true: what it says, struck, over its corrected text. */
function Corrections({ corrections, label }: { corrections: readonly Correction[]; label: string | null }) {
  return (
    <Section label={label}>
      <ul className={cn("flex flex-col", space.gap[2])}>
        {corrections.map(({ was, now }) => (
          <li key={was} className={cn("flex min-w-0 flex-col whitespace-pre-wrap [overflow-wrap:anywhere]", space.gap[1], space.px[2], space.py[1], radius.box, surface.box, type.body)}>
            <span className={change.removed}>{was.trim()}</span>
            {now.trim() === "" ? <span className={ink[3]}>Taken out</span> : <span className={change.added}>{now.trim()}</span>}
          </li>
        ))}
      </ul>
    </Section>
  );
}

/**
 * The replies of a task, as two parts of the Land tab: the list of
 * them, drawn under its section's label, and the decision that posts them. Both are null when the
 * task has no replies; the decision is null once they are posted.
 */
export function useReplies(threadId: string, artifact: RepliesArtifact | null): { section: ReactNode; footer: ReactNode } {
  const rpc = useRpc<typeof rpcContract>();
  // A reviewer is named from the people list once it is read; until then by GitHub, and a failed read says so.
  const read = useRead(() => rpc.call("people_list", {}), [rpc]);
  const people = read.at === "ready" ? read.data : [];
  const replies = artifact?.body.replies ?? [];
  const closed = useTaskClosed(threadId);
  const peopleFailed = read.at === "failed" && replies.some((reply) => reply.reviewer) ? `The people list did not load, so reviewers show by their GitHub name: ${read.why}` : null;
  const drafted = replies.map((_, index): Fate => (artifact?.kept[index] === false ? "drop" : "post")).join(",");
  const [fates, setFates] = useState<Fate[]>(drafted === "" ? [] : (drafted.split(",") as Fate[]));
  const resetKey = `${artifact?.version}:${artifact?.status}:${drafted}`;
  const [seen, setSeen] = useState(resetKey);
  if (seen !== resetKey) {
    setSeen(resetKey);
    setFates(drafted === "" ? [] : (drafted.split(",") as Fate[]));
  }
  if (!artifact) return { section: null, footer: null };
  // A closed task's session takes no decision: the replies stay to read, with no press.
  const waiting = artifact.status === "waiting" && !closed;
  const withdrawn = withdrawnLine(artifact);
  const kept = replies.map((_, index) => fates[index] !== "drop");
  const count = kept.filter(Boolean).length;
  // Posting resolves each conversation whose reply asks the reviewer nothing back.
  const closing = replies.filter((reply, index) => kept[index] && !reply.asks).length;
  const corrections = artifact.body.description;
  const cards = (
    <ul className={cn("flex flex-col", space.gap[2])}>
      {peopleFailed ? (
        <li>
          <Failed reason={peopleFailed} />
        </li>
      ) : null}
      {replies.map((reply, index) => (
        <ReplyCard
          key={reply.thread}
          reply={reply}
          people={people}
          fate={fates[index] ?? "post"}
          locked={!waiting}
          onFate={(value) => setFates((current) => replies.map((_, at) => (at === index ? value : (current[at] ?? "post"))))}
        />
      ))}
    </ul>
  );
  // Alone, the corrections stand under the section's own label, which names them already.
  const correctionsLabel = replies.length === 0 ? null : artifact.described ? "Corrected in the description" : "To correct in the description";
  const list = (
    <div className={cn("flex flex-col", space.gap[4])}>
      {replies.length > 0 ? cards : null}
      {corrections.length > 0 ? <Corrections corrections={corrections} label={correctionsLabel} /> : null}
    </div>
  );
  const sends = [
    "Pushes the branch to GitHub",
    ...(corrections.length > 0 && !artifact.described ? ["corrects the pull request's description"] : []),
    ...(count > 0
      ? [`posts ${count === 1 ? "the reply" : `${count} replies`} on the pull request in your name`, `resolves ${closing === 1 ? "1 conversation" : `${closing} conversations`}`]
      : []),
  ];
  // Posted replies are spent: one line says what went out, and opens on them.
  const section =
    artifact.status === "approved" ? (
      <Disclosure label={<span className={cn(type.body, ink[2])}>{postedLine(count, replies.length - count, closing, corrections.length > 0)}</span>}>{list}</Disclosure>
    ) : (
      <>
        {list}
        {artifact.status === "sent-back" && artifact.note ? <p className={cn(type.label, ink[2])}>You asked: {artifact.note}</p> : null}
        {withdrawn ? <Text as="p" role="label" ink={2}>{withdrawn}</Text> : null}
      </>
    );
  const footer = waiting ? (
    <DecideBar
      key={`replies${artifact.version}`}
      approveLabel={count === 0 && corrections.length > 0 ? "Correct the description" : count === 1 ? "Post 1 reply" : `Post ${count} replies`}
      approveBlocked={count === 0 && corrections.length === 0 ? "Every reply is dropped. Keep one to post, or send them back." : null}
      confirm={`${IN_WORDS.format(sends)}. Press again to confirm.`}
      showIn={threadId}
      onDecide={(decision, note, showId) =>
        rpc.call("replies_decide", { threadId, version: artifact.version, decision, kept, note, ...(showId ? { showId } : {}) })
      }
    />
  ) : null;
  return { section, footer };
}

/** The post as a card of its own in On you: each reply, kept or dropped, each correction of the description, and the press that posts them. */
export function PostCard({ threadId, artifact }: { threadId: string; artifact: RepliesArtifact }) {
  const { section, footer } = useReplies(threadId, artifact);
  return (
    <div className={cn("flex flex-col", space.gap[4])}>
      {section}
      {footer}
    </div>
  );
}
