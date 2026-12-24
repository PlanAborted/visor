# Five principles from a video, held against visor

Written on 24 December 2026. The source is the video "the neuroscience behind apps that feel 10x better than others" by Wyatt Feaster (7 December 2026, 7 min, <https://youtu.be/3FVsOGv_HfA>), its transcript read whole.
The person who uses visor asked for all five principles in the redesign, and for new ideas beyond the mockup.

## What it means for visor

The revised mockup draws all of this: `mockup/index.html` opens on Revised, with Current beside it, and a switch for each of the three ideas.

1. **The mockup already holds most of prediction and of choice.** One ask is open, each press says what follows, nothing is picked beforehand. It is weakest on touch and on habituation.
2. **Trust comes before all five.** A screen that shows an old state is the worst wrong prediction. On the phone, visor did not read again when its connection returned: that fix lands on main on its own.
3. **Three slices move up** from "later" into this work: the usual time of a wait (3.4), the question as the notification's title (3.5), and the press that can be taken back (4.3).
4. **Three new ideas are the person's to choose**: a mark that goes quiet once seen, "Next for you", and "only what changed".
5. **The decision owns the screen, and one fold serves all of visor.** Two faults that the person met on the phone, under "Two faults met on the phone".
6. **Something goes for each thing that comes.** The list is under "What goes".

## Do the video's claims hold?

The video names no source. Each claim was looked up on 24 December 2026, by one web search and its summaries, not by reading each paper whole.

| Principle | What the video says | What was found | Verdict |
|---|---|---|---|
| Cross-modal perception | Chips with a louder crunch seem better | Zampini and Spence, 2004: chips seem crisper and fresher when the bite sounds louder. No direct replication was found ([Oxford](https://www.neuroscience.ox.ac.uk/publications/4405)) | Holds for crispness of chips. "Quality of an app" is the video's own step |
| | The thunk of a car door raises the price people pay | Not looked up | Anecdote |
| Habituation | The brain tunes out what repeats | Warnings that repeat lose attention within a week, and warnings whose look changes lose it more slowly: brain scans, and a field test of three weeks ([MIS Quarterly 2018](https://aisel.aisnet.org/misq/vol42/iss2/3)). The papers come from one group | Holds, and it is about signals, which is visor's case |
| | An app must keep changing to stay liked | No source given, none found | Opinion. Not taken as a reason to change a screen |
| Predictive processing | A right guess feels calm, a wrong one feels broken | The push and pull doors are a design example. Euro NCAP does reward physical controls for five functions from 2026 ([Euro NCAP](https://www.euroncap.com/en/press-media/buttons-are-back-for-basic-functions-euro-ncap-confirms-in-testing/)), for safety, not for calm | The advice (use known patterns) is sound craft. The brain story is not proven by it |
| Occupied time | A wait with something to do, or with a known reason, feels shorter | Maister, 1985, states it from observation, not from tests ([his text](https://davidmaister.com/?p=328)). The airport story was not found in a primary source. Buell and Norton, 2011: five experiments where a site that shows its work is valued more ([Management Science](https://pubsonline.informs.org/doi/10.1287/mnsc.1110.1376)) | Holds for showing the work. The airport story is an anecdote |
| Hick's law | Too many options slow a decision | Hick's law is about the time to react to one of several known signals. Choice overload is a different claim: a review of 50 experiments found an average effect near zero ([Scheibehenne, 2010](https://edoc.unibas.ch/20586)), and a later one says when it does appear: a hard task, unclear wishes | Half holds. Fewer things help when the reader does not know yet what they want. The number alone is not the reason |

## What bb lets the plugin do

Read in bb's public source at `desktop-v0.52.0` and in its plugin guide. Nothing here ran on a real iPhone.

| Effect | Possible? | How |
|---|---|---|
| Haptics in the iPhone app | Yes, by a call that bb does not document for plugins | The app gives the page `window.bb.native`, with the capability `haptic` and `post({ type: "haptic", kind })`. The kinds: selection, impact-light, impact-medium, impact-heavy, success, warning, error. The person's own haptics switch is respected. Ask for the capability first, and do nothing without it |
| Haptics in Safari or on a laptop | No | Safari has no vibration call |
| Sound | Possible, and left out | The app lets a page play sound. See "Where principles pull apart" |
| Motion | Yes | Only transform and opacity, and none when the system asks for less motion: bb's own rule. `@bb/activity-motion` for a working sign |
| Long press for a row's menu | Yes | bb gives its own part to plugins, `@bb/compact-long-press-menu` (700 ms) |
| Swipe from the left edge | bb has it: it opens the list | The plugin adds none. A second swipe on a row would fight with it |
| A page that knows the app returned | Yes | The app sends `resume`, and `useRealtimeConnectionState` says when the connection is back |
| A bar of tabs at the foot of the phone | No | bb's bars are bb's |

## Each screen against each principle

"Holds" is in the current mockup. "Breaks" is what works against it. "Changes" is what the revised mockup does.

### Touch: people judge the whole from tiny details

| Screen | Holds | Breaks | Changes |
|---|---|---|---|
| The sheet | The press stands at one place and shows its result there | Nothing is felt on the phone. A press that visor took looks like one that it did not take yet | On the phone: a light tick when an option or a target is ticked. A success touch only once the server confirmed the act, a warning when it was refused. On every screen the mark is drawn into its place in 200 ms |
| The list | Still marks | A finished row jumps to another group | It keeps its place, shows its result, then leaves once |
| Reviews, Messages, Decisions | The same sheet | The same gap | The same touch, from one shared part |

### Habituation: what always shows is no longer seen

| Screen | Holds | Breaks | Changes |
|---|---|---|---|
| The list | Amber is only the person's move | Five amber discs look the same, seen or not, new or a day old | Idea 1: filled amber is new or changed since the person looked. Once seen it becomes a ring. It fills again when it changes or passes its usual time |
| The title bar | | "The chief decides some things for you" stands on every page, always | The words go. The switch stays as an icon with its state in its label |
| The Overview | One line of the day | The same line when nothing happened | The line is there only when something ended or was decided |
| Since you left | What ended and what was decided | A change of visor itself is never said | One row on the day visor changed: "New in visor", with one sentence. It is not there on other days |
| A report sent back | "Changed as you asked" on the row | The whole report is shown again, and most of it was read | Idea 3: only what changed is open, the rest folds |

### Prediction: the next thing is what the person expects

| Screen | Holds | Breaks | Changes |
|---|---|---|---|
| Every page | | An old state after the connection was lost, with a press that still looks ready | The page reads again when the connection returns. While it is away: "Not connected since 15:31", and no press that sends |
| The sheet | The bar says what follows, and nothing is picked | An answer is final, so the person hesitates | "Take it back" stands in the bar after a press, until Claude finished what it set off (4.3). Never on a one-way act |
| The list on a phone | The left edge opens it, as in bb | A row's acts are only on the task's page | A long press opens the same menu as bb's own rows: For later, Mark urgent, Pause Claude, End the task |
| Notification | It opens the ask | Its title is the name of an act | The title is the question itself (3.5) |
| The calm screen | "Nothing needs you" | It does not say what will come | Idea 2: "Next for you: accept Add tips at checkout, after step 3 of 3" |

### Occupied time: a wait says why, and moves

| Screen | Holds | Breaks | Changes |
|---|---|---|---|
| Working rows | "step 2 of 3" | The same words for 40 minutes | What Claude does now, in a few words, from the session's own record: "tests the receipt". Quiet for longer than usual is said: "quiet for 40 min" |
| A task at work | Its steps | One spinner's worth of news | The last three things done, then the one in hand. Only true lines: no invented activity |
| Waiting | Who holds it and since when | No idea of what is normal | "Julia, 3 h. Usually 5 h" from ten ended waits up (3.4), and once late, the reminder already written |
| After a press | The result | Nothing between the press and Claude's first act | "Claude read it at 15:42", then the step it starts |

### Choice: only what matters now

| Screen | Holds | Breaks | Changes |
|---|---|---|---|
| The Overview | One ask on its sheet | | |
| The task's column | Four stages | Four links at all times: Mark urgent, For later, Pause Claude, End the task. Most days none is pressed | One "..." menu, the same as the long press |
| The phone's first page | The first question | Five rows of working tasks under it, which need nothing | One line, "5 working, all moving", which opens. A task that stands still leaves that line and says so |
| The sheet's folds | Closed | Up to nine folds in a row | One plain row for each part, at the end of the sheet |
| Options | A reason on the recommended one | | Two or three options, never more. The tool refuses a fourth already |

## Where principles pull apart, and which wins

| Where | One side | The other | Taken, and why |
|---|---|---|---|
| Sound | Touch: sound makes a thing feel solid | Habituation: many sessions make many sounds | No sound. The phone gets touch, and a notification keeps bb's own sound |
| Marks that change | Habituation: change the look of a repeated signal | Prediction: one mark has one meaning | The colour and the place never change. Only filled or ring does, with one rule |
| Choosing for the person | Choice: the omakase menu | The person's rule: a press selects, a second one sends | Nothing is picked. A kind of ask that always gets the same answer goes to the chief |
| New things on a screen | Habituation: keep it fresh | Prediction: keep it known | Fresh content in known places. No layout moves to look new |
| Lines on what Claude does | Occupied time: more news | Habituation: news that never matters is noise | Words change on the row, and nothing moves or blinks |
| One press less | Choice | Weight for what cannot be undone | The tick before a one-way act stays |

## Two faults met on the phone

On 24 December the person walked the second visor on an iPhone, in Safari, and named two faults. Both are of the first and the fifth principle: small things that look unfinished, and a choice with no room.

### The decision had no room on the chief's page

> "there's no space for me to see the decisions, it's crammed in there, only a small part is scrollable"

Measured again on the second visor, at 402 x 714 px, which is that iPhone's page while Safari's bar shows:

| Band, from the top | Height | What the revision does |
|---|---|---|
| bb's bar | 48 px | Stays. It is bb's |
| On you 5, Decided for you 0 | 61 px | Goes. "The chief decided 4 for you" is one row under the decision, and opens its page |
| 1 of 5, 4 to decide, 1 to do, the task's name | 163 px | One line: "1 of 5", the task, and two arrows. It scrolls away. The two counts go |
| The bar of two icons, Intent and Build | 61 px | Goes. The intent is one of the parts behind the sheet |
| Empty, over the sheet | 16 px | Goes |
| **What scrolls: the decision** | **172 px, 24 percent** | **All that is left between bb's bar and the press** |
| What follows the press, and the press | 115 px | Stays. It is the only thing that does not scroll |
| Empty, under the press | 78 px | 12 px, or the room of the phone's own home line where that is more |

**Why it was empty under the press.** The page does fill its height. Three paddings add up: 30 px that the bar keeps for the home line, though Safari's own bar already covers that line, 16 px of the pane, and 32 px more by which the pane limits the sheet's height. With 714 px of page, that is the tenth of the screen in the picture.

**The number.** What scrolls takes at least 64 percent of the page's height, for every kind of ask, on the chief's page and on a task's page, with Safari's bar shown and hidden. On the revised mockup the least is 65 percent (a message, a timer or pull requests, whose press names its target first), and a plan has more. It counts until the person opens the field to write in.

**Built, 24 December.** The same iPhone, on the second visor, with the plan to refund a bake: the decision went from 24 percent of the page to 78 with Safari's bar shown, and 82 with it hidden. A question and a report have 75 and 79, a merge 70 and 75, a command 67 and 72. The first question of the plan and both its options stand over the press with no scroll. The gallery fails a page under 75, and a one-way act under 64: its row to tick, which names what it reaches, stays in sight.

### The folds looked like afterthoughts

> "they look too small, out of place and not really part of the whole UI, they look like afterthoughts"

They were: the app draws an expand in eight ways, each with its own size, sign and motion.

| The form today | Where | Its fault |
|---|---|---|
| `Disclosure` | The old panes, the chief's page, Reviews | 14 px sign, no line above it, 28 px high on a laptop |
| `SheetFold` | Every sheet | Quieter and smaller than the rows over it, the sign jumps with no motion |
| `GroupHead` with a press | The sidebar: Done, For later, Other threads | No sign at all: it looks like a title |
| `FoldHeading` | Nowhere any more | Dead code |
| `TapeName` with `expanded` | The Overview's usage | A name that opens like a link |
| A link that opens | "Change", "Went to", the replies of a conversation | Underlined text, which elsewhere goes to another place |
| A button that opens | The Overview's first card: "Go", then "Hide" | The word of an act on a press that only opens |
| The page's name with an arrow | The phone's title bar | Goes to a page: it is no fold |

**Does each one have to exist?**

| Where | What opens today | Verdict |
|---|---|---|
| Every sheet | Up to nine folds in a row: the diff, the checks, the drawings, what it rests on | One plain row for each part, at the end of the sheet, which says what it holds |
| A plan, an answer | A sheet's second page, such as the whole report | A part behind the same fold |
| A plan already approved, step by step | Each step's check | Shown on the step's row. The files are a part behind the fold |
| A step at work | Raw detail, the diff of the step | One fold on the step's own page |
| A question | Claude's exact words, what it read | Parts behind the fold |
| A row that can be changed | "Decide it myself", "Change" | No fold: it is an act. Its options open under the row, as an answer |
| A word with a meaning | A dotted word that opens | Shown: it is needed to decide |
| The Overview | The first card's act | Shown whole: the sheet is the page |
| The Overview's usage | A project's tasks | The one fold |
| The sidebar | Done | A place of its own, one press away |
| The sidebar | For later, Other threads | The one fold |
| The phone's first page | Five rows that need nothing | The one fold: "4 working, all moving" |
| The chief's page | What it acts on, the brief, the reason of a decision | The reason is shown. The rest is behind the sheet |
| Decisions | What was offered for each answer | Shown, one quiet line |
| Reviews | Sent this week, the drafted review | The one fold. The review is shown |
| Messages | The replies of a conversation, which messages come here, who someone is | The replies are shown. The other two: the one fold |

**The one fold.** A whole row on the grid of its neighbours, with no line of its own. Its sign stands in the column of their marks and turns a quarter in 180 ms. Its name has the size and ink of a row, and what is inside, with how much, stands where a row has its proof. The whole row presses: 44 px high at least on a sheet, 48 px on a phone. In a list it is as high as the list's rows. A sign on the left opens in place. A sign on the right goes to another page.

**Open, only its content comes.** Two forms failed on the user's phone on 24 December. In the first, a title and a line inside it had the same size, ink and left edge. In the second, a box appeared round the open part, its title grew bold, its edge moved, and the page jumped. The user's words: "no jumping is allowed, and no out of nowhere borders, make it leaner". So the row is the same open and closed: only its sign turns. The content slides out under the title's words in 180 ms and pushes the rows below, and nothing above it moves. No line, ground or edge appears. The content is a size smaller and quieter than its title, with space after it: that alone says where it ends. A fold that shuts at the end of a page leaves the page where it stands. Only a diff's files, a command's output and a drawing open inside a part, never deeper.

One part, `Fold` in the app's design system, takes the place of all eight. The lint refuses `aria-expanded` in any other file of the app, except on a menu and on a field that an act opens.

### Who missed them

- **The mockup missed the first one.** It drew the chief on the phone as a chat only, and never said what becomes of the page that shows the chief's decisions there.
- **The mockup had the second one too.** Its folds were 13 px and quiet, and the group names of its list carried no sign. The app copied them faithfully.
- **The comparison missed both.** It put each sheet beside the mockup's sheet, on a page of its own at 844 px. Nobody looked at a sheet inside the chief's page, nor at the height that Safari leaves.

### What the gallery will check, so that neither returns

1. **Room.** On each page that shows an ask, for each kind of ask, at 402 x 714 and 402 x 844 px: what scrolls takes at least 64 percent of the height.
2. **One scroll.** Between bb's bar and the press, nothing stands still, and one element scrolls.
3. **No gap.** At most 12 px are empty under the press with no home line.
4. **One fold.** Each element that opens in place is the shared part, as wide as the row above it, and at least 44 px high on a phone.

They are written with the change of each page, and each must be seen to fail on today's page first.

## The new ideas

Judged by the moment in the day they serve, what they save, their cost and their risk.

### For the person to choose

1. **A mark goes quiet once seen.** The moment: five things wait, and two were left on purpose. Today all five shout. Saves reading the same row again. Cost: small, one time kept for each task on the server, so the phone and the laptop agree. Risk: a thing seen and forgotten. So it keeps its place and its age, and fills again past its usual time. **Recommended.**
2. **Next for you.** The moment: nothing waits, and the person wants to put the phone down. The calm screen names the next thing that will need them and what must end first. Cost: small, it is read from the steps and the way the project lands. Risk: a wrong guess. So it gives an order, never a clock time. **Recommended.**
3. **Only what changed.** The moment: a report or a plan comes back after "Ask for changes". The sheet opens on what differs from the one they read, and folds the rest under "The same as before". Cost: middle, the version they read must be kept. Risk: a change that the comparison misses. So the plugin compares the stored fields, and Claude does not say what changed. **Recommended.**

### Decided here, with no choice to make

- **Silence is said.** A session with no act for longer than usual says so on its row. It uses the record that visor already reads.
- **"Read by Claude at 15:42"** after each message or answer: the person asked for a sign that something they pressed was taken (`user-needs.md`).

### Dropped

| Idea | Why |
|---|---|
| Hold a press to run a one-way act | The tick before it already does this, and a hold is not known for this in bb |
| Speak an answer | The phone's keyboard has a microphone already |
| Swipe a row to put it off | It would fight with the swipe that opens bb's list |
| The next ask opens by itself | It would slide under the finger. The bar names it instead |
| Sounds for each kind of event | See above |
| A clock on each ask, or a count of minutes to read | It only presses the person |
| A score or a streak for a cleared list | It rewards pressing, not judging |

## What goes

- The four links in the task's column: one menu.
- The chief's sentence in the title bar: an icon.
- The rows of working tasks on the phone's first page: one line.
- The folds under a sheet: one fold. Seven of the eight ways to draw one.
- On the chief's page: two tabs, two counts and the bar of icons.
- The line of the day, when nothing happened.

## What moves in the build order

| Slice | From | To | Serves |
|---|---|---|---|
| The page reads again when its connection returns | A fix on main | Taken by the rebase | Prediction, trust |
| 4.3 A press can be taken back | Milestone 4 | With the session page | Prediction |
| Touch and the drawn mark | New | With the session page, one shared part | Touch |
| 3.4 The usual time of a wait, and the reminder | Out of this work | With the sidebar | Occupied time |
| Idea 1, and what Claude does now on a row | New | With the sidebar | Habituation, occupied time |
| 3.5 The question as the notification's title | Out of this work | With the Overview | Prediction |
| Idea 2 | New | With the Overview | Prediction, occupied time |
| The one fold, and its check | New | With the session page, first: every other page copies it | Touch, choice |
| The room of a decision, and its check | New | With the session page. The chief's page follows in its own step | Choice |
| Idea 3 | New | With the session page, last | Habituation, choice |

## Not checked

- The room was measured in Chrome at the height Safari leaves on that iPhone. The iPhone app of bb and Safari with its bar hidden were not opened: the check on the phone belongs to the walk.
- No effect ran on a real iPhone. The haptic call is read in bb's source, and bb can change it with no notice to plugins.
- No study tests these principles on one person who supervises many agents. Each change is a guess to try on the second visor.
- The papers were read through a search and its summaries, not whole.
