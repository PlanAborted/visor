// The replies to a review on the sheet: each comment with its reply, which the user keeps or leaves out, and the
// corrections of the pull request's description. Posting is a one-way act: the user ticks the pull request, then
// presses. Anything that changes what goes out takes the tick away.
import { useState } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../../server";
import { userPhaseSince } from "../../read/overview";
import type { RepliesArtifact, Reply, SlackColleague, Task } from "../../model";
import { placeSaid, postWords } from "../../read/going";
import { reviewerLabel } from "../../read/people";
import { usePeople } from "../data";
import { postedLine } from "../fold";
import { Button, change, Failed, Letter, Letters, Markdown, SheetBar, SheetPart, Sheet, QuietPress, TickFirst, useAct, type FoldPart } from "../ui";
import { ChangesBar } from "./changes";
import { othersSee, useQuietLine, useWorkName } from "./parts";
import type { AskSheet } from "./sheet";
import { useTick } from "./ticked";

/** Who wrote the comment, and where it stands. */
const headSaid = (reply: Reply, people: readonly SlackColleague[]): string =>
  reply.reviewer ? `${reviewerLabel(people, reply.reviewer).name}, on ${placeSaid(reply.where)}` : placeSaid(reply.where);

/** The replies once they wait no more: what went out, or what Claude drafted, on one row that opens on them. */
export function repliesPart(artifact: RepliesArtifact, people: readonly SlackColleague[]): FoldPart {
  const { replies, description } = artifact.body;
  const kept = replies.map((_, index) => artifact.kept[index] !== false);
  const posted = artifact.status === "approved";
  const count = kept.filter(Boolean).length;
  // Posting resolved each conversation whose reply asked the reviewer nothing back.
  const closed = replies.filter((reply, index) => kept[index] && !reply.asks).length;
  return {
    title: posted ? postedLine(count, replies.length - count, closed, description.length > 0) : "The replies Claude drafted",
    body: (
      <Letters>
        {replies.map((reply, index) => (
          <Letter key={reply.thread} head={headSaid(reply, people)} answers={<Markdown content={reply.comment} />} out={!kept[index]} side={reply.asks ? "It asks back" : null} shows={reply.change}>
            <Markdown content={reply.reply} />
          </Letter>
        ))}
        {description.map(({ was, now }) => (
          <Letter key={was} head={artifact.described ? "Corrected in the description" : "To correct in the description"} answers={<div className={change.removed}><Markdown content={was.trim()} /></div>}>
            {now.trim() === "" ? "Taken out" : <div className={change.added}><Markdown content={now.trim()} /></div>}
          </Letter>
        ))}
      </Letters>
    ),
  };
}

function PostSheet({ threadId, task, artifact }: { threadId: string; task: Task; artifact: RepliesArtifact }) {
  const rpc = useRpc<typeof rpcContract>();
  // A reviewer is named from the people list once it is read; until then by GitHub, and a failed read says so.
  const { people, failed } = usePeople();
  const { replies, description } = artifact.body;
  const [kept, setKept] = useState(() => replies.map((_, index) => artifact.kept[index] !== false));
  const [asking, setAsking] = useState(false);
  const press = useAct();
  const quiet = useQuietLine("Replies to a review", userPhaseSince(task), othersSee(true));
  const words = postWords(artifact, kept, task.opened, people, useWorkName(threadId, task));
  const tick = useTick({ label: "Goes to", name: words.target, detail: "On GitHub, under your name.", key: `${words.target}\n${words.follows}` });
  const decide = (decision: "approve" | "send-back", note: string | null, showId?: string) =>
    rpc.call("replies_decide", { threadId, version: artifact.version, decision, kept, note, ...(showId ? { showId } : {}) });
  const keep = (index: number, value: boolean) => {
    setKept((now) => now.map((each, at) => (at === index ? value : each)));
    tick.spend();
  };
  // The tick is spent by its press: a post that failed is ticked again before another try.
  const post = () => {
    tick.spend();
    press.run(() => decide("approve", null));
  };
  return (
    <Sheet
      quiet={quiet}
      question={words.question}
      why={words.why}
      choice={
        replies.length > 0 ? (
          <Letters>
            {failed && replies.some((reply) => reply.reviewer) ? (
              <li>
                <Failed reason={`The people list did not load, so reviewers show by their GitHub name: ${failed}`} />
              </li>
            ) : null}
            {replies.map((reply, index) => (
              <Letter
                key={reply.thread}
                head={headSaid(reply, people)}
                answers={<Markdown content={reply.comment} />}
                out={!kept[index]}
                side={reply.change === null ? "Nothing changed" : "Fixed in the code"}
                shows={[reply.change, reply.asks ? "It asks back." : null].filter((each) => each !== null).join(" ") || null}
                action={
                  <QuietPress disabled={press.pending} aria-label={`${kept[index] ? "Leave out" : "Put back"} the reply on ${reply.where}`} onClick={() => keep(index, !kept[index])}>
                    {kept[index] ? "Leave this one out" : "Put it back"}
                  </QuietPress>
                }
              >
                {/* As GitHub will draw it: it is posted as written. */}
                <Markdown content={reply.reply} />
              </Letter>
            ))}
          </Letters>
        ) : null
      }
      proof={
        description.length > 0 ? (
          <SheetPart label={artifact.described ? "Corrected in the description" : "To correct in the description"}>
            <Letters>
              {description.map(({ was, now }) => (
                <Letter key={was} answers={<div className={change.removed}><Markdown content={was.trim()} /></div>}>
                  {now.trim() === "" ? "Taken out" : <div className={change.added}><Markdown content={now.trim()} /></div>}
                </Letter>
              ))}
            </Letters>
          </SheetPart>
        ) : null
      }
      bar={
        asking ? (
          <ChangesBar threadId={threadId} press={press} sendBack={(note, showId) => decide("send-back", note, showId)} onClose={() => (press.reset(), setAsking(false))} />
        ) : (
          <SheetBar
            target={tick.row(press.pending || words.refusal !== null)}
            lines={[words.refusal ?? words.follows]}
            error={press.error}
            quiet={
              <Button kind="quiet" disabled={press.pending} onClick={() => (press.reset(), tick.spend(), setAsking(true))}>
                Ask for changes
              </Button>
            }
          >
            {tick.ticked || press.pending ? (
              <Button kind="primary" pending={press.pending} disabled={press.pending} onClick={post}>
                {words.press}
              </Button>
            ) : words.refusal ? (
              // Not faded: the line beside it says why it is shut.
              <Button aria-disabled="true">{words.press}</Button>
            ) : (
              <TickFirst />
            )}
          </SheetBar>
        )
      }
    />
  );
}

/** The replies that wait: each version mounted anew, so no tick and no kept reply carries to the next. */
export const post: AskSheet = ({ threadId, task }) => (task.replies?.status === "waiting" ? <PostSheet key={task.replies.version} threadId={threadId} task={task} artifact={task.replies} /> : null);
