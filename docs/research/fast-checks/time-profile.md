# Where the time of each loop goes

Written 2026-12-25, on visor at `7990abf`. The numbers are read from runs that already happened: the check outputs and task records in bb's database, the gallery's run folders and the log of slot waits. A number marked **Checks** comes from that part's trials, in [checks.md](checks.md). The Gallery and Plugin tests parts own the trials of their loops, whose numbers are to come. Only one suite was timed for this page, to prove [measure](measure).

## The loops

| Loop | Before | Read from |
|---|---|---|
| Full gallery | 21 min (1,280 s, 5,246 captures) | the run `20261225-092519`: the times of its picture files |
| Visor's quick check | 70 s, with the two-press controls on kept passes | the check the plugin ran on `7990abf`, 2026-12-25 00:09 |
| Dotfiles' check | 22 s | the check the plugin ran on the dotfiles, 2026-12-25 00:09 |
| Visor's whole check | 301 s with no kept pass, 226 s with some | the recorded check of 2026-12-20 22:32 and the landing of 2026-12-25 08:10 |
| `--fast`, 7 and 8 surfaces | 102 and 152 s (2,811 and 2,910 captures) | the reports of the runs `20261220-182629` and `20261220-005436` |
| `--fast`, one surface | 3 to 41 s | the "In all" lines of kept fast reports |
| `--presses` | 25 s with no kept pass, 1 to 5 s with them | check's own lines, 8 cold runs on 2026-12-23 |
| `--stamped` | 0 to 1 s | check's own lines |
| Nightly gallery | 14 min 8 s (3,366 captures) | the nightly log, 2026-12-24 |
| Landing | 298 s, and 270 to 360 s over the last 7 that ran the check | the stage times in the task records, 2026-12-23 to 2026-12-25 |
| One usual round | about 100 s of runs (derived, see below) | the output of the sessions' own commands since 2026-12-19 |

## The short answer

- **The full gallery is a queue of page loads.** Its pictures are a small part, and about 4 of its 21 minutes are one fixed 500 ms wait per page.
- **The whole check holds two waits of 60 s that do no work,** in the practice-bb and npm-ready tests: 120 of 301 s.
- **The checks run their suites one after the other,** so every suite's seconds add up.
- **leak-check runs outside the seconds that check prints.** Visor's quick check reads 70 s, but the hand-over's command also ran leak-check twice after it. A landing runs it three times: 70 of 298 s.
- **The shell suites start many processes.** The name-check suite, 3 to 6 s long at a load of about 9, starts 1,433 processes (timed, the same count on each run).

## Full gallery: 21 minutes

It is a queue of pages, each of which mostly waits. The pace is flat at 200 to 290 pictures a minute in every wave.

| Part | Seconds | Kind |
|---|---|---|
| Start, with the seeded template ready | 11 | setup |
| Wide wave: 1,782 pictures | 386 | pages |
| Phone wave: 2,127 pictures | 462 | pages |
| Middle wave: 1,338 pictures | 357 | pages |
| Slow reads, then first presses alone | 62 | mostly fixed waits |

- **A cold template adds about 105 s.** The first picture came at 115 s and 117 s in two runs that built it.
- **Each page loads anew.** Four lanes share 669 pages at each width, and each page is one full load of bb.
- **A page takes about 2.1 to 2.7 s, and the pictures are the small part.** From one page's last picture to the next page's first takes a median 2.0 to 2.2 s. The second picture takes 0.12 to 0.15 s, and the sideways one 0.40 s.
- **500 ms of each page is a fixed wait.** `QUIET_MS` in `ui-gallery/gallery.mjs` holds each page until no read landed for that long. Over 2,007 pages that is about 1,000 of the 4,900 lane-seconds, or about 4 of the 21 minutes.
- **Other fixed waits:** 2 s for each slow read, 300 and 450 ms for each measured press, and 8 s for the reads held in their loading state.
- **bb's log is a repeat.** The run wrote 91,762 log lines (28 MB). 87,294 of them, 95%, say that a host is not connected: about 694 times for each of 126 seeded threads.

## `--fast`

- Its build and its fixture server take 0.7 to 1.1 s.
- The surfaces run one after the other. In the 102 s run, the task page took 27 s, the intent 16 s, the build 14 s, the landing 10 s and the first presses 10 s.
- It draws 27 to 43 pictures a second on its larger surfaces, against 4 in the full gallery.

## Visor's quick check: 70 seconds

The suites run one after the other, and their seconds add up to the total.

| Suite | Seconds |
|---|---|
| check tests | 35 |
| gallery node tests | 14 |
| ui-gallery tests | 10 |
| plugin tests, two waves | 5 |
| the plugin's name | 2 |
| types, settings, two-press controls | 1 each |

- **The check tests** run the whole script about 30 times, and each run reads the change path by path with three git commands (Checks).
- **The gallery node tests** hold a server for 5 s of real time in two tests, one after the other (Checks).
- **leak-check is not in the 70 s.** The plugin's command runs it twice after `bin/check`: 3.3 s and 55.8 s when Checks timed it.

The longest suite alone is 35 s: side by side, the check cannot go under it until that suite is faster.

## Visor's whole check: 301 seconds

| Suite | Seconds | Where they go |
|---|---|---|
| practice-bb tests | 74 | 60 of them wait for a stand-in bb that crashed (below) |
| npm-ready tests | 60 | one leftover `sleep 60` (below) |
| visor plugin | 45 | types, lint and every test file |
| gate-real-systems tests | 40 | hundreds of cases, each starts the hook, which starts jq, perl and python (Checks) |
| heavy-suite tests | 32 | real waiting: fixed sleeps, and 6.5 s to stop a process that ignores the signal (Checks) |
| gallery node tests | 15 | node tests |
| ui-gallery tests | 8 | script runs against stubs |
| gate-read-only tests | 6 | not traced |
| the rest | about 20 | 20 suites of 0 to 3 s |

That run had no check tests (35 s now) and no two-press controls (25 s cold), which run only when a change touches their files.

**The npm-ready minute is no work at all.** Its test starts `sh -c 'sleep 60; :'` to stand for a server, then kills the shell. The `sleep` lives on and holds the output open, and `bin/check` reads that output until it closes. Without the leftover the test takes 0.5 s (Checks).

**The practice-bb minute is a crash nobody sees.** One start runs on an empty data folder. The stand-in bb fails on it, and `practice-bb start` looks every 2 s, 30 times, before it gives up. Checks traced it: 60.7 of 74.4 s, and 2.9 s for the whole test without it. The suite took 9 s until 2026-12-19 19:14, and 74 s from 22:48 that day.

## Dotfiles' check: 22 seconds

One after the other: land-on-main tests 9 s, the private hook's tests 3, sync-repos 3, leak-check tests 2, and policy, tailnet, team-plugins and apply-visor 1 each. The 38 syntax checks read 0 s each. It keeps no pass, so every run does all of it again.

## A landing: about 298 seconds

From the landing of 2026-12-25 08:10:

| Stage | Seconds |
|---|---|
| Fetch main | 1 |
| Rebase | 0 |
| Check: `bin/check` | 226 |
| Check: `leak-check` twice (the files, then the branch) | 39 |
| Push, with the pre-push `leak-check --history` | 31 |

- **leak-check starts one git process per old file version** (Checks), so it grows with the history. The pair went from 18 s to 39 s between 2026-12-23 and 2026-12-25, and the push from 12 s to 31 s. The history starts on 2026-12-20.
- **A landing seldom skips its check.** It skips one only when the same command passed on the same commit. The hand-over runs the quick check, so only a swarm's lead gets the skip (Checks).
- A suite that passed at the hand-over on the same files does not run again: that is why this landing's check took 226 s and not 301.

## Waits for the heavy slot

`bin/heavy-suite` records only the runs that waited. Before this swarm began its trials, the record held 7 waits from 2026-12-19 to 2026-12-25, 11 to 85 s each, 261 s in all. A waiter looks every 2 s. While this page was written, the parts of this swarm queued their trials at the same time and waited minutes, which says nothing of a normal day.

## One usual round

No record marks a round. A round is taken here as one fast draw of the touched surfaces and one check in the session:

- `--fast` in a session: a median of 37 s over 93 runs, and 145 s or less in 9 of 10.
- `bin/check` in a session: a median of 64 s over 195 outputs, and 242 s or less in 9 of 10. This count mixes visor and the dotfiles.

Together that is about 100 s, when both draw and check run once and wait for no slot.

## What the records lack

- **One usual round** as a unit: only its commands are recorded, and the figure above is derived.
- **`--fast` on every surface.** The largest runs kept, from 2026-12-20, drew 7 and 8 surfaces. Neither drew overview, reviews, messages or decisions.
- **A nightly since the full gallery grew to 5,246 captures.** Its next run will be nearer 21 min than 14.
- **Processor time and process counts of any past run.** So the split between work and waiting rests on fixed waits read in the code and on traces, and only the name-check suite has a count. The script gives both for each after time.
- **How long each run held the heavy slot,** and any run that did not wait.
- **The seconds of each step inside a page of the full gallery.** The split above comes from the times of the picture files.

## Time a loop again

```
docs/research/fast-checks/measure quick          # or whole, dotfiles, gallery, fast, presses, stamped, nightly
docs/research/fast-checks/measure run <command>  # any one suite
```

- It times one named loop at a time, and prints wall time, the wait for a slot, processor time, how many cores were busy, and the processes started.
- It sets the record of kept passes aside for the run and puts it back, so a loop is never timed on a pass it kept. `MEASURE_KEEP_PASSES=1` times a rerun instead.
- `quick` depends on the change it runs on. The 70 s came from a change that reached the check, the gallery and the plugin: compare it only with a change that reaches the same suites.
- The 70 s counts the two-press controls at 1 s, on passes kept from an earlier run. `quick` runs them cold, at about 25 s. So take that line off both totals before you compare: 69 s is the before.
- `whole` runs the check as a landing does, and clears `CLAUDECODE`, which would make it the quick one. Run it only for the final table, and compare it suite by suite, as the change decides some of them.
- The checks' loops leave leak-check out, as the before times do. Time it with `measure run`.
- A landing pushes main, so the script refuses it. Read its stages in the task's record.
- The process count is exact on commands whose count is known: 5, 20 and 300 processes each read right, twice. macOS holds its last report back, so the script makes one fork of its own under a second tag to get it. Without that fork, 5 and 300 both read 1. When the last report never comes, the script prints "not counted" and fails. Chrome starts under the script too: one blank page was drawn, never a whole gallery. A command that starts its own `sandbox-exec`, such as `swift test`, fails under it. The loop runs in a sandbox that allows everything, and macOS reports each fork under a tag of that run.
- On the same suite the script read 4.3 and 6.2 s, and `/usr/bin/time` 4.8 and 5.0 s, at a load of about 9. Processor time read 3.4 and 4.4 s against 3.7 and 3.8 s. So compare runs made at a like load: the script prints it.
- A suite can take longer when its output is captured, as npm-ready shows. To time one as check runs it, use `measure run bash -c 'out=$(<command> 2>&1)'`.
