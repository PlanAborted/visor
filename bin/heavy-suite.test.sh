#!/usr/bin/env bash
# heavy-suite records each wait for its slot in heavy-suite.waits, yields its slot to an urgent waiter on SIGUSR1 and runs again after it, and nothing for a run that took it at once. It runs a commit run beside a heavy run, one commit run at a time, and a gallery run beside a heavy run. It hands its slot to the waiter of the higher-ranked task, and at one rank to a waiting landing before a build waiter that came earlier, skips the ticket of a
# waiter that is gone, keeps the command's exit status, and stops what the command started, both when the command
# ends and when the run is stopped. It runs bin/heavy-suite with a temp cache, so the machine's slot is not touched.
# Run: bin/heavy-suite.test.sh
set -uo pipefail

suite="$(cd "$(dirname "$0")" && pwd)/heavy-suite"
unset HEAVY_SUITE_HELD HEAVY_SUITE_LOCK HEAVY_SUITE_PRIORITY HEAVY_SUITE_SLOT BB_THREAD_ID
# The rank heavy-suite gives a folder no task holds: its UNRANKED.
UNRANKED_SHOWN=999999

check() { # check <label> <condition...>
    local label="$1"
    shift
    if "$@"; then echo "ok    $label"; else echo "FAIL  $label"; failed=1; fi
}
# Every wait is for an event a working heavy-suite brings; the limit only ends a hang, as a broken one would
# wait forever. A process a check expects stopped lives 300 s, so it cannot end on its own within the limit.
waitFor() { # waitFor <condition...>: up to 120 s
    for _ in $(seq 1 600); do "$@" && return 0; sleep 0.2; done
    return 1
}
alive() { kill -0 "$1" 2>/dev/null; }
# Run a command in a process group of its own, for a waiter the test pauses with SIGSTOP. A check run detached, as the
# visor plugin runs it, sits in a group no parent outside it holds (an orphaned group), and macOS resumes a paused member
# of such a group when another member exits: a group of its own, whose parent is this script, is not orphaned.
ownGroup() { exec perl -e 'setpgrp(0, 0); exec @ARGV or die "ownGroup: $ARGV[0]: $!\n"' "$@"; }
dead() { ! alive "$1"; }
tickets() { ls "$lock".q.* 2>/dev/null | wc -l | tr -d ' '; }
ticketsAre() { test "$(tickets)" = "$1"; }

setup() {
    export XDG_CACHE_HOME="$tmp/cache"
    mkdir "$XDG_CACHE_HOME"
    lock="$XDG_CACHE_HOME/heavy-suite.lock"
}

line() {
    # A landing waiter goes before a build waiter that came first. The landing waiter is paused when the slot frees:
    # the build waiter must still wait behind its ticket, and runs only after the landing.
    order="$tmp/order"
    "$suite" sh -c "touch $tmp/held; while [ ! -e $tmp/free ]; do sleep 0.1; done" > /dev/null &
    holder=$!
    waitFor test -e "$tmp/held"
    "$suite" sh -c "echo build >> $order" > /dev/null &
    build=$!
    waitFor ticketsAre 1
    sleep 1
    HEAVY_SUITE_PRIORITY=landing ownGroup "$suite" sh -c "echo landing >> $order" > /dev/null &
    landing=$!
    waitFor ticketsAre 2
    kill -STOP "$landing"
    touch "$tmp/free"
    wait "$holder"
    sleep 3
    check "a build waiter does not pass a waiting landing" test ! -e "$order"
    kill -CONT "$landing"
    wait "$landing" "$build"
    check "the landing runs before the earlier build waiter" test "$(cat "$order" 2>/dev/null | tr '\n' ' ')" = "landing build "
    check "no ticket is left behind" test "$(tickets)" = 0

    # A ticket whose waiter is gone does not hold the line.
    sh -c 'exit 0' &
    gone=$!
    wait "$gone"
    : > "$lock.q.0.$(date +%s).$(printf %010d "$gone")"
    "$suite" true
    check "a gone waiter's ticket is skipped and dropped" test "$(tickets)" = 0

    # The command's exit status is the run's.
    "$suite" sh -c 'exit 3'
    check "the command's exit status is kept" test $? = 3
}

stops() {
    # What the command started is stopped once the command ends.
    "$suite" sh -c "sleep 300 & echo \$! > $tmp/left; exit 0"
    check "a process the command left behind is stopped" waitFor dead "$(cat "$tmp/left")"

    # What the command started is stopped when the run is stopped.
    "$suite" sh -c "sleep 300 & echo \$! > $tmp/child; wait" &
    run=$!
    waitFor test -s "$tmp/child"
    kill -TERM "$run"
    wait "$run"
    check "a stopped run stops what its command started" waitFor dead "$(cat "$tmp/child")"

    # A process that ignores TERM is killed 5 s after the command ends.
    "$suite" sh -c "sh -c \"trap '' TERM; echo \\\$\\\$ > $tmp/stubborn; sleep 300\" & sleep 1; exit 0"
    check "a process that ignores TERM is killed" waitFor dead "$(cat "$tmp/stubborn")"
    check "the slot is free after the runs" test ! -e "$lock"

    # A run killed with SIGKILL, which runs no trap, still stops what its command started.
    "$suite" sh -c "sleep 300 & echo \$! > $tmp/orphan; wait" > /dev/null &
    killed=$!
    waitFor test -s "$tmp/orphan"
    kill -KILL "$killed"
    wait "$killed" 2> /dev/null
    check "a run killed with SIGKILL stops what its command started" waitFor dead "$(cat "$tmp/orphan")"

    # A ticket whose pid another process took does not hold the line: the run ends while that process lives.
    # It waits for the run to end, however long the load makes it (taking over the killed run's slot runs lsof,
    # which took 5 to 10 s at load 20).
    sleep 300 &
    squatter=$!
    : > "$lock.q.0.$(date +%s).$(printf %010d "$squatter")"
    "$suite" touch "$tmp/past-squatter" > /dev/null
    check "a ticket whose pid is no heavy-suite is skipped" test -e "$tmp/past-squatter"
    check "the run ended while the ticket's process lived" alive "$squatter"
    kill "$squatter" 2> /dev/null
    wait "$squatter" 2> /dev/null
}

slots() {
    # A commit run does not wait for a heavy run, and waits for another commit run.
    "$suite" sh -c "touch $tmp/heavy-held; while [ ! -e $tmp/heavy-free ]; do sleep 0.1; done" > /dev/null &
    heavy=$!
    waitFor test -e "$tmp/heavy-held"
    HEAVY_SUITE_SLOT=commit "$suite" sh -c "touch $tmp/commit-held; while [ ! -e $tmp/commit-free ]; do sleep 0.1; done" > /dev/null &
    first=$!
    check "a commit run starts while a heavy run holds its slot" waitFor test -e "$tmp/commit-held"
    HEAVY_SUITE_SLOT=commit "$suite" touch "$tmp/second-ran" > /dev/null &
    second=$!
    sleep 3
    check "a second commit run waits for the first" test ! -e "$tmp/second-ran"
    touch "$tmp/commit-free"
    wait "$first" "$second"
    check "the second commit run runs once the first ends" test -e "$tmp/second-ran"
    HEAVY_SUITE_SLOT=gallery "$suite" touch "$tmp/gallery-ran" > /dev/null &
    gallery=$!
    check "a gallery run starts while a heavy run holds its slot" waitFor test -e "$tmp/gallery-ran"
    kill "$gallery" 2> /dev/null; wait "$gallery" 2> /dev/null
    touch "$tmp/heavy-free"
    wait "$heavy"
    HEAVY_SUITE_SLOT=other "$suite" true 2> /dev/null
    check "an unknown slot is refused" test $? = 2
}

ranks() {
    # A waiter of a higher-ranked task goes before a landing of a lower-ranked one that came first, and --queue
    # prints the holder, then the waiters in that order, each with its rank, its folder and the bb thread that started it.
    mkdir -p "$tmp/top" "$tmp/low"
    printf '%s\t%s\tnormal\t%s\t\n' "$tmp/top" 1 thr_top "$tmp/low" 3 thr_low > "$XDG_CACHE_HOME/bb-rank.tsv"
    order="$tmp/rank-order"
    BB_THREAD_ID=thr_holder "$suite" sh -c "touch $tmp/rank-held; while [ ! -e $tmp/rank-free ]; do sleep 0.1; done" > /dev/null &
    holder=$!
    waitFor test -e "$tmp/rank-held"
    (cd "$tmp/low" && BB_THREAD_ID=thr_low HEAVY_SUITE_PRIORITY=landing exec "$suite" sh -c "echo low >> $order") > /dev/null &
    low=$!
    waitFor ticketsAre 1
    sleep 1
    (cd "$tmp/top" && ownGroup "$suite" sh -c "echo top >> $order") > /dev/null &
    top=$!
    waitFor ticketsAre 2
    queue="$("$suite" --queue | grep '^heavy' | cut -f 2,5,6)"
    check "--queue prints the holder, then the rank-1 waiter before the earlier rank-3 landing" \
        test "$queue" = "$(printf 'holds\t%s\t%s\nwaits\t1\t%s\nwaits\t3\t%s' "$UNRANKED_SHOWN" "$PWD" "$tmp/top" "$tmp/low")"
    check "--queue prints each run's thread last, empty for a run started outside bb" \
        test "$("$suite" --queue | grep '^heavy' | cut -f 2,7,8)" = "$(printf 'holds\t%s\tthr_holder\nwaits\t%s\t\nwaits\t%s\tthr_low' "sh -c touch $tmp/rank-held; while [ ! -e $tmp/rank-free ]; do sleep 0.1; done" "sh -c echo top >> $tmp/rank-order" "sh -c echo low >> $tmp/rank-order")"
    kill -STOP "$top"
    touch "$tmp/rank-free"
    wait "$holder"
    sleep 3
    check "a lower-ranked landing does not pass a higher-ranked waiter" test ! -e "$order"
    kill -CONT "$top"
    wait "$top" "$low"
    check "the rank-1 waiter runs before the earlier rank-3 landing" test "$(tr '\n' ' ' < "$order" 2> /dev/null)" = "top low "

    # An urgent waiter's stop: the holder stops its whole group, queues again ahead of a better-ranked waiter that is
    # not urgent, runs its command again after the urgent one, and records what the stop cost it.
    mkdir -p "$tmp/urgent" "$tmp/normal" "$tmp/holder"
    printf '%s\t%s\t%s\n' "$tmp/normal" 1 normal "$tmp/urgent" 2 urgent "$tmp/holder" 3 later > "$XDG_CACHE_HOME/bb-rank.tsv"
    order="$tmp/yield-order"
    (cd "$tmp/holder" && exec "$suite" sh -c "echo holder >> $order; if [ ! -e $tmp/yield-once ]; then touch $tmp/yield-once; sleep 300 & echo \$! > $tmp/yield-child; wait; fi") > /dev/null &
    holder=$!
    waitFor test -s "$tmp/yield-child"
    (cd "$tmp/normal" && exec "$suite" sh -c "echo normal >> $order") > /dev/null &
    normal=$!
    waitFor ticketsAre 1
    (cd "$tmp/urgent" && exec "$suite" sh -c "echo urgent >> $order") > /dev/null &
    urgent=$!
    waitFor ticketsAre 2
    check "the urgent waiter is first in line, before a better-ranked one" test "$("$suite" --queue | grep '^heavy.waits' | cut -f 6 | head -n 1)" = "$tmp/urgent"
    kill -USR1 "$(cut -f 1 "$lock")"
    check "the stopped holder's command group is stopped" waitFor dead "$(cat "$tmp/yield-child")"
    wait "$holder" "$normal" "$urgent"
    check "the urgent run goes first, then the stopped run again, then the rest" test "$(tr '\n' ' ' < "$order")" = "holder urgent holder normal "
    stops="$XDG_CACHE_HOME/heavy-suite.stops"
    IFS=$'\t' read -r first again folder < "$stops"
    check "the stop is recorded with when the run took the slot, when it took it again, and its folder" \
        test "$folder" = "$tmp/holder" -a "${first:-x}" -le "${again:-0}"
    check "no ticket is left after the stop" test "$(tickets)" = 0

    # Each run above that waited recorded its wait, with its folder; a run that took the slot at once recorded none.
    waits="$XDG_CACHE_HOME/heavy-suite.waits"
    check "the rank-1 waiter's wait is recorded with its folder" grep -q "$(printf '\t%s$' "$tmp/top")" "$waits"
    IFS=$'\t' read -r started got _ < <(grep "$tmp/top" "$waits")
    check "a wait holds when it started and when it got the slot, in epoch seconds" test "${started:-x}" -le "${got:-0}" 2>/dev/null
    : > "$waits"
    "$suite" true
    check "a run that took the slot at once records no wait" test ! -s "$waits"
}

swarms() {
    # Two swarms, a and b, each with two parts, and a task outside them. The parts of a rank below and above each other.
    mkdir -p "$tmp/a1" "$tmp/a2" "$tmp/b1" "$tmp/out" "$tmp/storage"
    printf '%s\t%s\t%s\t%s\t%s\n' "$tmp/a1" 1 normal thr_a1 thr_a "$tmp/a2" 2 normal thr_a2 thr_a "$tmp/b1" 3 normal thr_b1 thr_b "$tmp/out" 4 normal thr_out "" > "$XDG_CACHE_HOME/bb-rank.tsv"
    in_() { # in_ <folder> <thread> <command...>: a run started from a folder by a thread, in the background
        (cd "$tmp/$1" && BB_THREAD_ID="$2" exec "$suite" "${@:3}") > /dev/null &
    }
    until_() { echo "touch $tmp/$1-held; while [ ! -e $tmp/$1-free ]; do sleep 0.1; done"; }
    order="$tmp/swarm-order"
    in_ a2 thr_a2 sh -c "$(until_ a)"; a=$!
    waitFor test -e "$tmp/a-held"
    in_ b1 thr_b1 sh -c "$(until_ b)"; b=$!
    check "a run of one swarm starts while another swarm's holds its slot" waitFor test -e "$tmp/b-held"
    in_ out thr_out sh -c "$(until_ out)"; out=$!
    check "and so does a run of a task outside them" waitFor test -e "$tmp/out-held"
    lock="$XDG_CACHE_HOME/heavy-suite@thr_a.lock"
    # Each of a swarm's slots is its own: swarm a's commit and gallery slots are held, and swarm b's runs take theirs.
    for slot in commit gallery; do
        HEAVY_SUITE_SLOT=$slot in_ a1 thr_a1 sh -c "$(until_ "a-$slot")"; eval "a_$slot=$!"
        waitFor test -e "$tmp/a-$slot-held"
        HEAVY_SUITE_SLOT=$slot in_ b1 thr_b1 touch "$tmp/b-$slot-ran"; other=$!
        check "a $slot run of one swarm runs while another swarm's holds its $slot slot" waitFor test -e "$tmp/b-$slot-ran"
        touch "$tmp/a-$slot-free"
        wait "$other"; eval "wait \$a_$slot"
    done
    # The lower-ranked part's run comes first, from its thread's storage folder, which no task's worktree holds.
    in_ storage thr_a2 sh -c "echo a2 \\
        >> $order"; first=$!
    waitFor ticketsAre 1
    check "a run from a thread's storage folder waits in its swarm's slots, with its task's rank" \
        test "$("$suite" --queue | awk -F '\t' '$2 == "waits" { print $5, $9 }')" = "2 thr_a"
    sleep 1
    in_ a1 thr_a1 sh -c "echo a1 >> $order"; second=$!
    waitFor ticketsAre 2
    sleep 1
    HEAVY_SUITE_PRIORITY=landing in_ a1 "" sh -c "echo landing >> $order"; landing=$!
    waitFor ticketsAre 3
    check "--queue prints the shared slot, then each swarm's, its waiters with a landing first, then in the order they came" \
        test "$("$suite" --queue | awk -F '\t' '$1 == "heavy" { print $2, $6, $9 }' | sed "s|$tmp/||")" = "$(printf 'holds out \nholds a2 thr_a\nwaits a1 thr_a\nwaits storage thr_a\nwaits a1 thr_a\nholds b1 thr_b')"
    touch "$tmp/a-free"
    wait "$a" "$first" "$second" "$landing"
    check "a swarm's runs go in the order they came, whatever their parts' ranks, after a landing" test "$(tr '\n' ' ' < "$order")" = "landing a2 a1 "
    touch "$tmp/b-free" "$tmp/out-free"
    wait "$b" "$out"
    check "a swarm's slots leave no file behind" test -z "$(ls "$XDG_CACHE_HOME" | grep @)"
    sh -c 'exit 0' & gone=$!
    wait "$gone"
    in_ b1 thr_a2 sh -c "$(until_ thread)"; run=$!
    waitFor test -e "$tmp/thread-held"
    check "a run's thread names its swarm before its folder does" test -e "$lock"
    touch "$tmp/thread-free"
    wait "$run"
    printf '%s\t%s\t%s\t\n' "$gone" "$tmp/a1" "a killed run" > "$lock"
    sleep 300 3< "$lock" & server=$!
    check "--queue keeps a dead run's lock while a server it started holds it open" test "$("$suite" --queue | awk -F '\t' '{ print $2, $9 }' | grep thr_a)" = "holds thr_a"
    kill "$server"; wait "$server" 2> /dev/null
    touch "$lock.$gone"
    check "--queue drops what a killed run left in a swarm's slot" test -z "$("$suite" --queue | grep "^heavy")" -a ! -e "$lock" -a ! -e "$lock.$gone"
}

. "$(dirname "$0")/side-by-side"
side_by_side setup line stops slots ranks swarms
