# Glossary of the visor plugin

The single source for the plugin's words. WORKFLOW.md, the run-task skill, the chief's instructions and
the panes use these words and define none of them again. Each term serves one line of the idea:

1. You say what you want.
2. A session finds the intent, plans, builds and proves it.
3. The chief keeps the tasks moving and brings you only your decisions.
4. A command the guards know waits for your press, your word or a standing yes.

## 1. You say what you want

- **Ask**: your words that start a task, kept word for word.
- **Task**: one bb thread with a record (intent, steps, questions, and its plan, Built report or
  answer, pull request drafts and replies), started from an ask, by the chief or by `/run-task`. A thread
  with no record is not a task: the sidebar lists it under *Other threads*, or under *For later*
  while it is set aside. A thread started with `/run-task` shows under *Working* while its first turn
  runs, before its record comes.
- **Task page**: where you work a task. It holds the task's list, a box under it to tell the
  session something, and one sheet beside it: the stage a row shows. The Chat, bb's own chat with
  its composer, opens in the place of the list. A press on
  a task opens where its work stands: what waits on you first, else the stage in hand. A press on one ask opens that ask. The page then keeps
  the stage you look at, and Back and a reload show it again, until you were away for hours. On a phone the
  sheet stands alone: a row at the top names the page you came from and goes back to it, and its end, About this task, opens the list. bb's side panel on the page holds the task's terminals (a Go's live
  terminal), Info, Diff and Messages, beside bb's browser and file tabs. Every way into a task opens
  its page. A thread with no task and the chief open in bb's usual screen.
- **Change page**: the files a task changed, on a page of their own once they are more than 5: a list in
  chapters, and one file beside it, or in its place on a phone.
- **Chapter**: files of a change that do one thing, under a title and one sentence that says what. The
  report names them; in a swarm each part is one.
- **Note** (on a change): what you write on a line of the change. It waits on the change page, on every
  device, until one press sends all of them to the task's session.
- **Kind**: *change* (the task changes a repo), *answer* (it changes none and ends on what it
  found or drafted) or *mechanic* (an ask that names every act and writes no file outside its storage, a field write on its own tickets
  whose value the session works out and shows on its Go card included, run at once with no
  intent, plan or steps, closed on its short report, or kept open on you when the report leaves part of the ask undone). Only one change of kind exists: an answer task
  becomes a change task, on your words or your press on a switch card, before you agree with its answer.
- **Chief**: the one pinned thread you talk to. It starts the tasks and runs them.

## 2. A session finds the intent, plans, builds and proves it

- **Session**: the Claude Code agent in a task's thread.
- **Report**: what a session tells the plugin, only through the `visor_` tools. Each tool takes one
  fixed structure, never prose in the chat, and refuses the few lines you read on the page when they run long.
- **Brief**: what a task is about, in plain words, written once by the session after it grounds the
  task: the problem as the person at the end sees it, what it builds, where it sits, and the words
  its questions use, opening on what the person at the end sees today and after. It is a part
  of the Intent, and stands behind each ask on the Overview and the chief's page, open until the intent is settled.
- **Grounding**: what the brief and every question rest on, recorded by the session before the
  brief: who uses the task's outcome, the sources it opened for each, how it works today, and what
  the person at the end of the chain sees today and after. It is a part of the
  Intent, *What Claude read first*. Each question's *What Claude read* names the parts it rests on.
- **Intent**: what you mean, agreed before the task is sized. A clear ask is taken as stated.
  Any other ask is found by the *interview*: one question at a time in the Intent stage, each with the
  session's *take*, which the user picks and sends with Answer. It ends on the *understanding* you agree.
  An ask to see what is possible is found by a *brainstorm* instead.
- **Brainstorm**: a way to find the intent by showing you possibilities instead of asking questions. The first stage
  bears its name until you agree, or say to stop it. It goes in *rounds*, a few scenes shown together, which you react to at once.
- **Scene**: one drawn possibility: a name, a real moment, what it makes possible and why it could fail. A *smaller
  idea* is one with no picture yet, in one line.
- **Reaction**: what you say of a round: *More of this*, *Mix it in* or *Not this* on a scene, *Draw it* on a smaller
  idea, and your own words on all of it. Silence is no reaction.
- **Draft**, of a brainstorm: what you want so far, under the scenes from round two on: wanted, ruled out and still
  open, each line with the reaction it comes from. An earlier round shows only what its draft said
  differently, each line with the heading it stood under. Your yes makes it the intent.
- **Done-when line**: one way you judge the work done, from the agreed intent. Each step serves
  one. The proof answers each. The panes call it a *requirement*.
- **Stakes**: whether a revert undoes the work, whether the approach is open, and whether a
  mistake reaches every client, partners or money. The session declares them.
- **Tier**: *quick*, *light*, *medium* or *heavy*. The plugin sets it from the stakes and the repos. It
  only rises, and it sets the ceremony: whether the plan waits for you, and which review agents run.
  *Quick* is a named change in one repo of your own projects, never a work folder's: it builds at once,
  with no context reset and one review agent, and hands over a short Built report.
- **Stage**: where a task stands, in order: *Intent*, *Build* (its plan is the draft), *Evaluate* and *Land*: the rows of the
  task's list. An answer task has *Intent*, *Research* and *Answer*.
- **Withdrawn**: an ask of a later stage that a step back to an earlier one took back: it was written on a
  state that no longer holds. It stays readable with why, waits on no one, and the session writes it again.
  A session can also withdraw a question of its own, with why. Avoid: *stale*, *cancelled*.
- **Plan**: the steps and the facts they rest on. Only a heavy plan, a plan with a decision of
  yours in it, one that changes a settings profile or the policy file, a swarm's first split, or one that
  follows a plan you sent back, waits for you. Your agreed
  intent approves the rest.
- **Step**: one thin slice with its own check: *todo*, *doing*, *waiting* or *done*. A step is
  done only with proof. A step owned by you needs you in person, with its reason (a sign-in, a
  payment, a signature, a judgement, an outside person, your hands), and is done on your press or your word. A
  command step is the session's, even on a real system.
- **Wait**: an act a session holds until another task moves, one of its own tickets reads a status, or a time comes: a step's `waitsOn`, or `visor_wait`
  until that task lands, closes or marks a step done, or until a time, which the page and the list show. A step's `waitsOnTicket` holds it until one of
  the task's own tickets reads a status. The plugin tells the session when it ends,
  and a closed or deleted target ends every wait on it. Avoid: a promise to tell the session later.
- **Swarm**: one task that several sessions build at once. Its **lead** is the task's own session. The lead's plan holds
  the **split**: what each **part** builds, the files it owns and the steps of other parts it needs. The parts meet on the
  swarm's branch, and the lead decides what each asks and brings that branch to main. Avoid: group.
- **Landing stage**: one part of a landing on main, with its time, as the Land sheet shows it.
  On main: the wait for the session to rest, the wait for the repo's turn (naming the task ahead),
  *rebase*, *check*, the land command, or the stages it prints itself, and *fast-forward*. Through
  pull requests: *Open*, *Checks*, *Review*, *Merge*, then *Tickets and QA plan*. A stop shows on the
  landing stage it happened in, and the next try starts a fresh list. Avoid: *step*, which is the task's own.
- **After-landing step**: a plan step that can run only once the task landed. It comes last, the
  Built report names it, and the plugin sends the session on to it after the landing. A step
  never waits on its own task's landing. It says what ends it: what the session does at once, another
  thread, the task's own ticket, or a day within the week. A wait on an event nobody scheduled is not one.
- **Proof**: the real thing run on the laptop (a command and its output), a picture, or why no
  press of the user can run it. A run that needs the user at the Mac is a Go card, never a
  `cannot`. A test stands beside these, never alone.
- **Check**: the project's own command. The plugin runs its quick form on the last commit at hand-over, and the whole one
  at the landing. In *crunch mode* it runs neither.
- **Crunch mode**: a project whose checks and review agents are off for a while. Only your word turns it on or off.
- **Test slot**: the turn a heavy test run takes on the Mac, so parallel sessions' runs queue (`bin/heavy-suite`).
- **Design pass**: the agent that finds the shapes of a large or repeated work from its goal and facts, without the ask or what the brief builds, before it is planned.
- **Doubt pass**: the agent that doubts the decisions of a heavy plan or a swarm's split before you read it.
- **Review agents**: agents that read the task's diff without the session's reasoning. The tier
  names them. A heavy task ends on a **last pass**: a new correctness-critic that reads the finished code whole.
- **Drift**: a place where the work departs from the plan or the ticket in a way that changes what
  someone sees or does, the agreed scope, or a written rule. You read the drifts; under Automatic
  the chief judges them. Every other choice the plan did not fix is an **internal choice**, read folded.
- **Built report**: a change task's hand-over: its **result**, which is what came out of the work, each
  thing beside what it was before; each done-when line, met or not, with its proof,
  what the session did not see work, and work for later. Its **Not done** list holds only the
  real-system changes the plan proposed in no step, which the plugin writes, and a report with
  anything on that list is yours to accept, Automatic or not. On a project that lands by pull request, a report with
  every line met, no drift, nothing unchecked and nothing on that list goes on to the drafts with no Accept.
- **Answer**: an answer task's hand-over: what it found, with its sources.
- **Reset**: the plugin clears a session's context when it reaches the share the `resetAt` setting
  names (40% by default), the chief's also at the tokens `chiefResetTokens` names (400k by
  default), and once at a change task's build start, but for a quick one. The record and the
  *carry-over notes* (what the record does not hold) carry the work on, and the chief's next
  context also holds the last messages of its talk with you.

## 3. The chief keeps the tasks moving and brings you only your decisions

- **Move**: whose turn a task is, from its record, never from a session's account: *Needs you*,
  *Working*, *Waiting* (on someone else) or *Done*. A task with every step done and nothing left
  to send on reads *Done*; a closed one reads how it ended (*Merged*, *Answered*, *Done as you asked*,
  *Done, no code changed* or *Ended by you*).
- **Send on**: the plugin gives a resting session its next move, once, and the move reads *Working* until then. When the session stops on the same move again, the chief steers it or
  brings it to you. A task whose workspace setup failed is sent nothing until a turn starts on it.
- **Steer**: the chief's own words to a session, kept apart from your words.
- **Bottleneck**: one fault that stalls other tasks (a shared slot, a slow check, a fault in the
  setup). Its fix goes first: the chief holds the tasks it slows and resumes them once the fix lands.
- **Goal**: a project's current phase, in your words: what it is for now, what shows progress,
  what shows the phase is over (its *end sign*), and the date you set it. It is changeable state the
  chief keeps, replaced on one word of yours, and never written into a lasting doc.
- **Limit**: what holds a goal back today, in the chief's read. Its **owner task** is the one open
  task that removes it: a second task on the same limit is refused, and its symptom goes to the owner.
- **Goal fit**: how a task stands against a goal: it removes the limit, serves the goal, no goal
  covers it, or it is off the goal. It orders the tasks within one priority level.
- **Flow**: per project, where the time from a task's start to its landing went over 14 days:
  building, waiting on you, waiting on others (a review, checks, another task, a ticket, a
  colleague), waiting on a test slot, landing, and stops.
- **Priority**: a task's level, *Urgent*, *Normal* or *Later*, and Normal until someone sets it. The
  chief sets it, and your choice from the task's right-click menu wins over the chief's. A task
  another open task waits on is Urgent while the wait holds, unless you chose its level, and goes
  before its waiters. Within one level, goal
  fit goes first, then the task nearer to done, then the older one. This order serves the test
  slots every task shares, the landing queue and the session cap. A swarm has test slots of its own,
  whose runs go in the order they came, after the urgent, the stopped and the landing ones. A landed, merged or agreed task holds none. The facts at the top of
  its page show it only when it is Urgent, with the task it unblocks.
- **Overview**: the page bb opens on at a fresh start: the first thing that needs you, answered in place, under one
  line on what went on since you left. Where nothing waits it says so. Behind it stand the last 7 days: where the time went,
  the usage and what landed.
- **Use** (of a task): the tokens its sessions used, their subagents' and a swarm's parts included. Its page says it once the task is over.
- **Decisions page**: who decides each kind of ask, how often the chief's *guess* was your answer, and the decision record.
- **Reviews page**: the pull requests of colleagues you review, each with the *peer review* a session drafted. A **triage**
  says of each if a revert undoes it and who would notice a mistake.
- **Bell**: the switch beside Automatic that turns bb's notifications off or on for the phone, the desktop and the web together.
- **Held**: a task that you or the chief paused or stopped, or that you deferred. Nothing sends it on until your word, or, for a hold the chief took with Automatic On, the chief's own.
- **Deferred**: a thread you set aside, in one of two ways. Until a date, from its right-click menu:
  it sits in the sidebar's *For later* group, as does a task you paused, and asks nothing of you or the chief until its date, your Undefer or a new phase of its task (no notification, no On you item, no chief wake), then it returns to its group, once.
  Or until your word, a held task you put off with *For later*, *When I say so* in its page's menu, or with your words to the chief:
  it reads Deferred, with when and your words, sits in the same group, and asks nothing of you or
  the chief until your message, your *Bring it back* press or words you wrote the chief since bring it back.
- **Saved for later**: a deferred task that never ran, made by the chief from an idea or work you put off as you gave it.
  It costs nothing until you bring it back, and then starts like a new task, with its whole ask.
- **Decision**: what is yours alone, from one closed list (`asks.ts`): a question card, the interview's question, a round of a brainstorm and
  the intent to agree, a plan that waits, a Built report or an answer to accept, and each one-way act.
- **On you**: every decision and act of yours, across the tasks, in one queue, which the task list shows under
  *Needs you* and the chief's pane one at a time. What is urgent comes first, then what stopped, then what another task waits
  on, then the longest wait. A card of the chief's own, a colleague's review and a Slack conversation that wait stand among them. An item the chief
  *brings* carries one line on why it is yours.
- **Sheet**: the one shape every kind of ask takes (`app/asks`), its parts always in the same order. Its **bar** at the foot says what follows your press and holds the presses, and the row a one-way act has you tick first ends the text above it.
- **Held by a question**: a report, an answer or pull request drafts that ask for no approval, because a
  question of the session's waits on you or the session works on your answer. You can still read
  them, and tell the session in the chat what to change.
- **Decision record**: every decision you, the chief or a swarm's lead took, searchable on the Decisions page. A session cites one before it asks
  again.
- **Automatic**: the switch in the chief thread's header, on the Decisions page, and at a desk on the Overview and a task page's
  title bar, where it reads *You decide everything* or *The chief decides some things for you*. Off, the chief answers only a
  question that a revert undoes, from a decision you already took. On, it takes in your place, on its own tasks, each
  decision a revert undoes and the Accept that lands on main, and you can take each one back, but not a report that is landing or on main. It
  judges a report's drifts at every tier, outside a work folder. A Go, an open, a merge, a post,
  a message, a one-way question, a Built report with anything on its not-done list and an answer task's answer,
  a plan that changes a settings profile or the policy file, and every decision in a work project stay yours.
- **Work project**: a folder the `projects` setting marks `work`: every decision of its tasks is yours, Automatic or not.
- **The chief's card**: a question of the chief's own with options you press, in its chat and in On you.
- **Take it back**: the press that makes a decision wait on you again, yours or the chief's.
- **Reopen**: a task that landed on main or changed no repo, opened again for a change or a fix.
- **Show**: a recording of your screen and your voice that says what to change, sent to a session in place of typing.

## 4. A command the guards know waits for your press, your word or a standing yes

- **Press**: your click in a pane. A one-way act takes two presses: the second within eight seconds of the
  first, or, on the sheet, its target ticked and then its verb, where any change of what goes out takes the tick away. A
  message you typed takes one.
- **Your word**: words you typed, which the plugin finds in what you wrote (`said.ts`). For a start, a tell or a project's goal, your
  press on a card stands in their place, named by its decision. The chief
  can carry them out as a press, except to merge, post or send a message. Words that ask to open a
  task's pull request open it, and words that ask to update it write its new draft on it.
- **Standing yes**: what runs with no press because it is built in or you allowed it once: the push of a session's fix to its
  own open pull request, a task's own card, your policy file.
- **Own card**: the ticket the plugin made for a task, which its session writes to on a standing yes (`createTicket`).
- **Asked act**: an act your words name and fix: each value of its command comes from your words,
  the task's tickets or pull requests, or a read it ran first. It runs with no press (`visor_act`,
  `visor_chief_act`) and is read back: its reply shows the command and the read-back, and `bb visor acts`
  logs both. These keep their Go card whatever your words say: a merge or a move of main, a deploy, a migration on staging or production, an `aws` write outside a dev account the policy names, a
  delete, archive, close or force push, IAM, sign-in, secrets or billing, Slack or email, and a
  write to the plugin's record.
- **One-way act**: what a revert does not undo: land on main, open a pull request or write a new draft on it, push, post,
  send a message, merge, and a real-system command. Your press or your word gives it: your word
  only for an *asked act*, an open or an update of a pull request. One push needs no press: the plugin pushes a
  resting session's commits to its task's own open pull request, with a lease on GitHub's head.
- **Go card**: your Go for one command a guard keeps for you (a real system, a `bb visor` write, a
  move of the dotfiles' master) that your words did not fix, or that keeps its card whatever they say. You tick where it runs, and your press runs it in the task's bb terminal.
- **Slack conversation**: a DM, a group DM or a channel, kept whole as one record, one row on the
  Messages page, with where each of its top-level posts went: a task, the chief, or no task.
- **Slack thread**: a top-level post of a *Slack conversation* with its replies, read whole, each
  author named from the *people list* (name and role) or marked as not in it. It reaches a task by
  the task its post already went to, then by a ticket key one live task holds, then by the
  colleague's own post right before it, then by a task's posts right above it, else the chief,
  which routes it to a task or to no task. You move it with *Move it*, beside the post on the Messages page.
- **People list**: the colleagues you work with, each with a name and a role, which label each
  author of a *Slack thread*, and an optional GitHub login, which names them on a reply to their
  review comment. You add, change and remove them on the Messages page; they stay on the laptop
  whose Slack link runs.
- **Counted**: a Slack message meant for you, by a fixed rule (`domains/slack/count.ts`): a DM, a
  group DM or a message that mentions you or your group, a message in a group DM a task wrote in, or a reply in a
  thread you or a task wrote in. Every other message is dropped unread.
- **Message**: what goes to Slack in your name, from the Messages page or a task's Messages tab: the
  session's draft, as you edit it, or one you write, into a conversation bb received or as a new
  DM to any colleague. A draft takes two presses, one you type takes one, and only replies in its
  thread come back to the task. You edit its text on its sheet, or tell Claude what to change in the box on the task's page; *Do not send it* ends it with nothing sent and
  no new version, and a *withdrawn* draft is one the plugin took back, as you had answered yourself.
- **Landing**: how a project's work leaves the laptop. *main*: your Accept lets the plugin rebase,
  make the task's commits one, check that commit and fast-forward main. *pull-request*: you open the drafts, then merge.

## One name for one thing

- *Answer*, as a noun, is an answer task's hand-over only. You *answer* a question (the verb).
  *Replies* are the drafts to review comments only.
- *Review* alone is never used: say *review agents* (on a task's diff), *peer review* (a
  colleague's pull request, on the Reviews page) or *review comments* (on a task's pull request).
- *Rule* alone is never used: name the hook or the setting. The plugin keeps no standing rule:
  taking a ticket at start is the `takeTicket` setting, and creating a card at start is the `createTicket` setting.
