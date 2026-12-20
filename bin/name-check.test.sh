#!/usr/bin/env bash
# name-check fails a repo whose tracked file calls the plugin by its old name, in either form and any case, or names its
# old id, command, folder, skill or chief tools, and passes the new names, a word or a path that only holds work, an
# untracked file, the skipped recorded data and the move script, and a line marked as stored text. The setup's old
# name, bb-setup or the bb setup, fails the same way.
# Each case is a fresh temp git repo.
# Run: bin/name-check.test.sh
set -uo pipefail

name_check="$(cd "$(dirname "$0")" && pwd)/name-check"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

failed=0
check() { # check <label> <condition...>
    local label="$1"
    shift
    if "$@"; then echo "ok    $label"; else echo "FAIL  $label"; failed=1; fi
}
# repo <text> <path>: a fresh repo with one tracked file at <path> holding <text>; prints the repo's folder.
repo() {
    local dir
    dir=$(mktemp -d "$tmp/repo.XXXXXX")
    mkdir -p "$dir/$(dirname "$2")"
    git -C "$dir" init -q
    printf '%s\n' "$1" > "$dir/$2"
    git -C "$dir" add -f "$2"
    echo "$dir"
}
passes() { "$name_check" "$1" > /dev/null 2> "$tmp/err"; }
fails() { ! "$name_check" "$1" > /dev/null 2> "$tmp/err"; }

check "a tracked file with 'the work plugin' fails" fails "$(repo 'Ask the work plugin.' README.md)"
check "the failure names the file and line" grep -q 'README.md:1:Ask the work plugin.' "$tmp/err"
check "'the \`work\` plugin' fails" fails "$(repo 'In bb, the `work` plugin gives it.' docs/a.md)"
check "'Work plugin' as a title fails" fails "$(repo 'const SENDER_TITLE = "Work plugin";' kernel/notice.ts)"
check "a phrase a line break splits fails" fails "$(repo $'Sign in: the work\nplugin reads the token.' SETUP.md)"
check "the failure of a split phrase names its first line" grep -q '^SETUP.md:1:' "$tmp/err"
check "a phrase split inside a comment fails" fails "$(repo $'# a write to the work\n# plugin\'s record' bin/gate.sh)"
check "a word that ends in work passes" passes "$(repo 'The framework plugin loads.' README.md)"
check "the visor plugin passes" passes "$(repo 'Ask the visor plugin.' README.md)"
for old in 'cd bb-plugin-work' 'Run bb work show <thread-id>.' '"$(bb work edits x)"' 'endsWith(`\nbb work card ${id}`)' \
    'bb plugin config work --json' 'bb plugin rpc call work task_get' 'fetch("/api/v1/plugins/work/rpc/x")' \
    'const RPC = /\/plugins\/work\/rpc\//;' '[data-bb-plugin="work"] button' 'pluginId === "work"' "plugin_id = 'work'" \
    'const PLUGIN_ID = "work";' '    name: "work",' 'name: work' 'Read skills/work/SKILL.md.' 'skills: ["work", "grilling"]' \
    'Start it with /work and the ask.' 'Run `/work SHOP-1`.' 'set sidebar.threadListProvider work/tasks' \
    'tab plugin-fixed:work:chief' '"$bb" work chief fault x' '"${BB[@]}" work show x' 'Read them with chief_tasks.' 'mcp__bb-bridge__chief_start'; do
    check "the old name in '$old' fails" fails "$(repo "$old" README.md)"
done
for new in 'cd bb-plugin-visor' 'bb visor show, /run-task and visor_chief_tasks.' 'bb workflow and bb worktree' \
    'take-ticket for /code/work' 'join(dir, "work")' 'the ~/work folder' 'a /workflow file' 'storageKey="work:on-you-open"' \
    "plugin_id in ('visor', 'work')" 'name: "work", sources: []' 'the session works on chief_tasksx' 'row("thr_chief_start")'; do
    check "'$new' passes" passes "$(repo "$new" README.md)"
done
for old in 'Pull the bb setup.' 'The bb setup is in place.' 'run bin/install from bb-setup' 'cd ~/BB-Setup' 'BB_SETUP_FROM_HOOK=1 bin/install'; do
    check "the setup's old name in '$old' fails" fails "$(repo "$old" README.md)"
done
for new in 'Pull visor.' 'run bin/setup-bb' 'the bb setups page' 'a bbsetup flag'; do
    check "'$new' passes" passes "$(repo "$new" README.md)"
done
check "the setup's old name on a line marked as stored text passes" passes "$(repo 'OLD="$HOME/.local/state/bb-setup" # name-check: stored text' bin/install)"
dir=$(repo 'Run bb work show.' notes/old.md)
check "a file a given pathspec leaves out passes" "$name_check" "$dir" ':!notes/'
check "without it, the same file fails" fails "$dir"
check "the move script, which names the old id, passes" passes "$(repo 'bb plugin remove work' bin/move-plugin-id)"
check "an old name on a line marked as stored text passes" passes "$(repo 'OLD = "Read the tasks with chief_tasks"; // name-check: stored text' kernel/said.ts)"
check "a replay of recorded data passes" passes "$(repo 'the work plugin' bb-plugin-visor/test/replay/thr_a.json)"
check "a decision record passes" passes "$(repo 'Run bb-setup again.' bb-plugin-visor/docs/adr/0002-x.md)"
check "the gallery's real-size seeds pass" passes "$(repo 'the work plugin' ui-gallery/seed/real.json)"
check "a line marked as stored text passes" passes "$(repo 'LABEL = "From the work plugin"; // name-check: stored text' kernel/said.ts)"
dir=$(repo 'Ask the visor plugin.' README.md)
echo 'the work plugin' > "$dir/notes.md"
check "an untracked file passes" passes "$dir"
check "a folder that is no git checkout fails" fails "$tmp"
dir=$(repo 'Ask the work plugin.' README.md)
printf 'broken' > "$dir/.git/index"
check "a repo whose index git cannot read fails" fails "$dir"
check "that failure names git grep" grep -q 'git grep failed' "$tmp/err"


exit $failed
