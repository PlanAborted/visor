# Hand-over: the session page (a task's page and every ask's sheet)

Milestone 1 of the redesign. The bar is the mockup: `docs/handover/session-page/mockup.html`. Nothing of this is on main.

## What is done

| Part | Commits |
|---|---|
| Every kind of ask on one sheet (question, command, intent, plan, report, answer, open, post, send, merge), with a one-way act ticked first | up to `7d6e3ee` |
| The sheet drawn from the mockup's sizes, corners and colours | `9fd0a93`, `888943e` |
| The whole page: stages, purpose, box to Claude, calm sheets, chat beside the sheet, the phone's own layout | `071844d`, `f004058` |
| Presses always in view in a side pane, questions to come, the sheet edge to edge on a phone | `11e65ef`, `9af70b3` |
| The fixes of two reviews, with this file | the commit that added this file |
| The revised mockup: what the user can do with a task in one menu behind three dots; a press taken back until Claude finished what it set off; the phone's touch on a press; only what changed on a report or a plan that comes back; a decided ask that stays in place, with the way back and the next ask | `ca76a70` to `7013aa6` |

The bar for those last parts is the revised mockup, `docs/research/ui-redesign/mockup/index.html`, Revised. Their code: `app/TaskMenu.tsx` (the menu), `app/AskedSheet.tsx` with `read/did.ts` (a decided ask, `DecidedSheet`, `DidBar` and `NextPress` in `app/ui/Sheet.tsx`), `read/changed.ts` (what changed, from the field `before` of a report and a plan), `app/ui/touch.ts`. A landing on main and a one-way act are never taken back.

The fold, open (the user's walks of 24 December: first "when expanded we can't distinguish what's what", then "no jumping is allowed, and no out of nowhere borders, make it leaner"): the row is the same open and closed, its content slides out quieter and smaller under it, and nothing above it moves. "Everything behind this" is gone: each part is a plain row at the end of the sheet. In a diff of several repos, a repo is a heading over its files. A fold never stands in a fold of a fold. `Fold` and `Behind` in `app/ui/Fold.tsx`, `FoldDepth` for what stands inside, `HoldPlace` for the page that stays still when a fold shuts at its end. The gallery opens and shuts each part alone (`shootParts` in `ui-gallery/fast.mjs`) and measures it closed, half open and open (`measureFold` in `ui-gallery/checks.mjs`).

Where the rest of the code is: `app/ui/Sheet.tsx`, `Stages.tsx`, `Letter.tsx`, `tokens.ts` (`sheetType`, `sheetInk`, `frame`, `corner`), `app/asks/*` (one file for each ask), `app/StageSheet.tsx` (the calm sheets), `app/TaskPage.tsx`, `app/ListTab.tsx`. The words come from `read/pullsheets.ts`, `read/sheets.ts`, `read/parts.ts`, `read/wait.ts`. All paths are under `bb-plugin-visor`.

## What is proven, and what is not

- Two reviews of the whole diff are done, and their fixes are in. Each fix has a test that failed once without it: a merge into the branch the sheet named, a command whose target is read again at its press, a text or a question that changed since the user read it, a revised plan that starts from what the user took.
- All test files pass, and so do the type check and the lint.
- The user has not walked the second visor yet: that is gate 1.

## What is left, in order

1. Gate 1: the user walks the five samples (`bin/gate-bb start`) and says whether a task's page opens on what waits.
2. Rebase the branch on main when main moves. `docs/handover/` is deleted before the branch lands.

## What still differs from the mockup

A limit of bb: its title bar keeps its X, its panel button and, on a phone, its menu in place of the back arrow.

| Difference | Why, and the file to change |
|---|---|
| Plan: no line under a choice, no words beside "Not checked" | No field in the plan. `model/plan.ts`, then `app/asks/plan.tsx` |
| Plan: the row of a one-way step also names the system it changes | On purpose: the user must read it. `app/asks/plan.tsx`, `Steps` |
| Plan: its folds have other names | `app/asks/plan.tsx`, `Background` |
| Report: "Not checked." with no reason, no "about 7 min" | No field in the report. `model/built.ts`, `app/asks/built.tsx` |
| Merge: the commit, where the mockup says when the checks passed and which release holds it | The tick holds for that commit alone. `read/pullsheets.ts`, `mergeWords` |
| Open: no words on what was seen for each repo | No field in the draft. `model/drafts.ts`, `app/asks/open.tsx` |
| Message: no "in the shop channel", no "Slack is not read since" | `app/asks/send.tsx` |
| Waiting: no "Usually 5 h", "since 12:40", "Merged at 11:05" | Not in the record. `read/wait.ts` |
| Decided: "works on it now" once Claude read it, where the revised mockup says "starts now" | The page knows that it works, not when it starts. `app/AskedSheet.tsx` |
| A report that came back keeps its counts under the question, and has a second fold for the diff | The diff did change. `app/asks/built.tsx`, `ChangedRows` |
| Decided: Next reads "More on this task" when the same task still asks in another stage | The mockup shows no such case. `app/AskedSheet.tsx` |
| Decided: an ask that takes the stage again at once replaces the decided sheet | A waiting ask is never hidden. `app/AskedSheet.tsx` |
| Done: who merged and the release; no "Every check that ran" line; "Ask for a change" is not built | `app/StageSheet.tsx`, `PastSheet` |
| A closed task has no box to Claude, and says to unarchive the thread | bb sends nothing to an archived thread. `app/ListTab.tsx` |
| Intent: where a line comes from shows only when a ticket's criterion has the same words | `app/asks/answer.tsx` |
| Question: a settled question keeps its short name, the answer beside it | `app/asks/answer.tsx`, `DecidedRow` |
| Answer: "Claude plans it and starts", where the mockup says the user reads the plan first | The mockup's words would be untrue. `app/asks/agree.tsx` |
| Intent: "only if it is heavy or holds a choice of yours" | The same reason. `app/asks/answer.tsx`, `PLANS` |
| "Research" in place of "Build" on a task that only answers | `read/workflow.ts` |
| "All that is recorded here" is one more closed line on calm sheets | No record is lost. `app/StageSheet.tsx`, `WholeRecord` |
| The sheet's ground measures 24 24 32 against 28 28 40, and its edge 124 100 72 against 128 104 76 | The ground is a gradient over the colour the script reads. Not checked by eye at the pixel. `app/ui/tokens.ts`, `frame.sheet`, `edge.asks` |
| A message has no send back with a note | The mockup has none: the user tells Claude in the box. `app/asks/send.tsx` |
| One press approves a heavy or a one-way plan, where main took two | As in the mockup. `app/asks/plan.tsx` |
| A task marked Later does not say so in the column | `app/ListTab.tsx` |
| Open: no line for a missing pull request template. Merge: not whom it reaches | `app/asks/open.tsx`, `app/asks/merge.tsx` |
| Question: no "What bears on it" under an interview question | `app/asks/answer.tsx` |
| The column's dragged width and the selected row are not kept | `app/TaskPage.tsx` |
| Plan: one fold for each choice, "In Claude's exact words" | `app/asks/plan.tsx` |
| A new task's name holds about 18 plain characters, not 21 | Its room is measured beside its age. `domains/tasks/name.ts` |
| A step of the user's: what shows it is done and the task's steps, with no "How" list and no "I cannot do it" | No field in the step, and the box to Claude takes the words. `app/StageSheet.tsx`, `MoveSheet` |
| A stopped landing: "Let Claude fix it" or "Try again as it is", and how far it got, with no choice of its own and no colliding lines | No field in the landing. `app/asks/built.tsx`, `StoppedSheet` |
| An update: the text now and after, side by side, with no "One sentence is new" and no press to edit it | No field in the draft. `app/asks/merge.tsx`, `DiffersSheet` |

Differences of the samples alone: the command prints a line, so its words differ; the sample repos hold no code, so no size of a diff shows; no ticket move shows, as the second visor has no tracker (one would reach the user's real one); the chief decided nothing there; a session at work cannot be shown, so look at `working--task--page.png` of the fast gallery.

Departures the Built report must list: with several asks in one stage only the first shows; the ticket's full title and the task's tier left the column; the merge no longer says when GitHub was read; the sheet that opens pull requests says "The project's check passed" and not the check's output; "A revert undoes it" also stands on work that lands on main, as in the mockup; small stage rows are 36 px on a phone, under the house's 44; a command takes a note only with Do not run it; the first of two presses became a tick.

## Decisions that bind the work

- The page must look exactly like the mockup: no text the mockup lacks, its presses, colours, rounded borders and spacing. This is the agreed scope, never new scope.
- Keep the Usage part on the Overview.
- The sidebar's list is not part of this work.
- The user walks the gate on their laptop, not on an address shared outside it.
- The chief: the main button takes the mockup's yellow; "Leave this one out" on an open and "Is it true?" on a message are in; start nothing the mockup does not show; a difference that needs a new fact in the record goes on the list.
- After a fix, run only what failed. No last run of everything.

## The second visor and the comparison

- `docs/handover/session-page/compare.sh start` starts it from nothing with every sample, at http://127.0.0.1:38970, and writes each page beside the mockup to `/tmp/visor-session-page/cmp`. The header of the script says the rest.
- After a change: `SEED=1 docs/handover/session-page/compare.sh`.
- `extra.mjs` (light theme, chat, the phone's column, the Overview), `press.mjs` (folds and small rows) and `stage-mock.mjs` (the mockup's stage sheets) take the same first two arguments, the checkout and the data folder that `bin/practice-bb data` prints with `PRACTICE_PORT=38970`, and write to the folder `OUT` names.
- For the user's walk, start it with the five harmless samples alone: `bin/gate-bb start`. A message pressed on the other samples would go to Slack.
- `bin/gate-bb remove` deletes it.
- One test file: in `bb-plugin-visor`, `node --import ./test/support/ts-resolve.mjs --test test/<name>.test.ts`.
