#!/usr/bin/env bash
# ui-gallery's stamp key depends on the change's paths and contents, not on their git state: a stamp written while a
# new app file is untracked still matches once that file is committed, and an edit of the file misses it. A fast run
# stamps the change when it passes, or fails only where main's baseline fails, and not otherwise; a run with a
# crashed capture never stamps.
# A fast run under NODE_ENV=production, as bb runs, installs the gallery's dev packages when it has none.
# A fast run renders while another run holds the heavy slot; it waits while another fast run holds the gallery slot,
# and renders once that run ends; its setup
# (its run folder, installs and prune) runs before the slot, so only its draw waits.
# --help, an unknown flag and a flag out of its place answer at once while another run holds the slot.
# It runs a copy of bin/ui-gallery in a temp repo with a main branch, and a temp cache; the fast run's fast.mjs is a
# stub that writes the report and exits as FAST_STATUS and FAST_FAILURE say. seed/age.py ages a small plugin_kv table.
# A plain fast run names the worktree whose record keeps its passes, a run of --sharp or --seeds names none, and a
# resumed run's stamp names the runs it rests on.
# In a thread that builds a part of a swarm, a run of every surface is refused, and allowed once when its split says so;
# such a run leaves a stamp of its own, which the check of the whole swarm asks for. bb is a stub that says who is a part.
# A full run's template follows the plugin code that stores the seeds, never a pane's.
# Run: bin/ui-gallery.test.sh
set -uo pipefail

src="$(cd "$(dirname "$0")" && pwd)/ui-gallery"
expect() { # expect <exit code> <label>
    local got
    "$repo/bin/ui-gallery" --stamped > /dev/null 2>&1
    got=$?
    if [[ "$got" == "$1" ]]; then echo "ok    exit $1  $2"; else echo "FAIL  want exit $1, got $got  $2"; failed=1; fi
}

# The change holds a committed app file.
changed_app() {
    echo 'export const b = 2' > "$repo/bb-plugin-visor/app/new.tsx"
    git add -A && git commit -qm new
}

setup() {
    repo="$tmp/repo"
    export XDG_CACHE_HOME="$tmp/cache"
    unset HEAVY_SUITE_HELD HEAVY_SUITE_LOCK BB_THREAD_ID BB_CHECK_BASE BB_CHECK_SWARM
    mkdir -p "$repo/bin" "$repo/bb-plugin-visor/app" "$repo/ui-gallery"
    # The full draw's stand-in: a report that says whether bb is loaded anew for each pane.
    cat > "$repo/ui-gallery/gallery.mjs" <<'STUB'
import fs from 'node:fs';
fs.writeFileSync(`${process.argv[5]}/report.md`, `# UI gallery\n\n${process.env.UI_GALLERY_COLD ? 'cold' : 'plain'}\n`);
STUB
    mkdir -p "$repo/bb-plugin-visor/test/support" "$repo/bb-plugin-visor/node_modules" "$repo/ui-gallery/node_modules"
    for folder in "$repo/bb-plugin-visor" "$repo/ui-gallery"; do
        echo '{}' > "$folder/package-lock.json" && touch "$folder/node_modules/.package-lock.json"
    done
    touch "$repo/bb-plugin-visor/test/support/ts-resolve.mjs"
    cat > "$repo/ui-gallery/fast.mjs" <<'STUB'
import fs from 'node:fs';
const out = process.argv[3];
if (process.env.FAST_ARGS && process.argv.slice(4).join(' ') !== process.env.FAST_ARGS) process.exit(3);
const failure = process.env.FAST_FAILURE ? `- ${process.env.FAST_FAILURE}\n` : '';
fs.writeFileSync(`${out}/report.md`, `# UI gallery\n\n${failure}`);
fs.writeFileSync(`${out}/keeps`, process.env.UI_GALLERY_PASSES ? `passes in ${process.env.UI_GALLERY_PASSES}, from ${process.env.UI_GALLERY_SINCE.split('/').pop()}` : 'no pass');
if (process.env.FAST_RESTS) fs.writeFileSync(`${out}/rests`, process.env.FAST_RESTS);
process.exit(Number(process.env.FAST_STATUS ?? 0));
STUB
    # A full run's setup: a practice bb that starts and stops, and a template whose seed pass fails as bb's
    # CLI does when bb gives no answer, or passes under SEED_PASSES.
    mkdir -p "$repo/ui-gallery/seed"
    printf 'def load():\n    return {}\n' > "$repo/ui-gallery/seed/seeds.py"
    touch "$repo/ui-gallery/seed/template.py" "$repo/ui-gallery/seed/strips.py" "$repo/ui-gallery/seed/age.py"
    cp "$(dirname "$src")/../ui-gallery/seed/write-path.py" "$repo/ui-gallery/seed/"
    # The plugin's writers of what a seed sets, and the model one of them imports.
    mkdir -p "$repo/bb-plugin-visor/domains/tasks" "$repo/bb-plugin-visor/domains/ranks" \
        "$repo/bb-plugin-visor/domains/decisions" "$repo/bb-plugin-visor/model"
    echo 'import { taskSchema } from "../../model/task.js";' > "$repo/bb-plugin-visor/domains/tasks/store.ts"
    echo 'export const taskSchema = 1;' > "$repo/bb-plugin-visor/model/task.ts"
    echo 'export const ranks = 1;' > "$repo/bb-plugin-visor/domains/ranks/index.ts"
    echo 'export const records = 1;' > "$repo/bb-plugin-visor/domains/decisions/records.ts"
    cat > "$repo/ui-gallery/seed/seed.py" <<'STUB'
import os, sys
if os.environ.get("SEED_PASSES"):
    open(sys.argv[2], "w").write("{}")
    sys.exit(0)
sys.exit("seed: bb visor set thr_x failed: bb did not respond after 3 attempts")
STUB
    cat > "$repo/bin/practice-bb" <<STUB
#!/usr/bin/env bash
case "\$1" in claim) echo 39990 ;; data) mkdir -p "$tmp/practice" && echo "$tmp/practice" ;; start) mkdir -p "\${PRACTICE_DATA:-$tmp/practice}" ;; esac
STUB
    chmod +x "$repo/bin/practice-bb"
    cp "$src" "$repo/bin/ui-gallery"
    cp "$(dirname "$src")/heavy-suite" "$repo/bin/heavy-suite"
    cp "$(dirname "$src")/npm-ready" "$repo/bin/npm-ready"
    echo 'export const a = 1' > "$repo/bb-plugin-visor/app/old.tsx"
    git() { command git -C "$repo" -c user.name=test -c user.email=test@example.com -c commit.gpgsign=false "$@"; }
    git init -q -b main
    git add -A && git commit -qm base
    git checkout -qb change
}

stamps() {
    echo 'export const b = 2' > "$repo/bb-plugin-visor/app/new.tsx"
    key=$("$repo/bin/ui-gallery" --stamped 2>&1 | sed -n 's/.*(stamp \([0-9a-f]*\)).*/\1/p')
    [[ -n "$key" ]] || { echo "FAIL  --stamped printed no stamp key"; exit 1; }
    mkdir -p "$XDG_CACHE_HOME/ui-gallery/stamps"
    echo "test run" > "$XDG_CACHE_HOME/ui-gallery/stamps/$key"
    expect 0 "the stamp matches the untracked new file"
    git add -A && git commit -qm new
    expect 0 "the stamp matches once the new file is committed"
    echo 'export const b = 3' > "$repo/bb-plugin-visor/app/new.tsx"
    expect 1 "an edit of the new file misses the stamp"

    out=$("$repo/bin/ui-gallery" --baseline 2>&1)
    got=$?
    folder=$(sed -n 's/^Captures and report: //p' <<< "$out" | tail -1)
    if [[ "$got" == 1 ]] && grep -qx -- '- crashed: the seeded template failed: seed: bb visor set thr_x failed: bb did not respond after 3 attempts' "$folder/report.md" 2> /dev/null; then
        echo "ok    exit 1  a baseline whose template's seed pass fails keeps its run folder, with a report naming the template"
    else
        echo "FAIL  want exit 1 and a crashed template in the report, got $got: $out, report: $(cat "$folder/report.md" 2> /dev/null)  a baseline whose seed pass fails writes a report"
        failed=1
    fi
    # A full run names its template by the seeds and the plugin code that stores them: an edit of the task model the
    # store imports builds a new template, and an edit of the panes alone reuses it.
    template_of() { sed -n 's/^Captures and report: //p' <<< "$("$repo/bin/ui-gallery" task 2>&1)" | tail -1 | xargs -I{} cat {}/seed; }
    before=$(template_of)
    echo 'export const b = 4' > "$repo/bb-plugin-visor/app/new.tsx"
    pane_edit=$(template_of)
    echo 'export const taskSchema = 2;' > "$repo/bb-plugin-visor/model/task.ts"
    model_edit=$(template_of)
    git checkout -q -- bb-plugin-visor/model/task.ts
    if [[ -n "$before" && "$pane_edit" == "$before" && "$model_edit" != "$before" ]]; then
        echo "ok    an edit of the model a writer imports builds a new template, and an edit of a pane does not"
    else
        echo "FAIL  template $before, $pane_edit after a pane edit, $model_edit after a model edit  the template follows the plugin's write path"
        failed=1
    fi
    FAST_STATUS=1 FAST_FAILURE='overflow: div "Go" spills 3 px (desktop/go--task.png)' "$repo/bin/ui-gallery" --fast > /dev/null 2>&1
    expect 1 "a failed fast run with no baseline of main stamps nothing"
    "$repo/bin/ui-gallery" --fast > /dev/null 2>&1
    expect 0 "a passing fast run stamps the change"
    FAST_RESTS="3 scenes passed on the same files in the runs of today" "$repo/bin/ui-gallery" --fast > /dev/null 2>&1
    if "$repo/bin/ui-gallery" --stamped | grep -q "surfaces: all; 3 scenes passed on the same files in the runs of today$"; then
        echo "ok    the stamp of a resumed run names the runs its other scenes rest on"
    else
        echo "FAIL  the stamp says $("$repo/bin/ui-gallery" --stamped)  the stamp of a resumed run names the runs its other scenes rest on"
        failed=1
    fi

    # age.py moves each time in the visor plugin's rows by the template's age, at any depth, and leaves other numbers and
    # other plugins' rows as they were.
    db="$tmp/age.db"
    at=1797600000000
    sqlite3 "$db" "create table plugin_kv (plugin_id text, key text, value text, updated_at integer);
insert into plugin_kv values ('visor', 'task:thr_a', '{\"at\":$at,\"steps\":[{\"since\":$at,\"number\":2}]}', 0), ('other', 'k', '{\"at\":$at}', 0);"
    python3 -I "$(dirname "$src")/../ui-gallery/seed/age.py" "$db" "$(($(date +%s) * 1000 - 600000))" > /dev/null
    aged=$(sqlite3 "$db" "select json_extract(value, '$.at') - $at, json_extract(value, '$.steps[0].since') - $at, json_extract(value, '$.steps[0].number') from plugin_kv where plugin_id = 'visor'")
    other=$(sqlite3 "$db" "select json_extract(value, '$.at') from plugin_kv where plugin_id = 'other'")
    IFS='|' read -r moved deep number <<< "$aged"
    if (( moved >= 600000 && moved < 610000 && deep == moved && number == 2 && other == at )); then
        echo "ok    age.py moves the visor plugin's times by the template's age, and nothing else"
    else
        echo "FAIL  age.py moved at by $moved, since by $deep, number to $number, the other plugin's at to $other  age.py ages the seeds"
        failed=1
    fi
}

part_of_a_swarm() {
    changed_app
    # A part of a swarm: the stub bb prints PART, or fails when it is empty, as bb does when it gives no answer.
    mkdir -p "$tmp/home/.bb/bin"
    printf '#!/usr/bin/env bash\n[ "$*" = "visor part thr_part" ] && [ -n "${PART:-}" ] && echo "$PART"\n' > "$tmp/home/.bb/bin/bb"
    chmod +x "$tmp/home/.bb/bin/bb"
    says() { # says <exit code> <what it prints> <label> <PART> <argument ...>
        local want="$1" holds="$2" label="$3" part="$4" got out
        shift 4
        out=$(HOME="$tmp/home" BB_THREAD_ID=thr_part PART="$part" "$repo/bin/ui-gallery" "$@" 2>&1)
        got=$?
        if [[ "$got" == "$want" && "$out" == *"$holds"* ]]; then echo "ok    exit $want  $label"; else echo "FAIL  want exit $want and '$holds', got $got: $out  $label"; failed=1; fi
    }
    echo '{}' > "$tmp/seeds.json"
    drawn() { ls "$XDG_CACHE_HOME/ui-gallery" 2> /dev/null | grep -c -- -fast-; }
    git branch swarm/thr_lead
    git checkout -q -b part
    echo 'export const p = 1' > "$repo/bb-plugin-visor/app/part.tsx"
    runs_before=$(drawn)
    says 2 "--fast <the surfaces your part changed>" "a part is refused a fast run of every surface" swarm/thr_lead --fast
    says 2 "--fast <the surfaces your part changed>" "a part is refused a full gallery" swarm/thr_lead
    says 2 "--fast <the surfaces your part changed>" "a part is refused a kept bb with every surface" swarm/thr_lead --keep
    says 2 "--fast <the surfaces your part changed>" "a part is refused every surface on a kept bb" swarm/thr_lead --reuse
    says 2 "a part renders no baseline" "a part is refused the baseline, which draws every surface" $'swarm/thr_lead\nwhole' --baseline
    says 2 "name the surfaces" "a thread bb says nothing of is refused a run of every surface" "" --fast
    says 2 "gave no answer" "and the baseline of main" "" --baseline
    says 2 "is not in" "a part whose swarm's branch is gone is refused before it draws" visor-unread-part --fast task
    if [[ "$(drawn)" == "$runs_before" ]]; then echo "ok    a refused run leaves no run folder"; else echo "FAIL  a refused run left a run folder"; failed=1; fi
    says 0 "Captures and report" "a part draws the surfaces it names" swarm/thr_lead --fast task
    says 0 "Captures and report" "a part draws every surface of a file of seeds" swarm/thr_lead --fast --seeds "$tmp/seeds.json"
    BB_CHECK_BASE=swarm/thr_lead expect 0 "a part's run stamps its change since the swarm's branch"
    expect 1 "and not the change since main, which holds the other parts"
    says 0 "gave no answer" "a thread bb says nothing of draws the surfaces it names" "" --fast task
    says 0 "Captures and report" "a task that is no part draws every surface" no --fast
    FAST_STATUS=1 FAST_FAILURE='target: button "Go" is 30 px tall' says 1 "the lead's to settle" "a part's failed run of every surface points it to no baseline" $'swarm/thr_lead\nwhole' --fast
    says 0 "Stamped" "a part whose split says so draws every surface" $'swarm/thr_lead\nwhole' --fast
    says 2 "passed already" "and only until one such run passed" $'swarm/thr_lead\nwhole' --fast
    whole() { # whole <exit code> <label>
        "$repo/bin/ui-gallery" --stamped --whole > /dev/null 2>&1
        local got=$?
        if [[ "$got" == "$1" ]]; then echo "ok    exit $1  $2"; else echo "FAIL  want exit $1, got $got  $2"; failed=1; fi
    }
    echo 'export const p = 2' > "$repo/bb-plugin-visor/app/part.tsx"
    "$repo/bin/ui-gallery" --fast task > /dev/null 2>&1
    expect 0 "a run of some surfaces stamps the change"
    whole 1 "and is no proof for a whole swarm"
    "$repo/bin/ui-gallery" --fast > /dev/null 2>&1
    whole 0 "a run of every surface is"
    "$repo/bin/ui-gallery" --fast task > /dev/null 2>&1
    whole 0 "and a later run of some surfaces leaves it"
    rm "$repo/bb-plugin-visor/app/part.tsx"
    git checkout -q change
}

passes_and_baseline() {
    changed_app
    # keeps <want> <name> [flag...]: whose record a fast run with these flags keeps its passes in.
    keeps() {
        local want="$1" name="$2" got
        shift 2
        got="$(cat "$("$repo/bin/ui-gallery" --fast "$@" 2> /dev/null | sed -n 's/^Captures and report: //p')/keeps")"
        if [[ "$got" == "$want" ]]; then echo "ok    $name"; else echo "FAIL  got $got  $name"; failed=1; fi
    }
    echo '{}' > "$tmp/seeds.json"
    keeps "passes in $(cd "$repo" && pwd), from pid" "a plain fast run keeps its passes in the worktree's record"
    keeps "no pass" "a run of pictures for a person keeps none" --sharp
    keeps "no pass" "a run on other seeds keeps none" --seeds "$tmp/seeds.json"
    echo 'export const b = 4' > "$repo/bb-plugin-visor/app/new.tsx"
    baseline="$XDG_CACHE_HOME/ui-gallery/baseline-$(git rev-parse main:bb-plugin-visor)-$(cd "$repo/ui-gallery" && find . -name node_modules -prune -o -type f -print | LC_ALL=C sort | xargs cat | shasum | cut -c1-12)"
    mkdir -p "$baseline" && printf '# UI gallery\n\n- overflow: div "Go" spills 9 px (phone/go--task.png)\n' > "$baseline/report.md"
    FAST_STATUS=1 FAST_FAILURE='overflow: div "Go" spills 3 px (desktop/go--task.png)' "$repo/bin/ui-gallery" --fast > /dev/null 2>&1
    expect 0 "a fast run that fails only where main's baseline fails stamps the change"
    echo 'export const b = 5' > "$repo/bb-plugin-visor/app/new.tsx"
    FAST_STATUS=1 FAST_FAILURE='target: button "Go" is 30 px tall, under 44 (phone/go--task.png)' "$repo/bin/ui-gallery" --fast > /dev/null 2>&1
    expect 1 "a fast run that fails where main's baseline does not stamps nothing"
    echo 'export const b = 6' > "$repo/bb-plugin-visor/app/new.tsx"
    printf -- '- crashed: phone/go--task: locator.click: Timeout\n' >> "$baseline/report.md"
    FAST_STATUS=1 FAST_FAILURE='crashed: phone/go--task: locator.click: Timeout' "$repo/bin/ui-gallery" --fast > /dev/null 2>&1
    expect 1 "a fast run with a crashed capture stamps nothing, even where main's baseline crashed too"
    # The nightly's baseline loads bb anew for each pane: one that did not is rendered again for it, and it serves both.
    echo 0 > "$baseline/status"
    cached() { SEED_PASSES=1 "$repo/bin/ui-gallery" --baseline "$@" 2> /dev/null | grep -c '^Cached baseline'; }
    says_cached() { if [[ "$2" == "$1" ]]; then echo "ok    $3"; else echo "FAIL  got $2, want $1  $3"; failed=1; fi; }
    says_cached 1 "$(cached)" "a baseline already rendered is not rendered again"
    says_cached "0 cold" "$(cached --cold) $(tail -1 "$baseline/report.md")" "a cold baseline is rendered in place of one that was not cold"
    says_cached "1 1" "$(cached --cold) $(cached)" "a cold baseline is not rendered again, for a cold call or a plain one"
}

installs_and_slots() {
    changed_app
    # bb runs with NODE_ENV=production, which makes a plain npm ci skip devDependencies: the gallery's are all dev.
    gallery="$repo/ui-gallery"
    rm -rf "$gallery/node_modules"
    mkdir -p "$tmp/dep" && echo '{"name":"dep","version":"1.0.0","type":"module","main":"index.js"}' > "$tmp/dep/package.json"
    echo 'export default 1' > "$tmp/dep/index.js"
    echo "{\"name\":\"ui-gallery\",\"private\":true,\"type\":\"module\",\"devDependencies\":{\"dep\":\"file:$tmp/dep\"}}" > "$gallery/package.json"
    (cd "$gallery" && npm install --package-lock-only --silent > /dev/null 2>&1)
    sed -i '' "1a\\
import 'dep';
" "$gallery/fast.mjs"
    NODE_ENV=production "$repo/bin/ui-gallery" --fast > /dev/null 2>&1
    got=$?
    if [[ "$got" == 0 && -e "$gallery/node_modules/dep" ]]; then
        echo "ok    exit 0  a fast run under NODE_ENV=production installs the gallery's dev packages"
    else
        echo "FAIL  want exit 0 and node_modules/dep, got exit $got  a fast run under NODE_ENV=production installs the gallery's dev packages"
        failed=1
    fi
    # Another session's suite holds the slot: --help and a flag the script refuses answer at once, without waiting for it.
    sleep 60 & holder=$!
    mkdir -p "$XDG_CACHE_HOME" && printf '%s\t%s\t%s\n' "$holder" "$tmp" "another suite" > "$XDG_CACHE_HOME/heavy-suite.lock"
    # An answer comes within ANSWER_WITHIN seconds: 5 for what must answer at once, more for a render, whose setup and
    # stamp took 13 s at load 15.
    answers() { # answers <exit code> <what stderr or stdout holds> <label> <argument ...>
        local want="$1" holds="$2" label="$3" got out
        shift 3
        out=$(perl -e 'alarm shift; exec @ARGV' "${ANSWER_WITHIN:-5}" "$repo/bin/ui-gallery" "$@" 2>&1)
        got=$?
        if [[ "$got" == "$want" && "$out" == *"$holds"* ]]; then echo "ok    exit $want  $label"; else echo "FAIL  want exit $want and '$holds', got $got: $out  $label"; failed=1; fi
    }
    answers 0 "ui-gallery --help" "--help prints the usage while the slot is held" --help
    answers 2 "--bogus is not a flag in this place" "an unknown flag is refused by name" --fast --bogus task
    answers 2 "--fast is not a flag in this place" "a known flag out of its place is refused, not read as a surface" --sharp --fast task
    answers 2 "--cold is not a flag in this place" "--cold is refused on the fast path, which opens no bb" --fast --cold task
    answers 2 "--stamped is not a flag in this place" "--stamped past --worktree is refused, not read as a surface" --worktree "$repo" --stamped
    answers 0 "A gallery run passed" "--stamped as the first argument still checks the stamp" --stamped
    kill "$holder"; wait "$holder" 2> /dev/null
    rm -f "$XDG_CACHE_HOME/heavy-suite.lock"
    ANSWER_WITHIN=60 answers 0 "Captures and report" "--worktree, --fast and --sharp in their places still render" --worktree "$repo" --fast --sharp task
    # Another session's suite or full gallery holds the heavy slot: the fast run renders at once, in the gallery slot.
    sleep 60 & holder=$!
    printf '%s\t%s\t%s\n' "$holder" "$tmp" "another suite" > "$XDG_CACHE_HOME/heavy-suite.lock"
    ANSWER_WITHIN=60 answers 0 "Captures and report" "a fast run renders while the heavy slot is held" --fast task
    kill "$holder"; wait "$holder" 2> /dev/null
    rm -f "$XDG_CACHE_HOME/heavy-suite.lock"
    # The presses alone: run with both slots held, with no run folder in the cache and no stamp, and exit as they end.
    sleep 60 & holder=$!
    for slot in heavy-suite heavy-suite-gallery; do printf '%s\t%s\t%s\n' "$holder" "$tmp" "another draw" > "$XDG_CACHE_HOME/$slot.lock"; done
    echo 'export const b = 7' > "$repo/bb-plugin-visor/app/new.tsx"
    folders=$(ls "$XDG_CACHE_HOME/ui-gallery" | wc -l)
    export TMPDIR="$tmp"
    FAST_ARGS=--presses ANSWER_WITHIN=60 answers 0 "" "--presses runs the presses alone while both slots are held" --presses
    FAST_STATUS=1 ANSWER_WITHIN=60 answers 1 "Captures and report" "--presses fails when a press fails" --presses
    answers 2 "--presses (it presses every surface" "--presses takes no surface" --presses task
    expect 1 "--presses stamps nothing"
    if [[ "$(ls -d "$tmp"/ui-gallery-presses.* | wc -l)" -eq 1 ]]; then echo "ok    --presses keeps the folder of a failed run alone"; else echo "FAIL  --presses folders: $(ls -d "$tmp"/ui-gallery-presses.*)"; failed=1; fi
    if [[ "$(ls "$XDG_CACHE_HOME/ui-gallery" | wc -l)" == "$folders" ]]; then echo "ok    --presses leaves no run folder in the cache"; else echo "FAIL  --presses left a run folder in the cache"; failed=1; fi
    kill "$holder"; wait "$holder" 2> /dev/null
    rm -f "$XDG_CACHE_HOME"/heavy-suite*.lock
    # Another session's fast gallery holds the gallery slot: the fast run renders nothing until it ends.
    reports() { ls "$XDG_CACHE_HOME"/ui-gallery/*-fast-*/report.md 2> /dev/null | wc -l | tr -d ' '; }
    runs() { ls -d "$XDG_CACHE_HOME"/ui-gallery/*-fast-* 2> /dev/null | wc -l | tr -d ' '; }
    sleep 60 & holder=$!
    printf '%s\t%s\t%s\n' "$holder" "$tmp" "another fast gallery" > "$XDG_CACHE_HOME/heavy-suite-gallery.lock"
    before=$(reports)
    runs_before=$(runs)
    "$repo/bin/ui-gallery" --fast > "$tmp/waited.log" 2>&1 & run=$!
    # The run waits once heavy-suite says so: its setup is done by then.
    for _ in $(seq 1 300); do grep -q "waiting for the heavy suite" "$tmp/waited.log" && break; sleep 0.1; done
    during=$(reports)
    runs_during=$(runs)
    kill "$holder"; wait "$holder" 2> /dev/null
    wait "$run"; got=$?
    if [[ "$during" == "$before" && "$got" == 0 && "$(reports)" == $((before + 1)) ]] && grep -q "waiting for the heavy suite" "$tmp/waited.log"; then
        echo "ok    exit 0  a fast run waits for the gallery slot, then renders"
    else
        echo "FAIL  reports $before/$during/$(reports), exit $got, log: $(cat "$tmp/waited.log")  a fast run waits for the gallery slot"
        failed=1
    fi
    if [[ "$runs_during" == $((runs_before + 1)) ]]; then
        echo "ok    a fast run sets up its run before the slot, and only its draw waits"
    else
        echo "FAIL  run folders $runs_before before, $runs_during during the wait  a fast run sets up its run before the slot"
        failed=1
    fi
}

# The docs' pictures: a draw that fails leaves docs/img as it was, one that passes replaces it whole, and both remove their bb.
docs_pictures() {
    mkdir -p "$repo/docs/img"
    echo old > "$repo/docs/img/old.png"
    cat > "$repo/bin/gate-bb" <<STUB
#!/usr/bin/env bash
echo "\$1 \$GATE_PORT" >> "$tmp/gate.log"
[ "\$1" != start ] || exit "\${GATE_STATUS:-0}"
STUB
    chmod +x "$repo/bin/gate-bb"
    cat > "$repo/ui-gallery/gallery.mjs" <<'STUB'
import fs from 'node:fs';
const [out, surface] = process.argv.slice(5);
if (surface !== 'docs') process.exit(3);
fs.mkdirSync(`${out}/docs`, { recursive: true });
fs.writeFileSync(`${out}/docs/new.png`, 'new');
process.exit(Number(process.env.DRAW_STATUS ?? 0));
STUB
    mkdir -p "$tmp/practice" && echo '{}' > "$tmp/practice/seeded.json"
    GATE_STATUS=1 "$repo/bin/ui-gallery" --docs > "$tmp/docs.log" 2>&1
    if [[ "$? $(ls "$repo/docs/img")" == "1 old.png" && "$(tail -1 "$tmp/gate.log")" == "remove 39990" ]]; then
        echo "ok    a docs bb that does not start leaves old.png, and no bb"
    else
        echo "FAIL  docs/img: $(ls "$repo/docs/img"), log: $(cat "$tmp/docs.log")  a docs bb that does not start"
        failed=1
    fi
    "$repo/bin/ui-gallery" --docs task > "$tmp/docs.log" 2>&1
    if [[ $? == 2 ]]; then echo "ok    --docs takes no surface"; else echo "FAIL  $(cat "$tmp/docs.log")  --docs takes no surface"; failed=1; fi
    for want in "1 old.png" "0 new.png"; do
        : > "$tmp/gate.log"
        DRAW_STATUS="${want%% *}" "$repo/bin/ui-gallery" --docs > "$tmp/docs.log" 2>&1
        got="$? $(ls "$repo/docs/img")"
        if [[ "$got" == "$want" && "$(cat "$tmp/gate.log")" == $'start 39990\nremove 39990' ]]; then
            echo "ok    a draw of the docs that exits ${want%% *} leaves ${want#* }, and no bb"
        else
            echo "FAIL  want $want, got $got, bb: $(cat "$tmp/gate.log"), log: $(cat "$tmp/docs.log")  a draw of the docs"
            failed=1
        fi
    done
}

. "$(dirname "$0")/side-by-side"
side_by_side setup stamps part_of_a_swarm passes_and_baseline installs_and_slots docs_pictures
