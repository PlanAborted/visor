#!/usr/bin/env bash
# gate-sleep-waits.sh refuses a fixed sleep over 2 s outside a loop, in the foreground and the background,
# and passes a sleep that paces a polling loop, a short settle, and text that only names sleep.
# Run: home/.claude/hooks/test/gate-sleep-waits.test.sh
set -uo pipefail

hook="$(cd "$(dirname "$0")/.." && pwd)/gate-sleep-waits.sh"

decision() { # decision <command> <run_in_background>
    local out
    out=$(jq -n --arg c "$1" --argjson b "$2" '{tool_name: "Bash", tool_input: {command: $c, run_in_background: $b}}' | "$hook")
    if [[ -z "$out" ]]; then echo pass; else jq -r '.hookSpecificOutput.permissionDecision' <<<"$out"; fi
}
failed=0
expect() { # expect <decision> <run_in_background> <command>
    local got
    got=$(decision "$3" "$2")
    if [[ "$got" == "$1" ]]; then echo "ok    $1  bg=$2  $3"; else echo "FAIL  want $1, got $got  bg=$2  $3"; failed=1; fi
}

for wait in "sleep 240; tail -5 /tmp/ug-full.log" "sleep 240; echo the resting run ended" "sleep 5m" \
    "kill -INT 1; sleep 3; ps -p 1" "(sleep 20; bin/x) &" "sleep 2.5 && ls" "if true; then sleep 30; fi" \
    "while true; do ls; done; sleep 10"; do
    expect deny false "$wait"
    expect deny true "$wait"
done
for ok in "while [ -e /tmp/g/gate ]; do sleep 0.05; done" "while kill -0 123; do sleep 1; done" \
    "until grep -q DONE log; do sleep 5; done" "for i in \$(seq 1 60); do check && break; sleep 10; done" \
    "sleep 1; ls" "sleep 2" "sleep 0.5" "grep -n sleep x" "git commit -m \"zsh - sleep 240 less\"" \
    "git commit -m 'a; sleep 240'" "echo sleep 300" "man sleep"; do
    expect pass false "$ok"
    expect pass true "$ok"
done
exit "$failed"
