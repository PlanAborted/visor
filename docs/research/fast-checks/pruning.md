# Which tests can merge or go, and which faults the checks catch today

Asked: a fixed set of faults that shows whether a faster check still catches what the old one caught, and the tests of visor and the dotfiles that can merge or go, with the proof for each.
Tried on 25 December 2026, on visor `e793a48` and the dotfiles `0db5b329`, in throwaway copies. No test and no script of either repo changed.

## The answer

- **The script [`faults`](faults) plants 51 faults, one at a time.** Today's tests catch 43 and miss 8. Run it before and after each change of the build.
- **Two merges take three tests out**, and cut `landstages.test.ts` from 39.8 to 28.0 s today. A third takes one run of the whole script out of each `check.test.sh`.
- **Four tests can go.** For each one, the code it covers was broken, and another named test failed.
- **Repair the 7 misses that are left before the build changes that code.** One was repaired the same day. Six of them are in the code that finds what changed. Change 6 of [checks.md](checks.md) rewrites that code in both `bin/check`, and idea 2 of [plugin-tests.md](plugin-tests.md) edits `select.mjs` around it.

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

Each fault ran at least once on the code of that commit, in groups and never as one whole run. So the time of a whole run was not measured. The groups for `check` took 331 s, `landing` about 45 s, `leak-check`, `land-on-main` and `dotfiles check` together 161 s, and `gallery` 87 s, on a busy Mac. Give several short groups to the slot, not one long run.

| Group | Faults | Caught by |
|---|---|---|
| `check` | 7: 5 caught, 2 missed | `bin/check.test.sh` |
| `passes` | 3 caught | `bb-plugin-visor/test/select.test.ts` |
| `select` | 4: 2 caught, 2 missed | `bb-plugin-visor/test/select.test.ts` |
| `practice-bb` | 4: 2 caught, 2 missed | `bin/practice-bb.test.sh` |
| `npm-ready` | 4 caught | `bin/npm-ready.test.sh` |
| `gate` | 5 caught | `claude/guards/hooks/test/gate-real-systems.test.sh` |
| `landing` | 5 caught | two named tests of `land.test.ts` and one of `landstages.test.ts`, in `bb-plugin-visor/test/` |
| `gallery` | 6 caught: a box too wide, a pane not drawn yet (two ways), a press that moves at once and one that moves late, and a scene that keeps a pass it must lose | `bin/ui-gallery --fast message`, `bin/ui-gallery --presses` and `ui-gallery/scenes.test.mjs` |
| `dotfiles check` | 4: 2 caught, 2 missed | the dotfiles' `bin/check.test.sh` |
| `leak-check` | 4 caught | `leak-check.test.sh` |
| `land-on-main` | 5 caught | `land-on-main.test.sh` |

### After the first faster tests

Tried the same day on the swarm's branch (`1585830`), which holds the faster tests of `practice-bb`, `npm-ready` and `gate-real-systems`: `faults practice-bb npm-ready gate`, 13 faults in 72 s. Every fault the old tests caught is still caught. One known miss is repaired: "a fresh instance starts no bb". The script now expects it caught, so its list holds 44 caught and 7 missed.

### The faults no test catches today

| Fault | Why nothing catches it | Repair |
|---|---|---|
| `bin/check` does not see an untracked file | each case of `bin/check.test.sh` edits a tracked file | a case that adds a file to a folder a suite reaches |
| `bin/check` sees a renamed file by its new name alone | no case renames a file | a case that moves a file out of a folder a suite reaches |
| the same two in the dotfiles' `bin/check` | the same gap in its `bin/check.test.sh` | the same two cases |
| `select.mjs` picks no test for a change | `test/select.test.ts` runs only its mode `all`, never `changed` | a case that runs `changed` after an edit |
| `select.mjs` does not see an untracked file | the same | a case that runs `changed` after a new file |
| `practice-bb start` starts no bb on an empty folder | in `bin/practice-bb.test.sh`, the half of "a fresh instance runs the pinned bb" after `&&` stands outside the `check` function, so it is never counted | put both halves in the check, and let the stand-in bb start on an empty folder: it crashes there today, with no fault too. Change 2 of [checks.md](checks.md) does both, and is **done** on the swarm's branch |
| `practice-bb start` starts a copy in which nothing keeps the plugins off | in "a start on a copy with no user's choice fails", the stand-in bb crashes on that copy, so the start fails without the guard too | a stand-in bb that starts on that copy, whose database holds no choice of the user's. Change 2 of [checks.md](checks.md) does not cover it |

The quick check decides with the code of the first five rows what it leaves out, so a miss there hides every other test.

**`select.mjs` may already hold the rename fault.** It lists the change with `git diff --name-only`, which names a renamed file by its new path alone. This comes from reading the code. It was not made to happen.

### Three faults to keep in view while the build runs

- **The landing's waits.** Idea 1 of [plugin-tests.md](plugin-tests.md) shortens the two 5 s waits in the tests alone. Two faults set the real waits to 10 minutes. After idea 1 the tests' fake host replaces `LAND_WAIT_MS`, so they can no longer see its real length. If the script then reports a miss, add one plain check of the constant. The other wait, `LEFT_COMMAND_LOOK_MS`, is found by its 5 s length, so a wrong one still shows.
- **A pane that is drawn late and does not say so.** The box comes 80 ms after the pane. Today's wait sees it in all 27 scenes. With looks 10 ms apart, as change 4 of [gallery.md](gallery.md) proposes, 6 of the 27 were captured too early, and the script fails. So that change needs another form, such as two drawn frames between the looks.
- **A press that moves late.** The fault moves the press 150 ms after it. Change 5 of [gallery.md](gallery.md) looks for 50 ms of rest, so it can miss this fault. That is the test its page asks for.

### What the script does not cover

- **The full gallery.** Change 1 of [gallery.md](gallery.md) moves between panes inside bb, and a state can then pass from one pane to the next. Only a full draw shows that.
- **These have no fault of their own:** the tests of `heavy-suite`, `install`, `setup-bb`, `move-plugin-id`, `name-check`, `papercut`, `plugins-check`, `settings-check`, `bin/ui-gallery` and its nightly run; the `bb-app` tests; the dotfiles' other suites; the hook tests but `gate-real-systems`; the plugin's types and lint; the gallery's `stall`, `states` and `stub-gh` tests; the plugin's tests but the three files above, `landing.test.ts` and `tickets.test.ts` among them. A change that splits one of these, or runs it beside others, needs a fault there first.
- **Code that does not exist yet.** The list of clean versions of the leak check, the shared passes and the side-by-side suites each need a fault of their own once they are built. The first is a listed word that is added after a clean run.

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

**Merges 1 and 2 together:** `landstages.test.ts` ran 9 tests in 39.8 s, then 7 in 28.0 s, side by side with other runs. Once the 5 s waits are short (idea 1 of [plugin-tests.md](plugin-tests.md)), the saving is small. Do idea 1 first.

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
