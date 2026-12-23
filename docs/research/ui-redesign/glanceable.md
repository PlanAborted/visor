# Glanceable, peripheral and calm interfaces

Asked: what one row of a list can say in under a second and by which means, how many different marks a set can hold, how a quiet screen is made believable, and what widgets, watch glances and live activities leave out.
Read on 22 and 23 December 2026, for the redesign of visor's UI (a developer who supervises several coding agents, on a laptop and a phone).
Sources: 38 carry the findings. 13 were read whole or nearly so, 23 in part, 2 by summary only. What was not checked a second time is listed at the end.

## What it means for visor

1. **Place says whose move it is.** Rows stand in four groups, always in this order: Needs you, Stopped (it broke and nobody is on it), Working, Done. When equal things sit together, the odd one is found whatever the number of colours. Inside a group the order is fixed: longest wait first in the first two, oldest start first in Working. Never sort by last activity. A row changes place only when its group changes. Two findings pull apart: the study behind "keep the rest still" copied items into a separate area. A copy would show one ask twice, so here the row moves, once. (rests on F3, F8, F18, F29; strong)
2. **A quiet screen says in words that it is alive.** One line at the head of the list, always in the same place, also when nothing waits: "Nothing needs you. 9 working. Read just now." It is worked out from all tasks each time, never from the last event, and the worst state wins. When the data stops, the line becomes "Not up to date. Last read 6 min ago" and the rows stay, marked old. A blank space is forbidden. The age goes in steps ("just now", "3 min ago"), never a running counter of seconds. (rests on F20, F22, F23, F25, F27; strong for saying it, weak for the number of minutes)
3. **Green only after a check. What merely runs is grey.** A working row has a grey mark, its step in words and its age. Green means "a check ran and passed". A calm colour that never turns does no better than no display, and people read it as "all is well". Two findings pull apart: the best display used green for a healthy run. It could, because its own check turned it yellow after a few errors. Where visor has no such check, grey is the honest colour. (rests on F19, F21, F36; strong)
4. **Four marks on a row, not eight. Three signal colours and grey, not six tones.** Needs you (amber), stopped (red), working (grey), done (green tick, only with a check behind it). What differs inside one of the four is a word on the line, never a new mark. Stage, project, tier and priority take no colour in the list: each colour costs wherever it stands on the screen. (rests on F3, F10, F11, F14, F18, F34; strong for "few", medium for exactly four)
5. **Amber means "your move" and nothing else, on every screen.** A colour known in advance was found more than 95% of the time among up to seven others. So the rest of the interface may have vivid colours, if none is near amber. Trouble is not searched for in advance: it gets its place (rule 1) and its word. This is how vivid colours can work on a calm screen. (rests on F3, F10, F31; medium, as each experiment had 5 people)
6. **A row holds five things, in the order they are read:** its place, the mark at the left edge (a colour, doubled by a shape), the task's name, one line that starts with the deciding words, and the age at the right edge. In under a second a person gets the place, the colour and the first words. The line is the ask itself ("Keep the sound off on the lock screen?"), what broke ("Landing stopped: one test fails") or the step in hand ("Running the tests"). Never "1 question", "new" or "updated". These words have the full ink, never the small dim style. (rests on F1, F2, F4, F12, F13; strong for the content, medium for the order)
7. **Every wait and every run shows its age, and "longer than usual" is said in words.** Right edge, one unit, all on one vertical line: "4 min", "2 h", "3 d". Past the usual time the line says so: "Tests running 14 min, often 5". After three failures in a row of the same check the row leaves Working and becomes Stopped. (rests on F19, F22, F28, F34; medium, and the number three comes from one prototype: weak)
8. **Nothing moves because an agent works.** No spinner, no pulsing dot, no row that grows: words change where they stand. One movement is allowed, once: a row that becomes theirs. When a page opens, their rows are there at once and the rest fades in over 500 ms. A tinted background is liked, but it did not make rows faster to find: use it for looks, never as the means. (rests on F9, F16, F32; medium)
9. **What leaves the row:** the steps, the history, the tier, the stage in colour, counts of parts, any button. A glance surface holds one task, one state, one next thing. The most urgent leads, the rest is a number ("and 3 more"). A press on the row opens the place where they decide. A phone notification has the most urgent ask in its own words, then how many others wait. Done leaves by itself after 15 to 30 minutes, into one line ("Done today: 6"). (rests on F7, F18, F23, F39; medium)
10. **Not verified comes first, and a tick says who checked:** "test ran, 14:02", "you looked", "the session says so". Never a column of equal green ticks. Where several tasks are compared, use one short bar each, on one left edge: solid for the points a check proved, pale for the ones only claimed, empty for the rest. Not "4/7", never rings. (rests on F5, F6, F21, F36, F38; strong on the risk, weak on the cure, which nobody tested)
11. **The calm layer is not the alarm.** Nine people in ten did not see a second window go wrong. An ask that cannot wait and a failure go through bb's notification, and also stay on the list with their age until they are dealt with. A stronger red in the sidebar is no alert. (rests on F15, F26, F28; strong)
12. **A red row opens on its one act.** What broke, then the one act proposed, as a press. A mark with no act was passed over by more than half of the people who saw it. (rests on F33, F37; medium)

## Findings

### What a row can say in under a second, and by which means

**F1. One word at the point of gaze takes the eye about a tenth of a second, and light text on a dark ground about 40% longer.**
- Source: [Dobres, Chahine, Reimer, Gould, Mehler, Coughlin, "Utilising psychophysical techniques to investigate the effects of age, typeface design, size and display polarity on glance legibility", Ergonomics 59(10)](https://pmc.ncbi.nlm.nih.gov/articles/PMC5213401/), 2016.
- Rests on: 85.3 ms dark on light, 119.4 ms light on dark, at about 79% right. Light on dark: 114.2 ms with capitals 4 mm high, 165.9 ms at 3 mm (26% more in a humanist typeface, 62% more in a square one).
- Read 2026-12-22, whole. Evidence: two lab experiments, 48 and 32 people.
- Limits: single words, mid screen, from 69 cm. Capitals of 12 px text are under 2 mm on a laptop (our arithmetic), below the sizes tested.
- For this UI: a state can be a word, but never the small dim one.

**F2. Colour is what the edge of the eye catches, words are what people get right, and a bare shape does neither.**
- Source: ["PeriphAR: Fast and Accurate Real-World Object Selection with Peripheral Augmented Reality Displays", arXiv 2603.18350](https://arxiv.org/html/2603.18350v1), 18 March 2026, preprint.
- Rests on: time spent looking at the side display: colour 3.0 s, picture 4.9 s, text 5.4 s, shape 5.8 s. Errors: text 1.06 (fewest), colour 1.31, picture 1.31, shape 1.64 (most). "shape alone may be insufficient".
- Read 2026-12-22, study 1 whole. Evidence: lab experiment, 32 people aged 18 to 65.
- Limits: simulated glasses with ten blocks in seven colours, not a list.
- For this UI: colour brings the eye to the row, the word says what it is, the shape only doubles the colour for people who cannot see it.

**F3. Trouble that nobody told you to look for is found fast only when equal things sit together.**
- Source: [Haroz, Whitney, "How Capacity Limits of Attention Influence Information Visualization Effectiveness", IEEE TVCG](https://whitneylab.berkeley.edu/PDFs/Haroz_Whitney_2012_InfoVis.pdf), 2012.
- Rests on: 64 squares in one to seven colours. A target known in advance: over 95% right, with almost no effect of the number of colours. An unknown odd one: over 90% right when equal squares were grouped, and slower and worse with each added colour when they were mixed (layout F(1,6)=109, p<.0001). "aim to reduce variety in the entire view rather than optimizing small regions".
- Read 2026-12-23, whole. Evidence: two lab experiments, 4,800 trials each.
- Limits: 5 people each, squares, no words.
- For this UI: "yours" has one colour of its own. Trouble gets a place and a name.

**F4. Showing the piece of content that matters beats showing that something changed.**
- Source: [Matthews, "Designing and Evaluating Glanceable Peripheral Displays", dissertation, UC Berkeley EECS-2007-56](https://www2.eecs.berkeley.edu/Pubs/TechRpts/2007/EECS-2007-56.pdf), chapter 4, 2007.
- Rests on: a clipped line of the real content made people finish sooner than shrunken windows (615.6 s against 649.7 s) with fewer switches (p=.002). A coloured border for "changed" did not, and made them leave their work for spam more often (p=.024). "the one bit of information was not enough". 17 of 25 preferred the two together.
- Read 2026-12-22, chapter 4. Evidence: lab experiment, 26 people.
- Limits: a desktop of 2007. The spam result lost the data of 11 people.
- For this UI: the row holds the first words of the ask or of what broke. No "new" dot.

**F5. A small bar beats a number for "how far along", by about 0.2 s.**
- Source: [Blascheck, Bezerianos, Lee, Besancon, Islam, He, Isenberg, "Studies of Part-to-Whole Glanceable Visualizations on Smartwatch Faces", IEEE PacificVis](https://tingying-he.github.io/assets/publications/papers/Blascheck_2023_Studies.pdf), 2023.
- Rests on: time to judge which of three goals were past two thirds: bar 318 ms, radial bar 397 ms, percentage as text 503 ms. "We recommend not using pure text representations for multiple proportion estimations."
- Read 2026-12-22, whole. Evidence: lab experiment, at about 69% right.
- Limits: three proportions on one watch face, always in the same place. Nothing on one number alone.
- For this UI: a bar of real steps helps only where several rows are compared.

**F6. Lengths on one baseline compare at a glance. Rings do not, past a dozen values.**
- Source: [Blascheck, Besancon, Bezerianos, Lee, Isenberg, "Glanceable Visualization: Studies of Data Comparison Performance on Smartwatches", IEEE TVCG](https://www.microsoft.com/en-us/research/wp-content/uploads/2018/08/GlanceableVis-InfoVis2018.pdf), 2018.
- Rests on: 7 values: bar 168 ms, donut 157 ms, radial bars 286 ms. 24 values: bar 360 ms, donut 162 ms, radial bars 3593 ms.
- Read 2026-12-22, whole. Evidence: two lab experiments, 18 people each, target about 91% right (real error up to 31% in the second).
- Limits: watch size, two marked targets, one simple comparison.
- For this UI: no concentric rings for a set of tasks. Ages and bars share one edge.

**F7. Most looks at a glance surface last about five seconds and lead to no press.**
- Source: [Gouveia, Pereira, Caraban, Munson, Karapanos, "You Have 5 Seconds: Designing Glanceable Feedback for Physical Activity Trackers", UbiComp/ISWC adjunct](https://digital.lib.washington.edu/researchworks/items/2f4abc80-ce1b-4ba4-a2f1-ffa85e6d5557), 2015.
- Rests on: "over 70% are defined by glances", "5-second sessions where individuals check ongoing activity levels with no further interaction". They add that new and scarce content brings people back sooner.
- Read 2026-12-23, whole (5 pages). Evidence: the 70% comes from the authors' own field study of one tracker, which was not opened. The rest is opinion.
- Limits: step counters, used by choice.
- For this UI: the first screen answers "does anything need me?" with no press and no scroll. Novelty for its own sake breeds checking.

**F8. What changes goes in one marked area and the rest stays still: this beat moving things and highlighting them.**
- Source: [Gajos, Czerwinski, Tan, Weld, "Exploring the Design Space for Adaptive Graphical User Interfaces", AVI](https://kgajos.seas.harvard.edu/papers/kgajos-avi06.pdf), 2006.
- Rests on: a separate area with the useful items was faster than no change (p=.003) and liked best. Moving items was only marginally faster (p=.073) and disoriented some. Magenta highlights were found "very distracting". The winner "only adapted a clearly designated separate adaptive area". They recall that a menu re-sorted by use made people slower (Mitchell and Shneiderman, 1989).
- Read 2026-12-23, most of it. Evidence: two lab experiments, 26 and 8 people.
- Limits: toolbars, and copies, not moves.
- For this UI: never sort by last activity.

**F9. Items that are there at once, while the rest fades in, are found faster than items on a coloured background.**
- Source: [Findlater, Moffatt, McGrenere, Dawson, "Ephemeral Adaptation: The Use of Gradual Onset to Improve Menu Selection Performance", CHI](https://www.cs.ubc.ca/labs/edapt/papers/findlater2009.pdf), 2009.
- Rests on: three likely items appeared at once, the others faded in over 500 ms. Faster than a plain menu (p=.001) and than a light purple background (p=.004). The background was no faster than the plain menu (p=.581), yet 12 of 24 liked it best (8 the fade, 4 the plain menu). With poor predictions (50% right) the fade cost nothing.
- Read 2026-12-23, nearly whole. Evidence: two lab experiments, 23 and 24 people.
- Limits: menus of 16 items. The authors say it does not suit what is always on the screen.
- For this UI: use it when a page opens, not in a list already in view.

### How many different marks a set can hold

**F10. In half a second people can tell how many kinds a screen holds only when there are few, and grouping raises that limit by about 60%.**
- Source: [Haroz, Whitney](https://whitneylab.berkeley.edu/PDFs/Haroz_Whitney_2012_InfoVis.pdf), 2012, experiment 3.
- Rests on: two screens of 500 ms each, which one had more colours? "nearly 100% for one variety", then a steep fall as colours were added. With 80% right as the limit, grouped screens held "roughly 60% higher capacity", and colour nearly twice as many kinds as movement.
- Read 2026-12-23, whole. The exact limits stand in a figure and were not read out. Evidence: lab experiment, 4,400 trials.
- Limits: 5 people, squares, no words.
- For this UI: each further colour costs, also one far from the row.

**F11. A set of seven marks is slower to read than a set of three, and from the side only plain colour is still read.**
- Source: [Matthews](https://www2.eecs.berkeley.edu/Pubs/TechRpts/2007/EECS-2007-56.pdf), chapter 5, 2007.
- Rests on: sets of 3 or 7, learned to 100%. Seven was slower (F(1,45)=89.2, p<.001). Read without turning the eyes: coloured squares 90% with 3 and 76% with 7, simple pictures 82% and 51%, detailed pictures 38% and 4%, words 5% and 0%.
- Read 2026-12-22, sections 5.6 to 5.10. Evidence: lab experiment, 49 people, about 2,800 readings.
- Limits: nothing between 3 and 7 was tested. Marks 3 cm large, 30 degrees off. Looked at directly, both sets were 93% to 98% right: seven are slower, not misread.
- For this UI: about three meanings can be caught from the side. Any further kind is a word.

**F12. People can learn what a plain colour means, and dislike having to.**
- Source: [Matthews](https://www2.eecs.berkeley.edu/Pubs/TechRpts/2007/EECS-2007-56.pdf), section 5.8.1, 2007.
- Rests on: equal speed for coloured squares and for pictures that look like their meaning, but the pictures were rated higher (p=.003), and 20 of 49 put them first against 6 for the squares. "It is hard to remember what color represents what."
- Read 2026-12-22, the section. Evidence: the experiment of F11.
- Limits: one hour, no daily use.
- For this UI: no legend. A colour always has its word beside it.

**F13. The time a better mark saves is seconds in a day.**
- Source: [Matthews](https://www2.eecs.berkeley.edu/Pubs/TechRpts/2007/EECS-2007-56.pdf), section 5.8.4, 2007.
- Rests on: over a day with 49 emails the best learned mark saved 17.3 s of reaction time over the worst, and 1.5 s of distraction: "not large enough to make a real impact on work efficiency".
- Read 2026-12-22, the section. Evidence: the author's estimate from the experiment.
- Limits: all the marks were good ones already.
- For this UI: spend the design on the words of the row (F4), not on its icons.

**F14. The standards stop at about five colours with a meaning.**
- Source: [MIL-STD-1472H, Human Engineering, US Department of Defense](https://cvgstrategy.com/wp-content/uploads/2023/04/MIL-STD-1472G.pdf) (the link says G, the document is revision H), 15 September 2020. A review of older experiments in [Matthews](https://www2.eecs.berkeley.edu/Pubs/TechRpts/2007/EECS-2007-56.pdf), 2007, page 36.
- Rests on: "not more than five colors shall be used" (5.1.1.4.5.1, controls). "a maximum of 11 nameable colors" for looking things up on a map (5.17.25.5). "No more than three size levels" (5.17.28), "two levels of brightness" (5.17.26.2), "two flash rates" (5.17.27.3). The review: "no more than 5 or 6 colors" (Carter and Cahill, 1979, not opened).
- Read 2026-12-22, the clauses. Evidence: standard, and a second-hand report.
- Limits: military displays.
- For this UI: amber, red, green and grey is four.

**F15. Colour works where the person already looks, not as a call from outside.**
- Source: [MIL-STD-1472H](https://cvgstrategy.com/wp-content/uploads/2023/04/MIL-STD-1472G.pdf), 2020. Against it: [Matthews](https://www2.eecs.berkeley.edu/Pubs/TechRpts/2007/EECS-2007-56.pdf), section 5.8.3, 2007.
- Rests on: "Color shall not be used for gaining attention outside the optimum visual field" (5.17.25.2). Against: 80% of coloured squares were read at about 30 degrees, which the author calls surprising.
- Read 2026-12-22, the clause and the section. Evidence: a standard against one experiment.
- Limits: in the experiment people were told to watch for the squares. The standard thinks of a wide console.
- For this UI: colour alone in a side pane is not an alert.

**F16. Movement is the cue hardly anybody misses, so it is kept for what is theirs.**
- Source: [Bartram, Ware, Calvert, "Moticons: detection, distraction and task", Int. J. of Human-Computer Studies 58](https://www.interruptions.net/literature/Bartram-IJHCS03.pdf), 2003.
- Rests on: changes missed: colour 5.5% near and 24% at the far side of the screen, movement under 2% in both. In a crowded display the changed colour was named wrongly almost 50% of the time near, over 60% far. "Blinking is rated as the least distracting, followed by linear, zooming and finally traveling trajectories". A slow blink was seen 89% of the time within 10 seconds.
- Read 2026-12-22, whole. Evidence: three lab experiments, 12, 12 and 14 students.
- Limits: icons of 16 pixels, tasks of minutes, no measure of harm to the main work.
- For this UI: no spinner on a running row.

**F17. A cue as strong as its worth annoys less, at no cost in speed.**
- Source: [Gluck, Bunt, McGrenere, "Matching Attentional Draw with Utility in Interruption", CHI](https://www.interruptions.net/literature/Gluck-CHI07.pdf), 2007.
- Rests on: three strengths matched to three levels of worth, against one cue for all: less annoyance (p=.034), more felt benefit (p=.037), preferred by 15 of 20, no difference in speed or load.
- Read 2026-12-22, abstract and experiment 2. Evidence: lab experiment, 20 people analysed, four left out.
- Limits: a memory game with hints.
- For this UI: three strengths, one meaning each: grey words (it runs), amber (yours), red with a word (it broke). A finished step never has the strength of an ask.

**F18. The first design of coding agents on a phone's glance surface came down to four states in one order.**
- Source: [cmux pull request 87561, "Live Activities for agents and Chief on the Lock Screen and Dynamic Island"](https://github.com/manaflow-ai/cmux/pull/87561), 21 December 2026, open.
- Rests on: "led by its most urgent agent: needs you, then failed, then working, then done." Main line: "what the agent is doing or asking, up to two lines". "While working: a thin white progress bar, and no color." Orange, red and green each come with a word. "All question options are gray, so none looks recommended."
- Read 2026-12-22, the description. Evidence: product design, its first version rejected by its owner, no study.
- Limits: not shipped.
- For this UI: F34 and F39 lead to the same short list. A row needs no fifth mark.

### When a calm screen hides trouble, and what makes calm believable

**F19. A side display whose colour never changes is no better than none, and people read it as "all is well".**
- Source: ["Sidekick: Designing Communication for Effective Multitasking with Computer Use Agents", UIST, arXiv 2607.17527](https://arxiv.org/html/2607.17527v1), 2026.
- Rests on: people did sums while an agent filled a sheet with planted errors. Errors left: plain chat 2.51, side text in a steady green box 2.32 (no real difference), side display whose colour followed the agent's health 1.31 (p<.001, p=.004). The steady one "made it seem everything was fine". Colour turned yellow past 3 errors in a row, orange past 6, red past 8, then the agent paused.
- Read 2026-12-23, nearly whole. Evidence: experiment, 30 people. The sums did not suffer.
- Limits: students, one agent, speech and thumbnails in the same package. The total score beat plain chat only as a trend (p=.079).
- For this UI: a calm mark must be able to turn.

**F20. The absence of a sign must not mean "all is well", unless the person can test the sign.**
- Source: [MIL-STD-1472H](https://cvgstrategy.com/wp-content/uploads/2023/04/MIL-STD-1472G.pdf), clause 5.2.3.1.6, 15 September 2020. Revision F says it with "shall not" ([1472F, 5.2.2.1.4](https://www.denix.osd.mil/soh/denix-files/sites/21/2016/03/02_MIL-STD-1472F-Human-Engineering.pdf)).
- Rests on: "The absence or removal of illumination of a transilluminated display should not be used for ... a. A malfunction, no-go, or out-of-tolerance condition. b. A ready or in-tolerance condition unless the status of the caution light and its associated circuitry can be tested by the user."
- Read 2026-12-22, the clause. Evidence: standard.
- Limits: written for lamps, where a dead bulb looks like a quiet one. A list whose data stopped has the same fault.
- For this UI: empty is said in words, with what it stands on.

**F21. The worst calm light shows what was ordered, not what is true.**
- Source: [Malone and others, "Human Factors Evaluation of Control Room Design and Operator Performance at Three Mile Island-2", NUREG/CR-1270](https://www.osti.gov/biblio/5603680), January 1980.
- Rests on: the relief valve's light went out when the signal to close was sent. The valve stayed open. "During the next 134 minutes of the accident, the operators continued to assume the accuracy of the PORV-closed indication". The standard it quotes: "Changes in display status shall signify changes in functional status rather than results of control actuation alone."
- Read 2026-12-22, section 2.2.1. Evidence: accident investigation.
- Limits: one accident, one plant.
- For this UI: a tick only for a check visor read back itself. What the agent says is written as "the session says".

**F22. A live surface needs a time after which it calls itself old.**
- Source: Apple, [Displaying live data with Live Activities](https://developer.apple.com/documentation/activitykit/displaying-live-data-with-live-activities) and [staleDate](https://developer.apple.com/documentation/activitykit/activitycontent/staledate), undated. Apple, [Human Interface Guidelines, Widgets](https://developer.apple.com/design/human-interface-guidelines/widgets), changed 13 October 2026.
- Rests on: "Eventually, the Live Activity becomes stale and displays text to indicate that the displayed information is outdated." "consider displaying text that describes when the data was last updated." "show content quickly without hiding stale data behind placeholder content".
- Read 2026-12-22, in part. Evidence: product documentation.
- Limits: it says how, not that people act on it.
- For this UI: past a set age "working" becomes "no sign for 6 min". The old content stays, marked old.

**F23. Three faults make a glance surface for agents lie.**
- Source: [cmux pull request 87561](https://github.com/manaflow-ai/cmux/pull/87561), review comments, 21 December 2026.
- Rests on: "If agent A still needs permission and agent B finishes, B's push sets phase to done, removes the ask, and shows Finished." "cached workspaces can still say an agent is working or waiting before its Mac reconnects". "Finished stays beyond the promised 15 minutes."
- Read 2026-12-22, description and comments. Evidence: an automated reviewer's findings on a real design, marked resolved.
- Limits: not shipped, no user study.
- For this UI: work the summary out from all tasks each time. The worst wins. What comes from a cache shows its age. Done leaves after a set time.

**F24. An agent that stays silent until the end is felt as slower and trusted less than one that says its steps.**
- Source: [Kirmayr, Stappen, Wennmacher, Huynh, André, Alt, "'What Are You Doing?': Effects of Intermediate Feedback from Agentic LLM In-Car Assistants During Multi-Step Processing", CHI](https://doi.org/10.1145/3772318.3790997), 2026.
- Rests on: planned steps and results as they come, against silence: felt speed dz=1.01, experience dz=0.54, trust dz=0.38 (p=.042), load slightly lower. People wanted much at first, then less "as systems prove reliable".
- Read 2026-12-23, abstract, introduction, results in part. Evidence: experiment, 45 people.
- Limits: a voice in a car, waits of 26 and 45 seconds, one agent.
- For this UI: a working row says its step in hand in a few words.

**F25. The founders of calm technology meant a machine you can still hear, not an empty screen.**
- Source: [Weiser and Brown, "The Coming Age of Calm Technology"](https://calmtech.com/papers/coming-age-calm-technology), 1996.
- Rests on: "But an unusual noise is noticed immediately, showing that we were attuned to the noise in the periphery". Their sign of life: "a quiet network causes only a small twitch every few seconds". "The individual, not the environment, must be in charge of moving things from center to periphery and back."
- Read 2026-12-22, whole. Evidence: opinion of two researchers, the root of the field.
- Limits: an essay, no test.
- For this UI: one quiet line is always there, so that its change can be noticed. Blank is not calm.

**F26. By definition a calm display is for what is not critical.**
- Source: [Mankoff, Dey, Hsieh, Kientz, Lederer, Ames, "Heuristic Evaluation of Ambient Displays", CHI](https://cs4760.csl.mtu.edu/resources/HE2.pdf), 2003.
- Rests on: such displays portray "non-critical information on the periphery of a user's attention". Rules: "unobtrusive and remain so unless it requires the user's attention", "The transition from one state to another should be easily perceptible". Three to five judges with these rules found 40% to 60% of the known faults.
- Read 2026-12-22, introduction, table 1, results. Evidence: method study, rules rated by seven designers.
- Limits: no rule asks whether the display says that it stopped (F20 and F22 fill this).
- For this UI: two layers, a calm list and bb's notification.

**F27. Silence neither calms people nor stops them from checking.**
- Source: [Dekker, Baumgartner, Sumter, Ohme, "Beyond the Buzz", Media Psychology 28(1)](https://pure.uva.nl/ws/files/318963945/Chapter_2.pdf), 2025. [Liao and Sundar's study, Penn State's own report](https://www.psu.edu/news/institute-computational-and-data-sciences/story/turning-phones-silent-may-increase-phone-checking), 2022.
- Rests on: 205 people, notifications off for a week by random draw: no effect on how often they checked, and more fear of missing something. 138 people: 98.2 checks a day with the phone silent, 52.9 with sound or vibration.
- Read 2026-12-22, the first in part (abstract, method), the second summary only. Evidence: a randomised trial, and a comparison without random draw.
- Limits: private phones. The two disagree on whether silence raises checking, and agree that it does not lower it.
- For this UI: the quiet list makes a promise and keeps it: "You will hear when one needs you."

**F28. A change in a second window goes unseen by nine people in ten who were not told to expect it.**
- Source: [study of unnoticed refresh-rate changes in a second window, Cognitive Research: Principles and Implications](https://pmc.ncbi.nlm.nih.gov/articles/PMC12356812), 2025.
- Rests on: a second window went visibly wrong for 30 seconds. "only 10% of the participants (four people in each group) reported observing oddities". Told to watch for it, 72% and 77% caught it by the loose count, 44% and 54% by the strict one.
- Read 2026-12-22, whole. Evidence: lab experiment, 80 students.
- Limits: the fault was a jerky movement, not a word or a colour, and the main task was tiring on purpose.
- For this UI: nothing rests on being seen when it changes. An ask or a failure stays, with how long it has waited.

**F29. A rare fault among many good rows is missed far more often than a common one.**
- Source: [Van Wert, Horowitz, Wolfe, "Even in correctable search, some types of rare targets are frequently missed", Attention, Perception and Psychophysics](https://pmc.ncbi.nlm.nih.gov/articles/PMC2701252/), 2009. The same effect in 380 people aged 20 to 80: [Psychonomic Bulletin and Review](https://pmc.ncbi.nlm.nih.gov/articles/PMC11358340/), 2024.
- Rests on: missed: 30% when 1% of the images held a target, 7% when half did. X-ray luggage: 46% at 2%, 20% at 50%. Being asked to confirm did not remove it.
- Read 2026-12-22, the first in part, the second summary only (abstract). Evidence: lab experiments.
- Limits: a search in pictures. A red row is easier to see, so the effect is smaller here.
- For this UI: nobody scans for the one stuck task. It moves to one fixed place, and the summary line counts it.

**F30. A log of every change helps a person who only watches, and burdens one who also works.**
- Source: [St. John, Smallman, Manes, "Recovery from interruptions to a dynamic monitoring task", HFES 49](https://www.interruptions.net/literature/St_John-HFES05b.pdf), 2005. Against: [Vallières, Hodgetts, Vachon, Tremblay, "Supporting dynamic change detection: using the right tool for the task", Cognitive Research](https://cognitiveresearchjournal.springeropen.com/articles/10.1186/s41235-016-0033-4), 2016.
- Rests on: 2005: a table of changes made people 57% faster than the bare screen, with no miss. 2016: with three other jobs, 14.9% of critical changes were missed with it and 13.2% without (no real difference), and the load rose. In it "critical and non-critical changes are not distinguished from each other".
- Read 2026-12-22, results and discussion. Evidence: lab experiments, 35 people, then 51 and 39 students.
- Limits: air warfare games.
- For this UI: "since you last looked" holds only what is theirs or went wrong.

**F31. Grey alone does not make a screen that shows trouble.**
- Source: [ASM Consortium, "Operator Situation Awareness and Delivering ASM-compliant High Performance HMIs: Failure Modes and Success Factors"](https://process.honeywell.com/content/dam/process/en/documents/document-lists/doc_asm-consortium/white-papers/March%2031%202015%20-%20Operator%20Situation%20Awareness%20and%20Delivering%20ASM%20compliant%20High%20Performance%20HMIs%20Failure%20Modes%20and%20Success%20Factors.pdf), 2015.
- Rests on: "this failure is a result of assuming that changing the color palette of individual displays is sufficient". What lacked was the overview above the details.
- Read 2026-12-22, the section on failure modes. Evidence: practitioners' report by the group that wrote the grey guideline.
- Limits: they also sell the method. Its numbers are in the alarms file.
- For this UI: the order (whose turn, what is wrong, how far) does the work, colour only marks it. Colours may be vivid when they are few and each has a job.

**F32. While an agent works, words that change in place are easy to ignore. Blocks that come and go are not.**
- Source: [Pu, Cai, Truong, Liu, Terry, Petridis, "Too Long to Watch, Too Short to Leave: Designing for Agent Micro-Waits", arXiv 2610.27170](https://arxiv.org/pdf/2610.27170), 19 October 2026, preprint.
- Rests on: cards that appeared and vanished were "far too visually salient and immediately grabbed users' attention", so the cards stayed and only their text changed. Then 5 of 112 suggestions were dismissed: people simply passed them by. One person missed the end of runs while watching for it, "all the time".
- Read 2026-12-23, most of it. Evidence: 12 interviews, experiment with 16 people. That one choice was not tested by itself.
- Limits: one company, waits of about 75 seconds.
- For this UI: a working row never grows, shrinks or jumps.

### An overview of many agents: what it gives and what it does not

**F33. A status board makes people notice sooner and tire less. It does not make them judge better.**
- Source: ["ParallelPilot: Supporting Coordination and Monitoring in Parallel AI Coding", arXiv 2609.33113](https://arxiv.org/html/2609.33113v1), September 2026.
- Rests on (ratings out of 7, without and with the board): noticing that an agent finished, stalled or asked, 3.63 to 6.19. Effort to keep track, 4.63 to 2.75. Tickets a minute, 0.272 to 0.445. Agents at once, 2.31 to 3.25. But control (3.94 to 4.31) and success of an intervention (3.94 to 4.13) did not change for certain.
- Read 2026-12-22, in part. Evidence: experiment, 16 developers, two blocks of 20 minutes.
- Limits: a whole package, planning included. No code review. Two to four agents, not twenty.
- For this UI: the list answers "whose turn is it". The judgement needs one press from the row to the proof.

**F34. What people miss most when agents run side by side is a question and an error, not a finish.**
- Source: [ParallelPilot](https://arxiv.org/html/2609.33113v1), section 3.5, September 2026.
- Rests on: "Requests for clarification and errors or bugs required immediate intervention, yet were also the signals participants most reliably missed". They "watched for spinners or activity cues ... to stop, and periodically discovered that an agent had been waiting for a question no one had answered". A step "that should have taken two or three minutes but continued past ten" made them look. Ten of 14 laid out every session so that one glance could reach it.
- Read 2026-12-22, the section. Evidence: interviews, 14 developers and researchers.
- Limits: self-report, one employer.
- For this UI: two marks do most of the work, "asks you" and "in trouble". "Longer than usual" earns its place, in words.

**F35. People who come back want what now stands and why, not what the agent did.**
- Source: ["PARSE", Progressive Agent-work Representation for Sensemaking, arXiv 2612.01143](https://arxiv.org/html/2612.01143v1), December 2026, preprint.
- Rests on: results and reasons, against summaries of activity: right answers 0.73 against 0.64 (p=.014), reading time about 98 s against 136 s (p=.002), no difference in felt load. "I would care more about what has been done rather than how". A gap in both: "it was sometimes difficult to tell what was finished versus what was still in progress".
- Read 2026-12-22, in part. Evidence: experiment, 34 people who use AI at work.
- Limits: office tasks, one agent at a time. One person found the richer view "too packed and busy".
- For this UI: once a result stands, the line says it ("the date now survives a reload"), not the last action ("edited 3 files").

**F36. A column of green ticks makes people surer, also when they are wrong.**
- Source: [Grunde-McLaughlin and others, "Overseeing Agents Without Constant Oversight: Challenges and Opportunities", arXiv 2602.16844](https://arxiv.org/html/2602.16844), 18 February 2026.
- Rests on: a list of requirements with a green tick, a yellow question mark or a red cross cut the time to find an error (effect -0.65), left accuracy as it was (0.18) and raised confidence most when people believed a wrong answer (0.85). "incorrectly confirmed requirements might contribute to higher confidence as they are a highly visible set of green checkmarks".
- Read 2026-12-22, abstract, sections 4.3, 5.3, 6.1. Evidence: three small studies, 12 people each.
- Limits: web tasks, and the tick came from the same kind of model that did the work.
- For this UI: what was not verified comes first, and a tick says who checked.

**F37. A warning that only warns was passed over in more than half of the sessions that showed it.**
- Source: [study of developers and AI sabotage, arXiv 2606.05647](https://arxiv.org/html/2606.05647v2), June 2026, revised 5 October 2026.
- Rests on: 83 of 88 developers missed planted malicious code. A pop-up named the danger correctly in 16 sessions, and in 9 (56%) the code still stayed. In 6 of these 9 the person looked no further. 70% wanted a monitor that "proposes a concrete fix and waits for developer approval", 9% a flag only.
- Read 2026-12-22, sections 3.3, 4.2, 4.3. Evidence: experiment, over 100 people, five hours each.
- Limits: 16 sessions is a small base, and people knew they were in a study.
- For this UI: a trouble row leads to what is wrong and the one act proposed.

**F38. One bar can show proof and promise in two shades.**
- Source: [Ye and others, "Project Progress Desk", arXiv 2611.13287](https://arxiv.org/pdf/2611.13287), version of 1 December 2026.
- Rests on: "Dark bars show progress backed by agent receipts; the light part is an agent's earlier estimate, kept with its date so that its uncertainty stays visible". A receipt counts only when its files are there and match. If a file changes later, the tool "keeps the last valid value and flags the project". 36 projects, one row each, fit a laptop screen.
- Read 2026-12-22, whole. Evidence: a tool described by its makers, used by about 30 people of one lab. No study (they say so).
- Limits: research projects of weeks, no comparison.
- For this UI: the best new idea found in this field for "proof decides".

### What widgets, watch glances and live activities leave out

**F39. The glance surfaces of phones hold one task, one state and one next thing, and they end.**
- Source: Apple, [Human Interface Guidelines, Live Activities](https://developer.apple.com/design/human-interface-guidelines/live-activities), changed 13 October 2026. Google, [Live Updates, usage criteria](https://developer.android.com/develop/ui/views/notifications/live-update), as served on 22 December 2026.
- Rests on: Apple: "Your Live Activity doesn't need to display everything." "Alert people only for essential updates that require their attention." For buttons, "prefer limiting it to a single element". After the end, "15 to 30 minutes is adequate". Several events go into "a single Live Activity". Google: "ongoing, user-initiated, and time-sensitive". Not for a package: "the user doesn't need to constantly monitor this". A chip shows its words whole under 7 characters.
- Read 2026-12-22, in part. Evidence: product documentation.
- Limits: the makers' rules, no numbers behind them.
- For this UI: a long build is like the package. It gets no live surface, only its end or its trouble.

## Popular beliefs the evidence does not support

- **"No news is good news."** A quiet lamp and a dead one look the same (F20). A steady calm colour made people drop their guard (F19).
- **"Calm means empty."** The people who coined the word meant a hum that is always there (F25).
- **"Highlight the rows that matter and people find them faster."** A tinted background was no faster than a plain list (F9), and strong highlights annoyed people (F8).
- **"Put the latest or the most used on top."** Lists that re-sort themselves made people slower and lost (F8).
- **"Colour is seen at once, however many there are."** True only for a colour one looks for. For the unexpected, each colour more costs, unless equal things stand together (F3, F10).
- **"Seven or so states are fine."** People learn seven without a fault, then read them slower and only by looking straight at them (F11).
- **"A good icon set makes a list fast."** It saves seconds in a day (F13), and a bare shape was the slowest and the most often wrong (F2).
- **"A spinner shows that it is alive."** People watched spinners and still missed that an agent had been waiting for them (F34).
- **"Silence calms."** It did not lower checking in either study (F27).
- **"A live feed of everything keeps people in control."** It adds load to a person who also has work to do (F30), and people want results, not activity (F35).
- **"Grey screens are what makes control rooms work."** The order and the overview do. Grey alone was the common way to fail (F31).

## Ideas for this UI

1. **The quiet line names the quietest task.** "9 working. Quietest: photos, 14 min." The calm can then be tested, like a lamp: a press lists each working task with its last sign of life. (F20, F23, F25)
2. **Theirs first, in time as well as in place.** When a page opens, the rows that are theirs are there at once and the rest fades in over 500 ms. No tint, no badge, nothing moves afterwards. (F9, F16)
3. **A bar of two shades for the done-when points.** Solid: a check proved it. Pale: the agent says so. Empty: nothing yet. The pale part is what a person has to look at. (F21, F36, F38)
4. **"Often 5 min".** The usual time for this kind of step, from visor's own record, beside the time it has taken. Stuck is then read, not judged. (F19, F34)
5. **The flash test, for every mockup.** Show the picture for half a second and ask "does anything need you?". Then five seconds: "what, and since when?". Then once in grey: every state must still be readable by its word. (F2, F7, F10, F12)
6. **Draw the dead feed.** One more state for every list: the data stopped six minutes ago. If it looks like a calm list, the design has failed. (F20, F22, F23)

## Found and not used

- [Oppenlaender, "StatCounter", PerDis 2026](https://arxiv.org/pdf/2602.15413), 17 February 2026: a number always in view invites "frequent micro-checks" and "second-guessing when numbers drop or stagnate". One person observing himself. What a count costs is a question for the interruption file.
- [Bartoli, Benedetto, "Driven by notifications", PLoS ONE](https://pmc.ncbi.nlm.nih.gov/articles/PMC9246170/), 30 June 2022, on badges and how often people open apps. Same reason. Its result was not checked again here.
- [Rogers, "Four Phases of Pervasive Computing"](https://discovery.ucl.ac.uk/10153147/1/Rogers_Four%20Phases%20of%20Pervasive%20Computing-Rogers-Jun22.pdf), June 2022: the best known critic of calm ("calm computing wraps us in cotton wool"). An opinion about learning and play, not about supervising work.
- [IEEE Spectrum on the Calm Tech certification](https://spectrum.ieee.org/calm-tech), date not noted: 81 points in six categories, all but the "most crucial" notifications off by default. Made for devices, no evidence given for the points.
- [Berdik in the Boston Globe](https://www.bostonglobe.com/2026/12/17/opinion/calm-technology-digital-distraction/), 17 December 2026: the history of calm technology, an opinion, nothing to draw from.
- ASM Consortium, [slides of 3 August 2005](https://process.honeywell.com/content/dam/process/en/documents/document-lists/doc_asm-consortium/presentations/August%203%202005%20-%20Improved%20Operations%20Through%20Advanced%20Operator%20Interfaces.pdf) (operators 35% to 48% faster, trouble seen before the first alarm in 48% of the cases) and [the paper on grey backgrounds of 28 February 2011](https://process.honeywell.com/content/dam/process/en/documents/document-lists/doc_asm-consortium/white-papers/February%2028%202011%20-%20Why%20Gray%20Backgrounds%20for%20DCS%20Operating%20Displays.pdf): a whole method of the group that sells it, weighed in the alarms file.
- Two studies of an avatar that draws a patient's vital signs as one figure ([PMC7105929](https://pmc.ncbi.nlm.nih.gov/articles/PMC7105929/), [PMC6668297](https://pmc.ncbi.nlm.nih.gov/articles/PMC6668297/)): abstracts only. A drawn body does not carry over to a list of tasks.
- Two papers on counting a few things at a glance ([PMC2533400](https://pmc.ncbi.nlm.nih.gov/articles/PMC2533400/) and [one from Florence](https://flore.unifi.it/retrieve/89878a5d-5744-41f5-a5ba-224b6cd52a44/Subitizing%20but%20not%20estimation%20of%20numerosity%20requires%20attentional%20resources.pdf)): visor writes the number, so nobody counts dots.
- [arXiv 2608.23642](https://arxiv.org/abs/2608.23642), August 2026, on agents that push people out of the work: abstract only, a matter for the trust file.
- The rest of the study in F32: a side chat for the wait gave more felt progress (2.0 to 5.0 of 7) and doubled the mental demand (2.5 to 5.0). A feature, not a question of glance.
- [agent-light](https://github.com/eddykwang/agent-light) and [agentnudge](https://github.com/nickViduya/agentnudge), small tools that show an agent's state: makers' pages, no evidence. Products are in the agent-tools file.
- Downloaded on 22 December and not read for this file, so no claim rests on them: [Intille, UbiComp 2002](https://dam-prod.media.mit.edu/x/files/~intille/papers-files/ubicomp02.pdf), [Stasko and others, AVI 2006](https://faculty.cc.gatech.edu/~stasko/papers/avi06.pdf), [arXiv 2602.19809 on ambient analytics](https://arxiv.org/pdf/2602.19809), [Matthews's report of 2006](https://www2.eecs.berkeley.edu/Pubs/TechRpts/2006/EECS-2006-173.html), [a chapter by Smallman and St. John, 2005](https://interruptions.net/literature/Smallman-Foundations_of_Augmented_Cognition05.pdf).
- Could not be read: ISA's article on high performance screens (the page gave no text), the CareNet home display study (the download failed).
- By search summary only: Findlater and McGrenere 2004 (27 people, menus that adapt were not faster, the direction of F8), a limit of seven colours and five shapes (the paper behind it was not identified), stable accuracy below six categories in scatterplots (not opened, the direction of F14), and two practitioners' articles on ambient interfaces and progress signs (not opened).

## What stays open

- **Nobody tested this case.** No study found shows a list of 20 agent tasks with words in it, or compares four marks with eight in such a list. The flash test (idea 5) on visor's own mockups is the nearest proof.
- **How many words of a row are read in one second** was not looked up. The rule "the deciding words come first" stands without it.
- **The exact number of colours at 80% right** (F10) stands in a figure that was not read out.
- **After how many minutes a reading is old** has no evidence. visor's own record of how often a working session gives a sign can set it. Until then: three missed readings in a row, a guess.
- **Whether "read just now" makes people check less** was not found tested. F20 and F22 are a standard and a maker's rule, not a measure.
- **Doubling a colour with a shape** (rule 6) rests on plain accessibility practice. No study on it was opened here.
- **Apple's pages on watch complications, on watchOS and on notifications** were opened on 22 December and not written up.
- **What was checked twice.** The sources of F3, F7, F8, F9, F10 and F19 were read on 23 December and say what stands here. Key numbers of F27, F29, F33, F36 and F37 were seen again in the saved extracts. All other findings were read on 22 December by the agent that began this file and were not opened again, F4, F20, F21 and F22 among them, on which rules 2, 3 and 6 lean.
