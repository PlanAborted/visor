# What was tried before, what was chosen, and what those choices bind

Read from visor's own documents (`docs/how-it-works.md`, section 2) and its older vision. Each choice below is a design rule in force, with what it replaced.

## What it means for visor

1. **Eight tries, one lesson for a UI**: a screen that draws the whole workflow fails (a kanban, a board, a graph of blocks). What holds is a short list of what needs the person.
2. **Most of the frame is already chosen.** A list on the left, the thing on the right, no tabs, one box for a message, one shape of step list. The redesign works inside it.
3. **Three of those choices are touched by the redesign, so it must say so and show why**: the stage bar on a sidebar row, the seven-day picture on the Overview, and the page
   that opens on the view last left. Each can stay as it is with no other part of the design changing.
4. **One choice must not be touched**: the Automatic and notification switches left the chief's card for the title bar. They stay in the title bar.
5. **Pictures decide.** A choice on a screen is made on pictures, and a mockup needs text of real length: short sample data hides faults.
6. **Opening on the stage in hand is the older rule.** One page whose last stage is always open came first. The kept view came after it.

## The eight tries, seen as interfaces

| Try | Its main screen | What it taught about the screen |
|---|---|---|
| A diff viewer | The diff | The work of an agent needs a person's look. The diff is where they end, not where they begin |
| A kanban board | Columns of cards | Columns serve a team that plans. One person who directs agents needs what is theirs, not where all is |
| A terminal tracker | One long list | With no rule on what may enter, a list fills with noise |
| A board inside one session | A pane in one chat | A pane in one session cannot lead many |
| Its own cockpit | A web screen with an engine | Questions at the wrong level: too many stops brought what the person could not judge |
| A rewrite on the Agent SDK | Layers and roles | One change at a time |
| A workflow engine | A graph of blocks | A workflow drawn in every state is unreadable |
| bb with a plugin | Today | The host gives the window. visor draws only the workflow |

## The older vision, idea by idea, and what we take

| Idea | Taken | Where, or why not |
|---|---|---|
| A queue served one decision at a time, with its question, its level, its stakes and how long such decisions took | In part | One open ask, the next one named in the bar. Its stakes in words. "How long such decisions took" is not shown: most are quick, so it says nothing |
| An attention level the person declares (low, medium, deep) | No | Only a few things wait at once (`what-waiting-is-made-of.md`). A dial for so few things costs more than it saves |
| An arrivals board that does not pretend anyone reads all its rows | Yes | The list shows what needs the person, then counts. Done is one closed line |
| The map one zoom away, never the starting point | Yes | The seven days, the parts of a task and the diagrams are one press away or under the decision |
| Each kind of decision moves from "approve" to "runs in the background" as trust is earned | Yes, as an offer | On the Decisions page, one line per kind with its counts, and one quiet line after an answer. Never an ask |
| An inbox for ideas and brain dumps, judged nothing at capture | Yes, as a box | The box at the foot of the Overview takes anything. The chief sorts it. No new page |
| What the session expected, shown only after the answer | Yes | One line in the result: "It expected this" or "It expected the other" |

## The choices that made today's UI

| The choice | What it replaced |
|---|---|
| The threads as a plain list of tasks, icons in place of words, a bar of the steps | Steps as text |
| The person presses only for a heavy plan, a one-way act or their own question. Each fact once in a pane | A yes on every plan |
| A Go runs in a terminal that opens beside the task and stays with its exit code | A hidden run |
| Open, post and merge are each one card with what the press needs beside it, and a second press | One pane of buttons |
| The stage bar stands at the end of the name's line, 52 px, down to 32 px in a narrow sidebar | The bar on line two |
| On a narrow sidebar the count hides first, the clock follows who is waited on, three lines at most | Count and bar on every width |
| Messages and Reviews are pages of their own on the rail. One list, newest first, with "waits on you" | A part of the chief's pane |
| Every part of a stage is one line, and a press opens it | Two parts open, or today's page with less in it |
| A question and the intent open like every other wait, not in the row | Answers inside the list |
| Each row says its own act under its name | One heading that groups several tasks |
| Built becomes Evaluate. Intent, Build and Land stay | Alignment, Evaluation, Landing |
| A task is one page: the list on the left, the view on the right, one row of presses on the phone | One row of tabs over a full-width view |
| No way to bb's own thread view. Terminals and bb's tabs live inside the task page | A right-click to the old view |
| bb opens on the Overview, with the last seven days as a tape: one row per open task, the done ones packed | A list of numbers, or a plain table |
| A step's view shows its proof, what it did and its files. The page drops commits, check output and timings | A full record on the page |
| The two switches leave the chief's card for the title bar | The switches in the card, or in both |
| Every report draws the parts it changed, at every size of task | Diagrams only for large tasks |

## What the redesign changes, and what stands if a rule is kept

| The rule | What the redesign does | Why | If the rule is kept |
|---|---|---|---|
| The stage bar on every row | The row says the state in words, with one mark | Its colours mislead, and one row lit three amber things (`glanceable.md`, `alarms.md`) | The bar goes back at the end of the name's line, in one neutral colour |
| The seven-day tape on the Overview | One press away, under a line that says what the week held | It answers "what happened", never "what needs me", and takes a third of the page (`disclosure.md`) | It stands open at the foot of the Overview |
| The page opens on the view last left | It opens on a new ask once, then on the view last left | Today a waiting plan stands behind a page that says nothing was built yet | The mark in the list must then say it louder |

## What was not checked

- The reasons in the first table are the documents' own. Nobody measured the older tries.
- A choice that no document holds is not listed here.
