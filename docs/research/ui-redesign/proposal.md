# A leaner visor: the proposal

## The goal

**Your attention goes to the next thing only you can decide, with its proof beside it. Everything else stays quiet, and the quiet can be trusted.**

Every choice below was held against that sentence. Seven principles say what it forbids (`synthesis.md`).

## What to open

1. **The clickable mockup.** It holds every main screen, on the laptop and the phone, in dark and light. "Walk a journey" gives you a goal and counts your presses. "Proposed | Today" shows today's screen of the same task in the same place.
2. **Before and after on the phone**, 14 screens side by side.
3. **Before and after on the laptop**, 9 screens.

## What changes

- **A task's page opens on what waits for you.** Today it opens beside it, and a press ("See the plan") opens the rest.
- **Every ask has one shape.** The question, why it matters now, what is not checked, the options, and a bar at the foot that says what follows your press.
- **The claim stands on the left, what shows it on the right.** "Not checked" takes the same room as "checked", so a gap is a thing you see.
- **One list, one order.** The first row says why it is first. A stop has a red cross. A late wait says who is late. A paused task asks nothing.
- **A one-way act opens in two places.** You tick its target, then you press the verb.
- **What the chief decided stands where it changed something**, with its reason and "Decide it myself". You hand over one kind of decision at a time.

## In numbers

| | Today | Proposed |
|---|---|---|
| Presses for 32 journeys, laptop | 129 | 100 |
| Presses for 32 journeys, phone | 145 | 100 |
| Presses that decide nothing, laptop and phone | 21 and 25 | 0 and 0 |
| Page changes, laptop and phone | 36 and 56 | 34 and 34 |
| Words in view on the Overview, five things waiting, laptop and phone | 464 and 210 | 336 and 104 |
| Pieces of information | 1,789 | 1,575 stay, 214 go |

One journey costs more: two questions in one task take 5 presses, and 4 today, as nothing is picked for you any more.
An AI reader that had never seen the screens reached ten goals of ten on the mockup, with no wrong press. On today's screens a reader answered 2 of 10 questions well enough.

## What is yours to decide

The mockup changes three rulings of yours. Each can be kept, and `build-order.md` says how.

1. **The page opens on what waits**, in place of the view you left (16 December). With nothing waiting it still opens where you left it.
2. **No four-part bar and no ticket status on a row** (1 December). Both stand on the task's page.
3. **The seven days are one press away** while something waits (16 December). They are the page when nothing waits.

Your names stay: Intent, Build, Evaluate, Land, and Chief. Readers stumbled on "Land" and "Chief", so the screen explains both where they first stand.

## What is not proven

- Nothing is built. The mockup proves a layout, not a habit.
- The readers were language models, one for each round. Their setup already named visor's four stages, so a newcomer can stumble more. No second person looked.
- The sheet needs six things that sessions do not write today, such as one short reason for the recommended option.
- No second agent opened every source. A script looked for each quoted piece again, and I read six key sources again.
- The four losing directions were drawn by me, not by separate designers.
- "Today" is visor at commit 68b3eca, of 22 December. Main gained 26 commits since, and eleven touch the screens. I found none that contradicts the proposal. `build-order.md` says what each asks of the build. The journeys were not counted again.

## Faults found in visor on the way

1. A session's context can be cleared while a bb workflow of its own still runs (`domains/sessions/index.ts`, `waitsOnBackground`).
2. A withdrawn plan is asked again while Claude already writes it (`read/move.ts`, `moveOf`).
3. "Urgent" does not move a task up in On you (`read/queue.ts`, `queueOf`).
4. The gallery's answer on Stripe and Square says 96 dollars. Its own numbers give 133.

All four still stand on main, at commit e9619ee. The build order starts with them, as fixes that stand alone.

## What each of your steers changed

| You said | What it changed |
|---|---|
| "all the UI should be as much intuitive as possible" | Four AI readers saw only the screens, never the design: two read pictures, two walked the mockup. What they got wrong is fixed in drafts four to eight (`blind-readers.md`) |
| "give it the core visor ideas" | A table holds ten ideas and six older ones, with where each shows and where it still does not (`ideas-table.md`) |
| "each journey should be intuitive" | 32 journeys are walked press by press, before and after, and each press has its reason (`journeys-redesign.md`). 14 of them can be walked in the mockup |
| "swarm it hard", ultracode | Agents read the code and 15 fields on the web, in three rounds, on 22 December and the morning after |
| "yo chill with tokens" | I stopped the helpers. Since then I worked alone, with one reader or one critic at a time, five in all |
| "make sure all the research is noted in docs research" | `` holds it all, with an index. The task that files it in the repo waits on this step |
| The chief's two corrections | The sample name is replaced, and the index names `blind-readers.md`. The mockups use only the public gallery's names |

## Where everything is

All in this folder. `README.md` is the index. The clickable mockup is `mockup/index.html`: open it in a browser.

- The goal and the rules: `synthesis.md`. What is wrong today, with pictures: `findings-today.md`.
- The complete map of today's information, and where each piece goes: `information-map.md`.
- What each of the 42 changes needs, and that bb must allow nothing new: `what-bb-must-allow.md`.
- The order to build it in: `build-order.md`. The directions that lost: `directions-compared.md`.
