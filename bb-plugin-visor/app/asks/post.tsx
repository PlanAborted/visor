// The replies to a review on the sheet: each comment with its reply, which the user keeps or leaves out, and the
// corrections of the pull request's description. Posting is a one-way act: the user ticks the pull request, then
// presses. Anything that changes what goes out takes the tick away.
import { useState } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../../server";
import { userPhaseSince } from "../../read/overview";
import type { RepliesArtifact, Reply, SlackColleague, Task } from "../../model";
import { placeSaid, postWords } from "../../read/going";
import { reviewerLabel } from "../../read/people";
import { usePeople } from "../data";
import { Button, change, Failed, Letter, Letters, Markdown, SheetBar, SheetPart, Sheet, TargetRow, QuietPress, TickFirst, useAct } from "../ui";
import { ChangesBar } from "./changes";
import { OthersSee, useQuietLine, useWorkName } from "./parts";
import type { AskSheet } from "./sheet";

/** Who wrote the comment, and where it stands. */
const headSaid = (reply: Reply, people: readonly SlackColleague[]): string =>
  reply.reviewer ? `${reviewerLabel(people, reply.reviewer).name}, on ${placeSaid(reply.where)}` : placeSaid(reply.where);

function PostSheet({ threadId, task, artifact }: { threadId: string; task: Task; artifact: RepliesArtifact }) {
  const rpc = useRpc<typeof rpcContract>();
  // A reviewer is named from the people list once it is read; until then by GitHub, and a failed read says so.
  const { people, failed } = usePeople();
  const { replies, description } = artifact.body;
  const [kept, setKept] = useState(() => replies.map((_, index) => artifact.kept[index] !== false));
  // What the ticked row said: when it says something else, the tick no longer stands.
  const [tickedOn, setTickedOn] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const press = useAct();
  const quiet = useQuietLine("Replies to a review", userPhaseSince(task), <OthersSee many />);
  const words = postWords(artifact, kept, task.opened, people, useWorkName(threadId, task));
  const row = `${words.target}\n${words.follows}`;
  const ticked = tickedOn === row;
  const decide = (decision: "approve" | "send-back", note: string | null, showId?: string) =>
    rpc.call("replies_decide", { threadId, version: artifact.version, decision, kept, note, ...(showId ? { showId } : {}) });
  const keep = (index: number, value: boolean) => {
    setKept((now) => now.map((each, at) => (at === index ? value : each)));
    setTickedOn(null);
  };
  // The tick is spent by its press: a post that failed is ticked again before another try.
  const post = () => {
    setTickedOn(null);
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
                answers={reply.comment}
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
                <Markdown sheet content={reply.reply} />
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
                <Letter key={was} answers={<span className={change.removed}>{was.trim()}</span>}>
                  {now.trim() === "" ? "Taken out" : <span className={cn("whitespace-pre-wrap", change.added)}>{now.trim()}</span>}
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
            target={<TargetRow label="Goes to" name={words.target} detail="On GitHub, under your name." ticked={ticked} locked={press.pending || words.refusal !== null} onTick={(on) => setTickedOn(on ? row : null)} />}
            lines={[words.refusal ?? words.follows]}
            error={press.error}
            quiet={
              <Button kind="quiet" disabled={press.pending} onClick={() => (press.reset(), setTickedOn(null), setAsking(true))}>
                Ask for changes
              </Button>
            }
          >
            {ticked || press.pending ? (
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
