#!/usr/bin/env bash
# PreToolUse(Bash) gate: a session never waits by sleeping a fixed time. While it sleeps it does
# nothing, a message the user sends waits unread, and the length is a guess. It refuses a call that
# holds `sleep N` over 2 seconds outside a loop, in the foreground and in the background alike.
# Claude Code itself blocks only a bare foreground sleep, so `sleep 240; tail log` got past it.
#
# A sleep inside a while, until or for loop passes: it paces a check of a real condition. A sleep of
# 2 seconds or less passes too: it lets a process settle. Each simple command is matched at command
# position (split on ; & | and newlines, quoted text removed first), so a commit title or an echo that
# names sleep passes. A guardrail against habit, not evasion: a wrapper script or bash -c passes.
# Silent (exit 0) when nothing matches.
set -uo pipefail

input=$(cat)
cmd=$(jq -r '.tool_input.command // ""' <<<"$input")

max_settle_seconds=2
# A part that opens a loop, a part that closes one, and a fixed sleep at command position.
loop_open='^[[:space:]]*(while|until|for|select)([[:space:]]|$)'
loop_close='^[[:space:]]*done([[:space:]]|$)'
sleep_re='^[[:space:]({]*((do|then|else)[[:space:]]+)?sleep[[:space:]]+([0-9]*\.?[0-9]+)([smhd]?)([[:space:]]|$)'

seconds() { # seconds <number> <unit>
    awk -v n="$1" -v u="$2" 'BEGIN { m = (u == "m") ? 60 : (u == "h") ? 3600 : (u == "d") ? 86400 : 1; print n * m }'
}

depth=0
fixed=""
while IFS= read -r part; do
    if [[ "$part" =~ $loop_open ]]; then
        depth=$((depth + 1))
    elif [[ "$part" =~ $loop_close ]]; then
        ((depth > 0)) && depth=$((depth - 1))
    elif ((depth == 0)) && [[ "$part" =~ $sleep_re ]]; then
        if awk -v s="$(seconds "${BASH_REMATCH[3]}" "${BASH_REMATCH[4]}")" -v max="$max_settle_seconds" 'BEGIN { exit !(s > max) }'; then
            fixed="sleep ${BASH_REMATCH[3]}${BASH_REMATCH[4]}"
            break
        fi
    fi
done < <(sed -E "s/'[^']*'//g; s/\"[^\"]*\"//g" <<<"$cmd" | tr ';&|' '\n\n\n')
[[ -n "$fixed" ]] || exit 0

reason="This waits with a fixed \`$fixed\`: you do nothing while it runs, and the user's messages wait unread. Wait on the thing itself instead: run a long command with run_in_background: true and you are woken when it ends; watch a condition with Monitor and an until-loop; wait for another task, or for a time, with visor_wait. For a short settle, poll the condition: until <check>; do sleep 1; done."
jq -n --arg r "$reason" '{hookSpecificOutput: {hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: $r}}'
