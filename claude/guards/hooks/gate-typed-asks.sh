#!/usr/bin/env bash
# Stop hook for the visor plugin's task threads and the chief's: it sends back a final reply that asks the user to
# type a word in the chat so the work can go on ('reply "yes"', 'say "deploy"', "Should I start it?", "Tell me when
# it's closed", "Tell me what you see"). A task's session does a routine step itself (inside the agreed intent, a
# revert undoes it, it reaches no person) and says in one line what it did. What it needs of the user goes on a card
# they press: visor_ask for a choice or a look at a screen, visor_go for a held command, visor_reopen with a reason for
# a fix of its own landed work. The chief's is visor_chief_ask, whose ::ask line in the reply draws the card: any
# question of the chief's in prose with no line that draws one is sent back too, as nothing in it can be pressed.
#
# The chief's replies are never sent back for how they word a task's state (gate-chief-status.sh says why). This one is, though the
# user already saw the first reply: what is missing is the card itself, and without it nothing can be pressed.
#
# An ask has three parts, and the hook reads each: who acts (the user, so 'they can answer "yes"' and 'the docs now
# say so' pass), on what (the chat, so an answer awaited on a card passes) and now (so what brings held work back,
# 'it lands only when you say so', passes). Words somebody else says, in quotes or in code, are never the ask itself.
# False hits remain, such as a session's own plan in the imperative ("Next: confirm that it loads"), read as an order.
#
# A guardrail against an honest habit, not against evasion: it reads prose only (code blocks and > quotes are skipped)
# for the phrasings sessions write. It sends a
# reply back once: a second stop in the same turn (stop_hook_active) passes, and its message says how to end a reply
# that asks nothing, so a false hit costs one line. Silent (exit 0) outside bb, in a thread that has no task and is
# not the chief's, and when nothing matches.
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
# Quoted text and inline code are words somebody says, never the ask itself. Each is blanked to its own length, so a
# match is cut from the reply as written. A slash command stays: `/clear` is a command, not a word for the session.
blank = lambda found: found.group(0)[0] + re.sub(r"[^/]", "x", found.group(0)[1:2]) + "x" * (len(found.group(0)) - 3) + found.group(0)[-1]
masked = re.sub(r"`[^`\n]+`", blank, prose)
masked = re.sub(r"[\"“][^\"”\n]+[\"”]", blank, masked)

SPEAK = r"(reply|say|type|answer|respond)\s+(with\s+)?"
TELL = r"(tell me|let me know)"
# What the user is told to do. Each is an ask only where the user is the one who acts (user_acts).
ORDERS = [
    # A word to type: reply "yes", say \x27deploy\x27, reply `yes`, reply yes.
    r"\b" + SPEAK + r"([\"“‘\x27][^\"”’\x27\n]+[\"”’\x27]|`(?!/)[^`\n]+`)",
    r"\bsay (so|the word)\b",
    # When something happened, or what a screen shows.
    r"\b" + TELL + r" (when|once|as soon as|if|whether)\b",
    r"\b" + TELL + r" (what|how|which)( \w+)? (you (see|saw|get|got|read|think|decide|choose|pick|prefer)|it (says|shows))\b",
    r"\btell me(,)? (and|then)\b",
    r"\b(message|ping|text|write to|report back to) me (when|once|as soon as|if|what)\b",
    r"\b(send me|report back|report) what you (see|saw|get|got|read)\b",
    r"\blet me know[ \t]*([.!]|$)",
]
# Words that prose also holds ("say no more", "confirm the test fails"): an ask only where they open their clause.
BARE_ORDERS = [
    r"\b" + SPEAK + r"(yes|no|go|ok|okay|deploy|send|start it|reopen)\b",
    r"\b(say when|say (if|whether) you|tell the chief|confirm (that|it|the|this))\b",
]
# What the user\x27s word does: an ask, unless it states what brings held work back.
YOUR_WORD = [r"\byour (word|reply|answer|ok|go-ahead) (resumes|starts|continues|unblocks|lets)\b"]
# What the session waits for.
WAITS = [
    r"\b(i need|i wait for|i wait on|i am waiting for|waiting for) your (word|reply|answer|ok|go-ahead)\b",
    r"\bonce you reply\b",
    r"\bnext: your yes or no\b",
]
# An offer to act, as a question: a card in the same reply asks it with a press.
OFFERS = r"\b(should i|shall i|do i|do you want|want me to|would you like me to|may i|(do|did|can) you see)\b[^?.!\n]*\?"

SENTENCE_END = r"[.:;!?][*_)\"”]*\s+|\n"
# An order opens its clause, or follows "you" ("you can reply"). After any other word, somebody else is its subject.
# An adverb between them changes nothing, but opens no clause by itself: "the docs now say so".
ADVERBS = r"[\s*_]*(\b(just|please|also|now|so|next|first|simply|either|here)[\s*_]+)*$"
OPENING = r"(^|[,(\[–—-]|\b(and|then|or|otherwise|is to|free to|(once|when|if) (done|ready|so|not))\b)" + ADVERBS
BARE_OPENING = r"(^|\b(and|then|or|just|please))\s*$"
YOU = r"\byou( (can|could|may|must|should|only|just|also|now|then|need|have|want|to|do|is))*\s*$"
# "GitHub asks you to type it" reports what somebody else asks, and "until you say so" what a thing waits for.
REPORTED = r"(?<!\bi )(?<!\bwe )(?<!\bi am )(?<!\bi.m )(?<!\bwe are )(?<!\bwe.re )\b(ask|tell|told)(s|ed|ing)? you to\s*$"
CONDITION = r"\b(when|once|if|after)\s+you\s*$"
# What holds until the user speaks asks nothing: "I hold it until you tell me". A session that waits or cannot go on asks.
UNTIL = r"\b(until|unless)\s+you\s*$"
SESSION_STUCK = r"\b(i|we)\b.*\b(wait(ing)?|blocked|stuck|cannot|can not|can.t)\b"
# The session acts on the word, so it waits for it now: "I add it only if you say so".
SESSION_ACTS = r"(^|[,(]|\b(so|and|but|then)\b)\W*(i|we)\b"
# The subject of the clause an "and" continues: "I read the log and tell the chief".
OTHER_SUBJECT = r"^\W*(then |next |now )?((i|we|they|these|those)\b|the \w+s\b|(he|she|it|this|that|the|a|an|each|every)\b.*\b(will|can|could|may|might|would|must)\b)"
HELD = r"\b(deferred|on hold|held|parked|for later|waits (until|for (?!your\b)))\b"
ON_CARD = r"\s+(on|in) (the|its|that|this)( \w+){0,2} (card|pane|sheet)\b|\s+on its page\b"

def sentence_before(at):
    return re.split(SENTENCE_END, masked[:at])[-1]

def is_held(found):
    line = masked[masked.rfind("\n", 0, found.start()) + 1:found.start()]
    # The hold stands in the same sentence, or in the one before: "It is deferred. Your word starts it sooner."
    return bool(re.search(r"\bonly\W*$", line, re.I)) or any(re.search(HELD, sentence, re.I) for sentence in re.split(SENTENCE_END, line)[-2:])

def user_acts(order):
    before = sentence_before(order.start())
    if re.search(YOU, before, re.I):
        condition = re.search(CONDITION, before, re.I)
        # "It lands only when you say so" states a limit. "If you say so, I start" opens with the condition: an ask.
        states_limit = condition and before[:condition.start()].strip() and not re.search(SESSION_ACTS + r"|\bready\b", before, re.I)
        holds = re.search(UNTIL, before, re.I) and not re.search(SESSION_STUCK, before, re.I)
        return not (re.search(REPORTED, before, re.I) or holds or states_limit)
    if not re.search(OPENING, before, re.I):
        return False
    if re.search(r"\bplease[\s*_]*$", before, re.I):
        return True
    joined = re.search(r"\b(and|then|or)\b" + ADVERBS, before, re.I)
    clause = re.split(r",\s+|\b(?:so|but|please)\b", before[:joined.start()].rstrip(" ,"))[-1] if joined else ""
    return not re.search(OTHER_SUBJECT, clause, re.I) or bool(re.search(r"\byou\b", clause, re.I))

def first(patterns, is_ask):
    asks = (found for pattern in patterns for found in re.finditer(pattern, masked, re.I | re.M) if is_ask(found))
    return next(asks, None)

def opens_clause(order):
    return bool(re.search(BARE_OPENING, sentence_before(order.start()), re.I)) and user_acts(order)

# "Tell me what you see on the card" asks for words about the card, not a press on it.
on_card = lambda found: re.match(ON_CARD, masked[found.end():], re.I) and not re.search(r"\b(see|saw)$", found.group(0), re.I)
typed = first(ORDERS, lambda found: user_acts(found) and not on_card(found)) \
    or first(BARE_ORDERS, opens_clause) \
    or first(YOUR_WORD, lambda found: not on_card(found) and not is_held(found)) \
    or first(WAITS, lambda found: not on_card(found))
offer = re.search(OFFERS, masked, re.I | re.M)
# Any question of the chief.
asked = re.search(r"[^.!?\n]*\?(?=[\s)*_]|$)", masked, re.M)
# A line that draws something to press: a card of its own, a question of a task, or what waits on the user first. A
# decision that is no question of the task draws none: gate-chief-status.sh reads the record and sends that line back.
card = re.search(r"^[ \t]*::(ask\{|on-you\b|task\{[^}\n]*\bdecision=)", prose, re.M)
said = lambda found: " ".join(prose[found.start():found.end()].split())[:120] if found else ""
# The words of a task session, then those of the chief: one line each.
print(said(typed or offer))
print(said(typed or (None if card else offer or asked)))
')
hit=$(sed -n 1p <<<"$found")
chief_hit=$(sed -n 2p <<<"$found")
[[ -n "$hit$chief_hit" ]] || exit 0
# The way out of a false hit, which both messages end with.
way_out="If the quoted words ask the user nothing (somebody else says them, they state what brings held work back, or they are your own next step), make no card and do not repeat or rewrite the reply: end the turn with one short line that says nothing is asked."

# By either id: a laptop whose bb still serves the plugin as work answers there, until bin/move-plugin-id moved it.
task=$(bb visor show "$BB_THREAD_ID" 2>/dev/null || bb work show "$BB_THREAD_ID" 2>/dev/null) || task=unread # name-check: stored text
if [[ "$task" == null ]]; then
    # No task: the chief's thread, or one the setup asks nothing of. A read that fails counts as the chief's.
    chief=$( (bb visor chief 2>/dev/null || bb work chief 2>/dev/null) | jq -er '.threadId // "none"' 2>/dev/null) || chief="$BB_THREAD_ID" # name-check: stored text
    [[ "$chief" == "$BB_THREAD_ID" && -n "$chief_hit" ]] || exit 0
    jq -n --arg hit "$chief_hit" --arg way_out "$way_out" '{decision: "block", reason: ("This reply asks the user in prose (\"" + $hit + "\"), with nothing to press. Ask it with visor_chief_ask, each answer an option (for a look at a screen: \"It reads right\" and \"Something is off\"), or bring it with visor_chief_bring when a task asks it. What you can decide or read yourself, do. Your first reply is on their screen already: reply now with the ::ask line alone. " + $way_out)}'
    exit 0
fi
[[ -n "$hit" ]] || exit 0

jq -n --arg hit "$hit" --arg way_out "$way_out" '{decision: "block", reason: ("This reply asks the user to type a word in the chat (\"" + $hit + "\"). The user types no word for a step of this task. A routine step (inside the agreed intent, a revert undoes it, it reaches no person) is yours: do it now, and say in one line what you did. A fix of this task'"'"'s own landed work is visor_reopen with a reason. What you need of the user (a look at a screen, an act of theirs, a decision that is outward, one-way, a scope change, money, security, a command the real-systems gate holds) goes on a card: visor_ask with each answer as an option, visor_go for a held command. Then end the turn with no offer. " + $way_out)}'
