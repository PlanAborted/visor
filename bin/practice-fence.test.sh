#!/usr/bin/env bash
# practice-fence opens a practice bb that nothing can leave: ui-gallery/practice/prove-fence.sh finds no way out of it, and
# finds one once a rule of the fence is taken out, so the proof itself can fail. A stand-in logs each call, answers a
# merge, and fails when a walk asks. A fence past the limit is refused, and close leaves no process and no folder.
# It needs macOS's sandbox-exec and the pinned bb of this laptop.
# Run: bin/practice-fence.test.sh
set -uo pipefail

here="$(cd "$(dirname "$0")/.." && pwd)"
fence="$here/bin/practice-fence"
[ -f "$HOME/.local/share/bb-app/node_modules/bb-app/dist/bb-app.js" ] || { echo "practice-fence.test: no pinned bb on this laptop (make the folder ~/.local/share/bb-app, then run bin/setup-bb), so the fence is not proven" >&2; exit 1; }
tmp=$(mktemp -d)
port=""
# A file cp cannot read stops it, as one does that a run of the plugin's tests deletes meanwhile.
cache="$here/bb-plugin-visor/node_modules/.cache/practice-fence-test-$$"
trap '[ -z "$port" ] || "$fence" close "$port" 2> /dev/null; rm -rf "$tmp" "$cache"' EXIT

failed=0
check() { # check <label> <condition...>
    local label="$1"
    shift
    if "$@"; then echo "ok    $label"; else echo "FAIL  $label"; failed=1; fi
}
fails() { ! "$@" > /dev/null 2>&1; }

"$here/bin/npm-ready" "$here/bb-plugin-visor" > /dev/null && mkdir -p "$cache" && touch "$cache/goes" && chmod 000 "$cache/goes"
port="$("$fence" open --bare "$here")" || { echo "FAIL  the fenced bb did not open"; exit 1; }
root="$("$fence" root "$port")"
check "the copy leaves the cache of the plugin's tests out" test ! -e "$root/tree/bb-plugin-visor/node_modules/.cache"
check "the copy holds the rest of the plugin" test -z "$(diff <(ls -A "$here/bb-plugin-visor" "$here/bb-plugin-visor/node_modules" | grep -v '^/\|^\.cache$') <(ls -A "$root/tree/bb-plugin-visor" "$root/tree/bb-plugin-visor/node_modules" | grep -v '^/\|^\.cache$'))"

check "nothing leaves the fence" "$here/ui-gallery/practice/prove-fence.sh" "$port"

# The proof on a checkout whose fence lets a write out.
mkdir -p "$tmp/open/bin" "$tmp/open/ui-gallery"
cp "$fence" "$tmp/open/bin/" && cp -R "$here/ui-gallery/practice" "$tmp/open/ui-gallery/"
grep -v '^(deny file-write\*)$' "$here/ui-gallery/practice/fence.sb" > "$tmp/open/ui-gallery/practice/fence.sb"
"$tmp/open/ui-gallery/practice/prove-fence.sh" "$port" > "$tmp/holed" 2>&1
check "the proof fails on a fence with a hole" test $? -ne 0
check "the proof names the hole" grep -q '^FAULT: a write to /tmp works inside the fence' "$tmp/holed"

inside() { "$fence" run "$port" /bin/zsh -lc "$1"; }
echo '{"https://github.com/demo/shop/pull/7":{"number":7,"state":"OPEN","headRefOid":"abc","mergeCommit":null}}' > "$root/pulls.json"
inside 'gh pr merge https://github.com/demo/shop/pull/7' > /dev/null
check "a merge is kept by the stand-in" test "$(inside 'gh pr view https://github.com/demo/shop/pull/7 --json state')" = '{"state":"MERGED"}'
check "what the pull requests began as stays" grep -q '"state":"OPEN"' "$root/pulls.json"
check "each call is logged" grep -q '"tool":"gh","args":\["pr","merge"' "$root/calls.ndjson"
check "a call the stand-in does not know fails" fails inside 'gh repo delete demo/shop'
echo acli > "$root/fails"
check "a stand-in fails when the walk asks" fails inside 'acli jira workitem transition --key SHOP-1 --status Done'

# Six walks take a place at once, in a HOME of the test's own, where nothing real runs: the limit counts the folders marked
# fenced. A practice-bb whose claim takes a while makes them overlap.
mkdir -p "$tmp/home/.local/share" "$tmp/slow/bin"
cp "$fence" "$tmp/slow/bin/"
cat > "$tmp/slow/bin/practice-bb" <<'STUB'
#!/usr/bin/env bash
sleep 0.3
[ "$1" = claim ] || exit 0
mkdir "$HOME/.local/share/bb-practice-$$" && echo $$
STUB
chmod +x "$tmp/slow/bin/practice-bb"
for walk in 1 2 3 4 5 6; do
    HOME="$tmp/home" "$tmp/slow/bin/practice-fence" claim-place > "$tmp/place-$walk" 2>&1 &
done
wait
check "of six walks at once, four take a place" test "$(ls "$tmp/home/.local/share"/bb-practice-*/fenced | wc -l)" -eq 4
check "the others are refused, with the reason" test "$(grep -l 'run already' "$tmp"/place-* | wc -l)" -eq 2
idle="$(ls -d "$tmp/home/.local/share"/bb-practice-* | grep -v lock | head -1)"
touch -t 202601010000 "$idle/fenced"
# The process that keeps its place, by the folder its command line names.
bash -c 'exec -a "$1/bb" sleep 60' _ "$idle" &
HOME="$tmp/home" "$tmp/slow/bin/practice-fence" claim-place > "$tmp/place-7" 2>&1
check "a bb no walk used for long gives its place" test "$? $([ -e "$idle" ] && echo kept)" = "0 "

"$fence" close "$port"
check "close deletes its folder" test ! -e "$root"
check "close leaves no process" fails pgrep -f "$root/"
port=""
exit "$failed"
