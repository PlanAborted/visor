# Hand-over of visor's redesign

24 December 2026. The redesign goes on from another laptop, whose bb holds no task record and no thread storage. This branch, `ui-redesign`, holds everything: the code, the research, the mockup, the pictures and the briefs. None of it is on main.

**The aim.** visor's screens look exactly like the clickable mockup, as whole pages. The user refused a first part that kept too much of the old screens.

**Start here.** Open `docs/research/ui-redesign/mockup/index.html` in a browser, then `pictures/session-page/plan.png` beside it. Then read the file of the part you take.

## What is done

| Part | State | Read |
|---|---|---|
| The research and the mockup | Finished | `docs/research/ui-redesign/README.md`, an index of every file. `build-order.md` holds the slices and their proofs |
| The session page: a task's page, and the sheet of every ask | Built. The last fixes were seen by no gallery run and no review | `session-page.md` |
| The sidebar | Half built: the new rows and groups are drawn, the chief's row is not finished, its box is not there | `sidebar-overview.md` |
| The Overview | Not begun on the screen. Its sentences and its order are in the code | `sidebar-overview.md` |
| The chief's page and the Decisions page | A brief, no code | `todo-chief-decisions.md` |
| The Reviews page and the Messages page | A brief, no code | `todo-reviews-messages.md` |
| The rules of the one list | A brief and a reading of the code, no code | `todo-rules.md` |

**The first fix:** `bin/ui-gallery --fast sidebar` fails on one line, "name room", so `bin/check` fails too. `sidebar-overview.md` says how to fix it.

**Separate work:** swarm mode, one task that several sessions build at once, is on its own branch, `swarm-mode-thr_2bdhhz3uzc`, with its own hand-over. It is no part of this one.

## What is left, in order

0. **The first fix above.**
1. **The session page finished**, compared as whole pages, then walked by the user on the second visor.
2. **The sidebar and the Overview.**
3. **The chief's page and the Decisions page.**
4. **The Reviews page and the Messages page.**
5. **The rules of the one list.**

Then bring main in with a merge commit, never a rebase: the two conflict. Run the whole check once, and give the user one report. Its Accept lands the branch on main. **Delete `docs/handover/` before that.** `docs/research/` stays.

## Left for later

Not part of the five above. The slices are in `docs/research/ui-redesign/build-order.md`.

- **3.4**: the usual time of a wait, and the reminder already written once it is late.
- **3.5**: the question as the notification's title.
- **4.3**: a press that can be taken back until Claude finished what it set off.
- **4.4**: handing one kind of decision to the chief, inside limits. The Decisions page shows the kinds before that, with no switch.
- **4.5**: the offer to hand a kind over, after an answer.
- **4.6**: a merge that waits for a named reader, and the chief that starts the fix when main fails its check.
- **4.7**: an idea said in passing and kept for later, and the first day's page.
- **The names of Slack channels.** visor's Slack app lacks the `channels:read` and `groups:read` grants, so a message names its people and its time, never its channel. The grants are the user's to give.

## What binds every part

- The mockup is the target: its presses, its words, its colours, its corners and its spacing. A difference that needs a fact the record lacks goes on a list, with its reason.
- Three of the user's earlier rulings change. They chose the mockup on two of them on 24 December: no bar of four parts and no ticket status on a row, and the seven days one press away while something waits. The third, a page that opens on what waits, is built, and gate 1 of `build-order.md` asks them to confirm it.
- The usage part of the Overview stays, by the user's word.
- Pictures of whole pages beside the mockup are the proof, never of parts.
- After a fix, a run goes on from what failed. What passed runs again only when the fix changed a file it reaches. No last run of everything only to confirm.
- This repo is public: no client, no colleague, no ticket, no real task, no path of a home folder. The samples are the bakery of `ui-gallery/seed`.

## The second visor and the comparison

It needs Google Chrome, ImageMagick (`magick`), and `npm ci` in `bb-plugin-visor` and in `ui-gallery`. The second visor is another bb beside the daily one, with sample tasks and no real system.

- **For the user's walk:** `bin/gate-bb start`, then http://127.0.0.1:38970. It holds five harmless samples. `bin/gate-bb remove` deletes it.
- **The session page beside the mockup:** `docs/handover/session-page/compare.sh start`. It writes each page to `/tmp/visor-session-page/cmp`, and what a script measures as different to `m1440.txt` and `m390.txt` beside it. After a change: `SEED=1 docs/handover/session-page/compare.sh`. Press no message there: these samples are not the harmless ones.
- **The sidebar and the Overview beside the mockup:** the commands stand at the end of `sidebar-overview.md`.

The second visor takes the theme of the daily bb. The comparisons were made in tokyonight: set that theme first, or the colours differ from the mockup's.

## The pictures

All show the sample bakery. They are a record of 24 December, and the scripts draw newer ones.

| Folder in `pictures/` | What it shows |
|---|---|
| `session-page/<kind>.png`, `<kind>-phone.png` | One task's page for each kind of ask, and for a task that works, waits or is done. On a laptop the mockup is above and visor below. On a phone the mockup is on the left. The sidebar in them is the old one |
| `session-page/today-second-mockup-*.png` | A plan and a report in three columns: the old visor, an early draft of the redesign, the mockup. The middle one is the first part the user refused |
| `sidebar-overview/` | The choice the user made: `-today` against `-mockup`, for the rows, the Overview on a laptop and on a phone |
| `overview-mockup/<scene>-<width>.png` | The mockup's Overview: a normal day, one ask, nothing waiting, back after hours, visor not reading, a first day, everything at once, the seven days, and "Since you left" |

The other screens of the mockup beside the old ones are in `docs/research/ui-redesign/pictures/before-after/`.

## To change the mockup

`docs/research/ui-redesign/mockup/index.html` is built from `scripts/mockup-source/`: `one-frame/` holds its screens, words and styles, `kit/` the samples of bb's window, its icons, its font and its theme. After a change:

    node docs/handover/scripts/mockup-source/build.mjs docs/research/ui-redesign/mockup/index.html

Built from these sources on 24 December, the page is the same file byte for byte. `session-page/mockup.html` is a copy of it: copy the new one there too.
