// While a turn runs, a chat shows a line of what Claude thinks and hides the tool calls and the lines Claude said between them, unless the user keeps them shown (the
// showToolCalls setting). bb folds a finished turn itself, by the same setting (domains/settings/tool-calls.ts).
import { LIVE_LINE_CSS, LiveLines } from "./LiveLine";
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

/**
 * Hides each tool call, and each line Claude said before one: only the words after the last call are its reply. A reply
 * of an earlier turn, with a message of the user's after it, stays unless a call comes right after it.
 */
const QUIET_CHAT_CSS = `
${ROWS}${TOOL_CALL}:not(:has(~ ${STOPPED})),
${ROWS}${SAID}:has(+ ${TOOL_CALL}):not(:has(~ ${STOPPED})),
${ROWS}${SAID}:has(~ ${TOOL_CALL}):not(:has(~ :is(${ASKED}, ${STOPPED}))) {
  display: none !important;
}`;

export function QuietChat() {
  const { shown } = useToolCalls();
  return (
    <>
      <style>{shown ? LIVE_LINE_CSS : QUIET_CHAT_CSS + LIVE_LINE_CSS}</style>
      <LiveLines />
    </>
  );
}
