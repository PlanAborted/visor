// The replies to a review on the Land tab, to read: a task's replies wait on their sheet (asks/post.tsx), and stand here
// once they are posted, sent back or withdrawn, or when the task closed first. Each comment has its reply, with the
// corrections of the pull request's description after them. Once posted, the list folds into one line that says what went out.
import { useRpc } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import type { Correction, RepliesArtifact, Reply, Reviewer, SlackColleague } from "../model";
import { reviewerLabel } from "../read/people";
import { useRead } from "./data";
import { postedLine } from "./fold";
import { withdrawnLine } from "./sections";
import { Avatar, change, Disclosure, Failed, FilePath, ink, Markdown, radius, Section, space, surface, Text, type } from "./ui";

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

/** One reply under the comment it answers; struck when the user left it out. It draws what GitHub does, as it is posted as written. */
function ReplyCard({ reply, people, kept }: { reply: Reply; people: readonly SlackColleague[]; kept: boolean }) {
  return (
    <li className={cn("flex min-w-0 flex-col", space.gap[2], !kept && "opacity-55")}>
      {reply.reviewer ? <ReviewerLine reviewer={reply.reviewer} people={people} /> : null}
      <span>
        <FilePath path={reply.where} />
      </span>
      <span className={cn(space.px[2], space.py[1], radius.box, surface.box, type.label, ink[2])}>{reply.comment}</span>
      <div className={cn("flex min-w-0 flex-col", space.gap[1], space.px[3], !kept && "line-through")}>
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

/** The replies of a task as they stand on the Land tab, to read: the ones that wait are on their sheet. */
export function Replies({ artifact }: { artifact: RepliesArtifact }) {
  const rpc = useRpc<typeof rpcContract>();
  // A reviewer is named from the people list once it is read; until then by GitHub, and a failed read says so.
  const read = useRead(() => rpc.call("people_list", {}), [rpc]);
  const people = read.at === "ready" ? read.data : [];
  const { replies, description: corrections } = artifact.body;
  const peopleFailed = read.at === "failed" && replies.some((reply) => reply.reviewer) ? `The people list did not load, so reviewers show by their GitHub name: ${read.why}` : null;
  const withdrawn = withdrawnLine(artifact);
  const kept = replies.map((_, index) => artifact.kept[index] !== false);
  const list = (
    <div className={cn("flex flex-col", space.gap[4])}>
      {replies.length > 0 ? (
        <ul className={cn("flex flex-col", space.gap[2])}>
          {peopleFailed ? (
            <li>
              <Failed reason={peopleFailed} />
            </li>
          ) : null}
          {replies.map((reply, index) => (
            <ReplyCard key={reply.thread} reply={reply} people={people} kept={kept[index]!} />
          ))}
        </ul>
      ) : null}
      {/* Alone, the corrections stand under the section's own label, which names them already. */}
      {corrections.length > 0 ? <Corrections corrections={corrections} label={replies.length === 0 ? null : artifact.described ? "Corrected in the description" : "To correct in the description"} /> : null}
    </div>
  );
  // Posted replies are spent: one line says what went out, and opens on them.
  if (artifact.status === "approved") {
    const count = kept.filter(Boolean).length;
    // Posting resolved each conversation whose reply asked the reviewer nothing back.
    const closed = replies.filter((reply, index) => kept[index] && !reply.asks).length;
    return <Disclosure label={<span className={cn(type.body, ink[2])}>{postedLine(count, replies.length - count, closed, corrections.length > 0)}</span>}>{list}</Disclosure>;
  }
  return (
    <>
      {list}
      {artifact.status === "sent-back" && artifact.note ? <p className={cn(type.label, ink[2])}>You asked: {artifact.note}</p> : null}
      {withdrawn ? <Text as="p" role="label" ink={2}>{withdrawn}</Text> : null}
    </>
  );
}
