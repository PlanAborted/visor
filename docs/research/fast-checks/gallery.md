# Where the gallery's time goes, and what shortens it

**The full gallery loads bb's page anew for each pane of each task, and that load takes about 80% of a pane's time at 700 px and 60% on a phone.** A move inside the open app, in place of a new load, drew the same panes in 39% of the time at 700 px and 55% on a phone. **The fast gallery draws its surfaces one after another, and takes a picture of each capture.** Without these two costs it drew three surfaces in 21.8 s, not 45.1 s. No check read anything different.

**All five changes below are built**, on the same day as the trials. The times after the build are in [README.md](README.md). This page keeps the trials, and the code before the build, as they were read.

| # | Change | Loop | Trial: before, after | Risk | Files |
|---|---|---|---|---|---|
| 1 | Open the next pane inside the app, with no page load | Full | 24.6 to 9.6 s (700 px), 22.0 to 12.1 s (phone) | Medium | `ui-gallery/gallery.mjs` |
| 2 | Draw surfaces side by side, 3 at once | Fast | 45.1 to 31.8 s | Medium | `ui-gallery/fast.mjs` |
| 3 | Take no picture of a capture nobody opens | Fast, then full | 31.8 to 21.8 s, on top of 2 | Low, but a person loses the pictures | `ui-gallery/fast.mjs`, `ui-gallery/gallery.mjs`, `bin/ui-gallery` |
| 4 | Look for a drawn page every 10 ms, not every 50 ms | Fast | 45.1 to 35.7 s alone, 21.8 to 18.1 s on top of 2 and 3 | Low to medium | `ui-gallery/fast.mjs` |
| 5 | Wait for a still layout after a press, not 300 and 450 ms | `--presses`, fast | 1.5 to 0.9 s of drawing | Medium | `ui-gallery/checks.mjs`, `ui-gallery/fast.mjs` |

**What the build gave.** The full run went from 1,279 s to 650 s for the same 5,246 captures, with a template build inside the 650 s. Answer, message and land, 858 captures, went from 43.4 to 20.1 s on fixtures. Every surface now takes 106.8 s for 5,416 captures, against 101.7 s for 2,811 on 2026-12-20.

## How it was measured

- All trials ran on 2026-12-25 on a 12-core Mac that other sessions used too. Runs B, C, E and H each held one slot of `bin/heavy-suite` and ran their variants one after another. Run D took the slot once per variant, beside run A.
- "Draw" is the time from the first page to the last capture, without the build and the start.
- "Same reads" means that each capture of the two runs holds the same results of the checks (`captures.json`). Pictures were not compared.
- The full-path trials drew part of the tasks on a practice bb left up by `--keep`. Main's known faults (stage lists that no longer match the seeds, and a fold check) failed the same way in every variant. For the phone fault above, both phone variants held a patch: `openPane` opened the task's `/about` address first.
- The switches were edits of this worktree, never committed. No full gallery ran.

## Where the time went before the build

### Full gallery: 21.3 minutes, 5,246 captures

Read from the capture times of run F, a past run. The template was ready before it.

| Part | Seconds |
|---|---|
| Copy the seeded template and start the practice bb with the plugin | 7 |
| Open the browser, to the first capture | 4 |
| Desktop and light wave, with the pages and the chief's states | 380 |
| Phone wave | 461 |
| 700 px wave | 356 |
| Last checks, then the second pass over scenes a changed file made due | 62 |
| **All** | **1,279** |

The rest is the time between waves. When the seeds or the code that stores them change, the first run also builds the template. Its first capture then came at 114 and 117 s, against 10.7 s: about 105 s more (`20261225-091758-39002` and `20261225-084422-39000`). The build is about 80 s of it. The rest is a slower start of the draw, whose cause was not looked for.

The three waves draw 669 task panes each. A pane takes about 2 s in its lane: 2.14 s (desktop), 2.19 s (phone) and 1.96 s (700 px) from the last capture of the pane before to its own first, at the median. The full capture then takes 0.12 to 0.30 s, and the sideways one 0.40 s. The load and its settling alone took 1.67 to 1.88 s a pane at 700 px and 1.62 s on a phone (runs E and H, their unchanged variants), of 2.13 and 2.76 s a pane in run F.

Each surface, in lane-seconds (4 lanes ran at once, so divide by 4 for the wait):

| Surface | Panes timed | Desktop | Phone | 700 px | All |
|---|---|---|---|---|---|
| intent | 399 | 374 | 381 | 302 | 1,057 |
| build | 408 | 349 | 383 | 289 | 1,020 |
| built | 366 | 308 | 345 | 264 | 917 |
| land | 365 | 316 | 338 | 260 | 914 |
| task | 393 | 304 | 328 | 254 | 886 |
| answer | 39 | 34 | 37 | 29 | 100 |
| message | 21 | 18 | 19 | 15 | 53 |

The chief, sidebar, overview, reviews, messages and decisions surfaces (237 captures) run beside these, and their own time cannot be read from the files. The nightly run of 2026-12-24 drew 3,366 captures in 14 minutes 8 s (`~/.local/state/ui-gallery/nightly.log`).

### Fast gallery

Each run's own `report.md` gives these times. The build and the fixture server take 0.7 to 1.7 s of each run on a calm machine, and the browser and the first read of the panes about 1.4 s more.

| Surface or part | Run G, 2026-12-20: seconds | Captures |
|---|---|---|
| task | 27.1 | 923 |
| intent | 16.2 | 684 |
| build | 14.0 | 608 |
| land | 10.1 | 272 |
| first presses (10) | 9.8 | |
| built | 8.6 | 218 |
| show presses | 4.1 | |
| notes typed | 2.8 | |
| answer | 2.4 | 79 |
| read lags | 2.4 | |
| messages-tab | 1.3 | 27 |
| pending presses | 1.3 | |
| **All, with the build** | **101.7** | 2,811 |

The seeds have grown since. On today's code:

| Surface or part | Seconds | Run |
|---|---|---|
| answer, 12 seeds | 5.2 | B |
| land, 46 seeds | 16.9 | B |
| message, 7 seeds | 2.8 | B |
| sheets of these three | 17.8 | B |
| read lags | 2.4 | B |
| answer, message and land, with the build | 48.2 | B |
| built, 39 seeds, with its presses and the build | 23.0 to 24.3 | D |

### First presses (`--presses`)

3.4 s in all, twice (run P): 1.5 s to build, 0.5 s to open the browser, 1.4 s to press. It took 25 s on 2026-12-23, when the list held more presses. Today the list holds one, so there is little left to win.

## The changes, one by one

### 1. Open the next pane inside the app (full)

`threads` calls `page.goto` for each pane, because the full capture opens every fold and the next pane must start closed. The trial kept that rule without a load: it moved the app to the Decisions page and back to the task by the browser's history, so the task's page was drawn anew.

- **Trial, run E:** 38 panes of 10 tasks at 700 px, 24.6 and 28.3 s before, 9.6 s after. Same reads. **Run H:** 22 panes of 6 tasks on a phone, 22.0 s before, 12.1 s after. Same reads.
- **Alternative tried:** one load per task, with its panes opened in turn: 10.3 s, same reads. It is as fast, but a fold or a kept state can pass from one pane to the next. Take the first one.
- **Risk:** a fault that shows only when bb first loads on one task passes. The nightly run keeps the old form for it (`bin/ui-gallery --cold`). And a state the app keeps in memory can reach the next task. Load the page anew for the first task of each lane, and after a scene that failed. Desktop was not tried.

### 2. Draw surfaces side by side (fast)

`waves` awaits the units one at a time, and `LANES` splits each unit's seeds in 3 fixed parts. The `sheets` unit is the worst case: 17.8 s of run B on one page per size, while nothing else draws.

- **Trial, run B:** 3 units at once, 45.1 to 31.8 s, same reads. On `built` (run D), 4 units at once: 20.1 and 21.2 to 13.1 s.
- **One queue inside a surface:** 23.1 s against 32.5 and 25.8 s (run C). The machine was too busy for this to prove a saving. With 3 units at once it took 14.9 s.
- **What to build:** 3 units at once, each with one queue inside, as tried. One queue of all scenes, those of `sheets` among them, goes further, as `sheets` alone sets the floor at 17.8 s here. It was not tried: time it against the form above before it replaces it.
- **Risk:** units share the fixture server. The trials held every sending press back, as today, and nothing leaked. The time per surface in the report then overlaps, so report the scene's time instead.
- **More lanes alone give little:** 6 lanes 17.2 s, 10 lanes 16.9 s, against 20.1 and 21.2 s (run D). With 3 units at once, 6 lanes were slower than 3 (23.9 against 21.8 s, run B).

**In the full run a queue saves about 10 s.** In run F the four lanes of a size ended within 10 s (desktop), 4 s (phone) and 7 s (700 px) of each other. A trial on 38 panes gave 21.5 s against 24.6 and 28.3 s (run E), as a short run ends less evenly. The queue must stay inside one size, as a phone's presses change the layout bb keeps.

### 3. No picture of a capture nobody opens

The checks read the page, never the picture.

- **Trial, run B:** 31.8 to 21.8 s on top of change 2, same reads. On `built` alone (run D), 20.1 and 21.2 to 14.5 s. The run folder shrank from 60 MB to 3.5 MB. A full run writes 804 MB.
- **In the full run it saves little:** 24.1 s against 24.6 and 28.3 s (run E).
- **JPEG at quality 60:** 20.5 s against 32.5 and 25.8 s, and 18 MB against 30 MB (run C). In that busy run no picture took 24.7 s, so the run cannot say which of the two is faster. A JPEG keeps every picture.
- **What to build:** a picture for a failed scene, and for every scene on request (`--sharp` asks for them today). A failed scene is known only after its checks, so take its picture before the page moves on.
- **Risk:** sessions open captures to judge a design. The rule must say how to ask for them.

### 4. Look for a drawn page more often (fast)

`drawn` wants two quiet looks 50 ms apart, before each capture. 10 ms apart gave 35.7 s against 45.1 s, and 18.1 s against 21.8 s on top of changes 2 and 3 (run B, same reads).

**Risk:** a page that pauses for more than 10 ms between two reads passes as drawn. Keep the two looks. Two drawn frames between them would be safer, but take about 33 ms and give back most of the saving. That form was not tried.

### 5. Wait for a still layout after a press

`measurePress` waits 300 ms, then 450 ms, for each press. `fast.mjs` waits 300 ms in 5 more places. The trial waited for two equal reads of every box, 50 ms apart.

- **Trial, run P:** 1.5 to 1.0 and 0.9 s of drawing for one press, no fault found in either. On `built` (run C): 18.8 s against 32.5 and 25.8 s, on a busy machine.
- **Risk:** a control that moves late, after 50 ms of rest, passes. Before this lands, a test must move a control late and see the check fail.

## Every fixed wait

The waits of the fast gallery are now one function, `still` in `ui-gallery/fast/still.mjs`: it asks the page what is still on its way (a read, a timer, an animation) and looks until every box rests.

| Wait before the build | Where | Now |
|---|---|---|
| 500 ms of quiet after each load | `QUIET_MS`, `gallery.mjs` | Kept. A move inside the app replaced most of the loads |
| 50 ms between two looks | `drawn`, `fast.mjs` | `LOOK_MS`, and the page must have nothing on its way |
| 300 and 450 ms around a press | `measurePress`, `checks.mjs` | `still` in the fast gallery and in `--presses` |
| 300 ms after a press, 5 places | `fast.mjs` | `still` |
| 100 ms after a fold, 200 ms after typed words | `taskPage`, `fast.mjs` | `still` |
| 400 ms after the pane narrows | `fast.mjs` | `still` |
| 300 ms after a review's option | `ui-gallery/states.mjs` | `still` in the fast gallery |
| 2 s, while a read is held for 6 s | `tabWhileReadLags`, both paths | Kept: the tab must draw within 2 s. The read is held until it drew, and the check runs beside other units |

## Tried, and not worth its own change

- **A shorter quiet time in the full run** (`QUIET_MS` 50, not 500): 20.7 s against 24.6 and 28.3 s (run E). Change 1 removes the wait for all but the first load, so keep 500 ms there.
- **8 lanes in the full run:** 21.0 s, but all loads together took 93 s, not 63 to 71 s (run E). The practice bb answers slower under more pages.
- **Change 1 with one queue and no pictures:** 5.2 s for 22 panes (run H). Per pane that is no better than change 1 alone.

## Tried during the build

- **The practice bb's failed reads.** A move inside the app took them from 6,596 to 1,598. Answering the rest too saved nothing.
- **The pages and the chief's states in the full run.** They take 47 to 72 s a size beside the panes, so they are not the longest part of a wave.

## Not tried

- **One page resized for two sizes.** Change 1 leaves less to win, and a resize keeps state between sizes.
- **The phone wave beside the wide ones.** bb keeps one layout on its server, so it needs a second practice bb.

One server and one seeding already serve a whole run, and the template already saves about 105 s a run.

## The runs

| Run | What it is | Where |
|---|---|---|
| A | First draw of `answer` on the kept bb, main at `7990abf` | `~/.cache/ui-gallery/20261225-101215-39002` |
| B | Fast, `answer message land`, 858 captures, 7 variants | trial batch, 10:16 to 10:21 |
| C | Fast, `built`, 316 captures, 8 variants, load 13 to 21 | trial batch, 10:23 to 10:27 |
| D | Fast, `built`, 316 captures, 6 variants, beside run A | `~/.cache/ui-gallery/20261225-101159-fast-31364` to `20261225-101459-fast-30048` |
| E | Full path, 700 px, 38 panes, 76 captures, 8 variants | trial batch, 10:20 to 10:23. Its first unchanged run (28.3 s) overlapped the end of run B |
| F | Full, 5,246 captures, no failure | `~/.cache/ui-gallery/20261225-092519-39002` |
| G | Fast, 2,811 captures, no failure | `~/.cache/ui-gallery/20261220-182629-fast-46453` |
| H | Full path, 22 panes: phone (66 captures) and 700 px (44) | trial batch, 10:27 |
| P | `--presses`, 6 runs | their folders are deleted when they pass |

The trial batches, their scripts and the switches (`switches.diff`) are in the Gallery thread's storage, `~/.bb/thread-storage/thr_2rxtcmvwei/trials`. The gallery prunes old run folders, so the numbers above are the lasting record.
