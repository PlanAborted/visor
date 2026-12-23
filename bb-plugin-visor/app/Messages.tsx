// The message a task's session drafted, which the user edits and sends, sends back or drops, as a card in the
// chief's On you. A task's own list and its Messages tab draw it on the sheet (asks/send.tsx). It goes out in the user's name only on a
// second press, to a place the plugin named from its own record or from Slack.
import { useState, type ReactNode } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { cn } from "@/lib/utils";
import type { rpcContract } from "../server";
import type { OutgoingArtifact } from "../model";
import { DecideBar } from "./frame";
import { NoteField, space, Text } from "./ui";

const sendConfirm = (to: string) => `Sends it to ${to} on Slack, in your name. Press again to confirm.`;

/**
 * The drafted message in two parts: the message, editable while it waits, and the decision that sends it. Both are
 * null with no draft; the decision is null once it is decided.
 */
export function useOutgoing(threadId: string, artifact: OutgoingArtifact | null): { section: ReactNode; footer: ReactNode } {
  const rpc = useRpc<typeof rpcContract>();
  const drafted = artifact?.body.text ?? "";
  const [text, setText] = useState(drafted);
  const resetKey = `${artifact?.version}:${artifact?.status}`;
  const [seen, setSeen] = useState(resetKey);
  if (seen !== resetKey) {
    setSeen(resetKey);
    setText(drafted);
  }
  // Only a waiting draft is drawn: once it is sent, its conversation's stream shows it.
  if (!artifact || artifact.status !== "waiting") return { section: null, footer: null };
  const { to } = artifact.body;
  const section = (
    <div className={cn("flex flex-col", space.gap[1])}>
      {artifact.adds ? <Text as="p" role="label" ink={2}>You already wrote there. This adds: {artifact.adds}</Text> : null}
      <Text as="p" role="label" ink={2}>To {to}</Text>
      <NoteField value={text} onChange={(event) => setText(event.target.value)} aria-label="The message" />
    </div>
  );
  const footer = (
    <DecideBar
      key={`outgoing${artifact.version}`}
      approveLabel="Send"
      approveBlocked={text.trim() === "" ? "The message is empty. Write it, send it back or drop it." : null}
      confirm={sendConfirm(to)}
      armKey={text}
      showIn={threadId}
      also={{
        label: "Drop",
        line: "Drop sends nothing, and the session writes no new version.",
        onPress: () => rpc.call("outgoing_decide", { threadId, version: artifact.version, decision: "drop", text, note: null }),
      }}
      onDecide={(decision, note, showId) => rpc.call("outgoing_decide", { threadId, version: artifact.version, decision, text, note, ...(showId ? { showId } : {}) })}
    />
  );
  return { section, footer };
}

/** The post as a card of its own in On you: the message, editable, and the press that sends it. */
export function SendCard({ threadId, artifact }: { threadId: string; artifact: OutgoingArtifact }) {
  const { section, footer } = useOutgoing(threadId, artifact);
  return (
    <div className={cn("flex flex-col", space.gap[4])}>
      {section}
      {footer}
    </div>
  );
}
