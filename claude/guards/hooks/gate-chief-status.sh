#!/usr/bin/env bash
# Stop hook for the chief's replies: it sends back a wrong ::task line, never the wording. bb draws a task's card in
# the place of such a line, from the task's record, so a line that names no task, or a decision that is none of the
# task's questions, shows the user something else than the chief meant. The visor plugin reads the reply (bb visor chief
# claims): it finds each wrong line and writes what to tell the chief, with the lines that are right (read/lines.ts).
# It also logs, as a warning in its log, each reply that says a task's state by hand (read/claims.ts), a habit to
# measure. It reads nothing for another thread's reply.
#
# A Stop hook runs after bb drew the reply, so what it sends back leaves the first reply on the user's screen and a
# second one beside it. That is why wording never comes back: most refusals of it hit honest words, such as a quoted
# notice title. A wrong line is a fact read from the record, and the message tells the chief to write the right line
# alone, or no text when the card on screen is the one it meant.
#
# It sends a reply back once: a second stop in the same turn (stop_hook_active) passes, also when another Stop hook
# sent the first one back. A read that fails passes too
# and says why on stderr, which Claude Code keeps in the transcript and never sends back, as does an answer that is not
# the plugin's JSON. Silent outside bb.
set -uo pipefail

[[ -n "${BB_THREAD_ID:-}" ]] || exit 0
input=$(cat)
text=$(jq -r '.last_assistant_message // ""' <<<"$input")
[[ -n "$text" ]] || exit 0
errors=$(mktemp)
trap 'rm -f "$errors"' EXIT
# By either id: a laptop whose bb still serves the plugin as work answers there, until bin/move-plugin-id moved it.
if ! read=$(bb visor chief claims "$BB_THREAD_ID" "$text" 2>"$errors" || bb work chief claims "$BB_THREAD_ID" "$text" 2>>"$errors"); then # name-check: stored text
    echo "gate-chief-status: the claims read failed: $(head -c 300 "$errors")" >&2
    exit 0
fi
[[ -n "$read" && "$(jq -r '.stop_hook_active // false' <<<"$input")" != true ]] || exit 0
jq -c 'if .sendBack then {decision: "block", reason: .sendBack} else empty end' <<<"$read" || echo "gate-chief-status: the plugin's answer is no JSON" >&2
exit 0
