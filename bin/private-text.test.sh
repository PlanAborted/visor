#!/usr/bin/env bash
# private-text fails a branch when any of its commits, or a commit's message, repeats 12 words in a row of what bb
# keeps: a message, a reply, a title, a task, an interview or a decision. It names the place and never the text. It
# passes fewer words, text main holds already, bb's own notices, and what the worktree's own thread and swarm said. It
# fails when bb or git cannot be read.
# Each case is a fresh temp git repo and a home of its own with a small bb in it: the real bb is never read.
# Run: bin/private-text.test.sh
set -uo pipefail
unset BB_CHECK_BASE

private_text="$(cd "$(dirname "$0")" && pwd)/private-text"
tmp=$(mktemp -d)
tmp=$(cd "$tmp" && pwd -P)
trap 'rm -rf "$tmp"' EXIT

failed=0
check() { # check <label> <condition...>
    local label="$1"
    shift
    if "$@"; then echo "ok    $label"; else echo "FAIL  $label"; failed=1; fi
}

SAID="The green heron counts eleven paper boats before the baker opens his shutters again"
ELEVEN="The green heron counts eleven paper boats before the baker opens"

sql() { sqlite3 "$home/.bb/bb.db" "$1"; }
quoted() { printf '%s' "${1//\'/\'\'}"; }
# bb_says <thread> <initiator> <text> [<sender thread>]: a message in a thread, as bb keeps it.
bb_says() {
    local data
    data=$(jq -nc --arg by "$2" --arg text "$3" --arg from "${4:-}" '{initiator: $by, senderThreadId: (if $from == "" then null else $from end), input: [{type: "text", text: $text}]}')
    sql "insert into events values ('$1', 'client/turn/requested', '$(quoted "$data")')"
}
segment() { sql "insert into thread_search_segments values ('$1', '$2', '$(quoted "$3")')"; }
keeps() { sql "insert into plugin_kv values ('visor', '$1', '$(quoted "$2")')"; }
decides() { sqlite3 "$home/.bb/plugins/visor/data.db" "insert into decision_records values ('$1', '$(quoted "$2")')"; }
# scene: a repo with a commit on main and a branch, and a bb that holds one message of no interest.
scene() {
    dir=$(mktemp -d "$tmp/repo.XXXXXX")
    home=$(mktemp -d "$tmp/home.XXXXXX")
    mkdir -p "$home/.bb/plugins/visor"
    sql "create table events (thread_id, type, data);
        create table thread_search_segments (thread_id, source_kind, text);
        create table threads (id, environment_id);
        create table environments (id, path);
        create table plugin_kv (plugin_id, key, value);
        insert into environments values ('env_own', '$dir'), ('env_other', '/elsewhere');
        insert into threads values ('thr_own', 'env_own'), ('thr_other', 'env_other');"
    sqlite3 "$home/.bb/plugins/visor/data.db" "create table decision_records (thread_id, record)"
    bb_says thr_other user "Good morning"
    git -C "$dir" init -q -b main
    commit README.md "A readme." base
    git -C "$dir" checkout -q -b task
}
# commit <path> <text> [<message>]
commit() {
    mkdir -p "$dir/$(dirname "$1")"
    printf '%s\n' "$2" > "$dir/$1"
    git -C "$dir" add -A
    git -C "$dir" -c user.name=t -c user.email=t@t commit -qm "${3:-a change}"
}
run() { (cd "$dir" && HOME="$home" "$private_text" "$@") > "$tmp/out" 2>&1; }
passes() { run "$@" && [ ! -s "$tmp/out" ]; }
# fails <text its output holds> [<argument>...]
fails() {
    local want=$1
    shift
    ! run "$@" && grep -qF -- "$want" "$tmp/out"
}
silent() { ! grep -qi "heron" "$tmp/out"; }

scene
bb_says thr_other user "Listen: $SAID."
commit test/spoken.test.ts "$(printf 'const a = 1;\nconst SAID = "%s";' "$SAID")"
short=$(git -C "$dir" rev-parse --short HEAD)
check "a real message in a test's example fails" fails "$short test/spoken.test.ts:2 repeats 14 words in a row of a message of thr_other"
check "the failure never prints the text" silent
check "it says to rewrite the commit" grep -q "a later commit does not take them back" "$tmp/out"
commit test/spoken.test.ts "const a = 1;"
check "a later commit that removes the text does not clear it" fails "$short test/spoken.test.ts:2"

scene
bb_says thr_other user "$SAID"
commit a.txt "$ELEVEN, then other words"
check "eleven words in a row pass" passes
commit b.txt "$(printf '// the GREEN heron counts "éleven"\n//   paper boats before the\n// baker opens his')"
check "twelve words over three comment lines fail, whatever the case, accents and marks" fails "b.txt:1 repeats 12 words"
scene
bb_says thr_other user "$(printf 'The green heron\ncounts eleven paper boats\nbefore the baker opens his shutters')"
commit a.json '{"text":"The green heron\ncounts eleven paper boats\nbefore the baker opens his shutters"}'
check "a line break written as \\n in a file fails" fails "a.json:1 repeats 13 words"
scene
bb_says thr_other user "$SAID"
commit a.txt "++ $SAID"
check "an added line that starts as a diff's header is read" fails "a.txt:1 repeats"

scene
bb_says thr_other user "$SAID"
commit a.txt "nothing" "$(printf 'a title\n\n%s' "$SAID")"
check "a commit's message is read too" fails "commit message:3 repeats 14 words"

scene
bb_says thr_other user "$SAID"
git -C "$dir" checkout -q main && commit m.txt "one" "main moves"
git -C "$dir" checkout -q task && commit m.txt "two"
git -C "$dir" -c user.name=t -c user.email=t@t merge -q main > /dev/null 2>&1
commit m.txt "$SAID" "a merge"
check "what a merge commit settles is read" fails "m.txt:1 repeats 14 words"

# Each place bb keeps the user's work in.
kept() { # kept <what it is called> <command that keeps the text>
    scene
    "${@:2}"
    commit a.txt "$SAID"
    check "$1 is compared" fails "a.txt:1 repeats 14 words in a row of $1 of"
}
kept "a message" bb_says thr_other agent "$SAID" thr_third
kept "a reply" segment thr_other assistant_message "$SAID"
kept "the title" segment thr_own title "$SAID"
kept "the task" keeps task:thr_own "$(jq -nc --arg t "$SAID" '{brief: {problem: $t}}')"
kept "the interview" keeps interview:thr_other "$(jq -nc --arg t "$SAID" '{branches: [{question: $t}]}')"
kept "a decision" decides thr_own "$(jq -nc --arg t "$SAID" '{options: [$t]}')"
kept "a message" bb_says thr_own user "$SAID"

# What passes.
spared() { # spared <label> <command that keeps the text>
    scene
    "${@:2}"
    commit a.txt "$SAID"
    check "$1 passes" passes
}
swarm() {
    sql "insert into threads values ('thr_lead', 'env_other'), ('thr_part', 'env_other')"
    keeps task:thr_own '{"part":{"lead":"thr_lead"}}'
    keeps task:thr_part '{"part":{"lead":"thr_lead"}}'
    segment "$1" assistant_message "$SAID"
}
spared "a reply of the worktree's own thread" segment thr_own assistant_message "$SAID"
spared "an agent's message to the own thread" bb_says thr_own agent "$SAID" thr_other
spared "the own thread's message to another" bb_says thr_other agent "$SAID" thr_own
spared "bb's own notice" bb_says thr_other system "$SAID"
spared "a reply of the swarm's lead" swarm thr_lead
spared "a reply of another part of the swarm" swarm thr_part
spared "a step of a task, which is the session's own" keeps task:thr_other "$(jq -nc --arg t "$SAID" '{steps: [$t]}')"

scene
bb_says thr_other user "$SAID"
git -C "$dir" checkout -q main && commit docs/a.md "$SAID" && git -C "$dir" checkout -q -B task
commit docs/b.md "$SAID"
check "text a file of main holds already passes" passes
mkdir "$dir/deep"
dir="$dir/deep" check "and passes from a folder of the repo too" passes
scene
bb_says thr_other user "$SAID"
commit a.txt "$SAID"
git -C "$dir" update-ref refs/remotes/origin/main HEAD
commit b.txt "more"
check "a commit GitHub's main holds already passes" passes
check "a named base and head are read" fails "a.txt:1" "HEAD~2" "HEAD~1"
scene
bb_says thr_other user "$SAID"
git -C "$dir" update-ref refs/remotes/origin/main main
git -C "$dir" checkout -q main && commit a.txt "$SAID" && git -C "$dir" checkout -q -B task
commit b.txt "$SAID"
check "a commit of local main that GitHub lacks fails, as a landing pushes it" fails "a.txt:1"
check "and its text does not clear the branch's own" grep -q "b.txt:1" "$tmp/out"

# What it cannot read fails.
scene
commit a.txt "words"
check "a base that does not exist fails" fails "private-text: git log failed" nowhere
rm "$home/.bb/plugins/visor/data.db"
check "a missing file of bb fails" fails "data.db is missing"
scene
sql "drop table thread_search_segments"
check "a missing table fails, on a branch with no commit too" fails "no such table: thread_search_segments"
scene
sql "delete from events"
check "a bb with no text at all fails" fails "holds no text"
scene
sql "insert into plugin_kv values ('visor', 'task:thr_other', 'The heron {')"
check "a record that is no JSON fails" fails "a record is no JSON"
check "and its text is not printed" silent
rm -r "$home/.bb"
check "with no bb at all it passes" run
check "and says that nothing is compared" grep -q "no bb on this Mac, so nothing is compared" "$tmp/out"

exit $failed
