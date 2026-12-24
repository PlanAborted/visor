# Handover: swarm mode (2026-12-24)

For the session that goes on from another laptop, with no task record of this work. How the code works now is in `WORKFLOW.md` (the entry *A swarm*) and `bb-plugin-visor/docs/adr/0003-swarm-mode.md`: read both first. This file holds only what they do not. Delete it in the last commit before the landing.

## State

- Visor: branch `swarm-mode-thr_2bdhhz3uzc`, on `origin/main` as of 2026-12-24. Nothing is pushed by this session, nothing is merged.
- Dotfiles: a branch of the same name, one commit on `master`, not pushed either (last section).
- The intent and the plan (heavy tier) are approved by the user. A new task record can state the intent below as agreed: do not interview the user again.
- No code is half done. Steps 1 to 7 and 9 are done, 8, 10 and 11 are open.

| Step | Commit |
|---|---|
| 1. Start a swarm as one task whose plan is the split | `plugin - start a swarm as one task whose plan holds the split` |
| 2. Start the parts under the lead, five at most | `plugin - start a swarm's parts under its lead, five at most` |
| 3. Send each part's questions and report to the lead | `plugin - send each part's questions and report to its lead` |
| 6. Follow words, pauses and changes through the swarm | `plugin - follow words, pauses and split changes through a swarm` |
| 7. End a swarm in one pull request draft for each repo | `plugin - build a swarm's parts in several repos, and end it in one draft for each` |
| 9. Write how a lead and a part work | `plugin - write how a swarm's lead and its parts work` |
| 4. Run the whole check once at the end | `plugin - run a swarm's whole check once, with its lead's report` |
| 5. Let visor's land command skip a check that already passed | in the dotfiles (last section) |

## What is left, in order

1. **Step 10, on the practice bb. Not started.** One swarm of two parts lands on main of a sample repo, and one ends in a draft for each of two sample repos. Use `bin/practice-bb` with a `PRACTICE_PORT` of its own. It has to settle the unproven points below.
2. **Step 8, the screens. Waits for the UI redesign to be on main.** The gallery shows the split, the work, a question and the report, at laptop and phone width, with a row for each part to the end. Files named in the plan, which the redesign can move: `app/TaskList.tsx`, `app/sections.ts`, `app/asks/plan.tsx`, `app/asks/built.tsx`, `read/sidebar.ts`, `read/workflow.ts`, `ui-gallery/fixtures.mjs`. Details below.
3. **The gallery.** `app/` changed in steps 1 and 3, so the landing needs a `bin/ui-gallery` run that passed on this UI. This session's record names no such run.
4. **One full review of the whole diff**, then one Built report, the user's Accept, the landing.
5. **Step 11, after the landing.** A real swarm of two small parts on the user's own bb: the list shows both parts under the lead, the whole check ran once, one report landed on main.

### Step 8: what the screens must do

- `sidebarGroupsOf` (`read/sidebar.ts`) draws no closed helper today. A part closes at its merge, so it must draw the closed parts of an open lead.
- `body.split` is dropped in `app/sections.ts` until this step draws it.
- `visor_swarm_decide`'s description promises that the user can take back a lead's decision. It is not built: `overrule` in `domains/chief/state.ts` takes only a decision by `chief`, and bringing a part's item to On you would put it in a queue that skips parts.
- `WORKFLOW.md` gets its lines on the screens in this step.

The mockups do not travel. The user agreed to them with one change: every part keeps its own row to the end, with no fold. What they showed:

- **List.** The lead's row reads `2 of 4 in`. Under it, indented, one row for each part: the working ones first with `step 2 of 3`, then the ones that are in, with a check mark and `in`. A part that waits on a question reads `your answer`.
- **The split.** Title `Start these 4 parts?`, then "They are built at the same time, on one branch of their own. Main does not change until you accept the whole." A row for each part: what it builds, what it changes, what it waits for. Then how it runs: up to 5 at once, the whole test run once at the end, one report. Buttons: `Start the 4 parts`, `Ask for changes`.
- **The work.** `A swarm of 4 parts, for 1 h`. Sections: *The parts* (state, step, time, or "On the branch since 14:55"), *What is left after them* (the whole test run once, the fixes and their review, the one report), *Decided for you* (each with `Decide it myself`). Footer: "Nothing here needs you. One report comes to you once the 4 parts work together." The task's own list shows the parts under its Build row.
- **A question.** Under the swarm's name, saying which part it comes from, with the options and their effects, and *Meanwhile*: which parts go on.
- **The report.** `Accept <the work>, with 3 of 3 requirements checked?` Sections: *What you asked for* (the unchecked first), *Differs from the split*, *Decided for you*, *The whole test run* (what it found, what came of it), then folds for the parts, the diff and the steps to try it. Buttons: `Accept it`, `Ask for changes`. "The whole branch lands on main, in one go."

## What no test has shown yet

- Whether bb asks `agents.configure` again at each turn, so that a lead started before its record says it leads gets the `visor_swarm_*` tools.
- Whether bb takes a child thread in another project than its parent's, which a part of another repo needs.
- A lead's real Built report over two repos: the test set that record by hand.
- The skipped check, end to end, with the plugin and the real `land-on-main`: each side has its own tests only.
- How a swarm looks on any screen, and how much usage five parts take together.

Proven on a practice bb: bb starts a session from a branch that only the laptop holds.

Last test runs, 2026-12-23 and 24: for step 4, 1685 of 1685 tests passed in the 136 test files the change reached. Type check and lint passed again at this handover. The whole check has not run on the branch.

## The agreed intent

A large piece of work becomes one swarm: one task whose session leads it at high effort, with up to five sessions at once shown under it, one branch where their parts meet, and one report. The user asks for a swarm, or says yes when the chief proposes one. The user approves the split and accepts the finished work, or the chief does under Automatic. On a work ticket both stay the user's, and so does opening its pull requests. Between those two moments the lead answers its parts and takes their work in, with Automatic On or Off. It asks the user only what a revert does not undo, or what changes the intent.

Done when:

- One real swarm of two small parts runs in the user's bb: a lead starts it, each part keeps its own row under it to the end, both parts meet on one branch, and one report lands the whole on main.
- The whole test run comes once, on the finished branch. The lead then fixes until everything passes, running again only what failed.
- The pull request ending is shown on a practice project, up to the drafts, one for each repo. The first work swarm confirms it.
- Words the user writes to one part are followed at once, and the lead is told.

## The user's answers

| Question | Answer |
|---|---|
| What starts a swarm? | The user asks for it, or the chief proposes it in one line and the user says yes. It never starts on its own. |
| Does the user approve the split before a part starts? | Yes, but the chief can approve it under Automatic. |
| Once the split is approved, does the lead decide reversible questions and merge its parts, with Automatic Off too? | Yes. The approved split is the leave for this one swarm, whoever approved it. What a revert does not undo, or what changes the intent, still comes to the user. |
| Who accepts the one report? | The user, or the chief under Automatic. |
| What happens when the user writes in a part's thread? | The part follows the words at once, and the lead is told, so it can adjust the others. |
| How many parts work at once? | Five. |
| Who fixes what the last test run finds, and until when? | The lead goes on until everything passes. |
| Which projects does the first version cover? | Both from the start: those that land on main and those that end in pull requests. |
| Do the mockups show it the right way? | Yes, but every part keeps its own row to the end. |
| What must it not do? | Put a part on main alone, open a pull request for a part, ask the same thing from two places, run the heavy tests for each part, or leave a second way to run a swarm. Colleagues see only the finished pull request, one for each repo, once the user opens it. |
| When is it done? | One real swarm of two small parts runs in the user's bb and ends with one report that lands on main. The pull request ending is shown on a practice project, up to the drafts, and the first work swarm confirms it. |
| On a work project, does the lead still decide between its parts? | Yes, between the lead and its parts only. The split, the finished work and the opening of the pull requests stay the user's on a work ticket, even under Automatic. |

Said later, on 2026-12-23, and mandatory: after a fix, a run goes on **from** the test, suite, scene or journey that failed. What passed before runs again only when the fix changed a file it reaches. No last run of everything confirms the end. It binds the sessions that build this too, and the final report says what changed for it.

## The definition

A **swarm** is one task built by several sessions at once. Its **lead** is the task's own session, at high effort. The lead writes the **split**, and the sessions under it each build one **part**. Everything meets on one branch, and one report reaches the user.

### The life of a swarm

1. **Ask.** The user asks for a swarm, or the chief proposes one and the user says yes. A swarm never starts on its own. The chief starts one task: the lead.
2. **Intent.** The lead finds the intent with the user, as every task does. The parts never ask it again.
3. **Split.** The lead's plan is the split: each part, what it builds, the files it owns, the step of another part it needs. The plugin refuses two parts on one file, unless one waits for the other. The user approves it before a part starts, or the chief does under Automatic.
4. **Build.** The plugin cuts the branch and starts the parts in order, at most five at once, inside the session cap. A part plans lightly, builds, runs only the tests it reaches, and has one reviewer.
5. **Merge a part.** The part reports to the lead. The lead merges it into the branch or sends it back. No part's report has an Accept for the user.
6. **The end.** Once every part is in, the lead brings the branch up to date with main. The whole test run, the gallery and the journeys then run once.
7. **Fixes.** The lead fixes until every check passes, each run going on from what failed (the user's rule above). When the same check fails twice on one idea, the lead tests that idea before a third fix. Once all pass, one reviewer reads all the fixes together, and only a finding that changes behaviour or security goes back to the lead.
8. **Report.** One report on the whole: the requirements, each difference from the split that matters, and what the test run found.
9. **Land.** The Accept lands the branch on main: the user's, or the chief's under Automatic. The whole test run runs again only if main moved since. In a project that ends in pull requests, the Accept leads to one draft for each repo, and only the user opens them.

### Who decides what

| What | Part | Lead | Chief | User |
|---|---|---|---|---|
| How its own files are written | decides | | | |
| A choice a revert undoes, inside the agreed intent | asks | decides once the split is approved, Automatic On or Off | | can take it back |
| Merge a part into the branch, send it back, restart it | | decides | | |
| Change the split, same intent | | decides, the plugin checks it | | sees it in the report |
| Change the intent, or a one-way choice | | asks | | decides |
| A command on a real system | none: the split gives it to the lead | asks | | presses Go |
| Pause, defer or stop the swarm | | | on the user's word | decides |
| Land on main | | | accepts under Automatic | decides |

On a work ticket the lead decides the same things. The split, the finished work and the opening of the pull requests stay the user's there, even under Automatic.

### How words and questions travel

- A part's question goes to the lead. The lead answers it, or asks the user once, under the swarm's name. The chief is not in that path.
- The answer goes to the lead, and the lead passes it to the part.
- Words to the chief about a swarm go to the lead. The part follows words typed in its own thread at once, and the plugin tells the lead, so it can adjust the others.

### What the list shows

- The lead has a row, and every part stands indented under it with its own row until the swarm lands. A part that is in reads "in".
- What waits on the user shows once, on the lead's row.

### Wakes and usage

- A part never wakes the chief. The chief sees one task: the lead, with a line for each part.
- The plugin starts the parts, orders them and ends their waits with no lead turn.
- The lead wakes only for a report, a question, or a part that is stuck. What comes while it works reaches it in one notice at the end of its turn.
- Heavy work happens once: one whole test run and one full review, both at the end.

### When something goes wrong

- **A part is stuck or failed:** the lead steers it once, then starts it again from the branch.
- **A part is dropped:** the lead gives its work to another part, or asks the user when a requirement goes with it.
- **A part changed a file it does not own:** the plugin refuses the merge and tells the lead.
- **The split must change:** the lead writes it again. The parts that are in stay in.
- **A usage limit:** each session goes on by itself when the limit lifts.
- **The lead's context is cleared:** the record holds the split, each part's state and each decision, and the lead goes on from it.

### Limits

- The lead takes a place under the session cap only while it works. Each part takes one place.
- The parts take the lead's rank, so the test slots serve them in the lead's order.

### Holding, deferring, ending

- A pause or a deferral of the lead does the same to every part. The lead's return brings them back.
- Ending the swarm closes its parts. The branch stays on the laptop.
- A part alone can be paused: the lead is told.

### What goes

The chief no longer starts a group by itself. A swarm has one way in: its lead.

## Decided by the session, to name in the final report

- A part makes no Trello card of its own. A bb card in a part's thread stays in On you.
- The machine-wide notices on test slots stay the chief's.
- A lead does not answer a part's intent interview.
- Words typed into a part's running turn reach the lead at that turn's end.
- The parts of a deferred lead read held, not deferred. The session cap's pause of a lead does not pause its parts.
- Restart and drop refuse to give up a part's work, unless the lead passes `anyway`. A split that leaves out a started part is refused until that part is dropped.
- The plugin links another repo to the lead by itself.
- A land command gets `BB_CHECKED_HEAD` only when it contains the exact check that passed.

Left out on purpose: a usage limit for each swarm, and a swarm inside a swarm.

## Working on it

- The tests of a swarm are `test/swarm.test.ts` and `test/parts.test.ts`, whose `swarmOn` sets up two real repos. The end's check is in `test/landing.test.ts`.
- One test, in `bb-plugin-visor`: `node --import ./test/support/ts-resolve.mjs --test --test-timeout=150000 --test-name-pattern="<name>" <file>`.
- The reached test files: `node test/support/select.mjs changed HEAD` prints them on its line `test files:`. Run together they take 4 to 6 minutes: edit nothing meanwhile.
- The chief's instructions sit just under their 18000 characters, `SKILL.md` is at its 80 lines and `stages/build.md` at its 40. New text goes in a tool's description or in `stages/swarm.md` and `stages/part.md`.

## The dotfiles branch

`swarm-mode-thr_2bdhhz3uzc` in the dotfiles repo, one commit on `master`: `118bde8e feat(bb-layer): skip the landing's check on the commit it already passed on`.

- `bb-layer/bin/land-on-main`: after its rebase, it skips the check when the head is still `BB_CHECKED_HEAD`, the full commit id the plugin gives. A rebase that moved the head runs the check.
- `bb-layer/bin/land-on-main.test.sh`: two cases, the same commit skips the check and a moved one runs it. The script's test passed.

The two branches land in either order: without this commit the land command runs the check a second time, and without visor's branch nothing sets the variable.
