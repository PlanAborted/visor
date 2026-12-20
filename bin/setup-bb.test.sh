#!/usr/bin/env bash
# setup-bb and the plugin id's move: on a laptop that still has the plugin work, --check and the landing's own apply
# (SETUP_BB_FROM_HOOK) only say the move waits, and a run of the user's runs bin/move-plugin-id --apply and stops when
# the move fails. bb, the desktop app and the move are stand-ins.
# Run: bin/setup-bb.test.sh
set -uo pipefail

src="$(cd "$(dirname "$0")" && pwd)/setup-bb"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
repo="$tmp/repo"
# setup-bb puts ~/.bb/bin first on PATH: the stand-in bb sits there, in a home of the test's own.
mkdir -p "$repo/bin" "$repo/settings" "$repo/bb-plugin-visor" "$tmp/app" "$tmp/home/.bb/bin"
cp "$src" "$repo/bin/setup-bb"
echo '{}' > "$repo/settings/default.json"
git -C "$repo" init -q && git -C "$repo" config core.hooksPath .githooks
touch "$tmp/server"

# The stand-in bb: the plugin work is installed while WORK is set, and the bb command is on PATH.
cat > "$tmp/home/.bb/bin/bb" <<'SH'
#!/bin/sh
case "$*" in
    "plugin list --json") [ -n "${LIST_FAILS:-}" ] && exit 1
        old=; [ -n "${WORK:-}" ] && old=',{"id":"work"}' # name-check: stored text
        new=; [ -n "${MOVED:-}" ] && new=',{"id":"visor"}'
        printf '{"plugins":[{"id":"bb--git"}%s%s]}\n' "$old" "$new" ;;
    "plugin source visor --json") [ -n "${MOVED:-}" ] && echo "{\"resolved\":\"path:$REPO_PLUGIN\"}" && exit 0; exit 1 ;;
    "settings cli-command show") echo "bb is installed at /usr/local/bin/bb" ;;
    *) exit 1 ;;
esac
SH
# The stand-in move: it logs its arguments and exits as MOVE_EXIT says.
cat > "$repo/bin/move-plugin-id" <<'SH'
#!/bin/sh
echo "$*" >> "$MOVE_CALLS"
echo "Refused: thr_a is active"
exit "${MOVE_EXIT:-0}"
SH
chmod +x "$tmp/home/.bb/bin/bb" "$repo/bin/move-plugin-id"
export REPO_PLUGIN="$(cd "$repo" && pwd -P)/bb-plugin-visor" HOME="$tmp/home" BB_DESKTOP_APP="$tmp/app" BB_SERVER_URL="file://$tmp/server" MOVE_CALLS="$tmp/calls"

failed=0
check() { # check <label> <condition...>
    local label="$1"
    shift
    if "$@"; then echo "ok    $label"; else echo "FAIL  $label"; failed=1; fi
}
setup() { rm -f "$tmp/calls"; env "$@" "$repo/bin/setup-bb" ${MODE:-} > "$tmp/out" 2>&1; }

MODE=--check setup WORK=1
check "--check with the plugin work exits 0" [ $? -eq 0 ]
check "--check says the move waits" grep -q "pending: the move of the plugin's records" "$tmp/out"
check "--check runs no move" [ ! -e "$tmp/calls" ]

setup WORK=1 SETUP_BB_FROM_HOOK=1
check "the landing's own apply exits 75, the move waits" [ $? -eq 75 ]
check "the landing's own apply says the move waits" grep -q "pending: the move of the plugin's records" "$tmp/out"
check "the landing's own apply runs no move" [ ! -e "$tmp/calls" ]
check "nothing after the move runs: no plugin is installed" [ -z "$(grep -i 'installing the visor plugin' "$tmp/out")" ]

setup WORK=1 MOVE_EXIT=75
check "a run of the user's whose move waits on a thread exits 75" [ $? -eq 75 ]
check "it says the move waits" grep -q "The move waits until no thread runs" "$tmp/out"

setup WORK=1 MOVE_EXIT=1
check "a run of the user's whose move fails exits 1" [ $? -eq 1 ]
check "it ran the move with --apply on this bb" grep -q -- "--bb bb  *--apply" "$tmp/calls"
check "it says the move did not finish" grep -q "The move did not run or did not finish" "$tmp/out"

setup LIST_FAILS=1
check "a run whose plugin list bb cannot give exits 1" [ $? -eq 1 ]
check "it says it cannot tell" grep -q "did not list its plugins" "$tmp/out"
check "it runs no move and installs nothing" [ ! -e "$tmp/calls" ] && ! grep -qi 'installing the visor plugin' "$tmp/out"

setup
check "a laptop with no plugin work runs no move" [ ! -e "$tmp/calls" ]
check "it says nothing of a move" [ -z "$(grep -i 'move' "$tmp/out")" ]

setup WORK=1 MOVED=1
check "a move that passes says so" grep -q "Moved the plugin's records to the id visor" "$tmp/out"
check "and goes on to find visor installed from the repo" grep -q "The visor plugin is installed from" "$tmp/out"

exit $failed
