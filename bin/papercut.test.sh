#!/usr/bin/env bash
# papercut appends a line for a cited event that was friction, and refuses one whose event is a refusal by one of
# our own hooks, one it cannot find, or one from a transcript that is not there. The transcript lines copy the
# shape Claude Code writes, and HOME is a temp dir, so the real log stays untouched.
# Run: bin/papercut.test.sh
set -uo pipefail

papercut="$(cd "$(dirname "$0")" && pwd)/papercut"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export HOME="$tmp/home"
log="$HOME/.claude/papercuts.md"
transcript="$tmp/session.jsonl"
cat > "$transcript" <<'JSONL'
{"type":"user","uuid":"u-ask","message":{"role":"user","content":"why is the build so slow"}}
{"type":"assistant","uuid":"a-1","message":{"content":[{"type":"tool_use","id":"toolu_hook","name":"Bash","input":{"command":"cat -Users-x"}}]}}
{"type":"user","uuid":"u-hook","message":{"content":[{"type":"tool_result","tool_use_id":"toolu_hook","content":"PreToolUse:Bash hook error: A word starting with -Users- is read as options","is_error":true}]},"permissionDecision":{"decision":"reject","source":"hook","reasonType":"hook","reasonCode":"hook:PreToolUse"},"toolDenialKind":"permission-rule"}
{"type":"assistant","uuid":"a-2","message":{"content":[{"type":"tool_use","id":"toolu_real","name":"Bash","input":{"command":"mktemp -d"}}]}}
{"type":"user","uuid":"u-real","message":{"content":[{"type":"tool_result","tool_use_id":"toolu_real","content":"Exit code 1\nmktemp: mkdtemp failed","is_error":true}]}}
{"type":"user","uuid":"u-par
JSONL

failed=0
check() { # check <label> <condition...>
    local label="$1"
    shift
    if "$@"; then echo "ok    $label"; else echo "FAIL  $label"; failed=1; fi
}
try() { rm -f "$log"; "$papercut" "$@" > /dev/null 2> "$tmp/err"; }
no_log() { [ ! -e "$log" ]; }
logged() { [ "$(cat "$log")" = "$1" ]; }
said() { grep -q -- "$1" "$tmp/err"; }

try "$transcript" toolu_real 2026-12-01 "mktemp fails" unresolved dotfiles
check "a failed tool call that no hook refused appends its line" logged "2026-12-01 · mktemp fails · unresolved · dotfiles"

try "$transcript" u-ask 2026-12-01 "slow build" "none" dotfiles
check "a user message's uuid is an event that appends" logged "2026-12-01 · slow build · none · dotfiles"

try "$transcript" toolu_hook 2026-12-01 "path read as options" unresolved dotfiles
check "a hook refusal is refused" [ $? -ne 0 ]
check "a hook refusal leaves the log alone" no_log
check "a hook refusal quotes the hook's reason" said "hook error: A word starting with -Users-"

try "$transcript" u-hook 2026-12-01 "path read as options" unresolved dotfiles
check "the refusal event's own uuid is refused too" no_log

try "$transcript" toolu_real,toolu_hook 2026-12-01 "two events" unresolved dotfiles
check "one hook refusal among several events refuses the line" no_log

try "$transcript" toolu_real,toolu_gone 2026-12-01 "mktemp fails" unresolved dotfiles
check "an id found nowhere refuses the line" no_log
check "an id found nowhere is named" said "toolu_gone is no tool_use id"

try "$transcript" a-1 2026-12-01 "path read as options" unresolved dotfiles
check "the uuid of the assistant event that made a refused call is refused" no_log

try "$tmp/absent.jsonl" toolu_real 2026-12-01 "mktemp fails" unresolved dotfiles
check "a missing transcript refuses the line" no_log

try "$transcript" "" 2026-12-01 "mktemp fails" unresolved dotfiles
check "no event id refuses the line" no_log

exit "$failed"
