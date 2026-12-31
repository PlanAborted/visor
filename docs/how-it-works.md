# How visor works

This guide is for people. It explains what visor does, in what order, and why each part works the way it does.
[WORKFLOW.md](../WORKFLOW.md) is the reference for agents: it holds each rule in detail, with the code that enforces it.
Where this guide states a rule the code fixes, a *Held by* line names that code, as `read/tier.ts#tierOf`: a file in
[bb-plugin-visor/](../bb-plugin-visor/) and a name in it. A test fails when that name moves, so the guide is read
again when the rule changes.

## 1. visor in one minute

1. You say what you want.
2. A session finds the intent, plans, builds and proves it.
3. The chief keeps the tasks moving and brings you only your decisions.
4. A command the guards know, on a real system or posted in your name, waits for your press, your typed words or a
   standing yes.

## 2. The philosophy behind visor

### The idea

Agents now write most of the code, and implementation is cheap. What is left for a person is deciding: what to
build, which way, and whether the result holds. Those decisions grow with every agent you add. **Your attention is
the scarce thing**, so visor spends it only where a decision is yours, in a shape you can decide in a minute.
Everything else goes on without you, and shows in a pane when you want to look.

*Held by* `read/asks.ts#AskKind`, the closed list of what can ask you.

### The principles that follow

1. **Decide less, at the right level.** You hold the intent and the design. Agents hold the plan and the code. A
   question goes to the lowest level that can answer it.
2. **Decisions come from one closed list.** A decision you are asked for is one that list names, such as a plan that
   waits for you, a Built report or a Go. Each comes in one shape, with short sentences. Beside them you see only what
   stands still without you: a stopped landing, a step of yours, a colleague's review or a Slack message.
3. **Intent is the spine.** Every task carries your purpose, its end state and its limits. Agents pick the method.
   A steer outside the intent is a change of intent, and you agree it again
   (`./claude/ENGINEERING.md#A steer outside the intent is a change of intent`).
4. **A rule that must always hold moves into code.** A hook, a check or the plugin holds it, because an agent
   skips prose. Prose keeps the judgment calls (`./claude/ENGINEERING.md#Enforce, don't instruct`).
5. **Proof decides when work is done.** Agent output is not deterministic, so a step is done only when its check
   ran and its proof was seen, never on the agent's word (`./claude/ENGINEERING.md#Run it before you claim it`).
   The project's check gates every report and landing, unless the project names none or you turn its checks off for a
   while (crunch mode, section 10). Then you, or the chief under Automatic, accept the result, or it goes on to pull requests that you open.
6. **Ceremony matches stakes.** The care a task gets follows what a revert can undo and how far a mistake reaches,
   never its size alone (`./claude/ENGINEERING.md#Ceremony matches stakes`).
7. **A failure reaches a person.** A task that stops, fails or waits never waits unseen.
8. **The setup learns.** Each friction gets one line in a log, and what recurs becomes a check
   (`./claude/rules/papercuts.md#Its value is frequency`).
9. **Own no fragile path.** visor runs as a plugin on a maintained host, bb, and keeps only the workflow as its own
   code. It avoids ways into a tool that its
   makers do not support. Two small ones are left: it hides two of bb's side tabs, and it patches the page of a pinned bb.
10. **Rules and checks around free judgment.** An agent works with judgment inside rules and checks. visor does not
   draw the workflow as a machine that must name every state.
11. **One change of the base at a time.** A change to the system you work in every day lands beside it first, one
   step at a time (`./claude/ENGINEERING.md#A daily system migrates beside itself`).

### How it got here

visor is the eighth try at this, counting the diff viewer that started it. Each try left a lesson, and the
principles above gather them.

| Try | What it was | What it taught |
|---|---|---|
| A diff viewer | Review an agent's diff on your own machine | The start: the agent's work needs a person's review |
| A kanban board | A web board: grill the brief, steps a person tests, send back with feedback | A kanban serves a team that schedules work, not one person who directs agents. The grilling, the testable steps and the send-back stayed |
| A terminal tracker | One store for all the work, read by every session | Sessions that write with no rule fill a tracker with noise, and a board must see the sessions, not only the tasks |
| A board inside one session | The same board, as a pane in Claude Code | A pane inside one session cannot drive many sessions |
| Its own cockpit | An engine, a web screen, a chief of staff, limits in code | The limits in code worked. The chief answered most stops, but too many of those it brought back were questions at the wrong level. Owning every path into Claude Code broke on each release, and gates that treated every change alike made each merge slow |
| A rewrite on the Agent SDK | Sessions on a documented base, with layers and roles on top | The base held, the model on top did not: change one thing at a time |
| A workflow engine | The workflow as a graph of blocks | A workflow drawn in every state is unreadable. Agents need rules and checks around free judgment, and a failure must reach a person |
| bb with a plugin | A maintained cockpit, and visor as its plugin | Pick a host for its extension points: visor keeps only the workflow, and owns no fragile path |

From the tracker on, the tools changed six times. The loop that learns from friction stayed through all of them,
and it is the part that compounds.

## 3. The words

| Word | What it means |
|---|---|
| **Task** | One piece of work, from your ask to its landing. Each task lives in one bb thread. |
| **Session** | The Claude Code agent that works on one task. |
| **Chief** | One thread that starts and steers the tasks for you, and brings you only your decisions. |
| **On you** | What waits on you: questions, plans, reports and commands. The task list shows it under *Needs you*, and the Overview and the chief's pane open it one at a time. |
| **Go** | Your press on a card that lets one command on a real system run. |
| **Built report** | What a session hands you when the work is done: what came out of it, and the proof for each line of the intent. |
| **Tier** | How much care a task gets: quick, light, medium or heavy. It follows the stakes. |
| **Landing** | The last stage: the work reaches `main`, or a pull request you open. |

## 4. Who decides what

You decide what only you can decide: what the work means, and anything that leaves your Mac.
The chief decides what you let it decide. The session does the work. The plugin enforces the rules in code.

```mermaid
flowchart LR
  subgraph You
    Y1[Ask]
    Y2[Answer questions of meaning]
    Y3[Approve a heavy plan]
    Y4[Accept a Built report]
    Y5[Press Go on a real-system command]
    Y6[Open, post, merge]
  end
  subgraph Chief
    C1[Start and steer tasks]
    C2[Bring you only your decisions]
    C3[With Automatic on: decide in your place]
  end
  subgraph Session
    S1[Find the intent]
    S2[Plan and build with proof]
    S3[Run reviews and report]
  end
  subgraph Plugin
    P1[Set the tier]
    P2[Run the check]
    P3[Land on main]
  end
  You --> Chief --> Session --> Plugin
```

**The Automatic switch.** At a desk it stands at the top of a task's page and of the Overview, and it reads *You decide
everything* when it is off, or *The chief decides some things for you* when it is on. The Decisions page and the chief's thread
have it too.

- **Off**, the chief answers only a question that a revert undoes, and only from a decision you already took.
- **On**, it decides every decision that a revert undoes, on its own tasks, and it accepts the reports that land on `main`.
- **Either way, these stay yours:** a Go, a one-way question, a pull request to open, a post, a message, a merge, the answer
  of an answer task, a report that leaves a change on a real system not made, and a plan that changes your settings or what
  the guards let through. In a project you mark as work, everything stays yours.

The Decisions page lists each decision, yours and the chief's, with its reason. You can take one back while its task is
open, but not a report that is landing or on `main`: ask the chief for a revert. The page also says how often the chief's
guess was your answer, so you can judge if you want Automatic on.

*Held by* `read/chief.ts#chiefMay`, `read/asks.ts#automaticTakes`.

> **Why it works this way** (principles 1 and 2). Decisions grow with every task you run, and your attention does
> not. An earlier version had a chief that brought back too many stops, most of them questions at the wrong
> level. So each decision now goes to the lowest level that can take it.
> Only a closed list of decisions reaches you, with what stands still without you, and the rest goes on.

![The Decisions page: your last answers on the left, and on the right who decides each kind of decision](img/decisions.png)

## 5. The life of a task

You start a task with `/run-task` and what you want in a new thread, or you tell the chief, in the *Start or ask anything*
box over the task list. Each change task then walks the same four stages: Intent, Build, Evaluate, Land. The plan is the
start of Build. The task's page lists the stages on the left and shows the one in hand on the right. A box under the list
lets you tell the session something at any time.

On the Mac you can also show instead of type: *Show on screen* records your screen and your voice, and the session gets
your words with the pictures they speak of.

```mermaid
stateDiagram-v2
  [*] --> Intent: you ask
  Intent --> Plan: you agree the intent, or the ask is clear
  Plan --> Build: at once, or after your yes when it is heavy or holds a choice of yours
  Plan --> Plan: you ask for changes
  Build --> Evaluate: every step done, with proof
  Evaluate --> Build: you send it back with a note
  Evaluate --> Land: you accept the Built report, when it waits for you
  Land --> [*]: on main, or pull requests merged
```

### Intent

The session first opens what the work touches: the ticket, the code, the designs, the screens. Then it asks you
only what is yours, one question at a time, with its own answer marked. At the end it writes the intent back to
you, as a list of "done when" lines, and you agree or correct it.

![A question in the intent interview: three answers, the session's own marked as recommended, and what is already settled](img/interview.png)

![The intent written back: what changes, when it is done, and the button that says yes](img/intent-written-back.png)

> **Why it works this way** (principles 1 and 3).
> - *Open the sources first.* A ticket's text alone is often wrong about the code. A question built on it spends
>   your attention on a wrong premise. So the session opens each source before it asks.
> - *One question at a time, with an answer proposed.* Each question costs your attention, so the session asks only
>   what is yours, one at a time, and proposes its own answer. Most answers then take one press, and a hard one gets
>   your full attention.
> - *The intent before the plan.* Saying yes costs an agent nothing, so the scope grows unseen. The agreed intent
>   is the line that each later change is measured against. A request outside it is a change of intent, and you
>   agree it again.

### Build

The session plans the work as thin steps. Each step changes something you can test, and carries the check that
proves it. A heavy plan waits for your yes. A lighter plan waits only when it holds a choice of yours, changes your
settings or what the guards let through, starts a swarm (section 6), or comes back after you sent it back.

Large or repeated work gets its shape first. An agent that never gets your ask or Claude's first idea reads the goal and the facts, and returns
two or three ways to do the whole work. The plan says which one won, against what, and why.

![A heavy plan: what cannot be undone, then two choices of yours, each with the recommended answer](img/plan-approval.png)

> **Why it works this way** (principle 5).
> - *Thin steps.* A task built as one step passes or fails as a whole, and nobody can see where it went wrong.
> - *Run it before you claim it.* A step is done only when its check ran and the session saw the result: the
>   output, a screenshot or a recording. What it could not run, it names.

### Evaluate

Before you see anything, review agents read the diff (section 9) and the project's check runs. Then the session
hands you the Built report. It opens on what came out of the work: what was found with its figures, or what the screen or
the code does now, each beside what it was before. Then come each "done when" line with its proof, what is still open, and
what departs from the plan. You accept it, or send it back with a note.

A report on work that lands on `main` always waits for that answer. Work that lands through pull requests goes straight on to
its drafts when the report meets every line, departs from nothing, names nothing
unchecked and leaves no real-system change undone: your first press is then
the one that opens them.

*Held by* `read/asks.ts#builtWaits`.

A change of more than 5 files has a page of its own. It tells the change in chapters, the core first, and opens one file at
a time. Press a line to leave a note, and send all your notes at once: Claude makes the changes and asks you again. Once the
task closed, which most do as they land, the notes go to the chief, who starts a new task for them.

![A Built report: what came out of the work beside what it was before, with a picture of both, and your two answers](img/built-report.png)

### Land

Once you accept, or the report needed no answer, the plugin lands the work (section 10). A step that can run only after the landing, such as a
check on the live system, comes last.

![A landing: the output of the check that runs now, and the stages done and to come](img/landing.png)

## 6. Kinds of task, and how big a task is

**Three kinds of task:**

| Kind | What it is | What it skips |
|---|---|---|
| **Change** | Changes a repo: code, docs, config. | Nothing. |
| **Answer** | Changes no repo: research, a question, a draft, a review. It ends on an answer you agree to. | The check, the review agents, the Built report and the landing. |
| **Mechanic** | Your words name every act, and one still needs you: an act no revert undoes, a value to work out, words to draft. | The intent, the plan and the steps. It runs at once. |

![An answer task: the answer, what the session could not find out, and where each fact comes from](img/answer-task.png)

An act your words name and fix whole, such as "move this ticket to Done", needs no task: the chief runs it at once and reads
it back.

**What decides the tier.** The plugin sets it by a fixed rule, in this order:

1. A revert does not undo it (a migration, a script on a real system, a contract other apps call): **heavy**.
2. The whole approach is still open: **heavy**.
3. A mistake reaches every client, partners or money: **heavy**.
4. It changes two repos or more: **medium**.
5. The ask names the exact change, in one of your own projects (never a work project): **quick**.
6. Anything else, in one repo that a revert undoes: **light**.

A tier only rises. When a light task turns out to touch a second repo, it becomes medium and plans again.

*Held by* `read/tier.ts#tierOf`, `#reviewAgents`, `read/asks.ts#planWaits`.

```mermaid
flowchart TD
  A[A change task] --> R{Can a revert undo it?}
  R -- no --> H[Heavy]
  R -- yes --> O{Is the approach still open?}
  O -- yes --> H
  O -- no --> W{Does a mistake reach every client, partners or money?}
  W -- yes --> H
  W -- no --> M{Two repos or more?}
  M -- yes --> MD[Medium]
  M -- no --> N{Does the ask name the exact change, in your own project?}
  N -- yes --> Q[Quick]
  N -- no --> L[Light]
```

**What each tier adds:**

| | Quick | Light | Medium | Heavy |
|---|---|---|---|---|
| Sources opened and a brief written | no | yes | yes | yes |
| Intent interview, when the ask is not clear, or a brainstorm, when you ask to see what is possible | no | yes | yes | yes |
| Plan | the intent and one step | plus a C4 view of the parts it changes | plus every view the report will draw | plus a doubt pass on its decisions, as on a swarm's split |
| The plan waits for your yes | only in a case named under Build | with a choice of yours, or a case named under Build | with a choice of yours, or a case named under Build | always |
| Review agents | 1 | 1, or 2 when it shows on a screen or is in a work project | 2 | 3, then a last pass on the finished code |
| The project's check: its quick form at hand-over, whole at the landing | yes | yes | yes | yes |

> **Why it works this way** (principle 6). Ceremony costs your attention, so it goes where a mistake costs most.
> A one-line migration can destroy data. A 500-line refactor in one repo is reverted in seconds. So the care a task
> gets follows what a revert can undo and how far a mistake reaches, never its size alone. And a tier never goes down by itself.

**A swarm: several sessions on one task.** When a task is large and splits into parts, you can ask for a swarm, or say yes
when the chief proposes one. One session leads. Its plan names the parts, the files each one owns, and which part needs
another first, and that first split waits for your yes. Then up to five parts build at once, each in a session of its own and on its own files. The
lead answers what the parts ask, and brings you only what is yours. The parts meet on one branch, the whole check runs on
it, and you accept one report.

*Held by* `read/split.ts#splitProblem`, `model/split.ts#SWARM_PARTS_MAX`, `domains/swarm/rules.ts#partIsUsers`.

## 7. Real systems and the Go press

A session does not run a command the guards know acts on a real system: an `aws` write, a deploy, a migration on
prod, a post in your name through `gh`. A hook holds it when the session types it at the shell. The
[safety model](safety.md) lists what the guards hold and what they let through. The session puts the exact command on a card instead, and your press
runs it.

```mermaid
sequenceDiagram
  participant S as Session
  participant G as Guards
  participant P as Plugin
  participant Y as You
  S->>G: runs "deploy to staging"
  G-->>S: refused: this waits for your Go
  S->>P: puts the exact command on a Go card
  P->>Y: the card in On you, on desk and phone
  Y->>P: tick where it runs, then press Run it on staging
  P->>P: runs it in a terminal you can watch
  P-->>S: the output, for its proof
```

<img src="img/go-card-phone.png" width="380" alt="A Go card on a phone: the command, what it does, the ticked row that says where it runs, and the button that runs it">

Your typed words also count as a yes, when they name the act and fix its command: "post this comment on the
pull request". The plugin then runs it with no card, and shows you the command and what it read back. A one-way act
keeps its card whatever your words say: a merge, a deploy, a delete, a message.

No one asks you to type a word so that work goes on. What a task or the chief needs of you, even a look at a
screen, is a card with options, and a field if you prefer your own words. Two things have no card: a command that asks
for a password in its terminal, and a project whose settings do not say how its work lands.

A press counts as your words too, for three things. Once you pick an answer on a card, the chief can start the
work that answer names, pass the choice on to a session, or set a project's goal, with nothing typed. The plugin checks that you pressed that card
yourself, and that your choice still stands. Every other act still needs its own press or your typed words.

*Held by* `domains/chief/tools/kit.ts#pressedByUser`, `domains/acts/index.ts#runAsked`.

Some acts run with no press at all, on a standing yes. A few are built in, such as the push of a session's fix to a pull
request you opened. You set the others. The [safety model](safety.md) lists them.

> **Why it works this way** (principles 4 and 5).
> - *Enforced by hooks, not by prompts.* An agent can skip a sentence in its prompt. It cannot skip a hook. So a
>   rule that must always hold lives in code.
> - *Read back after each write.* A write can time out and still apply. A link can point the wrong way. So each
>   write is read again from the system it went to.
> - *Guardrails, not walls.* The hooks stop an agent's honest mistakes. They are pattern rules, and a determined
>   agent can word a command past them. Your accounts' own permissions are the hard limit.

## 8. The chief, and how it wakes

The chief does not watch every step. The plugin wakes it once for each item it can act on: a decision it may take for you, a
session that rests for its word or with no reason given, a wait that nothing ends, or a Built report that is yours, which it brings with
its guess. Everything else that is yours goes straight to your On you, with no turn of the chief.

A decision it may take reaches it as soon as it opens, also while the session works on. Each task's row says who has it:
*Waits for the chief* while the chief is busy, *The chief decides it for you* once it was told, and your On you in every
other case. So nothing that is open waits on nobody.

*Held by* `domains/chief/wake.ts#wakeFor`, `domains/chief/wake.ts#wakeOnAsk`, `read/queue.ts#chiefHas`.

```mermaid
sequenceDiagram
  participant T as A task
  participant P as Plugin
  participant C as Chief
  participant Y as You
  T->>P: asks: a plan, a report or a question
  alt The chief may decide it
    P->>C: wakes it once for this item
    C->>T: decides, with its reason
    C->>Y: shows it on the Decisions page
  else A Built report that is yours
    P->>C: wakes it once for this item
    C->>Y: brings it, with its guess
  else Anything else that is yours
    P->>Y: puts it in On you
  end
  Y->>T: your answer goes on to the session
```

**Which task goes first.** Each task is *Urgent*, *Normal* or *Later*. The chief sets it, and your choice from the task's menu
wins. A task that another one waits on goes first by itself. You can also give a project a **goal** in your own words:
what it is for now, and what shows the phase is over. The chief then ranks the tasks by how they serve it, and names what
holds the goal back today.

**A task can wait by itself**, for another task or for a time. The task list shows what it waits for, and the plugin sends
the session on when that comes.

*Held by* `read/rank.ts#rankTasks`, `domains/chief/tools/goal.ts#visor_chief_goal`, `domains/tasks/index.ts#visor_wait`.

> **Why it works this way** (principles 2 and 7). With many tasks running, a notice for each step buries the few
> that need you. One wake per item, only when the chief can act, keeps your list short and true.

## 9. Reviews before you see a report

Fresh agents read the diff before you do. They get the diff and the intent, never the session's reasoning.

```mermaid
flowchart TD
  D[The task's diff] --> V[verification-skeptic: does it meet each done-when line?]
  D --> Q{Medium or heavy, or above quick and on a screen or in a work project?}
  Q -- yes --> K[correctness-critic: the standards and the design system]
  D --> H{Heavy?}
  H -- yes --> R[security-reviewer]
  V --> F[The session fixes what they find]
  K --> F
  R --> F
  F --> HF{Heavy?}
  HF -- yes --> L[A new correctness-critic: the finished code, whole]
  L --> CK
  HF -- no --> CK[The plugin runs the project's check on the last commit]
  CK --> BR[The Built report, for you]
```

A quick task runs the first agent alone, on a screen too, and its session captures the screen it changed.

A heavy task is reviewed step by step, so once every fix is committed a new critic reads the finished code whole,
and hears nothing of the earlier findings.

*Held by* `read/tier.ts#reviewAgents`, `#needsLastPass`.

> **Why it works this way** (principles 5 and 6).
> - *No access to the session's reasoning.* An agent handed a conclusion tends to confirm it. A fresh reader sees
>   what the author missed.
> - *A review loop with a stop rule.* Each fix gives the next reviewer new text to doubt, so a loop that checks
>   everything again never ends. After the first pass, only findings that change behaviour or security go round again.

**A colleague's pull request** is the other way round: you are the reviewer. The Reviews page lists what GitHub asks you to
review, and any pull request you name to the chief. A session reads it in a copy of its own and drafts the comments in
your voice. You leave out the comments you do not
want, edit the opening text, then send the review yourself. *Approve* stays off while you keep a comment
that must change.

*Held by* `domains/reviews/index.ts#createReviews`, `read/reviewsheets.ts#sendWords`.

## 10. Landing

```mermaid
sequenceDiagram
  participant Y as You
  participant P as Plugin
  participant M as main
  Y->>P: accept the Built report
  P->>P: wait for the session to rest, then for the repo's turn
  P->>P: rebase the task's branch on main
  P->>P: make its small commits one, under the report's title
  P->>P: run the project's whole check on that commit
  P->>M: fast-forward main
  Note over P,M: or the project's own land command, or pull requests you open, as its settings say
  P->>P: run the after-landing steps, then close the task
```

A project's settings say how its work lands: on main, or as pull requests that you open with a press and its
confirm. When a colleague reviews a pull request, the session fixes what is clear, then drafts the replies and corrects
each line of the description that is no longer true. Your one Post sends both.

A conflict or a failing check goes back to the session, three tries at most. After that, or at once when the session cannot
fix the cause, it goes to the chief with Automatic on, which can run it once more, or to you with it off.

**How long it takes** is mostly your project's check. In visor's own repo a landing took 52 seconds on 25 December 2026, and
298 seconds before that week: a check now skips each part whose files did not change since it last passed
([the measurements](research/fast-checks/README.md)).

**Crunch mode** turns a project's checks off for a while, only on your word. Reports and landings then run no check and need
no review agent, until your word turns it off again.

*Held by* `model/built.ts#LandStage`, `#LAND_TRIES`.

> **Why it works this way** (principle 4). A session that merges by hand skips the check and the record. So the
> run-task skill leaves the landing to the plugin. In visor's own repo, a git hook also refuses a session that moves
> the local `main`.

## 11. Away from your desk

Every page works at phone width. As only your decisions reach you, you can take them wherever bb is reachable, and the work
goes on meanwhile. bb opens on the **Overview**: the first thing that needs you, answered in place, and then the rest. Where
nothing waits, it says so. The last 7 days stand behind it: where the time went, your usage, and what landed.

The other pages are Reviews (section 9), Decisions (section 4) and **Messages**: your Slack conversations, with who waits on
your reply. A session can draft a reply there, and it goes out only when you send it. Slack is off until you link it on one
Mac ([how the link works](../bb-plugin-visor/docs/adr/0002-slack-bridge.md)).

A bell stands beside the Automatic switch. It turns bb's notifications off or on for your phone, desktop and browser together.

<img src="img/overview-phone.png" width="380" alt="The Overview on a phone: the first decision at the top, and the others under it">

## 12. When something goes wrong

- **A check fails.** The session sees the output and fixes the cause. It never runs a test again and again until it
  passes: a flaky test is fixed at its cause, and the fix is proven by forcing that cause once.
- **A landing stops.** The task page shows the stage it stopped in, with the last lines of its output. You let Claude
  fix it, or try again as it is.
- **A task needs to wait.** *Pause Claude*, or put the task off with *For later*, from the menu on its page or through the
  chief. *For later* takes a day, and the task comes back by itself then, or *When I say so*, and only your word brings it
  back.

> **Why it works this way** (principles 5, 7 and 8).
> - *A failure reaches you.* An earlier version let failed runs wait more than two hours with nobody told. Now a
>   stop wakes the chief, and reaches your On you when it is yours.
> - *No rerun loops.* A test that passes on its second run still hides its cause.
> - *A time budget for checks.* The UI gallery grew to 8 minutes a run before anyone noticed
>   (`./claude/ENGINEERING.md#the UI gallery reached 8 minutes a run`). A run of the
>   gallery now has a budget, and a run over it is a finding.
> - *One slot for heavy test suites.* Parallel sessions' suites queue for a slot on the Mac, instead of slowing each
>   other past their timeouts.

## 13. Make it yours

Your own projects, accounts and rules stay out of visor, in a folder of yours that `bin/install --layer <folder>`
links. The [install page](install.md#your-own-layer) lists what it can hold, for example:

- your projects and your GitHub logins,
- scheduled sessions of your own, such as a weekly review of your pull requests,
- what the guards may let through for you, such as deploys to a dev account you name.
