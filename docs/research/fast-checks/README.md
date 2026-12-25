# How long each check takes, before and after

Every check of visor and of the dotfiles was measured, researched and made faster on 25 December 2026, on the Mac with 12 cores. [`faults`](faults) plants 70 mistakes one at a time, and the checks catch every one. Before the build they missed 8 of the first 51.

## Which run sees what

| Run | When | What it sees |
|---|---|---|
| Two-press controls (`bin/ui-gallery --presses`) | each check of a change to the plugin or the gallery | each listed two-press control, pressed once |
| Fast gallery (`bin/ui-gallery --fast`) | before a hand-over | every screen on fixtures, with no bb around it |
| Full gallery (`bin/ui-gallery`) | when a session asks for it | every screen in a real bb, which each lane loads once a size and then moves inside |
| Nightly gallery (`bin/ui-gallery --baseline --cold`) | each night, on main | the same, with bb loaded anew for each pane of a task, as a user meets it who opens bb on that task |

**The nightly run is the one that catches every fault that shows only when bb first loads on one task.** The full gallery by day can miss it, as it catches it only on the few panes that a lane loads bb for, or with `--cold`. Before the build, every full run loaded bb anew for each pane, so the time that load takes moved to the night, when nobody waits. A planted mistake of this kind passes the day's form and fails the night's. Every other check looks at all it looked at before.

## The times

| Loop | Before | After | Time gained |
|---|---|---|---|
| Visor's quick check | 70 s, and about 110 s with its two leak checks | 29.5 s, and about 30 s with them (derived) | 58%, and about 73% |
| Visor's whole check, no kept pass | 301 s | 46 s | 85% |
| Dotfiles' check | 22 s | 5.5 s, and 2.6 s on files it already passed | 75%, and 88% |
| Full gallery | 1,279 s, 5,246 screens, template ready | 650 s, 5,246 screens, with a template build of about 102 s inside | 49%, and about 57% with the template ready |
| Fast gallery, answer, message and land | 43.4 s, 858 screens | 20.1 s, 858 screens | 54% |
| Fast gallery, task and built | 88.7 s, 1,896 screens | 45.0 s, 1,899 screens | 49% |
| Fast gallery, the largest run | 101.7 s, 2,811 screens (7 surfaces) | 106.8 and 115.1 s, 5,416 screens (every surface) | 41% to 46% a screen |
| Two-press controls | 3.4 s | 2.3 s | 31% |
| Landing | 298 s | 52 s, the first landing with the new leak check | 83% |
| **One usual round** (a fast draw and a check) | about 100 s (derived) | about 44 s (derived) | about 56% |

**While other sessions work,** the checks take longer: the plugin's own run on 25 December took 55 s for visor and 24 s for the dotfiles, side by side.

- **Quick check.** The after run edits the tests of `bin/check`, of `bin/ui-gallery` and of the gallery, and the landing code of the plugin. That edit reaches 18 s of plugin tests, where the 70 s run reached 5 s. So the gain is at least what the table says.
- **Dotfiles.** The run of 5.5 s holds the suites the 22 s run held. With a change of `bin/check` itself, its own tests run too: 11.7 s.
- **Landing.** Its stages before were 1 s to fetch, 226 s to check, 39 s for two leak checks and 31 s to push with a third. The 52 s are another task's landing on 25 December at 13:50: 1 s to fetch and rebase, 46 s to check, 3 s for the two leak checks and 2 s to push with the third. Its check took some passes from other worktrees.
- **The landing of this build** took 122 s, 36 s of them for the check. It still ran the old leak check, as the dotfiles' master moves in the last stage of such a landing.
- **Leak check.** In a change after both landings, the check of the files as they stand skips a file whose bytes a clean run read: 2.7 s before, 0.08 s after. A pass over the history takes 0.2 s. After a change of the script, its words or its allowed names, the first pass over the history reads it whole again, in about 22 s.
- **One usual round.** The median draw (37 s) and check (64 s) of a session, each cut as its loop above.
- **A second worktree** on files that another one passed runs only the suites whose pass must stay local: 39.2 s, then 2.6 s, on 11 suites.

## What went

| What | Where |
|---|---|
| A page load for each pane of the full gallery: it moves inside the app | `ui-gallery/gallery.mjs` |
| Fixed waits in the fast gallery: it asks the page what is still on its way | `ui-gallery/fast/still.mjs` |
| Surfaces drawn one after the other, and a picture of each screen that passed | `ui-gallery/fast.mjs` |
| Suites run one after the other, the plugin's tests last and alone | `bin/check` |
| The parts of the three longest shell tests, one after the other | `bin/side-by-side` |
| Two waits of 60 s for nothing, and four tests that another test covers | [pruning.md](pruning.md), [checks.md](checks.md) |
| 5 s waits in the tests of a landing | `bb-plugin-visor/test/support/task-on-main.ts` |
| A leak check that read the whole history at each run | the dotfiles' `bb-layer/bin/leak-check` |

## Why each loop stops here

- **Quick and whole check:** the processor. The quick one keeps 8.4 of the 12 cores busy, the whole one 9.1, and one more suite beside the others makes each of them slower.
- **Dotfiles' check:** its longest test, of the leak check, starts real git processes for about 5 s.
- **Full gallery:** bb's own server. With more pages at once it answers each one slower.
- **Fast gallery:** the task surface is 92 of the 107 s, and more pages at once draw it no sooner.
- **Two-press controls:** the build of the page and the start of Chrome, for one control.

**The last round** found no saving of 5% on any loop. After it, the leak check of the files as they stand gave about 8% (derived) on the quick check with its leak checks, and it was built. The trials of that round:

| Trial | Today | With it |
|---|---|---|
| Whole check: 9 processes for the plugin's tests, not 6 | 46.0 s | 48.3 s |
| Full gallery: 6 lanes, not 4 (answer and message, 170 screens) | 66.1 s | 64.8 s |
| Fast gallery: 6 surfaces at once, not 4 (task and built) | 44.4 s | 44.7 s |
| Fast gallery: 5 or 7 pages a size, not 3 (task and built) | 44.4 s | 47.6 and 46.9 s |

The dotfiles' check and the two-press controls had no last trial: the longest test of the first is real git work, and the second is the start of Chrome.

## What it costs

- **More processor time.** Suites side by side use up to half as much again, and the load of the Mac rises above 20 during a whole check. Three checks at once passed in a trial, before the plugin's tests joined the others.
- **Pictures on request.** A fast run keeps the picture of a screen that failed. `bin/ui-gallery --fast --sharp` keeps them all.

## What was not measured

- A landing with the leak check that also skips the files it read.
- The nightly gallery. It loads bb anew for each pane, as the full one did before, so its time stays near the full one's before.
- A fast run of every surface before the build: none was kept.

## The pages

- [time-profile.md](time-profile.md): where the time went before, loop by loop, and `measure`, the script that times a loop.
- [gallery.md](gallery.md), [plugin-tests.md](plugin-tests.md), [checks.md](checks.md): the trials behind each change.
- [practice.md](practice.md): what other teams do, with sources.
- [pruning.md](pruning.md): the tests that went, and the planted faults.
