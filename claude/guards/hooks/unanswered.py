"""The questions a session's transcript holds with no answer after them. gate-unanswered.sh asks it before a tool call.

Reads the hook's input on stdin and prints a JSON list, oldest question first, each with `asked` (the question's
sentence) and `quote` (the words to look up in what the user typed). An empty list means nothing waits.

The transcript is the only state. It is read backwards, from its end to the row that opened the turn: the text the
session wrote is added up on the way, and each question the walk meets is judged on the text that came after it.
"""

import json
import re
import sys
import time

# The refusal of gate-unanswered.sh opens with this sentence, and the walk finds an earlier refusal by it.
MARKER = "The user asked a question in this chat, and you have not answered it."
# Text this long after a question is an answer: two plain sentences reach it, and a status line beside the next call
# ("Next: the settings of the tool.") does not. After one refusal, text of any length is one.
ANSWER_CHARS = 170
# Claude Code runs a call while its message still streams, and writes the message's rows, the text before the call
# included, once the stream ends: 3 seconds later for a message with a second call of 20 lines (2026-12-27, 2.1.358). So
# a question is unanswered only once the call's own row is there, or after this long.
ROWS_WAIT_SECONDS = 30
POLL_SECONDS = 0.1
# A transcript can be large, and the turn is at its end.
CHUNK_BYTES = 1 << 20
# A question shorter than this ("why?") is looked up by its whole message.
SHORT_QUOTE = 12

# What another thread, the plugin or a command wrote.
NOT_TYPED = ("[bb message from thread:", "/", "<command-", "<local-command-", "<task-notification", "<system-reminder")

# Words that are not the user's own question, blanked to their length so that a sentence is cut from the message as typed.
QUOTED = [
    r"<pasted_content\b.*?</pasted_content[^>]*>",
    r"^[ \t]*(```|~~~).*?^[ \t]*\1[^\n]*$",
    r"^[ \t]*>.*$",
    r"`[^`\n]+`",
    r"[\"“][^\"”\n]+[\"”]",
    r"https?://\S+",
]
SENTENCE = r"[^.!?\n]+(?:[.!?](?!\s|$|[)*_\"'’”])[^.!?\n]*)*[.!?]*"
FILLERS = r"(?:(?:so|and|but|wait|sorry|ok|okay|hey|hmm|also|well)\b[\s,.:]*)*"
# A question typed with no mark at its end: a full stop ends a statement, and a heading or a list item is no sentence to
# the session. The words stand in a question's order ("how does it", "is the list"), as "how it looks now is fine" and
# "have the list open" ask nothing. "can you" and "could you" open a request for work, and "when" a condition.
OPENS_QUESTION = re.compile(
    r"^\s*" + FILLERS + r"(?:why\b"
    r"|(?:what|how|who|where)(?:['’]s\b|\b(?!\s+(?:i|we|you|they|he|she|it|this|that|these|those|the|my|your|our)\b))"
    r"|(?:is|are|was|were|did|does|has|should) (?:it|there|this|that|these|those|the|my|your|our|i|you|we|they)\b"
    r"|(?:will|would) (?:it|there|this|that|these|those|the|my|your|our|we|they)\b"
    r"|(?:do|have) (?:you|we|they|i)\b)",
    re.I,
)


def questions(message):
    """Each question the user asks in their own words, as typed."""
    masked = message
    for pattern in QUOTED:
        masked = re.sub(pattern, lambda found: re.sub(r"[^\n]", "x", found.group(0)), masked, flags=re.S | re.M if ".*?" in pattern else re.M)
    found = []
    for sentence in re.finditer(SENTENCE, masked):
        text = sentence.group(0).rstrip(" \t!)*_")
        if text.endswith("?") or (OPENS_QUESTION.search(text) and not text.endswith(".")):
            found.append(" ".join(message[sentence.start() : sentence.end()].split()))
    return found


def rows_backwards(path):
    """The transcript's rows, the last one first."""
    with open(path, "rb") as file:
        at = file.seek(0, 2)
        rest = b""
        while at > 0:
            size = min(CHUNK_BYTES, at)
            at = file.seek(at - size)
            lines = (file.read(size) + rest).split(b"\n")
            rest = lines[0] if at > 0 else b""
            for line in reversed(lines[1:] if at > 0 else lines):
                try:
                    yield json.loads(line)
                except ValueError:
                    continue  # the empty last line, or a row still being written


def texts_of(content):
    if isinstance(content, str):
        return [content]
    return [block.get("text", "") for block in content or [] if isinstance(block, dict) and block.get("type") == "text"]


def blocks_of(content, kind):
    return [block for block in content if isinstance(block, dict) and block.get("type") == kind] if isinstance(content, list) else []


def message_in(row):
    """(the text of a message that reached the session or None, whether the row opened a turn)."""
    if row.get("isMeta") or row.get("isCompactSummary"):
        return None, False
    if row.get("type") == "attachment":
        attachment = row.get("attachment") or {}
        typed = attachment.get("type") == "queued_command" and attachment.get("commandMode") == "prompt"
        if not typed or attachment.get("isMeta") or attachment.get("origin"):
            return None, False
        return "\n".join(texts_of(attachment.get("prompt"))), False
    if row.get("type") != "user":
        return None, False
    content = (row.get("message") or {}).get("content")
    if blocks_of(content, "tool_result"):
        return None, False
    return (None if row.get("origin") else "\n".join(texts_of(content))), True


def unanswered(path, call_id):
    """(the questions with no answer, oldest first; whether the call's own row is in the transcript)."""
    waiting = []
    written = 0
    refused = False
    refused_calls = set()
    own_message = None
    for row in rows_backwards(path):
        if row.get("isSidechain"):
            continue
        message = row.get("message") or {}
        content = message.get("content")
        if row.get("type") == "assistant":
            written += sum(len(text.strip()) for text in texts_of(content))
            calls = {block.get("id") for block in blocks_of(content, "tool_use")}
            if call_id in calls:
                own_message = message.get("id")
            # The refusal of a call beside this one, in the same message, reached no session yet.
            if calls & refused_calls and message.get("id") != own_message:
                refused = True
        elif row.get("type") == "user":
            refused_calls |= {block.get("tool_use_id") for block in blocks_of(content, "tool_result") if MARKER in json.dumps(block)}
        if written >= ANSWER_CHARS or (refused and written):
            break
        text, opens_turn = message_in(row)
        if text and not text.lstrip().startswith(NOT_TYPED):
            waiting[:0] = [{"asked": each, "quote": each if len(each) >= SHORT_QUOTE else text} for each in questions(text)]
        if opens_turn:
            break
    return waiting, own_message is not None


def main():
    call = json.load(sys.stdin)
    deadline = time.monotonic() + ROWS_WAIT_SECONDS
    while True:
        waiting, call_seen = unanswered(call["transcript_path"], call.get("tool_use_id"))
        if not waiting or call_seen or time.monotonic() > deadline:
            break
        time.sleep(POLL_SECONDS)
    print(json.dumps(waiting))


if __name__ == "__main__":
    main()
