#!/usr/bin/env bash
# check --quick runs each suite only when the change reaches its files; check alone runs every suite. Each suite
# prints its seconds, and the first that fails ends check with its output.
# It runs a copy of bin/check in a temp repo with a main branch, whose suites are stubs that pass.
# Run: bin/check.test.sh
set -uo pipefail
# A part's check runs this test with its own base set: the runs below name theirs.
unset BB_CHECK_BASE

src="$(cd "$(dirname "$0")" && pwd)/check"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
repo="$tmp/repo"
FAILED=0

mkdir -p "$repo/bin" "$repo/.githooks" "$repo/claude/guards/hooks/test" "$repo/bb-app" "$repo/ui-gallery" "$repo/bb-plugin-visor"
cp "$src" "$repo/bin/check"
for stub in .githooks/post-merge claude/guards/hooks/gate.sh bin/setup-bb.test.sh bin/install.test.sh bin/plugins-check.test.sh bin/heavy-suite.test.sh bin/npm-ready.test.sh bin/papercut.test.sh bin/move-plugin-id.test.sh bin/name-check bin/name-check.test.sh bin/settings-check.test.sh bin/practice-bb.test.sh bin/ui-gallery.test.sh bin/ui-gallery-nightly.test.sh claude/guards/hooks/test/gate.test.sh; do
    printf '#!/usr/bin/env bash\nexit 0\n' > "$repo/$stub"
done
for stub in bin/setup-bb bin/move-plugin-id bin/plugins-check bin/heavy-suite bin/npm-ready bin/settings-check bin/practice-bb bin/ui-gallery-nightly; do printf '#!/usr/bin/env bash\n' > "$repo/$stub"; done
# The gallery's stub fails its presses when PRESSES_FAIL is set.
printf '#!/usr/bin/env bash\n[ "$1" != --presses ] || [ -z "${PRESSES_FAIL:-}" ] || { echo "moved: message task"; exit 1; }\n' > "$repo/bin/ui-gallery"
chmod +x "$repo/bin/npm-ready" "$repo/bin/name-check" "$repo/bin/ui-gallery" "$repo/bin/settings-check"
# The plugin's own check passes: bun and npm are stubs.
mkdir -p "$tmp/tools" && printf '#!/usr/bin/env bash\n' | tee "$tmp/tools/bun" > "$tmp/tools/npm" && chmod +x "$tmp/tools/bun" "$tmp/tools/npm"
export PATH="$tmp/tools:$PATH"
printf '#!/usr/bin/env bash\nexit 0\n' > "$repo/bin/show-tell-test" && chmod +x "$repo/bin/show-tell-test"
echo "0000000000000000000000000000000000000000" > "$repo/show-tell.pin"
echo 'import "node:test";' > "$repo/bb-app/patch-page.test.mjs"
echo 'import "node:test";' > "$repo/ui-gallery/states.test.mjs"
echo "readme" > "$repo/bb-plugin-visor/README.md"
mkdir -p "$repo/bb-plugin-visor/read"
echo "// rows" > "$repo/bb-plugin-visor/read/workflow.ts"
echo "readme" > "$repo/bb-app/README.md"
echo "readme" > "$repo/ui-gallery/README.md"
git -C "$repo" init -q -b main
git -C "$repo" add -A
git -C "$repo" -c user.name=t -c user.email=t@t commit -q -m base

# Edit one file, run check with the given flag outside a session, and print the suites it ran, then undo the edit.
ran() {
    echo "# edit" >> "$repo/$1"
    (cd "$repo" && env -u CLAUDECODE HOME="$tmp/home" bin/check ${2:-}) | grep -E '^  ✓' | grep -v syntax | sed -E 's/^  ✓ //; s/ \([0-9]+ s\)$//'
    git -C "$repo" checkout -q -- "$1"
}
# The same, in a Claude Code session.
ran_in_session() {
    echo "# edit" >> "$repo/$1"
    (cd "$repo" && CLAUDECODE=1 HOME="$tmp/home" bin/check ${2:-}) | grep -E '^  ✓' | grep -v syntax | sed -E 's/^  ✓ //; s/ \([0-9]+ s\)$//'
    git -C "$repo" checkout -q -- "$1"
}

expect() {
    local name=$1 want=$2 got=$3
    if [ "$got" = "$want" ]; then echo "ok   $name"; else echo "FAIL $name: ran [$got], want [$want]"; FAILED=1; fi
}

expect "--quick on an app change runs the name check and the bb-app tests alone" "the plugin's name,bb-app tests" "$(ran bb-app/README.md --quick | paste -sd, -)"
expect "--quick on heavy-suite runs its tests and the ui-gallery tests, which use it" \
    "heavy-suite tests,the plugin's name,ui-gallery tests" "$(ran bin/heavy-suite --quick | paste -sd, -)"
expect "--quick on a gallery change runs its tests" "the plugin's name,ui-gallery tests,gallery node tests,the two-press controls" "$(ran ui-gallery/README.md --quick | paste -sd, -)"
expect "--quick on a change of the plugin outside its UI presses the two-press controls" \
    "the plugin's name,visor plugin,this laptop's settings profile,the two-press controls" "$(ran bb-plugin-visor/read/workflow.ts --quick | paste -sd, -)"
expect "check alone on an app change runs every suite" \
    "hook tests gate,setup-bb tests,install tests,plugins-check tests,heavy-suite tests,npm-ready tests,practice-bb tests,papercut tests,the plugin's name,move-plugin-id tests,name-check tests,settings-check tests,ui-gallery tests,gallery node tests,ui-gallery-nightly tests,bb-app tests" \
    "$(ran bb-app/README.md | paste -sd, -)"
expect "a moved show-tell pin runs show-tell's tests at it" "1" "$(ran show-tell.pin | grep -c "^show-tell tests at its pin$")"
expect "an app change runs no show-tell tests" "0" "$(ran bb-app/README.md | grep -c "^show-tell tests at its pin$")"
expect "check alone in a session runs the suites the change reaches" "the plugin's name,bb-app tests" "$(ran_in_session bb-app/README.md | paste -sd, -)"
(cd "$repo" && CLAUDECODE=1 HOME="$tmp/home" bin/check --all > /dev/null 2>&1)
expect "check --all in a session is refused" "2" "$?"

# A part of a group counts its change from the group's branch: a suite only an earlier part reaches is skipped.
git -C "$repo" checkout -q -b swarm
echo "# another part" >> "$repo/bin/heavy-suite"
git -C "$repo" -c user.name=t -c user.email=t@t commit -qam "another part"
git -C "$repo" checkout -q -b part
expect "a part's quick check from main runs the suites of the parts before it" "heavy-suite tests,the plugin's name,ui-gallery tests,bb-app tests" "$(ran bb-app/README.md --quick | paste -sd, -)"
expect "a part's quick check from its group's branch runs its own suites alone" "the plugin's name,bb-app tests" "$(BB_CHECK_BASE=swarm ran bb-app/README.md --quick | paste -sd, -)"
git -C "$repo" checkout -q main

# Each suite prints its seconds.
echo "# edit" >> "$repo/bb-app/README.md"
timed=$(cd "$repo" && env -u CLAUDECODE HOME="$tmp/home" bin/check --quick | grep -cE '^  ✓ bb-app tests \([0-9]+ s\)$')
git -C "$repo" checkout -q -- bb-app/README.md
expect "a suite prints its seconds" "1" "$timed"

# The first suite that fails ends check: its output prints, no later suite runs, and check exits 1.
printf '#!/usr/bin/env bash\necho heavy-suite broke\nexit 1\n' > "$repo/bin/heavy-suite.test.sh"
echo "# edit" >> "$repo/bin/heavy-suite"
out=$(cd "$repo" && env -u CLAUDECODE HOME="$tmp/home" bin/check --quick)
status=$?
git -C "$repo" checkout -q -- bin/heavy-suite bin/heavy-suite.test.sh
expect "a failing suite exits 1" "1" "$status"
expect "a failing suite prints its output" "1" "$(grep -c '^heavy-suite broke$' <<< "$out")"
expect "no suite runs after the first failure" "0" "$(grep -c 'ui-gallery tests' <<< "$out")"

# A two-press control the change loses ends check, and check says which.
echo "# edit" >> "$repo/bb-plugin-visor/read/workflow.ts"
out=$(cd "$repo" && env -u CLAUDECODE PRESSES_FAIL=1 HOME="$tmp/home" bin/check --quick)
status=$?
git -C "$repo" checkout -q -- bb-plugin-visor/read/workflow.ts
expect "a lost two-press control exits 1" "1" "$status"
expect "a lost two-press control is named" "1" "$(grep -c '^moved: message task$' <<< "$out")"

# A passing suite's slowest tests, on lines starting "slowest:", show under it; its other output does not.
printf '#!/usr/bin/env bash\necho noise\necho "slowest: 9.1 s  a slow test"\n' > "$repo/bin/heavy-suite.test.sh"
echo "# edit" >> "$repo/bin/heavy-suite"
out=$(cd "$repo" && env -u CLAUDECODE HOME="$tmp/home" bin/check --quick)
git -C "$repo" checkout -q -- bin/heavy-suite bin/heavy-suite.test.sh
expect "a passing suite shows its slowest tests" "1" "$(grep -c '^    slowest: 9.1 s  a slow test$' <<< "$out")"
expect "a passing suite hides its other output" "0" "$(grep -c '^noise$' <<< "$out")"
exit "$FAILED"
