#!/usr/bin/env bash
# ui-gallery-nightly tells the phone and the chief of a baseline it rendered that fails, and nobody of one that
# passes or was cached; detached, the render outlives the automation's process group, which bb kills once the
# script ends. It runs a copy of the script in a temp repo with a main branch, beside a stub bin/ui-gallery that
# answers as UI_STATUS and UI_OUTPUT say, with a stub bb on PATH that records each call, and HOME in the temp dir.
# Run: bin/ui-gallery-nightly.test.sh
set -uo pipefail

src="$(cd "$(dirname "$0")" && pwd)/ui-gallery-nightly"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
repo="$tmp/repo"
stubs="$tmp/stubs"
export HOME="$tmp/home" CALLS="$tmp/calls"
mkdir -p "$repo/bin" "$stubs" "$HOME"
cp "$src" "$repo/bin/ui-gallery-nightly"
command git -C "$repo" -c user.name=test -c user.email=test@example.com -c commit.gpgsign=false init -q -b main
command git -C "$repo" -c user.name=test -c user.email=test@example.com -c commit.gpgsign=false commit -q --allow-empty -m base
cat > "$repo/bin/ui-gallery" <<'STUB'
#!/usr/bin/env bash
printf '%s\n' "$*" > "$HOME/gallery-args"
[ -n "${UI_SLEEP:-}" ] && sleep "$UI_SLEEP"
printf '%s\n' "$UI_OUTPUT"
[ -n "${UI_DONE:-}" ] && touch "$UI_DONE"
exit "${UI_STATUS:-0}"
STUB
cat > "$stubs/bb" <<'STUB'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "$CALLS"
STUB
chmod +x "$repo/bin/ui-gallery" "$stubs/bb"
node=$(command -v node) || { echo "FAIL  no node to replay bb's runner"; exit 1; }
export PATH="$stubs:/usr/bin:/bin:/usr/sbin"

failed=0
check() { # check <label> <condition...>
    local label="$1"
    shift
    if "$@"; then echo "ok    $label"; else echo "FAIL  $label"; failed=1; fi
}
night() { rm -f "$CALLS"; "$repo/bin/ui-gallery-nightly" > /dev/null 2>&1; }
called() { grep -q "$1" "$CALLS" 2> /dev/null; }
silent() { [ ! -s "$CALLS" ]; }

report="$tmp/baseline"
mkdir -p "$report"
printf '# UI gallery\n\n- overflow: div "Go" spills 3 px (desktop/go--task.png)\n' > "$report/report.md"
UI_STATUS=1 UI_OUTPUT="Captures and report: $report" night
check "a failed render sends a push notification" called '^push-notifications send --title The nightly gallery fails on main'
check "a failed render tells the chief its failures" called 'spills 3 px'
check "the chief's notice says how many failures, and where" called "1 distinct failures, in $report"

UI_STATUS=1 UI_OUTPUT="Cached baseline of main's plugin: $report" night
check "a cached failing baseline tells nobody again" silent

UI_STATUS=0 UI_OUTPUT="Captures and report: $report" night
check "a passing render tells nobody" silent
check "the nightly render loads bb anew for each pane" test "$(cat "$HOME/gallery-args")" = "--baseline --cold"

UI_STATUS=1 UI_OUTPUT="ui-gallery: npm-ready failed in /tmp/gallery" night
check "a render that wrote no report says so" called 'the render wrote no report (exit 1)'

printf '# UI gallery\n\n- crashed: the seeded template failed: seed: bb visor set thr_x failed: bb did not respond\n' > "$report/report.md"
UI_STATUS=1 UI_OUTPUT="Captures and report: $report" night
check "a render whose setup failed tells the chief the step" called 'the seeded template failed: seed: bb visor set thr_x failed'

# bb runs a script in a process group of its own and kills the group once the script ends (its automations plugin,
# executeWithProcessGroup): replayed here with node, on a routine script that detaches.
rm -f "$tmp/done"
cat > "$tmp/routine.sh" <<EOF
exec "$repo/bin/ui-gallery-nightly" --detach
EOF
UI_SLEEP=2 UI_DONE="$tmp/done" UI_OUTPUT="Captures and report: $report" "$node" -e '
const { spawn } = require("node:child_process");
const run = spawn("bash", [process.argv[1]], { detached: true, stdio: ["ignore", "pipe", "pipe"] });
run.stdout.resume(); run.stderr.resume();
run.once("close", () => { try { process.kill(-run.pid, "SIGKILL"); } catch {} });
' "$tmp/routine.sh"
for _ in 1 2 3 4 5 6 7 8; do [ -f "$tmp/done" ] && break; sleep 1; done
check "a detached render outlives the routine's process group" test -f "$tmp/done"
exit "$failed"
