# The state chart of the task's list

The rows of one task as the person reads them on its page: every state of every row, how a task moves between them, and what the redesign keeps.
Whose turn a task is, across tasks, is in `state-machine.md`.

Read on 23 December 2026, at commit 68b3eca, in `read/workflow.ts`, `read/landing.ts` and `app/ui/StepList.tsx`. The sentences marked with a star were
also seen by running the code on invented tasks (`state-machine.md` says how).

## What it means for visor

1. **The list is a workflow drawn in every state.** 4 stages, 9 marks, about 70 sentences. The person's own ruling on an earlier try was that such a drawing
   cannot be read. The list is calm when little happens, and long exactly when something is wrong.
2. **Most sentences speak of the document, not of the work.** "Drafted, for you to approve", "Report v2 withdrawn", "Redrafted, for you to update": 21 of the 71
   sentences say what state a paper is in. The person asks two other things: what do you want from me, and what happens next.
3. **Every ask in the list opens a page and decides nothing.** 11 presses start with "See ...". The decision stands one press further.
4. **Green means "passed", not "proven".** A stage turns green when it is over, whether a check ran or not, and on a task closed before it landed.
5. **The four stages stay.** They answer "how far is it" in one look, and the user chose their names. What goes is the paper's state under each, the version
   numbers, and the second place that asks.

## What draws it

- `read/workflow.ts#workflowOf` gives the rows, `app/ui/StepList.tsx#StepList` draws them.
- Eight row states: `read/workflow.ts#RowState`. One mark for each: `app/ui/StepList.tsx#RowMark`.

| State | Mark | Colour | Label a screen reader says |
|---|---|---|---|
| todo | dashed ring | faint ink | To come |
| working, a turn runs | spinner | the Claude colour | At work |
| working, no turn runs | ring with a full centre | the Claude colour | At work |
| you | full dot in a pale halo | yellow, the user's colour | Waits on you |
| other | clock | dim ink | Waits on someone else |
| done | circle with a check | green | Done |
| stopped | circle with a cross | red | Stopped |
| skipped | short line | faint ink | Skipped |
| held | pause sign | mid ink | Set aside |

## 1. Every state of every row

A row says up to five things: its mark, its title, a short figure at its right, a sentence in the state's colour, a sentence in plain ink, and one press.

### Any stage: what sets the whole task aside

It takes the row of the stage in hand.

| When | Mark | What it says | Press |
|---|---|---|---|
| Deferred by the person | held | "Deferred 2 d ago." and their words, or "It asks nothing of you until you bring it back." * | Bring it back |
| No workspace | you | "bb could not set up the workspace." and bb's reason * | none |
| A card of bb's own waits | you | "A card waits in the thread. Answer it in the chat." * | none |
| Held | held | "You paused it 5 h ago." or "The chief paused it 5 h ago." and why * | Resume, when the person paused it |
| A question waits | you | "Question, for you to decide." and its text, "Then 2 more." * | See the question |
| A command waits | you | "Needs your Go." and its question * | See the command |
| A question waits, seen from another stage | other | "Waits on your answer in Build." | none |
| A message to Slack is drafted | you | a row of its own: "The message. Drafted, for you to send.", or "A message waits too." after the stage's own ask | the message and Send, in the list |
| Claude rests with nothing to ask | you | "Claude rests. Send it on to start step 3." * | Send Claude on |

### Intent

| When | Mark | What it says | Press |
|---|---|---|---|
| Claude reads and writes | working | "Claude reads the ticket and the code.", "Claude writes the brief.", "Claude finds the intent." * | none |
| A question of the interview | you | "Question 2 of 4, for you to answer." and its text * | See the question |
| Claude prepares the next | working | "Claude prepares the next question." * or "Claude checks the next question against your last answer." | none |
| The intent is written back | you | "Drafted, for you to agree." and the purpose * | See the intent |
| Agreed, or taken as asked | done | nothing | none |

Under it, one row each: what the task is about, each question asked so far with its answer, the intent written back, the ticket's criteria.

### Build (Research, on a task that answers a question)

| When | Mark | What it says | Press |
|---|---|---|---|
| The intent changed after a plan | todo | "Plan v1, 3 of 7 steps done. It is revised once the intent is agreed.", or "Plan v1 withdrawn: it is proposed again once the intent is agreed." | none |
| No plan yet | working | "Claude drafts the plan." * | none |
| The plan waits | you | "Drafted, for you to approve." or "Revised, for you to approve.", "7 steps and 2 choices of yours. Heavy: [why]." * | See the plan |
| The plan was sent back | working or you | "Claude revises the plan. You sent plan v1 back: [note]" * | Send Claude on, at rest |
| The plan was withdrawn | working or you | "Send it on to propose the plan again. Plan v1 withdrawn: [why]" * | Send Claude on |
| Steps run | working | "3 of 7" at its right, and the steps under it | none |
| A step waits on someone | other | on the step: "Waits on [who]." * | none |
| A step waits on the person's word | you | on the step: "Waits on your word to the chief." * | none |
| A step is the person's | you | on the step: "Yours to do." * | See the step |
| The report was sent back | working | "Claude fixes what you sent back." | none |
| Opened again after a landing | working | "Opened again for a change." | none |
| Over | done | "7 steps done, 1 more after the landing." | none |

Past 7 steps the list folds: "4 steps done", the last one done, the ones in hand, two to come, "3 more steps".

### Evaluate (Answer, on a task that answers a question)

| When | Mark | What it says | Press |
|---|---|---|---|
| Not reached, with an older report | todo | "Report v1 sent back: [note]", "Report v1 withdrawn: [why]" or "Report v1 accepted before the change." | none |
| Claude writes the report | working | "Claude writes the report." | none |
| The check runs | working | "The check runs on the report, for 12 min." * | none |
| The check refused it | you or working | "The check refused the report. Claude rests: send it on to fix it." * | Send Claude on |
| The report waits | you | "Report drafted, for you to accept. 3 of 4 done-when lines met, 2 departures from the plan." * | See the report |
| A question holds the report | other | "Report drafted." and the question's stage | none |
| Accepted | done | "Accepted by you.", "Accepted by the chief, with 2 departures from the plan.", "Report done, with nothing in it for you to decide." | none |
| The answer waits | you | "Drafted, for you to agree." and the answer * | See the answer |
| The answer was replied to | todo | "Answer v1: you replied [note]" | none |

Under it: each line the person agreed (green check or red cross), "Departs from the plan, 2", and each repo's check.

### Land

| When | Mark | What it says | Press |
|---|---|---|---|
| Not reached, landed before | todo | "Landed once: it lands again after the change." or "2 pull requests from before the change." | none |
| On main, it runs | working | five stages under it: wait for Claude to rest, wait for the repo's turn, rebase on main, run the whole check, fast-forward main, each with its time and, while it runs, the last line it printed * | none |
| On main, Claude fixes what stopped it | working | "Claude fixes what stopped the landing." * | none |
| On main, stopped | you | "Stopped at run the whole check, for you to land again." and why * | See why it stopped |
| On main, landed | done | "Landed on main: shop abcdef1." * | none |
| A draft waits | you | "Drafted, for you to open." and its title * | See the draft |
| A new draft of an open one waits | you | "Redrafted, for you to update." | See the draft |
| Replies wait | you | "3 replies drafted, for you to post." or "A correction of its description is drafted, for you to post." * | See the replies |
| The plugin pushes | working | "The plugin pushes the committed fix." * | none |
| Checks fail, a conflict, comments, a change request | you | "Checks fail. Claude rests: send it on to fix it." * | Send Claude on |
| Several at once | you | "Claude takes it after the other pull request." | none |
| It waits | other | "Waits on the checks.", "Waits on the reviewer.", "Waits on the reviewer to look again.", "A branch rule blocks the merge.", "No review asked.", "Checks fail, waits on [who]." * | none |
| Approved | you | "Approved, for you to merge." * | See the pull request |
| Merged | done | "Merged: shop #12." * | none |
| Closed without a merge | other | nothing on Land *, and "Closed without a merge." on its row when several are listed | none |
| After the merge | working | "The plugin moves the tickets and posts the QA plan." | none |
| Nothing to land | done | "No repo changed: nothing to land." * | none |

Through pull requests the stages under Land are Open, Checks, Review, Merge, Tickets and QA plan.

### A small task with no stages

Its acts as rows ("Needs your Go.", See the command), then "Report", then one yellow row for each thing left undone: "Left undone: start a task for it." *

## 2. How a task moves

Drawn once, for the session that builds the redesign. No screen shows it.

```mermaid
stateDiagram-v2
  [*] --> Intent
  state Intent {
    [*] --> Reads
    Reads --> Asks: something is unclear
    Asks --> Asks: next question
    Asks --> WrittenBack: no question left
  }
  Reads --> Build: taken as asked
  WrittenBack --> Build: the person agrees
  state Build {
    [*] --> Plan
    Plan --> Plan: sent back
    Plan --> Steps: approved, or nothing in it to decide
  }
  Steps --> Evaluate: every step has its proof
  state Evaluate {
    [*] --> Check
    Check --> Report: it passes
    Check --> Fix: it refuses the report
    Fix --> Check
  }
  Report --> Build: sent back
  Report --> Land: accepted
  state Land {
    [*] --> Lands
    Lands --> Stopped
    Stopped --> Lands: tried again
  }
  Lands --> [*]: on main, or every pull request merged
  Land --> Build: opened again for a change
  Evaluate --> Intent: the intent changed
  Build --> Intent: the intent changed
```

What crosses it from any state: a question or a command of the session, a message to Slack, a hold, a deferral, a card of bb's own, a workspace that failed, a close.

When the work goes back, no row is added: the stage in hand moves back, and each later stage keeps one line on what it holds from before.

## 3. The sentences that fail

Read against the rules of `words.md`: the first words tell rows apart, a state holds no verb for the person, no word that only visor knows.

| What fails | Examples | Of the 71 sentences above |
|---|---|---|
| Says the state of a paper, not of the work | "Drafted, for you to ...", "Redrafted", "withdrawn", "v2" | 21 |
| Asks for a press that decides nothing | "Send it on to ...", which stands for 16 different moves | 4 |
| A word only visor knows | done-when line, departure, landing, land again, your word to the chief, a Go | 9 |
| Has no age | every "Waits on ..." in this list (the sidebar has it for most) | 9 |
| Says nothing | Land once its one pull request was closed without a merge | 1 row |

(Counted by a script on the tables above. One sentence can fail in two ways.)

## 4. What the redesign keeps

- **The four stages, one line each, in the context column of the task page.** Title, then its state in plain words: "Intent: agreed", "Build: 7 steps done", "Evaluate: 1 of 4 not met",
  "Land: after your yes". The stage that waits carries the one amber mark.
- **What waits opens by itself on the sheet beside it.** So no row needs a "See the ..." press. A press on a row still opens it, as today.
- **The steps under Build, the lines under Evaluate, the pull requests under Land**, each a row that opens on itself: the user asked for this and it stays.
- **Folds stay for steps past seven.** The versions, the notes of what was sent back and the stages of a landing move to the sheet of that stage, under "How it got here".
- **Marks.** Seven: amber disc (you), red cross (broken), violet ring (at work), clock (waits on someone), green check (proven, only where a check or a proof stands behind it),
  grey check (passed), thin ring (to come). The pause sign stands on the task, not on a stage. Skipped is said in words.
