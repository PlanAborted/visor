# Whose turn a task is

The state machine of visor as the person meets it: every state a task can be in, the words each surface uses for it, and the small set
that a person needs. The second half, the rows of the task's own list, is in `state-machine-rows.md`.

**How it was read.** On 23 December 2026, at commit 68b3eca. First by eye: `read/move.ts` (`moveOf`), `read/asks.ts` (`ASK_LIST`),
`read/queue.ts` (`queueOf`, `sidebarLineOf`, `shownMoveOf`), `read/workflow.ts` (`workflowOf`). Then by running them: 76 invented tasks, one per
state, were given to the plugin's own functions, and the table below is what they returned. So the words are the code's, not a retelling.

## What it means for visor

1. **Half of what asks the person does not need them.** 38 of the 76 states stand in On you. In 19 of them only a person can decide or act. In 17 the
   only answer is "yes, go on": the press sends Claude on and decides nothing. One is a pause the person chose, and one is Claude at work.
   (Our own count, table below. The plugin already sends on by itself, once, for a task the chief started: `read/queue.ts`, `chiefSendsOn`.)
2. **A stop and a request look the same.** A failed landing, a workspace that could not be made, a pull request closed without a merge and a
   question all come as one yellow row, or as no row at all.
3. **The same task says two things on two surfaces.** Ten cases, each seen by running the code (list below).
4. **Six waits read calm and are stuck.** No surface says that nobody is on them.
5. **Five groups are enough**, and one mark inside the first: Needs you (with a red cross on what broke), Working, Waiting, Done, Set aside.

## How a state is chosen today

The first line that is true wins:

1. The thread is closed: it rests on what it ended with.
2. The person deferred it: it asks nothing.
3. A card of bb's own waits in the chat.
4. No task record: it starts, works or rests.
5. bb could not make its workspace.
6. One of the ten kinds of ask, in this order: question, command, interview question or intent, plan, report, answer, drafts to open, replies to
   post, message to send, merge.
7. A hold, by the person or by the chief.
8. A small task with no stages (mechanic): at work, stopped short, done, or to send on.
9. The plugin checks a report.
10. The interview, then a plan withdrawn or sent back, then a task with no step yet.
11. The landing on main: waits for Claude to rest, for its turn, a stage of its run, blocked, stopped, landed.
12. Claude works: the words of the stage in hand.
13. The pull requests: a push, failed checks, a conflict, comments, a change request, then what they wait on.
14. The next step: waits, is the person's, is in hand, is to start.
15. The report or the answer that is missing, then the end.

Four waits then replace a "send on": a slot for a test run, a command that still runs, a wait the session recorded, and ticket reads.

With the chief, three sentences replace the state's own words and move it to Working: "The plugin sends Claude on", "The chief decides it for you",
"The chief steers Claude" (`read/queue.ts`, `shownMoveOf`). They hide which decision it is.

## Two surfaces, two stories: ten cases

| # | The state | The sidebar says | The task's own list says |
|---|---|---|---|
| 1 | The intent is written back while the session still works | Working: "Claude writes the intent back" | Yellow: "Drafted, for you to agree. (See the intent)" |
| 2 | A plan was withdrawn and Claude writes it again now | On you: "Ask for the plan again" | "Claude rests. Send it on to propose the plan again." |
| 3 | A stopped landing waits on a fix in another task | Waiting: "Waits on [the fix]" | Yellow: "Stopped, for you to land again." |
| 4 | The check refused the report and Claude rests | On you: "Ask for what was built". No word of a failure | "The check refused the report." |
| 5 | A pull request was closed without a merge | Done: "Done" | A clock on Land, with no words |
| 6 | The thread was closed before anything landed | Done: "Closed" | Four green checks, Land included |
| 7 | The person paused the task | On you: "Resume the task" | A pause sign: "You paused it 5 h ago." |
| 8 | A run waits for a test slot | Waiting: "Slot held by [task]" | The step under it spins |
| 9 | The session recorded what it waits on | Waiting: "Waits on [task]" | The step under it keeps the "at work" ring |
| 10 | Checks fail | On you: "Fix the checks" | "Send Claude on", and the press's own label is "Hand the checks to Claude" |

Case 2 is a defect in `read/move.ts`: the branch for a withdrawn plan does not look at whether the session works. The branch for a plan sent back does.
A task under the chief hides it, as the plugin sends it on.

## Calm, and stuck: six cases

1. **A step waits on someone, with no link to a thread or a ticket.** Nothing wakes the session when it happens. The row reads "Waits on the design team"
   (`unlinkedWaitOf` knows it, and only the Overview says it).
2. **An open pull request nobody was asked to review.** It stands in Waiting, 60 hours in our sample, and waits on no one.
3. **An approved pull request a branch rule blocks.** It stands in Waiting. Only a person can clear the rule.
4. **Checks that run for 26 hours.** The same row, colour and place as checks that run for 5 minutes. Only the number differs.
5. **A pull request closed without a merge.** The task reads Done.
6. **A thread closed before it landed.** The list shows the landing as done.

## The small set

| Group | What is in it | Its mark | The line says |
|---|---|---|---|
| **Needs you** | A decision, or an act only you can do | Amber disc | What waits, in its own words, and since when |
| **Needs you**, broken | Something stopped and nobody is on it | Red cross | What did not happen, and why |
| **Working** | Claude, the plugin or the chief is on it, a fix included | Violet ring, still | What it does now, step 3 of 5 |
| **Waiting** | Someone or something else has it | Clock | For whom or what, since when, and the usual time once it is late |
| **Done** | It ended | None, or a check when it was proven | What it ended on |
| **Set aside** | You paused it, or put it off to a date | Pause sign | Until when |

Rules that go with it:

- **"Go on" is the plugin's.** When Claude rests on a step with nothing to ask, the plugin sends it on, for every task and not only the chief's.
- **Twice on the same step is a stop.** When Claude rests again where it was sent on, the row turns red: "Stopped twice on step 3", with Claude's last
  words, and two choices (go on, or tell it something). Today it reads "Go on with step 3", in yellow, as the first time.
- **A pause is not a request.** It leaves Needs you and stands in Set aside.
- **One state, one sentence, every surface.** The sidebar, the page, the Overview, the chief's chat and the notification read the same function.
- **Nobody on it means Needs you.** The six calm cases above move there, or say what they wait for past the usual time.

With this set, the 76 states fall in: Needs you 22 (3 of them in red), Working 32, Waiting 10, Done 7, Set aside 3, and 2 threads that are no task. The 22 hold the 19
of today plus three that read calm: the blocked merge, the review nobody was asked for, the pull request closed without a merge.

## Every state

"Today" is what the code returned. In the list's column, the words in brackets are the row's mark, and what follows the slash is the row under it.

| # | The state | The sidebar today | The task's list today | Whose it is | Its group in the redesign | Its line, and **its press** |
|---|---|---|---|---|---|---|
| 1 | thread closed, never landed | Done: Closed | Land (green)  | over | Done | Closed, not merged |
| 2 | thread closed, landed | Done: Landed on main | Land (green) Landed on main: shop abcdef1. | over | Done | Merged into main |
| 3 | deferred, the session still works | Working: Claude ends its turn: you deferred it | Evaluate (pause) Deferred 2 d ago. It asks nothing of you until you bring it back. (Bring it back) | Claude | Set aside | Paused by you, Claude is stopping |
| 4 | deferred | Waiting: Deferred | Evaluate (pause) Deferred 2 d ago. It asks nothing of you until you bring it back. (Bring it back) | nobody, on purpose | Set aside | Paused by you **Resume** |
| 5 | a card of bb's own waits in the chat | On you: Answer the thread's card | Evaluate (yellow) A card waits in the thread. Answer it in the chat. | yours: a decision | Needs you | A question in the chat **opens the chat at the card** |
| 6 | the thread starts, no record yet | Working: Claude starts the task |  | Claude | Working | Reading the ask |
| 7 | a thread with no task, at work | Working: Claude is working |  | Claude | Other threads | Working |
| 8 | a thread with no task, at rest | Done: Done |  | over | Other threads |  |
| 9 | bb could not set up the workspace | On you: Workspace setup failed | Intent (yellow) bb could not set up the workspace. git worktree add failed. | yours: an act | Needs you, red | No workspace: [bb's reason] **Try the setup again** |
| 10 | ask: one question | On you: Decide 1 question | Build (yellow) Question, for you to decide. Which rate holds on a refund? (See the question) | yours: a decision | Needs you | [the question itself] **Answer: [the option]** |
| 11 | ask: two questions | On you: Decide 2 questions | Build (yellow) Question, for you to decide. Which rate holds on a refund? Then 1 more. (See the question) | yours: a decision | Needs you | [the first question] +1 **Answer: [the option]** |
| 12 | ask: a command | On you: Go or no on 1 command | Build (yellow) Needs your Go. Which rate holds on a refund? (See the command) | yours: a decision | Needs you | Command for [target] **Run it on [target]** |
| 13 | ask: an interview question | On you: Answer 1 question | Intent (yellow) Question 1 of 1, for you to answer. Which plants get a reminder? (See the question) / Which plants get a reminder? (yellow)  | yours: a decision | Needs you | [the question itself] **Answer: [the option]** |
| 14 | ask: the intent written back | On you: Agree the intent | Intent (yellow) Drafted, for you to agree. Export as CSV. (See the intent) / The intent written back (yellow)  | yours: a decision | Needs you | Is this what you want? **Yes, plan it** |
| 15 | the intent written back, the session works | Working: Claude writes the intent back | Intent (yellow) Drafted, for you to agree. Export as CSV. (See the intent) / The intent written back (yellow)  | Claude | Working | Writing back what you want |
| 16 | ask: the plan | On you: Approve the plan | Build (yellow) Drafted, for you to approve. 1 step. (See the plan) | yours: a decision | Needs you | Plan ready, 2 choices **Approve the plan** |
| 17 | ask: the report, lands by pull request | On you: Accept the work | Evaluate (yellow) Report drafted, for you to accept. 1 of 1 done-when line met. (See the report) | yours: a decision | Needs you | Built, 1 of 4 not met **Accept the work** |
| 18 | ask: the report, lands on main | On you: Accept and land the work | Evaluate (yellow) Report drafted, for you to accept. 1 of 1 done-when line met. (See the report) | yours: a decision | Needs you | Built, not merged **Accept and merge into main** |
| 19 | ask: an answer | On you: Agree with the answer | Answer (yellow) Drafted, for you to agree. Both apps sign in by email code. (See the answer) | yours: a decision | Needs you | Answer ready **Build it / Enough, close it** |
| 20 | ask: one pull request draft | On you: Open the PR draft | Land (yellow)  / Open (yellow) Drafted, for you to open. feat: export (See the draft) | yours: a decision | Needs you | Pull request drafted **Open the pull request** |
| 21 | ask: a reply to post | On you: Post the reply | Land (yellow)  / Review (yellow) 1 reply drafted, for you to post. (See the replies) | yours: a decision | Needs you | 3 replies drafted **Post 3 replies** |
| 22 | ask: a merge | On you: Merge shop | Land (yellow)  / Merge (yellow) Approved, for you to merge. (See the pull request) | yours: a decision | Needs you | Approved, not merged **Merge #12 into main** |
| 23 | held by the user | On you: Resume the task | Build (pause) You paused it 5 h ago. later. (Resume) / Build the export (violet)  | nobody, on purpose | Set aside | Paused by you **Resume** |
| 24 | held by the chief | Waiting: Held by the chief | Build (pause) The chief paused it 5 h ago. frees the slot. / Build the export (violet)  | the chief | Waiting | Paused by the chief: [why] |
| 25 | mechanic task, not finished | On you: Finish the ask | Report (to come)  | not yours | Working | Claude goes on by itself |
| 26 | mechanic task, stopped short | On you: Stopped short | The third one (yellow) Left undone: start a task for it. | yours: a decision | Needs you | Ended, not done: [what] **Go on with the rest / Close it** |
| 27 | mechanic task, finished | Done: Done | Report (green) Renamed. | over | Done | [its report] |
| 28 | the check of a report runs | Working: The plugin runs the check | Evaluate (spins) The check runs on the report, for 12 min. | the plugin | Working | Checking the result |
| 29 | the check refused the report, the session rests | On you: Ask for what was built | Evaluate (yellow) The check refused the report. Claude rests: send it on to fix it. (Send Claude on) | not yours | Working | Check failed, Claude fixes it |
| 30 | interview: the next question is prepared | Working: Claude prepares the next question | Intent (spins) Claude prepares the next question. | Claude | Working | Preparing question 2 of 4 |
| 31 | interview: the session stopped | On you: Find the intent | Intent (yellow) Claude rests. Send it on to find the intent. (Send Claude on) | not yours | Working | Claude goes on by itself |
| 32 | the plan was withdrawn, the session works | On you: Ask for the plan again | Build (yellow) Claude rests. Send it on to propose the plan again. Plan v1 withdrawn. (Send Claude on) | Claude | Working | Writing the plan again |
| 33 | the plan was withdrawn, the session rests | On you: Ask for the plan again | Build (yellow) Claude rests. Send it on to propose the plan again. Plan v1 withdrawn. (Send Claude on) | not yours | Working | Claude goes on by itself |
| 34 | the plan was sent back, the session works | Working: Claude revises the plan | Build (spins) Claude revises the plan. You sent plan v1 back: “Too wide” | Claude | Working | Changing the plan you sent back |
| 35 | the plan was sent back, the session rests | On you: Ask for the plan again | Build (yellow) Claude rests. Send it on to revise the plan. You sent plan v1 back: “Too wide” (Send Claude on) | not yours | Working | Claude goes on by itself |
| 36 | the intent is found, no step yet, at rest | On you: Size the task | Build (yellow) Claude rests. Send it on to draft the plan. (Send Claude on) | not yours | Working | Claude goes on by itself |
| 37 | the intent is found, no step yet, at work | Working: Claude drafts the plan | Build (spins) Claude drafts the plan. | Claude | Working | Writing the plan |
| 38 | on main: waits for Claude to rest | Working: Landing: waits for Claude to rest, 0 h | Land (spins)  / Wait for Claude to rest (spins)  | the plugin | Working | Merging: Claude finishes first |
| 39 | on main: behind another task | Waiting: Lands after Seat map on…, 1 h | Land (clock)  / Wait for the repo's turn, behind Seat map on phones (spins)  | another task | Waiting | For "[task]" to merge |
| 40 | on main: the check runs | Working: Landing: check, 0 h | Land (spins)  / Run the whole check (spins)  | the plugin | Working | Merging: the whole check runs |
| 41 | on main: blocked, the session at work | Working: Claude fixes what stopped the landing | Land (spins) Claude fixes what stopped the landing. / Rebase on main (red)  | Claude | Working | Not merged yet: [why], fixing |
| 42 | on main: blocked, the session rests | Working: Claude fixes what stopped the landing | Land (violet) Claude fixes what stopped the landing. / Rebase on main (red)  | the plugin | Working | Not merged yet: tries again |
| 43 | on main: stopped | On you: Landing stopped: check | Land (yellow) Stopped at run the whole check, for you to land again. the check fails. (See why it stopped) / Run the whole check (red)  | yours: a decision | Needs you, red | Not on main: [why] **Claude fixes it / Try again** |
| 44 | on main: stopped, waits on a fix | Waiting: Waits on Leaf icons | Land (yellow) Stopped at wait for the repo's turn, for you to land again. the check fails. (See why it stopped) / Wait for the repo's turn (red)  | another task | Waiting | For "[fix]", then it merges |
| 45 | on main: landed | Done: Landed on main | Land (green) Landed on main: shop abcdef1. | over | Done | Merged into main |
| 46 | at work on step 1 | Working: Claude works on step 1 | Build (spins)  / Build the export (spins)  | Claude | Working | Step 1 of 5: [its words] |
| 47 | a background command runs after the turn | Working: Claude runs a check on step 1 | Build (spins)  / Build the export (violet)  | Claude | Working | Step 1 of 5: a check runs |
| 48 | the run waits for a slot | Waiting: Slot held by Seat map on… | Build (clock) Slot held by Seat map on…, for 1 h. / Build the export (spins)  | another task | Waiting | For "[task]" to end its test run |
| 49 | the session told the plugin what it waits on | Waiting: Waits on Leaf icons | Build (clock) Waits on Leaf icons, for 4 h. / Build the export (violet)  | another task | Waiting | For "[task]" |
| 50 | the plugin reads tickets for it | Waiting: Waits on ticket reads | Build (clock) Waits on ticket reads, for 1 h. / Build the export (violet)  | the plugin | Working | Reading the tickets |
| 51 | PR: the plugin pushes | Working: The plugin pushes shop | Land (violet)  / Review (violet) The plugin pushes the committed fix. | the plugin | Working | Pushing the fix |
| 52 | PR: checks fail | On you: Fix the checks | Land (yellow)  / Checks (yellow) Checks fail. Claude rests: send it on to fix it. (Send Claude on) | not yours | Working | Checks failed, Claude fixes them |
| 53 | PR: conflict | On you: Rebase the branch | Land (yellow)  / Merge (yellow) Conflicts with its base. Claude rests: send it on to fix it. (Send Claude on) | not yours | Working | Conflict with main, Claude rebases |
| 54 | PR: a review comment | On you: Answer 1 comment | Land (yellow)  / Review (yellow) 1 unresolved comment. Claude rests: send it on to draft the replies. (Send Claude on) | not yours | Working | 1 comment, Claude drafts a reply |
| 55 | PR: changes asked | On you: Answer the change request | Land (yellow)  / Review (yellow) A reviewer asked for changes. Claude rests: send it on to fix it. (Send Claude on) | not yours | Working | Changes asked, Claude works on them |
| 56 | PR: failed checks wait on someone outside | Waiting: Checks: the DevOps team, 26 h | Land (clock)  / Checks (clock) Checks fail, waits on the DevOps team. | someone | Waiting | For the DevOps team: checks fail |
| 57 | PR: a branch rule blocks it | Waiting: Merge: a branch rule blocks shop | Land (clock)  / Merge (clock) A branch rule blocks the merge. | yours: an act | Needs you | Approved, GitHub blocks the merge **See the rule on GitHub** |
| 58 | PR: checks run | Waiting: Checks: running, 26 h | Land (clock)  / Checks (clock) Waits on the checks. | GitHub | Waiting | For GitHub checks, usually 12 min |
| 59 | PR: the review waits | Waiting: Review: reviewer's turn, 60 h | Land (clock)  / Review (clock) Waits on the reviewer. | a reviewer | Waiting | For a review by [name] |
| 60 | PR: no review asked | Waiting: Merge: no review asked, 60 h | Land (clock)  / Merge (clock) No review asked. | yours: an act | Needs you | Open, nobody asked to review **Ask [name] / Merge without one** |
| 61 | PR: closed without a merge | Done: Done | Land (clock)  | yours: a decision | Needs you, red | Pull request closed, not merged **Open it again / Close the task** |
| 62 | PR: merged | Done: Merged | Land (green) Merged: shop #12. | over | Done | Merged into main |
| 63 | a tier above light with no plan in force | On you: Ask for a plan | Build (yellow) Claude rests. Send it on to draft the plan. (Send Claude on) | not yours | Working | Claude goes on by itself |
| 64 | the next step waits on your word | On you: Unblock step 1 | Build (yellow)  / Build the export (yellow) Waits on your word to the chief. your yes. | yours: a decision | Needs you | [what it needs to know] **[the word, as a press]** |
| 65 | the next step waits on someone, linked | Waiting: Waits on Leaf icons | Build (clock)  / Build the export (clock) Waits on Leaf icons. | another task | Waiting | For "[task]" |
| 66 | the next step waits on someone, no link | Waiting: Waits on the design team | Build (clock)  / Build the export (clock) Waits on the design team. | someone | Waiting | For the design team, nobody watches it |
| 67 | the next step is yours | On you: Do your step 1 | Build (yellow)  / Build the export (yellow) Yours to do. (See the step) | yours: an act | Needs you | Yours: [the step's words] **I did it** |
| 68 | the next step is in doing, the session rests | On you: Go on with step 1 | Build (yellow) Claude rests. Send it on to go on with step 1. (Send Claude on) / Build the export (violet)  | not yours | Working | Claude goes on by itself |
| 69 | the next step is to start | On you: Start step 1 | Build (yellow) Claude rests. Send it on to start step 1. (Send Claude on) | not yours | Working | Claude goes on by itself |
| 70 | the answer is agreed | Done: You agreed with the answer | Answer (green) Both apps sign in by email code. | over | Done | Answered |
| 71 | the answer is not written | On you: Ask for the answer | Answer (yellow) Claude rests. Send it on to write the answer. (Send Claude on) | not yours | Working | Claude goes on by itself |
| 72 | the report was sent back, at rest | On you: Ask for the fix | Build (yellow) Claude rests. Send it on to fix what was sent back. (Send Claude on) | not yours | Working | Claude goes on by itself |
| 73 | every step done, no report | On you: Ask for what was built | Evaluate (yellow) Claude rests. Send it on to write the report. (Send Claude on) | not yours | Working | Claude goes on by itself |
| 74 | accepted, no repo changed | Done: No repo changed | Land (green) No repo changed: nothing to land. | over | Done | Done, no code changed |
| 75 | accepted, no way to land named | On you: Set how it lands | Land (yellow) Name how this project lands in the visor plugin's projects setting: until then nothing is drafted or landed. | yours: a decision | Needs you | How does this project merge? **On main / By pull request** |
| 76 | accepted, no draft yet | On you: Ask for the PR draft | Land (yellow) Claude rests. Send it on to draft the pull request. (Send Claude on) | not yours | Working | Claude goes on by itself |

## What was not checked

- The words were read from functions, not from the screens. The pictures of today's screens show the same words where we compared them (sidebar, task page).
- The three sentences of the chief were read in the code and not run.
- How often each state happens is in `what-waiting-is-made-of.md`.
