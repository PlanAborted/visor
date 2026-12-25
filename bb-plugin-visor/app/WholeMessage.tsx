// The press beside a short line Claude said that opens its message in the chat, where bb draws all of it. It draws
// nothing where the line holds the whole message.
import { useBbNavigate } from "@get-bb/plugin-sdk/app";
import type { SaidLine } from "../model";
import { SheetLink } from "./ui";

export function WholeMessage({ threadId, line }: { threadId: string; line: SaidLine | null }) {
  const navigate = useBbNavigate();
  const messageSeq = line?.messageSeq ?? null;
  return messageSeq === null ? null : <> <SheetLink onClick={() => navigate.toThread(threadId, { messageSeq })}>The whole message</SheetLink></>;
}
