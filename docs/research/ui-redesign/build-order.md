# The order to build it in

Thin slices, each one a change that the person can see and try, with its proof and its way back. Written on 23 December 2026, for visor at commit 68b3eca.
The numbers in brackets are the changes of `what-bb-must-allow.md`. The mockup to build from is the clickable page. Its words are in `asks-and-cards.md` and `words.md`.

## What it means for visor

1. **The first slice is small and gives the most.** A task's page that opens on what waits removes one press from almost every decision, with no new component and no new rule.
2. **Four milestones, each worth having alone.** The page that opens on the ask, one list with one order, the day, then trust. The work can stop after any of them and leave a better visor.
3. **A second visor carries it first.** visor is used every day, so each milestone runs on a second instance until the person has walked its journeys there. Then it reaches the daily one. The four fixes at the start do not wait for that: they go in as any fix does.
4. **Three slices change a ruling of the person.** Each one names it and how to keep it. The person decides at the milestone, with both versions on the screen.

## Revised on 24 December 2026

`five-principles.md` says why, and the mockup draws it under Revised. Each line is built with the page it stands on, and copied by the pages after it. The three ideas wait for the person's answer.

| With | What is added | Its proof |
|---|---|---|
| The session page | **The one fold**: `Fold` in the app's design system, and the eight older forms go from this page | The gallery finds no other element that opens in place, and each is 44 px high at 402 px. The check fails on the page of today first |
| The session page | **The room of a decision**: what scrolls takes 64 percent of the page at least, and 12 px at most stand empty under the press with no home line | The gallery measures each kind of ask at 402 x 714 and 402 x 844 |
| The session page | Touch and the mark that is drawn; "Claude read it at"; a press can be taken back (4.3); the menu "..." in place of four links | An approval taken back after ten seconds: the plan waits again. The touch is tried on the person's own iPhone |
| The session page, last | Idea 3: only what changed | A report sent back with one field changed opens on that field, by a comparison of the stored fields |
| The sidebar | Idea 1: a mark goes quiet once seen. What Claude does now, and "quiet 18 min". The usual time of a wait (3.4). A long press opens the menu | Seen on the phone, the mark is a ring on the laptop too, and fills when the ask changes or is late |
| The Overview | Idea 2: next for you. The question as the notification's title (3.5). The line of the day only when there is news. Working tasks in one row on the phone | A task that is quiet for long leaves the one row |
| The chief's page and Decisions | One scroll for the page, one line for the place, "The chief decided 4 for you" as a row. The tabs and the bar of icons go | The room check covers the chief's page, and fails on the page of today first: 24 percent |
| Reviews and Messages | The one fold, and the room check | The same two checks |

## Before the redesign: four fixes that stand alone

They change no layout. Each is one small pull request with a test that fails before it.

| # | Fix | Where | The test |
|---|---|---|---|
| F1 | A withdrawn plan does not ask while Claude already writes it again | `read/move.ts#moveOf`, the branch of a withdrawn plan | The state "plan withdrawn, the session works" reads as Claude's |
| F2 | A session's context is not cleared while a bb workflow of its own runs | `domains/sessions/index.ts#waitsOnBackground` | A thread with one active workflow counts as busy |
| F3 | Urgent moves a task up in On you | `read/queue.ts#queueOf` never reads the priority | An urgent plan stands before an older report |
| F4 | The gallery's answer adds up: 1,620.74 less 1,487.29 is 133, and the sample says 96 | `ui-gallery/seed`, the answer of Stripe or Square | None needed. A blind reader found it by reading |

## Milestone 1. The page opens on the ask

What the person gets: every decision loses the press that only opened it, and each press says what follows. Today 21 presses of 129 decide nothing on the laptop, 25 of 145 on the phone (`journeys.md`).

| Slice | What changes on the screen | Rests on | Its proof |
|---|---|---|---|
| 1.1 | A task's page opens on what waits (1). The panes stay as they are | Nothing | "Approve a plan" and "Accept finished work" walked on both devices: one press fewer each. With nothing waiting, the page opens where the person left it |
| 1.2 | **The sheet, for one kind only: a question** (2, 3, 12, 14). The design system gets its three parts: the sheet, the row "claim and proof", the bar | 1.1 | The question's picture beside the mockup's, at 1440 and 390 px, dark and light. Contrast and sizes by script. Then every other kind copies this one |
| 1.3 | What follows the press, in the bar (17), and the reason of the recommended option (39), why now (38) | 1.2 | A question without a reason is refused by the tool. Ten real questions read by the person: was the reason one? |
| 1.4 | The plan on the sheet, with its choices and its steps, the one that cannot be undone named on top | 1.2 | A plan with two choices takes two picks and one approval, and no press to open it. A blind reader says what follows, before pressing |
| 1.5 | Finished work on the sheet: not met, not checked, checked (4), and what was seen beside each (40) | 1.2 | A report with a gap shows the gap first, with no scroll, at 390 px. Its two presses weigh the same |
| 1.6 | One-way acts: the target is ticked first, then the verb. A command, pull requests to open, replies, a message, a merge (41) | 1.2 | The press stays shut until the tick. A command with no target read from the running setup is refused |
| 1.7 | The intent and the answer on the sheet. The six old panes' cards go | 1.4, 1.5, 1.6 | No file draws an ask but the sheet. All ten kinds in one gallery picture |

**Gate 1.** The person walks "Approve a plan", "Judge work with a gap", "Answer a question", "Run a real command" and "Merge a pull request" on the second visor, on the phone. **Their ruling to confirm:** a task's
page opens on the view last left (16 December). It still does when nothing waits.
**Confirmed by the person on 24 December 2026** ("Yes it's right"): a task that needs them opens on the decision.

## Milestone 2. One list, one order, one sentence

What the person gets: "what is this waiting on" is answered on the row, and a task that nobody is on cannot look calm.

| Slice | What changes on the screen | Rests on | Its proof |
|---|---|---|---|
| 2.1 | One state, one sentence, on the sidebar, the page, the Overview, the chief's chat and the notification (16) | Nothing | A test gives 76 states to the five surfaces and compares the words. The ten cases of `state-machine.md` are its first failures |
| 2.2 | The rows: two lines when it needs the person, one when it does not, an age on each, no bar and no key (5, 18). The question in three to six words (37) | 2.1 | Words in view on the laptop with five waiting: under 350 (464 today) |
| 2.3 | One order everywhere, and the first row says why it is first. A blocked task stands in Waiting and names the ask it waits on (15, 22; the user, 24 December 2026: only what they can answer stands in Needs you) | 2.2, F3 | The sidebar, the Overview and the chief's page name the same first task, in every state of the gallery |
| 2.4 | A pause stands in For later (27). "Go on" is the plugin's, for every task (25). Twice on a step is a stop, in red (26) | 2.1 | A session that rests twice on step 3 shows its last words and two choices. No row asks to "send Claude on" |
| 2.5 | Nobody on it means Needs you: the blocked merge, no reviewer, closed without a merge, a wait with no link (28). A stop on the way to main asks a question (29) | 2.4 | The six calm cases of `state-machine.md` each show their row in Needs you |
| 2.6 | A colleague's review, a Slack message to answer and a card of bb's own stand in the one queue (23, 33) | 2.3 | An access that a session asks for is answered on the sheet, and the session goes on |

**Gate 2.** One day on the second visor beside the daily one. Does the person ask anyone what a row means? **Their ruling to confirm:** the four-part bar and the ticket's status on each row (1 December). The bar moves to
the task's page. To keep it on the rows, it costs one line of 24 px for each task that needs the person.

## Milestone 3. The day

What the person gets: they open visor and see the first decision. When nothing waits, the screen says so and can be trusted.

| Slice | What changes on the screen | Rests on | Its proof |
|---|---|---|---|
| 3.1 | The Overview is one sentence, the first ask as its sheet, and on the phone the list (6, 11) | 1.7, 2.3 | With one thing waiting (90 percent of all moments) the phone shows it whole, and it is answered with no page change |
| 3.2 | Nothing waits: the seven days, and when each source was read. visor cannot read: "Needs you: ?", with the time (21) | 3.1 | The server is stopped: within a minute no screen says "nothing needs you" |
| 3.3 | "Since you left": what ended, what was decided, then the first thing that waits (20) | 3.1 | After four hours away: one press, one page. The phone and the laptop give the same time |
| 3.4 | The usual time of a wait, and the reminder already written once it is late (19, 42) | 2.5 | The usual time is hidden under ten ended waits of that kind |
| 3.5 | The question is the notification's title (24). It opens the ask | 1.1, 2.1 | On the person's own phone: the title is not cut before its verb |

**Gate 3.** One week on the daily visor. **Their ruling to confirm:** the seven-day picture open on the Overview (16 December). It is the page when nothing waits, and one press away when something does.

## Milestone 4. Trust

What the person gets: the chief takes more, one kind at a time, and each of its decisions can be found, understood and changed.

| Slice | What changes on the screen | Rests on | Its proof |
|---|---|---|---|
| 4.1 | What the chief decided stands on the task it changed, with its reason and its kind (7) | 1.2 | From the changed thing to its reason: no press |
| 4.2 | "Decide it myself" opens the options in place. The new answer sends the work back, also when it was finished (32) | 4.1 | A finished task whose decision changed goes back to Working by itself, and its report names the new answer |
| 4.3 | A press can be taken back until Claude finished what it set off (30) | 1.7 | An approval taken back after ten seconds: the plan waits again, Claude is at rest, nothing left the laptop |
| 4.4 | Decisions by kind, with how often the chief guessed right, and one kind handed over at a time, inside limits (8, 31) | 4.1 | A kind handed over shows its next decision under "Decided for you", and never one outside its limits |
| 4.5 | The offer to hand a kind over, after an answer, once the chief was right long enough | 4.4 | It never shows on work with a gap, nor on a one-way act |
| 4.6 | A merge that waits for a named reader (34). When main fails its check, the chief starts the fix (35) | 2.5 | One fix for each failing commit, never two |
| 4.7 | Said in passing, kept for later (36). The first day's page (13) | 3.1 | An idea is kept in two presses. Nothing runs for it |

**Gate 4.** The person hands over one kind, and looks after two weeks at what it decided.

## What main gained after this was read

Looked at on 23 December 2026: main stands at commit e9619ee, 26 commits after 68b3eca. Eleven of them touch the screens. None that I read contradicts a slice, and the four fixes above still stand on main.
The counts of "today" are those of 68b3eca: the journeys were not counted again.

| What main gained | Commit | What it asks of the redesign |
|---|---|---|
| A drafted message can be dropped for good | f37b228 | The mockup's message sheet has the press: "Do not send it" (1.6). Keep the rule behind it: no new draft for the same post until a colleague writes there again |
| A draft goes away once the person wrote there themselves, and a new one says what it adds | f37b228, 4489bc4 | Not drawn in the mockup. "You already wrote there. This adds: ..." belongs under the question of the message sheet (1.6) |
| The merge press names the commit, and a new commit between the two presses closes it again | 5a2f6c8 | The mockup's tick names the branch and the pull request, not the commit. Add it to the target's second line, and take the tick away when it changes (1.6) |
| A pull request whose text differs asks to settle the text before the merge | 31b5662, d957d1c | `asks-and-cards.md` asked for it. Both texts side by side on the merge sheet (1.6) |
| What the person types on a task's page reaches the turn that runs | 78b7b57 | The mockup says so: "Claude reads it before its next act" |
| A step that an open wait holds is quiet | 947365b | 2.5 counts only a wait that nothing holds |
| A name that does not fit its row wraps | e429cdd | 2.2 keeps it |

## How each slice is built

- **On a branch of its own**, with the picture before and after in its pull request, taken by the gallery at 1440 and 390 px.
- **A slice that changes a rule (2.4, 2.5, 4.2 to 4.6) carries no layout.** One pull request for each concern.
- **The way back is a revert.** No slice changes how a record is stored in a way that an older visor could not read: new fields may be empty. The one exception is 4.4, where one switch becomes a set of kinds: it keeps writing the old switch too, until gate 4.
- **Its journeys are walked by a blind reader** when it holds a new shape (1.2, 1.5, 2.2, 3.1, 4.4). Not when it copies one.

## How to know that it works

Mockups prove a layout, not a habit. visor's own record can answer these, before and after each gate, on two full weeks each:

| Question | Today (forty days, `what-waiting-is-made-of.md`) | A good sign |
|---|---|---|
| How long does a thing wait on the person? | 57 of 616 waits last over one hour, and hold 94 percent of the waiting time | Fewer long ones. The short ones matter little |
| Do they read, or only press? | The recommended option was taken 192 times of 207 | Not a higher number. More answers in their own words, and work with a gap sent back more often |
| Is the chief right? | 0 of its 949 decisions were taken back, and no screen made it easy | Some are. Zero again means that nobody looks |
| Do they still have to ask? | They asked many times what a row, a word or a wait meant (`user-needs.md`) | None in a week |

## What was left out on purpose

- **A press that takes all recommended answers.** Such an ask belongs to the chief, not to a faster press.
- **An attention level to set** (low, medium, deep). The queue already puts what takes one press before what must be read.
- **A map of the machine.** `state-machine.md` holds it for whoever builds.
- **A second theme, a table of components, a configurable list.** No evidence asks for them.

## Not checked

- No slice was built, and no size is given: only what rests on what.
- The second instance: whether two visors can read one bb at the same time without both sending a session on was not tried. If they cannot, the second one runs on the practice bb with a copy of the records.
