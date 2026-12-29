#!/usr/bin/env bash
# setup-bb and the plugin id's move: on a laptop that still has the plugin work, --check and the landing's own apply
# (SETUP_BB_FROM_HOOK) only say the move waits, and a run of the user's runs bin/move-plugin-id --apply and stops when
# the move fails. A run fails on a tool, context file or project command script the plugin's running settings name that
# is not on the laptop. Beside the desktop app, the bb of visor's checks moves to the pinned version, with no login
# service, and waits while a practice bb runs from it.
# bb, the desktop app and the move are stand-ins.
# Run: bin/setup-bb.test.sh
set -uo pipefail

src="$(cd "$(dirname "$0")" && pwd)/setup-bb"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
repo="$tmp/repo"
# setup-bb puts ~/.bb/bin first on PATH: the stand-in bb sits there, in a home of the test's own.
mkdir -p "$repo/bin" "$repo/settings" "$repo/bb-app" "$repo/bb-plugin-visor" "$tmp/app" "$tmp/home/.bb/bin"
cp "$src" "$repo/bin/setup-bb"
echo '{}' > "$repo/settings/default.json"
echo '{"dependencies":{"bb-app":"2.0.0"}}' > "$repo/bb-app/package.json"
echo '{"lock":"2.0.0"}' > "$repo/bb-app/package-lock.json"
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
    "plugin config visor --json") [ -n "${CONFIG:-}" ] && cat "$CONFIG" && exit 0; exit 1 ;;
    # Under CONFIG, the rest of a run passes, so its exit says what the path check found.
    "theme dir") [ -n "${CONFIG:-}" ] && mkdir -p "$HOME/themes" && echo "$HOME/themes" && exit 0; exit 1 ;;
    "theme show --json") [ -n "${CONFIG:-}" ] && echo '{"themeId":"catppuccin-vivid"}' && exit 0; exit 1 ;;
    *) [ -n "${CONFIG:-}" ] && exit 0; exit 1 ;;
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

# The bb of visor's checks beside the desktop app. The stand-in npm installs the bb its folder's lockfile names.
cat > "$HOME/.bb/bin/npm" <<'SH'
#!/bin/sh
[ -n "${NPM_FAILS:-}" ] && exit 1
mkdir -p node_modules/.bin node_modules/bb-app/dist
cp package-lock.json node_modules/installed
printf '#!/bin/sh\n' > node_modules/.bin/bb; chmod +x node_modules/.bin/bb
SH
printf '#!/bin/sh\necho "$*" >> "%s/launchd-calls"\n' "$tmp" > "$HOME/.bb/bin/launchctl"
chmod +x "$HOME/.bb/bin/npm" "$HOME/.bb/bin/launchctl"
pinned="$HOME/.local/share/bb-app"
setup MOVED=1
check "a laptop with no bb of visor's checks gets none" [ ! -e "$pinned" ]

mkdir -p "$pinned/node_modules/bb-app/dist"
echo '{"lock":"1.0.0"}' > "$pinned/package-lock.json"
echo 'setTimeout(() => {}, 60000);' > "$pinned/node_modules/bb-app/dist/bb-app.js"
MODE=--check setup MOVED=1
check "--check says it would move to the pinned version" grep -q "missing: the bb of visor's checks at the pinned version 2.0.0" "$tmp/out"
check "--check installs nothing" [ ! -e "$pinned/node_modules/installed" ]
# A fenced practice bb runs from it through a link in its own home.
mkdir -p "$tmp/fenced/.local/share" && ln -s "$pinned" "$tmp/fenced/.local/share/bb-app"
node "$tmp/fenced/.local/share/bb-app/node_modules/bb-app/dist/bb-app.js" & running=$!
until pgrep -f "$tmp/fenced/.local/share/bb-app/node_modules/bb-app/dist/bb-app.js" > /dev/null; do sleep 0.1; done
setup MOVED=1
check "while a practice bb runs from it, it is left as it is" [ "$(cat "$pinned/package-lock.json")" = '{"lock":"1.0.0"}' -a ! -e "$pinned/node_modules/installed" ]
check "it says the next run moves it, and goes on" [ "$(grep -c -e "moves to 2.0.0 on the next run" -e "The visor plugin is installed from" "$tmp/out")" = 2 ]
kill "$running"; wait "$running" 2> /dev/null
setup MOVED=1 NPM_FAILS=1
check "an install that fails is said, and the rest of the run goes on" [ "$(grep -c -e "npm ci failed in" -e "The visor plugin is installed from" "$tmp/out")" = 2 ]
setup MOVED=1
check "the run after a failed install brings it to the pinned version" cmp -s "$repo/bb-app/package-lock.json" "$pinned/node_modules/installed"
check "with no login service" [ ! -e "$tmp/launchd-calls" -a ! -e "$HOME/Library/LaunchAgents" ]
rm "$pinned/node_modules/installed"
setup MOVED=1
check "a run at the pinned version installs nothing" [ ! -e "$pinned/node_modules/installed" ]
rm -r "$pinned" "$HOME/.bb/bin/npm" "$HOME/.bb/bin/launchctl"

# The paths the plugin's running settings name: its tools and its context files, each on this laptop or named.
pin=0123456789abcdef0123456789abcdef01234567
echo "$pin" > "$repo/show-tell.pin"
mkdir -p "$HOME/.local/share/show-tell/.build/release"
echo "$pin" > "$HOME/.local/share/show-tell/.build/built-pin"
for tool in hook heavy .local/share/show-tell/.build/release/show-tell; do printf '#!/bin/sh\n' > "$HOME/$tool"; chmod +x "$HOME/$tool"; done
touch "$HOME/ctx.md" "$HOME/ctx2.md"
# config <tools JSON or empty for the default> <contextFiles JSON> [projects JSON]: the settings bb answers with.
config() {
    jq -n --arg tools "$1" --arg context "$2" --arg projects "${3-}" '{ok: true,
        schema: {tools: {default: "{\"realSystemHook\":\"~/visor/claude/guards/hooks/gate-real-systems.sh\",\"heavySuite\":\"~/visor/bin/heavy-suite\",\"showTell\":\"~/.local/share/show-tell/.build/release/show-tell\"}"},
            contextFiles: {default: "{}"}},
        values: ({contextFiles: $context} + (if $tools == "" then {} else {tools: $tools} end)
            + (if $projects == "" then {} else {projects: $projects} end))}' > "$tmp/config"
}
export CONFIG="$tmp/config"
tools='{"realSystemHook":"~/hook","heavySuite":"~/heavy","showTell":"~/.local/share/show-tell/.build/release/show-tell"}'
config "$tools" "{\"change\":[\"$HOME/ctx.md\"],\"folders\":{\"$HOME\":[{\"path\":\"$HOME/ctx2.md\",\"when\":\"x\"}]}}"
setup MOVED=1
check "settings whose paths are all on this laptop pass the run" [ $? -eq 0 ]
check "they pass the path check" grep -q "Every tool, context file and project command the visor plugin's settings name is on this laptop" "$tmp/out" || cat "$tmp/out"

config "${tools/~\/heavy/~/gone/bin/heavy-suite}" "{\"always\":[\"$HOME/ctx.md\"],\"folders\":{\"$HOME\":[{\"path\":\"$HOME/gone.md\",\"when\":\"x\"}]}}"
setup MOVED=1
check "settings with a missing tool and context file fail the run" [ $? -eq 1 ]
check "it names the missing tool" grep -q "not on this laptop:.*~/gone/bin/heavy-suite (a tool" "$tmp/out"
check "it names the missing context file, given as an object" grep -q "not on this laptop:.*$HOME/gone.md (a context file" "$tmp/out"
check "it names no path that is there" [ -z "$(grep 'not on this laptop' "$tmp/out" | grep -e '~/hook' -e 'ctx.md')" ]

# A project's commands: a script under $HOME, one relative to a repo folder, a bare name, and a folder not on this laptop.
mkdir -p "$HOME/proj/.git" "$HOME/proj/bin" "$HOME/bin"
printf '#!/bin/sh\n' > "$HOME/proj/bin/check"; printf '#!/bin/sh\n' > "$HOME/bin/land"; chmod +x "$HOME/proj/bin/check" "$HOME/bin/land"
projects="{\"$HOME/proj\":{\"check\":\"bin/check && \$HOME/bin/land . && npm run check\",\"land\":\"$HOME/bin/land 'bin/check'\"},\"$HOME/elsewhere\":{\"check\":\"/gone/check\"},\"$HOME/notes\":{\"check\":\"none\"}}"
config "$tools" '{}' "$projects"
setup MOVED=1
check "project commands whose scripts are all on this laptop pass the run" [ $? -eq 0 ]
check "they pass the path check" grep -q "Every tool, context file and project command" "$tmp/out"

config "$tools" '{}' "${projects/\$HOME\/bin\/land . /\$HOME/.config/bin/npm-ready . }"
setup MOVED=1
check "a project command whose script moved fails the run" [ $? -eq 1 ]
check "it names the moved script and its project" grep -q "not on this laptop:.*$HOME/.config/bin/npm-ready (a command of $HOME/proj" "$tmp/out"
check "it names no script that is there, nor one of a folder not on this laptop" [ -z "$(grep 'not on this laptop' "$tmp/out" | grep -e 'bin/land' -e 'proj/bin/check' -e '/gone/check')" ]

config "$tools" '{}' "{\"$HOME/proj\":{\"quickCheck\":\"bin/gone --quick\"}}"
setup MOVED=1
check "a quickCheck relative to a repo folder that is not there fails the run" [ $? -eq 1 ]
check "it names the script in the folder" grep -q "not on this laptop:.*$HOME/proj/bin/gone (a command" "$tmp/out"

# A new repo's check script comes with its first task's branch, and main holds it only once that task lands.
fresh="$HOME/fresh"
git init --quiet -b main "$fresh"
in_fresh() { git -C "$fresh" -c user.name=t -c user.email=t@t -c core.hooksPath=/dev/null "$@"; }
in_fresh commit --quiet --allow-empty -m start
in_fresh checkout --quiet -b task
mkdir "$fresh/scripts"; printf '#!/bin/sh\n' > "$fresh/scripts/check.sh"; chmod +x "$fresh/scripts/check.sh"
in_fresh add scripts; in_fresh commit --quiet -m check
in_fresh checkout --quiet main
config "$tools" '{}' "{\"$fresh\":{\"check\":\"npm ci && ./scripts/check.sh\"}}"
setup MOVED=1
check "a check script only a task's branch holds passes the run" [ $? -eq 0 ]
check "it says the script is on a branch only" grep -q "scripts/check.sh is on a task's branch only" "$tmp/out"

check "it does not say every command is on this laptop" [ -z "$(grep 'Every tool, context file' "$tmp/out")" ]

config "$tools" '{}' "{\"$fresh\":{\"mainCheck\":\"./scripts/check.sh\"}}"
setup MOVED=1
check "a mainCheck script only a branch holds fails the run, as it runs on main" [ $? -eq 1 ]

config "$tools" '{}' "{\"$fresh\":{\"check\":\"scripts/never.sh\"}}"
setup MOVED=1
check "a check script no branch holds fails the run" [ $? -eq 1 ]

in_fresh checkout --quiet -b dropped
printf '#!/bin/sh\n' | tee "$fresh/gone.sh" > "$fresh/plain.sh"; chmod +x "$fresh/gone.sh"
in_fresh add .; in_fresh commit --quiet -m add
in_fresh rm --quiet gone.sh; in_fresh commit --quiet -m drop
in_fresh checkout --quiet main
config "$tools" '{}' "{\"$fresh\":{\"check\":\"./gone.sh && ./plain.sh\"}}"
setup MOVED=1
check "a script its branch dropped, or holds not executable, fails the run" [ "$(grep 'not on this laptop' "$tmp/out" | grep 'gone.sh' | grep -c 'plain.sh')" = 1 ]

config "$tools" '{}' "{\"$fresh\":{\"check\":\"npm ci && ./scripts/check.sh\"}}"
in_fresh merge --quiet --ff-only task
in_fresh rm --quiet scripts/check.sh; in_fresh commit --quiet -m moved
setup MOVED=1
check "a check script main deleted fails the run, though a branch still holds it" [ $? -eq 1 ]
check "it names the deleted script" grep -q "not on this laptop:.*scripts/check.sh (a command of $fresh" "$tmp/out"

config "" '{}'
setup MOVED=1
check "unset tools are checked at the plugin's default" grep -q "not on this laptop:.*~/visor/bin/heavy-suite" "$tmp/out"

config "$tools" '{"change":["~/ctx.md"]}'
setup MOVED=1
check "a context file given with ~ is missing, as the plugin reads it as written" grep -q "not on this laptop:.*~/ctx.md (a context file" "$tmp/out"

config "$tools" 'not json'
setup MOVED=1
check "a setting that is not JSON fails the run" [ $? -eq 1 ]
check "it says the paths are not checked" grep -q "paths are not checked: its tools, contextFiles or projects setting is not JSON" "$tmp/out"

rm "$tmp/config"
setup MOVED=1
check "a run whose bb gives no settings fails" [ $? -eq 1 ]
check "it says the paths are not checked" grep -q "paths are not checked: bb does not answer" "$tmp/out"

exit $failed
