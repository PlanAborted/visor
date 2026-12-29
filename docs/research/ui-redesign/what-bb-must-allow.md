# What each change needs: the plugin's screens, its rules, its sessions, or bb

Every change of the redesign, with the part of visor it stands on today and what is missing. Read on 23 December 2026 in visor's code and in bb's plugin kit
(`@get-bb/plugin-sdk` 0.6.245, bb 0.52.0). Section 5 and the wishes were read again on 29 December 2026 in the source of bb 0.52.1 (`@get-bb/plugin-sdk` 0.6.343): it takes nothing away. A file is named as `file#symbol`, from the plugin's folder. A script checked that each one exists.

## What it means for visor

1. **bb must allow nothing new.** Every change stands on a part of bb's plugin kit that visor already uses: its pages, the sidebar's list, the title bar's controls, notifications, its own server.
2. **A third of the changes are screens and words only.** The facts are stored and read today. They stand in the wrong place, or are said in the plugin's words.
3. **The rest is visor's own work:** ten changes need a new reading of what is stored, twelve change a rule of the state machine, and six ask a session to write something it does not write today.
4. **The six for the sessions decide how good it reads.** A sheet can only show one short reason and one seen value if a session writes them as such. This is the part that a mockup hides best.
5. **Two wishes would need bb. The redesign asks for neither:** an answer inside a notification, and a notification that opens one ask among several of the same task. bb 0.52.1 brings neither.

## 1. Screens and words only

What it needs: the plugin's `app/` folder. No rule changes, nothing new is stored.

| # | The change | It stands on today | What is missing |
|---|---|---|---|
| 1 | A task's page opens on what waits. With nothing waiting it opens on the view the person left | `app/TaskPage.tsx#TaskPage`, `read/move.ts#homeOf`, `read/asks.ts#asksOf` | The choice of the first view. The asks are read already |
| 2 | One sheet for every ask: the question, why now, what is not checked, the options, the proof | `app/acts.tsx#ActCard`, `app/TaskMove.tsx#DecisionBody`, `app/BuiltTab.tsx#BuiltTab`, `app/PlanTab.tsx#PlanTab` | One component in `app/ui/` in place of six panes' own cards |
| 3 | The press stands in a bar at the foot, always in view, with nothing picked beforehand | `app/ui/Choice.tsx`, `app/ui/forms.ts` | The bar, and the options without a first pick |
| 4 | Finished work in one list: not met, not checked, checked, each with what was seen beside it | `model/built.ts#doneWhen`, `model/built.ts#unverified`, `app/BuiltSections.tsx` | The order, and the proof on the same row |
| 5 | A row of the sidebar weighs what it asks: two lines when it needs the person, one line when it does not | `app/TaskList.tsx#TaskList`, bb's `experimental_threadList` | The two shapes of a row |
| 6 | The Overview is one sentence, the first ask and the list. The seven days are one press away, and they are the page when nothing waits | `app/OverviewPage.tsx#OverviewPage`, `app/ui/Timeline.tsx`, `app/ui/Ledger.tsx` | The layout |
| 7 | What the chief decided stands on the task it changed, with its reason | `app/ChiefTab.tsx#decidedForYou`, `model/records.ts` | Its place on the task's page |
| 8 | Decisions by kind, with how often the chief guessed right | `app/DecisionsPage.tsx#matchRates` | A line per kind in place of a line per record |
| 9 | A task at work opens on its step, and on what runs now | `app/NowView.tsx`, `domains/sessions/now.ts#createNow` | The order of the page |
| 10 | Reviews and Messages use the same frame: a list, a sheet, a bar | `app/ReviewsPage.tsx#ReviewsPage`, `app/MessagesPage.tsx#MessagesPage` | The layout |
| 11 | On the phone the bar stands at the thumb, and a task at work has its box to write in there | The page is told when it is on a phone | The layout |
| 12 | Digits pick an option, arrows move, Command and Enter press. The focus stays where the person was | The page's own keys | The keys |
| 13 | The first day has a page of its own | `app/StartOnOverview.tsx#StartOnOverview` | The page |
| 14 | The words: "requirement", "blocked", "For later", "Needs you", a press named by what it does | `read/asks.ts#ASK_LIST`, `read/move.ts#moveOf` | The words (`words.md`, `ui-words-today.md`) |

## 2. A new reading of what visor already stores

What it needs: a function in `read/`, or a small one on the server. No rule changes for a session.

| # | The change | It stands on today | What is missing |
|---|---|---|---|
| 15 | One order everywhere: urgent, then what blocks other work, then a stop, then one press, then what must be read, then age. The first says why it is first | `read/queue.ts#queueOf` sorts by kind of ask, and never reads the priority. `read/rank.ts#rankTasks` holds it | The order, and its reason in words |
| 16 | One state, one sentence, on every surface | `read/move.ts#moveOf`, `read/workflow.ts#workflowOf` and `read/queue.ts#sidebarLineOf` each write their own | One function that the five surfaces read, and a test that compares them |
| 17 | What follows the press, said before it | The plan's steps, `model/plan.ts#riskSchema`, how the project lands (`read/landing.ts`) | One sentence per kind of ask, made by the plugin and never by the session |
| 18 | An age on every row, and who holds a wait | `model/decisions.ts#askedAt`, `read/move.ts#whoOf`, `read/move.ts#timedText` | The time a plan, a report or a draft began to wait, on its row |
| 19 | "Marie is late, usually 4 h" | The waits that ended are in the record: `what-waiting-is-made-of.md` counted them | The usual time per kind of wait, from ten ended ones up |
| 20 | "Since 12:10: 6 done, the chief decided 4 for you", and its page | The ended tasks and the chief's records are read (`domains/overview/index.ts`, `domains/decisions/records.ts`) | The moment of the last visit, kept in the plugin's store so that the phone and the laptop agree |
| 21 | "GitHub, Slack and your tasks were read 10 s ago", and "Needs you: ?" while visor cannot read | Each read fails in words today (`app/data.ts#useRead`) | The time of the last good read of each source |
| 22 | A task blocked by an answer stands under that answer | `model/steps.ts`, `domains/ranks/index.ts` know which task waits on which | The reading, by task |
| 23 | A colleague's review and a Slack message to answer stand in Needs you, with the tasks | `read/review.ts`, `read/slack.ts` | Both as entries of the one queue |
| 24 | The question is the title of the notification | `domains/tasks/notify.ts#createNotifier`, bb's `notifications.send` (80 letters) | The question, cut at a word |

## 3. A rule of the state machine changes

What it needs: `read/move.ts`, or a domain on the server. These change whose move a task is, so each one is a change of behaviour and gets its own pull request.

| # | The new rule | Today | What is missing |
|---|---|---|---|
| 25 | **"Go on" is the plugin's.** A session that rests with work left is sent on | Only for a task the chief started, once for each move (`read/queue.ts#chiefSendsOn`). On any other task it is a yellow row | The same for every task. 17 of the 38 states that ask today go away |
| 26 | **Twice on one step is a stop.** It turns red, with Claude's last words and two choices | The same yellow row as the first time. `read/move.ts#alreadySent` knows | A red state, and its two presses |
| 27 | **A pause is not a request.** It stands in For later | A pause of the person reads "Resume the task", in On you, and "needs you" on the Overview | Its group |
| 28 | **Nobody on it means Needs you.** A merge that a branch rule blocks, a pull request nobody was asked to review, one closed without a merge, a wait with no link | They read calm: `read/move.ts#pullWaitOf`, `read/move.ts#unlinkedWaitOf` | Their group, their sentence, and the one act that frees them |
| 29 | **A stop on the way to main reaches the person as a question** | The plugin sends a failed landing back to Claude three times (`domains/landing/index.ts`, `LAND_TRIES`), then shows "Land again" with git's own words | On the last try Claude names the one choice in it that is the person's, or says that there is none |
| 30 | **A press can be taken back** until Claude finished what it set off. A one-way act cannot | Only a decision of the chief (`chief_overrule`). An answer, an approval and an acceptance are final | An undo for each: the ask waits again, and Claude is told to stop. Nothing left the laptop in between |
| 31 | **The chief takes kinds, not everything.** The person hands over one kind at a time, inside limits: finished, every requirement checked, a revert undoes it | One switch, Automatic (`model/chief.ts`, `read/asks.ts#automaticTakes`) | A set of kinds in place of a yes or no. "Decide everything myself" stays one press |
| 32 | **A decision taken over sends the work back by itself**, also when it was finished | `chief_overrule` marks the record. The task is not opened again | The new answer in place, and the task opened again on it (`domains/tasks/reopen.ts#reopened`) |
| 33 | **A card of bb's own is one more ask**, with its question and its answers on the sheet | The row says "Answer the thread's card", and the person looks for it in the chat | Reading and answering it: bb's `threads.interactions.get` and `resolve` |
| 34 | **A merge can wait for a named reader** (the French text goes on, and merges once Marie read it) | A merge waits for GitHub's review only | A name on the merge, and what counts as read |
| 35 | **When main itself fails its check, the chief starts the fix**, and says so under Working | `domains/mainhealth/index.ts` finds the task whose commit fixes it, and starts none | The start, with a limit of one per failing commit |
| 36 | **A thing said in passing can be kept for later**, and nobody judges it | It becomes a task at once, or is lost | A small record: the words, and from where |

Two faults of today that this reading found stand apart, as they are fixes and not a redesign: a withdrawn plan is asked again while Claude already writes it (`read/move.ts#moveOf`), and
a session's context can be cleared while a bb workflow of its own still runs (`domains/sessions/index.ts#waitsOnBackground` does not count it).

## 4. What a session must write that it does not write today

What it needs: a field of a tool, its description, and the run-task skill. The plugin refuses what is missing: a rule that only a text asks for decays.

| # | What | Why the sheet needs it | Today |
|---|---|---|---|
| 37 | The question in three to six words | The row of the sidebar: "What shows at 0 bakes left?" | `model/decisions.ts#plain` is a full sentence |
| 38 | Why it matters now, in one sentence | It stands under the question | An interview question has it (`model/interview.ts`). A decision, a plan's choice and a command have not |
| 39 | Why the recommended option, against the other one | A reason is read, a label is followed | "The first option is the recommended one" (`model/decisions.ts#options`), with no reason |
| 40 | What was seen, as one value or one sentence | It stands beside each requirement | `model/built.ts#doneWhen` asks for "one plain line". The gallery's own samples run to four |
| 41 | A command's target, as read from the running setup, and its way back | "shop-staging.internal. Not production." stands beside the tick | The command alone (`model/decisions.ts#command`) |
| 42 | For a wait on a person: the reminder, already written | It is the first press on a late wait | A note of 18 letters that names who |

## 5. What bb gives, and what it could take away

| Part of bb | Stable? | What stands on it |
|---|---|---|
| A page of the plugin (`navPanel`), its address and its history | Yes | The Overview, a task's page, Reviews, Messages, Decisions: most of the redesign |
| The sidebar's list | Named experimental | The rows. If bb takes it away, the Overview holds the same list |
| The title bar's controls | Yes | The two switches |
| The side panel's tabs | Named experimental | The chief's sheet beside its chat. The same sheet stands on the Overview |
| The body of a tool call's row in the chat (since bb 0.52.1) | Named experimental | Nothing yet. It could show a task's card in place of a tool's raw answer |
| Notifications | Yes | A title of 80 letters, a body of 180, the thread it opens |
| Colours | The theme's variables only | Four inks and five signal colours, all taken from the theme |

The redesign moves work out of the experimental parts and into the page. It adds no new one.

## Not checked

- Nothing was built. "What is missing" is read from the code and the kit's types, not proven by a try.
- How long each part takes to build. `build-order.md` gives the order and what each slice rests on.
- Whether a session keeps to the six new fields. The first slice that needs one measures it on ten real tasks.
