#!/usr/bin/env bash
# side-by-side runs the parts of a test at once, each in a folder of its own, and prints them in the order given. It
# fails when a part fails, ends early or is missing.
# Run: bin/side-by-side.test.sh
set -uo pipefail

. "$(dirname "$0")/side-by-side"
made=$(mktemp -d)
trap 'rm -rf "$made"' EXIT
failed=0
expect() { # expect <label> <want> <got>
    if [ "$3" = "$2" ]; then echo "ok    $1"; else echo "FAIL  $1: got [$3], want [$2]"; failed=1; fi
}
run() { side_by_side "$@" 2> /dev/null | paste -sd, -; echo "exit ${PIPESTATUS[0]}"; }

setup() { echo "set up" > "$tmp/file"; }
# It ends once the part after it has begun, so the two run at once, and it sets names a test commonly uses.
waits() { for _ in {1..100}; do [ -e "$made/begun" ] && break; sleep 0.1; done; out=x status=1 part=x n=9; [ -e "$made/begun" ] && echo "first"; }
begins() { touch "$made/begun"; echo "second, $(cat "$tmp/file")"; echo changed > "$tmp/file"; }
reads() { echo "third, $(cat "$tmp/file")"; }
fails() { echo "FAIL  a check"; failed=1; }
stops() { echo "half"; exit 0; }

expect "parts run at once, each in its own folder, and print in the order given" "first,second, set up,third, set up
exit 0" "$(run setup waits begins reads)"
expect "a part that fails fails the test, and the others still print" "FAIL  a check,third, set up
exit 1" "$(run setup fails reads)"
expect "a part that ends before its last line fails the test" "half,FAIL  the part stops ended before its last check
exit 1" "$(run setup stops)"
expect "a part that is no function fails the test" "FAIL  the part gone ended before its last check
exit 1" "$(run setup gone)"
exit "$failed"
