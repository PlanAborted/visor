#!/usr/bin/env bash
# install --apply records the head it applied, and the settings it applied, only once the visor plugin runs from this
# checkout: while bin/setup-bb only says the plugin's records wait to move, it records neither, so the sync job and
# the next run apply them again. It moves the guards from the old id to guards@visor, and fails on a plugin the
# settings turn on that Claude Code lacks. The repo is a copy holding install, a stand-in setup-bb and the files
# install links; bb and claude are stand-ins in the test's own home, whose ~/.bb/bin install puts first on PATH.
# Run: bin/install.test.sh
set -uo pipefail

src="$(cd "$(dirname "$0")" && pwd)/install"
tmp=$(cd "$(mktemp -d)" && pwd -P)
trap 'rm -rf "$tmp"' EXIT
repo="$tmp/repo"
export HOME="$tmp/home"
mkdir -p "$repo/bin" "$repo/claude/rules" "$repo/claude/agents" "$repo/claude/guards" "$repo/settings" \
    "$repo/bb-plugin-visor/domains/settings" "$HOME/.bb/bin"
cp "$src" "$repo/bin/install"
for doc in ENGINEERING.md STANDARDS.md CONTEXT-FORMAT.md rules/r.md agents/a.md; do echo doc > "$repo/claude/$doc"; done
echo '{}' > "$repo/settings/default.json"
# The stand-in setup-bb exits as $tmp/setup-exit says (0 when empty).
printf '#!/bin/sh\necho "  ✓ setup-bb $*"\nexit $(cat %s/setup-exit 2> /dev/null || echo 0)\n' "$tmp" > "$repo/bin/setup-bb"
printf '#!/bin/sh\nexit 0\n' > "$repo/bin/npm-ready"
git -C "$repo" init -q -b main && git -C "$repo" add -A && git -C "$repo" -c user.name=t -c user.email=t@t commit -qm one
# The stand-in bb names the visor plugin's source as $tmp/source says, and builds and reloads nothing it is asked to.
cat > "$HOME/.bb/bin/bb" <<SH
#!/bin/sh
case "\$*" in
    "plugin source visor --json") [ -s $tmp/source ] && echo "{\"resolved\":\"\$(cat $tmp/source)\"}" && exit 0; exit 1 ;;
esac
exit 0
SH
# The stand-in claude lists the plugins $tmp/plugins holds, the guards read from this repo by default, and writes
# every other plugin call to $tmp/claude-calls.
echo "[{\"id\":\"guards@visor\",\"readFromFolder\":\"$repo/claude/guards\"}]" > "$tmp/plugins"
cat > "$HOME/.bb/bin/claude" <<SH
#!/bin/sh
[ "\$*" = "plugin list --json" ] && cat $tmp/plugins && exit 0
[ "\$1" = plugin ] && echo "\$*" >> $tmp/claude-calls
exit 0
SH
cp "$(dirname "$src")/plugins-check" "$repo/bin/plugins-check"
# The settings turn on the guards only.
mkdir -p "$HOME/.claude" && echo '{"enabledPlugins":{"guards@visor":true}}' > "$HOME/.claude/settings.json"
chmod +x "$repo/bin/setup-bb" "$repo/bin/npm-ready" "$repo/bin/plugins-check" "$HOME/.bb/bin/bb" "$HOME/.bb/bin/claude"
state="$HOME/.local/state/visor"
head=$(git -C "$repo" rev-parse HEAD)

failed=0
check() { # check <what> <test>...
    local what=$1; shift
    if "$@"; then echo "ok    $what"; else echo "FAIL  $what"; failed=1; fi
}
apply() { "$repo/bin/install" --apply > "$tmp/out" 2>&1; }

# A laptop whose guards run under the old id: it goes first, then the marketplace is added again and installs visor.
echo "[{\"id\":\"guards@bb-setup\",\"readFromFolder\":\"$repo/claude/guards\"}]" > "$tmp/plugins" # name-check: stored text
"$repo/bin/install" --dry-run > "$tmp/out" 2>&1
check "a dry run moves no guards" [ ! -e "$tmp/claude-calls" ]
check "a dry run makes no state folder" [ ! -e "$state" ]
apply
moved=$(printf '%s\n' "plugin uninstall guards@bb-setup --scope user" "plugin marketplace remove bb-setup") # name-check: stored text
moved+=$(printf '\n%s' "plugin marketplace add $repo/claude --scope user" "plugin install guards@visor --scope user")
check "an apply moves the guards to guards@visor, the old id first" [ "$(cat "$tmp/claude-calls" 2> /dev/null)" = "$moved" ]
echo "[{\"id\":\"guards@visor\",\"readFromFolder\":\"$repo/claude/guards\"}]" > "$tmp/plugins"
rm -f "$tmp/claude-calls"
apply
check "guards@visor read from this repo changes nothing" [ ! -e "$tmp/claude-calls" ]
rm -rf "$HOME/.local/state"

# A laptop set up under the old name: its records move to the new folder once, and the old folder goes.
old="$HOME/.local/state/bb-setup" # name-check: stored text
mkdir -p "$old" "$state" && echo old-head > "$old/applied-head" && echo old-log > "$old/apply.log" && echo new-log > "$state/apply.log"
"$repo/bin/install" --dry-run > "$tmp/out" 2>&1
check "a dry run leaves the old state folder" [ -d "$old" ]
: > "$tmp/source"
echo 75 > "$tmp/setup-exit"
apply
check "an apply moves the old state folder's records" [ "$(cat "$state/applied-head" 2> /dev/null)" = old-head ]
check "a record the new folder holds stays" [ "$(cat "$state/apply.log" 2> /dev/null)" = new-log ]
check "the old state folder is gone" [ ! -e "$old" ]
rm -rf "$state"

: > "$tmp/source"
echo 75 > "$tmp/setup-exit"
apply
check "an apply whose plugin's records wait to move exits 75" [ $? -eq 75 ] || cat "$tmp/out"
check "it records no applied head" [ ! -e "$state/applied-head" ]
check "it records no applied settings" [ ! -e "$state/settings-inputs" ]
# Both ids listed (a move that installed visor, then failed to remove work): visor runs from here, setup-bb waits.
echo "path:$repo/bb-plugin-visor" > "$tmp/source"
apply
check "while setup-bb waits, an apply with visor running records no head either" [ ! -e "$state/applied-head" ]
echo 1 > "$tmp/setup-exit"
apply
check "an apply whose setup-bb failed exits 1" [ $? -eq 1 ]
check "it records no applied head" [ ! -e "$state/applied-head" ]
echo 0 > "$tmp/setup-exit"

echo "path:$repo/bb-plugin-visor" > "$tmp/source"
apply
check "an apply once visor runs from here passes" [ $? -eq 0 ] || cat "$tmp/out"
check "it records the head it applied" [ "$(cat "$state/applied-head" 2> /dev/null)" = "$head" ]
check "it records the settings it applied" [ -s "$state/settings-inputs" ]
check "it checks the plugins the settings turn on" grep -q "✓ every plugin ~/.claude/settings.json turns on is installed" "$tmp/out"

# A plugin the settings turn on that Claude Code lacks fails the apply, by its id.
jq '.enabledPlugins["gone@nowhere"] = true' "$HOME/.claude/settings.json" > "$tmp/s" && mv "$tmp/s" "$HOME/.claude/settings.json"
rm -f "$state/applied-head"
apply
check "an apply whose settings turn on a plugin that is not installed exits 4, visor applied" [ $? -eq 4 ]
check "it names the plugin" grep -q "gone@nowhere" "$tmp/out"
check "it still applies visor, which runs no plugin of another marketplace" [ "$(cat "$state/applied-head" 2> /dev/null)" = "$head" ]
echo 75 > "$tmp/setup-exit"
apply
check "while the move waits, a missing plugin leaves the exit 75" [ $? -eq 75 ]
echo 0 > "$tmp/setup-exit"
jq 'del(.enabledPlugins["gone@nowhere"])' "$HOME/.claude/settings.json" > "$tmp/s" && mv "$tmp/s" "$HOME/.claude/settings.json"

# A layer with bin/pre-push: the main checkout's apply runs it before every push, in place of the dotfiles' old hook.
mkdir -p "$tmp/layer/bin" && printf '#!/bin/sh\n' > "$tmp/layer/bin/pre-push" && chmod +x "$tmp/layer/bin/pre-push"
git -C "$repo" config hook.leak-check.event pre-push && git -C "$repo" config hook.leak-check.command /gone
"$repo/bin/install" --apply --layer "$tmp/layer" > "$tmp/out" 2>&1
check "an apply with a layer's pre-push sets it as the repo's pre-push hook" \
    [ "$(git -C "$repo" config hook.layer-pre-push.event) $(git -C "$repo" config hook.layer-pre-push.command)" = "pre-push $repo/layer/bin/pre-push" ]
check "it drops the old hook" [ -z "$(git -C "$repo" config --get-regexp '^hook\.leak-check\.')" ]
"$repo/bin/install" --apply > "$tmp/out" 2>&1
check "the next apply says the hook is set" grep -q "The layer's pre-push runs before every push of this repo" "$tmp/out"
git -C "$repo" config --remove-section hook.layer-pre-push

# A worktree whose laptop holds the guards by the old id leaves them, and never installs them from the worktree.
git -C "$repo" worktree add -q "$tmp/tree" 2> /dev/null
mkdir -p "$tmp/tree/bin" && cp "$repo/bin/install" "$repo/bin/plugins-check" "$repo/bin/setup-bb" "$repo/bin/npm-ready" "$tmp/tree/bin/"
mkdir -p "$tmp/tree/claude/guards"
echo "[{\"id\":\"guards@bb-setup\",\"readFromFolder\":\"$repo/claude/guards\"}]" > "$tmp/plugins" # name-check: stored text
echo '{"enabledPlugins":{"guards@bb-setup":true}}' > "$HOME/.claude/settings.json" # name-check: stored text
rm -f "$tmp/claude-calls"
"$tmp/tree/bin/install" --apply --layer "$tmp/layer" > "$tmp/out" 2>&1
check "a worktree sets no pre-push hook" [ -z "$(git -C "$repo" config --get-regexp '^hook\.')" ]
check "a worktree says the guards stay by the old id" grep -q "(a worktree leaves it: the main checkout's run moves it)" "$tmp/out"
check "it changes no plugin" [ ! -e "$tmp/claude-calls" ]

exit $failed
