# How to make the checks themselves faster

Asked: which changes make the checks of visor (`bin/check`) and of the dotfiles (`~/.config/bin/check`) faster, each tried on a small case, with its saving, its risk and its files.
Read and tried on 25 December 2026, on the Mac with 12 cores. Every trial went through `bin/heavy-suite`, on a throwaway copy, but three leak checks that only read the real worktree. Nothing in visor or in the dotfiles changed.

## The answer

Three faults cost the most, and each has a small fix: a leak check that starts one git process per old file (about 40 s at the latest landing, after every check), and two tests that wait 60 s for nothing. Four more changes also remove work or waiting. Only two, 4 and 7, spread the same work over more cores, so they come last.

| # | Change | Before | After | What was timed |
|---|---|---|---|---|
| 1 | The leak check remembers the file versions it read clean | 55.8 s | 0.2 s | `leak-check --branch` on visor, whole |
| 2 | The `practice-bb` test's stand-in bb starts on an empty folder | 74.4 s | 2.9 s | the test, whole |
| 3 | The `npm-ready` test leaves no process that holds its output | 60.4 s | 0.5 s | the test, whole |
| 4 | Suites run side by side, six at once | 61.3 s | 16.6 s | 10 of visor's suites |
| 4 | The same in the dotfiles | 49.9 s | 16.0 s | 15 suites |
| 5 | The dotfiles' check keeps its passes | 13 s | 0 s | a second run on the same files, change 4 included (today a second run takes 22 s) |
| 6 | `bin/check` reads the change once | 65.8 s | 18.1 s | `check.test.sh`, whole |
| 7 | The cases of a slow test run side by side: `gate-real-systems` | 15.7 s | 3.8 s | its first 200 lines, 223 cases |
| 7 | `check.test.sh` | 39.3 s | 9.6 s | its first 11 cases |
| 7 | `land-on-main` | 22.3 s | 4.3 s | the test, whole |
| 7 | the held-server tests of the gallery | 14.6 s | 8.1 s | the gallery's node tests, whole |
| 8 | Worktrees share their passes | 31 s | 2 s | the same edit in a second worktree, 6 suites, change 6 included |

Each After passed the same checks as its Before. The load was 4 to 16 during the trials, because other parts worked on the same Mac. So a time can be off by half, and the order of the gains is the finding. Rows 4 to 8 timed Before and After in one run, except `land-on-main`, whose After ran 5 minutes later. Rows 1, 2 and 3 ran minutes apart, with gaps far larger than the noise.

## What each change costs in cores

Processor time is what `time` printed in the trials above, user and system together. An idea that removes work ranks above one that spreads it.

| # | Change | Processor time, before and after | Cores kept busy after | Kind |
|---|---|---|---|---|
| 1 | Leak check remembers | 49.2 s, then 0.2 s | 1, for a moment | removes work |
| 6 | The change read once | 49.9 s, then 14.2 s | under 1 | removes work |
| 5 | The dotfiles keep their passes | not measured: no suite runs the second time | none | removes work |
| 8 | Worktrees share passes | not measured: the shared suites do not run | none | removes work |
| 2 | `practice-bb` | before not measured, but 60 s of it is waiting; then 1.0 s | under 1 | removes waiting |
| 3 | `npm-ready` | 0.2 s both ways | under 1 | removes waiting |
| 7 | gallery's held-server tests | not measured: both only wait on timers | under 1 | overlaps two waits |
| 7 | `land-on-main` | 14.0 s, then 15.1 s | 3.5 | spreads work |
| 7 | `gate-real-systems` | 14.4 s, then 17.2 s | 4.6 | spreads work |
| 7 | `check.test.sh` | 24.6 s, then 22.1 s | 2.3 | spreads work |
| 4 | Suites side by side | not measured: 3.6 suites ran at once on average in visor, 3.5 in the dotfiles | at most 6 suites, each often on more than one process | spreads work |

**Build order:** 2 and 3, then 1, 6 and 5. Then 8, once its gaps are closed. Then the gallery part of 7, the rest of 7, and 4. The file that the line of `practice-bb` misses is worth adding now, with 2.

## Where the time goes today

From 134 check outputs that bb kept in the last 10 days, read and not run again:

| Loop | Total | The suites that cost the most |
|---|---|---|
| visor's quick check | 70 s | `check` tests 35, gallery node tests 14, `ui-gallery` tests 10, plugin tests 5 |
| visor's whole check, on 20 December | 301 s | `practice-bb` 74, `npm-ready` 60, plugin 45, `gate-real-systems` 40, `heavy-suite` 32, gallery node tests 15, `ui-gallery` 8 |
| the dotfiles' check | 22 s | `land-on-main` 9, the work repo's hook test 3, `sync-repos` 3, `leak-check` 2 |

The runs: the 301 s one is of task `thr_gghghpmhri` (20 December, 22:32), and thread `thr_yq5rfv54ak` holds a second one of 300 s (20 December) and the 70 s and 22 s ones (25 December, 00:09). Since 24 December a landing leaves out the suites the hand-over passed, so its whole check is shorter: 252, 198 and 226 s at the last three.

Two costs do not show in these totals:

- **The leak check runs after `bin/check`, outside its "check took" line.** Visor's `check`, `quickCheck` and `land` commands (`~/.config/bb-layer/profile.json`) each run `leak-check .` and `leak-check --branch .`. In the times bb kept of real landings, the two took 17 to 20 s on 23 December, 22 to 37 s on the 24th and 40 s on the 25th: it grows with the history. My trial took 3.3 and 55.8 s, beside four traced tests. So visor's 70 s quick check really takes about 110 s.
- **A task reads the history three times:** at the hand-over, in the landing's check and at the push. The push starts `leak-check --history` (the layer's `pre-push`), which reads nearly the same objects: 5,912 against 5,857.

## The changes

### 1. The leak check remembers what it read

- **Why it is slow.** For the history it starts one `git cat-file` per old file version and one `git log` per commit. Then it matches every word on every line of every version again, although a version never changes.
- **The change.** One `git cat-file --batch` and one `git log` write everything out. A file in the shared git folder lists the versions a clean run read, under a hash of the script, the words and the allowed names. The next run reads only the versions the list lacks.
- **Trial.** 55.8 s today. 24.2 s with one git process alone. 23.1 s for the first run that writes the list, then 0.2 s. A new commit that held a listed word was still found.
- **Risk.** Security: a wrong list hides a leak. The list is written only after a clean run, and a changed word, allowed name or script starts a new one. Paths and commit messages are still read whole each time. `leak-check.test.sh` needs a case for a word added after a clean run. Not tried: that case, and two runs that write the list at once.
- **Files.** `~/.config/bb-layer/bin/leak-check`, `leak-check.test.sh`. `--history` gains the same, as it is the same code. `leak-check .` (3.3 s) could use the same list: not tried.

### 2. The `practice-bb` test proves what it says

- **Why it is slow.** 60.7 of its 74.4 s are one start. "A fresh instance" has an empty data folder, the stand-in bb fails on the missing tables, and `practice-bb start` waits its full 60 s for an answer.
- **It is also a false pass.** The second half of that check, `&& [ -e .../at-launch ]`, stands outside the `check` function, so its failure is never counted.
- **The change.** The stand-in bb accepts a folder with no records, and both conditions go inside the check. `practice-bb start` looks for an answer every 0.2 s, not every 2 s.
- **Trial.** 74.4 s, then 2.9 s, with all 18 checks passed, the repaired one included. The 74.4 s was traced, and past output says 74 s without a trace.
- **Risk.** Low. The shorter interval also changes the real script: a start asks up to 10 times as often, within the same 60 s.
- **Files.** `bin/practice-bb.test.sh`, `bin/practice-bb`.

### 3. The `npm-ready` test ends when it is done

- **Why it is slow.** It starts `sh -c 'sleep 60; :'` and stops the `sh`. The `sleep` lives on and holds the output open, and `bin/check` reads that output until it closes.
- **The change.** The `sleep` writes to `/dev/null`.
- **Trial.** Its output captured as `bin/check` does: 60.4 s, then 0.5 s, 8 checks passed.
- **Risk.** None found. The `sleep` still lives up to 60 s, holding nothing.
- **Files.** `bin/npm-ready.test.sh`.

### 4. Suites run side by side

- **The change.** `bin/check` queues the suites that are due and runs six at once. Each suite already works in a temporary folder with a home of its own.
- **Trial.** 10 visor suites: 61.3 s, then 16.6 s. The second run already held the gallery fix of change 7, which made one suite 6.5 s shorter. The dotfiles' 15 suites: 49.9 s, then 16.0 s. All passed both times. The slowest suite sets the total: `ui-gallery` in visor, `land-on-main` in the dotfiles. Change 7 shortens `land-on-main`, not `ui-gallery`. Once `heavy-suite` (32 s) joins the group, it sets visor's.
- **A check in this shape.** A trial `check` for the dotfiles, with six at once and change 5 inside, took 13 s against the fixed 22 s.
- **Risk.** Medium.
  - A failure showed only once the longest running suite had ended, 13 s later. The runner must stop the others at the first failure.
  - Not tried side by side: the plugin's tests (45 s, they already use many cores), the gallery's presses, and the `heavy-suite`, `practice-bb` and `gate-real-systems` tests. Keep the plugin's tests and the presses out of the group until a trial.
  - Suites print in the order they end. `check.test.sh` expects a fixed order, so the runner must print in the queue's order.
  - More work at once slows the other sessions: see *What bounds the load*. The count is one named constant.
- **Files.** `bin/check`, `bin/check.test.sh`, `~/.config/bin/check`, `~/.config/bin/check.test.sh`.

### 5. The dotfiles' check keeps its passes

- **Why it is slow.** It keeps no record. A landing or a second hand-over runs every suite again.
- **The change.** It uses visor's `bin/passes.mjs` and `bin/worktree-files`, and the syntax of all scripts becomes one suite.
- **Trial.** On the trial check: 13 s, then 0 s on the same files. Only the check of old names ran again.
- **Risk.** Low. The trial used one state for the whole repo, so any edit runs everything again. Naming the files each suite reaches, as visor does, gives more and can miss a file. A test that reads something outside the repo must stay outside the record.
- **Files.** `~/.config/bin/check` and its test. It must find visor's two scripts through `BB_CORE`, as it finds `settings-check`, never through a copy.

### 6. `bin/check` reads the change once

- **Why it is slow.** `changed` starts `git merge-base`, `git diff` and `git ls-files` for each path it is asked about. With nothing to run, these took 1.0 of the script's 1.1 s. `check.test.sh` runs the script about 30 times.
- **The change.** The script lists the changed files once, and `changed` looks the path up in that list.
- **Trial.** 65.8 s, then 18.1 s, one after the other at a load of 9 to 11. Past output says 35 s for the same test at a lower load. All 31 checks passed both ways.
- **Risk.** Low. A rename must count for its old and its new path (`--no-renames`), and a failed `git diff` must fail the check.
- **Files.** `bin/check`. `~/.config/bin/check` holds the same function.

### 7. The cases of a slow test run side by side

| Test | Why it is slow | Trial |
|---|---|---|
| `gate-real-systems` | hundreds of cases, each starts the hook, which starts jq, perl and python: about 0.05 s a case | six at once: 15.7 s, then 3.8 s, same output |
| `check.test.sh` | each case runs the whole script, about 30 times in all | its first 11 cases, 7 of them each in a copy of the repo: 39.3 s, then 9.6 s, same cases in another order. Without change 6: the two savings do not add up |
| `land-on-main` | 22 cases, each builds its own git repos, with no single slow spot | six at once: 22.3 s, then 4.3 s, same output. The first try failed 2 cases, as the split had dropped a helper function: the 4.3 s is the repaired one |
| gallery node tests | two tests hold a server for 5 s of real time, one after the other | both at once: 14.6 s, then 8.1 s, 16 passed |

- **Risk.** Medium for `gate-real-systems`: some later cases change a shared file first (`touch "$stub/down"`), so the group must end before each such change. The trial stops before those cases. In `check.test.sh` only the first part splits: from "a run stops at the suite that fails" on, each case builds on the record the last one left. After change 6 the split may not be worth its code. Low for the other two.
- **Files.** The four tests: `claude/guards/hooks/test/gate-real-systems.test.sh`, `bin/check.test.sh`, `~/.config/bb-layer/bin/land-on-main.test.sh`, `ui-gallery/stall.test.mjs`.

### 8. Worktrees share their passes

- **Why.** The record lies in each worktree's own git folder. A new worktree, a swarm's lead or a second task runs every suite again on files another worktree already passed.
- **The change.** A second file in the shared git folder takes each pass, never a failure. A suite with no pass of its own looks there for its exact state, not for the last line, as two worktrees hold different files. Its line names the run it comes from.
- **Trial.** A trial `bin/check`, five files edited the same way in two worktrees. The first took 31 s, the second 2 s. An edit of its own ran the two suites it reaches again. A failing test failed in both worktrees and was never taken from the other.
- **Which passes must not be shared.** Each of the 22 shell and `bb-app` suites ran on only the files its line in `bin/check` names, with an empty home. 20 passed. The rest, and what the code shows:

| Suite | What it reads that its hash lacks | What to do |
|---|---|---|
| `gate-read-only` | the user's home: 3 cases failed with an empty one (`~/.config`, `~/.claude/papercuts.md`) | keep its pass local, or give the test a home of its own |
| `practice-bb` | `bin/npm-ready`, which its line does not name | **a gap today**: an edit of `bin/npm-ready` does not run it again. Name the file (`tests_of practice-bb bin/npm-ready`), then share |
| gallery node tests | the installed Chrome, which `ui-gallery/states.test.mjs` starts | keep its pass local, or put Chrome's version in the state |
| types, lint | `node_modules`, which git ignores: the lock file stands for it, and `bin/npm-ready` holds the two together | share |
| every shell suite | the versions of git, jq, python3, perl, sqlite3 and zsh: the state holds only those of node, bun and bash | add the versions of git, jq and python3 and the macOS build to the state, then share |
| show-tell's tests at its pin | the Swift tools of this Mac, and a fresh clone from GitHub | keep its pass local: it runs only when the pin moves |
| the plugin's tests | not tried here. `test/icons.test.ts` reads the installed bb, whose version is in its state. 29 test files name the clock | keep local until the Plugin tests page has read them |

  `the plugin's name`, the settings profile, the presses and the gallery's stamp keep no pass in `bin/check`, or their own, so nothing changes for them. `heavy-suite` and `practice-bb` depend on real time and free ports, which decide whether a run ends in time, never what a pass says.
- **Risk.** Medium. A gap in a suite's line today hides a fault in one worktree. Shared, it hides it in all. So first close the gaps above. `check --all` and a damaged record must also ignore the shared file: in the trial 6 cases of `check.test.sh` failed for lack of this. An empty home shows a read that changes the result, not one that does not.
- **Files.** `bin/check`, `bin/passes.mjs`, `bin/check.test.sh`.

## What bounds the load

Today nothing does: a landing's `bin/check` takes no slot of `bin/heavy-suite`, and a quick check takes none either.

- **Slots.** This page recommends no change to how `bin/heavy-suite` gives its slots. Task `thr_88nrihi4yz` gives each swarm a set of its own, so a heavy run of another swarm can then run beside these checks.
- **Trial.** Three checks at once, 8 light suites of visor twice and 12 of the dotfiles once, all passed in each run:

| Limit | All three ended in | Processes that ran at once, on average, waiters included |
|---|---|---|
| six for each check, 18 in all | 13.9 s and 16.6 s (two runs) | 22 and 26 |
| one limit of 12 for the whole machine | 17.7 s | 27 |
| one limit of 6 for the whole machine | 25.4 s and 30.5 s (two ways to wait) | 21 and 24 |

- **So: six for each check, and no limit for the machine yet.** No suite failed at 18 at once. A limit of 12 changed the end by less than the two unlimited runs differ. A limit of 6 ended 9 to 14 s later. The counts of processes hold the trial's own waiters, so they do not show whether a limit lowers the load.
- **What a limit of 6 did buy:** each suite itself ran about 23% faster. That matters if a test starts to fail on its time limit. That failure is the evidence to build a limit on.
- **Never the `heavy` slot for light suites.** On the day of the trials one gallery held it for over 3 minutes with up to 10 runs behind it. A landing would have waited there for a 15 s group.
- **What needs a bound is the plugin's tests** (11 processes) when two landings meet. Landings of one repo already take turns, so two repos must land at once. Not tried here. After that task: if it shows a failure, put that suite alone in a slot, not the whole check.

## Looked at, and not worth building

- **Incremental types and lint.** `bun check` took 0.2 s on 827 files, `oxlint` 0.3 s and the magic-numbers gate 0.4 s. A kept state saves nothing.
- **Faster hashing.** `bin/worktree-files` lists and hashes visor's 887 files in 0.11 s, and the states of the suites cost under 0.1 s in the small repo of `check.test.sh`.
- **More heavy slots.** From 19 December until these trials began, `heavy-suite.waits` holds 7 waits, 261 s in all. Today's trials of several parts made the queue long, which says nothing about a normal day. A waiter looks every 2 s, so a shorter look saves about 1 s a wait: an idea for after that task, too small to propose.
- **The `heavy-suite` test, 32 s.** Its time is real waiting: 6.5 s to stop a process that ignores the stop signal, and fixed sleeps of 3 s that prove one run waits for another. Shorter sleeps would weaken the proof. It fits in the side-by-side group, once tried there.
- **The `ui-gallery` test, 10 s.** It is about 20 short runs of the script, none slow alone. No split was tried.

## What a landing repeats

- **The suites: little.** The quick check at the hand-over and the whole check at the landing share one record, so a suite that passed on the same files does not run again. A rebase that changes a file a suite reaches runs that suite again, which is right.
- **The skip of the whole check reaches few tasks.** The landing skips its check when the same command passed on the same commit (`BB_CHECKED_HEAD`). A normal task ran `quickCheck`, a different command, so only a swarm's lead gets the skip. This stays right: the quick check leaves suites out.
- **The leak check: all of it, in the check and at the push.** Change 1 removes this cost.
- **A batch: a check for each worktree.** `land-on-main` checks and pushes each worktree of `BB_LAND_WORKTREES` in turn, each with its own record. Change 8 lets the later ones take the passes of the first, for each suite whose files are the same.

## Every time, and where it comes from

For the Time profile page. **Record** is the whole seconds that `bin/check` printed in the runs named above. **Trial** is my own run on 25 December between 10:11 and 10:25, one at a time unless marked, at a load of 5 to 14. "Traced" means with `bash -x`, beside three other tests.

| Suite | Record | Trial |
|---|---|---|
| `practice-bb` | 74 (8 to 9 in older runs) | 74.4 traced |
| `npm-ready` | 60 | 60.4 |
| `gate-real-systems` | 40 | 44, beside 4 others |
| `check.test.sh` | 35 | 65.8 |
| `heavy-suite` | 32 | 33.4 traced |
| the plugin's tests | 45 whole, 2 and 3 in the quick run | not run: the Plugin tests page |
| gallery node tests | 14 to 15 | 14.6 |
| `ui-gallery` | 8 to 10 | 16.0 |
| `gate-read-only` | 6 | 5.5 |
| `install` | 3 to 4 | 6.0 |
| `gate-rules` | 2 to 3 | 3.8 |
| `worktree-install` | 2 to 3 | 2.6 |
| `ui-gallery-nightly` | 2 to 3 | 2.6 |
| `move-plugin-id` | 2 | 4.7 |
| `name-check` | 2 | 4.1 |
| `gate-typed-asks` | 1 to 2 | 1.3 |
| the plugin's name | 1 to 2 | 2, inside a check |
| `setup-bb` | 1 | 4, beside 4 others |
| `gate-sleep-waits`, `bb-app` | 0 to 1 | 1 each, beside 4 others |
| `allow-claude-config`, `gate-chief-status`, `papercut` | 0 | 1 each, beside 4 others |
| `plugins-check`, `settings-check` | 0 | 0 each, beside 4 others |
| the two-press controls | 1 in the quick run | not run: the Gallery page |
| script syntax | 0 to 1 | 0, inside a check |
| the settings profile, the gallery's stamp | 0 to 1 | not run |
| show-tell's tests at its pin | in none of these runs: about 60, by the header of `bin/check` | not run |
| types (`bun check`) | 1, with `npm-ready` | 0.2 |
| lint (`oxlint`, magic numbers) | 0 to 1 | 0.3 and 0.4 |
| `leak-check .` | about 40 with the next one, at the landing of 25 December | 3.3 |
| `leak-check --branch .` | as above | 55.8, beside four traced tests |

| Suite of the dotfiles | Record | Trial |
|---|---|---|
| `check.test.sh` | not in the 22 s run, as it runs only when `bin/check` changes | 17.9 |
| `land-on-main` | 9 | 15.3 and 22.3 |
| `sync-repos` | 3 | 3.5 |
| the work repo's hook test | 3 | 3.3 |
| `leak-check` tests | 2 | 2.4 |
| `team-plugins` | 1 | 2.4 |
| `policy` | 1 | 1.5 |
| `drop-old-setup` | 0 | 0.9 |
| `move-core` | 0 | 0.7 |
| `owner-rules`, `tailnet` | 0 and 1 | 0.5 each |
| the nightly end-to-end script, the `bin` node tests, `apply-visor`, foreground budget | 0, 0, 1, 0 | 0.4, 0.3, 0.2, 0.1 |
| script syntax, old names | 0 to 1 | 1 each, inside a check |
| the settings profile | not in the 22 s run, as it runs only when the profile changes | not run |

## What to expect

An estimate, not a run: with changes 1 to 7, visor's quick check goes from about 110 s, its leak check included, to about 20 s. A landing's check goes from about 265 s to about 60 s, as the plugin's tests alone take 45 s. The dotfiles' check goes from 22 s to under 10 s.
