# Hand-over: the redesign, then swarm mode

24 December 2026. Two works go on from another laptop, whose bb holds no task record and no thread storage. This file is the one entry for both. The user only asks to continue: do the redesign first, to its landing on main, and swarm mode after it, so that its screens are drawn in the new UI. Do not interview the user again on what these files hold.

## 1. The branches

    git fetch origin

| Work | Branch | Its entry |
|---|---|---|
| The redesign, first | `ui-redesign` | This file |
| Swarm mode, second | `swarm-mode-thr_2bdhhz3uzc` | `docs/handover/swarm-mode.md`, on that branch |

Neither is on main. `ui-redesign` holds all of the redesign: the code, the research, the mockup, the pictures and the briefs. Work on it, or on a branch cut from it and rebased back onto it, never on one cut from main. The commit ids in these files are from before its rebase on main: the local tag `ui-redesign-before-rebase` holds them, and each commit keeps its title on `ui-redesign`.

## 2. The redesign

**The aim.** visor's screens look exactly like the clickable mockup, as whole pages. The user refused a first part that kept too much of the old screens.

**Start here.** Open `docs/research/ui-redesign/mockup/index.html` in a browser, then `pictures/session-page/plan.png` beside it. Then read the file of the part you take.

### What is done

| Part | State | Read |
|---|---|---|
| The research and the mockup | Finished | `docs/research/ui-redesign/README.md`, an index of every file. `build-order.md` holds the slices and their proofs |
| The session page: a task's page, and the sheet of every ask | Built. The last fixes were seen by no gallery run and no review | `session-page.md` |
| The sidebar | Half built: the new rows and groups are drawn, the chief's row is not finished, its box is not there | `sidebar-overview.md` |
| The Overview | Not begun on the screen. Its sentences and its order are in the code | `sidebar-overview.md` |
| The chief's page and the Decisions page | The chief's page is built. The Decisions page: a brief, no code | `todo-chief-decisions.md` |
| The Reviews page and the Messages page | A brief, no code | `todo-reviews-messages.md` |
| The rules of the one list | A brief and a reading of the code, no code | `todo-rules.md` |

**The first fix:** `bin/ui-gallery --fast sidebar` fails on one line, "name room", so `bin/check` fails too. `sidebar-overview.md` says how to fix it.

### What is left, in order

1. **The first fix above.**
2. **The session page finished**, compared as whole pages, then walked by the user on the second visor.
3. **The sidebar and the Overview.**
4. **The chief's page and the Decisions page.**
5. **The Reviews page and the Messages page.**
6. **The rules of the one list.**

When main moves, rebase the branch on it, and never merge main in: settle each conflict in the commit it belongs to, keep the redesign's screens and what main's change meant, and run again only the checks the rebase reaches. Run the whole check once, and give the user one report. Its Accept lands the branch on main, and that Accept is the user's own. **Delete `docs/handover/` before that.** `docs/research/` stays. Section 3 goes with the folder, so keep its text for the swarm: `git show <the commit before the delete>:docs/handover/README.md`.

### Left for later

Not part of the order above. The slices are in `docs/research/ui-redesign/build-order.md`.

- **3.4**: the usual time of a wait, and the reminder already written once it is late.
- **3.5**: the question as the notification's title.
- **4.3**: a press that can be taken back until Claude finished what it set off.
- **4.4**: handing one kind of decision to the chief, inside limits. The Decisions page shows the kinds before that, with no switch.
- **4.5**: the offer to hand a kind over, after an answer.
- **4.6**: a merge that waits for a named reader, and the chief that starts the fix when main fails its check.
- **4.7**: an idea said in passing and kept for later, and the first day's page.
- **The names of Slack channels.** visor's Slack app lacks the `channels:read` and `groups:read` grants, so a message names its people and its time, never its channel. The grants are the user's to give.

### What binds every part

- The mockup is the target: its presses, its words, its colours, its corners and its spacing. A difference that needs a fact the record lacks goes on a list, with its reason.
- Three of the user's earlier rulings change. They chose the mockup on two of them on 24 December: no bar of four parts and no ticket status on a row, and the seven days one press away while something waits. The third, a page that opens on what waits, is built, and gate 1 of `build-order.md` asks them to confirm it.
- The usage part of the Overview stays, by the user's word.
- Pictures of whole pages beside the mockup are the proof, never of parts.
- After a fix, a run goes on from what failed. What passed runs again only when the fix changed a file it reaches. No last run of everything only to confirm.
- This repo is public: no client, no colleague, no ticket, no real task, no path of a home folder. The samples are the bakery of `ui-gallery/seed`.

## 3. Swarm mode, only once the redesign is on main

Swarm mode is one task that several sessions build at once, under one lead. Its rules are built and tested, its screens are not begun.

1. **Rebase `swarm-mode-thr_2bdhhz3uzc` on the new main.** `git merge-tree` found conflicts with `ui-redesign` in ten files on 24 December, and the redesign's later work can add more:
   - `WORKFLOW.md`
   - under `bb-plugin-visor/app/`: `BuiltTab.tsx`, `PlanTab.tsx`, `TaskMove.tsx`, `sections.ts`. The redesign's version holds. The swarm changed a few lines in each: put back only what the new screens still need.
   - under `bb-plugin-visor/`: `domains/decisions/index.ts`, `domains/plan/index.ts`, `model/built.ts`, `read/queue.ts`. Both changes hold: join them.
   - `bb-plugin-visor/test/parts.test.ts`: each branch made its own file of that name. Keep both, and give the swarm's another name.

   To see them again: `git merge-tree --write-tree --name-only origin/main origin/swarm-mode-thr_2bdhhz3uzc`.
2. **Read `docs/handover/swarm-mode.md`** there: the agreed definition, the user's answers, and what no test has shown.
3. **Step 8, its screens, on the new UI.** That file lists step 10 first. The user's later word puts the screens first.
4. **Step 10**, a swarm to each ending on the practice bb, then one review, the whole check, the report and the user's Accept.
5. **Step 11**, one real swarm of two small parts, after the landing.

**The commit in the dotfiles is optional.** The swarm has one commit in the user's private dotfiles repo, on a branch of the same name, and that branch can be absent on this laptop. Without it all works, but a landing runs the whole check a second time. When the branch is absent, make the change again in `~/.config`:

- `bb-layer/bin/land-on-main`, in `land_one`, at the stage "Check": after the `BB_CRUNCH` case, when the head after the rebase equals `BB_CHECKED_HEAD` (the full commit id the plugin gives), say that the check already passed on it, and do not run it. Any other head runs the check. Say so in the script's header too.
- `bb-layer/bin/land-on-main.test.sh`: unset `BB_CHECKED_HEAD` at the top, and add two cases. The commit the check passed on lands, with a check that would fail. The same with main moved runs the check, and does not land.

## 4. What the laptop needs

Run these from the repo's root, before the second visor or a comparison.

| What | Check | When it is missing |
|---|---|---|
| bb, with the visor plugin | `bin/setup-bb --check` | `bin/setup-bb` |
| Node 24 | `node -v` | `fnm install 24 && fnm default 24` |
| The packages of the plugin and the gallery | `./.bb-env-setup.sh`, which also installs them. bb runs it in each new worktree | The same command |
| Google Chrome | `ls -d "/Applications/Google Chrome.app"` | `brew install --cask google-chrome` |
| ImageMagick | `magick -version` | `brew install imagemagick` |
| Python 3 | `python3 --version` | `brew install python` |
| The theme tokyonight in the daily bb | `bb theme show --json`, its `themeId` | `bin/setup-bb` links the themes, then `bb theme set tokyonight`. It changes the user's own bb: ask first |
| The leak check, private to the user | `ls ~/.config/bb-layer/bin/leak-check` | Bring the dotfiles up to date. Until then, push nothing |

The first laptop ran bb 0.52.0 and Node 24.22.1.

## 5. The second visor and the comparison

The second visor is another bb beside the daily one, with sample tasks and no real system.

- **For the user's walk:** `bin/gate-bb start`, then http://127.0.0.1:38970. It holds five harmless samples. `bin/gate-bb remove` deletes it.
- **The session page beside the mockup:** `docs/handover/session-page/compare.sh start`. It writes each page to `/tmp/visor-session-page/cmp`, and what a script measures as different to `m1440.txt` and `m390.txt` beside it. After a change: `SEED=1 docs/handover/session-page/compare.sh`. Press no message there: these samples are not the harmless ones.
- **The sidebar and the Overview beside the mockup:** the commands stand at the end of `sidebar-overview.md`.

The second visor takes the theme of the daily bb. The comparisons were made in tokyonight: in another theme the colours differ from the mockup's.

## 6. The pictures

All show the sample bakery. They are a record of 24 December, and the scripts draw newer ones.

| Folder in `pictures/` | What it shows |
|---|---|
| `session-page/<kind>.png`, `<kind>-phone.png` | One task's page for each kind of ask, and for a task that works, waits or is done. On a laptop the mockup is above and visor below. On a phone the mockup is on the left. The sidebar in them is the old one |
| `session-page/today-second-mockup-*.png` | A plan and a report in three columns: the old visor, an early draft of the redesign, the mockup. The middle one is the first part the user refused |
| `sidebar-overview/` | The choice the user made: `-today` against `-mockup`, for the rows, the Overview on a laptop and on a phone |
| `overview-mockup/<scene>-<width>.png` | The mockup's Overview: a normal day, one ask, nothing waiting, back after hours, visor not reading, a first day, everything at once, the seven days, and "Since you left" |

The other screens of the mockup beside the old ones are in `docs/research/ui-redesign/pictures/before-after/`.

## 7. To change the mockup

`docs/research/ui-redesign/mockup/index.html` is built from `scripts/mockup-source/`: `one-frame/` holds its screens, words and styles, `kit/` the samples of bb's window, its icons, its font and its theme. After a change:

    node docs/handover/scripts/mockup-source/build.mjs docs/research/ui-redesign/mockup/index.html

Built from these sources on 24 December, the page is the same file byte for byte. `session-page/mockup.html` is a copy of it: copy the new one there too.
