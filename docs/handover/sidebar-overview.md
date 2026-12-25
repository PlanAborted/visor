# Hand-over: the sidebar and the Overview of the redesign

Written on 24 December 2026. The work goes on from another laptop, whose bb holds no task record. This file, the commits and the branches it names are all there is.

**The aim.** The sidebar's list and the Overview look like the mockup. Each row says in one plain sentence what a task needs, and the user answers the first ask on the Overview itself.

**The branch.** Everything is on `ui-redesign`, by the user's word: "I want everything contained in the ui-redesign feature branch". The sheet's work was merged first, then this one. The mockup is `docs/research/ui-redesign/mockup/index.html`. Beside it are the table of 76 states (`state-machine.md`), the slices (`build-order.md`) and what bb allows (`what-bb-must-allow.md`).

**Half built.** The sidebar draws the new rows and groups, and the chief's row has no star, no age and no last act. The box that writes to the chief is not there. The Overview is done, its two pages included.

## Done

| Commit | What it gives |
|---|---|
| 336a9e3 | One sentence per state: `rowSaid` in `read/row.ts`. `test/row.test.ts` holds the 76 states of `test/support/states.ts`. `moveOf` no longer asks for a withdrawn plan while Claude writes it again |
| 535777d | One order: `read/order.ts` (`inOrder`, `whyFirst`, `whyFirstText`, `blockedUnder`). Urgent, then stopped, then what blocks another task, then the longest wait. What the chief may still answer comes last. Each rule was taken out once, and a test went red |
| 3a2ee17 | `visor_ask` requires `short`, the question in three to six words. The row shows it. An older question shows its own words, and an interview question its title |
| the "wip" commit after it | The new rows, groups and chief's row: `app/TaskList.tsx`, rewritten, and `app/ui/TaskRow.tsx`, new. Typecheck, lint and the touched tests pass. The gallery run fails on one line, below |

## Broken now

1. **`bin/ui-gallery --fast sidebar` fails on "name room"**, so no stamp exists and `bin/check` fails. `checkNameRoom` and `sidebarList` in `ui-gallery/fast.mjs` measure a name's room up to the end of its row. The age now stands on that line, so the measure is too wide (222 px at 14 px, when the name has less). Subtract the fact (`data-row-fact`) and its gap, measure only `[data-task-row=asks]`, then commit the `name-room.json` the run writes. The run writes a wrong one until then: put it back with `git checkout`.
2. **The new room is narrower than today's**, so `visor_begin` will accept fewer characters. At 390 px, "Export prices as a PDF" takes two lines. A name that does not fit wraps on a row that asks. The mockup cuts it instead.
3. **The chief's star is not drawn** in the gallery's captures. The cause is not known: check first whether the gallery's stand-in for bb draws the icon `Star` at all.

## Left, in order

1. **Finish the rows.** Fix the three points above. Draw the mockup's own sample tasks beside the mockup, and write the script that compares sizes, spacing, corners and colours. `short` is missing from the sample questions of `ui-gallery/seed/base.py` and `extreme.py`.
2. **Finish the chief's row and add its box.** The row needs the chief's last act and its age: the newest of the tasks it started (`task.phases[0].at` of its children) and the decisions it took (`useRecords`, `by` is `chief`). `ChiefLine` takes both already, and `ChiefRow` passes an empty age. The box "Start or ask anything..." writes to the chief's thread with `useSay(chiefId, "steer-if-active")`. Build it from `useTell` in `app/ui/Stages.tsx`, at the mockup's small size (`.tl1`). It hides while the chief's own page shows. Prove it on the second visor: a typed line reaches the chief's thread.
3. **Remove what the new rows left unused**: `itemsThatFit` in `read/sidebar.ts` with `test/rowfit.test.ts`, `FoldHeading` in `app/ui/Choice.tsx`, the checks in `ui-gallery/checks.mjs` of `data-move-line`, `data-row-count`, `data-row-track`, `data-pulls` and `data-pull`, and the key `work:on-you-open` and its like in `ui-gallery/states.mjs`.
4. **One reason on the sheet too.** `useFirstBecause` in `app/TaskPage.tsx` calls `queueOf` without the levels and keeps its own rules. Pass `useRanks().ranks`, and use `whyFirst` and `whyFirstText`. `useBlocks` in `app/chief.ts` can read `waitersOf`.
5. **Compare the whole sidebar with the mockup**, at 1440 and 390 px, in the user's own theme, and send the pictures with the list of differences.
6. **Open the Overview on the first ask**: the line of the day, then the first ask on its whole sheet, answered in place. On a phone: the line of the day, the first question, then the list. With one ask only, its whole sheet.
7. **Say when nothing waits or nothing is read, and keep the usage.** The last good read of each source must be kept. No screen says that nothing needs the user while the server is down.
8. **Compare the whole Overview with the mockup**, the same way.
9. **Last: the page "Since you left".** The end of the last visit is kept on the server, so the laptop and the phone agree. The gap that starts a new visit is a named constant with its basis beside it: the research gives no number.

## What the user decided

- Both rulings follow the mockup (24 December, answer to "Do the rows and the Overview follow the mockup on both points?": "Follow the mockup on both."). The rows hold no bar of four parts and no ticket status. The seven days stand one press away when something waits, and are the page when nothing does.
- The usage stays: "I also want to make sure I don't lose the usage part on the overview page, it's really useful" (24 December). The plan: a slim strip on the line of the day at a desk, one row at the end of the list on a phone, and a press opens all of it. The mockup's warning sentence comes on top.
- The first part of the redesign was refused because it looked too much like the old screens. Whole pages beside the mockup are the proof, not parts.
- The chief's order of landing, set today and then replaced by this hand-over: the session page first, then the sidebar and the Overview, then the other pages. "Since you left" is the one that waits.

## Rules of the work

- `app/ui` belongs to the sheet's work: a new file there is fine, a change to its lines is agreed first.
- Another piece of work, "Nobody on it", holds the rules of slices 2.4 to 2.6. It shares `read/move.ts`, `read/queue.ts` and `read/sidebar.ts`: small changes only. `LATER_RULE` in `test/row.test.ts` names the 7 states whose group those rules change.
- Until slice 2.6, the Overview never says "Nothing needs you" while a Slack conversation waits. A quiet line says how many wait and opens Messages.
- When main moves, rebase the branch on it, and never merge main in (`README.md`, section 2).

## The differences, one by one

State: **done** is built and seen in a capture, **built** is in the code and seen in none, **part** is not finished, **open** is not begun.

### The sidebar

| # | The mockup | State | Where |
|---|---|---|---|
| 1 | "Needs you" and a count, no subgroup | done | `app/TaskList.tsx` |
| 2 | A row that asks has two lines: name and age, then one sentence. At least 52 px high | done, sizes not compared by script | `app/ui/TaskRow.tsx` |
| 3 | Any other row has one line of 32 px (44 on a phone), its fact hidden when it does not fit | done for Done, For later and Other threads. **Changed for Working and Waiting**: two lines, as the fact, which says who has the task, did not fit beside most names on a phone | `app/ui/TaskRow.tsx` |
| 4 | Plain sentences: "Plan ready, 2 choices", the question itself, "A command for staging" | done | `read/row.ts` |
| 5 | No bar of four parts | done | `app/TaskList.tsx` |
| 6 | No ticket key, status, pull request number or step count on the row that asks. The key is in the row's tooltip | done, tooltip not seen | `app/TaskList.tsx` |
| 7 | An age on every row that asks | done | `sinceOf` in `read/overview.ts` |
| 8 | The sheet's marks | done for a row that asks, built for the others | `app/ui/TaskRow.tsx` |
| 9 | A red mark on a stop, and "Not merged: ..." | done | `isStop` in `read/row.ts` |
| 10 | A blocked task stands indented under what blocks it | built | `blockedUnder` in `read/order.ts` |
| 11 | One order, and the row on the Overview's sheet is marked | done | `read/order.ts`, `app/shown.ts` |
| 12 | The chief with no box and no count: name, age, last act | part: no age, no last act, no star | `ChiefRow` in `app/TaskList.tsx` |
| 13 | "Start or ask anything...", which writes to the chief | open | `app/TaskList.tsx` |
| 14 | Quiet headings. Needs you, Working and Waiting do not fold | done for Needs you, built for the others | `GroupHead` in `app/ui/TaskRow.tsx` |
| 15 | "For later" with a count, "Done" with an arrow that opens its page | part: Done still unfolds in place, with a count | `app/TaskList.tsx` |
| 16 | The selected row in a quiet grey | built | `frame.chosen` in `app/ui/tokens.ts` |
| 17 | No group at all when nothing waits | built | `app/TaskList.tsx` |
| 18 | A failed read: "Needs you ?", "Not known since 15:31", the rest greyed | done | `app/TaskList.tsx` |

### The Overview at a desk

| # | The mockup | State | Where |
|---|---|---|---|
| 19 | "Since 12:10: 6 done, the chief decided 4 for you", which opens its page | done | `app/OverviewPage.tsx`, `read/home.ts`, `domains/visit` |
| 20 | The first ask on its whole sheet, answered in place | done | `app/WaitsOnYou.tsx` |
| 21 | Why it is first, at the right of the sheet's first line | done | `useFirstBecause` in `app/chief.ts` |
| 22 | No box "Stuck or at risk". Main that fails its check is a row in Working when a task fixes it | done. **Changed**: with nobody on it, the red main is bold words in the line of the day | `read/faults.ts` |
| 23 | A warning when the usage runs out | done. The usage stands at the end of the line of the day, in a row of the phone's list, and whole on the page of the 7 days | `app/Week.tsx` |
| 24 | The seven days are the page when nothing waits, and one press away when something does | done. **Changed**: the 7 days also hold the usage, what landed each day and the tasks that ended | `app/Week.tsx` |
| 25 | "Nothing needs you", and when each source was last read | done. **Changed**: it gives GitHub's own age, as GitHub is read each 30 minutes | `app/OverviewPage.tsx` |
| 26 | "What needs you now is not known", with the last good time and "Read again" | done, also on the list and the chief's pane | `useBlindSince` in `app/live.ts` |
| 27 | The page "Since you left" | done. The chief's decisions stand in one list, with no heading for each kind | `app/OverviewPage.tsx` |

### The Overview on a phone

| # | The mockup | State | Where |
|---|---|---|---|
| 28 | The line of the day, then the first question in 22/28 | done. **Changed**: the question stands on the words' edge of the rows under it | `app/ui/Home.tsx` |
| 29 | "Also need you", Working, Waiting, Done, For later and Other threads on the page | done. **Changed**: Working keeps each row, as the user asked to read what each task does | `TasksUnder` in `app/TaskList.tsx` |
| 30 | One amber press at the foot, with the reason over it | done | `app/OverviewPage.tsx` |
| 31 | With one ask only, its whole sheet on the page | done. It keeps the whole sheet when a second ask comes while the user answers | `app/OverviewPage.tsx` |
| 32 | A chart and a chat in the title bar | done. bb's own x and panel button stand beside them, and the way back is a row on the page | `OverviewPresses` in `app/OverviewPage.tsx` |

### What stays different, and why

- bb draws the icon rail, the top, the foot and the width of the sidebar, its drawer on a phone, a thread's menu and its jump keys. It adds an x and a side panel button in the title bar.
- bb gives no time for a thread that holds no task: its row says "new reply" or nothing, where the mockup says "2 h ago".
- A late wait says who has it and since when, and not its usual time, which comes with a later slice.
- A stop names the stage that failed ("Not merged: the check fails"), where the mockup names the cause.
- A paused task stands in For later since 24 December, and nothing of it is in Needs you.
- "Claude stopped at step 3 of 5" stays in Needs you for a task the chief did not start, until slice 2.4. The other groups that slices 2.4 to 2.6 change are in `LATER_RULE`.
- The first run, with no task yet, has no page of its own: the Overview says that nothing needs the user.
- Ideas are not stored, so For later holds none.
- "Decide it myself" opens the Decisions page until slice 4.2.
- A row no longer counts the other asks of its task ("+1"), and the queue no longer puts decisions before acts, nor what the chief brought first. The mockup's order replaces both, in the chief's pane too.

## Not shown by any test or picture yet

- The one-line rows, a task under its blocker, For later and Other threads: the run drew them, and nobody opened those captures.
- The new rows beside the mockup with the same tasks, any size read by a script, the user's own theme and the light theme.
- The rows on the second visor or in a real bb: a press on a row, its menu, the jump keys, the tooltip.
- The whole check (`bin/check`), the full test suite, and the reviews. None ran on this part.

## How to run it

From the repo's root, after `npm ci` in `bb-plugin-visor`:

- One test: `cd bb-plugin-visor && node --import ./test/support/ts-resolve.mjs --test test/row.test.ts`. Typecheck: `node_modules/.bin/tsc --noEmit -p .`. Lint: `npm run lint`.
- The sidebar's captures: `bin/ui-gallery --fast sidebar`. The run prints the folder of its pictures.
- The second visor: `bin/gate-bb start`, then `bin/gate-bb stop`. The head of that file says what it holds. Never press a sample message there.
- The mockup's pictures, every scene at both widths:
  1. `mkdir -p /tmp/mock && cp docs/research/ui-redesign/mockup/index.html /tmp/mock/mockup.html`
  2. `node docs/handover/sidebar-overview/mock.mjs /tmp/mock`
- The same tasks in visor's rows:
  1. `node --import ./bb-plugin-visor/test/support/ts-resolve.mjs docs/handover/sidebar-overview/day-seeds.mjs > /tmp/mock/day.json`
  2. `bin/ui-gallery --fast --sharp --seeds /tmp/mock/day.json sidebar`. This command has not run yet.

In the mockup's code, the rows are `row()` and `groups()`, the sidebar `side()`, the line of the day `dayLine()`, the Overview `sheetHome`, `sheetSince` and `sheetOver`, the phone `phone()`. Its styles are `.t`, `.t.one`, `.t.one.sub`, `.g`, `.chfr`, `.tl1` and `.day`: a later rule wins over an earlier one, and `.ph` is the phone.

This file and its folder go once the work has landed.
