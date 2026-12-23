# Every word a person meets in visor today, and whether it explains itself

Read on 23 December 2026 at commit 68b3eca. The words come from the example lines of the 1,789 pieces of `ui-inventory.md`, and the counts are how many pieces use
each word in those lines. What each state could say instead is in `words.md`, which rests on 52 findings. "Would a stranger understand it" is our judgment: a developer who
knows Git and pull requests and never read visor's documents. Blind readers test the words that stay (`blind-readers.md`).

## What it means for visor

1. **14 of the 39 words tested say nothing to a stranger, and 21 say half.** Only 4 explain themselves, and those are words of the trade: build, pull request, not met, not verified.
2. **The most used words are about the machine.** The chief, the thread, the plugin, the session: 196 pieces between them. The person asks about their work.
3. **Four words can end a thing or send words out, and none says so**: Agree, Accept, Go, Send back.
4. **Nothing is lost by the plain word** in 23 of the cases below. Where something is, it moves one press away.
5. **The four stage names stay for now.** The user chose Intent, Build, Evaluate, Land. Blind readers say whether a stranger gets them.

## The words

| Word on the screen | Pieces | Surfaces | Would a stranger understand it | Why | The plain word | What is lost |
|---|---|---|---|---|---|---|
| chief | 65 | 10: sidebar, Overview, list, Intent, Build, ... | partly | Whose chief? The name is the user's own. It is a session that watches the others | Kept, with one line that says it: "answers small questions for you" | - |
| land, landing, landed | 61 | 8: sidebar, Overview, list, Build, Evaluate, ... | partly | A metaphor. Pull request people say merge | merge, merged into main | one word for both ways of ending |
| thread | 57 | 10: sidebar, Overview, list, Intent, Build, ... | partly | bb's word. In Slack and on GitHub it is something else | the chat | nothing |
| the plugin | 40 | 9: sidebar, Overview, list, Build, Evaluate, ... | no | The person never meets a plugin | visor, or no name at all | who did it, kept in the log |
| session | 34 | 9: Overview, list, Build, Evaluate, Land, ... | partly | A web session, a login | Claude, or the task | nothing |
| Go, Go or no | 32 | 7: sidebar, Overview, list, Intent, Build, ... | no | A noun nobody uses. "Go or no on 1 command" reads as a typing error | Run it on [target] | nothing |
| v2, v3 | 31 | 9: Overview, list, Intent, Build, Evaluate, ... | partly | A version of what? It matters to the machine, not to the decision | Second try: [what you asked] | the number, kept under How it got here |
| Drafted, for you to ... | 25 | 7: sidebar, list, Build, Land, Answer, ... | partly | Says the state of a paper before what is wanted | [what is ready], as in Plan ready | nothing |
| Send back | 24 | 9: sidebar, Overview, list, Build, Evaluate, ... | partly | Back to whom, and for what: a parcel is sent back | Ask for changes | nothing |
| Build (stage) | 24 | 5: sidebar, list, Build, Answer, chief | yes |  | Build | - |
| Defer, Undefer, Deferred | 20 | 7: sidebar, Overview, list, Intent, Answer, ... | partly | "Undefer" is no word | Pause until [date], Bring back | nothing |
| Land (stage) | 20 | 7: sidebar, list, Build, Evaluate, Land, ... | partly | See landing | Kept: the user chose it. Tested on blind readers | - |
| Waits on you | 19 | 8: list, Intent, Evaluate, Land, Answer, ... | partly | Clear once "on you" is known | Needs you | nothing |
| tier: light, heavy | 18 | 7: Overview, list, Intent, Build, Answer, ... | partly | Heavy how? It decides whether a plan waits for the person, and says neither | Risky: you approve the plan | the exact level, kept under How it is checked |
| slot, Slot held by | 18 | 6: sidebar, Overview, list, Intent, Evaluate, ... | no | Names a queue of the plugin | For "[task]" to end its test run | nothing |
| Intent (stage) | 17 | 7: sidebar, list, Intent, Evaluate, Answer, ... | partly | A lawyer's word. In code, an Android object | Kept: the user chose it. Tested on blind readers | - |
| Hold, Held | 16 | 8: sidebar, Overview, list, Intent, Build, ... | partly | A phone call is on hold. Beside Defer it says nothing of the difference | Pause | nothing |
| Evaluate (stage) | 14 | 5: sidebar, list, Build, chief, Decisions | partly | Who evaluates: the person or the machine? | Kept: the user chose it. Tested on blind readers | - |
| withdrawn | 13 | 6: list, Build, Evaluate, Land, Answer, ... | no | By whom? The plugin took it back, and the row does not say | Being written again: [why] | nothing |
| On you | 12 | 6: sidebar, Overview, Evaluate, Land, chief, ... | no | An idiom: a debt, a coat or a phone can be "on you" | Needs you | nothing |
| Accept | 11 | 5: sidebar, Overview, Build, Evaluate, chief | partly | It says yes, not what follows: a merge, or pull requests to draft | Accept and merge into main | nothing |
| departure, drift | 11 | 5: list, Build, Evaluate, chief, Decisions | partly | A train has departures. The user learnt it, a stranger does not | Differs from the plan | one word |
| Send Claude on | 10 | 6: sidebar, list, Intent, Build, Answer, ... | no | An idiom. It also hides that the press decides nothing | gone: Claude goes on by itself | nothing |
| Agree | 9 | 4: sidebar, Land, Answer, chief | no | It ends the task. The word says an opinion | Enough, close it | nothing |
| PR | 8 | 5: sidebar, Overview, Build, Land, chief | yes |  | pull request, in full on a press | - |
| done-when line | 7 | 4: list, Build, Evaluate, chief | no | A noun made of two adverbs | what you asked for, line by line | a short name for a line |
| Take it back | 7 | 3: Intent, Evaluate, chief | partly | An idiom, close to a complaint | Undo | nothing |
| Automatic | 7 | 2: list, chief | partly | What becomes automatic? It lets the chief decide in the person's place | The chief decides small things | a one-word switch |
| Crunch mode | 5 | 5: sidebar, list, Build, Evaluate, Land | no | Reads as overtime. It means that no check runs | No checks here | nothing |
| not met | 5 | 2: Evaluate, chief | yes |  | not met | - |
| Reaches | 5 | 5: list, Build, Land, chief, Reviews | partly | What reaches what? | Who notices a mistake | nothing |
| one-way | 4 | 1: Reviews | no | A street. It means that a revert does not undo it | Cannot be undone | nothing |
| Stopped short | 3 | 3: sidebar, Answer, chief | no | An idiom | Ended, not done: [what] | nothing |
| Not verified | 3 | 2: Evaluate, chief | yes | Good words in the wrong place | Not checked: [what] | - |
| names of review agents | 3 | 3: Intent, Build, Evaluate | no | Internal names in the report | 2 reviewers | which one, kept under How it was checked |
| No plain line recorded | 3 | 3: Build, Evaluate, Answer | no | Tells the plugin's own record, on the first screen of a report | gone: the test's own name stands there | nothing |
| Tell the session | 2 | 2: list, Answer | partly | The person talks to Claude, not to a session | Tell Claude... | nothing |
| mechanic | 1 | 1: Answer | no | A kind of task, never explained | never shown | nothing |
| hand over | 1 | 1: Build | partly | An idiom | gone | nothing |

## One thing with several names

| The thing | Its names today |
|---|---|
| What waits on the person | On you, Waits on you, needs you, yours, for you to ..., N items wait on you, N decisions |
| To say no | Send back, Reply, Or correct it, No, Drop, Not now |
| To say yes | Answer, Go, Yes that is right, Approve, Accept, Agree, Open, Post, Send, Merge |
| Work that reached main | Landed on main, Merged, Done, Closed |
| To set a task aside | Hold, Defer, Defer the task, paused, stopped, set aside, held |
| To bring it back | Resume, Undefer, Bring it back |
| The lines the person agreed | Done when, done-when lines, How you know, line 1, criteria |
| What differs from the plan | Departs from the plan, departures, drifts, Decided on its own |
| What was not made on a real system | Not done, Not in this change |
| The one who works | Claude, the session, the thread, it |
| The one who watches | The chief, the plugin |

## One name for several things

| The name | What it covers |
|---|---|
| Send | A message to Slack in the person's name, a line to Claude, a correction of the intent |
| Check | The project's own test run, a line that was verified, the mark of a stage passed, GitHub's checks |
| Done | A step with its proof, a stage that is over, a task that landed, a thread with nothing to do, a task closed with nothing merged |
| Plan | The plan of a task, the QA plan on a ticket, the plan of a week in another tool |
| Build | A stage, the act of building an answer ("Build this"), the thing to accept ("1 build to accept") |
| Land | A stage, the act, the page of the pull requests |
| Decision | What waits on the person, what the chief settled, a choice inside a plan |

## The words the user chose or typed

- Intent, Build, Evaluate, Land for the stages, and one list of steps used everywhere.
- "Drafting", "drafted for me to open", "open, and I see the link" for a draft: a state in words, with its next act.
- "What is this waiting on?" was typed more than once: the answer has to stand on the row.
- "Build this" had to be visible beside Agree, as Agree "isn't explicit".

## What was not checked

- How often a person sees each word: the counts are of kinds of pieces, not of a day's use.
- French speakers were not asked. The user reads English as a second language, and the choice of plain words follows the findings of `words.md` on that.
