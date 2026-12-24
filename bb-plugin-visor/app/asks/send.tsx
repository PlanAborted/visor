// A message drafted to a colleague on the sheet: its text, open to edit, beside the post it answers. Sending is a
// one-way act: the user ticks where it goes, then presses. An edit takes the tick away.
import { useState } from "react";
import { experimental_showErrorToast, useRpc } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../../server";
import { userPhaseSince } from "../../read/overview";
import type { OutgoingArtifact, Task } from "../../model";
import { answeredPost, recipient } from "../../read/going";
import { Button, Letter, Letters, NoteField, Sheet, SheetBar, sheetInk, sheetType, space, TargetRow, TextLink, TickFirst, useAct } from "../ui";
import { ChangesBar } from "./changes";
import { OthersSee, useQuietLine } from "./parts";
import type { AskSheet } from "./sheet";

/** The key of the press that ends the draft, beside Send's own. */
const DROP = "drop";

function SendSheet({ threadId, task, artifact }: { threadId: string; task: Task; artifact: OutgoingArtifact }) {
  const rpc = useRpc<typeof rpcContract>();
  const [text, setText] = useState(artifact.body.text);
  const [ticked, setTicked] = useState(false);
  const [asking, setAsking] = useState(false);
  const press = useAct();
  const quiet = useQuietLine("Message to send", userPhaseSince(task), <OthersSee />);
  const who = recipient(task, artifact.body);
  const answered = answeredPost(task, artifact);
  const empty = text.trim() === "";
  const decide = (decision: "approve" | "send-back" | "drop", note: string | null, showId?: string) =>
    rpc.call("outgoing_decide", { threadId, version: artifact.version, decision, text, note, ...(showId ? { showId } : {}) });
  // The tick is spent by its press: a send that failed is ticked again before another try. The draft leaves the task as
  // the send starts, and this sheet with it, so a toast says why it failed.
  const send = () => {
    setTicked(false);
    press.run(() =>
      decide("approve", null).catch((error: unknown) => {
        experimental_showErrorToast({ error, fallbackMessage: "The message was not sent." });
        throw error;
      }),
    );
  };
  const sending = press.pendingOn();
  return (
    <Sheet
      quiet={quiet}
      question={`Send this to ${who}?`}
      why={artifact.adds ? `You already wrote there. This adds: ${artifact.adds}` : null}
      proof={
        <>
          <Letters>
            <Letter side={answered ? `${answered.author} wrote${answered.since ? " after this was drafted" : ""}` : null} shows={answered?.text}>
              <NoteField
                whole
                value={text}
                disabled={press.pending}
                onChange={(event) => {
                  setText(event.target.value);
                  setTicked(false);
                }}
                aria-label="The message"
              />
            </Letter>
          </Letters>
          <p className={cn("flex flex-wrap items-center", space.gap[2], sheetType.aside, sheetInk[2])}>
            <TextLink disabled={press.pending} onClick={() => press.run(() => decide("drop", null), { key: DROP })}>
              Do not send it
            </TextLink>
            <span>Nothing goes out, and Claude writes no new one for this post.</span>
          </p>
        </>
      }
      bar={
        asking ? (
          <ChangesBar threadId={threadId} press={press} sendBack={(note, showId) => decide("send-back", note, showId)} onClose={() => (press.reset(), setAsking(false))} />
        ) : (
          <SheetBar
            target={
              <TargetRow label="Goes to" name={artifact.body.to} detail="In your name. Replies in its thread come back here." ticked={ticked} locked={press.pending || empty} onTick={setTicked} />
            }
            lines={empty ? ["The message is empty."] : []}
            error={press.error}
            quiet={
              <Button kind="quiet" disabled={press.pending} onClick={() => (press.reset(), setTicked(false), setAsking(true))}>
                Ask for changes
              </Button>
            }
          >
            {ticked || sending ? (
              <Button kind="primary" pending={sending} disabled={press.pending} onClick={send}>
                Send to {who}
              </Button>
            ) : empty ? (
              // Not faded: it says what the press waits for, so it must read.
              <Button aria-disabled="true">Write it first</Button>
            ) : (
              <TickFirst />
            )}
          </SheetBar>
        )
      }
    />
  );
}

/** The draft that waits: each version mounted anew, so no tick and no edit carries to the next. */
export const send: AskSheet = ({ threadId, task }) => (task.outgoing?.status === "waiting" ? <SendSheet key={task.outgoing.version} threadId={threadId} task={task} artifact={task.outgoing} /> : null);
