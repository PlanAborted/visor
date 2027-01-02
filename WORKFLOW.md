# The bb workflow

1. You say what you want.
2. A session finds the intent, plans, builds and proves it.
3. The chief keeps the tasks moving and brings you only your decisions.
4. A command the guards know, on a real system or posted in your name, waits for your press, your word or a standing yes.

Each part of the visor plugin (`bb-plugin-visor/`) serves one of these lines, and each of its words
is defined once, in [GLOSSARY.md](bb-plugin-visor/GLOSSARY.md). Each laptop runs its own bb, with
its own tasks, chief and decision record: only the plugin's code and the settings profiles travel,
in this repo, which `bin/install` puts on each laptop and updates (docs/install.md).

This file holds what no code holds: who does what, the path of a task with the code that holds each
stage, what the plugin cannot close, and what leaves the laptop. A citation names a file and a
symbol in it, as `domains/decisions/index.ts#runGo`; a symbol after a bare `#` is in the file cited
last. A path that starts at `./` is in this repo's root, and any other that does not start at `~/` is in
`bb-plugin-visor/`. `test/workflow.test.ts` resolves
each citation on every run.
The plugin's structure, and where new code goes, are in
[docs/adr/0001-domain-modules.md](bb-plugin-visor/docs/adr/0001-domain-modules.md).

## Who does what

| Who | Does | Never does |
|---|---|---|
| **You** | Ask, react to a round of a brainstorm, agree the intent, approve a heavy plan, answer a question, agree an answer, run a command, accept, open, post, send a message, merge (`read/asks.ts#AskKind`). An act your typed words name and fix runs on them, with no press (`domains/acts/index.ts#runAsked`) | |
| **The chief** | Starts, holds and steers tasks, and brings you your decisions (`domains/chief/tools/index.ts#registerTools`). Runs an act your typed words name and fix, with no task (`domains/chief/tools/act.ts#visor_chief_act`), and opens a task's pull request, or writes its new draft on it, on your words that ask for it (`domains/chief/tools/relay.ts#asksForDrafts`) | A task's work; a push, merge, post, sent message or Go, or an open your words did not ask for (`domains/chief/tools/relay.ts#visor_chief_relay`; `read/chief.ts#chiefMayNot`) |
| **A session** | Finds the intent, plans, builds with proof, reports, drafts pull requests and replies (the `visor_` tools, `domains/*/index.ts`) | Open or merge a pull request (`./claude/guards/hooks/gate-rules.sh#gh pr create / gh pr merge`). Post, comment or move a ticket from its shell: an acli, gh or trelly write waits for the user's Go or runs as an asked act through `visor_act` (`domains/acts/index.ts#visor_act`), but a comment, an attachment, a move, `bb visor describe-card` or `bb visor card-steps` on its task's own card where `createTicket` is set (`./claude/guards/hooks/gate-real-systems.sh#What posts in the name of the user`), a start on main of a deploy workflow your policy file names, and a rerun of the checks of an open pull request the task opened, and a connector write is refused (`./claude/guards/hooks/gate-rules.sh#A connector write posts in the name of the user`). A push by hand is refused by the run-task skill's word alone (`skills/run-task/SKILL.md`) |
| **The plugin** | Keeps the records, sets the tier, runs the check, lands, pushes a resting session's commits to its own pull request, closes, sends a session on (`server.ts`, ADR 0001; `domains/pulls/live.ts#pushFixes`) | Decide what no setting of yours covers |

## How a task runs

The run-task skill (`skills/run-task/SKILL.md`) tells a session what to do at each stage, and the files in
`skills/run-task/stages/` the detail. The plugin enforces each stage in the domain named here.
You work a task on its page (`app/TaskPage.tsx#TaskPage`): a sidebar row links to it, and a thread view of a task
sends itself on to it (`app/route.ts#useOpenOnPage`), unless a message link or bb's search opened it at a message (`read/page.ts#namesMessage`): that message shows in the thread view. The task's stages (four on a change, three on an answer task, none on a mechanic one) stand at its start, each with one short line
(`read/parts.ts#partsOf`), and the sheet of one stage beside them (`app/StageSheet.tsx#StageSheet`): what waits on you, or a calm
sheet that says where the stage stands. On a phone a row at the top of the page (`app/TaskWay.tsx#TaskWay`) names the page you came from, and one press goes there: a
swarm from its part, a stage from one of its steps, else the level above (`read/trail.ts#wayOf`). Its end opens what stands around the sheet. A press of three dots, in the facts over the stages or in a phone's title bar, opens a menu: mark the task urgent, leave it for later,
   pause Claude or end the task (`app/TaskMenu.tsx#TaskMenu`). Under the stages, a task set aside says until when, with Bring it back, and
   a closed one says so (`app/TaskEnds.tsx#TaskEnds`). bb's side panel on the page holds the task's terminals, Info,
Diff and Messages (`app/PageTabs.tsx#useThreadTerminals`).

A change of more than 5 files, or one with a note not sent yet, (`read/chapters.ts#FILES_IN_VIEW`) has a page of its own, which the last row of its report and the
Diff tab open (`app/ChangePage.tsx#ChangePage`). Its files stand in chapters: the ones the report names, a swarm's
parts, or the folders where there are none, with tests and edits of 6 lines or fewer apart (`read/chapters.ts#groupsOf`). A
report of a change with more than 5 files beside those is refused without chapters, but in a swarm (`read/chapters.ts#chaptersRefusal`). When the
change cannot be read, the report goes on and its session is told that nothing checked them (`domains/build/index.ts#checkTaken`). A file you open is marked as read on every device until its change is another one
(`model/patch.ts#patchMark`). A press on a line opens a field, and Keep the note keeps what you write, and one press sends every note to the task's session: a report
that waits is sent back with them, a landed task opens again, and a session at work reads them as it goes
(`read/notes.ts#notesWay`). A landed task usually closes by itself: the notes of a closed task, or of one whose pull requests
merged, go to the chief, who starts a new task for them. A change takes no note while it lands. A note whose file left the
change stands over the list until you remove it or send it. Nothing of it goes to GitHub.
The press on a line rests on names inside bb's diff viewer (`app/ui/lines.ts#VIEWER`), which a test reads from the installed bb.

The sidebar lists your tasks (`app/TaskList.tsx#TaskList`). Under the chief's row, which says that it asks you, works or wrote to you, else what it did last
(`read/chief-last.ts#chiefLastOf`), a line writes to it. Needs you, Working and Waiting scroll above. Done, For later and
Other threads keep their names at the foot, and one of them opens upward at a time (`app/ui/Dock.tsx#DockedList`). A colleague's review to send, or whose session asks you or stopped, a Slack conversation with a message you did not open yet and a card of bb's own stand in Needs you
too, on the Overview and the chief's page as in the list, each where its wait puts it (`read/beside.ts#besideOf`,
`read/order.ts#withBeside`). A card is answered on its sheet, or in the chat when another plugin draws it, and the session goes on (`app/CardSheet.tsx#CardSheet`).
Nothing of them is sent or posted without your press, and the chief takes none of them. A
row that needs you has a filled mark, and a ring once you looked at its ask on any device, until the ask changes or a
day passes (`read/seen.ts#isSeen`). A task that waits on an ask of another task stands in
Waiting, and its row names that task, as *You, in* its name (`read/order.ts#heldByAsk`): Needs you holds only what you can answer. While your pointer moves or presses on the list, and for 1.2 seconds after, no row changes its place. A long press on a row opens the menu of its
task's page (`app/ui/useLongPress.ts#useLongPress`).

1. **Intent.**
   - The chief starts a task on your quoted ask or your press on a card, or with Automatic On for a fault in the setup, with its kind, and refuses a start with no kind
     (`domains/chief/tools/start.ts#visor_chief_start`, `#KIND_NEEDED`). Your own `/run-task` names the task with `visor_begin`,
     and the plugin puts a thread with no parent under the chief (`domains/tasks/index.ts#visor_begin`).
   - The task's list opens on what the task does, in a sentence or two (`read/asked.ts#headOf`): the task's intent, else
     the summary the chief must write as it starts the task (`read/asked.ts#summaryProblem` holds its limit), else what the
     brief builds. The chief's ask shows only in the task's chat, which the Chat press opens, as the task's first message, and the words
     of yours the chief quoted stay in the task's record.
   - The chief can flag a change task quick when its ask names the exact change in your own projects: it
     starts at the quick tier, with no grounding or brief (`read/brief.ts#briefRefusal`), and `visor_chief_start`
     refuses the flag in a work folder (`domains/chief/tools/start.ts#visor_chief_start`).
   - No task begins in a frozen repo: a folder whose `projects` entry sets `frozen`, which names the live
     folder (`domains/settings/index.ts#frozenRefusal`). `visor_chief_start` refuses a bb project whose folder lies
     under it (`domains/chief/tools/start.ts#visor_chief_start`), and `visor_begin` refuses a thread with no task
     whose main checkout lies under it (`domains/tasks/index.ts#visor_begin`). A plain thread with no task is not stopped.
   - A task's name fits on one line of the sidebar: `visor_begin` refuses a name wider than the room a row
     gives it at 1440, 700 or 390 wide, and a row in Needs you wraps a name that does not fit its line, and any other row cuts it (a narrower sidebar,
     a thread's own title), read in bb's font (`domains/tasks/name.ts#createNameCheck`). The fast
     gallery measures that room on the rows it draws and fails when `name-room.json` holds another
     (`./ui-gallery/fast.mjs#checkNameRoom`).
   - A task takes only the tickets its ask (the thread's first message) or the user in its thread names:
     `visor_begin` refuses any other key, such as one found through a link, and keeps a key the task holds,
     such as its created card's (`domains/tasks/index.ts#unaskedKeys`, `kernel/said.ts#askWords`). The chief's
     steer is left out, as it can name a ticket to drop.
   - In a folder whose `projects` entry sets `takeTicket` (`domains/settings/index.ts#takeTicket`), each ticket a change task names becomes yours and moves to in progress, but one that someone else holds, with no press
     (`domains/tickets/index.ts#takeTickets`, the host's `host/tickets.ts#ticketTake`). A ticket that still
     reads to do when the task starts a step, as a task begun before the folder set `takeTicket` leaves it,
     is taken then (`domains/tickets/index.ts#takeStale`). Which
     folders set it is each laptop's own profile (`./settings/README.md#this laptop's own profile`).
   - `visor_begin` answers once the tickets are read: the card's create and the takes run after it, in the
     background, one run per task at a time (`domains/tickets/index.ts#startTickets`). A take or a read the
     tracker fails is tried again after 5 s, 30 s and 2 min (`kernel/index.ts#RETRY_MS`). A create is not tried again,
     as one that timed out may have made the card. What never happens reaches the session and the chief in a
     notice (`domains/tickets/index.ts#startFailed`). A second `visor_begin` with no keys keeps the task's keys,
     so it makes no second card.
   - A tool call waits on a ticket's read for 15 s at most. A key it still needs then is read in the background,
     and the session is told to call again on the notice that the reads ended (`domains/tickets/index.ts#storedReads`).
     The task records the wait (`domains/tickets/index.ts#waitOnReads`), so its move reads "Waits on ticket reads" (its row in the list says *Reads the tickets*)
     and asks nothing of you or the chief (`read/move.ts#TICKET_READS_WAIT`), and `visor_chief_tasks` lists it in its open
     waits. A reload of the plugin starts those reads again (`domains/tickets/index.ts#resumeReads`).
   - In a folder whose `projects` entry sets `createTicket` (`domains/settings/index.ts#createTicket`), on a
     Trello tracker with a `prefix`, a change task that starts on no ticket gets its card at once, but a swarm's part, whose lead has the card, with no press:
     your standing yes covers this create (`domains/tickets/index.ts#startTickets`). The plugin creates the card in
     the board's first list, names it `[<prefix>-<number>] <title>`, and makes its key the task's ticket, taken as above where the folder also sets `takeTicket` (`domains/tickets/index.ts#createCard`, the host's `host/tickets.ts#ticketCreate`).
     The same standing yes lets its session comment on, attach files to and move the task's own card from its
     shell, with no press: `bb visor own-card` names that card (`domains/tickets/index.ts#ownCards`), and the
     hook passes these three trelly writes on it alone (`./claude/guards/hooks/gate-real-systems.sh#own_cards`).
     It also covers the card's description, which the plugin writes from the task's record: what the task builds (the
     agreed purpose once you agreed the intent), the problem, a bold Done when sentence, from the lines you agreed or else the task's intent,
     and the cards it starts after (`read/card.ts#cardTextOf`). The plugin writes it when it creates the card, each time the brief or the intent is written, and when a plan comes into force, and `bb visor describe-card <thread>` writes it again by hand. It never
     writes over a description it did not write (`domains/tickets/index.ts#describeCard`, the host's `host/tickets.ts#ticketDescribe`).
     It also covers the card's Steps checklist, which mirrors the task's steps one way: one item per step, by its
     title, ticked when the step is done. The plugin writes it when a plan comes into force and each time a step
     changes, and `bb visor card-steps <thread>` writes it again by hand. It never adopts a checklist someone else
     wrote: when the one it wrote is gone, it creates a new Steps (`domains/tickets/index.ts#mirrorSteps`, the host's
     `host/tickets.ts#ticketChecklist`).
     It also covers any further card a session files there, such as a spec's build card or a Later card:
     `bb visor card <thread> --new <title> [--list <list>] [--desc <text>]` creates it in the list named, or the
     first, names it with its key, and leaves the task's own ticket as it is (`domains/tickets/index.ts#createNewCard`).
     It also covers the move of the task's own card to the board's done list, named by `done` in the Trello tracker
     (`model/tickets.ts#trackerSchema`), once the task ended: it landed on main, all its pull requests
     merged, it changed no repo, it finished as a mechanic task with nothing left, or every step is done (`read/move.ts#hasEnded`).
     The plugin moves the card at the landing on main, at the merge, at a mechanic task's `visor_finish` with nothing left, and on
     bb's archive event, which every close sends, so a landed task that stays open still moves it
     (`domains/tickets/index.ts#finishCards`, the host's `host/tickets.ts#ticketDone`). A card that another open
     task still works on, and that task has not ended, waits for the last of them to end. The card only moves
     forward, so a card in a later list stays. A task closed before it ended moves no card, but one the chief archives as covered by a landed task does. `visor_chief_tasks` lists,
     as `cardsBehind`, each own card of an open task whose work landed that is not in the done list, so a
     move that missed shows to the chief (`domains/tickets/index.ts#cardsBehind`). A tracker with no `done`, or a name the board lacks, fails the move: the
     problem shows on the ticket and reaches the chief as a fault.
     The act log records each create. A write to another card, an edit, a delete and an archive still wait for your Go.
     An answer or mechanic task gets no card: it changes no repo, and its question is often about a card that exists.
   - `visor_begin` hands the session its standing context (`domains/tasks/index.ts#visor_begin`), and the
     plugin refuses its plan and its steps until it holds the files (`domains/context/index.ts#missingContext`).
   - Before the brief, in any task but a mechanic one or one flagged quick, the session records its grounding (`domains/intent/index.ts#visor_ground`):
     who uses the outcome, the sources it opened for each, how it works today, and what the person at
     the end of the chain sees today and after. The plugin refuses a source not on the machine, a
     consumer on the task's own ticket alone, and a ticket linked to the task's, both ways or as its
     parent (`host/tickets.ts#jiraLinks`), that is neither cited nor dismissed (`read/grounding.ts#groundingRefusal`).
     In a folder whose project setting lists `figmaEpics`, a task under one of those epics also cites, as a
     page with a screenshot in its thread's storage, each Figma frame its tickets and their linked tickets
     link to (`read/figma.ts#figmaRefusal`); every other folder grounds without it.
   - Where the workspace keeps a `CONTEXT.md` among its standing files, the plugin holds the brief's
     words to its terms, and refuses a word that looks like code in the brief, the intent and the plan
     (`read/glossary.ts#wordsRefusal`). Each question of yours names the grounding's facts it rests
     on (`read/grounding.ts#restsRefusal`), and the question's sheet draws them in a fold, and the Intent stage the
     grounding whole, as a part at its end (`app/Grounding.tsx#groundingOf`).
   - The session writes the brief once it grounded the task (`domains/intent/index.ts#visor_brief`):
     what the task is about, in plain words, a part at the end of the Intent stage (`app/Brief.tsx#briefOf`), and on the Overview and the chief's page, behind each ask's sheet but the intent's own, as *What this task is about*
     (`app/Brief.tsx#briefPart`), open there until the intent is settled. The plugin refuses a question until the task has one, but on a mechanic or a quick task (`read/brief.ts#briefRefusal`), and the chief reads it to explain the task.
     Each question of yours opens on a sheet, in plain words, with nothing picked: each answer beside what it changes, Claude's take marked Recommended, the mocks in *How each answer looks*, each under its answer's name, and what you decided before. A press picks an answer, *Say it in your own words* opens a field, and Answer sends them (`app/asks/answer.tsx#InterviewSheet`). The intent written back opens on the same sheet, with *Yes, build this* (*Yes, answer this* on an answer task) and *Change something* (`app/asks/answer.tsx#IntentSheet`).
   - The session records what you mean (`domains/intent/index.ts#visor_intent`). The Intent stage, the first on the task's page, asks the first question you can answer now (`read/interview.ts#currentOf`), and the next
     one takes its place until you agree the intent (`app/AskedSheet.tsx#useAsked`). A question that rests on an answer Claude has not read yet goes after the others, off until Claude keeps or rewrites it (`read/interview.ts#checkingOf`). On a ticket,
     each criterion the session restates quotes the ticket's own words, found in its text as read
     (`host/tickets.ts#adfText`), and a field the rest of the ticket leaves out, while it names its
     siblings, becomes your question (`domains/intent/criteria.ts#criteriaRefusal`). The Intent stage shows each criterion in *It is done when*, and the ticket's words for it beside the line while your yes
     waits, then in *What the ticket asks* (`app/asks/answer.tsx#useIntentParts`). A step of
     Claude's is refused while a question is open or the intent waits for your yes
     (`domains/tasks/rules.ts#stepRefusal`). A steer outside the agreed intent is a change of intent
     (`./claude/ENGINEERING.md#A steer outside the intent is a change of intent`).
   - An ask to see what is possible is a brainstorm: the session shows you drawn possibilities in place of questions
     (`domains/intent/index.ts#visor_brainstorm`). The chief starts one from such words (`domains/chief/tools/start.ts#visor_chief_start`), or a
     session turns to one in the middle of an interview, whose open questions it drops (`domains/intent/brainstorm.ts#showRound`). Each round is one page: every scene with its picture, the smaller ideas,
     and one field for your own words, with nothing recommended (`app/asks/react.tsx#RoundSheet`). You press, type, or write in the thread, and the session draws the next round from it.
     From round two on, a draft of what you want stands under the scenes, and the plugin refuses a line under Wanted or Ruled out with no reaction or words of yours behind it
     (`domains/intent/brainstorm.ts#lineRefusal`). An earlier round shows what you said of it and only what its draft said differently from what came later (`read/brainstorm.ts#draftsApart`).
     Your yes makes the draft the agreed intent (`domains/intent/brainstorm.ts#agreeDraft`). Your own words can end one with nothing agreed, and the session then finds the intent by questions
     (`domains/intent/brainstorm.ts#endBrainstorm`). A round that waits is yours to look at: the session is never sent on, and the chief never reacts or agrees, nor agrees that intent written again, Automatic or not
     (`read/asks.ts#ASK_LIST`, `read/interview.ts#yesIsUsers`).
2. **Plan**, the Build stage's draft. The plugin sets the tier from the stakes and the repos (`read/tier.ts#tierOf`),
   and a tier only rises (`#raised`). The quick tier is a named change in one repo of your own
   projects, never a work folder's: it builds at once in the session's context, with no context reset
   and `verification-skeptic` alone (`#reviewAgents`), and hands over a short
   Built report that you or the chief accept. At every tier, the report runs the project's
   `quickCheck` and the landing its whole `check` (`domains/build/index.ts#repoChecks`): for this repo,
   `bin/check --quick`, the suites its change reaches, then `bin/check`. A project in crunch mode, `crunch` on its
   folder, set only on your word, runs neither (`domains/build/index.ts#repoChecks`): its land command and its sessions get
   `BB_CRUNCH=1` (`model/host-contract.ts#CRUNCH_ENV`), so its own commit gate and recheck can skip too, and its
   main check still runs on each new main commit. The chief's row and `visor_chief_tasks` name each folder in it (`domains/settings/index.ts#crunchFolders`). A task above light builds only on a plan proposed at
   its tier (`read/tier.ts#planCovers`). The plan waits for you only when it is heavy, follows one you sent back, holds a decision you did not take, or changes a settings
     profile or the policy file, which the chief cannot approve for you
   (`read/asks.ts#planWaits`). A light plan draws a C4 view of the parts it changes, and a medium or heavy plan every view its report draws (`read/plan.ts#planViewsRefusal`). A plan that splits the work over a swarm, adds a container or repeats one verb in four steps or more holds its `design`:
   the shapes that were compared, why one won, the standard tools read and what proves it (`read/design.ts#designRefusal`). The `design-pass` agent finds the shapes from `bb visor design <thread>`, which prints the goal and the facts and
   never the ask nor what the brief builds (`read/design.ts#designBrief`). A quick task, an answer task and a part of a swarm give none, and a report that adds a container its plan never drew is sent back for one (`read/design.ts#undesignedRefusal`). A heavy plan and a swarm's split also hold
   the claims a `doubt-pass` agent doubted. When a plan renames what you or an agent see, one
   step names every file of the task's repos that holds the old name, or the plan keeps the
   file with why (`read/plan.ts#sweepRefusal`). Each change the work makes to what a real system
   holds (a budget, a transfer, a ticket, a deploy) is in the plan's `realSystems`, with the step that proposes
   it on a Go card or why no step does (`read/plan.ts#realSystemsRefusal`), and the plan shows each under What it touches, or on its step when a revert does not undo that step. A plan that a revert does not undo marks each step it cannot undo, which you read before you approve
   (`read/plan.ts#oneWayRefusal`).
   A real-system change with no step joins the Built report's not-done list (`read/plan.ts#realLeftOf`). A step of yours needs you in person and says why: a
   sign-in the browser lacks, a payment, a signature, a judgement only you give, an outside person,
   or your hands on a device. A command step, even on a real system, is the session's, with each
   real-system write on a Go card or, when your words fix it, run as an asked act (`read/plan.ts#inPersonRefusal`). The session proves its own work:
   a step of yours names no proof, and a step of either owner that rests on your word or your
   presses is refused (`read/plan.ts#proofOnUserRefusal`). A fault you find after the task is done reopens it, unless its pull requests merged: the chief then starts a new task. Until
   its intent is found and its steps are in force, a change task edits no repo: the edit hook asks
   the plugin (`bb visor edits`, `domains/tasks/index.ts#edits`).
3. **Build.** A step is done only with proof, one plain line you read on the task page with its raw detail apart (`domains/tasks/rules.ts#stepRefusal`, `read/plain.ts#logProse`). An act your typed words
   name and fix runs with no card: `visor_act` checks your quote, the hook's class (`gate-real-systems.sh --asked`),
   and that each value comes from your words, the task's tickets or pull requests, or a read it ran first
   (`domains/acts/trace.ts#untraced`, `domains/acts/trace.ts#namesAct`), then runs it on the thread's host and reads it
   back, both logged as outward acts (`domains/acts/index.ts#runAsked`). A one-way act keeps its card. Your Go
   runs a card's command in the task's bb terminal (`domains/decisions/index.ts#runGo`), and the
   plugin records its end on the card and tells the session, with its exit code, unless the task is held or closed (`domains/decisions/index.ts#watchGo`).
   While the command runs, the plugin reads its terminal each second. The task says that the command runs, or, once the
   terminal stops at a password or a question, that it asks you, with the press that opens it (`read/goes.ts#promptOf`,
   `read/move.ts#commandMove`). Until its end the plugin sends no session on, and calls no wait stale.
   The terminal then waits for your Enter, and your next Go in the thread closes it (`domains/decisions/index.ts#closeFinishedGoes`).
   While its command runs, no session closes, restarts or types into it (`./claude/guards/hooks/gate-real-systems.sh#def go_running`). A
   step that waits on another thread wakes when that thread's task lands or closes, or its thread rests
   (`domains/sessions/index.ts#settleWaiters`), and only through `waitsOn` or a `visor_wait` that holds it. A step never waits on you: what it needs of you is a question card (`domains/tasks/rules.ts#stepRefusal`), one only you can answer is never the chief's (`read/chief.ts#chiefMayNot`), and a step stored before that rule reads as such a card (`read/typedwait.ts#withoutTypedWaits`). A step that waits on one of its
   task's own tickets reaching a status gives `waitsOnTicket`: the pulls schedule's ticket read, every 30 minutes
   (`kernel/index.ts#SLOW_READ_CRON`), ends it, also on a task merged and moved on (`domains/pulls/live.ts#follow`). An act that is not a step
   (the Built report, a landing) is held with `visor_wait` until another task lands, closes or marks
   one of its steps done, or until a time comes (`domains/tasks/index.ts#visor_wait`). Until then the plugin sends the
   session on with no move: the task reads as waiting (`read/move.ts#movePlaced`). A `visor_wait` that holds a step of the session's own names it in
   `holds`: while it is open, that step is not reported as one nothing wakes (`model/steps.ts#isUnlinkedWait`). One rule ends each wait on a thread (`read/waits.ts#readWaitEnd`): the
   plugin reads it when a task's landing, steps or hold is written, a thread rests, closes or is deleted, and
   once at its start, never on a timer. A closed or deleted target ends every such wait, and the
   session hears whether it landed first. A wait on a time ends on the plugin's 20-second clock (`domains/sessions/index.ts#settleDue`): the
   session is told once, at the plugin's start or the Mac's wake when the time came before it, and a held task at its release. Until then
   the page and the list show the time (`read/move.ts#waitsUntil`), and a step it holds asks you nothing. A step still waiting after that reads as one nothing wakes. A waiting note that names
   another task by its thread or its ticket key is refused without it or an open wait on that task that holds the step (`domains/tasks/rules.ts#namedTask`).
   A step never waits on its own task's landing: a step
   that runs only after it is marked `afterLanding` and last in the plan (`read/plan.ts#planShapeRefusal`),
   and a wait on the landing is refused (`domains/tasks/rules.ts#LANDING`). Such a step of the session's says what
   ends it (`model/steps.ts#stepEndSchema`): what the session does as soon as the task landed, another thread, the task's own
   ticket, or a day within the week. A plan whose step has no such end, or waits on an event nobody scheduled,
   is refused (`read/plan.ts#endlessRefusal`), so a landed task closes.
4. **Evaluate.** The session runs its tier's review agents on its diff, with `correctness-critic` on a light change that shows on a screen or is in a work project (`read/tier.ts#reviewAgents`), and on a heavy task one new `correctness-critic` on the finished code once every fix is committed (`read/tier.ts#needsLastPass`); `verification-skeptic` also returns the drifts and the internal choices, which you read and never press, and on a public repo reads each commit for private figures and names (`./claude/agents/verification-skeptic.md#When your prompt says the repo is public`). A task whose every repo is in crunch mode runs none (`domains/build/index.ts#repoChecks`). The plugin runs the
   check that the projects setting names for each repo's main checkout (git's, not the thread's bb project folder) on the last commit, as a host job that outlives the host worker, one per worktree and commit (`host/build.ts#checkStart`), and refuses files not committed (`domains/build/index.ts#startChecks`), a met done-when line on a test alone (`read/plan.ts#provenRefusal`), log in the outcome, a done-when proof or an approach line, or no approach (`read/plan.ts#plainRefusal`), no result, log in it, or an outcome or a result that says "the user" (`read/plan.ts#resultRefusal`), a report that drops a rule case it planned (`read/plan.ts#asBuiltRefusal`), a report, at every tier, with no C4 view that marks a part the work changed, with no outline for a changed component, or with no flow between two linked changed parts (`read/plan.ts#viewsRefusal`, `read/plan.ts#DIAGRAM_FLOOR`), a flow that names a part no C4 element or outline unit has (`read/plan.ts#flowRefusal`), a rule case on a done-when line the task lacks (`read/plan.ts#rulesRefusal`), a state the ER field does not hold (`read/plan.ts#statesRefusal`), and a visible report with no picture, with none paired with its before or marked new (`read/plan.ts#pairRefusal`), or with none of a
     real record (`read/plan.ts#realRefusal`), every such problem in one answer (`read/plan.ts#builtProblems`), as a plan's (`read/plan.ts#planProblems`). What a plan's or a report's own diagrams already say, the plugin fills in before it checks (`read/derive.ts#derived`): a diagram the report leaves out is the plan's as built (`read/derive.ts#derivedBuilt`), a changed link or cross-domain call the flow lacks is a message, a changed field of a closed set with no states gets its values as states, and a rule case that names what it was is changed. A project with no check is refused until its session sets one
   (`domains/build/index.ts#repoChecks`). The report call answers at once, never after bb's 300 s cut of a tool call
   (`domains/build/index.ts#checkTaken`): the task keeps the report and its commits while the check runs, the plugin records it once the check passes,
   and waits on the same job again after a reload of the plugin (`domains/build/index.ts#settle`). The session hears the outcome as a notice, and reads the check's commits, start and outcome
   in `visor_show` (`domains/tasks/index.ts#visor_show`); the user sees them on the Build stage while it runs or once it stopped the report (`app/BuiltSections.tsx#LastCheck`), and the Evaluate row of the task's list says the check runs (`read/workflow.ts#workflowOf`).
   The page of a report opens on what came out of the work, its result and the picture that shows it (`read/report.ts#leadPicture`), under what was found or built and the count of your requirements
   (`read/report.ts#reportTitle`, `read/report.ts#reportCounts`). Then comes what you asked for, not met first (`read/report.ts#reportRows`), then what is still open, then what differs from the plan. A document the work left opens in a fold. A project that names no check has no line about it (`app/asks/built.tsx#useReport`).
5. **Land.** By the project's `landing`.
   - *pull-request*: one draft per repo ahead of its base (`domains/repos/index.ts#aheadOf`),
     on the repo's template (`domains/pulls/drafts.ts#visor_propose_pulls`), with a title of at most 72 characters
     (`model/drafts.ts#pullDraftSchema`). Once the session rests, the plugin pushes what it committed, a rebase too, with a lease on GitHub's head
     (`domains/pulls/live.ts#pushFixes`, `host/pulls.ts#pushPull`).
     In a review round the session reads the open comments and the pull request's description
     (`domains/pulls/replies.ts#visor_review_comments`), and drafts a reply to each comment with a correction of each passage
     of the description its fixes made false (`domains/pulls/replies.ts#createReplies`). Your Post corrects those passages alone, pushes the branch, then posts the replies (`model/drafts.ts#corrected`, `host/pulls.ts#correctDescription`). A passage GitHub no longer holds exactly once stops the post
     before any reply goes out.
     Once the last one merges, the Jira tickets move and get the QA plan, once
     (`domains/tickets/index.ts#afterMerge`). A ticket moves only from a status the plugin knows comes
     before the target, so one moved on by hand stays (`domains/tickets/index.ts#moveTickets`). After that one
     move, the plugin reads the task's pull requests and tickets no more (`read/move.ts#mergeOver`).
   - *main*: your Accept lands it, or the chief's under Automatic. A project's land command may push its own main, never by force.
     Main gets one commit per task in each repo, whatever small commits the branch holds. The Built report gives its title, `landTitle` for the task's
     own repo and `landTitles` for each linked one, and the plugin refuses a report that lacks one for a repo with commits
     (`read/title.ts#untitledOf`). The host makes the branch that one commit (`host/squash.ts#squashBranch`) after the rebase and
     before the whole check, or before the project's land command, for each task of a batch. A landing that stops gives
     the branch its small commits back (`host/squash.ts#settleSquash`), so the session fixes its own work. They stand under a ref of the worktree before the branch moves, which no push sends, and stay under one
     when the session changed the branch meanwhile (`host/squash.ts#keptRef`). A swarm's parts land on the swarm's branch with
     their own commits, and its lead's landing makes one of them. A task opened again adds a second commit.
     A project whose `landTitle` rule names the title's types and length has a land command that squashes by itself: the plugin refuses a broken title
     when the session reports (`read/title.ts#landTitleBreaks`), and the host sets it as git config
     `branch.<branch>.landTitle` in the worktree before the land command runs (`host/landing.ts#landingHandlers`). A conflict or a failing check goes to the session, three tries
     at most (`domains/landing/index.ts#landTask`). A main that moved after its repo's rebase, as while another repo's land
     command ran, is no stop by itself: the host rebases and checks that repo again before any repo's fast-forward, and after three
     such rounds the landing stops on you (`host/landing.ts#PREPARED_AGAIN_MAX`). A landing, the Accept's or a later try, starts only once the session
     rests with no command of its own running, such as a commit's checks, so it never finds the worktree dirty from a
     commit still in flight; a background command still running after 45 minutes no longer holds it. A worktree still dirty then stops it (`read/move.ts#awaitsLanding`).
     A held task, paused, stopped or deferred, starts none, and a hold stops its landing, queued or running, with every
     command it started (`domains/landing/index.ts#stopForHold`). The stop costs no try, the session is told it was on
     purpose and to change no code, and the first rest after the resume lands it (`domains/landing/index.ts#endHeld`), or the rest that resumes it, on your steer (`domains/landing/index.ts#landRested`). The host runs the landing as a job, one at a time
     per main checkout. When a checkout frees, the job of the task first in the order of priority that waits for
     it starts, the earlier one at one place, by the places heavy-suite reads (`host/landing.ts#nextTurns`). A job landed by its
     project's land command takes up to three jobs queued behind it on its checkout, in that order, as a batch: their worktrees go to the command in
     `BB_LAND_WORKTREES`, each one main then holds ends landed, the first not landed stops, and a later
     one keeps its own turn (`host/landing.ts#landJob`). The plugin waits on a job for as long as it runs,
     past the host call's 30-minute cap, with a budget of the repos' timeouts, or the longer one a batch's
     command has, that counts from the job's turn (`domains/landing/index.ts#watchLanding`). A check or land command runs in a process
     group of its own: its timeout, or a landing the plugin stops past its budget, ends every process
     it started, and so frees the heavy-suite slot it holds (`host/run.ts#stopGroup`). A stop waits
     up to 5 minutes while a git runs in the group, so it does not cut a fast-forward halfway, and a land
     command a signal ended after its fast-forward reads landed (`host/run.ts#signalWithoutGit`). A job the host
     lost (a reload of the plugin ends the host worker) reads landed when main holds it, stopped with its
     output when the command it left failed (`host/landing.ts#leftFailure`), and else runs again on the same try, until the host lost it three times in a row. A reload ends the
     worker, not its commands: a command writes its output to a file in its worktree's git folder, never a pipe
     to the worker, and zsh stays its group's leader (`host/landing.ts#landRepos`). A command a signal ended
     ends once its whole group did, so the next turn never runs beside its cleanup. A job's turn waits while a worktree of its checkout still runs one
     (`host/landing.ts#untilNoLeftCommand`), and stops it once it runs past the job's timeout. After a
     restart, the plugin waits on the landing again, and runs again a blocked one whose session rested
     meanwhile (`domains/landing/index.ts#resumeLanding`). A stop's detail ends with the land command's last 20
     lines (`kernel/index.ts#lastLines`) and names the file that holds all it printed (`host/landing.ts#outFileOf`). Under Automatic, a stop the session cannot fix wakes the chief
     and stays the chief's: a session the chief steered on it wakes the chief again when it rests
     (`domains/chief/wake.ts#wakeAgainOnLanding`), and the chief runs it again
     (`domains/chief/tools/decide.ts#decideLanding`). A stop on a run the chief started goes to you
     (`read/move.ts#chiefRunStopped`). With Automatic Off, or in a work folder, every such stop goes to you.
     On its sheet you let Claude fix it, which sends the session the stop as after any other try and lands at its next
     rest, or try again as it is (`domains/landing/index.ts#land_fix`, `read/landing.ts#waysOut`).
   - *A swarm*: one task that several sessions build at once. You ask for it, or say yes when the chief proposes one, and the
     chief starts one task whose session leads it (`domains/chief/tools/start.ts#registerStart`), on the `lead` values of the
     sessions setting (`read/tier.ts#sessionKindOf`). The lead's plan holds the split: each part, what it builds, its repo, the files
     it owns, and the steps of other parts it needs (`model/split.ts#splitPartSchema`). The plugin refuses a split where two parts
     claim one file and neither needs the other (`read/split.ts#splitProblem`), one whose repos do not all land the same way, and one
     where a part's project names no `quickCheck`, as each part would run the whole check (`domains/repos/index.ts#splitRepos`).
     The first split waits for approval at every tier, and a later one applies at once, unless the last one was not approved, or it changes the intent, holds a decision you did not
     take, adds a step a revert does not undo (`read/asks.ts#planWaits`), or takes in a repo of a work folder (`domains/plan/index.ts#entersWork`): the swarm's decisions are then yours, as
     in that folder. A part that would own a settings file, or a folder that holds one, makes the split yours too (`read/asks.ts#planIsUsers`).
     Once it is in force, the plugin cuts the swarm's branch from the lead's own commit (`host/landing.ts#swarmBranch`) and starts
     each part under the lead, on a worktree of that branch, with no turn of the lead (`domains/swarm/index.ts#createSwarm`): at
     most five open at once (`model/split.ts#SWARM_PARTS_MAX`), and a part that needs another's step once that step is done. Each swarm
     starts its parts in a turn of its own (`domains/swarm/index.ts#startReady`), so one never holds up another. Each
     part takes its lead's place in the order (`read/rank.ts#rankTasks`), and none under the session cap, where the lead holds
     the swarm's one place, unpaused, until its parts are in (`domains/chief/cap.ts#partsOut`). A swarm runs its tests in slots of its own (`./bin/heavy-suite#lockOf`). A
     part's plan is refused until it names each step another part waits on (`read/split.ts#givesRefusal`), and its report until each part it needs landed,
     so no landing carries commits no one accepted (`domains/build/index.ts#visor_report_built`). An accepted part is rebased on the
     swarm's branch and moves it forward, with no whole check, no land command and no change to main or its checkout, in a line apart from main's landings
     (`host/landing.ts#lineOf`). Its quick check counts its change from the swarm's branch, given as `BB_CHECK_BASE`
     (`model/host-contract.ts#CHECK_BASE_ENV`). `bin/ui-gallery` refuses a run of every surface in a part (`./bin/ui-gallery#hold_part`),
     which `bb visor part` tells it, unless the split gives that part `wholeRuns`, and then until one such run passes; a file of seeds draws in any part, and main's baseline in none. A part links no second repo (`domains/repos/index.ts#PART_LINKS_NONE`). One that changes
     another repo starts in that repo's project, from the worktree the plugin links to the lead (`domains/repos/index.ts#leadPlace`). The swarm's
     branch stays on the laptop: the plugin never pushes it. It deletes the branch in each repo whose main holds the swarm's work, once
     the parts are closed (`domains/swarm/index.ts#dropBranch`), and keeps it where that work reached no main (`domains/swarm/rules.ts#reposOnMain`)
     or where a part landed after the lead's last report (`domains/swarm/rules.ts#handedOverWhole`).
     What a part asks, reports or stops on goes to its lead in one notice at the lead's rest, once more when the lead leaves it, then to
     the chief as a word about the lead (`domains/swarm/wake.ts#createLeadWake`). A part's question goes there as it opens, while the part
     works on, and its plan and report once its turn ends (`domains/swarm/index.ts#asked`). The part's row says *Waits for the lead* until
     the lead was told of that very item, *The lead decides it* from then on, and *Waits for the lead* again once the lead left it twice (`read/partwait.ts#partWait`, `read/queue.ts#leadHas`). A part that closed before its work was in is told the
     same way. The lead reads, decides, steers, and restarts, drops or
     pauses a part with four tools of its own (`domains/swarm/tools.ts#LEAD_TOOLS`), and is refused what is yours, unless you answered it to the question it asked you for that part, about that very version of its plan or
     report: a one-way choice, a wider scope, a settings file, a real-system change not made, or an answer you took back
     (`domains/swarm/rules.ts#partIsUsers`). A part runs no act on a real system, your own words
     there included (`read/split.ts#PART_ACTS_NONE`). A part that changed a file the split does not give it is not merged
     (`read/split.ts#outsideRefusal`). Words you type in a part are followed there at once, and the lead is told
     (`domains/swarm/index.ts#hearWords`). A hold or a deferral of the lead holds its parts, and its end brings back those alone
     (`domains/swarm/holds.ts#createSwarmHolds`). A changed split reaches each open part (`domains/swarm/index.ts#writeThrough`).
     Closing the lead closes its parts, and what their worktrees hold keeps it open, as its own does (`domains/tasks/index.ts#closeTask`).
     Once every part is in, the lead takes the branch in each repo (`read/split.ts#takeBranch`) and hands over the whole. Its report, its
     Accept and its drafts are refused before that (`read/split.ts#leadRefusal`), and so is a report from a worktree that never held a
     part's commit (`host/landing.ts#neverHeld`). Its report runs the
     whole check (`domains/build/index.ts#startChecks`), which in visor asks for one gallery run of every surface when the UI changed
     (`model/host-contract.ts#CHECK_SWARM_ENV`), and the landing runs it again on the one commit it makes of the parts, where any stamped gallery run counts. A branch that already is that one commit is not checked twice: a land command that gives
     the same check whole, in quotes, is given the commit it passed on, as `BB_CHECKED_HEAD` (`model/host-contract.ts#CHECKED_HEAD_ENV`). The reasons are in
     `docs/adr/0003-swarm-mode.md`.
     In the list, each part keeps a row under its lead from the split's approval to the swarm's landing, and what waits on you stands on
     the lead's row alone (`read/swarm.ts#partStands`). The part's own row then says *asks you*. A part is in once its own record says it landed (`read/swarm.ts#withPartsIn`), for its row, the lead's
     count, the chief and the lead's tools alike. Its row then says done, and only one that closed without its work shows the red mark. The lead's page asks you to start the parts, with what each builds, changes and
     waits for (`app/swarm.tsx#SplitRows`). While they build it says how many are in, over a row for each and what comes after them
     (`app/StageSheet.tsx#SwarmSheet`). A question names the part it comes from, and shows how the others go on
     (`app/asks/question.tsx#QuestionSheet`). The report says where the work left the split and how the whole test run ended,
     each failed run with what it found (`app/asks/built.tsx#WholeRun`).
     An answer the lead gave a part stands there too, and *Decide it myself* takes it back while a revert undoes it and the lead did not
     take the part's work in (`read/takeback.ts#overrules`). The part stops what depends on it, and the question waits on you on the
     lead's page (`read/takeback.ts#askedAgain`): the lead cannot answer it again without your answer (`domains/swarm/rules.ts#partIsUsers`).
     The question goes once it ended in the part itself (`read/takeback.ts#withoutAsked`).
   - *Landing stages*: the task's row in the sidebar says *Merges once Claude is done* while its session still works, *Its turn,
     after* the task ahead, or *Last check before main*, with how long the stage in hand has run (`read/row.ts#rowSaid`). The Land stage of the task's page names the stage in hand
     (`read/landing.ts#landingLine`), and its sheet lists each stage, with how long each one that ended took
     (`read/landing.ts#landingStages`). Once the landing is over, that list stands behind *How it landed*, and the stage lists only the
     steps left after it. The plugin's own landing runs these, in order (`model/built.ts#LandStage`):
     the wait for the session to rest, the wait for the repo's turn, rebase, check, the land command, and
     fast-forward. A job lists only those its repos run (`host/landing.ts#stagesOf`). The host's job records each stage it enters with its time, names the
     job it waits behind while queued (`host/landing.ts#aheadOf`), and reads the last 10 lines its running command
     printed, which the Land sheet shows under *What runs now* (`host/landing.ts#progressOf`). Each stage that passed keeps its command, what came of it
     and the last 20 lines its command printed (`host/landing.ts#finish`). On the task page the Land stage leads with what the
     landing does now, then how far each stage got, and what each one ran (`app/record.tsx#LandingNow`, `app/asks/built.tsx#LandingStages`). A landing that
     stopped on you shows its sheet instead, with why, both ways out and how far each stage got (`app/asks/built.tsx#StoppedSheet`). The host's job keeps them in a file beside its pid file, so the host worker a reload of
     the plugin starts reads them back (`host/landing.ts#keptProgress`). The plugin asks it every 5 seconds and writes the task only when
     something changed (`domains/landing/index.ts#recordProgress`). The wait for the session to rest is the
     plugin's own (`read/landing.ts#withLandTrail`). A project's land command names its own stages by printing
     two kinds of line (`model/built.ts#LandMark`): `bb-land-stages: Sync main | Recheck | Push` once at its start, then
     `bb-land-stage: Recheck` as each starts. The host reads them each second while the command runs
     (`host/landing.ts#followMarks`), and a command that prints none shows one stage, the land command. A stop
     shows the try that stopped, marked on the stage it stopped in, and a hold's stop with the hold's reason, and that it lands again once the hold ends
     (`read/landing.ts#landText`). The next try starts a fresh list. A landing through pull requests lists no stages: the Land stage's
     line says where it stands, to open, who it waits on, or merged. Once the task opened several, each is one row with where it stands
     (`read/parts.ts#partsOf`); the plugin still records the stage it is in (`read/landing.ts#pullStageOf`).
     Its waits on the row say how long their stage has run (`read/move.ts#timedText`).
   - A task that landed, merged or changed no repo first sends its session on to its after-landing steps (`read/move.ts#afterLandingLeft`), and closes once they are done and its session rests (`domains/landing/index.ts#closeFinished`). *End the task*, in the menu of three dots on
     the task's page (`app/TaskMenu.tsx#TaskMenu`), closes it at any point, and asks a
     second press when a worktree still holds work (`domains/tasks/index.ts#closeTask`).
     bb removes the thread's own worktree once the thread is archived, so files not committed are
     lost (`domains/repos/index.ts#workLeft`). bb's archive also takes every visible child of the thread, so
     before a close the plugin moves each child that holds an open task or is in a turn under the chief (a top
     thread with no chief), and only finished and hidden children close with the task
     (`domains/tasks/index.ts#releaseLiveChildren`). The chief, not a parent kept open, takes the child: a parent
     kept open would wait on work it does not own, and the chief already takes every task with no parent. A finished task that work left keeps open stays open, and the
     chief hears once what each worktree holds (`domains/landing/index.ts#tellLeft`). Each start of the plugin
     tries again to close every finished task (`domains/landing/index.ts#resumeCutOff`). At an archive, the
     plugin deletes the REBASE_HEAD that git leaves after a continued rebase from a worktree that holds no work,
     as bb's teardown refuses a worktree that has one (`domains/repos/index.ts#clearStrayRebase`).
   - A change the user asks for on an open task that landed on main or changed no repo opens it again: its
     session quotes their words to `visor_reopen` (`domains/tasks/reopen.ts#reopenRefusal`). A fix of the task's
     own work within the agreed intent opens it with no words: the session gives its reason, the record keeps it,
     and each step of the plan revision that follows names a done-when line of the agreed intent
     (`read/plan.ts#planShapeRefusal`). Whether a step truly serves its line is the session's judgement, read again at the
     Built report. Its after-landing
     steps go back to todo (`domains/tasks/reopen.ts#reopened`), and the task builds again until its next Built
     report, a new version that lands on the user's Accept (`read/move.ts#hasLanded`). A closed task, or one whose
     pull requests merged, stays as it ended: the chief starts a new task for the change, on the same ticket.
   - A question names the earlier decision you must know of to answer it. A call that names none comes back to the session
     with the 50 closest earlier choices of other tasks that still stand (`read/stands.ts#stands`), one short line each, ranked by
     their rare words (`domains/decisions/closest.ts#closestTo`), and puts nothing on the page. A routine yes is not among them
     (`read/decided.ts#isRealChoice`). The session names one, or none, and calls
     again (`domains/decisions/precedents.ts#createPrecedents`), and the plugin logs which one it named, or none
     (`domains/decisions/looks.ts#createLooks`, printed by `bb visor looks`). A question that shares no word with any goes on the page at once.
     The sheet shows the named one in its own words, with its day, its task and who settled it
     (`app/asks/parts.tsx#EarlierDecision`). It never answers the question in your place.
   - An answer that changes the named decision says so under its name (`read/decided.ts#effectSaid`). Your press on it records
     the new decision with the one it takes the place of (`domains/decisions/precedents.ts#replacedWith`), and the old one no
     longer stands. Take the new one back, and the old one stands again, unless a later one took its place too (`read/stands.ts#replacedBy`). The chief and a lead
     never pick an answer that changes a decision of yours.
   - The same look comes before three more acts: a task's first plan (`domains/plan/index.ts#createPlan`), what the chief decides
     in your place (`domains/chief/tools/decide.ts#registerDecide`) and a task it starts (`domains/chief/tools/start.ts#registerStart`).
     Each is refused once with the closest earlier choices, where any shares its words, then names the one that matters, or none,
     and the one it goes against, if any. The log keeps both, and nothing of it is put before you. An answer the chief itself
     says goes against a decision of yours is refused, and comes to you. A task saved for later gets no such look, and neither
     does a landing run again.
   - A task that steps back withdraws every ask of a later stage still waiting on you. A step back is the intent asked
     again, a plan that waits again or was sent back, a Built report or an answer sent back, a report that
     waits again after its Accept was taken back, and a task opened again
     (`read/withdraw.ts#phaseInHand`). The store applies the rule on every write of the task or its interview
     (`domains/tasks/store.ts#putTask`, `read/withdraw.ts#withdrawLater`): the plan, the Built report, the answer, the
     pull request drafts, the replies and each question asked in a later stage read withdrawn, with why, and leave On
     you and the chief's queue. A question carries the stage it was asked in (`domains/decisions/index.ts#addDecision`).
     The session hears what was withdrawn, to write it again from the new state (`read/withdraw.ts#writeAgain`). A
     withdrawn plan is proposed again before any step starts (`domains/tasks/rules.ts#stepRefusal`), and a report,
     an answer, PR drafts or replies are refused while the task stands back in a stage they do not end
     (`read/withdraw.ts#laterRefusal`). A Slack message, a push and a merge belong to no stage, and stay.
   - A drafted Slack message you already answered never waits on you. Once you write in Slack, or from bb, where the
     draft would go, the store withdraws it (`read/withdraw.ts#withdrawAnswered`), and the session hears so. Your plain
     post in a DM answers each of its threads, and your reply in one thread answers that thread alone
     (`read/slack.ts#answersNote`). A first DM is withdrawn too once you write to that colleague, in a DM bb received a
     post of before or from bb (`read/withdraw.ts#withdrawFirstDm`). While your post is the last one there, a new draft is refused unless it says what it
     adds, which its card shows (`domains/slack/outgoing.ts#answeredRefusal`).
   - Do not send it, on the message's sheet, or your words to the chief end a draft: nothing is sent, and the session is
     refused another for the same post until a colleague posts there again or your own words ask for one
     (`domains/slack/outgoing.ts#answeredRefusal`). A draft that answered no post, such as a first DM, holds nothing
     back: the session is only told. You edit the text on the sheet yourself. Your words to
     the chief that say what to change send it back, and the session writes a new version.
   - A question you answer in the chat, or one that no longer applies, is closed by the session with `visor_question`: an
     answer needs your own words, typed after the question was asked. A Go takes only your press
     (`domains/decisions/index.ts#visor_question`).
   - A question holds what was handed over before it. While a question of the session's waits on you, and while the
     session works on your answer, a Built report, an answer and pull request drafts stay readable, and you can tell
     the session in the chat what to change, but they ask for no approval and draw no press (`read/held.ts#heldBy`): On you lists only the question, the Accept, End the task, Build it and Open presses
     are refused (`read/asks.ts#decidable`), and so is the chief's relay of them
     (`domains/chief/tools/relay.ts#registerRelay`). They ask again once the session rests on your answer
     (`domains/sessions/index.ts#settleAnswer`). An answer that adds a build step of Claude's, or one opened again, withdraws
     them, and the session writes a new version once the step is done (`read/withdraw.ts#withdrawOutbuilt`). A Go and
     the card that makes an answer task a change hold nothing.
   - A question or a Go is said on the row of the stage whose sheet draws it, and its press opens that sheet, in every
     stage and once every stage is over (`read/move.ts#homeOf`). In On you a task's question card comes before its one-way
     acts (`read/queue.ts#queueOf`).

A move that decides nothing reaches the session from the plugin, once, and never on a held task
(`domains/sessions/index.ts#sendOn`). A task whose workspace bb could not set up is sent nothing either, as a message
to it starts a new setup and never a turn: its row says *Did not start*, and its sheet gives bb's reason with one press,
*Open the chat*. The plugin's notice tells
the chief once, with bb's reason (`domains/sessions/index.ts#syncSetup`). bb's own card on the failure comes beside it.
bb refuses a message to such a task that names a sender thread or the plugin, and lets the user's own words through,
typed, pressed or passed on by the chief (`read/move.ts#SETUP_REFUSAL`); the chief decides nothing on it
(`domains/chief/tools/decide.ts#registerDecide`). Once a turn starts on it, its next rest sends it on as before.

A task's turn that the Mac's sleep cut ends with Claude Code's sleep error, which bb's provider-retry declines, as the
error carries no category. The plugin resumes that turn once, with bb's retry, after the Mac is fully awake: the host
reads `pmset -g systemstate` and a DarkWake, which lacks Graphics, never counts, and a minute after the wake lets its
network come up (`model/sleep.ts#awakeWithNetwork`). A held or deferred task waits for its release. bb's own card on
each failed turn still reaches the chief, and while the resume waits, bb refuses the chief's message to the task and
lets the user's own words through (`domains/sessions/sleep-cut.ts#SLEEP_CUT_REFUSAL`). A resumed turn that the sleep
cuts again also brings the chief the plugin's notice, and the plugin resumes it no more
(`domains/sessions/sleep-cut.ts#createSleepCuts`).

A held task's queued retry waits too. bb's provider-retry queues the retry of a turn that failed on a usage limit, and
asks the plugin before it sends it. While the task is held, whoever holds it and however, the plugin answers wait, and
the retry stays in bb's queue (`domains/sessions/index.ts#HELD_RETRY`). The message that ends the hold carries the
task on, and bb drops the retry its turn overtakes, or keeps it as Not sent when the provider never took its input.
When that message never arrives, the retry goes within 5 minutes of the release
(`domains/sessions/index.ts#HELD_RETRY_RECHECK_MS`). Your own message to a held task goes as before, but one queued
while bb's `resumeThreadsAfterRestart` is on (off by default) waits behind the retry. A thread deferred until a date
is not held: its retry goes.

**One read says where a task stands**: `read/move.ts#moveOf`, for the list, the task's page, the chief and what the
plugin does by itself. Beside the task's record it takes what bb says of the session's turn (`read/turn.ts#turnOf`): it
failed, bb tries it again and when, it waits for a place, the Mac slept, its machine does not answer. The plugin reads why
from bb's queue (`domains/sessions/turns.ts#createTurns`). How soon a change shows on an open page:

| Source | It shows within |
|---|---|
| The task's record, a session's turn, a card of bb's (bb pushes each) | about a second |
| A command in the terminal: its end, its prompt (`domains/decisions/index.ts#GO_READ_MS`) | 1 to 2 seconds |
| A wait for a test slot (`domains/ranks/index.ts#SLOT_READ_MS`) | 20 seconds |
| A ticket's status, GitHub's checks and reviews (`kernel/index.ts#SLOW_READ_CRON`) | 30 minutes, 2 minutes while checks have not finished, when the session rests, or your press on *read again* |

A command typed into a terminal by hand, with no Go, shows nowhere: bb does not tell it from an idle shell.

When a session rests with work left and nothing to ask, the plugin sends it on by itself, on every task, whoever
started it (`domains/sessions/index.ts#sendOn`, `read/queue.ts#chiefSendsOn`): its row reads as at work. It sends each
move once, and tells the session to say why when nothing is left for it to do. A session that rests with nothing sending
it on (a clear that did not come, a rest the plugin missed) goes on within two minutes, or its row says it rests
(`domains/sessions/stalled.ts#createStalledWatch`). An accepted report whose landing did not start at the rest is
tried again at least once a minute until it starts.

**A session says why it rests** (`domains/tasks/index.ts#visor_rest`): whose word ends the rest (yours, the chief's or its
lead's, or someone no link names), what it needs in the few words of its row, and why in a sentence, which its sheet
shows (`model/task.ts#restSchema`, `app/StuckSheet.tsx#RestSheet`). The chief says it for a session as it brings you the task
(`domains/chief/tools/bring.ts#restsFor`). The plugin sends no session on past its reason (`read/move.ts#restMove`). The
reason explains one move: it ends once the task's record shows another (`read/rest.ts#withoutPastRest`) or a message
reaches the session from anyone but the plugin (`domains/sessions/index.ts#endRest`), and a cleared context keeps it. One on the
chief wakes the chief, and so does one on someone no link names (`domains/chief/wake.ts#unlinkedWakeOf`): a rest the chief leaves becomes yours, as any item it leaves (`domains/chief/wake.ts#bringLeft`).

A session that rests again in the same place with no reason needs you, and its row says so: "Rests on step 3, no reason
given" (`read/move.ts#onceSent`, `read/row.ts#unsaidSaid`). Its sheet shows its last words, with one press to go on, or to
send what you type. Under Automatic the chief steers a child of its own there first. A turn that failed for good is not
sent on either: its row reads *Stopped on an error* until you or the chief send it on. A task you paused, stopped or
deferred is never sent on: it stands in For later.

**One text for each state.** The row's sentence (`read/queue.ts#saidOf`) is what the list, the stage in hand of the
task's page (`read/parts.ts#partsOf`), the notification, the chief's `visor_chief_tasks` and the task lines in its messages say. The chief's tool names a reviewer by login, and does not say that a turn went quiet. The page keeps words of
its own only where an ask of yours waits, on the stage that holds it. A red cross marks a failure alone
(`read/row.ts#isStop`). `./bb-plugin-visor/test/says.test.ts` reads every state on the list and the page: it fails on a state with no words, on two
that differ, and on a red cross on anything that is no failure. `./bb-plugin-visor/test/notify.test.ts` and
`./bb-plugin-visor/test/chief.test.ts` hold the notification and the chief's tool to the same sentence in every state.

What nobody is on needs you too, with the mark of an ask or of a stop, and never reads as a calm wait or as done
(`read/move.ts#Nobody`): a merge a branch rule blocks, a pull request nobody was asked to review, or approved and still a
draft, checks that run past a day (`read/move.ts#CHECKS_LATE_MS`), a pull request closed without a merge, a step that
waits on someone with no link that ends the wait, and a thread closed in bb while its finished work never landed
(`read/move.ts#closedUnlanded`). Each opens on what stands still and your word on it (`app/StuckSheet.tsx#NobodySheet`,
`#UnlandedSheet`). A task you end with visor's own press asks nothing more.

A thread you defer from its right-click menu (`app/deferrals.ts#deferAction`) stays quiet until its date: the
sidebar draws it in For later (`read/sidebar.ts#isAside`), and it sends no notification, shows no On you item and
wakes no chief (`domains/deferrals/index.ts#isDeferred`). A thread with no task has bb's own notices muted
meanwhile. At its date, by one timer armed for the earliest date (`domains/deferrals/index.ts#arm`), or at your
Undefer, it returns and the plugin looks at it once, so what it still waits on notifies then
(`domains/deferrals/index.ts#bringBack`). A task also returns at the write that changes its phase after you deferred
it, so a new ask of yours, a build or a landing shows in its group (`read/sidebar.ts#deferralOutgrown`).

Hold in an open task's right-click menu, beside Defer (`app/holds.ts#holdAction`), pauses it as the chief's hold
does: the chief's thread tells a working session to reach a safe point, and its landing stops
(`domains/chief/state.ts#pause`). The hold is yours, Automatic or not: the task stands in For later, and only your
word resumes it. Resume in the same menu sends that word. The menu of three dots on the
task's page holds the same acts as *Pause Claude* and *Let Claude go on* (`app/TaskMenu.tsx#TaskMenu`).

A task you defer until your word is held: *For later*, then *When I say so*, in the menu of the task's page
(`app/TaskMenu.tsx#TaskMenu`, `domains/tasks/index.ts#deferTask`), or
your words to the chief, which `visor_chief_hold` takes with `defer` and your quote (`domains/chief/tools/hold.ts#visor_chief_hold`).
Its move reads Deferred, and its row *Put off by you*, in place of what waited, a card in its thread included, so it leaves On you
(`read/move.ts#DEFERRED`), wakes no chief, and `visor_chief_tasks` and `visor_show` give when and your words. The sidebar
draws it in For later once its session rests (`read/sidebar.ts#sidebarGroupsOf`), its page says *Until you bring it back*, with *Bring it back*
(`app/TaskEnds.tsx#TaskEnds`), and its sheet says for how long. The chief's steer, pause or decision does not end it, Automatic or not, and
its stop cuts the session's turn and leaves the deferral (`domains/chief/tools/kit.ts#heldRefusal`). Only your own
message in its thread, your press, or words you wrote the chief since you deferred it, which it passes on, bring it
back (`domains/chief/tools/kit.ts#saidByUserSince`): a notice or another thread's message does not
(`kernel/said.ts#userReachedSince`).

Work or an idea you give the chief for later becomes a task under For later in one act, `visor_chief_start` with `later`
(`domains/chief/tools/start.ts#visor_chief_start`). bb keeps its ask unsent, so it runs no turn and has no worktree, ticket or card
until you take it up. Its row says *Not started yet*, or what it waits for first (`read/row.ts#savedSaid`), and its page gives the words that saved it, when you wrote them. The plugin moves the ask's send date ahead before it comes (`domains/sessions/saved.ts#moveAhead`), as bb
sends a message at its date. Your message in its thread, your *Bring it back*, or your words to the chief start it
(`domains/sessions/saved.ts#takeUp`): its ask goes first, on a worktree cut then, and any other message to it is refused. When
your words name what it waits for first and an open task makes that true, the chief tells you once that task lands or closes, and
starts nothing (`domains/sessions/saved.ts#readFirst`).

Every open task holds a priority: Urgent, Normal or Later, and Normal until someone sets it. The chief sets it
(`domains/chief/tools/priority.ts#visor_chief_priority`), and you override it at any time from a thread's right-click menu
(`app/ranks.ts#urgentAction`) or with `bb visor priority`: your latest choice wins. A task another open task waits on (one a step
or a `visor_wait` waits on, or the fix of a red main) is Urgent while the wait holds, unless you chose its level, and goes
before its waiters in its level. A stopped or deferred waiter's waits count for nothing (`domains/ranks/index.ts#createRanks`). `visor_chief_start`'s `unblocks` ties that wait on each task it names when the chief starts the fix of a fault they hit. A stopped landing that waits reads as waiting, off your On you, and the plugin runs it again once every fix it waits on landed (`domains/sessions/index.ts#createSessions`); a fix that closes without landing tells the session instead. Within one level, goal fit goes
first (`read/rank.ts#FIT_BAND`: work that removes a goal's limit, work that serves a goal, work no goal covers, and
work off a goal), then the task nearer to done, then the older one (`read/rank.ts#rankTasks`). A landed, merged or agreed task holds no priority and no place
(`domains/ranks/index.ts#createRanks`). The facts over the task's stages show Urgent, with the task it
unblocks when a wait set it, and nothing for Normal or Later (`app/TaskFacts.tsx#TaskFacts`), and `visor_chief_tasks` shows the rule that set it. From the levels the plugin derives one order of open tasks, and writes each
task's worktree folders, place in it, thread and swarm at load and at each change that can move it: a task's write, the set of open
tasks, a level and main's health, with no clock (`domains/ranks/index.ts#republish`). The
heavy-suite slots serve an urgent task's waiter first, then a run an urgent one stopped, then the rest, each by that
place, a landing first at one place, then in the order they came (`./bin/heavy-suite#placeOf`). When an
urgent quick or light task's run is first in line for the heavy or the commit slot, the plugin stops a holder that is
not urgent: it queues again and runs from its start after, the chief hears of it, and a landing's or a check's time
limit adds back what the stop cost (`domains/ranks/index.ts#yieldSlot`, `host/slots.ts#stoppedMs`). The slots are the heavy slot for suites and a full gallery's draw, the commit slot for
a project's commit gates, and the gallery slot for a fast gallery's draw, which runs beside the heavy one.
Each swarm has these three for itself, used by its lead and its parts, and every other task shares one set
(`./bin/heavy-suite#lockOf`). In a swarm's own slots no place counts: its runs go in the order they came, after an urgent
task's, a stopped one and a landing. A run is the task's whose thread started it, else the one's whose folder holds it
(`./bin/heavy-suite#taskOf`).
`visor_chief_tasks` shows each slot's holder and its waiters in that order, by task, each with its minutes
(`domains/ranks/index.ts#slots`). heavy-suite records the bb thread that started each run, so a run is named by the
task whose session started it wherever its folder is, else by the task whose folder holds it; a run no task holds is
named by the title of the thread that started it, or by what it is, such as a gallery draw outside any task
(`domains/ranks/index.ts#OUTSIDE_NAME`). A task whose run waits for a slot reads *Its turn to test, after* the holder on its row, with
the wait's clock, in place of Claude at work (`read/move.ts#SLOT_WAIT`, `domains/ranks/index.ts#readWaits`). A slot
with a waiter past 5 minutes wakes the chief once with its holder and each waiter's minutes, and not again until its
queue is empty; a run waiting behind its own task's run does not count (`domains/ranks/index.ts#tellChief`, `read/slots.ts#SLOT_WAIT_LONG_MS`).

A project can hold a goal for its current phase: its purpose, its measure and its end sign in your words, with the
date you set them, and what limits it today with the open task that owns that limit (`model/goals.ts#goalSchema`).
The plugin keeps it as changeable state (`domains/goals/index.ts#createGoals`), never in a lasting doc. The chief sets
the goal only on your quoted word, and its limit and owner on its own read (`domains/chief/tools/goal.ts#visor_chief_goal`);
`bb visor goals` prints them. Each task records when it entered each phase (`read/flow.ts#withPhase`), its building
marked on others while its own record waits on someone else, a review, checks, another task, a ticket or a colleague
(`read/flow.ts#waitsOnOthers`), but never while a part of a swarm it leads is out. Its time on hold, or its wait on you or stopped landing while it is set aside until a date, is marked as held
(`read/flow.ts#withHeld`, `read/flow.ts#withAside`), and no sum of time counts it. Each wait for a heavy-suite slot is logged on its machine
(`./bin/heavy-suite#WAITS`, `host/flow.ts#slotWaits`). The chief reads per project the time from a task's
start to its landing over 14 days, as building, waiting on you, waiting on others, waiting on the slot, landing and
stops (`read/flow.ts#flowOf`, `domains/flow/index.ts#createFlow`). A swarm counts there and on the Overview once, as its
lead (`domains/tasks/store.ts#wholeTasks`, `read/swarm.ts#withoutParts`), so its slot time is its lead's own waits: a part's wait is time the swarm builds.

**What runs on a clock.** Four reads run every 30 minutes, as no event of bb or git carries what they read
(`kernel/index.ts#SLOW_READ_CRON`): each open task's pull requests and tickets in flight
(`domains/pulls/live.ts#createLive`), the review requests of the Reviews page (`domains/reviews/index.ts#refresh`),
main's health, and bb's runs of each routine. A review comment or a ticket moved by hand reaches its task up to 30 minutes late; a pane's own
refresh reads at once. While a read shows a pull request's checks not started or running, the plugin reads that task
again every 2 minutes, for at most an hour per head commit, so a check that ends reaches its task within 2 minutes
(`domains/pulls/live.ts#followChecks`, `domains/pulls/live.ts#SETTLE_READ_MS`). Checks that a session recorded as waiting on someone outside
(`visor_checks_wait`) send it once, past an hour, to check whether the wait cleared and rerun the failed run
(`domains/pulls/live.ts#outsideRecheck`, `domains/sessions/index.ts#sendOnce`). The slots are read every 20 seconds, as nothing tells the plugin when a
run starts or stops waiting (`domains/ranks/index.ts#SLOT_READ_MS`). The same read watches each task's background commands and agents
(`domains/sessions/background.ts#createBackgroundWatch`). bb reports no output, progress or start time of one while it
runs, so a resting session's background task seen running past 45 minutes sends the session once to read it and stop it
if it hangs, and one still running 30 minutes after that tells the chief once. It also does a rest's work again for a session that nothing sent on
(`domains/sessions/stalled.ts#createStalledWatch`), and ends each wait on a time that came (`domains/sessions/index.ts#settleDue`). Everything else runs on an event: the ranks on a task's write
(`domains/ranks/index.ts#republish`), the chief's catch-up at the plugin's start and its values on a settings change
(`domains/chief/index.ts#createChief`), the standing context on a settings change and the host's watch of its files
(`domains/context/index.ts#createContext`), and a set-aside thread by one timer at its date
(`domains/deferrals/index.ts#arm`). A host call or the Slack link that the Mac's sleep cuts short logs no failure and
tells the chief nothing: it runs again after the wake (`model/sleep.ts#CutBySleep`).

**A routine that missed its work** reaches the chief once, and the user gets no notice (`domains/routines/index.ts#createRoutines`).
A run missed it when bb marks it failed, when bb cut its script, or when its session called `visor_run_failed`, as bb marks
an agent's run succeeded whatever the session wrote. Only a run in a thread of its own has that tool: a routine that writes to an existing thread cannot say it. A failed run whose retry bb still has to send, as at the reset of a usage limit, has not missed it yet. A run that met a sleep of the Mac is expected and never told: a
sleep lasts from the fall asleep to the next full wake (`host/wake.ts#sleepsIn`). The Mac's power log keeps about a week, and a failure before that is not told. A routine that runs again within the
hour is told only once it failed for an hour (`domains/routines/rule.ts#isDue`). One that bb did not start for an hour past its time is told
too (`domains/routines/rule.ts#isOverdue`). A routine the user switched off is not read. The chief hears of it again only after the routine worked.

While an open change task works in a repo whose `projects` entry names `mainCheck`, main's health is read every 30 minutes. The host runs
that command on main's head in a scratch worktree in the temp folder, never in the main checkout, and while main fails, on each open
change task's last commit merged onto main's head (`host/mainhealth.ts#mainCheck`). Before each read of main, the host fetches main's
upstream and fast-forwards a clean checkout on main to it, so a push from another laptop or developer reaches the
check. A checkout that cannot follow (it diverged, holds changes, or sits on another branch) reads red with why, and
names no fix (`host/mainhealth.ts#follow`). A failed fetch fails the read, and the last health stays. The check runs there as the project check's job, read in
short waits, so a project's `timeoutMinutes` has no cap (`domains/mainhealth/index.ts#readRepo`). A task whose commit passes fixes main, and the other open
tasks in its repo wait on it (`domains/mainhealth/index.ts#waits`). `visor_chief_tasks` shows each repo's health, with
the check's last lines while it fails.

**An ask for a new repo** is a change task with `newRepo` in place of a project: the plugin makes the empty folder a repo, `main` with
one empty commit, adds it to bb as a project, and starts the task on a worktree of it
(`domains/chief/tools/start.ts#makeRepo`, `host/repos.ts#createRepo`). A folder with files or inside a repo is refused. With
`github`, which the chief sets only when the ask names a GitHub repo, origin is `https://<login>@github.com/<login>/<folder>.git`
with the folder's `ghLogins` login; the plugin creates nothing on GitHub, and the task asks the user's Go for that.
Without `github`, the repo gets its own `projects` entry that lands on main: every key of the folder that holds it but
how that folder lands, kept in the laptop's `settings/local.json` and set live (`domains/settings/index.ts#landOnMain`).
A pull request draft for a repo with no origin remote is refused (`domains/pulls/drafts.ts#visor_propose_pulls`).

**An answer task** changes no repo. It has no project check, no review agent, no Built report and
no pull request (`skills/run-task/stages/answer.md#No ceremony of a change`). In a git project it runs on a worktree of
its own, cut from origin's default branch: the project's checkout can sit on any branch, and bb shows that branch's
pull request on each thread in it. A folder with no git is read where it is, and refuses a change task, which could write
no file there; a folder that does not exist takes no task (`domains/sessions/where.ts#whereTaskRuns`).
`gate-read-only.sh` refuses its edits outside its thread storage and the temp folder
(`./claude/guards/hooks/gate-read-only.sh#the threads of the visor plugin that change no repo`).
When what it found needs a repo changed, it becomes a change task in the same thread, so the research
stays at hand: on the user's own words, on their press beside End the task when the answer names the
change it leads to, which has the session plan the change at once (`domains/build/index.ts#answer_build`): the press reads as
the change itself when that is short, and *Build it* when it is not. Or on
their press on a switch card the session puts. No chief tool presses Build it, and the chief never takes a switch
card, Automatic or not (`read/chief.ts#chiefMayNot`). Only before the user agreed with the
answer, as End the task ends it (`domains/tasks/switch.ts#switchRefusal`). The answer then stays for reading in
the Answer sheet, which a link under the task's list opens (`app/ListTab.tsx#ListTab`), and the change finds its own intent and plan before it edits anything.
An agreed answer that names a change keeps its Build this press: it starts one new change task under the chief,
whose ask carries the change line, the answer, its findings, its report, its mockups and its pictures, and the Answer sheet then links to that
task (`domains/build/index.ts#buildAgreed`).

**A mechanic task** is an ask that names every act and writes no file outside its thread storage, such as a ticket move and one
comment, that the chief's `visor_chief_act` refused: a one-way act, a value to judge or words to draft. An act the user's
words name and fix runs through `visor_chief_act` with no task at all. The chief picks it only for such an ask (`domains/chief/tools/start.ts#KIND_NEEDED`). It runs at once, where
an answer task runs, with no intent, plan, steps, report or pull request: the plugin refuses those
tools on it (`read/mechanic.ts#mechanicRefusal`). Each outward act the user's words fix runs with `visor_act`, every other one is a Go card, and a choice only the user can make is a
question card (`visor_ask`). It ends on `visor_finish` and its short
report (`domains/tasks/index.ts#visor_finish`). A report with part of the ask left undone (`left`) keeps the task open
in the user's On you and tells the chief what is left, to bring it to the user: what to start for the rest is
theirs (`read/move.ts#stoppedShort`).
Otherwise the plugin closes it once its session rests and the plugin recorded the end of every Go command of it, since closing archives the
thread, cuts a command still running and refuses the end's notice (`domains/landing/index.ts#closeFinished`).

**The Overview page** shows the state of the work at a glance, and bb opens on it at a fresh start, while a thread's
link still opens its thread (`app/OverviewPage.tsx#OverviewPage`, `read/start.ts#opensOverview`). It opens
on what needs you first, on its whole sheet, answered in place (`app/WaitsOnYou.tsx#WaitsOnYou`); a phone shows the
first question over the task list, or the whole sheet when only one thing waits. The line over it says what went on since
you left (`read/home.ts#daySaid`), counted on the server for every device: a visit ends after 30 minutes with no touch
(`model/visit.ts#touched`). It says in bold what no row of the list does: a main that fails with nobody on it, and
accounts that are all spent or soon will be (`read/faults.ts#faultsOf`). The usage is read from every account the work
can use, bb's account pool or the machine's own logins (`domains/usage/index.ts#createUsage`): one spent account is no
stop while another of its provider has room (`read/usage.ts#stopsOf`). An account that cannot sign in shows with the usage and
is no bold line, even when no other serves. Two pages stand behind it: what the chief
decided for you and what is done since you left, and the last 7 days, with each
account's usage and its pace first (`read/usage.ts#windowReadOf`), then each task's time over one axis, with no task on hold (`read/timeline.ts#stretchesOf`),
whose move the week's time was (`read/timeline.ts#weekOf`) and what landed each day (`read/landed.ts#landedDays`). Where
nothing waits, the Overview says so, with what needs you next. At a desk it shows the 7 days under it, and on a phone the task list, with the
7 days a press away. While bb reconnects, it stays as it was, with one quiet line
that gives its time. Once bb gave no answer for 32 seconds in view, or refused the read, it says that what needs you is
not known, and why. It asks bb again by itself until it knows, also while the live connection stays out but other
requests get through (`app/outage.ts#createOutage`). The task list, the chief's pane and a task's page do the same. What the app cannot read itself comes
from one read, each part on its own (`domains/overview/index.ts#createOverview`).

A task that is over says the tokens it used in one quiet line on its page (`app/TaskUse.tsx#TaskUse`), its subagents' included, and
a swarm's lead adds up its sessions. The plugin counts them from Claude Code's own transcripts on the Mac when the task closes, and
when its page or the chief asks for one that changed since its count (`domains/tokens/index.ts#createTokens`). Nothing counts in
between. A use that cannot be read is said so, never given as 0 (`read/tokens.ts#useLine`). `visor_chief_tasks` gives the chief the
same line. Only the total is kept, and no word of a session. What this rests on is in `docs/research/tokens-per-task.md`.

**The Decisions page** shows who decides each kind of question, you or the chief, with how often the chief's guess was
your answer (`app/DecisionsPage.tsx`, `read/decided.ts#guessedOf`). Beside it stands every answer you and the chief gave,
newest first, with a search. The list stands still while you read it: an answer that lands meanwhile waits behind one line
at its foot, whose press shows it on top. Another kind, another search or a return after hours away shows it too (`app/DecisionsPage.tsx#AnswersColumn`).

**Three switches** stand at the end of a page's title bar at a desk, and in the header of the chief's thread
(`app/ChiefSwitches.tsx#AttentionSwitches`, `read/switches.ts#automaticItemOf`, `#bellItemOf`, `#toolCallsItemOf`). One is Automatic: whether the chief
takes the decisions a revert undoes. Another is a bell, which turns bb's phone, desktop and web notifications on or off. The third is an eye, which keeps
the tool calls shown in every chat (the `showToolCalls` setting). It is off by default: a chat then hides the tool calls of a
turn that runs, with the lines Claude said between them (`app/QuietChat.tsx#QuietChat`), and keeps every reply of a turn that is over. bb folds a finished turn into one row, whose press opens them
(`domains/settings/tool-calls.ts#foldTurns`). In the place of bb's *Working* stands one line (`app/LiveLine.tsx#LiveLine`,
`read/now.ts#liveLineOf`): Claude's latest thought and how long the turn runs, or what it waits for. After the reply it
stays only while a command or a helper still runs, or while the task waits on you. It leaves out each sentence that holds
a key, a path, a common command or a name in code (`read/spoken.ts#tellable`). It also leaves out a quoted passage and a sentence that says who said what. A colleague's words told in any other way can still show.
Claude ends the reply to longer work with a short block (`read/story.ts#STORY_RULE`), which the chat draws folded as *How I got here*
(`app/HowIGotHere.tsx#HowIGotHere`): what it found, tried, gave up and decided. A wrong turn, or what it gave up, shows in
yellow with no press. A quick question gets no block.

**A peer review** of a colleague's pull request is drafted from the Reviews page in a hidden
session (`domains/reviews/index.ts#draft`). The session reads its own worktree of the repo, on a local
branch named as the pull request's head branch, at its head commit, so bb's button shows that pull request.
The checkout's env files and the instructions git ignores are copied in. Its `node_modules` are not, as they
belong to the checkout's branch: the session installs only to run a test. The worktree lives in `~/.local/state/bb-work/reviews`, as bb refuses a session's folder
inside its own storage. In the checkout, git fetches the pull request, adds the worktree and marks the
branch it made in its config; the checkout's branch and files stay (`host/reviews.ts#peerCheckout`). When the checkout already has a branch of
that name, the worktree is detached and bb shows no pull request. Archiving the session removes the
worktree, never forced, and the branch while it sits where the plugin made it (`host/reviews.ts#dropPeerCheckout`).
It is not a task. Approve is off while a *Must change* comment is kept (`read/reviewsheets.ts#sendWords`).
The page lists what GitHub asks you to review, and each pull request you name to the chief, whoever GitHub asks: on your
quoted words the chief puts it there and starts this same review (`domains/chief/tools/review.ts#visor_chief_review`,
`domains/reviews/index.ts#start`). Your own pull request, a merged or closed one, and one whose repo no bb project holds
are refused. One you named stays until it is merged or closed, and naming one again drafts it afresh. A skill or a routine
of your own can fill in each one's triage (what a revert undoes, who would notice a mistake, the problem and the solution)
through `review_triage` (`domains/reviews/index.ts#review_triage`); this repo ships none.

## What the chief may do, and what stops it

Each limit is checked by the plugin's code, never by the chief's prompt.

- The plugin wakes it only when it can act, once per item (`domains/chief/wake.ts#wakeFor`), and for each Built
  report that is yours, Automatic On or Off, to bring it with its guess.
  An ask it may take reaches it as the ask opens, also while the session works on or its background agents run: a question, the
  interview's own, an intent written back, a plan or a report (`domains/chief/wake.ts#wakeOnAsk`). A session that stopped, a
  landing that stopped and a wait with no link reach it at the session's rest.
  While it works, the plugin sends no notice of an item that waits: its turn's end wakes it, in one notice, for what still waits then
  (`domains/chief/wake.ts#turnEnded`), so it is never woken for an item it took in that turn. The plugin's load runs
  the same turn end once, after it sends on the sessions it missed, for a turn that ended while it was down
  (`domains/chief/index.ts#turnEnded`).
  The plugin keeps which item it handed to the chief on each task, and whether the chief was told of it (`domains/chief/state.ts#woken`).
  The task's row, your On you and the notifications read that record. With Automatic On, a row says *The chief decides it
  for you* only once the chief was told of that very item, and *Waits for the chief* while the chief works on something else
  (`read/queue.ts#chiefHas`). An item with no such record, or whose notice bb did not take, is in your On you, and
  notifies you (`domains/tasks/notify.ts#onYouItem`). A hold of the task takes its item back, and the hold's end hands it over again.
  A rewritten intent or interview question is a new item (`read/asks.ts#agreeKey`, `#answerKey`). The chief may not decide a
  version that it did not read since the plugin's load (`domains/chief/tools/kit.ts#unreadRefusal`).
  A Go is yours alone and stands in your On you as its own item, so it holds no other ask back from the chief
  (`read/asks.ts#pastGoes`). A plan behind a question of yours comes after your answer, which may change it.
  A plan, a Built report, an answer or an intent written back leaves your On you while its session works, as the
  session may be replacing it, and comes back at its rest with no second notification when it did not change
  (`read/asks.ts#ASK_LIST`, `domains/tasks/notify.ts#createNotifier`). With Automatic On, a plan, a report or an intent that the
  chief has, that it brought to you, or whose notice bb did not take stays in view while the session works, in the list
  and on the task's page alike (`read/queue.ts#openState`).
  An item it was told of and left waiting once its turn ends goes to your On you (`domains/chief/wake.ts#bringLeft`), an ask
  also while the session works, but not while the notice of its wake still waits queued behind its turn (`kernel/index.ts#queuedBehind`).
  What a turn's end could not settle, as when bb failed a read, is looked at again a few seconds later (`domains/chief/wake.ts#LOOK_AGAIN_MS`).
  bb wakes it when a child fails, is interrupted or waits on a card (`domains/chief/wake.ts#parentNotifications`).
  When a task of its own lands on main, merges (every pull request), is archived by bb, or starts a turn after a failed
  one, the plugin keeps the event and starts no chief turn (`domains/chief/events.ts#TaskEvent`). Its next `visor_chief_tasks`
  read lists them once, in `heard` (`domains/chief/state.ts#takeHeard`), so your chat gets no message for an event
  that asks nothing of you. A child that failed on
  a usage limit is restarted by bb's provider-retry once the limit lifts, and a held one once its hold ended too, and the chief promises no restart of its own
  (`domains/chief/instructions.ts#CHIEF_INSTRUCTIONS`).
  A child that rests on a step waiting with no `waitsOn` link, which no open wait on a thread or a time holds, wakes it once for that step and note, and once more when a wait that held it ended with the step still waiting, as nothing else
  wakes that session: it can link the wait, while the step stands in your On you (`domains/chief/wake.ts#unlinkedWakeOf`).
  With Automatic On, a session it steers is out of your On you while the steer is its (`read/queue.ts#chiefHas`).
  A turn that ends with no message to that session wakes it once more, and a second such turn brings the steer to
  your On you (`domains/chief/wake.ts#bringLeft`), as does a second wake that bb did not take. Once its message reaches that session, a stop on the same move
  wakes it again (`domains/chief/tools/tell.ts#steered`).
- What it needs of you itself (which task you mean, whether a phase is over, a yes) is a card with options you press
  (`domains/chief/tools/ask.ts#visor_chief_ask`): in its message where its `::ask{id="…"}` line stands, and in your
  On you, with a field for your own words (`app/ChiefAsk.tsx#ChiefAskSheet`, `read/beside.ts#chiefAsksOf`). It notifies
  you once, and your press stands in the decision record (`domains/chief/asks.ts#createAsks`).
- A decision you type to it that answers nothing that waited is kept in the decision record, with your exact words and the
  whole message (`domains/chief/tools/keep.ts#visor_chief_keep`). It reads the closest earlier choices first, and the
  decision takes the place of the one it names: your latest word wins. One on how agents work also names the open task that
  makes it hold. Its message draws it where the `::kept{id="…"}` line stands (`app/StatusLine.tsx#KeptDirective`), with Right
  and Undo, or Keep the old one (`app/ChiefDecided.tsx#KeptPresses`), as the Decisions page does. Until you press Right, the
  chief decides nothing by it (`domains/chief/tools/kit.ts#unpressedRefusal`). Undo is told to the chief, and brings back
  the decision it replaced. One that a newer decision replaced shows that one, and has no press.
- It never writes where a task stands. Its messages carry a line per task, `::task{id="thr_…"}`, and `::on-you` for
  what waits on you: bb draws each from the task's record when you read the message, so a message read hours later
  shows the state then (`read/statusline.ts#statusLine`, `app/StatusLine.tsx#TaskDirective`, `#OnYouDirective`).
  `visor_chief_tasks` gives it these lines to write, and its wake notices name the task and why, never the move
  (`read/lines.ts#taskRef`, `domains/chief/tools/tasks.ts#ON_YOU_REF`; `domains/chief/wake.ts#WOKEN_TITLE`). Every plugin notice to
  the chief is for the chief alone, so your chat never shows it (`domains/chief/wake.ts#toChief`,
  `kernel/notice.ts#noticePart`), and its reply to one is not kept as its talk with you (`kernel/said.ts#lastTalk`).
  Its instructions, and no check, ask it to answer a wake with each task's card and its reason in one sentence,
  and to add no card under bb's own notice of a child that failed, was interrupted or waits on a card, which you see
  as a card already (`domains/chief/instructions.ts#CHIEF_INSTRUCTIONS`). A reply that names a task in
  prose, by its thread id, key or title, or states a task's state by hand, is logged in the plugin's log and never
  sent back, since a Stop hook runs after bb drew the reply (`read/claims.ts#claimsIn`). A line that names no task
  draws one plain sentence, and one whose decision is none of the task's questions draws the task's card
  (`app/StatusLine.tsx#NO_TASK`, `read/statusline.ts#decisionStatus`). Either is sent back to the chief once, as its
  turn ends, with the right lines (`read/lines.ts#sendBackOf`;
  `./claude/guards/hooks/gate-chief-status.sh#it sends back a wrong ::task line, never the wording`). A `visor_chief_bring` why that states a step, a decision or a hold is refused (`domains/chief/tools/bring.ts#WHY_STATES`), and a bring of a task whose record asks you nothing must say what it needs of you.
- It starts a task only on your quoted ask, on your press on a card, or with Automatic On to fix a fault in a project that
  holds `bb-plugin-visor/package.json` (`domains/chief/tools/start.ts#visor_chief_start`, `domains/chief/index.ts#SETUP_MARK`),
  one such task per project at a time (`domains/chief/tools/start.ts#selfStarted`). An answer or mechanic task whose
  ask opens with an order to review a colleague's pull request is refused, as the Reviews page runs that review
  (`read/review.ts#pullsToReview`, `domains/chief/tools/start.ts#peerReviewRefusal`), a merged one too; one in a repo
  no bb project holds still starts. It never starts a task for what a
  stopped-short task left, not even on the words of its first ask: it brings that to you
  (`domains/chief/tools/start.ts#stoppedShortOn`).
- It decides in your place by the Automatic switch (`read/chief.ts#chiefMay`;
  `domains/chief/tools/decide.ts#visor_chief_decide`): Off, only a question a revert undoes, on a decision you took;
  On, every decision a revert undoes, on its own tasks (`read/asks.ts#automaticTakes`).
- Everything a task in a work folder asks (a question, the interview, a plan, a Built report) is yours, Automatic
  On or Off, and wakes the chief only for a Built report, which it brings to you with its guess (no notice reaches
  the chief while the setting cannot be read): a folder whose `projects` entry sets `work`, or one whose setting cannot be
  read (`domains/settings/index.ts#projectSchema`; `read/asks.ts#workIsUsers`; `domains/chief/tools/decide.ts#visor_chief_decide`).
- With Automatic On, a Built report's drifts are the chief's to judge at every tier: you read them, and the chief
  sends the report back with a note for a drift it rejects (`domains/chief/tools/decide.ts#visor_chief_decide`).
- A Built report with anything on its not-done list, a real-system change the plan proposed in no step, is yours, Automatic or not: it stays in your On you, and the chief may not
  accept or send it back (`read/asks.ts#builtIsUsers`).
- A Go and a one-way question stay yours (`read/chief.ts#chiefMayNot`), and so do a merge, a post and a message to send
  (`domains/chief/tools/relay.ts#visor_chief_relay`). The chief opens a pull request, or writes its new draft on it, only on your quoted
  words that ask for it (`domains/chief/tools/relay.ts#asksForDrafts`). The plugin pushes a session's
  commits to its task's own pull request by itself (`domains/pulls/live.ts#pushFixes`).
- Your words reach a session or a decision only with a quote you wrote (`kernel/said.ts#userSaid`;
  `domains/chief/tools/relay.ts#visor_chief_relay`, `domains/chief/tools/tell.ts#visor_chief_tell`).
- Your press on a card stands in place of a quote for three acts, a start, a tell and a project's goal, named by its decision id
  (`domains/chief/tools/kit.ts#pressedByUser`, `#PRESS_DESCRIPTION`). You took it yourself, it stands, and it
  answers a question, an interview question or a plan's choice. A Go, a switch card, an approval, an answer passed on
  from typed words and an answer you changed since are refused. A start's ask holds the words you chose, and a swarm
  starts only on a card that names one (`domains/chief/tools/start.ts#uncovered`). The plugin writes your choice into
  the ask or the message, never the chief. A press never ends a hold that waits for your word, nor a deferral. A hold the chief took under Automatic ends with it, as with the chief's own steer
  (`domains/chief/tools/tell.ts#visor_chief_tell`). Every other act that asks your quote still asks it.
- A message it tells, to one task or the same to a list, answers the chief at once and goes out in the background, tried again when bb fails it: the
  task's record keeps it once it arrives, and the chief hears only when it never does (`domains/chief/tools/tell.ts#deliver`).
- It holds and tells only its own child (`domains/chief/tools/hold.ts#visor_chief_hold`, `domains/chief/tools/tell.ts#visor_chief_tell`). Archiving
  and deferring need your quote (`domains/chief/tools/hold.ts#visor_chief_hold`), except one archive: with Automatic On, a
  held task whose whole scope a landed task covers, named in `coveredBy` (`domains/chief/tools/hold.ts#coverRefusal`).
  That archive moves the held task's own card to done, with a Trello comment naming the landed task and the
  chief's reason (`domains/tickets/index.ts#finishCards`, the host's `host/tickets.ts#ticketComment`).
- It sets each task's priority, and sets one in your name only on your quoted word (`domains/chief/tools/priority.ts#visor_chief_priority`).
- It reads the whole picture first: each goal with its limit and owner, the flow, each stale wait, a step waiting
  with no `waitsOn` link that no open wait holds (`domains/chief/tools/tasks.ts#staleWaits`), and each open wait with where its target
  stands or the time it ends (`domains/chief/tools/tasks.ts#openWaits`). It never promises a session to tell it later: `visor_chief_tell`
  refuses that steer (`domains/chief/tools/tell.ts#PROMISE_TO_TELL`). A steer or a send-back that claims a rule of
  the user's cites a decision they took or a file that holds its words, or it is refused, the user's quoted words or press
  beside it included (`domains/chief/tools/kit.ts#citedRule`). Each start, decision and steer names the goal
  it serves, which the record keeps (`domains/chief/tools/kit.ts#readGoal`). A start on a limit that an open task
  owns is refused unless the chief names another cause: the owner takes the new symptom in
  (`domains/chief/tools/start.ts#otherCause`). A start in the setup first fetches origin, and is refused while
  origin's main holds commits the setup's main lacks, or the fetch fails: the sync's pull brings it in step
  (`host/mainhealth.ts#originAhead`).
- Under Automatic, at most `sessionCap` of its children work at once, a swarm as one and its parts outside the cap, by the order of their priority: the cap pauses
  the last in that order past it at a safe point, as a hold of the chief's, and resumes it when a place frees (`domains/chief/cap.ts#createCap`).
- Its standing wishes (act on your latest word, act on small things) are in its instructions
  (`domains/chief/instructions.ts#CHIEF_INSTRUCTIONS`). They say when it uses each tool, and each tool's description holds the rules of its moment. bb caps the instructions and not a description, and Claude Code gives a description whole to a chief that loads the tool with ToolSearch (with its tool search off, it cuts one at 4,096 characters). A test fails once the instructions pass a budget that leaves room for its notes and its last talk (`domains/chief/instructions.ts#CHIEF_INSTRUCTIONS_BUDGET`). Its notes of short-lived state, each with its end, outlive a reset (`domains/chief/tools/carry.ts#visor_chief_carry_over`), and the tool refuses a note with no end, and one that holds work you gave. At a reset, the plugin's or the user's, it names each kept note in keep or drop, as the ask lists them. Its instructions never pass bb's limit of 32768 characters: the oldest talk leaves first, then the oldest notes, and only your standing principles are cut, under a mark that says so (`domains/chief/instructions.ts#chiefContext`). The instructions name each note left out by its number, and `visor_chief_tasks` gives it whole (`domains/chief/instructions.ts#notesLeftOut`). The plugin also keeps the last messages of its talk with the user, its replies to them included, and its next context holds them (`kernel/said.ts#lastTalk`, `domains/sessions/index.ts#LAST_TALK`).

## What the plugin cannot close

**bb's holes.**

- bb cannot tell your press in a pane from an agent calling the same endpoint.
- The chief has a shell.
- A session may write a repo's `.git` folder, so one that writes the ref file of main itself
  passes the guard on this repo's main (`./.githooks/reference-transaction#writes the ref file itself`).
- A session keeps the tool schemas it started with: after a plugin change adds a field, its call
  with the field is refused (seen 2026-11-18 with `onUser` and `quote`). `bb thread clear` refreshes
  the tools and the instructions, and `bb thread stop` does not (seen 2026-11-20 on the practice bb).
  So the chief takes a changed tool of its own only after a clear, by hand or at its next reset.

**The hooks outside the plugin** narrow them. They are the guards, a Claude Code plugin in `./claude/guards`, which `bin/install` installs. The two command gates
read only what a session types, so a script file that makes the call passes them
(`./claude/guards/hooks/gate-real-systems.sh#a session's honest shortcut around a refusal`). So do the browser on bb's page and a
change to the plugin's settings (`bb plugin config visor`), which no hook reads.

| Hook | Refuses | Where |
|---|---|---|
| `gate-real-systems.sh` | A real-system command, an acli, gh or trelly write but a comment, an attachment or a move on the task's own card, a `bb visor` write but `card`, `describe-card` and `card-steps`, a visor plugin rpc method but its reads, an emptied `BB_THREAD_ID`, a git write in a bb terminal, a close, restart or send on a Go terminal whose command still runs. A script run with `--apply` that names prod or staging waits too, and so do a read of client data and an account setup script's `--apply` on any account. `visor_go` asks the hook first and refuses a card for a command it passes, but for a script file, sudo or git, which it does not judge alone (`domains/decisions/index.ts#BEYOND_HOOK`). The card says what the command's password store asks of the user: the hook reads the store from the env files of the command's folder (`./claude/guards/hooks/varlock_stores.py#def stores`), and only a command that needs 1Password waits for its app. The practice bb (ports 38990, 38992 and 39000-39198) is exempt, and so are a start of a deploy workflow the policy file names, on main (`./claude/guards/hooks/gate-real-systems.sh#standing_deploy`) and a rerun of the checks of an open pull request the task opened (`./claude/guards/hooks/gate-real-systems.sh#task_rerun`). So is an aws or cdk deploy command on a dev account the policy file names, but a delete or loss of data, a purchase, IAM, sign-in, Organizations or billing (`./claude/guards/hooks/gate-real-systems.sh#The dev accounts`). The policy file is `~/.claude/bb-policy.json`, which the user's private layer provides (`./claude/guards/hooks/gate-real-systems.sh#def load_policy`) | `./claude/guards/hooks/gate-real-systems.sh#What waits, at command position` |
| `gate-typed-asks.sh` | A last reply of a task's session or of the chief that asks the user to type a word ("reply yes", "Should I start it?", "tell me what you see"), and any question of the chief's with no card, sent back once (Stop) | `./claude/guards/hooks/gate-typed-asks.sh#Stop hook for the visor plugin's task threads and the chief's` |
| `gate-unanswered.sh` | Every tool call of a task's session while a question the user typed in its chat has no answer there. A steer that asks nothing, another thread's message, a text the plugin sent on a press, the task's own ask, a subagent's call and a question of an earlier turn pass. It reads the session's transcript (`./claude/guards/hooks/unanswered.py#def unanswered`), and asks bb whether the user typed the question (`domains/tasks/index.ts#wrote`) | `./claude/guards/hooks/gate-unanswered.sh#gets its answer there` |
| `gate-read-only.sh` | An edit by an answer or mechanic task, a peer review's session, or a change task before its steps are in force or in a project's git checkout rather than a worktree. A change task's write or commit in any project's main checkout, its own included: the reason names the worktree or the `visor_link_repo` call (`domains/repos/index.ts#mainCheckoutRefusal`). What git ignores passes, and so does a command that puts back what the head holds. A shell command's file write outside the thread storage and the temp folder too (a redirect, `cp`, `rsync`, `sed -i`, `git clone`), but an append to `~/.claude/papercuts.md`; it guards against mistakes, not evasion, so a script's own writes pass | `./claude/guards/hooks/gate-read-only.sh#the threads of the visor plugin that change no repo` |
| `gate-sleep-waits.sh` | A fixed `sleep` over 2 seconds outside a loop, in the foreground and the background alike. A sleep inside a while, until or for loop, and a settle of 2 seconds or less, pass. The reason names run_in_background, Monitor and visor_wait | `./claude/guards/hooks/gate-sleep-waits.sh#a session never waits by sleeping a fixed time` |
| `worktree-install.sh` | A command in a worktree bb made whose packages fail to install. Before its first command there, it installs them with `bin/npm-ready` | `./claude/guards/hooks/worktree-install.sh#bb_worktrees` |
| `gate-rules.sh` | `gh pr create` and `gh pr merge` from a session or the chief, and in bb a Jira, Confluence, Slack or Notion connector write, and the other habits its header lists | `./claude/guards/hooks/gate-rules.sh#gh pr create / gh pr merge` |
| `allow-claude-config.sh` | Nothing by itself. It lets an edit inside `~/.claude` through with no prompt, but for the settings files, the hooks, the policy file and the plugin records. It asks you before an edit of the guards' own files or the policy file | `./claude/guards/hooks/allow-claude-config.sh#Asked first, in every mode` |
| `gate-chief-status.sh` | A reply of the chief with a wrong `::task` line, once. It logs one that states by hand where a task stands | `./claude/guards/hooks/gate-chief-status.sh#it sends back a wrong ::task line, never the wording` |
| `check-reply.sh` | Nothing: it logs where a reply breaks the style rules, in `~/.claude/reply-checks.jsonl` | `./claude/guards/hooks/check-reply.sh#Log only` |
| `reference-transaction` | A move of this repo's main from a shell that carries `BB_THREAD_ID` | `./.githooks/reference-transaction#takes no move from a bb session's shell` |
| `post-merge` | Nothing: a merge that moves main applies it at once (`./bin/install --apply`) | `./.githooks/post-merge#A merge that moves main` |

`./bin/setup-bb` turns the git hooks on (`./bin/setup-bb#core.hooksPath .githooks`). Outside this repo, no
hook stops a session from moving main by hand: the run-task skill tells it the plugin lands.

**The foreground budget** is no hook: Claude Code moves any foreground command past 15 seconds to the
background by itself, so no command holds a session while a message waits
(set by `./bin/install#CLAUDE_CODE_AUTO_BACKGROUND_TIMEOUT_MS` in the person's own Claude settings).

**The asked act's limit**, on purpose. Its trace guards against an honest mistake, a value the session worked
out and you never named, not against a session that hides one: a read that only echoes a value traces it, and a
quote that names a ticket key names every act on that ticket (`domains/acts/trace.ts#namesAct`). The hook's one-way
class, and the read-back in the reply and in `bb visor acts`, bound what such a slip reaches.

**The quote limit**, on purpose. The check that a quote is yours finds four or more of your
characters anywhere you wrote to the thread or the chief (`kernel/said.ts#quoted`). For a task's step, its
reopening and a line of its draft, one check says what counts (`domains/tasks/index.ts#saidToTask`): your words
in its thread, those you wrote to the chief once the chief wrote to it, those of yours in its ask, your note on a card, and what you typed on its sheets. The chief's own words never count, nor does
the text of a card. An option you picked on the Intent sheet stands behind a draft's line, and closes no step. A shorter
quote, such as yes or ok, counts only as the whole of your latest message there, or in a thread whose
message reached it (`kernel/said.ts#userSaid`), and a draft's line also takes it as the whole of any message in the task's thread or on its sheets. It stops a quote no one wrote. A long quote is not
tied to the decision at hand, and it stays that way until a case shows it must. A press is tied to its card, but the
check reads words, not meaning: an ask that holds the words you chose can ask for more beside them. The interview is such a case: `visor_intent` counts only what you
typed in the task's thread after the question was written (`kernel/said.ts#typedSince`), and `visor_brainstorm` does the same for
a reaction, a yes to the draft and the end of a brainstorm. `visor_switch` also takes words the chief passed on, both typed and passed on after the research began.

## What a session knows

- **Claude Code, at start**: the global `~/.claude/CLAUDE.md` with `ENGINEERING.md`, the files in
  `~/.claude/rules/`, and each `CLAUDE.md` and `AGENTS.md` from the top folder down
  (the `instructionFiles` option of Claude Code's agents-md plugin, in the user's `~/.claude/settings.json`).
- **The plugin, at `visor_begin`**: the `contextFiles` setting's files (`domains/settings/index.ts#contextFiles`)
  and each repo's records as pointers. `visor_context` gives them again
  (`domains/context/index.ts#visor_context`).
- **The run-task skill**: its router, and each stage's file when the stage starts.
- **A reset**: at `resetAt`, for the chief also at `chiefResetTokens` (`domains/sessions/index.ts#considerReset`),
  once when a change task's plan comes into force (`#askBuildReset`), and when the user asks the chief in words
  (`domains/chief/tools/carry.ts#visor_chief_carry_over`, `domains/sessions/index.ts#askReset`), the session saves carry-over notes,
  and `visor_show` gives back the record and your last 3 messages (`#LAST_WORDS`, `#lastWords`). The chief's next context holds the last 6 messages of its talk with you (`#LAST_TALK`). The clear comes
  at the end of the turn its ask started (`#considerReset`). The clear waits
  for a background command or agent the session started. One that does not come within two minutes of the rest is dropped,
  logged, and the session goes on in the context it has (`domains/sessions/stalled.ts#STALL_MS`).

What each decision rests on, and who holds it. The principles are in `./claude/`, which `bin/install` links into `~/.claude`:

| Decision | Its sources | Held by |
|---|---|---|
| Code structure | `./claude/ENGINEERING.md#Non-negotiables across all code`, `./claude/STANDARDS.md#The layered contract`, the repo's `AGENTS.md`, `CLAUDE.md` and records | Every change task, `correctness-critic`, `design-pass`, `doubt-pass` |
| UI | *A UI builds on a design system* (`./claude/ENGINEERING.md#A UI builds on a design system`), the repo file that names its design system | Every change task, `correctness-critic` |
| Data | *One-off scripts & data migrations* (`./claude/STANDARDS.md#One-off scripts & data migrations`), *Real systems run on my go* (`./claude/rules/working-rules.md#Real systems run on the user's go`) | Every change task; `gate-real-systems.sh` refuses the run |
| Scope | The ticket, the agreed intent, `./claude/ENGINEERING.md#A steer outside the intent is a change of intent` | Every task, `verification-skeptic`, the chief |
| Tests | `./claude/STANDARDS.md#Tests describe behavior, not implementation`, `./claude/STANDARDS.md#Test each behaviour once, at the lowest level that can prove it`, `./claude/rules/working-rules.md#Goal-Driven Execution` | Every change task, `correctness-critic` |
| A finding in a peer review | `STANDARDS.md`, the repo's records, `CLAUDE.md` and `AGENTS.md` | The peer review's session, `survival-pass` |

Still open, in a work folder whose `CLAUDE.md` the plugin hands:

- An answer task under it loads its `CLAUDE.md` itself, and the plugin
  hands it again: the file sits twice in its context.
- In a `claude -p` run in a repo under it (2026-11-20), an `@CONTEXT.md` import of that `CLAUDE.md`
  did not load, while it loads in bb's sessions there. Why is unverified.

Still open, everywhere: `./claude/ENGINEERING.md#gives it to every session and to the chief` says the plugin hands it to every session, and both it
and `./claude/STANDARDS.md#the sessions that review` say only the sessions that review receive `STANDARDS.md`. Those files change
only on your yes.

## Show what to change

On the Mac, every thread's composer has a Show button, and the command palette a Show what to change
command (`app/ShowAction.tsx#showCommand`). The press starts show-tell on the Mac
(`host/show.ts#showStart`): a pill over every window, the screen under the pointer recorded without
the pill, and the mic. Escape sends, Option-Escape or the pill's x cancels, and either brings bb back
to the front. The show goes to the thread it was pressed in as the user's message: what they typed in
the composer, then what they said with the time of each sentence, one line naming each frame by its time
and the word it was taken at, then the frames as images (`domains/show/index.ts#show_send`). Each frame is
copied into the project's attachments, as a pasted image is, because bb draws a message's image only from
there. bb opens that thread again when it shows another (`app/show.ts#backTo`). The video and the mic stay
in the thread's storage, under `show/`, until the cleanup below: their paths, and how to take a frame at another moment, reach the
session in a part of the message bb keeps out of the user's sight (`model/show.ts#showDetail`). That part
also names the show's id and, for each frame, where the pointer was, the app and window under it (bb's window
is named by its open thread and tab), and a zoom: the screen around the pointer at twice its size, the pointer
ringed in red, which a reader reads before the whole frame.

A show sent to the chief starts its task at once: the chief reads the zooms, judges the target and its
project, and passes the show's id to `visor_chief_start` (`domains/chief/tools/start.ts#registerStart`). The ask
then carries the show whole, its words, each frame's file, pointer and zoom, and its video
(`model/show.ts#showBrief`), so the session finds the cause, never the chief. A show whose pointing frames all
lie over bb starts in the project that holds the setup when the chief names none (`model/show.ts#shownApp`).

A show's folder goes once its work is done (`domains/show/index.ts#goes`). A show that started tasks goes
once every task `visor_chief_start` started from it closed, whatever its own thread does: the start records each
such task in the show's `started.json` (`domains/show/index.ts#started`). A show that started none goes when
its thread closes. Until then it stays while that thread is an open task, and otherwise goes 7 days after it was recorded
(`model/show.ts#SHOW_KEEP_DAYS`). A show still recording never goes. The plugin looks over the show folders
of every thread on its start, on a new show, and when bb archives or deletes a thread
(`domains/show/index.ts#sweep`), skips any symlink, and logs each folder it deletes with the reason. The message stays whole:
its words are text, and its frames are the copies in the project's attachments. A session that reads a
cleaned-up show's id, or a path to its video or zooms, finds no file, and the plugin refuses to read the
show again with the words that its files were cleaned up (`host/show.ts#showWait`).

The same Show press sits where the user gives feedback in the panes: beside Send it back in the note
that Ask for changes opens (the plan, the Built report, the pull request and reply drafts), beside the field of your own words on an answer, an
Intent question, an earlier Intent answer you change and the intent written back, on a question's card unless a revert does not undo it,
and in the box under a task's stages, *Tell Claude about this task*, as *Show on screen*. There the show's words join the press's own note or answer, and the
message the press sends carries the frames (`domains/show/index.ts#withShow`). The pane stays where it was:
bb comes back to the front on it. Either way, what the user typed and said in the show is theirs for every
quote check, the chief's and a session's, while the show's framing lines and a press's fixed text are not
(`kernel/said.ts#wordsKeeper`).

What the user types in the box under a task's stages or as a correction of the intent, and a show sent there or from bb's
composer, steers the session's running turn, and starts a turn at rest (`app/data.ts#useSay`,
`domains/show/index.ts#show_send`). A steer to a held task resumes it at that turn's end
(`domains/sessions/index.ts#resumeOnWord`). So do an answer to a question, a Go,
the yes to the intent and the notes on a change. A send-back and the fixed text of any other button wait for the turn's end.

show-tell is its own public repo ([PlanAborted/show-tell](https://github.com/PlanAborted/show-tell)),
and its README says how it picks the frames. `bin/setup-bb` builds it at the commit `show-tell.pin`
names, and the plugin runs that build with `--return-to` set to bb (`host/show.ts#showHandlers`). It
involves no language model, and records with bb's own Screen Recording and Microphone grants. The text
under the pointer is not read: bb and Yab show no web text to Accessibility. The phone and a
browser on another machine show no Show: it shows in bb Desktop on the Mac, and in a browser that opened bb at the Mac's own address
(127.0.0.1 or localhost).

## What leaves the laptop, and when

Each act the plugin runs is logged when it starts and ends (`bb visor acts`, `kernel/index.ts#outward`). A one-way
press holds for eight seconds, then must be pressed again (`app/ui/act.ts#useAct`). On the sheet
its first press is a tick on the row that names the target (`app/ui/Sheet.tsx#TargetRow`): it stands until
what goes out changes. The
presses are each decision's count in `read/asks.ts`, or the pane's press the row names.

| Act | When | Presses |
|---|---|---|
| Push a branch and open a pull request, or keep the one of yours already open on it (never one closed, merged or someone else's), then ask its reviewers; tickets move to In Review. You can leave a repo out of the press: its pull request does not open, and a later version of the drafts needs none for it | You open the drafts in On you or in the Land stage of the task's page, or the chief does on your quoted words that ask for it | 2 (`read/asks.ts#ASK_LIST`), 0 on your words |
| Run an act your typed words name and fix, such as a ticket's assign, a move or a comment you dictated | A session or the chief quotes your words | 0 (`domains/acts/index.ts#runAsked`). A one-way act keeps its press |
| Write a new version of the draft on the pull request it already has open: its title, body and reviewers. No ticket moves. A write that fails leaves the draft waiting, to press again. Drafts whose every pull request merged or closed before any took this version are withdrawn (`read/withdraw.ts#settleUntaken`) | You press Update the pull request on the new draft, in On you or in the Land stage of the task's page, or the chief does on your words that ask to update it | 2 (`read/asks.ts#draftsPress`) |
| Write the draft's title, body and reviewers on a pull request that differs from its draft | You press Update the pull request on its row in the Land stage of the task's page | 2 (`app/asks/merge.tsx#DiffersSheet`) |
| Make a ticket yours and move it to in progress | A change task starts in a folder that sets `takeTicket` | 0 (`domains/tickets/index.ts#takeTickets`) |
| Create a Trello card and name it with its key | A change task starts on no ticket in a folder that sets `createTicket` | 0 (`domains/tickets/index.ts#startTickets`) |
| Comment on, attach a file to or move the task's own Trello card | Its session does it in a folder that sets `createTicket` | 0 (`domains/tickets/index.ts#ownCards`) |
| Write the description of the task's own Trello card | The card is created, the brief or the intent is written, or its session runs `bb visor describe-card`, in a folder that sets `createTicket` | 0 (`domains/tickets/index.ts#describeCard`) |
| Write the task's steps as the Steps checklist on its own Trello card | A plan comes into force, a step changes, or its session runs `bb visor card-steps`, in a folder that sets `createTicket` | 0 (`domains/tickets/index.ts#mirrorSteps`) |
| Move the task's own Trello card to the board's done list | The task lands on main, merges, finishes as a mechanic task or closes after it ended, or the chief archives it as covered by a landed task (with a comment naming that task), in a folder that sets `createTicket`, and no other open task still works on the card | 0 (`domains/tickets/index.ts#finishCards`) |
| Create a further Trello card and name it with its key | A session files a card in a folder that sets `createTicket` | 0 (`domains/tickets/index.ts#createNewCard`) |
| Push commits, correct the passages of the pull request's description a review round made false, post the replies, resolve their conversations | You post the replies | 2 (`read/asks.ts#ASK_LIST`) |
| Send a message to Slack in your name, into a conversation the task holds or as a new DM to a colleague | You send the drafted message in its own view, which its row in the task's list opens, in its Messages tab or in On you | 2 (`read/asks.ts#ASK_LIST`). A hook refuses a session's command that names the Slack token or Slack's Web API; a script file passes it, the hole that The hooks outside the plugin names |
| Send a message you typed to Slack in your name, into a conversation the task holds or as a new DM to a colleague | You type it in the task's Messages tab and send it: typing it is your act already | 1 (`app/Conversations.tsx#WriteBar`; `domains/slack/outgoing.ts#outgoing_write`) |
| Send a message to Slack in your name with no task, into a thread no task holds, as a new message in a conversation bb received (a channel's whole membership reads it) or as a new DM to a colleague | You write it on the Messages page and send it | 1 (`app/Conversations.tsx#WriteBar`; `domains/slack/outgoing.ts#slack_write`). Its replies reach the chief. A reply in a thread a task holds goes through that task, as the row above |
| Push the session's commits (a fix, a rebase) to its task's own open pull request, with a lease on GitHub's head, never main | The session rests, and the task is not held | 0 (`domains/pulls/live.ts#pushFixes`) |
| Merge a pull request at the commit its card showed you; tickets move to MERGED and get the QA plan | You press Merge | 2 (`read/asks.ts#ASK_LIST`; `domains/pulls/live.ts#pull_merge`; `domains/tickets/index.ts#afterMerge`) |
| Land on main, which the project's land command may push | You accept the report, or the chief does with Automatic On. After a stop, you let Claude fix it or try again as it is | 2 (`read/asks.ts#acceptConfirm`, `read/asks.ts#LAND_CONFIRM`) |
| Submit a peer review | You tick the pull request on its review, then press Send the review or Approve it | 2 (`app/ReviewSheet.tsx`) |
| Run a command a guard keeps for you | You tick where it runs on its card, then press Run it | 2, the tick first (`read/asks.ts#ASK_LIST`) |

Words a session drafts in your name (a Slack message, pull request replies, a Go's posted words, a peer review)
wait until the draft-copy skill ran after the last such draft, as the thread's timeline shows (`kernel/voice.ts#unvoiced`).
The skill holds the voice and the language to write in (`./claude/skills/draft-copy/SKILL.md#Voice`).

Each write to GitHub runs as the folder's account (`domains/settings/index.ts#ghLogins`),
and a peer review as its source's login (`#reviewSources`), with the token gh holds for it. A push uses the login in the
clone's origin URL.

## Settings

`bb plugin config visor` holds them. Each key's meaning, and each key of a `projects` entry, is its description in the schema
(`domains/settings/index.ts#createSettings`). A folder map takes the longest folder that holds a path,
whole (`#byFolder`). Each laptop's values are a profile in `./settings/`,
and its `README.md` says how a change reaches the other laptop.

## Where things are, outside the plugin

- `./bin/setup-bb`: installs the plugin, applies the laptop's profile, and sets bb's
  notification level to `input-only`, so a thread with no task notifies only on its cards and errors
  (`./bin/setup-bb#defaultLevel input-only`). A task notifies through the plugin alone (`domains/tasks/notify.ts#createNotifier`).
  It makes each routine of the laptop's profile a bb automation. The plugin mutes each run of bb's automations
  as bb creates it (`domains/tasks/index.ts#thread.created`), and the list draws a run only while it asks the user
  something (`read/sidebar.ts#isAutomationRun`).
- `./bin/install`: installs the setup, or updates it, run again at any time (`./bin/install#Run it again at any time`).
  A merge that moves main applies it at once (`./.githooks/post-merge#A merge that moves main`).
- `./bin/practice-bb start <worktree> [<data>]`: a second bb on port 38990 that loads the plugin
  from a worktree, to try a change before it lands. A copy of a data folder starts inert
  (`./bin/practice-bb#inert`): a new host, and no provider, routine or Slack link, so no copied session,
  chief or routine runs. The visor plugin's own schedules still run, and their host calls name the daily host,
  which the copy never reaches. Real pictures of the plugin's panes come from
  `ui-gallery --fast --seeds` on the task's own record.
- `./bin/gate-bb start [<worktree>]`: a practice bb on port 38970 to walk a gate on, made again from nothing at each
  start, with a sample day of 27 tasks in every group of the list (`ui-gallery/seed/day.py`). Its sessions run on the
  gallery's stub agent, which plays written scenes and no model (`ui-gallery/seed/scenes.json`), its sample command prints
  a line, and `ui-gallery/seed/stub-gh.mjs` stands in for gh. `./bin/gate-bb reset` undoes every press on it.
- `./bin/press-walk [screen ...]`: presses visor's screens in a real browser at 390 and 1440 wide, on a practice bb that
  holds the sample day and a task in every state of the model, and fails on a press that ends in the wrong place or a
  state that reads wrong. Playwright Test runs it (`./ui-gallery/walk.config.mjs`): each press and each state is a test at each
  width, and a failed one leaves a trace, which `npx playwright show-trace <trace>` in `ui-gallery` opens. An area's walk is a file of `ui-gallery/walk/`, on the tools of `./ui-gallery/walk.mjs#toolsAt`,
  and a state no real bb can be put in is named with its reason (`./ui-gallery/practice/seeds.mjs#uncovered`).
  `--list` prints every press and state in the code beside what the last walks tried, and a press no walk takes stands
  there as left out. `bin/check` runs `--brief` on the screens a change reaches (`./bin/check#walked_by_change`), all of them for a shared file of the UI (`./ui-gallery/practice/reached.mjs#RUNS_ALL`) or one that no walk names, for
  two minutes, and `./bin/ui-gallery-nightly#walk` walks every screen of the checkout it runs in.
- `./bin/feel [journey ...]`: times what the user feels, on such a practice bb: how soon each press answers from the moment the
  finger lands, which signs of a wait flash, and what jumps, at 390 and 1440 wide, on a fast bb and on one whose every answer
  comes 1.5 s later, and one journey in WebKit. A journey is an entry of `./ui-gallery/feel/journeys.mjs#journeysOf`, and a press over
  `./ui-gallery/feel/report.mjs#LATE_MS` fails the run. `--film` leaves a video of each, and `--beside` sets a run beside an earlier
  one. It is no part of `bin/check`: a session runs it when it changes how a press answers or a page opens
  (`.claude/rules/plugin-ui.md`), and a whole run has a budget (`./bin/feel#BUDGET`).
- `./bin/practice-fence open [<worktree>]`: the practice bb of that walk, which nothing can leave
  (`./ui-gallery/practice/fence.sb`): it reaches its own two ports alone of any network, writes in its own folder alone, and reads nothing else of the user's home but
  the programs it runs, and gh, acli
  and trelly are stand-ins that log each call (`./ui-gallery/practice/stand-in.mjs`). A walk presses nothing until
  `./ui-gallery/practice/prove-fence.sh` found no way out. At most four run at once (`./bin/practice-fence#LIMIT`).
- `./bin/ui-gallery`: renders every pane and page in every seeded state, each run on its
  own claimed port; `--baseline` renders main's plugin once per plugin tree. A full run moves inside the open
  app from task to task, and `--cold` loads bb anew for each pane (`./ui-gallery/gallery.mjs#COLD`). `--fast` draws the same
  captures from the seeds in a plain browser, with no practice bb: the run a task makes before hand-over
  (`.claude/rules/plugin-ui.md`). It draws three captures more: the Built report's Accept armed and at
  work (built), and the Defer dialog (sidebar). `--presses` presses each listed two-press control once
  (`./ui-gallery/states.mjs#TWO_PRESS`), and `bin/check` runs it on a change of the plugin or the gallery, so a
  control the change moved, renamed or hid stops at its landing.
- `./bin/ui-gallery --docs`: draws the pictures of the README and the guide (`./ui-gallery/docs.mjs#PICTURES`) in a practice bb
  of its own, with the gallery's checks, and replaces `docs/img` only when each check passes. It stamps nothing. A test holds
  that list equal to the pictures the two pages show (`test/workflow.test.ts`).
- `./bin/ui-gallery-nightly`: the `ui-gallery-nightly` routine's script, the full gallery on main each
  night, with `--cold`: the one run
  on a schedule that loads bb anew for each pane, as a day's run can miss a fault that shows only then. It then walks every screen
  (`bin/press-walk`), unless that version of the plugin was walked already. A failed render or walk notifies the phone and tells the chief (`bb visor chief fault`).
- After a change: `bun check && npm run lint && npm test && bb plugin build && bb plugin reload visor`,
  from the plugin's folder. In a Claude Code session, `npm test` runs only the tests the change reaches
  (`test/support/select.mjs`) and `bin/check` runs `--quick` and refuses `--all`: the landing covers them all.
- A run after a failure starts where it failed. Each suite of `bin/check`, each test file of the plugin and each scene
  of `bin/ui-gallery` writes a line in the worktree's record the moment it passes, with the hash of the files it
  reaches (`./bin/passes.mjs#openPasses`), so a stopped or killed run keeps its passes. The next run takes first what
  has no pass, then once, together, what passed before a fix or a rebase changed a file it reaches, and leaves out the
  rest by name. The landing runs in the task's worktree, so it covers every suite and test, and leaves out one whose
  pass still holds. The gallery's stamp rests on its scenes' passes (`./ui-gallery/scenes.mjs#openScenes`).
  `bin/check --all` drops the record.
- A landing publishes each commit of a branch, so `bin/check` fails one that repeats 12 words in a row of what bb keeps
  on this Mac, a commit's message included (`./bin/private-text#RUN`). A later commit does not clear it: the session
  rewrites the commit. A project in crunch mode runs no check, so nothing compares its commits.
- `bin/check` runs its suites side by side, six at once, the plugin's tests first and printed last, and the first that
  fails stops the others (`./bin/check#stop_at`). The worktrees of the repo share their passes, never a failure: a suite takes the pass of
  another worktree on the very same files and tool versions (`./bin/check#shared_run`). A suite that reads something
  else, such as the user's home or the installed Chrome, keeps its pass in its worktree, and so do the plugin's tests.
  `--all` neither reads nor writes the shared passes.
- `bb visor help`: prints the plugin's commands, one line each.
- `./demo/bin/`: the stand-ins for `acli` and `gh`, for practice tickets and pull requests. Practice repos put in `./demo/` stay on
  the laptop (`.gitignore`).
  `./settings/routines.json` and the private layer's `routines.json`: the routines `setup-bb` makes as bb automations.
