# How the plugin's tests get faster

**Two test files took about 40 s each, and they waited, they did not compute.** They set the length of the whole run: 45.3 to 47.0 s before the build, and 30.8 to 33.1 s after it (the lower one with Node's compiled code already on disk).

**Ideas 1, 2 and 3 are built.** `landstages.test.ts` went from 40.1 to 6.3 s, `land.test.ts` from 38.2 to 14.7 s, `landing.test.ts` from 24.5 to 12.2 s, and the choice of the tests from 3.1 to 0.4 s. This page keeps the trials, and the times before the build, as they were read.

The ideas are in the order they were ranked. One that takes work or waiting away comes before one that spreads the same work over more cores. "Cores" is processor time divided by run time.

| # | Idea | Run time, without and with it | Processor time and cores | Risk | Files |
|---|---|---|---|---|---|
| 1 | Shorten two 5-second waits, in the tests alone | `landstages.test.ts`: 40.1 s, then 6.7 s. `land.test.ts`: 37.2 s, then 15.9 s | Same work: 46.9 s, then 46.8 s over 8 files. Each file keeps under one core busy | Low | `bb-plugin-visor/test/support/task-on-main.ts`, `bb-plugin-visor/test/land.test.ts` |
| 2 | Read each file once in `select.mjs` | Before the first test: 3.1 s, then 0.5 s, in each wave of a whole run | One core, for 2.6 s less | Low | `bb-plugin-visor/test/support/select.mjs`, `bin/imports.mjs` |
| 3 | Keep Node's compiled code on disk | 61 small files: 3.1 and 4.0 s, then 2.5 and 3.0 s. This is inside the noise | A third less work: 18.6 and 20.0 s, then 12.6 and 13.4 s | Low | `bb-plugin-visor/test/support/select.mjs` |
| 4 | Ask git once in `repoRoot`, not three times | `landing.test.ts`: 20.7 s, then 20.8 s. No saving | A little less work: 11.9 s, then 10.6 s, and about 1,300 fewer processes | Low | `bb-plugin-visor/host/repos.ts` |
| 5 | Split the three longest files | Four files: 24.0 s, then 10.1 s, on top of idea 1 | More cores, no less work: 39.3 s on 1.6 cores, then 43.3 s on 4.3 cores | Low, but costly on a shared Mac | `bb-plugin-visor/test/landing.test.ts`, `land.test.ts`, `tickets.test.ts` |

No idea runs fewer tests. Idea 5 is last because it only spreads work.

## Where the time went before the build

Each test file has its own process, and the tests inside one file run one after the other. So more cores do not shorten a long file.

**Past whole runs**, read from the sessions' transcripts (Node's own `duration_ms`), each with no failed test:

| Session | Tests | Time |
|---|---|---|
| `4ce50dd2`, 2026-12-24 | 1,861 | 45.3 s |
| `0f76d806`, 2026-12-24 | 1,885 | 45.6 s |
| `1cf141fd`, 2026-12-24 | 1,886 | 46.5 s |
| `31127e33`, 2026-12-25 | 1,806 | 47.0 s |

**The slow files**, from one run of 12 files side by side in this task's session on 2026-12-25 (`node` on each file, with `/usr/bin/time`). That run took 40.2 s and kept 1.2 cores busy:

| File in `bb-plugin-visor/test/` | Run time | Processor time | Why it is slow |
|---|---|---|---|
| `landstages.test.ts` | 40.1 s | 5.4 s | 6 of its 9 tests sit out one or two 5 s waits |
| `land.test.ts` | 37.2 s | 9.1 s | 4 of its 41 tests sit out one or two 5 s looks |
| `landing.test.ts` | 22.5 s | 14.0 s | 37 tests on real repos, 3,153 git calls |
| `tickets.test.ts` | 10.3 s | 6.2 s | 54 tests, none over 1 s. About 2 s at the end are not traced |
| `checkjob.test.ts` | 7.1 s | 2.0 s | Real checks, with real timeouts of about 1 s |
| `ahead.test.ts` | 5.7 s | 3.2 s | One test sleeps 2 s to show that nothing closes |
| `mainhealth.test.ts` | 4.6 s | 2.6 s | Real checks on real repos |
| `icons.test.ts` | 2.4 s | 4.6 s | It builds the plugin's TypeScript program |
| `chief.test.ts` | 2.0 s | 0.8 s | 104 tests, no long wait |
| `slack.test.ts` | 1.7 s | 0.9 s | No long wait |
| `turns.test.ts` | 0.8 s | 0.7 s | No long wait |
| `landnow.test.ts` | 0.3 s | 0.3 s | No long wait |

## 1. Shorten two 5-second waits

- **The landing's wait.** The plugin asks the host for news of a landing with `LAND_WAIT_MS` (5 s, `bb-plugin-visor/domains/landing/index.ts`). The host answers at the landing's end or after that time, so a test that wants a middle stage sits out the 5 s. The tests' fake host, `taskOnMain`, can pass a shorter wait on. The trial passed 100 ms.
- **The look at a left command.** `untilNoLeftCommand` in `bb-plugin-visor/host/landing.ts` sleeps `LEFT_COMMAND_LOOK_MS` (5 s) between two looks. In the trial `land.test.ts` replaced `setTimeout`, so that a 5 s timer ends after 100 ms. The four slow tests then took 4.7 s together, against 26.3 s. Production code stayed as it is.

**Do not shorten the second wait in production by asking `processAlive` often.** A first trial did, every 100 ms, and the 15.9 s in the table comes from it. But `processAlive` (`bb-plugin-visor/host/run.ts`) sends SIGCONT to the process group first. `signalWithoutGit` freezes that group while it looks for a running git, so a frequent look could wake it in the middle of that check. This comes from reading the code. It was not made to happen.

**The tests still catch their faults.** Each fault was put in once, with the shorter waits in. `HANG_MS`, the tests' limit for a hang, was cut to 8 s for these runs, so that a failing test ends soon.

| Fault | Tests that failed |
|---|---|
| The plugin records no progress | 6 of 9 in `landstages.test.ts` |
| A landing does not wait for a left command | the 4 slow tests of `land.test.ts` |
| A left command past its timeout is not stopped | the 1 test of `land.test.ts` that is about it |

**Risk.** The replaced `setTimeout` finds its timer by its length, 5 s. If the constant changes, the tests turn slow again, not wrong.

## 2. Read each file once in `select.mjs`

For each of the 175 test files, `select.mjs` reads all the files it reaches from disk again (1.4 s), then holds every file of the repo against the test (1.5 s). `bin/check` starts it once for each wave, so a check with two waves pays twice.

The trial kept each file's imports, named paths and process check in memory, and looked paths up in a set. Three runs took 3.8, 3.1 and 3.1 s without it, and 0.55, 0.49 and 0.46 s with it. They ran outside the heavy slot, on a shared Mac. The modes `all`, `fast` and `changed` picked the same tests, and each test reached the same files (28,667 pairs, equal hashes).

**Risk.** The times are for `all`. In `changed`, the second part covers the picked tests alone, so it saves less. `ui-gallery/scenes.mjs` also uses `bin/imports.mjs`: the memory must last one run, or a long-lived process misses an edit.

## 3. Keep Node's compiled code on disk

`NODE_COMPILE_CACHE` names a folder where Node keeps compiled code, with the types already taken out. Medians of 7 starts:

| A test file that loads | Without | With a filled cache |
|---|---|---|
| nothing | 0.03 s | 0.02 s |
| `model/index.ts` | 0.10 s | 0.07 s |
| `host.ts` | 0.11 s | 0.08 s |
| `server.ts` | 0.20 s | 0.12 s |

Taking the types out is a small part of it: 38 ms for all 185 files that `server.ts` reaches, 12 ms for `host.ts`.

**Risk.** Each time here is with a cache that an earlier run filled. A first run was not timed, and a new worktree starts with an empty cache if the folder is its own. The folder also grows with each edit, so it needs a clean-up.

## 4. Ask git once in `repoRoot`

`repoRoot` asks git for the root, the shared git folder and the branch in three processes. They are about 2,000 of the 3,153 git calls of `landing.test.ts`. One `git rev-parse` answers all three. The trial ran once each way, so the small drop in processor time is not proven.

**Risk.** The answers come as three lines, so a path that holds a line break would be read wrong.

## 5. Split the longest files

After idea 1, `landing.test.ts` is the longest. The trial dealt its tests into 3 files, `land.test.ts` into 2 and `tickets.test.ts` into 2. All passed, and the longest piece took 10.1 s.

**Risk.** It keeps about 4 cores busy in place of 2, and starts 4 more processes. Beside another heavy run, those cores may not be free, and the saving shrinks. What the split adds to a whole run was not timed alone. Split by subject, and move shared helpers to `bb-plugin-visor/test/support/`.

Node's shards (`--test-shard`) cannot take its place. Node's documentation says they deal out whole files, so the longest file stays as long. They were not tried.

## The number of workers, and a shared Mac

`select.mjs` starts 11 workers, one less than the cores. Medians of 3 rounds, in a changing order:

| Workers | 61 small files | 35 heavier files | Processor time and cores, heavier files |
|---|---|---|---|
| 4 | 3.7 s | 15.2 s | 53 s, 3.5 cores |
| 6 | 4.5 s | 12.1 s | 52 s, 4.3 cores |
| 8 | 4.8 s | 11.5 s | 55 s, 4.8 cores |
| 11 | 4.6 s | 12.6 s | 55 s, 4.3 cores |

- **Alone, more than 6 workers saved nothing here.** Rounds of one count differ by 1.4 to 4.6 s, so 6, 8 and 11 read the same. Only 4 was slower on the heavier files.
- **The count sets how many cores a run can take, not how much work it does.** Beside another heavy run, 11 workers can ask for 11 of the 12 cores. 6 can ask for 6, and leave the rest.
- **So 6 is the better count for a shared Mac.** Two things are not shown: no trial ran beside a second heavy run on purpose, and the 35 files leave out the 8 slowest. Time 6 against 11 on a whole run when idea 1 is in.

This needs no change to how `bin/heavy-suite` gives its slots.

## Tried or looked at, and not worth building

- **One process for all files** (`isolation: "none"`). It does the least work: 5.4 s of processor time on one core, against 18.6 s, for the same 61 files. The run took 4.0 and 3.6 s, against 3.1 and 4.0 s. But files then share module state, mocked clocks and `process.env`, so one file can break the next. If cores become short, it is the next idea to try, for the small files alone.
- **One bundled file.** `server.ts` starts in 0.10 s from a bundle, against 0.12 s with idea 3. It adds a build step, and errors then point into the bundle.
- **Faster fixtures.** A copy of a prepared repo takes 4 ms, against 19 ms for a new one with a commit. `fixture` in `bb-plugin-visor/test/support/repo.ts` already copies. `git worktree add` takes 20 ms.
- **The macOS stand-in for git.** It takes 8 ms a call, against 3 ms. `repo.ts` already goes round it.
- **Node's mocked clock** (`mock.timers`) in the landing tests. Not tried. It stops every timer of the test, and these tests also wait on real processes. Idea 1 moves only the 5 s timer.

## Not checked

- The whole run with the ideas in ran once: 27.5 s, 176 s of processor time, 6.4 cores. It held the first form of idea 1, with the change in production code, and a part-filled cache. It used a plain runner in place of `select.mjs`, so idea 2 is not in it.
- What limits that run was not traced: it is longer than its longest file, and it does not fill the 12 cores.
- `landing.test.ts` waits for about 8 s of its 21 s. The cause was not traced.
- Other sessions used the Mac during each trial. The same 61 files with the same setup took 3.1 to 4.7 s, so read a difference of 1.5 s or less as noise, unless the processor time shows it too.
