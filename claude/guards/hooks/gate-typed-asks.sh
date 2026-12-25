#!/usr/bin/env bash
# Stop hook for the visor plugin's task threads and the chief's: it sends back a final reply that asks the user to
# type a word in the chat so the work can go on ('reply "yes"', 'say "deploy"', "Should I start it?", "Tell me when
# it's closed", "Tell me what you see"). A task's session does a routine step itself (inside the agreed intent, a
# revert undoes it, it reaches no person) and says in one line what it did. What it needs of the user goes on a card
# they press: visor_ask for a choice or a look at a screen, visor_go for a held command, visor_reopen with a reason for
# a fix of its own landed work. The chief's is visor_chief_ask, whose ::ask line in the reply draws the card: any
# question of the chief's in prose with no line that draws one is sent back too, as nothing in it can be pressed.
#
# The chief's replies are never sent back for their wording (gate-chief-status.sh says why). This one is, though the
# user already saw the first reply: what is missing is the card itself, and without it nothing can be pressed.
#
# A guardrail against an honest habit, not against evasion: it reads prose only (code blocks, inline code and
# > quotes are skipped) for the phrasings sessions wrote, from the user's typed answers in 15 days (2026-11-24
# to 2026-12-09). It sends a reply back once: a second stop in the same turn (stop_hook_active) passes, so a
# false hit costs one rewrite. Silent (exit 0) outside bb, in a thread that has no task and is not the chief's, and
# when nothing matches.
set -uo pipefail

[[ -n "${BB_THREAD_ID:-}" ]] || exit 0
input=$(cat)
[[ "$(jq -r '.stop_hook_active // false' <<<"$input")" == true ]] && exit 0
text=$(jq -r '.last_assistant_message // ""' <<<"$input")
[[ -n "$text" ]] || exit 0

found=$(printf '%s' "$text" | python3 -I -c '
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
    # The user says when something happened, or what a screen shows.
    r"\b(tell me|let me know) (when|once|as soon as|if|whether)\b",
    r"\b(tell me|let me know) (what|how|which)( \w+)? (you (see|saw|get|got|read|think|decide|choose|pick|prefer)|it (says|shows))\b",
    r"\btell me(,)? (and|then)\b",
    r"\b(message|ping|text|write to|report back to) me (when|once|as soon as|if|what)\b",
    r"\b(send me|report back|report) what you (see|saw|get|got|read)\b",
    r"\blet me know[ \t]*([.!]|$)",
    # Only as an order: "the logs say when it ran" and "the page said to tell the chief" stay prose.
    r"(^|[.:;!?]\s+|\b(just|and|then|please|or)\s+)(say when|tell the chief|confirm (that|it|the|this))\b",
]
# An offer to act, as a question: a card in the same reply asks it with a press.
OFFERS = r"\b(should i|shall i|do i|do you want|want me to|would you like me to|may i|(do|did|can) you see)\b[^?.!\n]*\?"
# A question the reply only quotes, such as a label on a page, asks nothing.
unquoted = re.sub(r"[\"“][^\"”\n]*[\"”]", "X", prose)
typed = coded or next(filter(None, (re.search(pattern, prose, re.I | re.M) for pattern in ASKS)), None)
offer = re.search(OFFERS, unquoted, re.I | re.M)
# Any question of the chief.
asked = re.search(r"[^.!?\n]*\?(?=[\s)*_]|$)", unquoted, re.M)
# A line that draws something to press: a card of its own, a question of a task, or what waits on the user first.
card = re.search(r"^[ \t]*::(ask\{|on-you\b|task\{[^}\n]*\bdecision=)", prose, re.M)
said = lambda found: found.group(0).strip()[:120] if found else ""
# The words of a task session, then those of the chief: one line each.
print(said(typed or offer))
print(said(typed or (None if card else offer or asked)))
')
hit=$(sed -n 1p <<<"$found")
chief_hit=$(sed -n 2p <<<"$found")
[[ -n "$hit$chief_hit" ]] || exit 0

# By either id: a laptop whose bb still serves the plugin as work answers there, until bin/move-plugin-id moved it.
task=$(bb visor show "$BB_THREAD_ID" 2>/dev/null || bb work show "$BB_THREAD_ID" 2>/dev/null) || task=unread # name-check: stored text
if [[ "$task" == null ]]; then
    # No task: the chief's thread, or one the setup asks nothing of. A read that fails counts as the chief's.
    chief=$( (bb visor chief 2>/dev/null || bb work chief 2>/dev/null) | jq -er '.threadId // "none"' 2>/dev/null) || chief="$BB_THREAD_ID" # name-check: stored text
    [[ "$chief" == "$BB_THREAD_ID" && -n "$chief_hit" ]] || exit 0
    jq -n --arg hit "$chief_hit" '{decision: "block", reason: ("This reply asks the user in prose (\"" + $hit + "\"), with nothing to press. Ask it with visor_chief_ask, each answer an option (for a look at a screen: \"It reads right\" and \"Something is off\"), or bring it with visor_chief_bring when a task asks it. What you can decide or read yourself, do. Your first reply is on their screen already: reply now with the ::ask line alone.")}'
    exit 0
fi
[[ -n "$hit" ]] || exit 0

jq -n --arg hit "$hit" '{decision: "block", reason: ("This reply asks the user to type a word in the chat (\"" + $hit + "\"). The user types no word for a step of this task. A routine step (inside the agreed intent, a revert undoes it, it reaches no person) is yours: do it now, and say in one line what you did. A fix of this task'"'"'s own landed work is visor_reopen with a reason. What you need of the user (a look at a screen, an act of theirs, a decision that is outward, one-way, a scope change, money, security, a command the real-systems gate holds) goes on a card: visor_ask with each answer as an option, visor_go for a held command. Then end the turn with no offer.")}'
