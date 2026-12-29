#!/usr/bin/env bash
# check --quick runs each suite only when the change reaches its files; check alone runs every suite. Each suite
# prints its seconds. Suites run side by side and print in a fixed order, and the first that fails stops the others and
# ends check with its output. The next run starts at the suite that failed and leaves out what passed, unless a file it
# reaches changed.
# It runs a copy of bin/check in a temp repo with a main branch, whose suites are stubs that pass.
# Run: bin/check.test.sh
set -uo pipefail
# A part's check runs this test with its own base set: the runs below name theirs.
unset BB_CHECK_BASE BB_CHECK_SWARM

src="$(cd "$(dirname "$0")" && pwd)/check"
# Drop every record of passes: the repo's own, and the one its worktrees share.
forget() { rm -f "$repo/.git/passes" "$repo/.git/shared-passes"; }

# Edit one file, run check with the given flag outside a session and with no record of passes, and print the suites it
# ran, then undo the edit.
ran() {
    echo "# edit" >> "$repo/$1"
    forget
    (cd "$repo" && env -u CLAUDECODE HOME="$tmp/home" bin/check ${2:-}) | grep -E '^  ✓' | grep -v syntax | sed -E 's/^  ✓ //; s/ \([0-9]+ s\)$//'
    git -C "$repo" checkout -q -- "$1"
}
# The same, in a Claude Code session.
ran_in_session() {
    echo "# edit" >> "$repo/$1"
    forget
    (cd "$repo" && CLAUDECODE=1 HOME="$tmp/home" bin/check ${2:-}) | grep -E '^  ✓' | grep -v syntax | sed -E 's/^  ✓ //; s/ \([0-9]+ s\)$//'
    git -C "$repo" checkout -q -- "$1"
}

expect() {
    local name=$1 want=$2 got=$3
    if [ "$got" = "$want" ]; then echo "ok   $name"; else echo "FAIL $name: ran [$got], want [$want]"; failed=1; fi
}

# A run after a failure starts at the suite that failed. Each suite's test logs its name to $tmp/ran.
log_run() { printf '#!/usr/bin/env bash\necho %s >> "%s"\n%s\n' "$1" "$tmp/ran" "${2:-}" > "$repo/bin/$1.test.sh"; }
# Run the whole check and print the logged suites it ran, in the order it prints them; its output is in $tmp/out.
order() {
    started "$@" > /dev/null
    sed -nE 's/^  (✓|✗) (hook tests )?(.*) \([0-9]+ s\)$/\3/p' "$tmp/out" |
        sed -e 's/^visor plugin tests a changed file reaches$/tests stale/' -e 's/^visor plugin tests$/tests due/' \
            -e 's/^gallery node tests$/gallery/' -e 's/^show-tell tests at its pin$/show-tell/' -e 's/ tests$//' |
        grep -Fxf "$tmp/ran" | paste -sd, -
}
# The same, as the suites logged their start: suites side by side log in any order.
started() {
    : > "$tmp/ran"
    (cd "$repo" && env -u CLAUDECODE HOME="$tmp/home" bin/check "$@") > "$tmp/out" 2>&1
    paste -sd, - < "$tmp/ran"
}
# A suite that logs its start and its process, then runs until it is stopped.
hang() { printf '#!/usr/bin/env bash\necho $$ >> "%s"\necho %s >> "%s"\n%s\nsleep 60\n' "$tmp/hung" "$1" "$tmp/ran" "${2:-}" > "$repo/bin/$1.test.sh"; }
# How many of the hung suites still run.
hung() { xargs -n1 ps -o pid= -p < "$tmp/hung" | grep -c .; }
commit() { git -C "$repo" add -A && git -C "$repo" -c user.name=t -c user.email=t@t commit -qm "$1"; }

# Six suites that log their runs, and a commit of the stub of check's own tests.
logged_suites() {
    local name
    log_run check
    commit "the stub of check's own tests"
    for name in setup-bb install plugins-check heavy-suite npm-ready papercut; do log_run "$name"; done
}

setup() {
    repo="$tmp/repo"

    mkdir -p "$repo/bin" "$repo/.githooks" "$repo/claude/guards/hooks/test" "$repo/bb-app" "$repo/ui-gallery" "$repo/bb-plugin-visor"
    cp "$src" "$(dirname "$src")/passes.mjs" "$(dirname "$src")/worktree-files" "$repo/bin/"
    for stub in .githooks/post-merge claude/guards/hooks/gate.sh bin/setup-bb.test.sh bin/install.test.sh bin/plugins-check.test.sh bin/side-by-side.test.sh bin/heavy-suite.test.sh bin/npm-ready.test.sh bin/practice-fence.test.sh bin/papercut.test.sh bin/move-plugin-id.test.sh bin/name-check bin/name-check.test.sh bin/private-text bin/private-text.test.sh bin/settings-check.test.sh bin/practice-bb.test.sh bin/ui-gallery.test.sh bin/ui-gallery-nightly.test.sh bin/feel.test.sh claude/guards/hooks/test/gate.test.sh; do
        printf '#!/usr/bin/env bash\nexit 0\n' > "$repo/$stub"
    done
    for stub in bin/setup-bb bin/move-plugin-id bin/plugins-check bin/heavy-suite bin/npm-ready bin/settings-check bin/practice-bb bin/practice-fence bin/ui-gallery-nightly bin/feel bin/side-by-side; do printf '#!/usr/bin/env bash\n' > "$repo/$stub"; done
    # The gallery's stub fails its presses when PRESSES_FAIL is set, and holds a run of some surfaces alone when PARTIAL is.
    printf '#!/usr/bin/env bash\n[ "$1" != --presses ] || [ -z "${PRESSES_FAIL:-}" ] || { echo "moved: message task"; exit 1; }\n[ "$*" != "--stamped --whole" ] || [ -z "${PARTIAL:-}" ] || { echo "some surfaces alone"; exit 1; }\n' > "$repo/bin/ui-gallery"
    # One walk, of the asks. Its stub fails when WALK_FAIL is set, leaves a press when WALK_LATE is, and says what it was asked.
    mkdir -p "$repo/ui-gallery/practice" "$repo/ui-gallery/walk"
    cp "$(dirname "$src")/../ui-gallery/practice/reached.mjs" "$repo/ui-gallery/practice/"
    echo "export const screens = { asks: { reaches: ['bb-plugin-visor/domains/asks.ts'] }, list: { reaches: ['bb-plugin-visor/domains/list.ts'] } };" > "$repo/ui-gallery/walk/asks.mjs"
    mkdir -p "$repo/bb-plugin-visor/domains" && echo > "$repo/bb-plugin-visor/domains/asks.ts" && echo > "$repo/bb-plugin-visor/domains/other.ts"
    printf '#!/usr/bin/env bash\necho "walked $*"\n[ -z "${WALK_LATE:-}" ] || echo "The time was up before 1 of them: asks"\n[ -z "${WALK_FAIL:-}" ]\n' > "$repo/bin/press-walk"
    chmod +x "$repo/bin/press-walk" "$repo/bin/npm-ready" "$repo/bin/name-check" "$repo/bin/private-text" "$repo/bin/ui-gallery" "$repo/bin/settings-check"
    # The plugin's own check passes: bun and npm are stubs.
    mkdir -p "$tmp/tools" && printf '#!/usr/bin/env bash\n' > "$tmp/tools/bun" &&
        printf '#!/usr/bin/env bash\n[ -z "${SLOW_LINT:-}" ] || { sleep 1; echo lint >> "%s"; }\n' "$tmp/ran" > "$tmp/tools/npm" && chmod +x "$tmp/tools/bun" "$tmp/tools/npm"
    export PATH="$tmp/tools:$PATH"
    printf '#!/usr/bin/env bash\nexit 0\n' > "$repo/bin/show-tell-test" && chmod +x "$repo/bin/show-tell-test"
    echo "0000000000000000000000000000000000000000" > "$repo/show-tell.pin"
    echo 'import "node:test";' > "$repo/bb-app/patch-page.test.mjs"
    echo 'import "node:test";' > "$repo/ui-gallery/states.test.mjs"
    echo "readme" > "$repo/bb-plugin-visor/README.md"
    mkdir -p "$repo/bb-plugin-visor/app" && echo "// row" > "$repo/bb-plugin-visor/app/row.tsx"
    mkdir -p "$repo/bb-plugin-visor/read" "$repo/bb-plugin-visor/test/support"
    # The plugin's test run logs its wave, and names a stale test when STALE is set.
    cat > "$repo/bb-plugin-visor/test/support/select.mjs" <<EOF
import { appendFileSync } from "node:fs";
appendFileSync("$tmp/ran", "tests " + process.env.CHECK_WAVE + "\n");
if (process.env.CHECK_WAVE === "due" && process.env.STALE) console.log("wait for the rest: brief");
EOF
    echo "// rows" > "$repo/bb-plugin-visor/read/workflow.ts"
    echo "readme" > "$repo/bb-app/README.md"
    echo "readme" > "$repo/ui-gallery/README.md"
    git -C "$repo" init -q -b main
    git -C "$repo" add -A
    git -C "$repo" -c user.name=t -c user.email=t@t commit -q -m base
}

picks() {
    expect "--quick on an app change runs the name check and the bb-app tests alone" "the plugin's name,bb-app tests" "$(ran bb-app/README.md --quick | paste -sd, -)"
    expect "--quick on heavy-suite runs its tests and the ui-gallery tests, which use it" \
        "heavy-suite tests,the plugin's name,ui-gallery tests" "$(ran bin/heavy-suite --quick | paste -sd, -)"
    expect "--quick on a gallery change runs its tests" "the plugin's name,ui-gallery tests,gallery node tests,the two-press controls" "$(ran ui-gallery/README.md --quick | paste -sd, -)"
    expect "--quick on a change of the plugin outside its UI presses the two-press controls" \
        "the plugin's name,visor plugin types,visor plugin lint,this laptop's settings profile,the two-press controls,the walk of the screens the change reaches,visor plugin tests" "$(ran bb-plugin-visor/read/workflow.ts --quick | paste -sd, -)"
    expect "check alone on an app change runs every suite" \
        "hook tests gate,setup-bb tests,install tests,plugins-check tests,side-by-side tests,heavy-suite tests,npm-ready tests,practice-bb tests,practice-fence tests,papercut tests,the plugin's name,move-plugin-id tests,name-check tests,private-text tests,settings-check tests,ui-gallery tests,gallery node tests,ui-gallery-nightly tests,feel tests,bb-app tests" \
        "$(ran bb-app/README.md | paste -sd, -)"
    expect "a moved show-tell pin runs show-tell's tests at it" "1" "$(ran show-tell.pin | grep -c "^show-tell tests at its pin$")"
    expect "check alone in a session runs the suites the change reaches" "the plugin's name,bb-app tests" "$(ran_in_session bb-app/README.md | paste -sd, -)"
    (cd "$repo" && CLAUDECODE=1 HOME="$tmp/home" bin/check --all > /dev/null 2>&1)
    expect "check --all in a session is refused" "2" "$?"
    expect "--quick on npm-ready runs the practice-bb tests, which use it" "1" "$(ran bin/npm-ready --quick | grep -c "^practice-bb tests$")"
    expect "a change of a file a walk names has it run" "1" "$(ran bb-plugin-visor/domains/asks.ts --quick | grep -c '^the walk of the screens the change reaches$')"
    expect "a change no walk names has none run" "0" "$(ran bb-plugin-visor/domains/other.ts --quick | grep -c '^the walk')"
    echo "# edit" >> "$repo/bb-plugin-visor/domains/asks.ts"
    out=$(cd "$repo" && env -u CLAUDECODE WALK_FAIL=1 HOME="$tmp/home" bin/check --quick)
    expect "a walk that fails fails check, on the reached screens alone" "1,1" "$?,$(grep -c '^walked --brief asks$' <<< "$out")"
    walked() { cd "$repo" && env -u CLAUDECODE "$@" HOME="$tmp/home" bin/check --quick; }
    out=$(walked WALK_LATE=1)
    expect "what the time left of a walk is printed" "0,1" "$?,$(grep -c '^ *The time was up before 1 of them: asks$' <<< "$out")"
    expect "a walk the time cut keeps no pass" "0" "$(walked WALK_LATE= | grep -c 'the walk of the screens the change reaches (passed in the run')"
    expect "a whole one keeps its pass" "1" "$(walked WALK_LATE= | grep -c 'the walk of the screens the change reaches (passed in the run')"
    git -C "$repo" checkout -q -- bb-plugin-visor/domains/asks.ts
    echo "// edit" >> "$repo/bb-plugin-visor/app/row.tsx"
    out=$(cd "$repo" && env -u CLAUDECODE WALK_FAIL=1 HOME="$tmp/home" bin/check --quick)
    expect "a change of a screen's file that no walk names has every screen walked" "1" "$(grep -c '^walked --brief states-stand asks list$' <<< "$out")"
    git -C "$repo" checkout -q -- bb-plugin-visor/app/row.tsx
    log_run check
    commit "the stub of check's own tests"
    expect "--quick on side-by-side runs its tests and the three that use it" "check tests,side-by-side tests,heavy-suite tests,the plugin's name,ui-gallery tests" "$(ran bin/side-by-side --quick | paste -sd, -)"
}

private_text() {
    expect "with no bb, check says nothing is compared" "1" "$(cd "$repo" && env -u CLAUDECODE HOME="$tmp/home" bin/check --quick | grep -c 'no bb on this Mac, so nothing is compared$')"
    mkdir -p "$tmp/home/.bb"
    printf '#!/usr/bin/env bash\necho "compared with $1"\nexit 1\n' > "$repo/bin/private-text"
    out=$(cd "$repo" && env -u CLAUDECODE BB_CHECK_BASE=main HOME="$tmp/home" bin/check --quick)
    expect "a commit that holds text of bb fails check, counted from its base" "1,1" "$?,$(grep -c '^compared with main$' <<< "$out")"
    git -C "$repo" checkout -q -- bin/private-text
    rm -r "$tmp/home/.bb"
}

changes() {
    # A change that is no edit of a tracked file counts too: a rename for its old and its new path, and an untracked file.
    quick() { (cd "$repo" && forget && env -u CLAUDECODE HOME="$tmp/home" bin/check --quick); }
    git -C "$repo" mv bin/heavy-suite bb-app/heavy-suite
    out=$(quick)
    expect "a renamed file counts for its old path" "1" "$(grep -c '^  ✓ heavy-suite tests' <<< "$out")"
    expect "a renamed file counts for its new path" "1" "$(grep -c '^  ✓ bb-app tests' <<< "$out")"
    git -C "$repo" mv bb-app/heavy-suite bin/heavy-suite
    echo new > "$repo/bb-app/new file.md"
    expect "an untracked file counts" "1" "$(quick | grep -c '^  ✓ bb-app tests')"
    rm "$repo/bb-app/new file.md"

    # A list of changed files that git cannot give fails check: it would read as a change that touches nothing.
    for broken in diff ls-files; do
        printf '#!/usr/bin/env bash\n[ "$1" != %s ] || exit 128\nexec "%s" "$@"\n' "$broken" "$(command -v git)" > "$tmp/tools/git"
        chmod +x "$tmp/tools/git"
        out=$(quick 2>&1)
        status=$?
        rm "$tmp/tools/git"
        expect "a failed git $broken fails check" "1,1" "$status,$(grep -c '^check: the changed files cannot be read$' <<< "$out")"
    done
}

ends() {
    # A part of a swarm counts its change from the swarm's branch: a suite only an earlier part reaches is skipped.
    git -C "$repo" checkout -q -b swarm
    echo "# another part" >> "$repo/bin/heavy-suite"
    git -C "$repo" -c user.name=t -c user.email=t@t commit -qam "another part"
    git -C "$repo" checkout -q -b part
    expect "a part's quick check from main runs the suites of the parts before it" "heavy-suite tests,the plugin's name,ui-gallery tests,bb-app tests" "$(ran bb-app/README.md --quick | paste -sd, -)"
    expect "a part's quick check from its swarm's branch runs its own suites alone" "the plugin's name,bb-app tests" "$(BB_CHECK_BASE=swarm ran bb-app/README.md --quick | paste -sd, -)"
    git -C "$repo" checkout -q main

    # The check of a whole swarm asks for a gallery run of every surface, and any other for a run that stamped the change.
    expect "a UI change asks for a gallery run" "a gallery run passed on this UI" "$(ran bb-plugin-visor/app/row.tsx | grep "gallery run")"
    expect "a whole swarm's UI change asks for a run of every surface" "a gallery run of every surface passed on this UI" "$(BB_CHECK_SWARM=1 ran bb-plugin-visor/app/row.tsx | grep "gallery run")"

    echo "// edit" >> "$repo/bb-plugin-visor/app/row.tsx"
    partial() { (cd "$repo" && env -u CLAUDECODE HOME="$tmp/home" PARTIAL=1 "$@" bin/check --quick > /dev/null 2>&1); echo $?; }
    expect "a run of some surfaces fails the check of a whole swarm" "1" "$(partial BB_CHECK_SWARM=1)"
    expect "and passes any other" "0" "$(partial)"
    git -C "$repo" checkout -q -- bb-plugin-visor/app/row.tsx

    # The first suite that fails ends check: its output prints, no later suite runs, and check exits 1.
    printf '#!/usr/bin/env bash\necho heavy-suite broke\nexit 1\n' > "$repo/bin/heavy-suite.test.sh"
    echo "# edit" >> "$repo/bin/heavy-suite"
    out=$(cd "$repo" && env -u CLAUDECODE HOME="$tmp/home" bin/check --quick)
    status=$?
    git -C "$repo" checkout -q -- bin/heavy-suite bin/heavy-suite.test.sh
    expect "a failing suite exits 1" "1" "$status"
    expect "a failing suite prints its output" "1" "$(grep -c '^heavy-suite broke$' <<< "$out")"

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
    expect "a suite prints its seconds" "1" "$(grep -cE '^  ✓ heavy-suite tests \([0-9]+ s\)$' <<< "$out")"
    expect "a passing suite shows its slowest tests" "1" "$(grep -c '^    slowest: 9.1 s  a slow test$' <<< "$out")"
    expect "a passing suite hides its other output" "0" "$(grep -c '^noise$' <<< "$out")"
}

stops() {
    logged_suites
    # Each wait below ends after 10 s, so a fault fails its case and never holds the test.
    # It fails once the two before it passed and five others fill the six places beside it.
    beside="heavy-suite npm-ready practice-bb papercut move-plugin-id"
    for name in $beside; do hang "$name"; done
    # One of them ignores the stop signal.
    hang papercut "trap '' TERM"
    log_run name-check
    log_run plugins-check "for _ in {1..100}; do grep -q 'check/setup-bb tests' .git/passes && grep -q 'check/install tests' .git/passes && [ \$(wc -l < '$tmp/ran') -ge 8 ] && break; sleep 0.1; done; sleep 0.5; echo plugins-check broke; exit 1"
    SECONDS=0
    expect "a run stops at the suite that fails" "setup-bb,install,plugins-check" "$(order)"
    expect "a failure ends check while others still run" "1" "$((SECONDS < 30))"
    expect "a failure stops each suite beside it" "5,0" "$(grep -c ': stopped$' "$tmp/out"),$(hung)"
    expect "no suite runs after the first failure" "0" "$(grep -c name-check "$tmp/ran")"
    expect "check ends on the failed suite's name" "1" "$(tail -1 "$tmp/out" | grep -c 'first failure: plugins-check tests\.')"
    git -C "$repo" checkout -q -- bin/practice-bb.test.sh bin/move-plugin-id.test.sh bin/name-check.test.sh
    for name in heavy-suite npm-ready papercut plugins-check; do log_run "$name"; done
    echo "# the fix" >> "$repo/bin/setup-bb"
    expect "the next run starts there, and runs the pass the fix reaches once, last" "plugins-check,heavy-suite,npm-ready,papercut,setup-bb" "$(order)"
    forget
    log_run setup-bb "for _ in {1..100}; do grep -q 'check/install tests' .git/passes && break; sleep 0.1; done"
    expect "a slow suite prints before a later one that ended first" "setup-bb,install,plugins-check,heavy-suite,npm-ready,papercut" "$(order)"
    log_run setup-bb
    order > /dev/null

    # A suite whose process is killed leaves no status: it failed.
    log_run papercut 'kill -KILL $PPID'
    order > /dev/null
    expect "a suite that is killed fails check" "1" "$(grep -c '^  ✗ papercut tests' "$tmp/out")"

    # A process that a suite which passed leaves running is stopped, and check says so.
    : > "$tmp/hung"
    log_run papercut "sleep 60 > /dev/null 2>&1 & echo \$! >> '$tmp/hung'"
    order > /dev/null
    expect "a process a suite leaves behind is stopped and named" "1,0" "$(grep -c '^    left running, now stopped: sleep 60$' "$tmp/out"),$(hung)"

    : > "$tmp/hung"
    log_run papercut "sleep 60 > /dev/null 2>&1 & echo \$! >> '$tmp/hung'; exit 1"
    order > /dev/null
    expect "so is one that a failed suite leaves" "1,0" "$(grep -c '^    left running, now stopped: sleep 60$' "$tmp/out"),$(hung)"

    # A check that is stopped takes its suites with it.
    forget
    : > "$tmp/hung"
    hang papercut
    (cd "$repo" && exec env -u CLAUDECODE HOME="$tmp/home" bin/check) > /dev/null 2>&1 &
    stopped=$!
    for _ in {1..100}; do [ -s "$tmp/hung" ] && break; sleep 0.1; done
    kill -TERM "$stopped" && wait "$stopped" 2> /dev/null
    expect "a check that is stopped stops its suites" "0" "$(hung)"
}

passes() {
    logged_suites
    echo "# the fix" >> "$repo/bin/setup-bb"
    order > /dev/null
    expect "a pass that holds is named with the run it comes from" "1" \
        "$(grep -cE '^  ✓ npm-ready tests \(passed in the run of [0-9]{4}-[0-9-]{5} [0-9:]{5} [0-9a-f]+, on the same files\)$' <(order > /dev/null; cat "$tmp/out"))"
    expect "a run with nothing changed runs no suite again" "" "$(order)"
    commit "the fix"
    expect "a commit of the same files keeps the passes" "" "$(order)"

    git -C "$repo" checkout -q -b task
    echo "# the task" >> "$repo/bin/npm-ready" && commit "the task"
    order > /dev/null
    git -C "$repo" checkout -q main && log_run install "# main moved" && commit "main moved"
    git -C "$repo" checkout -q task && git -C "$repo" -c user.name=t -c user.email=t@t rebase -q main
    expect "a rebase runs again the suites whose files main changed" "install" "$(order)"
    expect "--all runs every suite, whatever passed" "check,setup-bb,install,plugins-check,heavy-suite,npm-ready,papercut,tests due" "$(order --all)"

    log_run heavy-suite "sleep 1; exit 1"
    order > /dev/null
    echo "# stale" >> "$repo/bin/setup-bb"
    expect "the stale passes wait while a due suite fails" "heavy-suite" "$(started)"

    log_run heavy-suite "echo '# moved' >> bin/heavy-suite"
    order > /dev/null
    git -C "$repo" checkout -q -- bin/heavy-suite
    expect "a pass on files that changed while it ran is not kept" "heavy-suite" "$(order)"
    git -C "$repo" checkout -q -- bin/heavy-suite

    printf 'no line of the record' >> "$repo/.git/passes"
    expect "a damaged record runs every suite" "setup-bb,install,plugins-check,heavy-suite,npm-ready,papercut" "$(order)"

    # The plugin's tests keep their own passes: check runs the stale ones after every due suite, when select.mjs names some.
    log_run heavy-suite
    echo "# a change of the plugin" >> "$repo/bb-plugin-visor/README.md"
    log_run papercut "# moved"
    # Two suites of one wave log their start in any order.
    ran=$(STALE=1 started | tr , '\n')
    expect "the plugin's stale tests run after every due suite" "heavy-suite,tests due,papercut,tests stale" \
        "$({ head -2 <<< "$ran" | sort; tail -n +3 <<< "$ran" | sort; } | paste -sd, -)"
    expect "with no stale test, the plugin's tests run once" "tests due" "$(order)"
    forget
    expect "the plugin's tests run beside the other suites" "tests due,lint" "$(SLOW_LINT=1 started | tr , '\n' | grep -E '^(lint|tests due)$' | paste -sd, -)"
}

worktrees() {
    logged_suites
    git -C "$repo" checkout -q -b task
    echo "# a change of the plugin" >> "$repo/bb-plugin-visor/README.md"
    # Worktrees of one repo share their passes. Two hold the same commit, whose every suite logs its run.
    printf '#!/usr/bin/env bash\necho gate-read-only >> "%s"\n' "$tmp/ran" > "$repo/claude/guards/hooks/test/gate-read-only.test.sh"
    printf '#!/usr/bin/env bash\necho show-tell >> "%s"\n' "$tmp/ran" > "$repo/bin/show-tell-test"
    printf 'import "node:test";\nimport { appendFileSync } from "node:fs";\nappendFileSync("%s", "gallery\\n");\n' "$tmp/ran" > "$repo/ui-gallery/states.test.mjs"
    echo "1111111111111111111111111111111111111111" > "$repo/show-tell.pin"
    log_run papercut '[ -z "${BROKEN:-}" ]'
    commit "two worktrees"
    second="$tmp/second"
    git -C "$repo" worktree add -q -b second "$second"
    forget
    order > /dev/null
    expect "a second worktree on the same files runs only the suites whose pass stays local" "gate-read-only,gallery,show-tell,tests due" "$(repo=$second order)"
    expect "a shared pass is named with the run it comes from" "1" \
        "$(grep -cE '^  ✓ npm-ready tests \(passed in the run of [0-9]{4}-[0-9-]{5} [0-9:]{5} [0-9a-f]+, in a worktree with the same files\)$' "$tmp/out")"
    echo "# its own edit" >> "$second/bin/setup-bb"
    expect "a shared pass on other files is not taken" "setup-bb,tests due" "$(repo=$second order)"

    echo "# broken" | tee -a "$repo/bin/papercut.test.sh" >> "$second/bin/papercut.test.sh"
    BROKEN=1 order > /dev/null
    expect "a failure is not shared" "papercut,tests due" "$(repo=$second order)"
    echo "# broken again" | tee -a "$repo/bin/papercut.test.sh" >> "$second/bin/papercut.test.sh"
    repo=$second BROKEN=1 order > /dev/null
    order > /dev/null
    expect "a suite that failed here runs here, though another worktree passed it" "papercut,tests due" "$(repo=$second order)"

    git -C "$repo" worktree add -q -b third "$tmp/third" second
    awk 'BEGIN { for (i = 0; i < 20001; i++) printf "%040d\t2026-01-01 00:00 a1b2c3d\tcheck/old\n", i }' > "$tmp/long"
    cat "$repo/.git/shared-passes" >> "$tmp/long" && mv "$tmp/long" "$repo/.git/shared-passes"
    expect "a long shared file keeps its newest passes" "gate-read-only,gallery,show-tell,tests due" "$(repo=$tmp/third order)"
    expect "a long shared file is cut" "1" "$(($(wc -l < "$repo/.git/shared-passes") <= 10000))"

    rm "$(git -C "$tmp/third" rev-parse --absolute-git-dir)/passes"
    printf 'no line of the record' >> "$repo/.git/shared-passes"
    expect "a damaged shared file gives no pass" "gate-read-only,setup-bb,install,plugins-check,heavy-suite,npm-ready,papercut,gallery,show-tell,tests due" "$(repo=$tmp/third order)"

    # Another version of a tool gives no pass of the version before.
    for tool in jq python3 sw_vers; do
        printf '#!/usr/bin/env bash\necho another version\n' > "$tmp/tools/$tool" && chmod +x "$tmp/tools/$tool"
        expect "another $tool runs the suites again" "1" "$(repo=$tmp/third order | tr , '\n' | grep -c '^npm-ready$')"
        rm "$tmp/tools/$tool"
    done
}

. "$(dirname "$0")/side-by-side"
side_by_side setup picks private_text changes ends stops passes worktrees
