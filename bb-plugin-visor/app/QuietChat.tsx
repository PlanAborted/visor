// While a turn runs, a chat shows a line of what Claude thinks and hides the tool calls and the lines Claude said between them, unless the user keeps them shown (the
// showToolCalls setting). bb folds a finished turn itself, by the same setting (domains/settings/tool-calls.ts).
import { useNow } from "./data";
import { LIVE_LINE_CSS, LiveLine, useChats, type Chat } from "./LiveLine";
import { useToolCalls } from "./tool-calls";

// bb writes the kind of each row in its id, as "<thread>:command:<call>", and draws a folded turn as one row whose own
// rows stand in no top-level list. What is named here stays: a kind bb adds later hides until it is named.
const row = (kind: string) => `[data-timeline-row-id*=":${kind}"]`;
const SAID = row("assistant:");
const ASKED = `:is(${row("user-seed:")}, ${row("provider-input:")})`;
/** A turn the user stopped: bb folds it but for its last call, which then stays in view. */
const STOPPED = row("op:thread-interrupted:");
const KEPT = [SAID, ASKED, row("turn"), row("error:"), row("approval:"), row("question:"), row("form:"), `${row("op:")}:not(${row("op:reasoning:")})`];
const TOOL_CALL = `[data-timeline-row-id]:not(${KEPT.join(", ")})`;
const ROWS = '[data-timeline-row-list="top-level"] > [data-timeline-items] > ';

const HIDDEN = "{ display: none !important; }";

const NO_CALLS_CSS = `${ROWS}${TOOL_CALL}:not(:has(~ ${STOPPED})) ${HIDDEN}`;

/**
 * Hides each line the turn that runs said before a call: only the words after its last call can be its reply. It names
 * that turn, as nothing on the page says where a turn begins that no message did: bb starts one itself when a command in
 * the background ends, and the reply before it must stay. A line the user then answered stays unless a call comes right after it.
 * A turn bb has folded is over, though the plugin's read can still name it.
 */
const noLinesBetween = (threadId: string, turnId: string) =>
  `${ROWS}[data-timeline-row-id^="${threadId}:assistant:"][data-timeline-row-id*="turn:${turnId}|"]:is(:has(+ ${TOOL_CALL}), :has(~ ${TOOL_CALL}):not(:has(~ ${ASKED}))):not([data-timeline-row-id^="${threadId}:${turnId}:turn"] ~ *) ${HIDDEN}`;

function QuietedChat({ shown, ...chat }: Chat & { shown: boolean }) {
  const read = useNow(chat.threadId, true);
  const turnId = read.failed === null ? read.now?.turnId : null;
  return (
    <>
      {turnId && !shown ? <style>{noLinesBetween(chat.threadId, turnId)}</style> : null}
      <LiveLine {...chat} read={read} />
    </>
  );
}

export function QuietChat() {
  const { shown } = useToolCalls();
  return (
    <>
      <style>{shown ? LIVE_LINE_CSS : NO_CALLS_CSS + LIVE_LINE_CSS}</style>
      {useChats().map((chat) => <QuietedChat key={chat.threadId} {...chat} shown={shown} />)}
    </>
  );
}
