#!/usr/bin/env bash
# plugins-check passes when every plugin ~/.claude/settings.json turns on is installed, and fails naming each one that
# is not; a plugin turned off is no fault. It fails closed when the settings are missing or not JSON, or when
# `claude plugin list` fails. claude is a stand-in that lists $tmp/plugins, in the test's own home.
# Run: bin/plugins-check.test.sh
set -uo pipefail

check_cmd="$(cd "$(dirname "$0")" && pwd)/plugins-check"
tmp=$(cd "$(mktemp -d)" && pwd -P)
trap 'rm -rf "$tmp"' EXIT
export HOME="$tmp/home"
mkdir -p "$HOME/.claude" "$tmp/bin"
export PATH="$tmp/bin:$PATH"
printf '#!/bin/sh\n[ -e %s/list-fails ] && exit 1\ncat %s/plugins\n' "$tmp" "$tmp" > "$tmp/bin/claude"
chmod +x "$tmp/bin/claude"
echo '[{"id":"guards@visor"},{"id":"team@market"}]' > "$tmp/plugins"

failed=0
check() { # check <what> <test>...
    local what=$1; shift
    if "$@"; then echo "ok    $what"; else echo "FAIL  $what"; failed=1; fi
}
settings() { echo "$1" > "$HOME/.claude/settings.json"; }
run() { "$check_cmd" > "$tmp/out" 2>&1; }

settings '{"enabledPlugins":{"guards@visor":true,"team@market":true,"off@nowhere":false}}'
run
check "every plugin turned on is installed: it passes" [ $? -eq 0 ]
check "a plugin turned off is no fault" [ ! -s "$tmp/out" ]

settings '{"enabledPlugins":{"guards@visor":true,"guards@old":true,"other@market":true}}'
run
check "a plugin turned on but not installed fails" [ $? -eq 1 ]
check "it names each one" [ "$(grep -c -e "guards@old" -e "other@market" "$tmp/out")" = 2 ]
check "it names no installed one" [ -z "$(grep "guards@visor" "$tmp/out")" ]

rm "$HOME/.claude/settings.json"
run
check "missing settings fail" [ $? -eq 1 ]
check "it says they are missing" grep -q "settings.json is missing" "$tmp/out"

settings 'not json'
run
check "settings that are not JSON fail" [ $? -eq 1 ]
check "it says so" grep -q "is not JSON" "$tmp/out"

settings '{"enabledPlugins":{"guards@visor":true}}'
touch "$tmp/list-fails"
run
check "a failing claude plugin list fails" [ $? -eq 1 ]
check "it says so" grep -q "claude plugin list failed" "$tmp/out"

exit $failed
