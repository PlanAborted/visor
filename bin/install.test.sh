#!/usr/bin/env bash
# install --apply records the head it applied, and the settings it applied, only once the visor plugin runs from this
# checkout: while bin/bb-setup only says the plugin's records wait to move, it records neither, so the sync job and
# the next run apply them again. The repo is a copy holding install, a stand-in bb-setup and the files install links;
# bb and claude are stand-ins in the test's own home, whose ~/.bb/bin install puts first on PATH.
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
# The stand-in bb-setup exits as $tmp/setup-exit says (0 when empty).
printf '#!/bin/sh\necho "  ✓ bb-setup $*"\nexit $(cat %s/setup-exit 2> /dev/null || echo 0)\n' "$tmp" > "$repo/bin/bb-setup"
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
# The stand-in claude has the guards read from this repo.
printf '#!/bin/sh\necho %s\n' "'[{\"id\":\"guards@bb-setup\",\"readFromFolder\":\"$repo/claude/guards\"}]'" > "$HOME/.bb/bin/claude"
chmod +x "$repo/bin/bb-setup" "$repo/bin/npm-ready" "$HOME/.bb/bin/bb" "$HOME/.bb/bin/claude"
state="$HOME/.local/state/bb-setup"
head=$(git -C "$repo" rev-parse HEAD)

failed=0
check() { # check <what> <test>...
    local what=$1; shift
    if "$@"; then echo "ok    $what"; else echo "FAIL  $what"; failed=1; fi
}
apply() { "$repo/bin/install" --apply > "$tmp/out" 2>&1; }

: > "$tmp/source"
echo 75 > "$tmp/setup-exit"
apply
check "an apply whose plugin's records wait to move exits 75" [ $? -eq 75 ] || cat "$tmp/out"
check "it records no applied head" [ ! -e "$state/applied-head" ]
check "it records no applied settings" [ ! -e "$state/settings-inputs" ]
# Both ids listed (a move that installed visor, then failed to remove work): visor runs from here, bb-setup waits.
echo "path:$repo/bb-plugin-visor" > "$tmp/source"
apply
check "while bb-setup waits, an apply with visor running records no head either" [ ! -e "$state/applied-head" ]
echo 1 > "$tmp/setup-exit"
apply
check "an apply whose bb-setup failed exits 1" [ $? -eq 1 ]
check "it records no applied head" [ ! -e "$state/applied-head" ]
echo 0 > "$tmp/setup-exit"

echo "path:$repo/bb-plugin-visor" > "$tmp/source"
apply
check "an apply once visor runs from here passes" [ $? -eq 0 ] || cat "$tmp/out"
check "it records the head it applied" [ "$(cat "$state/applied-head" 2> /dev/null)" = "$head" ]
check "it records the settings it applied" [ -s "$state/settings-inputs" ]

exit $failed
