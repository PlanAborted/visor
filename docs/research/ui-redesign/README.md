# Research for a leaner visor

December 2026. Why this folder exists: visor's UI was read whole, 15 fields of research were read on the web, and a leaner UI was drawn from both. This page says what each file holds.
Start with `synthesis.md`: the goal, the seven principles, and the rules the mockups are drawn from. Every file opens with "What it means for visor".

## What the research says

| File | What it answers |
|---|---|
| [synthesis.md](synthesis.md) | The goal, seven principles with what each forbids, the rules, where the findings pull apart and what was taken |
| [supervisory.md](supervisory.md) | How many agents one person can supervise, what moves that number, what flight strips do that a list does not |
| [interruption.md](interruption.md) | When to interrupt, when to wait, what a count costs, what the first screen holds on return |
| [glanceable.md](glanceable.md) | What a row can say in under a second, how many marks a set can hold, when calm hides trouble |
| [alarms.md](alarms.md) | What earns an ask, how many a person can take, what to do with one that stands or repeats |
| [triage.md](triage.md) | One at a time against a list, who sets the order, what comes right after a decision |
| [decision-card.md](decision-card.md) | The order of question, options, effects and proof, and what friction protects a one-way act |
| [disclosure.md](disclosure.md) | When a fold is right, how deep, and what a closed row must say |
| [typography.md](typography.md) | Sizes, weights, inks, spacing and signal colours on a dark ground, with computed contrast |
| [phone.md](phone.md) | Reach, target size, bars and sheets, swipes, notifications, how much text is judged well |
| [agent-tools.md](agent-tools.md) | How the agent tools of 2025 and 2026 show many agents, what users complain about, what none of them does |
| [craft.md](craft.md) | What makes a developer tool feel fine, and the signs of a generic interface |
| [trust.md](trust.md) | How to lay out a report so that a wrong result is caught, and how to show "not checked" |
| [time-and-flow.md](time-and-flow.md) | Waits, progress, twenty tasks side by side, and which charts to refuse |
| [words.md](words.md) | Labels, state lines, stage names, presses, errors and empty states |
| [return.md](return.md) | Coming back after hours away: what first, how much, and what a digest must not leave out |

## What visor is today, read from its code and its screens

| File | What it holds |
|---|---|
| [ui-inventory.md](ui-inventory.md) | Every piece of information on 13 surfaces (1,789), with the verdict on each, and one file per surface: `ui-inventory-<surface>.md` |
| [state-machine.md](state-machine.md) | The 76 states a task can be in, whose move each is, where two surfaces tell two stories, and which states the mockup draws |
| [state-machine-rows.md](state-machine-rows.md) | Every row of a task's list and every sentence it can say |
| [asks-and-cards.md](asks-and-cards.md) | The ten kinds of ask, how each is drawn today, and the one sheet that can hold them all |
| [journeys.md](journeys.md) | 32 journeys, each press counted on the laptop and the phone, and what each press is for |
| [ui-words-today.md](ui-words-today.md) | 39 words of the UI, whether a stranger would understand each, and the plain word |
| [phone-today.md](phone-today.md) | What the UI shows at 390 wide, and where the height goes |
| [what-waiting-is-made-of.md](what-waiting-is-made-of.md) | Forty days of one person's record: how many things wait, for how long, and what is lost |
| [user-needs.md](user-needs.md) | What the person asks of the UI, in themes, and the rulings that bind the design |
| [past-designs.md](past-designs.md) | The eight tries, the older vision, and each choice that made today's UI |
| [sdk-capabilities.md](sdk-capabilities.md) | What bb's plugin kit allows, and what each idea of the redesign needs from it |
| [findings-today.md](findings-today.md) | Eleven findings on today's screens, each with its picture (in `pictures/`), its cost and the principle that answers it |

## The redesign, and how it was tested

| File | What it holds |
|---|---|
| [directions-compared.md](directions-compared.md) | Five directions drawn with the same afternoon, what each shows first in numbers, why four lost, and what was taken from each |
| [attacks.md](attacks.md) | What an agent that made none of it broke in the design, and what changed for each point |
| [blind-readers.md](blind-readers.md) | What a stranger understands from the pictures alone: today's screens, the redesign on the same questions, and two walks of ten goals, with what each reader broke and what changed |
| [journeys-redesign.md](journeys-redesign.md) | The 32 journeys walked on the mockup: presses and page changes today and in the redesign, and what each press is for |
| [information-map.md](information-map.md) | Where each of the 1,789 pieces of today's UI goes: 63 places, what goes and why, what is placed but not drawn, and what the check found missing |
| [before-after.md](before-after.md) | The same day in today's visor and in the proposal: 14 screens on the phone and 9 on the laptop, side by side |
| [ideas-table.md](ideas-table.md) | visor's ten core ideas and six older ones: where the redesign shows each, where it still does not, what was taken and why |
| [what-bb-must-allow.md](what-bb-must-allow.md) | 42 changes, each with what it needs: screens only, a new reading, a new rule, a session that writes more, or bb |
| [proposal.md](proposal.md) | The proposal as the person got it: what changes, the numbers, the three rulings it changes, what is not proven |
| [mockup/index.html](mockup/index.html) | The clickable mockup, one page that opens in a browser, with today's screens beside it in `mockup/today` |
| [raw/](raw/) | The whole answers of the readers and the critic: `blind-reader-after.md`, `blind-walk.md`, `blind-walk-last.md`, `attack-round-2.md` |
| [build-order.md](build-order.md) | Four fixes, then four milestones in thin slices, each with its proof and its way back, what main gained since the code was read, and how to know that it works |

## How it was made

- **When.** Read and written on 22 and 23 December 2026, for bb 0.52.0 and visor at commit 68b3eca.
- **Who.** Agents, each on one field. Each finding gives its link, the words or numbers it rests on, the date it was read, its limits, and whether it is evidence, a maker's
  document or an opinion.
- **What was checked twice.** See "The second look" below.
- **Private data.** No client, no colleague, no ticket and no real task is named here. Sample names (SHOP-52, a bakery) come from visor's own public gallery.

## The second look

On 23 December 2026 each finding was looked at a second time. What that means, and what it does not:

- **No second reader opened every source.** The plan asked for one. The person asked to work with few agents, so a script did it, and the session that leads this work read again the six sources that mattered most.
- **The script reopened 724 linked pages and 71 papers, and looked for 1,310 quoted pieces.** 885 stand on the page word for word, and 15 nearly so. 151 are on pages that refuse a script (publishers,
  some makers' documents). 259 were not seen: most are our own sample words between quote marks, some stand on pages that draw themselves in a browser.
- **Of the 441 findings that the rules rest on and that quote a source, 343 were seen again at the source in at least one quote.** 98 were not, and more than half of these stand behind a page that refuses scripts.
- **Read again by the session that leads this work, number by number:** `trust.md` F1, F5, F13, F29, F31, and `phone.md` F28. Five stand. The sixth did not: `phone.md` had told only the half of a study that
  spoke for the large screen. Its rule 12 is now marked weak.
- **Each file says what was read whole, in part, or by its abstract only**, under its title and at "What stays open".

So: a number you want to build on deserves one press on its link first. The rules of `synthesis.md` do not rest on any single one.

## Not on this branch yet

The leak check refuses one word in a source of each file below. They stay in the storage of the redesign task, thr_cxvffeyfy9, until that word is allowed, and their links above lead nowhere here:

- `craft.md`
- `disclosure.md`
- `glanceable.md`
- `trust.md`
