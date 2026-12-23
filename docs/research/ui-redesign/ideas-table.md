# visor's ideas, and where the redesign shows each one

The ten core ideas of visor (`docs/how-it-works.md`, section 2) and six ideas of its older vision, each held against the clickable mockup of 23 December 2026: where someone who opens visor meets it, and where they
still do not. The test: a person who has read no document understands the idea from the screen.

## What it means for visor

1. **All ten ideas are on a screen.** Eight can be read there with no document. Two show only in part: the level of a question (1), and what the setup learned (8).
2. **Of the six older ideas, five are taken and one is left out:** an attention level that the person sets. The order of the queue does its work.
3. **The weakest place is what a session writes.** One short reason, one seen value: the screen can ask for them, and only a session can give them.

## The ten core ideas

| # | The idea | The question it must answer | Where the redesign shows it | Where it still does not |
|---|---|---|---|---|
| 1 | Decide less, at the right level | Can they see which level a question is on, and never meet one below theirs? | The Decisions page has one line per kind: who decides it, and how often the chief guessed right. What the chief decided names the kind that allowed it ("You leave this to the chief: wording and labels") | The question itself does not say its level. One that is below the person's level still reaches them when a session asks it, and the cure is to hand that kind over |
| 2 | Asks come from one closed list, one short sentence per field | Does each kind have one clear shape, the same everywhere? | One sheet for all of them, on the Overview, on a task, beside the chief's chat and on the phone. A colleague's review, a Slack message and a card of bb's own take the same sheet | How short a sentence is depends on the session that writes it |
| 3 | Intent is the spine | Does every view hang on what the task is for? Does the result answer it line by line? | On a task's page "What it is for" stands first, beside the sheet. Finished work answers the agreed requirements one by one. An intent starts with today and after | On the Overview and on the phone "What it is for" is one press away, behind the task's name. A row of the list does not say it |
| 4 | Proof decides, never the agent's word | Is the proof what they look at? Is what was not checked as easy to see? | What is claimed stands on the left, what was seen on the right. "Not checked" has the same row, size and ink. The plugin counts, the session does not. With a gap, no press is highlighted | A line whose proof is words only looks like a line with a picture. A proof can still be wrong |
| 5 | Ceremony matches stakes | Does a small reversible thing look small, and a one-way act serious? | The top line says it: "A revert undoes it", "You can change it later", "Step 4 cannot be undone", "Others see it at once". A one-way act opens only once its target is ticked | The words light and heavy are gone, on purpose. Whoever knew them must learn the sentence |
| 6 | A failure reaches a person | Can a problem hide in a calm screen? | A stop stands in Needs you, with a red cross. Twice on one step is a stop. A late wait says who is late. When visor cannot read, the group says "?" and not zero | When the laptop sleeps or bb is shut, nothing reaches the phone. The screen promises nothing there |
| 7 | The chief decides where they let it | Can they see what it decided and why, and take it back, without being asked for attention? | "The chief decided 4 for you" in the day's one line. Each stands on the task it changed, with its reason and "Decide it myself", and sends the work back when the answer changes | Nothing makes a person look. In forty days nobody took one back, and a layout alone may not change that |
| 8 | The setup learns from each decision and each friction | Does an answer feel like it teaches the system? | After an answer: what the chief had guessed, how often it was right, and the offer to let it take that kind. An earlier answer is a reason on an option: "you chose the same for gift cards". The guess is never shown before | Friction has no place on any screen. What changed in the setup because of an answer is not shown |
| 9 | Rules and checks around free judgment | Is the machine hidden, and its meaning shown? | No screen draws the machine. 76 states become five groups and one sentence each. A stage that has not begun says what comes: "You accept the result", "By pull request, you merge" | Why a task stands in a group is not explained, on purpose |
| 10 | The host is bb | Is it built on what bb gives? | bb's bars, its chat, its side panel and its theme's colours. No new part that bb names experimental | The sidebar's list stands on such a part today, and stays there |

## The six ideas of the older vision

| The idea | Taken? | Where, and why |
|---|---|---|
| A decision queue served one at a time, each with its question, its level, its stakes and how long such decisions took | **Yes, three parts of five** | One ask is open, and the bar names the next. The question is the title, and the stakes are the line above it. The level is left out (idea 1). How long such decisions took is left out: the middle answer takes one minute, and a clock beside a decision only presses the person |
| An attention level that the person declares (low, medium, deep) | **No** | One thing waits 90 percent of the time, so there is nothing to filter. A setting must be kept up to date, and is wrong the first time it is forgotten. The queue puts one press before what must be read, and "For later" takes a thing away |
| An arrivals board that does not pretend that anyone can read all its rows | **Yes** | A task that needs nothing takes one line and one fact. Done, For later and Other threads are closed to one line each. The list was drawn with 28 asks and still opens on one |
| The map one zoom away, never the starting point | **Yes** | The stages and steps of a task stand in the column beside the sheet, and behind its name on the phone. The seven days are one press away |
| Each kind of decision moves from "approve" to "runs in the background", as trust is earned | **Yes** | Kind by kind, inside limits that the screen names, and only by the person. The offer follows an answer and is never an ask of its own |
| An inbox for ideas and brain dumps, judged nothing at capture | **Yes, small** | "Keep for later" beside what is written to the chief, and on a report. The words are kept as said, under For later. It has no page, no reminder and no judgement |

## What the test took off the screen

visor's own test for each thing it shows: it takes a kind of decision off the person, makes one of theirs faster or better, serves the talk that finds what to build, or is a proof that keeps one of those true.
What failed it, and where it went (the whole list is in `information-map.md`):

- **The usage figures.** They show only when Claude will stop before the day ends. bb has its own usage press.
- **The tiles and their totals** ("5", "3 one press, 2 to read, 2 steps held", and the legend under them). The list says each thing once.
- **The four-part bar on each row.** Its colours misled, and the row's sentence says more. The stages stand on the task's page.
- **"Send Claude on".** It decides nothing. The plugin does it.
- **Kept although it fails the test: the seven-day picture.** The person asked for it. It is the page when nothing waits, so the calm screen has a use.
