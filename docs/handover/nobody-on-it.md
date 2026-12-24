# Handover: nobody on it (slices 2.4, 2.5 and 2.6)

The rules behind the redesign's one list. No code is written: this task only read. Written on 24 December 2026.

## Done

Nothing is built, and this branch adds this file alone. The build had no agreed intent and no plan when it stopped.

## Where to start from

- The rules build on the branch `sidebar-and-overview-thr_9ws5siamvz`, at 3a2ee17 when this was written, never on main alone. Its commit 336a9e3 gave each state its one
  sentence, and 535777d gave every surface one order.
- The sources are on the branch `docs/ui-research`, in `docs/research/ui-redesign`: `build-order.md` (the slices and their proofs), `state-machine.md` (76 states, six calm
  cases) and `state-machine-rows.md`. Read them with `git show`, never merge them.
- The new laptop needs both branches in git first.

## Left, in order

1. **2.4, a pause and "Go on".** A paused task stands in For later. The plugin sends every resting task on. A second stop on the same step is a red stop that asks.
2. **2.5, nobody on it means Needs you.** The six calm cases, and a stop on the way to main that asks a question.
3. **2.6, one queue.** A colleague's review, a Slack message to answer and bb's own cards stand in it.
4. **The list to show the user.** Run the old and the new rules on the real record, read only: each task that changes group, with its old and new group. The user checks it before
   anything lands. That record lives in the first laptop's bb, so a new bb has no such tasks: ask the user what replaces this check.
5. **Merge the rules into `ui-redesign`**, only once the user says so and the sidebar is on it.

If time runs short, 2.4 and 2.5 go before 2.6.

## What the code does today

Read on `sidebar-and-overview-thr_9ws5siamvz` at 3a2ee17, in `bb-plugin-visor`. Not run.

- **"Go on" for every task.** `chiefSendsOn` in `read/queue.ts` holds only for a child of the chief (`childOf`), and only until `alreadySent` says that move went out once. After
  that, `chiefSteers` gives it to the chief under Automatic, or it is the user's. 2.4 widens this place, and `alreadySent` already tells a first stop from a second.
- **The blocked merge.** `pullWaitOf` in `read/move.ts` returns "blocked" for an approved pull request that a rule blocks, once its checks no longer run. `moveAtRest` puts it in
  the group "waiting", as "Merge: a branch rule blocks" and the repo. This is a real case the user met: approved, every check green, and nobody on it.
- **No review asked.** `pullWaitOf` returns null for it, and `moveAtRest` falls to "no review asked" in the group "waiting".
- **Closed without a merge.** `pullStateOf` returns the group "resting" with "Closed". `state-machine.md` saw the whole task read "Done".
- **A thread closed before it landed.** `finalMoveOf` returns "Closed", and `moveAtRest` puts it in the group "resting".
- **A wait with no link.** `unlinkedWaitOf` in `read/move.ts` already finds it, and leaves out a step that an open wait holds. 2.5 must count only a wait that nothing holds.
- **Already fixed.** `state-machine.md` names a defect: a withdrawn plan asked while Claude wrote it again. That branch of `moveAtRest` now looks at `thread.working`.

## Two points where the sources disagree

- **A wait on a person with no link** (state 66). The table keeps it in Waiting until it is past its usual time. `build-order.md` 2.5 and the user's ask put it in Needs you.
  The usual time is slice 3.4, which is out of this work.
- **A thread closed before it landed** (state 1). The table puts it in Done, as "Ended by you". The proof of 2.5 wants all six calm cases in Needs you.

## What no test has shown

Everything above: no test was written and none was run.

## The decisions that bind the work

From the user, or from the ask they approved:

- A task that nobody works on always shows under "Needs you".
- A paused task moves to "For later".
- "Go on" by the plugin never answers a question, never presses a Go, and never resumes a task the user paused, stopped or deferred. Two stops on one step is the limit.
- A Slack message or a review enters the list to be read and decided. No rule sends or posts anything.
- No layout: `app/` belongs to the screens' work, except a word that a rule needs. Slices 3.4, 3.5 and milestone 4 are out.
- Each slice is its own commit, with a test that fails before it, so that one can be taken back alone.
- Done when a test gives each of the six calm cases and each new rule its row, in the right group and with its sentence, and the user has checked the list of tasks that change group.
- No Built report before the user says so: its Accept lands on main. The merge into `ui-redesign` is fast-forward only, never forced, never pushed.
- While building: the typecheck, the lint and the touched tests by name, not the full check.
