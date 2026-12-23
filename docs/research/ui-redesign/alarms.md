# Alarms, control rooms and on-call tools

Asked: what may take a person's attention, how often and in what look, and what happens to an alarm that stands, repeats or is set aside. For a developer who supervises several coding agents, often from a phone.

Read on 22 December 2026. Finished on 23 December from what was read, with no new source.

Sources: 46 cited, 5 of them by abstract only (marked). The others were opened in full text: short pages read whole, long reports and papers in the passages that carry the finding. On 23 December a script compared the 162 quoted passages of the findings with the kept text of the sources: 158 are there word for word.

## What it means for visor

"Chosen" marks a designer's number near a finding, not a finding. Names in `code` are in visor's plugin, read on 23 December.

1. **Five questions stand before the person. One "no", and it is not an ask.** (a) Is there a choice: at least two answers this person could give? (b) Does something stop or go wrong if they do nothing, and can the card say what, and by when? (c) Is it out of reach for the session, the plugin and the chief? (d) Is what they need to judge it ready, on the same card? (e) Is it asked nowhere else right now? The test belongs in code, beside `read/asks.ts#ASK_LIST`. What fails it becomes a quiet line of status, or work for the session. The standard asks the same in three: is it abnormal, does it need an act of this person to prevent a named consequence, is it the only one that says so. (rests on F1, F2, F3, F24, F27; strong)

2. **"Send Claude on" leaves the person's list.** It fails (a) and (c): the only possible answer is yes, and the plugin can give it. In `read/move.ts`, 18 places give a "needs you" move a ready message for the session: start step 4, ask for the plan, hand the failing checks to Claude. None of them takes a row in On you, a place in the count, or the asking colour. The plugin sends the session on, as it already does once (`read/move.ts#alreadySent`). If the session stops again at the same place, a true ask is born, in other words: "Claude stopped twice on step 4: the test database does not start", with "Tell it something", "Skip the step", "Close the task". Two tries is chosen. (rests on F1, F24, F31; strong for taking them out, medium for what replaces them)

3. **One ask is open, the rest are a number, and the number is the same everywhere.** One card, one queue, one order, on the sidebar, the Overview and the chief's pane. Never the same ask twice on one screen. Under the open card: "3 more". In a field study acceptance fell by 30 % with each further reminder in the same visit, and by 10 % for each five points more of repeats. (rests on F2, F16, F25, F47; strong)

4. **A row says what is wrong with which thing, then who has it, then since when.** "Cannot merge: the login check fails. Claude, 12 min." The holder is one of five: You, Claude, Chief, the outside party by its role (Checks, Reviewer), Nobody. "Nobody" is never calm: it asks. These words never stand alone on a line: Waiting, Stuck, Blocked, At risk, Needs attention. A forecast such as "at risk" shows only with its reason, and only if the record shows it was right 7 times in 10. An ask needs its age too: today `read/move.ts#Move.since` is empty for the asks of `ASK_LIST`. The card opens in the order an on-call tool uses: what is going on, what caused it, what you can do next, corrected in place. (rests on F26, F31, F36, F37, F49; strong)

5. **Calm carries a date.** "Nothing needs you" stands where the ask would stand, with the time of the last look: "all read 40 s ago". When one source is silent for longer than two of its rounds (chosen, after F50), the calm line goes and the silence is the ask: "GitHub not read for 25 min: 4 tasks may be out of date". A mark says what was read back from the world, never what was ordered: "Merge sent", then "Merged" once GitHub says so. "Not read" has a mark of its own, neither passed nor failed. (rests on F34, F35, F38, F39, F40; strong)

6. **Set aside always has a way back, and it comes back as new.** Defer offers this afternoon, tomorrow, Monday, a date. There is no "until I say so": today's defer with no date (`read/move.ts#isDeferredHold`) is what the standard's time limit exists to prevent. Give it 7 days, the most PagerDuty allows. While away, the row is in no list and no count. One mark at the foot of the sidebar, "3 set aside", exists only when it is true. On its day the task returns at its usual rank, in the look of a new ask, and says what changed: "Back today. Set aside Friday. Since then: the reviewer approved." Keep what exists: a change of phase brings it back early (`read/sidebar.ts#deferralOutgrown`). If its reason ended, it goes to Done and asks nothing. (rests on F14, F28, F32; strong)

7. **What was decided without them says what was looked at, and can be undone.** One quiet line at the thing itself: what, why, "looked in X and Y", a way back. "Found nothing" is written in those words, never as a check mark: agents that close alerts read an empty search as good news. Each standing yes shows the day it was given and how often it was used, as a mute also mutes the sign that it is wrong. Two numbers stand side by side, "31 decided for you, 1 taken back": fewer asks alone proves nothing. After an answer, one small press: "You could have decided this". (rests on F18, F29, F44, F45; strong)

8. **One colour means "yours to decide", once per row, and nothing else wears it.** Not a stage bar, a link, a count of zero, a chart or a warning. Red means broke, and nobody has it. Running, waiting and done have no signal colour in a list: done is a grey check. Each signal is a colour, a shape and a word at once. This is how the asking colour stands out on a dark ground: the people behind grey screens do not ask for grey, they ask that the alarm's colour is not spent elsewhere. Colour that says nothing about state (a project, a diagram, a diff, a picture) is free, away from those two hues. (rests on F19, F20, F21, F22, F41; strong for one colour with one meaning, weak for grey as such)

9. **Three levels, and only the top one is drawn.** The standard's spread is 80 % low, 15 % medium, 5 % high, in three levels, four at most. visor has three: Urgent, Normal, Later. Only "Urgent" shows on a row. The other two show by order alone. Aim for one in twenty. Above one in ten (chosen) the word stays and loses its colour: at the Milford Haven refinery 87 % of the alarms were high, and the one that mattered was not seen. Inside a level the order is what waits behind it and when it gets worse, then age. (rests on F5, F8, F9; strong for the shape, weak for the exact shares)

10. **A wait has a usual length, and 24 hours is the end of usual.** On the person: after 24 hours the card adds three ways out under the question: take what Claude recommends, set it aside to a date, drop it. The standard wants fewer than five alarms older than a day: at five, one line on the Overview says that the queue itself is the problem. On anything else: the row shows the usual time beside the age, "Checks, 30 h, usually 10 min". It is late at twice the usual time (chosen, after F50), and at 24 hours at the latest. Late first makes the plugin act: read again, run again. Only then it asks. Today `read/faults.ts#faultsOf` has no rule for a wait that lasts too long, so a check that has run for more than a day reads calm. (rests on F13, F31, F50; medium)

11. **Two questions choose how an ask travels: must they know now, must they act now.** Both yes: a push to the phone, about one ask in twenty. Act at the next look: a row, no push. Neither: a line in the task, no count. At most one push in ten minutes: the next ones join it, "and 2 more". A push leaves only when the card can be decided from, or after 5 minutes with "still looking", and it is withdrawn when its cause ends. The standard calls about 6 new alarms an hour acceptable and 12 the most, for a person who only watches. This person does other work, so their number is lower and comes from their own record. Tell the queue in minutes: "4 asks, about 9 minutes". (rests on F7, F8, F10, F11, F23, F24, F27, F33, F41; medium: the ten minutes is an agreement among experts, not a measured limit)

12. **New, seen, over. Only the new one moves, and no row changes place while it is looked at.** New: colour, shape, word, one short movement. Seen and not decided: same place, same colour, no movement, the word "seen". Over: gone. An arrival adds to the number at the top, and takes its place at the next visit or after the next decision. (rests on F16, F17, F28; medium)

**Where two findings pull apart**

- *Does a useless ask cost the next one?* Side by side in one sitting, yes (F47). Over the last two hours of a shift, the larger hospital study found no link (F42). So one at a time is well supported. "Fewer asks today, faster answers tomorrow" is not shown.
- *Always accepted.* It is a sign that the ask is useless (F45), and a sign that nobody reads it (F46: 97 % yes to commands, while 39 % of plans are refused). So a kind of ask that always gets a yes is offered to Automatic, never moved there in silence.
- *Status in colour.* In the one direct test people found more alarms on the quiet screen. They also answered "is it open" faster in red and green, with more errors: 13 wrong against 2, of 336 each (F19). So no status colour in a list, where one looks for trouble. Inside a task, on the one line being looked up, colour is allowed.
- *How few.* Fewer alarms was safe in a trial, none was not shown to be (F48), and a filter that closes everything has a perfect score (F44). Zero asks is a state to check, not a goal.

## Findings

Each finding names its source, the words or numbers it rests on, and its kind: evidence (experiment, field study, accident investigation), a standard or a law, product documentation, or practice and opinion. "Link" says how strong the step from the finding to this UI is.

A warning on the whole field: these people watch one plant, on a fixed console, on shift, paid to watch. A developer who supervises agents looks now and then, often on a phone. The shape of the rules carries over. The exact numbers do not, except as an order of magnitude.

### 1. The test an ask must pass to reach a person

**F1. If the person does not have to respond, it is not an alarm. This is the first rule of the standard.**
- Source: [Alarm Management and ISA-18, a journey, not a destination](https://www.exida.com/articles/ALARM-MANAGEMENT-AND-ISA-18-A-JOURNEY-NOT-A-DESTINATION.pdf),
  exida. Presented 2010, this edition 2018 to 2020. Its three authors sit on the ISA-18.2 committee, one as co-chair.
- Exact words. The definition: "An audible and/or visible means of indicating to the operator an equipment malfunction, process
  deviation, or abnormal condition requiring a response." The rule: "One of the most important principles of ISA-18.2 is that an
  alarm requires a response. This means if the operator does not need to respond, then there should not be an alarm. Following
  this cardinal rule will help eliminate many potential alarm management issues."
- Kind: standard, told by its own committee. The standard itself is sold, and was not read. Read 2026-12-22.
- For this UI: an ask must name the response it wants. "Press Send Claude on" names no decision, so it fails. A row that only
  informs is a status, in the quiet style, never in the colour that asks. Link: strong.

**F2. A candidate alarm passes three questions before it exists.**
- Source: [Setting a new standard in alarm management](https://assets.new.siemens.com/siemens/assets/api/uuid:234f1026-298f-49dc-8961-0c5223c38588/white-paper-alarm-management-2021-final.pdf), Siemens, 2021, on the step ISA-18.2 calls rationalization.
- Exact words: "Does it indicate an abnormal condition? Does it require an operator action to prevent a defined consequence? Is it
  unique, or are there other alarms that indicate the same condition?" The definition it quotes from the standard adds a word:
  "requiring a timely response".
- Kind: vendor paper that restates the standard. Read 2026-12-22.
- For this UI, the test in its own words: (a) does the work stop or go wrong without this person, (b) what happens if they do
  nothing, and by when, (c) is it already asked somewhere else on the screen. Today the same queue is drawn on three surfaces,
  so (c) fails today. Link: strong.

**F3. A status is not an alarm.**
- Source: [Better alarm handling, Chemicals Sheet 6](https://www.hse.gov.uk/pubns/chis6.pdf), UK Health and Safety Executive, March 2000.
- Exact words: "Are they all necessary, requiring operator action? (Note: process status indicators should not be designated as
  alarms.)" Its first quick fix: "eliminate/review alarms with no defined operator response, or which are not understood". It
  also asks: "Are the terms used on screen the same as the operators use?"
- Kind: a regulator's guidance, written after the 1994 Milford Haven refinery explosion. Read 2026-12-22.
- For this UI: "checks running", "pushed", "chief decided" are statuses. A word the user does not know is on the same list of
  faults as a false alarm. Link: strong.

**F4. A good alarm has six properties. The last one is that it says what to do.**
- Source: [Alarm management for human performance: are we getting better?](https://www.ciscproject.eu/wp-content/uploads/2022/06/Alarm_Management_for_human_performance__Are_we_getting_better_.pdf), Briwa, Leva and Turner, ESREL 2022, which lists the properties of EEMUA 191.
- Exact words: "Relevant. not spurious or of low operational value"; "Unique. not duplicating another alarm"; "Timely. not
  actuate too early before a response is needed; nor too late"; "Prioritized"; "Understandable. having a message that is clear
  and easily recognized"; "Guiding. Drawing attention to the most important issues and indicative of the action to be taken."
- Kind: review of standards. Read 2026-12-22.
- For this UI: "timely" cuts both ways. An ask shown while the session still works on it is too early. Link: fair.

**F5. Priority comes from two things only: how bad it gets, and how long the person has.**
- Source: exida (as F1): "Alarm priority should be set based on the severity of the consequences and the time to respond."
  HSE (as F3): "Base priorities on the potential consequences if the operator fails to respond."
- Kind: standard, and regulator's guidance. Read 2026-12-22.
- For this UI: the order of the asks is what waits behind each one and whether a revert undoes it, not its kind and not its age
  alone. Link: strong.

**F6. Reviewing what is allowed to ask cuts the load. Only watching the numbers does not.**
- Source: [Achieving effective alarm system performance](https://process.honeywell.com/content/dam/process/en/documents/document-lists/doc_asm-consortium/white-papers/February%2028%202005%20-%20Acheiving%20Effective%20Alarm%20System%20Performance%20Benchmarking.pdf), Reising and Montgomery, ASM Consortium, 2005.
- Result: 37 consoles, 90 console-months, a regression that explains about 50 % of the variance. More reviewed points went with
  fewer alarms. More frequent monitoring of the average rate went with MORE alarms: "This was a surprising result and the lack
  of a negative correlation suggests that simply having a monitoring program is not sufficient." Four sites that fixed the worst
  sources cut their average rate by about 40 %, 75 % and, over three years, to "only ~6% of the alarms it experienced before".
- Kind: field study (correlation) plus four site stories told by the sites. Read 2026-12-22.
- For this UI: a gauge of "how many asks" on the Overview changes nothing by itself. A button on the gauge that removes a source
  of asks does. Link: fair.

### 2. The rates and the spread a person can take

**F7. The standard's numbers.**
- Source: exida (as F1), table 1 of ISA-18.2, "Based upon at least 30 days of data", per operating position. Same values in
  Siemens (as F2), table 5, and in [Lead process safety metrics: alarm rationalisation](https://www.icheme.org/media/17392/lc-0151_21-lead-process-safety-metrics-alarm-rationalisation-final.pdf), IChemE Safety Centre, November 2021, table 2.

  | Measure | Very likely acceptable | The most a person can manage |
  |---|---|---|
  | New alarms in 10 minutes, on average | about 1 | about 2 |
  | New alarms in an hour, on average | about 6 | about 12 |
  | New alarms in a day | about 150 | about 300 |
  | Most in any 10 minutes | 10 or fewer | |
  | Time spent in a flood (over 10 in 10 minutes) | under 1 % | |
  | Alarms standing for over 24 hours | fewer than 5 on any day (EEMUA 191: fewer than 10) | |
  | Share of the ten most frequent alarms | under 1 % to 5 % at most | |
  | Alarms that flap on and off | zero | |

- Kind: standard. Limits: for a full-time operator at a console. IChemE itself says other settings "will need to calibrate". Read 2026-12-22.
- For this UI: the person is not on shift at a console, so their number is far lower. What carries over is that a rate per person
  exists, that it is counted per person and not per agent, and that a burst is judged apart from the average. Link: fair.

**F8. The spread: 80 % low, 15 % medium, 5 % high, in three levels, four at most.**
- Source: exida (as F1): "3 priorities: ~80% Low, ~15% Medium, ~5% High or 4 priorities: ~80% Low, ~15% Medium, ~5% High, ~<1%
  'highest'"; "ISA-18.2 recommends using no more than three or four different alarm priorities in the system". HSE (as F3): "Use
  about three priorities"; "Prioritise proportionately, eg 5% high priority, 15% medium, and 80% low."
- Kind: standard, and regulator's guidance. Read 2026-12-22.
- For this UI: Urgent must stay near one ask in twenty, or the word means nothing. If most rows carry the strong colour, the strong
  colour is off. Link: strong for the shape, weak for the exact share.

**F9. What goes wrong without the spread: at Milford Haven 87 % of the alarms were high priority, and the one that mattered was never seen.**
- Source: [The explosion and fires at the Texaco Refinery, Milford Haven, 24 July 1994](https://jesip.org.uk/uploads/media/incident_reports_and_inquiries/Texaco%20Refinery%20Explosion.pdf), UK Health and Safety Executive, 1997, paragraphs 100 to 105 and 130.
- Exact words: "87% were high priority and 13% were low priority"; so "the operators were unable to tell which alarms were critical to safety and which were not". "In the last 10.7 minutes before the explosion the two
  operators had to recognise, acknowledge and take appropriate action on 275 alarms. At times during the morning operators were doing nothing but acknowledging alarms." On the alarm that told of the danger, 25 minutes
  before: "There is no evidence that it was seen." People cleared alarms "because of their nuisance value without necessarily recognising what they meant".
- Kind: accident investigation by the regulator. Read 2026-12-22.
- For this UI: the danger is not the count alone. It is a list where every row looks equally important. Link: strong.

**F10. One alarm costs a trained operator about a minute, even in a rush.**
- Source: ASM benchmark (as F6), which reports a 2004 model built from video of operators in a simulator.
- Exact words: "an averaged probabilistic time estimate needed to respond to an alarm at approximately 49 seconds", and with a
  limit of 80 % load, "an operator requires approximately 1 minute per alarm, on average, during alarm burst conditions".
- Kind: observation plus model. Limits: known alarms, trained people, one plant type. Read 2026-12-22.
- For this UI: "a decision in a minute" is about the floor for a known alarm with a known response. A decision that needs reading
  costs more, so the number of asks is the lever, not the speed of the card. Link: fair.

**F11. The famous rate is an expert agreement, not a measured limit. The one experiment put the cliff far higher.**
- Source: [Consortium reports new findings on alarm rates](https://www.automationworld.com/products/control/news/13298586/consortium-reports-new-findings-on-alarm-rates), Automation World, 1 May 2010, an interview with the study's sponsor; and the thesis behind it, [Uhack, Louisiana State University, 2010](https://repository.lsu.edu/gradschool_theses/4148) (abstract read).
- Result: the EEMUA targets "were based generally upon consensus estimates". In the simulator, results were "almost identical
  across the four lowest alarm rates tested, ranging from one alarm in 10 minutes up to 10 alarms in 10 minutes". The thesis (39
  people) reports "a severe operator performance reduction" from 10 to 20 per 10 minutes.
- A follow-on with 25 working operators, [Buddaraju, 2011](https://repository.lsu.edu/gradschool_theses/1105) (abstract read), found response time significantly worse from 25 to 30 per 10 minutes.
- Kind: experiments, the first on students. Limits: sessions of an hour or so, alarms as the only job. Read 2026-12-22.
- For this UI: do not print "one per ten minutes" as a scientific limit. Use it as a design budget. Link: strong as a caution.

**F12. The standards are widely known and widely missed.**
- Source: ASM benchmark (as F6): about a third of 37 consoles met the average target, and "Only 2 of the 37 consoles came close"
  to the limit after an upset. ESREL 2022 (as F4): an offshore platform logged more than 15 thousand alarms a day over two
  months, with the highest priority the most frequent one.
- Kind: field data. Read 2026-12-22.
- For this UI: a limit written in a document holds nobody. The cap on pushes and on Urgent is in the code. Link: fair.

### 3. Stale, repeating and set-aside alarms

**F13. An alarm that stands for more than a day is a fault of the system. The target is fewer than five of them.**
- Source: IChemE (as F7): a stale alarm "remains annunciated for an extended period of time (eg 24 hours)"; target under 5 (ISA),
  under 10 (EEMUA). Siemens (as F2) gives the causes: "Corrective action is ineffective, equipment is broken or out of service,
  alarm limit is dependent on operating state." exida: "with action plans to address".
- ASM benchmark (as F6): more standing alarms went with a higher alarm rate (regression).
- Kind: standard, plus a field correlation. Read 2026-12-22.
- For this UI: after a day, an ask that still waits is a different thing. Either the default can be taken, or it belongs in
  Deferred with a date, or the ask was wrong. The screen shows its age and offers those three ways out. Link: fair.

**F14. Set aside means: with a time limit, on a list that is always reachable, and it comes back by itself.**
- Source: IChemE (as F7): a shelved alarm "Temporarily suppresses an alarm, initiated by the operator, with engineering controls
  (eg time-limited) that unsuppressed the alarm." exida (as F1): "Alarms that are shelved will reappear after a preset time period
  so that they are not forgotten." Siemens (as F2): "When shelved, an alarm should be removed from the active list"; "Systems that
  support shelving must provide a display listing all shelved alarms"; its own product shows them "via an icon that becomes active
  only when such alarms exist" and asks for a reason.
- Kind: standard, plus product documentation. Read 2026-12-22.
- For this UI: Defer always takes a date or an event, the row leaves the list whole, and one small mark appears only when something is
  set aside. Link: strong.

**F15. A few sources make most of the noise, and fixing those is the best first act.**
- Source: Siemens (as F2): "It is not uncommon for the majority of alarms (up to 80%) to originate from a small number of tags
  (10-20)." ASM benchmark (as F6): "we would strongly recommend addressing alarm worst actors on a regular basis as the best action
  a site with limited resources could take". The same paper names the usual culprits: "status alarms (alarms indicating a
  non-critical status changes) and duplicate alarms".
- Kind: field experience of a consortium. Read 2026-12-22.
- For this UI: the Overview says which kind of ask took the most of the person's week, and offers the one change that stops it.
  Link: fair.

**F16. Many alarms from one cause are one thing. Group them by where they come from, and keep the time order inside the group.**
- Source: [Plant assesses alarm displays](https://www.chemicalprocessing.com/articles/2014/plant-assesses-alarm-displays/), Bullemer and Reising, Chemical Processing, 6 March 2014. 45 working operators of four plants, floods of 32 to 316 alarms.
- Result: people who first picked the area and then read only its alarms understood more, on every display tested. "The time-based
  overview visualization coupled with an effective alarm response strategy produced the best alarm awareness." The plain time list
  failed for a physical reason: "alarms will move down the list as the operator actually is trying to read it".
- The part that matters most: some operators who skipped the grouping "had the mistaken perception they were performing better
  because they were aware of fewer alarms, i.e., they weren't aware of what they weren't responding to".
- Also: with alarms grouped by priority, students did "about 40 percent better" at 20 alarms per 10 minutes (as F11). With 25
  working operators the same comparison was not statistically significant (Buddaraju, as F11).
- Kind: experiment, told by its authors in a trade journal; the journal paper is Laberge and others, 2014, not opened in full. Read 2026-12-22.
- For this UI: one row for each task, never one row for each event of a task. A row never moves while the person looks at the list.
  Link: strong.

**F17. An alarm has a life of its own on the screen: new, seen, over.**
- Source: Siemens (as F2), table 3, the states ISA-18.2 recommends: a new alarm gets sound, colour, symbol and blinking; a seen one
  keeps colour and symbol, with no sound and no blinking; a normal state gets none of the four.
- Kind: standard, restated. Read 2026-12-22.
- For this UI: "seen, not decided" is a real state and must look different from "new". Four steps of strength exist, and only the
  first may move. Link: fair.

**F18. What people silence stays silenced. In nine years, exclusions were added 5.4 times for each one taken back.**
- Source: [The exclusion ratchet](https://arxiv.org/abs/2608.31062), Dhananjeyan and Kumaran, arXiv preprint, 31 August 2026. 8,234 changes of a public set of security detection
  rules over nine years.
- Result: exclusions "were added 1,642 times and withdrawn 304"; "86.7 per cent of exclusions remain in force three years on", and whether the rule was the
  only one that covered a danger made no difference (p = 0.49). "Narrowing accumulates, is rarely revisited, and is not triaged by consequence." The reason they give: "An exclusion stops the rule firing on the pattern it excludes, and therefore removes the signal that would have prompted its own reconsideration." Of those withdrawn, 52 % went within six months and 76 % within a year.
- Kind: study of a public repository. A preprint, not peer-reviewed. Rules for machines, not a person's settings. Read 2026-12-22.
- For this UI: each standing yes, each mute and each "the chief may decide this" only ever widens unless something brings it back. Each carries the date it was
  given and how often it was used, and one that did harm or was never used comes up for a look. Link: fair.

### 4. Grey until abnormal: the evidence and its limits

**F19. The best direct test: people found more alarms on the quiet screen. They were not faster, and the authors do not call it proof.**
- Source: [Evaluation of color in digital nuclear power plant control room displays](https://www.osti.gov/pages/biblio/2527247-evaluation-color-digital-nuclear-power-plant-control-room-displays), Le Blanc and others, Idaho National Laboratory, Applied Ergonomics, May 2025. 12 working operators.
- Result: more alarms detected with the dull components (Fisher's exact 1.60, 95 % CI 1.05 to 2.44, p = .026), no difference in the
  time to detect. For the simple question "is this valve open", red and green were faster (p = .014) and less accurate: 13 wrong of
  336 against 2 wrong of 336 (p = .007). For harder questions, no difference.
- The cause they name: "The red color used to indicate component status was the same as the red used to indicate alarms; therefore, it
  makes sense that on displays with colored components, the alarm state was not as easily detected."
- Their own conclusion: "The results did not provide strong evidence for or against using a particular color scheme."
- Kind: experiment. Limits: 12 people, still pictures, low power, a red and green habit of one industry. Read 2026-12-22.
- For this UI: the damage is done by the asking colour used for something that does not ask. So the user's colour appears only on what
  is theirs. Muted colours for other things did no harm in this test. Link: strong.

**F20. The people who recommend grey do not recommend a grey screen.**
- Source: [Why gray backgrounds for DCS operating displays?](https://process.honeywell.com/content/dam/process/en/documents/document-lists/doc_asm-consortium/white-papers/February%2028%202011%20-%20Why%20Gray%20Backgrounds%20for%20DCS%20Operating%20Displays.pdf), Bullemer, Reising and Laberge, ASM Consortium, February 2011.
- Exact words: "the ASM Consortium does NOT recommend only using grayscale in display design but to use an effective color scheme to
  establish the relative importance of information". The light grey background answers glare and sleepiness in a bright control room on
  12-hour shifts, not detection. "if red means critical alarm state then it should not also mean a pump is off".
- Also [The high performance HMI](https://www.isa.org/web/acom/article/the-high-performance-hmi), Hollifield, ISA, 12 December 2012: "HPHMI is not either eliminating color or just converting graphics to grayscale."
- Kind: guidance from practitioners who also research it. Read 2026-12-22.
- For this UI: a dark theme with strong colours does not break the rule. Saturated colour is a budget: spent on the few things that
  ask, it pops because the rest is quiet. Link: strong.

**F21. Never colour alone.**
- Source: Hollifield 2012 (as F20): "color alone is not used as the sole discriminator of an important status condition"; "Alarm
  conditions should be shown by a redundantly coded (shape, color, text) element"; "Alarm colors are not used for non-alarm purposes."
  Siemens (as F2): 8 to 12 % of men are colour-blind.
- Kind: practitioner guidance, in line with the standard. Read 2026-12-22.
- For this UI: the ask has a colour, a shape and a word, at once. Link: strong.

**F22. The numbers everyone quotes for grey screens do not measure grey.**
- Source: [A brief history of the HMI](https://docs.synnaxlabs.com/blog/history-of-the-hmi), Bonilla, Synnax, 14 December 2026: "Several studies changed multiple
  variables at once, so 'grayness' wasn't properly isolated as a factor." The figure of 41 % less time comes from a full redesign
  of the screens (Errington and others, 2005, 21 operators; named in the abstract of Buddaraju, as F11).
- Kind: practitioner's history with 52 cited sources. The 2005 paper itself was not opened. Read 2026-12-22.
- For this UI: quote F19, never "five times better detection". Link: strong as a caution.

### 5. How on-call tools say what is wrong, since when, and who has it

**F23. The limit of a shift is worked out from how long one incident takes, and it is two. The normal day is zero.**
- Source: [Being on-call](https://sre.google/sre-book/being-on-call/), Google, Site Reliability Engineering, chapter 11, 2016; and [On-call](https://sre.google/workbook/on-call/), The Site Reliability Workbook, chapter 8, 2018.
- Exact words: dealing with one incident to its end "takes 6 hours. It follows that the maximum number of incidents per day is 2 per
  12-hour on-call shift. In order to stay within this upper bound, the distribution of paging events should be very flat over time,
  with a likely median value of 0". And the example of a team over budget: two were budgeted, five arrived, "High-quality incident
  follow-up was rare".
- Kind: practice of one company, written by its engineers. Read 2026-12-22.
- For this UI: do not copy "two". Copy the sum: minutes the person gives in a day, divided by the minutes one decision takes. visor
  knows how long decisions took, so it can work the number out for this person. Link: fair.

**F24. A page is for something the system cannot do itself, now. The rest is a ticket for working hours.**
- Source: Google workbook (as F23): "All alerts should be immediately actionable. There should be an action we expect a human to take
  immediately after they receive the page that the system is unable to take itself." And "it's generally better for a computer to fix
  a problem than requiring a human to fix it". Google book (as F23): "Low-priority alerts that bother the on-call engineer every hour
  (or more frequently) disrupt productivity, and the fatigue such alerts induce can also cause serious alerts to be treated with less
  attention than necessary."
- Kind: practice. Read 2026-12-22.
- For this UI: the same rule as F1, with one more test: could the session or the chief do this act? If yes, it is not an ask. Link: strong.

**F25. One problem, one alert.**
- Source: Google book (as F23): "Noisy alerts that systematically generate more than one alert per incident should be tweaked to
  approach a 1:1 alert/incident ratio."
- Kind: practice. Same direction as F16. Read 2026-12-22.
- For this UI: one task that waits is one row and one count, on every surface. Today three surfaces count the same queue three ways.
  Link: strong.

**F26. One message for each problem, corrected in place, under three plain questions.**
- Source: [Incident channel experience](https://docs.incident.io/investigations/incident-channel-experience.md), incident.io documentation, undated (downloaded 22 December 2026).
- Exact words: "it posts a single summary message to the channel and keeps it up to date in place", under the headers "What's going on?",
  "What caused it?", "What can I do next?"; "so the channel always shows current thinking, never a stale first guess". The detail goes in a
  thread: "You don't need to read these to follow along". A louder message comes only "when there's a genuine shift worth your attention",
  and they call it "deliberately quiet".
- Kind: product documentation. It says how the product works, not that it works well. Read 2026-12-22.
- For this UI: the ask card has the same three lines, in that order, and it is rewritten in place, never added to. Link: fair.

**F27. Hold the page until there is something to decide from, with a time limit. If the trouble goes away, page nobody.**
- Source: [Wait for investigation](https://docs.incident.io/on-call/wait-for-investigation.md), incident.io documentation, undated (downloaded 22 December 2026).
- Exact words: the step "pauses an escalation while our AI investigation runs"; "We recommend 3-5 minutes, which is how long investigations
  usually take to reach first hypothesis"; "The escalation continues anyway once the timer elapses"; and if the alert resolves while waiting,
  "The escalation stops entirely [...] Nobody gets paged."
- Kind: product documentation. Read 2026-12-22.
- For this UI: an ask reaches the phone only once its evidence and its recommendation are ready, or after a fixed limit with "evidence still
  coming". An ask whose cause went away disappears with no word. Link: strong.

**F28. "I saw it" and "not now" are two different answers.**
- Source: [Snoozing escalations](https://docs.incident.io/on-call/snoozing-escalations.md) and [Repeating acknowledged escalations](https://docs.incident.io/on-call/repeating-acknowledged-escalations.md), incident.io documentation, undated (downloaded 22 December 2026).
- Exact words: acknowledging "stops the current page"; snoozing "gives you a defined window before the escalation resumes and notifies you
  again", asks for "a justification", and records "who snoozed it and for how long". A snoozed item "still appear[s] in your active
  escalation lists. They haven't been resolved, they're just paused". If the trouble ends meanwhile, "no page is sent when the snooze expires".
  Seen but still broken: the page repeats after a set interval, from 5 minutes to 4 days, "for teams who want to ensure a firing alert doesn't
  go unaddressed, if it was initially acknowledged but never fixed".
- Kind: product documentation. Read 2026-12-22.
- For this UI: opening a card is not deciding it, so the row keeps its place and says "seen". Deferring takes a time. An item whose reason ended
  leaves by itself. Link: strong.

**F29. One press says "this was not worth asking me", and the tool uses it.**
- Source: [Mark alerts as noise](https://docs.incident.io/alerts/mark-as-noise.md), incident.io documentation, undated (downloaded 22 December 2026).
- Exact words: "When an alert pages you for nothing, mark it as noise. It takes one click"; the message then "shows who marked it"; "An alert that
  keeps getting marked is a good candidate for tuning, rerouting or removing"; later investigations "see when an alert has been marked as noise
  before".
- Kind: product documentation. Read 2026-12-22.
- For this UI: the missing half of "the setup learns": on each ask, one quiet press "You could have decided this". Link: strong.

**F30. Say how sure you are by what the proof is, in five steps, and say what could not be confirmed.**
- Source: [How investigations work](https://docs.incident.io/investigations/how-investigations-work.md) and [Trust and safety](https://docs.incident.io/investigations/trust-and-safety.md), incident.io documentation, undated (downloaded 22 December 2026).
- Exact words, the five steps: "Speculation", "Pattern match", "Supported by context", "Validated by system state", "Validated, alternatives ruled
  out". "When it can't find that proof, it says so: it lowers its confidence and is explicit about what it couldn't confirm, rather than dressing a
  guess up as a conclusion." "an over-confident agent is worse than none".
- Kind: product documentation. Read 2026-12-22.
- For this UI: the strength of a proof is a named kind (read in the code, a test passed, seen running, seen running and tried to break), never a
  percentage. Link: strong.

**F31. Somebody always has it. Taking it stops the noise, and a take that goes stale is undone.**
- Source: [Incidents](https://support.pagerduty.com/docs/incidents), PagerDuty documentation, undated (downloaded 22 December 2026).
- Exact words: "Unlike an alert or a suppressed event, an incident must be assigned to a user." "The user who acknowledges an incident claims
  ownership of the issue and halts the escalation process." "If the acknowledgement timeout is reached, the incident returns to the triggered
  status." The three states are Triggered, Acknowledged, Resolved. A page has a Timeline "showing timestamps of each incident status along with all
  other actions taken".
- Kind: product documentation. Read 2026-12-22.
- For this UI: each task shows one holder: you, the session, the chief, or an outside party (checks, a colleague). When the holder goes quiet for longer
  than it should, the task comes back by itself. Link: strong.

**F32. Set aside in the shipped tools: one hour to one week, "tomorrow" is a choice, and it returns louder than it left.**
- Source: [Edit incidents](https://support.pagerduty.com/docs/edit-incidents), PagerDuty documentation, undated (downloaded 22 December 2026).
- Exact words: "1 hour, 4 hours, 8 hours, 24 hours, or Other. If you choose Other, the maximum length is 168 hours (one week)"; "snooze until a time
  tomorrow"; "If you do not resolve the incident before the snooze timer expires, the incident returns to a triggered state and notifies you again".
- Kind: product documentation. Read 2026-12-22.
- For this UI: four choices are enough (this afternoon, tomorrow, Monday, a date), and there is no "for ever". Link: fair.

**F33. A blip that clears itself never reaches a person, and it stays visible for whoever looks.**
- Source: [Auto-pause incident notifications](https://support.pagerduty.com/main/docs/auto-pause-incident-notifications), PagerDuty documentation, undated (downloaded 22 December 2026).
- Exact words: it "detects alerts that typically auto-resolve within a short time period and temporarily pauses incident notifications"; the pause is
  "2, 3, 5, 10, or 15 minutes"; meanwhile they "are viewable in the Alerts Table with a Suspended status".
- Kind: product documentation. Read 2026-12-22.
- For this UI: a red check that a rerun may fix is shown on the task, and asks nobody until the rerun has failed too. Link: fair.

**F34. "No answer" is a state of its own. It is not good news and it is not bad news.**
- Source: [No Data and Error states](https://grafana.com/docs/grafana/latest/alerting/fundamentals/alert-rule-evaluation/nodata-and-error-states/), Grafana documentation, undated (downloaded 22 December 2026).
- Exact words: "The No Data state occurs when the alert rule query runs successfully but returns no data points at all", and "The Error state is triggered
  when the alert rule fails to evaluate its query". By default each one raises its own alert. Keeping the last state is offered with a warning: "in
  situations where strict monitoring is critical, relying solely on the 'Keep Last State' option may not be appropriate". When a state changes for a
  reason that is not the thing itself, the tool writes the reason beside it (Paused, MissingSeries, RuleDeleted).
- Kind: product documentation. Read 2026-12-22.
- For this UI: "checks could not be read" is never drawn as passed, and never as failed. A figure that could not be refreshed shows its age. Link: strong.

**F35. Watch the watcher. One alarm is always on, and its silence is the alarm.**
- Source: [Watchdog](https://runbooks.prometheus-operator.dev/runbooks/general/watchdog/), kube-prometheus runbooks, undated (downloaded 22 December 2026): "This is an alert meant to ensure that the entire alerting
  pipeline is functional. This alert is always firing". Also [Alerting](https://prometheus.io/docs/practices/alerting/), Prometheus documentation, undated: "It is important to have confidence that monitoring is
  working", and [Heartbeat monitoring](https://docs.incident.io/alerts/heartbeat-monitoring.md), incident.io documentation, undated: "If pings stop arriving within the expected window, an alert is fired to detect silent failures."
- Kind: product documentation. Read 2026-12-22.
- For this UI: the same idea as F38, built. The plugin and the chief each leave a beat, and a missed beat turns the calm line into an ask. Link: strong.

**F36. Alert on what the person feels, not on every cause behind it.**
- Source: Prometheus documentation (as F35): "Aim to have as few alerts as possible, by alerting on symptoms that are associated with end-user pain rather than
  trying to catch every possible way that pain could be caused"; "avoid having pages where there is nothing to do".
- Kind: practice, after an essay by a Google engineer. Read 2026-12-22.
- For this UI: the ask says "this pull request cannot merge", not "3 checks red, 1 rebase, 2 comments". The causes sit under it. Link: fair.

**F37. The first fault engineers name is a vague title.**
- Source: [Characterizing and mitigating anti-patterns of alerts in industrial cloud systems](https://arxiv.org/abs/2204.09670), Yang and others, April 2022 (DSN 2022). Over 4 million alerts of one cloud company in two years, 2,010 alert
  rules, a survey of 18 on-call engineers.
- Result: six faults. Four in one alert: unclear name or description, misleading severity, an outdated rule, an alert that comes and goes. Two in many: repeating, and cascading from one cause.
  "All OCEs agree with the impact of unclear name or description, and 61.1% of them think the impact is high." Bad titles "describe the system state in a very general way with vague words, e.g., [...]
  'Instance x is abnormal' [...] 'Computing cluster has risks'". 88.9 % agree that a wrong severity hurts. In one storm of 2,751 alerts, one alert of the lowest level made "around 30%" of each hour.
- Kind: field study with a small survey, one company. Read 2026-12-22.
- For this UI: "At risk", "Stuck", "Needs attention" and "Waiting" are vague titles. A row says the thing and the reason: "Cannot merge: a check on the login page fails". Link: strong.

### 6. When the calm screen lies

**F38. A lamp that lights only on trouble can be broken for months, and nobody knows. An engineer wrote this in 1904.**
- Source: Bonilla 2026 (as F22), quoting Leonard Andrews, Electricity Control, 1904: "on the very rare occasions when the failure of
  a generator should cause it to act, it may be out of working order". His answer was a second lamp: "So long as the generators are
  all working properly, the green lamp only should be incandesced."
- Kind: practitioner's reasoning, old, seen through a modern history. Read 2026-12-22.
- For this UI: a calm screen needs one small thing that proves the watch is alive, with its time. Link: strong.

**F39. The 2003 blackout: the alarm system died, nobody knew, and the quiet was read as good news for over an hour.**
- Source: [Final report on the August 14, 2003 blackout](https://www.energy.gov/sites/default/files/oeprod/DocumentsandMedia/BlackoutFinal-Web.pdf), U.S.-Canada Power System Outage Task Force, April 2004, pages 51 to 53.
- Exact words: "they were in further jeopardy because they did not know that they were operating without alarms, so that they did not realize that system
  conditions were changing"; they were "without awareness that they were running the system without these alarms and should no longer assume that not
  getting alarms meant that system conditions were still safe and unchanging". The computer staff knew: "for over an hour no one in FE's control room
  grasped that their computer systems were not operating properly, even though FE's Information Technology support staff knew". The fix named in the report:
  "it can also be set up to alarm them if the alarm system itself fails to perform properly. FE's EMS did not have such a notification system."
- Kind: accident investigation by two governments. The software fault was one cause among several. Read 2026-12-22.
- For this UI: "Nothing needs you" is true only if the last look is recent. The line says when it last looked at everything, and if that is too old the line
  itself becomes the ask. A part that is broken (GitHub cannot be read, a session crashed) shows in the same place as an ask. Link: strong.

**F40. Three Mile Island: the light showed what was ordered, not what happened, and people believed it for over two hours.**
- Source: [The need for change: the legacy of TMI](https://archive.org/stream/needforchangeleg00unitrich/needforchangeleg00unitrich_djvu.txt), President's Commission on the Accident at Three Mile Island (Kemeny), October 1979, findings A.3, A.8, G.5.
- Exact words: "The PORV indicator light in the control room showed only that the signal had been sent to close the PORV rather than the fact that the PORV remained open. The operators, relying on the indicator light and
  believing that the PORV had closed, did not heed other indications". And on the standing noise, a shift supervisor testified that "there had never been less than 52 alarms lit in the control room"; "Over 100 alarms went off in the early stages of the accident
  with no way of suppressing the unimportant ones and identifying the important ones"; the alarm printer ran more than two hours behind.
- Kind: accident investigation by a national commission. Read 2026-12-22.
- For this UI, the clearest rule in this whole file: a mark says what is true in the world, never what was asked for. "Merged" is read from GitHub after the merge, not from the press. "Sent" is not "Asked to send". While the result is
  not back, the row says "sent, not confirmed" with its time. Link: strong.

**F41. Flying has three levels, set by two questions: must they know now, and must they act now. And a silenced alert must show that it is silenced.**
- Source: [14 CFR 25.1322, flightcrew alerting](https://www.law.cornell.edu/cfr/text/14/25.1322), United States federal rule for large aircraft, text undated on the page (downloaded 22 December 2026).
- Exact words: warning, "immediate flightcrew awareness and immediate flightcrew response"; caution, "immediate flightcrew awareness and subsequent flightcrew response"; advisory, "flightcrew awareness and may require subsequent
  flightcrew response". Alerts must "Be removed when the alerting condition no longer exists". Red is for warnings, amber for cautions, "Any color except red or green for advisory". The means to silence must not be such "that it could
  be operated inadvertently or by habitual reflexive action", and "When an alert is suppressed, there must be a clear and unmistakable annunciation to the flightcrew that the alert has been suppressed."
- Kind: law, on the base of human factors work. Read 2026-12-22.
- For this UI: the two questions sort every ask. Know now and act now: a push to the phone (rare). Know, act when you next look: a row that asks. Know if you care: a note. Link: strong.

### 7. False alarms and trust

**F42. In hospitals almost no alarm needs an act, and the small study and the large study disagree on what that does.**
- Source: [Bonafide and others, 2015](https://pmc.ncbi.nlm.nih.gov/articles/PMC4456276/), Journal of Hospital Medicine: 36 nurses, 5,070 alarms, 87.1 % (intensive care) and 99.0 %
  (ward) needed no act, and response time rose with the number of such alarms in the last two hours (7.7, 11.5, 15.6 minutes on the
  ward).
- Source: [Bonafide and others, 2017](https://pmc.ncbi.nlm.nih.gov/articles/PMC5459660/), JAMA Pediatrics: 38 nurses, 100 children, 11,745 alarms, 0.5 % needed an act. "The number of
  nonactionable alarms to which the nurse was exposed in the preceding 120 minutes was not associated with response time." The authors
  say the first result "could have occurred by chance".
- What did matter in 2017: an earlier alarm of the same patient that proved real (5.5 against 10.7 minutes), one patient against
  several (3.5 against 10.6), and each hour on shift (15 % slower per hour).
- Kind: field studies on video, one hospital. Read 2026-12-22.
- For this UI: people answer by what this source was worth before, so an ask that turned out useless costs the next ones. The proof is
  not a count of false asks today, it is a habit over months. Link: fair.

**F43. Fewer false alarms is not a straight line to better decisions. Saying how sure it is helps more.**
- Source: [The cry wolf effect and weather-related decision making](https://www.stat.berkeley.edu/~aldous/157/Papers/leclerk.pdf), LeClerc and Joslyn, Risk Analysis, 2015. 388 students, 60 decisions each.
- Exact words: "very high and very low false alarm rates led to inferior decision making, but that lowering the false alarm rate
  slightly did not significantly affect compliance or decision quality. However, adding a probabilistic uncertainty estimate in the
  forecasts improved both compliance and decision quality."
- Kind: experiment on students, invented stakes. Read 2026-12-22.
- For this UI: an ask that says how sure the session is beats a small cut in the number of asks. Link: fair.

**F44. When agents close alerts in a person's place, they miss a lot, and the reason is that they read "I found nothing" as "nothing is wrong".**
- Source: [From investigation failures to reliable SOC agents](https://arxiv.org/abs/2610.10608), Tsegai, Kantchelian, Yao and Gao, arXiv preprint, 7 October 2026. 1,247 security alerts, five usual ways to
  build an agent.
- Result: "every approach missed at least 40.4% of attack-related alerts". "Four of the five approaches dismiss at least 88% of attack alerts when no query retrieves a record." An agent that
  reviewed its own work in the same context "breaks 79 correct decisions while repairing 16". Closing an alert got no more checking than raising one. With a separate challenger, a separate
  judge, and more proof asked to close than to raise, the misses fell to 3.1 % while 18.4 % of alerts went to people.
- And a warning on the figure everybody wants to lower: "A system that dismissed every alert would report zero Investigation Load while missing every attack."
- Kind: benchmark experiment. A preprint. Replayed data, not live work. Read 2026-12-22.
- For this UI, on the chief that decides in the person's place: (a) not asking needs more proof than asking, and the note on a decision taken for the person says what was looked at; (b) "found nothing" is
  written as "nothing found, looked in X and Y", never as a pass; (c) fewer asks is no success by itself, so the count of asks avoided stands beside the count the person took back. Link: strong.

**F45. An ask that always gets a yes is a nuisance alarm with a button.**
- Source: [Let the agent do it?](https://arxiv.org/abs/2610.06047), Salerno, Gao, Gay, Serebrenik and Leitner, arXiv preprint, 5 October 2026. 18 interviews, then a survey of 115 people who build software with agents.
- Result: 47.7 % say they read permission requests with care, 33.6 % skim them, 20.6 % approve by default, 33.6 % became less careful with time ("this number is likely an underestimation"). 76.6 % say they check a write, a delete or a raise of rights with more care, and 63.6 % an unexpected request. It quotes a maker's figure that
  users approve 93 % of the prompts. "Repeated approvals may reflect fatigue and delivery pressure, not preference." The authors ask tools to show "whether an action can be rolled back".
- Kind: interviews and self-report. A preprint. Read 2026-12-22.
- For this UI: two consequences that pull apart. A kind of ask that is always accepted is a candidate to stop asking. But "always accepted" is not proof that the person agrees, so the change is offered, never made in silence, and
  it needs a second sign (the outcome held, nothing was taken back). Link: strong.

**F46. People judge a plan and wave a command through. The level of the ask decides whether it gets a judgment at all.**
- Source: [Auto mode is now the default in Claude Code](https://claude.com/resources/articles/auto-mode-default-in-claude-code), Anthropic, 7 August 2026, updated 22 October 2026.
- Exact words: "users approve 97% of permission prompts"; "when Claude presents a plan for approval, users reject 39% of them. But for individual permissions requests, the rejection rate is only 3%." In a test, "The testers
  caught the dangerous command just 13.6% of the time (143 of 1,053)", and "they blocked about 17% of dangerous commands early in a session, dropping to about 5% after 50 or more prior prompts".
- Kind: the maker's own usage data, and an experiment with 1,053 paid testers. Limits: the maker sells the automatic mode that these numbers favour, and the testers did not work on their own code. Read 2026-12-22.
- For this UI: few asks, at the level of intent, plan and result. An ask about one command shows what it reaches and whether it can be undone, as it will be read by a person who says yes by habit. Link: strong.

**F47. Repeats do the damage, more than the amount of work.**
- Source: [Effects of workload, work complexity, and repeated alerts on alert fatigue](https://pmc.ncbi.nlm.nih.gov/articles/PMC5387195/), Ancker and others, BMC Medical Informatics and Decision Making, 2017. 112 clinicians, 1.27 million
  reminders, 2010 to 2013.
- Exact words: "Likelihood of reminder acceptance dropped by 30% for each additional reminder received per encounter, and by 10% for each five percentage point increase in proportion of repeated reminders." "There was no
  evidence of an effect of workload per se, or of desensitization over time for a newly deployed alert."
- Kind: field study (correlation) on records. Read 2026-12-22.
- For this UI: asks side by side in one sitting hurt each other, and the same ask shown twice hurts most. One ask at a time, and never the same one in two places. Link: strong.

**F48. Cutting alarms by a lot was safe in a trial. Removing them all was not shown to be safe.**
- Source: [Investigating the effectiveness of mobilisation alarms to prevent hospital falls using disinvestment](https://pmc.ncbi.nlm.nih.gov/articles/PMC12825039/), Pu and others, International Journal of Nursing Studies, 2026 (abstract read). 18 wards,
  157,037 bed days, wards drawn by lot.
- Result: with fewer alarms, falls were no worse within the limit set before the trial. With none, that was not shown (up to 3.68 more falls per 1,000 bed days could not be ruled out). No condition was better than another.
- Kind: randomised trial. Another field, another harm. Read 2026-12-22.
- For this UI: the aim is few asks, not zero. "Zero asks" is a state to check, not a score to win. Link: fair.

**F49. Below about 70 % right, a helper that warns is worse than none.**
- Source: [The benefits of imperfect diagnostic automation](https://doi.org/10.1080/14639220500370105), Wickens and Dixon, Theoretical Issues in Ergonomics Science, 2007 (abstract read). 20 studies, 35 data points.
- Exact words: "a reliability of 0.70 was the 'crossover point' below which unreliable automation was worse than no automation at all"; the effect is stronger "in high workload conditions".
- Kind: synthesis of experiments. Read 2026-12-22.
- For this UI: the note "at risk" on a task must be right most of the time, or it is removed. The plugin can count it: how often did a task marked so turn out to need the person? Link: fair.

### 8. Read on 22 December, written on 23 December

**F50. A thing is late once two full runs would have fitted, not at the first miss.**
- Source: [Alerting](https://prometheus.io/docs/practices/alerting/), Prometheus documentation, undated (downloaded 22 December 2026).
- Exact words, on when to call a person for a batch job: "This should generally be at least enough time for 2 full runs of the batch job. For a job that runs every 4 hours and takes an hour, 10 hours would be a reasonable threshold." And: "Allow for slack in alerting to accommodate small blips."
- Kind: practice, in product documentation. Limits: jobs on a clock, not people or reviews. Read 2026-12-22.
- For this UI: a wait is late at twice its usual time, and the row shows the usual time beside the age. Link: fair.

**F51. Most false alarms are true alarms with an innocent reason, so an ask must carry the context that explains it.**
- Source: [99% False Positives: a qualitative study of SOC analysts' perspectives on security alarms](https://www.usenix.org/conference/usenixsecurity22/presentation/alahmadi), Alahmadi, Axon and Martinovic, USENIX Security, August 2022 (abstract read). A survey of 20 and interviews with 21 practitioners.
- Exact words: "most are attributed to benign triggers"; "Alarm validation is a tedious task that can cause alarm burnout and eventually desensitization." They want alarms that are "Reliable, Explainable, Analytical, Contextual, Transferable".
- Kind: survey and interviews, small and self-reported, in security work. Read 2026-12-22.
- For this UI: a red check that also fails on main says so on its own line, and asks nobody. Link: fair.

## Popular beliefs the evidence does not support

- "One alarm in ten minutes is a measured human limit." It is an agreement among experts. In the one experiment results were nearly the same from 1 to 10 in ten minutes (F11).
- "Grey screens give five times better detection." The studies behind it changed the whole screen (F22). The direct test is small and mixed (F19).
- "Good screens are grey." The consortium that is quoted for it says that it does not recommend that (F20).
- "Every false alarm makes the next answer slower." The larger hospital study did not find it within a shift (F42).
- "Fewer false alarms always means better decisions." Very low and very high rates both did worse in an experiment, and saying how sure the forecast is helped more (F43).
- "If they always say yes, they agree." It is also what a tired reader does (F45, F46).
- "No alarm means no trouble." In one accident the alarm system was dead, in another the light said what was ordered (F39, F40).

## Ideas for this UI

1. **The test, printed on the card.** One line under each question: "Only you know this. If you do nothing: the build waits, and 2 tasks with it." The plugin cannot raise an ask whose line it cannot fill. The rule holds by construction, and the person sees why they were called. (F1, F2, F5, F24)
2. **Calm with a pulse.** "Nothing needs you" carries the age of the last full look, and turns into the ask when it gets too old. (F35, F38, F39)
3. **A colour that can run out.** The asking colour is one token that only the ask component may use, and a test refuses it elsewhere. Urgent keeps its colour only while it is rare. (F8, F9, F19, F20)
4. **"You could have decided this", and the loudest source.** The press sits on the result line, after the answer. Once a week the Overview names the kind of ask that took the most time, and offers the one change that stops it. (F6, F15, F29, F45)
5. **The usual time beside the age.** "30 h, usually 10 min" shows late with no colour, no chart and no word for it. (F13, F50)
6. **Back from the shelf with the news.** A task that returns opens on what changed since it left. If nothing changed, it says so and offers one longer date, or the end. (F14, F28, F32)

## Found and not used

- [Delivering situation awareness during an alarm flood](https://www.exida.com/Blog/delivering-situation-awareness-during-an-alarm-flood-throw-your-operators), exida, date not noted. Opened: a vendor's retelling of the study in F16.
- [The great graphics debate: is going gray good for HMIs](https://www.automationworld.com/products/control/article/13316377/the-great-graphics-debate-is-going-gray-good-for-hmis), Automation World, date not noted. Opened: opinions on both sides, no data.
- [Managing human reliability](https://process.honeywell.com/content/dam/process/en/documents/document-lists/doc_asm-consortium/white-papers/October%2031%202015%20-%20Managing%20Human%20Reliability%20An%20Abnormal%20Situation%20Management%20Historical%20Perspective.pdf), ASM Consortium, 31 October 2015; [Functional versus schematic overview displays](https://process.honeywell.com/content/dam/process/en/documents/document-lists/doc_asm-consortium/presentations/September%2030%202010%20-%20Functional%20Versus%20Schematic%20Overview%20Displays%20Impact%20on%20Operator%20Situation%20Awareness%20in%20Process%20Monitoring.pdf), ASM Consortium slides, 30 September 2010; and [a thesis on overview displays](https://repository.lsu.edu/gradschool_theses/4573), Louisiana State University. Opened to trace "five times better": they compare plant overviews, not colour.
- [Alarm management practical guide](https://www.icheme.org/media/16019/icheme-alarm-management-practical-guide-06_05_2021.pdf), IChemE Safety Centre, 6 May 2021. Opened: the same numbers as F7.
- [Sorting the wheat from the chaff](https://bura.brunel.ac.uk/bitstream/2438/1624/1/Sorting_the_Wheat_from_the_Chaff_Stanton_et_al.pdf), Stanton and others, date not noted. An experiment on ways to reduce alarms. Opened, but its result was not written down and it was not read again.
- [STRAL](https://arxiv.org/abs/2605.22324), Ndichu and others, arXiv preprint, version of 18 October 2026. A learning filter for security alerts, with no person in it. It agrees with F44: on one data set the filter lost 40.1 % of what the fixed one had caught.
- [The work behind delegation](https://arxiv.org/abs/2609.24234), Park and others, arXiv preprint, 21 September 2026. 19 developers who supervise coding agents, in seven stages. It belongs to the field on supervision, and says nothing about alarms.
- [Addressing alarm flood situations](https://www.sciencedirect.com/science/article/abs/pii/S0169814113001388), Laberge and others, 2014. Abstract page only: its authors' trade article carries the numbers (F16).
- [Alert fatigue in security operations centres](https://www.researchgate.net/publication/389782034_Alert_Fatigue_in_Security_Operations_Centres_Research_Challenges_and_Opportunities), Tariq and others, 2025. Summary only: a survey of the field, never opened.
- Two trials of alerts that interrupt a doctor, [JMIR 2026](https://www.jmir.org/2026/1/e101057) and [JMIR Medical Informatics 2024](https://medinform.jmir.org/2024/1/e58456). The first page did not load, the second is known from a search summary only.
- [Tornado warnings and false alarms](https://repository.library.noaa.gov/view/noaa/52390), NOAA library, and an [HSE research report of 1998](https://www.hse.gov.uk/research/crr_pdf/1998/crr98166.pdf) on alarm systems. No readable copy, so not read.
- Two articles on approval fatigue, [one](https://singularity.kiwi/human-in-the-loop-ai-agent-approval-fatigue-2026/) and [two](https://yushkin.us/articles/human-in-the-loop-ai-agent-approval/), 2026. Opinion with second-hand numbers: F45 and F46 are the first-hand ones.
- [Dan Slimmon on monitoring](https://williamhertling.com/2014/05/dan-slimmon-on-monitoring/), notes of a talk, May 2014. Summary only: an analogy with smoke alarms and car alarms, where F42 has counts.
- Errington and others, 2005, the source of "41 % faster". Not opened, see F22.
- Several hundred other addresses came up in the searches and were not opened: vendor pages, copies of the sources above, news about the accidents.

## What stays open

- The standards themselves (ANSI/ISA-18.2, EEMUA 191) are sold and were not read. Their numbers come here from members of the committee, a regulator and vendors, who agree with each other.
- No study was found of one developer who answers the asks of many agents. The right rate for this person is in visor's own record: asks a day, minutes for each kind, how many were taken back.
- No test on a dark theme was found. The consortium's grey is a light grey for bright control rooms (F20).
- Chosen, to try on the record: two tries before a stopped session asks, late at twice the usual time, one push in ten minutes, no colour for Urgent above one in ten, seven days for a defer with no date.
- The five strongest findings were not opened again on the web on 23 December, as the work was cut short. A script compared their quoted words with the kept text of the sources instead. Not found word for word, so to check before anyone quotes them: a passage in F6, F19, F39, F40.
- The findings F1 to F49 keep the text of 22 December. Some are longer than the 130 words this folder asks for.
