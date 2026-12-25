# Which tests can merge or go, and which faults the checks catch today

Asked: a fixed set of faults that shows whether a faster check still catches what the old one caught, and the tests of visor and the dotfiles that can merge or go, with the proof for each.
Tried on 25 December 2026, on visor `e793a48` and the dotfiles `0db5b329`, in throwaway copies. The build that followed the same day did the merges, took out the four tests and repaired every miss, and the script holds its code.

## The answer

- **The script [`faults`](faults) plants 70 faults, one at a time.** Before the build the tests caught 43 of its first 51 and missed 8. They catch every one now. Run it before and after each change that makes a check faster.
- **Two merges take three tests out**, and cut `landstages.test.ts` from 39.8 to 28.0 s today. A third takes one run of the whole script out of each `check.test.sh`.
- **Four tests can go.** For each one, the code it covers was broken, and another named test failed.
- **The 8 misses are repaired.** Six of them were in the code that finds what changed, which decides what a quick check leaves out.

Pruning saves little beside the changes of the other pages. Nearly all the slow tests are slow because they wait, and those waits are fixed at their cause there.

## The script of faults

```
docs/research/fast-checks/faults                 every fault
docs/research/fast-checks/faults check: passes   only the faults whose name starts with one of these words
docs/research/fast-checks/faults --list          the names, with no run
DOTFILES=<checkout> docs/research/fast-checks/faults leak-check   the faults of another checkout of the dotfiles
```

- It tests the commit the checkout stands on, never a change not committed.
- First it runs each test with no fault. Then it plants one fault and runs only the test file, the named test or the gallery surface that must catch it.
- **A fault counts as caught only when the check named for it fails.** A test that breaks for another reason is an error.
- **When the build changes a line that a fault replaces, the script says so and fails.** Write that fault again for the new code. Do not take it out.
- When a repaired test catches a known miss, the script says `caught now` and names the check. Put that name in the fault's `by`, in place of `missed`.

### What it says today

Each fault ran on the finished build, in groups: `check` took 97 s with `slots`, `stamps` and `side-by-side`, `practice`, `npm-ready`, `gate`, `landing` and `land-on-main` together 69 s, and `gallery` 77 s. The last held the rest. Give several short groups to the slot, not one long run.

| Group | Faults | Caught by |
|---|---|---|
| `check` | 11 | `bin/check.test.sh` |
| `passes` | 3 | `bb-plugin-visor/test/select.test.ts` |
| `select` | 4 | `bb-plugin-visor/test/select.test.ts` |
| `practice-bb` | 4 | `bin/practice-bb.test.sh` |
| `npm-ready` | 4 | `bin/npm-ready.test.sh` |
| `gate` | 5 | `claude/guards/hooks/test/gate-real-systems.test.sh` |
| `landing` | 5 | two named tests of `land.test.ts` and one of `landstages.test.ts`, in `bb-plugin-visor/test/` |
| `gallery` | 11: a box too wide, a pane not drawn yet (two ways), a press that moves at once and one that moves late, a scene that keeps a pass it must lose, a Land tab that waits for a read of its own or draws 3 s late, what one pane leaves open for the next, and a fault that shows only when bb first loads on one task (two ways) | `bin/ui-gallery --fast message` and `land`, `bin/ui-gallery --presses`, `ui-gallery/scenes.test.mjs` and `ui-gallery/gallery.test.mjs` |
| `slots` | 3 | `bin/heavy-suite.test.sh` |
| `stamps` | 2 | `bin/ui-gallery.test.sh` |
| `side-by-side` | 2 | `bin/side-by-side.test.sh` |
| `dotfiles check` | 5 | the dotfiles' `bin/check.test.sh` |
| `leak-check` | 6 | `leak-check.test.sh` |
| `land-on-main` | 5 | `land-on-main.test.sh` |

### The faults no test caught before the build

| Fault | Why nothing caught it | The test that catches it now |
|---|---|---|
| `bin/check` does not see an untracked file | each case edited a tracked file | "an untracked file counts" |
| `bin/check` sees a renamed file by its new name alone | no case renamed a file | "a renamed file counts for its old path" |
| the same two in the dotfiles' `bin/check` | the same gap | "a file git does not track yet runs its suite" and "a file moved out of a suite's folder runs that suite" |
| `select.mjs` picks no test for a change | the test ran only its mode `all`, never `changed` | "an edit runs the tests that reach the file, committed or not" |
| `select.mjs` does not see an untracked file | the same | "a new file that git does not track yet runs the tests that reach it" |
| `practice-bb start` starts no bb on an empty folder | half of the check stood outside the `check` function | "a fresh instance runs the pinned bb" |
| `practice-bb start` starts a copy in which nothing keeps the plugins off | the stand-in bb crashed on that copy, so the start failed without the guard too | "a start on a copy with no user's choice fails" |

**`select.mjs` did hold the rename fault.** It named a moved file by its new path alone, so a test that reached the old path did not run. "a renamed or deleted file runs the tests that reach its old path" now holds it.

### Two faults a faster check misses first

- **A pane that is drawn late and does not say so.** The box comes 80 ms after the pane. With looks 10 ms apart and nothing else, 6 of the 27 scenes were captured too early. The page now also counts the timers it holds, and all 27 show the box. So that change needs another form, such as two drawn frames between the looks.
- **A press that moves late.** The fault moves the press 150 ms after it. A wait for 50 ms of rest alone can miss it, so the wait also counts each short timer and animation (`ui-gallery/fast/still.mjs`).

### What the script does not cover

- **The full gallery on a practice bb,** but for one fault, on the seven seeds that hold a message. Its two others run against a small stand-in app.
- **These have no fault of their own:** the tests of `install`, `setup-bb`, `move-plugin-id`, `name-check`, `papercut`, `plugins-check`, `settings-check` and the gallery's nightly run; the `bb-app` tests; the dotfiles' other suites; the hook tests but `gate-real-systems`; the plugin's types and lint; the gallery's `stall`, `states` and `stub-gh` tests; the plugin's tests but the three files above, `landing.test.ts` and `tickets.test.ts` among them. A change that splits one of these, or runs it beside others, needs a fault there first.

## Tests to merge

Tests that repeat one setup, before any test goes. The merged tests were written and run in a throwaway copy. Each fault below made the old test fail, and the merged one too.

### 1. Three tests of one landing, stopped by a hold

- **Merge** "a land command that prints no stage lines shows one stage, the land command runs" (`bb-plugin-visor/test/landstages.test.ts`) and "a hold stops a running landing on purpose: no try counts, the session is told to change no code, and main stays" (`landing.test.ts`) **into** "a hold's stop shows on the stage it stopped as on purpose, with the hold's reason" (`landstages.test.ts`).
- **Same setup:** each one lands a branch by a land command that prints no stage lines, and reads the task while it runs. Two of them then hold the task.
- **How:** the kept test reads the stage list and its label before the hold. After the hold it reads the tries, the reason, main's commit and the word to the session.
- **What is lost:** the end of a silent land command that nobody holds. "a project out of crunch mode gives its land command no BB_CRUNCH" (`landing.test.ts`) still lands by one.

| Fault | Old test | Merged test |
|---|---|---|
| `stagesOf` (`host/landing.ts`) without its line `...(repos.some((repo) => repo.land) ? [LandStage.land] : []),` | "a land command that prints no stage lines" fails | fails |
| a hold costs a try: `tries: tries - 1` is `tries` in `endHeld` (`domains/landing/index.ts`) | "a hold stops a running landing on purpose" fails | fails |
| a hold's stop does not say it is one: its `detail` in `endHeld` is `held.why` alone | "a hold stops a running landing on purpose" fails, and so does the kept test as it stands | fails |

### 2. Two tests of a landing's running check

- **Merge** "while a landing's check runs, the record holds each new last line it printed, with no terminal codes, and none once it ended" **into** "a landing on main records its wait for rest, its turn, rebase, check and fast-forward with times, and the row names the stage it is in" (both `landstages.test.ts`).
- **Same setup:** a landing whose check waits for the test to remove a gate.
- **How:** the check prints its two lines behind two gates. The kept test reads the stages at the first line.

| Fault | Old test | Merged test |
|---|---|---|
| the host gives no last line: `printedOf` (`host/landing.ts`) returns `{}` | "while a landing's check runs" fails | fails |

**Merges 1 and 2 together:** `landstages.test.ts` ran 9 tests in 39.8 s, then 7 in 28.0 s, side by side with other runs. With the short waits of idea 1 of [plugin-tests.md](plugin-tests.md), the file now takes 6.3 s.

### 3. The run that reads a suite's seconds

- **Merge** "a suite prints its seconds" **into** the run of "a passing suite shows its slowest tests", in visor's and the dotfiles' `bin/check.test.sh`. Its line stays, and reads the output of the run after it. One run of the whole script goes, in each repo.

| Fault | Old test | Merged test |
|---|---|---|
| `run` of `bin/check` prints `✓ $name` without ` ($((SECONDS - started)) s)`, visor | "a suite prints its seconds" fails | fails |
| the same, the dotfiles | "a suite prints its seconds" fails | fails |

## Tests that can go

The middle column names the code, then the edit that broke it. For each fault, both tests ran: the one that can go and the one that stays. Both failed each time, and both passed with no fault.

| Test that can go | The code it covers, broken | Test that stays, and failed |
|---|---|---|
| "a job waits while a command an earlier host worker started runs in a worktree of its checkout" (`land.test.ts`) | `untilNoLeftCommand` (`host/landing.ts`), three times: `if (left.length === 0) return;` is `return;`. The loop over `git worktree list` is `worktrees.add(repo.worktree);`. `LEFT_COMMAND_LOOK_MS` is `600_000` | "a land command outlives the host worker that started it, and a new worker's landing waits for it" (`land.test.ts`), in all three |
| "a landing the plugin's restart cut off is waited on again, and lands on the same try" (`landing.test.ts`) | `resumeCutOff` (`domains/landing/index.ts`), twice: `resumeLanding(threadId, task, task.land)` is `Promise.resolve()`. Then it is `runLanding(threadId, task, task.land.tries + 1)` | "the plugin bb unloads ends its landing wait without a retry or a stop, and the reloaded plugin lands it" (`landing.test.ts`), in both |
| "an app change runs no show-tell tests" (`bin/check.test.sh`) | `bin/check`: `if touches show-tell.pin; then` is `if true; then` | "check alone on an app change runs every suite" (`bin/check.test.sh`), which compares the whole list |
| "0.51: a start given <data> on a full folder copied raw makes it inert" (`bin/practice-bb.test.sh`) | `start` of `bin/practice-bb` makes only a fresh copy inert: `&& inert "$3"` stands inside the branch that copies | "0.52: a start given <data> on a full folder copied raw makes it inert" (`bin/practice-bb.test.sh`) |

**Savings:** one look of 5 s in `land.test.ts`, under a second in `landing.test.ts`, one run of `bin/check` in its test, and one start and stop of a stand-in bb.

The script of faults names only tests that stay.

**The commands:**

```
cd bb-plugin-visor
node --import ./test/support/ts-resolve.mjs --test-force-exit --test-name-pattern="<name>" test/land.test.ts    (or landing, landstages)
bash bin/check.test.sh          (from the root of visor, or of the dotfiles)
bash bin/practice-bb.test.sh
```

In the landing tests `HANG_MS` (`test/support/until.ts`) was 20 s, not 300, so that a failing test ends soon.

## Looked at, and kept

- **The cases of `gate-real-systems.test.sh`.** It has hundreds of commands, and many reach one line of the hook. But each one proves that its own word is not in a list of reads, and a word added there by mistake makes only its own case fail. Its cost is one start of the hook for each case, which change 7 of [checks.md](checks.md) lowers.
- **The four restart tests of `landing.test.ts`.** One can go, above. The others each hold their own rule: no host call while the plugin registers, one watcher after a crash, and no word from the unloaded plugin.
- **The two `bin/check.test.sh`.** They read alike, but each tests its own script.
- **Merging small files of `bb-plugin-visor/test`,** such as `sequence.test.ts`, `state-diagram.test.ts` and `decision-rules.test.ts`. 61 small files take about 19 s of processor time in all, so each file that goes saves about 0.3 s of it, and almost no waiting. In return the quick check picks a larger file for each change. Not worth building.
- **`bin/move-plugin-id.test.sh`** tests a move of the plugin's records that each laptop makes once. This laptop made it. It goes with its script once the other laptop did too, which was not checked.

## Not checked

- Not every test was read for a merge. The search began at the slow files the other pages name, then the plugin's test files under 140 lines by what they import. `heavy-suite`, `setup-bb`, `install`, `ui-gallery` and the dotfiles' smaller tests were read by their check names alone.
- Other sessions kept the Mac busy, at a load of 8 to 30, so read each time here as a rough one.
- One fault for each part shows that its named check fails on it. It does not show that the test catches every fault there.
