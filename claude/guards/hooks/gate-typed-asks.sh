#!/usr/bin/env bash
# Stop hook for the visor plugin's task threads: it sends back a final reply that asks the user to type a
# word in the chat so the session can go on ('reply "yes"', 'say "deploy"', "Should I start it?", "your word
# resumes the task"). The session does a routine step itself (inside the agreed intent, a revert undoes it, it
# reaches no person) and says in one line what it did. A decision of the user's goes on a card they press:
# visor_ask for a choice, visor_go for a held command, visor_reopen with a reason for a fix of its own landed work.
#
# A guardrail against an honest habit, not against evasion: it reads prose only (code blocks, inline code and
# > quotes are skipped) for the phrasings sessions wrote, from the user's typed answers in 15 days (2026-11-24
# to 2026-12-09). It sends a reply back once: a second stop in the same turn (stop_hook_active) passes, so a
# false hit costs one rewrite. Silent (exit 0) outside bb, in a thread with no task (the chief), and when
# nothing matches.
set -uo pipefail

[[ -n "${BB_THREAD_ID:-}" ]] || exit 0
input=$(cat)
[[ "$(jq -r '.stop_hook_active // false' <<<"$input")" == true ]] && exit 0
text=$(jq -r '.last_assistant_message // ""' <<<"$input")
[[ -n "$text" ]] || exit 0

hit=$(printf '%s' "$text" | python3 -I -c '
import re, sys

prose = re.sub(r"^[ \t]*(```|~~~).*?^[ \t]*\1[^\n]*$", "", sys.stdin.read(), flags=re.S | re.M)
prose = re.sub(r"^[ \t]*>.*$", "", prose, flags=re.M)
# A word to type in backticks: reply `yes`. A slash command (type `/clear`) is a command, not a word for the session.
coded = re.search(r"\b(reply|say|type|answer|respond)\s+(with\s+)?`(?!/)[^`\n]+`", prose, re.I)
prose = re.sub(r"`[^`\n]*`", "X", prose)
ASKS = [
    # A word to type: reply "yes", say \x27deploy\x27 (single quotes), type "go ahead", reply yes.
    r"\b(reply|say|type|answer|respond)\s+(with\s+)?[\"“‘\x27][^\"”’\x27\n]+[\"”’\x27]",
    # A bare word only after an imperative opening, so "the logs say no more" stays prose.
    r"(^|[.:!?]\s+|\b(just|and|then)\s+)(reply|say|type|answer|respond)\s+(with\s+)?(yes|no|go|ok|okay|deploy|send|start it|reopen)\b",
    r"\bsay (so|the word)\b",
    r"\blet me know if you want me to\b",
    # The session waits on a word.
    r"\byour (word|reply|answer|ok|go-ahead) (resumes|starts|continues|unblocks|lets)\b",
    r"\b(i need|i wait for|i wait on|i am waiting for|waiting for) your (word|reply|answer|ok|go-ahead)\b",
    r"\bonce you reply\b",
    # An offer to act, as a question.
    r"\b(should i|shall i|do i|do you want me to|want me to|would you like me to|may i)\b[^?.!\n]*\?",
    r"\btell me (whether|if) (to|you want|i should)\b",
]
found = coded or next(filter(None, (re.search(pattern, prose, re.I | re.M) for pattern in ASKS)), None)
if found:
    print(found.group(0)[:120])
')
[[ -n "$hit" ]] || exit 0

# Only a task thread: the chief's chat is where the user talks to it.
# By either id: a laptop whose bb still serves the plugin as work answers there, until bin/move-plugin-id moved it.
task=$(bb visor show "$BB_THREAD_ID" 2>/dev/null || bb work show "$BB_THREAD_ID" 2>/dev/null) || task=unread # name-check: stored text
[[ "$task" == null ]] && exit 0

jq -n --arg hit "$hit" '{decision: "block", reason: ("This reply asks the user to type a word in the chat (\"" + $hit + "\"). The user types no word for a step of this task. A routine step (inside the agreed intent, a revert undoes it, it reaches no person) is yours: do it now, and say in one line what you did. A fix of this task'"'"'s own landed work is visor_reopen with a reason. A decision of the user'"'"'s (outward, one-way, a scope change, money, security, a command the real-systems gate holds) goes on a card: visor_ask for a choice, visor_go for a held command. Then end the turn with no offer.")}'
