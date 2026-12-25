// A message drafted to a colleague on the sheet: its text, which one press opens to edit, under the post it answers and beside what shows it is true. Sending is a
// one-way act: the user ticks where it goes, then presses. An edit takes the tick away.
import { useState } from "react";
import { experimental_showErrorToast, useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../../server";
import { userPhaseSince } from "../../read/overview";
import type { OutgoingArtifact, Task } from "../../model";
import { answeredPost, recipient, recipientInFull, UNNAMED } from "../../read/going";
import { slackPlain } from "../../read/slackmark";
import { Button, Letter, Letters, NoteField, OwnWordsPress, Sheet, SheetBar, SlackText, TickFirst, useAct } from "../ui";
import { othersSee, useQuietLine } from "./parts";
import type { AskSheet } from "./sheet";
import { useTick } from "./ticked";

/** The key of the press that ends the draft, beside Send's own. */
const DROP = "drop";

function SendSheet({ threadId, task, artifact }: { threadId: string; task: Task; artifact: OutgoingArtifact }) {
  const rpc = useRpc<typeof rpcContract>();
  const [text, setText] = useState(artifact.body.text);
  const [editing, setEditing] = useState(false);
  const press = useAct();
  const quiet = useQuietLine("Message to send", userPhaseSince(task), othersSee());
  const who = recipient(task, artifact.body);
  const answered = answeredPost(task, artifact);
  const empty = text.trim() === "";
  // The tick stands for the text and the post it answers: a new post there, or an edit, takes it away.
  const tick = useTick({ label: "Goes to", name: recipientInFull(task, artifact.body), detail: `${artifact.body.to}, on Slack.`, key: JSON.stringify([artifact.body.channel, artifact.body.thread, text, answered]) });
  const decide = (decision: "approve" | "drop") => rpc.call("outgoing_decide", { threadId, version: artifact.version, decision, text, note: null });
  // The tick is spent by its press: a send that failed is ticked again before another try. The draft leaves the task as
  // the send starts, and this sheet with it, so a toast says why it failed.
  const send = () => {
    tick.spend();
    press.run(() =>
      decide("approve").catch((error: unknown) => {
        experimental_showErrorToast({ error, fallbackMessage: "The message was not sent." });
        throw error;
      }),
    );
  };
  const sending = press.pendingOn();
  const why = [
    answered ? `${answered.author} ${answered.since ? "wrote after this was drafted" : answered.text.trimEnd().endsWith("?") ? "asked" : "wrote"}: ${slackPlain(answered.text)}` : null,
    artifact.adds ? `You already wrote there. This adds: ${artifact.adds}` : null,
  ].filter((each) => each !== null);
  return (
    <Sheet
      quiet={quiet}
      question={`Send this to ${who}?`}
      why={why.length > 0 ? why.map((each) => <p key={each}>{each}</p>) : null}
      proof={
        <Letters>
          <Letter large side="Is it true?" shows={artifact.shown} gap={artifact.unshown ?? (artifact.shown ? null : "Claude did not say what shows it.")}>
            {editing ? (
              <NoteField
                autoFocus
                whole
                value={text}
                disabled={press.pending}
                onChange={(event) => setText(event.target.value)}
                aria-label="The message"
              />
            ) : (
              <SlackText>{text}</SlackText>
            )}
            <OwnWordsPress disabled={press.pending} onClick={() => setEditing(!editing)} icon={editing ? "Check" : "Edit"}>{editing ? "Keep this text" : "Edit the text"}</OwnWordsPress>
          </Letter>
        </Letters>
      }
      bar={
        <SheetBar
          target={tick.row(press.pending || empty)}
          lines={[empty ? "The message is empty." : `${who === UNNAMED ? "An answer" : `What ${who} answers`} comes back to this task.`]}
          error={press.error}
          quiet={
            <Button kind="quiet" title="Claude writes no other message for this post." pending={press.pendingOn(DROP)} disabled={press.pending} onClick={() => press.run(() => decide("drop"), { key: DROP })}>
              Do not send it
            </Button>
          }
        >
          {tick.ticked || sending ? (
            <Button kind="primary" pending={sending} disabled={press.pending} onClick={send}>
              Send it to {who}
            </Button>
          ) : empty ? (
            // Not faded: it says what the press waits for, so it must read.
            <Button aria-disabled="true">Write it first</Button>
          ) : (
            <TickFirst />
          )}
        </SheetBar>
      }
    />
  );
}

/** The draft that waits: each version mounted anew, so no tick and no edit carries to the next. */
export const send: AskSheet = ({ threadId, task }) => (task.outgoing?.status === "waiting" ? <SendSheet key={task.outgoing.version} threadId={threadId} task={task} artifact={task.outgoing} /> : null);
