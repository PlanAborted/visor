# Words: labels, status lines, stage names, presses, errors, empty states

Asked: how a status line is understood at the first read, whether and how to name the stages of a piece of work, how to word the press that commits against the press that opens, how to say "nothing needs you" so that it is believed, which marks may stand without a word, and what real products call these states.
Read: 22 and 23 December 2026.
Depth: 52 findings on 72 linked pages and papers. 19 findings rest at least in part on an abstract only and say "Summary only". The other sources were opened, most of them in part: the passages on words, not the whole page. What was checked again, and what was not, stands at the end of the findings.

## What it means for visor

The strongest first. In the examples, [name] and [what] stand for the real value.

1. **The state stands on the row, the verb on the button.** The row names what is there: "Plan ready", "3 replies drafted", "Built, not merged". Only the button names the act: "Approve the plan". A state is plain text, never a filled pill, and the whole row is one press that opens the task. Today the row says "Approve or send back the plan", and a press on it approves nothing. (rests on F27, F28; strong)

2. **One grammar for every status line: what, how much, who, since when.** Line one is the task's name. Line two opens on what happens or what is there, then the count or the object, then who. The age stands alone at the right edge, as a number. "-ing" while it runs, "-ed" when it is over. The heading of the group says the state, so the row does not repeat it. When a row leaves its group (a notification, a search result), the state comes back as its first words: "Needs you: plan ready". (rests on F1, F2, F4, F46; strong for the first words, weak for the verb form)

   | Heading | Line two | Right edge |
   |---|---|---|
   | Needs you | Question: keep the old prices? | 2 h |
   | Needs you | Built, not merged | 40 min |
   | Working | Building step 3 of 5 | 12 min |
   | Working | Check found 2 problems, fixing | 3 min |
   | Waiting | For the reviewer | 2 d |
   | Done | Merged into main | 1 h |

   Two findings pull apart here. F3 says: name the doer first. F1 and F2 say: a list where every row opens on "Claude" tells nothing apart (20 of 26 working lines today). The rule that keeps both: the heading names the usual doer, and a row names a doer only when it is another one (the check, GitHub, the reviewer, the chief, you).

3. **Line two holds 3 to 6 words and at most 40 characters, and its first two words differ from the row above.** At 200 words a minute, ten rows of 4 words take 12 seconds, and ten rows of 12 words take 36. Android gives a notification's text the same 40 characters, so one line can serve the row and the phone. (rests on F1, F5, F6, F7; strong for the direction, medium for the numbers)

4. **The press that commits says its verb, its object and its place, in 2 to 4 words.** "Merge into main", "Post 3 replies", "Send to [name]", "Run it on staging". The test: cover everything else on the screen, and the button still says what happens. "Accept", "Agree", "Confirm", "Go", "OK" and "Yes" never stand alone on such a button. (rests on F22, F34, F36, F38; strong as a rule, but no study found that measures the gain)

5. **The press that only opens starts with a looking verb. The press that arms ends in three dots.** "Read the report", "See the diff": nothing happens. "Merge...": you are asked once more. "Merge into main": it happens now. The dots mean nothing else on any button. (rests on F35, F37, F40; strong as a convention) The platforms differ on one edge: Apple also puts dots on a button that only opens a view. Take the narrower rule of Microsoft and GNOME.

6. **"Done" is three states and gets three wordings.** "Checking the result" (the session says it is done, the plugin checks), "Built, not merged" (it waits for you), "Merged into main" (it is over). "Done" alone is only the heading of what is over. A built task always says what is missing: in one test of checkouts, 11.6% of people took the last check for the end. (rests on F32, F33; strong)

7. **"Nothing needs you" carries its proof in the same line.** "Nothing needs you. 12 tasks, GitHub and Slack read at 14:32." It never shows before every source is read. When one cannot be read, that takes its place: "Slack not read since 14:05". No green check, no picture, no praise. (rests on F41, F42, F44, F45; medium, as the studies on belief come from medicine and flight)

8. **Two forms say whose turn it is: "Needs you" and "Waiting for [who]".** There is no third form. "Blocked" never stands alone: in two agent tools it means "waits for the user", in trackers it means "waits for another ticket". (rests on F46, F47; strong)

9. **No stage name and no four bars in a list. Four nouns on the task page.** A row says what is left ("step 3 of 5"). On the task page each part is named by what the person finds there: Goal, Build, Result, Merge. "Intent, Build, Evaluate, Land" mixes a thing, an act of the machine, an act of the person and a metaphor. (rests on F29, F30, F31; medium)

10. **Four marks may stand without a word, because their word is the heading above them: needs you, working, waiting, done.** Each differs from the others in shape and in colour. Only "needs you" and a failure take a strong colour, and a row that goes on alone stays quiet. Every rare state keeps its word: paused, failed, stopped, not checked, and so do the priority and the size of the task. Every button keeps its word. (rests on F24, F25, F26, F28; strong for finding a row, medium for the number four)

11. **A stop is one line in three parts: what did not happen, why, what comes next and who does it.** "Not merged: conflict in 2 files. Claude is fixing it." The log is one press away and never comes first. What was not checked is also a line in words, as large as what was checked: "Not checked: the phone view". (rests on F15, F44, F49, F50; strong for developers)

12. **Keep the words of the trade, drop visor's own.** Keep plan, step, pull request, checks, review, draft, merge, rebase. Drop from every screen: on you, send back, send on, take it back, stopped short, held, lands, tier, drift, stakes, slot, crunch. A tooltip does not repair a hard word. (rests on F12, F13, F17, F18, F21; medium) Two findings pull apart here too: the usual advice prefers the short Germanic word ("send back"), but French speakers pick the Latin one ("revise"), and many users read English as a second language. Take the word that both share: pause, decide, approve, result.

### The word list

Today's words were read in the plugin's code. Rules 1 to 12 give the grammar, this list gives the words.

| The state in visor | Today's words | On the row | On the press | The reason |
|---|---|---|---|---|
| Your act is next | On you; Waits on you | **Needs you** | | "On you" is an idiom (F17). Other tools say "needs" (F46) |
| A question | Answer the ...; Decide 1 ... | **Question: [its first words]** | the options, or **Answer** | The row shows the question, so you know if you can answer now (F46) |
| A heavy plan | Approve or send back the plan | **Plan ready** | **Approve the plan**, **Request changes** | No verb in a state (F27) |
| A built report | Accept ... | **Built, not merged** | **Merge into main**, **Request changes** | It says what is missing (F32), the press says the effect (F34) |
| An answer | Agree with the answer, or reply | **Answer ready** | **Close the task**, **Build this**, **Reply** | "Agree" does not say what happens (F34, F38) |
| A command | Go or no | **Command ready, for [target]** | **Run it on [target]**, **Do not run it** | The target stands on the press (F34) |
| Pull request drafts | Open or send back the PR draft | **Pull request drafted** | **Open the pull request**, **Request changes** | No verb in a state (F27) |
| Replies to a review | Post or send back the reply | **3 replies drafted** | **Post 3 replies** | The number stands on the press (F34) |
| A message | Send or send back the message | **Message drafted, to [name]** | **Send to [name]** | Today one verb names two opposite acts (F22) |
| An approved pull request | Merge | **Approved, not merged** | **Merge into main** | The same label on every screen (F23) |
| The session works | Claude is working; Claude fixes ... | **Working**, then "Building step 3 of 5" | | The first words tell rows apart (F1, F2) |
| The plugin checks the report | Claude runs a check | **Checking the result** | | "Check" for the machine, "review" for a person (F22) |
| The check refused the report | Claude fixes what the check refused | **Check found 2 problems, fixing** | | Who found it, and what happens (F3, F50) |
| The landing stopped | Stopped, for you to land again | **Not merged: conflict in 2 files** | **Try the merge again** | What, why, next (F50) |
| It waits for a person | Waits on the reviewer; Waits on someone else | **Waiting for [who]** | | The form of service desks (F47) |
| It waits for checks or for its turn | Waits on the checks; Slot held; Lands after | **Waiting for GitHub checks**, **Waiting for its turn to test**, **Waiting for "[task]"** | | One form, a real name in it (F19, F47) |
| You paused it | Held: resume it, or tell the chief | **Paused by you** | **Pause**, **Resume** | A word with a Latin root (F18) |
| Set aside to a date | Deferred; Defer until | **Paused until 4 January** | **Pause until...** | VS Code also keeps a hold and a snooze in one group (F46) |
| Over | Landed on main; Merged | **Merged into main** | | One thing, one name (F23) |
| Over, a part not done | Stopped short of its ask | **Ended, not done: [what]** | **Continue with the rest**, **Close the task** | An idiom today (F17) |
| The chief decided for you | Take it back | **Chief decided: [what]** | **Undo** | An idiom today (F17) |
| Claude needs a new order | Send Claude on to fix it | **[what failed]** | **Ask Claude to fix it** | An idiom today (F17) |
| How much care a task gets | Tier: heavy | **Heavy: you approve the plan** | | The value stays in view, the word "tier" goes: it misleads a reader of a Latin language (F18) |
| A project without checks | Crunch mode: [project] | **No checks: [project]** | | It says the effect (F12) |
| Nothing waits | Nothing waits on you | **Nothing needs you. 12 tasks, GitHub and Slack read at 14:32** | | Rule 7 |
| Something was not verified | no fixed word | **Not checked: [what]** | | Rule 11 |
| The four stages | Intent, Build, Evaluate, Land | **Goal, Build, Result, Merge**, on the task page only | | Rule 9 |

## Findings

### The status line: first words, who, what, since when, how long

#### F1. The first two words of a list row carry it: a generic or invented first word leaves readers with no idea
- Source: [Nielsen Norman Group, First 2 Words: A Signal for the Scanning Eye](https://www.nngroup.com/articles/first-2-words-a-signal-for-scanning/) (2009-04-06). Read 2026-12-22.
- Rests on: "for 35% of the links, users who saw only the first 11 characters hadn't the faintest idea of where the links would lead." Best: "85% of users were able to predict where this link led after seeing only the first 11 characters". Worst: "Introducing": nobody could predict, 15% picked it out of 10.
- What made the bad ones bad, in its words: "Bland, generic words", "Made-up words or terms", "Starting with blah-blah and deferring the information-carrying text to the end". What the good ones share: plain language, specific terms, names people already know, "Front-load user- and action-oriented terms".
- Evidence: usability study, 80 people, 20 links from 20 sites. Limits: old, web links not status rows, truncation was forced ("In real life, links aren't truncated"), native readers.
- For this UI: the first two words of every row must tell rows apart. Today "Claude ..." starts most working rows and "Waits on ..." most waiting rows, so the first two words are the same on every row of a group. Put the task's name first and the difference (the act, or what it waits for) next. Strength of the link: medium.

#### F2. Measured on today's UI: the working rows nearly all begin the same way
- Source: our own count, 2026-12-22, over the example lines of the sidebar in the inventory of today's screens (one example of each kind of line, not how often each shows).
- Result: lines that wait on the user (39): 3 words in the middle case, 7 at most, and the first words differ. Lines on what the machine does (26): 4 words in the middle case, 8 at most; 15 start with "Claude" and 5 with "The plugin" or "The chief", so 20 of 26 open on a word that tells no row apart. Lines that wait on others (14): 5 start with "Waits on".
- Evidence: measurement of our own strings. It says where the first word is wasted, not how much time that costs.
- For this UI: length is fine today, the opening words are not. Under a heading that says "Working", the line starts with the act: "Building step 3 of 5".

#### F3. When the doer comes second, readers mix up who did what more often
- Sources: [Paolazzi, Grillo, Alexiadou, Santi, Passives are not hard to interpret but hard to remember](https://eprints.whiterose.ac.uk/id/eprint/145484/) (2019), which also reports Ferreira 2003. Read 2026-12-22.
- Rests on: Ferreira 2003, asked who did it: "comprehension accuracy with passives (i.e., 81.5%) was overall high, it was significantly lower than with actives (93.5%)". Paolazzi's four experiments: passives "were consistently read faster than actives", yet "When comprehension targeted theta-role assignment, passives were more errorful".
- Evidence: experiments. The popular claim "passives are slower to read" is false in this paper; the claim that holds is that the doer gets lost.
- For this UI: a status line exists to say who acts. Name the actor first, active voice: "The check found 2 errors", not "2 errors were found". Strength: medium.

#### F4. "-ing" is read as still going on, "-ed" as over
- Source: [Magliano and Schleich, Verb Aspect and Situation Models, Discourse Processes 29(2)](https://doi.org/10.1207/s15326950dp2902_1) (2000). Read 2026-12-22: abstract only. Summary only.
- Rests on: "in-progress activities had a higher likelihood of being perceived as ongoing in the subsequent context than did completed activities".
- Evidence: four experiments with short stories. Limits: stories, not status words; the abstract does not describe the group.
- For this UI: "Building step 3" for what runs, "Merged" for what is over. Today's "Claude fixes what the check refused" is neither. Strength: weak to medium.

#### F5. A second-language reader is 10 to 17% slower, and each extra word costs more
- Source: [Cop, Drieghe, Duyck, Eye Movement Patterns in Natural Reading, PLOS ONE](https://pmc.ncbi.nlm.nih.gov/articles/PMC4545791/) (2015-08-19). Read 2026-12-22.
- Rests on: "the bilinguals were 17% slower to read a sentence in their L2 than in their L1 (1.52s compared to 1.27s)"; "an extra word per sentence prolonged the reading time of an L2 reader more than the reading time of an L1 reader"; and "In our dataset there was no evidence that L2 reading speed was altered by L2 proficiency." (The abstract gives 20%.)
- Second source: [Brysbaert, How many words do we read per minute?, Journal of Memory and Language 109](https://gwern.net/doc/psychology/linguistics/2019-brysbaert.pdf) (2019). Read 2026-12-22. "the average silent reading rate for adults in English is 238 words per minute (wpm) for non-fiction", 190 studies, 18,573 people; it cites Dirix et al.: 174 words a minute in the second language against 189 in the first.
- Evidence: eye-tracking experiment (19 Dutch-English students, a whole novel); meta-analysis. Limits: long prose, small group; a person who works in English every day may be nearer to native speed.
- For this UI, the arithmetic: at about 200 words a minute, 10 words take 3 seconds. Ten rows with a 12-word line each take about 36 seconds; ten rows with a 4-word line take 12. The length of a line is the main cost of the list. Strength: strong for direction, medium for the numbers.

#### F6. Five words and 34 characters can say what happened
- Source: [Nielsen Norman Group, World's Best Headlines: BBC News](https://www.nngroup.com/articles/worlds-best-headlines-bbc-news/) (2009-04-26). Read 2026-12-22, in part.
- Rests on: "The average headline consumed a mere 5 words and 34 characters."
- Evidence: opinion of an expert, with a count over one list of headlines on one day. It shows what a good writer can do, not what a reader needs.
- For this UI: aim at 5 words on line two. Strength: medium.

#### F7. Android's rule for a notification: a title of 30 characters, a text of 40, nothing said twice
- Source: [Android, Notifications design guide](https://developer.android.com/design/ui/mobile/guides/home-screen/notifications) (living, undated). Read 2026-12-22, in part.
- Rests on: a good title "Doesn't exceed 30 characters" and "Contains the most important information"; a good text "Avoids exceeding the 40-character limit" and "Avoids repeating what's in the content title".
- Evidence: standard of one platform. It is a limit of the screen, not a finding on readers.
- For this UI: a line of at most 40 characters serves the row and the notification. Strength: strong as a limit.

#### F8. Readers short of time read the top and the first lines, and lose the details
- Source: [Duggan and Payne, Text skimming, Journal of Experimental Psychology: Applied](https://doi.org/10.1037/a0016995) (2009). Read 2026-12-22: abstract only. Summary only.
- Rests on: "Skim readers spent more time reading text that was earlier in the paragraph, toward the top of the page and in an earlier page of the document"; skimming "did not improve memory of less important details".
- Evidence: experiments with eye tracking; explanatory texts, with time for half of each.
- For this UI: the verdict of a report, and what was not checked, stand in its first lines. Strength: medium.

#### F9. GitHub is moving the answer to "what blocks it and what do I do" to the top, in fewer words
- Source: [GitHub Changelog, New pull request overview page](https://github.blog/changelog/2026-12-05-new-pull-request-overview-page-in-public-preview/) (2026-12-05). Read 2026-12-22.
- Rests on: "checking what's blocking often means scrolling past dozens of comments and timeline events ... And once you're there, you still need to work out what to do next"; the new box shows "the same information in less than half the space"; "Start with the summary, then follow the detail that matters to your next step".
- Evidence: documented product, no numbers. For this UI: the status line of a task answers two questions only: what holds it, and what do I do.

### Plain words, words of the trade, invented words

#### F10. Experts also read plain text better, and prefer it
- Source: [MIT News on Martínez, Mollica, Gibson, "Even lawyers do not like legalese", PNAS 2023](https://news.mit.edu/2023/new-study-lawyers-legalese-0529) (2023-05-29). Read 2026-12-22. The paper itself: F11.
- Rests on: "lawyers could remember about 45 percent of what they read, and that number jumped to more than 50 percent when they were asked to read the simplified versions". Lay readers: 38 percent, against 45 to 50 percent for the plain version.
- Evidence: experiment, 105 US lawyers. Limits: contracts, native readers, long text, not UI lines.
- For this UI: "a developer knows the terms" is no reason to keep hard words. Strength: medium.

#### F11. The paper itself: no sign that expertise removes the cost
- Source: [Martínez, Mollica, Gibson, Even lawyers do not like legalese, PNAS 120(23)](https://pmc.ncbi.nlm.nih.gov/articles/PMC10266064/) (2023). Read 2026-12-22.
- Rests on: "both lawyers and laypeople were better at comprehending (P < 0.001) and recalling (P = 0.003) plain-English texts than legalese texts, and there was no evidence that lawyers were disproportionately better than laypeople at comprehending (P = 0.638) or recalling (P = 0.360) legal content in legalese". What made the text hard: "center-embedded clauses, low-frequency jargon, nonstandard capitalization, and passive-voice structures"; clauses nested inside a sentence hurt recall more than rare words.
- Evidence: preregistered experiment, 105 lawyers against 108 lay readers, texts of about 150 words. Limits: the same as F10.
- For this UI: two rules. No clause nested in the middle of a line ("Rebase, which the last check asked for, stopped"). No rare word where a common one exists. Strength: medium.

#### F12. Plain language for experts: jargon is fine only when the reader truly shares it
- Source: [Nielsen Norman Group, Plain Language Is for Everyone, Even Experts](https://www.nngroup.com/articles/plain-language-experts/) (2017-10-08). Read 2026-12-22.
- Rests on: "even highly educated online readers crave succinct information that is easy to scan"; "When expert groups share a common vocabulary, technical jargon can serve as a shortcut"; "Branded terms invented by your organization to refer to processes or products take a long time to enter public vocabulary, and should be replaced (or at least accompanied) by explicit terms"; "Sentences should be no more than 15-20 words".
- Evidence: small qualitative study with domain experts (number not given), mostly quotes; the numbers of words are opinion.
- For this UI: keep the words a developer already shares (plan, pull request, checks, rebase, merge). Replace visor's own (drift, Go card, done-when line, stakes, tier, Track, send on). Strength: medium.

#### F13. A definition on hover does not repair a hard word
- Source: [Ohio State News on Shulman, Dixon, Bullock, Colon Amill, Journal of Language and Social Psychology](https://news.osu.edu/the-use-of-jargon-kills-peoples-interest-in-science-politics/) (2020-02-12). Read 2026-12-22 (press text by the university; the paper itself is behind a paywall: summary only).
- Rests on: half of the jargon readers could hover over an underlined term and see the plain wording. "What we found is that giving people definitions didn't matter at all - it had no effect on how difficult they thought the reading was."
- Evidence: online experiment, 650 US adults. It measured felt difficulty and interest, not speed or errors. Lay readers, not experts.
- For this UI: visor's glossary and its tooltips cannot carry an invented word. The word on the screen has to be the plain one. Strength: medium.

#### F14. Against: when the matter is urgent to the reader, jargon hurts less
- Source: [Shulman and Bullock, Don't dumb it down, PLOS ONE](https://pmc.ncbi.nlm.nih.gov/articles/PMC7540871/) (2020-10). Read 2026-12-22.
- Rests on: jargon made two low-urgency topics harder to process (B = -0.74 and B = -0.47, both p < .05) but not the urgent one, COVID-19 (B = 0.11, p = .598). "When people are motivated to process information, they will."
- Evidence: online experiment, 393 people, one message for each topic.
- For this UI: plain words matter most where the user glances with low motivation (a list, a status line, the Overview). In a decision the person already wants to make, an exact technical term does less harm. Strength: medium.

#### F15. Bottom line first, short sentences, active voice: officers read it 17 to 23% faster and understood it better
- Source: [Suchan and Colucci, An Analysis of Communication Efficiency Between High-Impact and Bureaucratic Written Communication, Management Communication Quarterly 2(4)](https://doi.org/10.1177/0893318989002004002) (1989). Read 2026-12-22: abstract only (open index), the paper is behind a paywall. Summary only.
- Rests on: "The results show that the high-impact style takes 17%-23% less time to read than the bureaucratic style, produces better message comprehension, and is less likely to need rereading."
- Evidence: experiment, 262 naval officers at work. Limits: memos of a page, not lines; several features changed at once, so nobody can say which one did it.
- For this UI: the point of a report or a stop is its first sentence. Strength: medium.

#### F16. Against: a plain report did not lead to better decisions when readers found the style odd
- Source: [Suchan, The Effect of High-Impact Writing on Decision Making Within a Public Sector Bureaucracy, Journal of Business Communication 35(3)](https://doi.org/10.1177/002194369803500301) (1998). Read 2026-12-22: abstract only. Summary only.
- Rests on: "respondents reading high-impact reports did not make statistically significant better decisions"; the readers saw them as "abnormal discourse, thus deflecting their attention from the interpretation and analysis of report content."
- Evidence: experiment and interviews in one US federal agency.
- For this UI: plain words buy speed and fewer misreadings, not better judgement. The proof has to do that part. And keep the words the person's trade uses. Strength: medium.

#### F17. Idioms used in a figurative sense slow second-language readers, not native ones
- Source: [Siyanova-Chanturia, Conklin, Schmitt, Adding more fuel to the fire, Second Language Research 27(2)](https://doi.org/10.1177/0267658310382068) (2011). Read 2026-12-22: abstract only. Summary only.
- Rests on: for non-native readers, "figurative uses are processed more slowly than literal ones"; native readers gain speed on idioms, non-native readers do not.
- Evidence: eye-tracking experiment. Limits: idioms in stories, not UI words.
- For this UI: drop "On you", "send back", "take it back", "hand over", "stopped short", "set aside", "Go or no". Literal words: "Needs you", "Request changes", "Undo", "Paused until 4 January". Strength: medium.

#### F18. French speakers pick the Latin word, not the short Germanic one: the usual advice is wrong for a French speaker
- Source: [Thrush, Plain English? A Study of Plain English Vocabulary and International Audiences, Technical Communication 48(3)](https://digitalcommons.memphis.edu/facpubs/3866/) (2001). Read 2026-12-22: abstract, and the [summary by Editing Research, Brigham Young University](https://editingresearch.byu.edu/2021/05/19/does-using-plain-english-help-or-hinder-international-audiences/) (2021-05-19). Summary only.
- Rests on: "non-native speakers may not acquire idiomatic meanings of phrasal verbs and ... French speakers preferred Latinate vocabulary." The summary: "All subjects preferred Latin root words, but French speakers, whose native language derives from Latin, chose significantly more Latin words."
- Evidence: a word test and a word choice test with non-native readers; the size of the group is not in what I read. Preference and matching, not reading speed.
- For this UI: plain-English lists say "send back" is simpler than "revise", "hold" than "pause", "set aside" than "defer". For a French speaker it is the reverse. Prefer: verify, decide, approve, pause, revise, result, intention. Avoid: hold, steer, drift, stuck, hand over, stake, send on, go or no. "Tier" is a false friend (French "tiers" is a third). Strength: strong fit for a French reader, medium evidence.

#### F19. Today's words, graded
- Source: our own check, 2026-12-22, of visor's screen words against the [Oxford 3000 and 5000](https://www.oxfordlearnersdictionaries.com/wordlists/oxford3000-5000), which give each common word its level (A1 easiest, C1 hardest of the list). Read 2026-12-22.
- Result: level C1: intent, drift, stake, steer, resume, merge, verify, slot. Level B2: evaluate, approve, session, chief, brief, proof, draft, pause, fault. Not in the 5,000 at all: defer, tier, rebase, worktree, revert, bottleneck, undo. Level A1 or A2: build, land, check, review, agree, accept, answer, question, decide, need, ready, finish, wait, stop, send, post, open, plan, step, report.
- Limits: the level says how early a learner meets the word, not that a developer does not know it. "Merge", "rebase", "revert" and "undo" are the trade's words, so they are fine. "Land" is easy as a word and hard in its trade sense.
- For this UI: a line of default text uses A or B words and the trade's own terms. The words to replace first are the ones that are neither: tier, drift, stakes, steer, defer (for a reader whose own language does not have it), slot, chief's "crunch".

#### F20. Controlled English helps professionals, most on hard texts and for non-native readers
- Sources: [Chervak, Drury, Ouellette, Simplified English for Aircraft Workcards, HFES](https://doi.org/10.1177/154193129604000502) (1996); [Shubert, Spyridakis, Holmback, Coney, The Comprehensibility of Simplified English in Procedures](https://doi.org/10.2190/wg69-d74b-4dll-2wbk) (1995). Read 2026-12-22: abstracts only. Summary only.
- Rests on: 175 working aircraft technicians: "Comprehension was significantly improved with Simplified English, particularly for the Difficult workcards and for non-native English speakers. No effects of layout were found." Shubert: better comprehension and finding on complex documents, the same reading time.
- Against: [Stewart, thesis, University of British Columbia](https://doi.org/10.14288/1.0078187) (1998; the index says 2009): 41 non-native students, "no significant difference", a trend that helps weaker readers more. Summary only.
- Evidence: experiments, one of them with professionals on their own documents.
- For this UI: the style that visor's own writing rules ask for (one name for one thing, active voice, short sentences) is the one with evidence behind it for such readers. Strength: medium to strong.

#### F21. Two people pick the same word for a thing less than one time in five
- Source: [Furnas, Landauer, Gomez, Dumais, The vocabulary problem in human-system communication, Communications of the ACM 30(11)](https://doi.org/10.1145/32206.32212) (1987). Read 2026-12-22: abstract only. Summary only.
- Rests on: "In every case two people favored the same term with probability <0.20"; "one designer's favorite single word will result in 80-90 percent failure rates in many common situations."
- Evidence: experiments in five domains. It is about words people produce, not words they read.
- For this UI: no invented word will be guessed. Take the words the neighbour tools already use (bb, GitHub, Claude Code), and show the word beside what it means at least once. Strength: medium.

#### F22. Specific names beat general ones; different acts need different names; "natural" words alone do little
- Sources: [Grudin and Barnard, The Cognitive Demands of Learning and Representing Command Names, Human Factors 26(4)](https://doi.org/10.1177/001872088402600404) (1984); [Landauer, Galotti, Hartwell, Natural command names and initial learning, Communications of the ACM 26(7)](https://doi.org/10.1145/358150.358157) (1983). Read 2026-12-22: abstracts only. Summary only.
- Rests on: Grudin: "Specific command names were clearly superior" on time, errors and memory over three days; abbreviations fell in between. Landauer: natural words "made little difference in their performance. By contrast, having different, rather than the same names for operations requiring different syntax greatly reduced difficulty."
- Evidence: experiments, 30 people and novices. Old, typed commands.
- For this UI: "Accept" must not mean four things (a plan, a report, an answer, a landing). Each act has its own verb: approve the plan, merge, open the pull request, post, send. Strength: medium.

#### F23. One thing keeps one name on every screen: this is a standard
- Source: [W3C, Understanding WCAG 2.2, 3.2.4 Consistent Identification](https://www.w3.org/WAI/WCAG22/Understanding/consistent-identification.html) (living). Read 2026-12-22, in part.
- Rests on: "Components that have the same functionality within a set of web pages are identified consistently."
- Evidence: standard.
- For this UI: "Merge into main" is the same label on the task page, in the list of what needs you and on the phone. "Accept", "land" and "merge" never name one act. Strength: strong as a rule.

### Marks, with and without a word

#### F24. In a list, a marker that differs in colour AND icon is found much faster than a marker that differs only by its words
- Source: [Nielsen Norman Group, Visual Indicators to Differentiate Items in a List](https://www.nngroup.com/articles/visual-indicators-differentiators/) (2016-08-07). Read 2026-12-22.
- Rests on: "All nontext variations performed better than text alone for all variables measured"; "Text only was 57% slower than the best performing condition, which varied both the color and the icon" (p<0.005 for the condition); same study said the other way: "roughly 37% faster".
- Evidence: experiment, 96 people, within subjects, phone screens. Limits: finding marked items, not understanding a state; the four pages were shops and stock tables; no "icon + colour + word" condition.
- For this UI: the state of a row needs a shape and a colour for finding, and words for meaning. Coloured words alone (today's amber "Approve the plan" beside a dot of the same shape as every other dot) are the slowest form. Strength: strong for finding.

#### F25. Icons alone cost the most at the start; word plus icon is the form people find easiest
- Source: [Wiedenbeck, The use of icons and labels in an end user application program, Behaviour and Information Technology 18(2)](https://doi.org/10.1080/014492999119129) (1999). Read 2026-12-22: abstract only. Summary only.
- Rests on: "in the first session performance was best on the label-only and icon-label interfaces. Performance on the icon-only interface was much poorer in session 1 ... but improved in session 2 to the point where it approached the performance on the other interfaces"; "Perceptions of ease of use were consistently better for the icon-label interface".
- Evidence: experiment, novices, buttons. Limits: old, a program learned over two sessions.
- For this UI: the marks a daily user sees all day (needs you, working, waiting, done) can lose their word after a while, the rare ones (withdrawn, held by a question) never can. Keep the word with every rare state and every press. Strength: medium.

#### F26. Written rules for a state marker: shape, colour and word together, few of them, and none when nothing is asked
- Source: [IBM Carbon Design System, Status indicators](https://www.carbondesignsystem.com/building-blocks/core/patterns/status-indicators) (living). Read 2026-12-22.
- Rests on: of icon, shape, colour and label, "for WCAG compliance, at least three of these elements must be present"; "Avoid using only color and status labels to differentiate your content"; "Avoid using status indicators when no user action is required ... Instead, use plain text"; "having more than five or six indicators can overwhelm users"; "When multiple statuses are consolidated, use the highest-attention color to represent the group."
- Evidence: standard of one design system. (The "at least three" is its own reading: the accessibility standard itself only forbids colour alone.)
- For this UI: rows that go on without the user carry plain text and no marker. Today every row carries a dot, a four-part bar and a coloured line.

#### F27. A coloured pill with a state in it gets clicked
- Sources: [GOV.UK Design System, Tag](https://design-system.service.gov.uk/components/tag/) (living); [GOV.UK Design notes, Working as a community to iterate the task list pattern](https://designnotes.blog.gov.uk/2023/12/15/working-as-a-community-to-iterate-the-task-list-pattern/) (2023-12-15). Read 2026-12-22.
- Rests on: "The most common recurring finding from this research was that teams observed users attempting to click on the status tag ... instead of the link text"; "we also made the whole row of the task clickable"; done items are "just plain black text with no background colour at all ... so that more visual attention is drawn to the tasks where users still need to take action."
- And the rule on words: "Use adjectives (descriptive words) and not verbs (action words) for the names of your tags. Using a verb might make a user think that clicking on them will do something."
- And on number: "The more you add, the harder it is for users to remember them. So start with the smallest number of statuses you think might work".
- Evidence: field research by many government teams, no numbers given.
- For this UI: a state is never a verb and never looks like a button. A row that says "Approve the plan" in amber reads as a press, while a press on it only opens the task. Say "Plan ready" on the row, "Approve the plan" on the button. The pill "needs you" on the Overview looks like a button and is not one. Strength: strong.

#### F28. Once some items are done, the open ones are harder to spot, so done items lose their mark
- Sources: GOV.UK Design System, [Task list](https://design-system.service.gov.uk/components/task-list/) and [Tag](https://design-system.service.gov.uk/components/tag/) (living). Read 2026-12-22, in part.
- Rests on: "once a few tasks have been completed, it is harder for users to scan the page and spot incomplete tasks"; on tags with white text on a dark ground, "some users perceived these as buttons and tried to click on them"; "uppercase text can be harder to read".
- Evidence: field research of several government teams, no numbers given.
- For this UI: done rows and passed checks are quiet text, the open and the failed ones carry the mark. No state in capitals. Strength: strong.

### Naming the stages of a piece of work

#### F29. A visible chain of steps is often not noticed, and removing it did no harm on public services
- Source: [GOV.UK Design System, Question pages, "Using progress indicators"](https://design-system.service.gov.uk/patterns/question-pages/) (undated, living page). Read 2026-12-22.
- Rests on: progress bars that show all steps "are often not noticed" and "make it hard to write good labels for the steps"; "A number of GOV.UK services have removed this style of progress indicator without any negative effects", with a 12-step one removed "with no effect on completion rates or times".
- Evidence: documentation backed by service measurements (F30). Limits: forms filled once by the public, not work watched over days.

#### F30. The test behind it: most people did not see the chain, and some were confused by it
- Source: [GOV.UK Design notes, Do less: problems as shared spaces](https://designnotes.blog.gov.uk/2014/07/07/do-less-problems-as-shared-spaces/) (2014-07-07). Read 2026-12-22.
- Rests on: "the progress indicator we had designed wasn't being seen by most users. In fact, those that did notice it were getting confusing about what it did"; "without a progress bar, completion rates stayed exactly the same while other key metrics, like time to completion ... were also unaffected." In the comments the team adds: "over 5000 claims in almost 2 weeks", and "We think there's a user need, but more around how much work is required (or remaining)".
- Evidence: before and after on a live service, no control group, one form. The commenters question it.
- For this UI: a row of four stage bars on each sidebar row is decoration unless it answers "how much is left" or "where does it wait". The need is the remainder, not the chain. Strength: medium.

#### F31. How others name the stages of a piece of work
| Who | The stages, in their words | Form of the names |
|---|---|---|
| [Atlassian Statuspage](https://support.atlassian.com/statuspage/docs/create-an-incident) | Investigating, Identified, Monitoring, Resolved | what the team does or knows now |
| [incident.io](https://incident.io/guide/foundations/statuses) | Investigating, Fixing, Monitoring, then Resolved | -ing while it runs, -ed when it ends |
| [Kiro](https://kiro.dev/docs/specs/) | Requirements, Design, Tasks | the document each stage leaves |
| [GitHub Spec Kit](https://github.github.com/spec-kit/index.html) | Specify, Plan, Tasks, Implement, Converge | mixed |
| [US Veterans Affairs, a claim](https://www.va.gov/disability/after-you-file-claim/) | Claim received, Initial review, Evidence gathering, Evidence review, Rating, Preparing decision letter, Final review, Claim decided | noun of the act |
| [Google Jules](https://developers.google.com/jules/api/reference/rest/v1alpha/sessions) | Queued, Planning, Awaiting plan approval, In progress, Completed | who acts, then what |
All living pages, read 2026-12-22. ("Rating" and "Claim decided" from the product page's step list, which I saw only in part.)
- What incident.io says a stage name is for: 'If severities answer "how bad is this incident?", statuses answer "how close are we to getting back to normal?"'; "Choosing the right number of statuses is key. Too few and you'll still be fielding those disruptive questions, too many and you'll waste time deliberating"; for a small team, two are "probably enough": "Ongoing" and "Resolved". Opinion of a product team.
- What a practitioner says of the spec tools: [Birgitta Boeckeler, Understanding Spec-Driven-Development](https://www.martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html) (2025-10-15). Read 2026-12-22. Three documents were "more intuitive to understand the mental model of 'requirements > design > tasks'"; one workflow for a small bug was "like using a sledgehammer to crack a nut"; "I'd rather review code than all these markdown files". Opinion, one person's trial.
- For this UI: people outside the team understand a stage that says what is happening ("Fixing"), or what they will find there ("Requirements"). "Intent, Build, Evaluate, Land" mixes a thing, an act of the machine, an act of the person and a metaphor. Strength: medium.

#### F32. One in nine people took "check it before it is final" for "it is done"
- Source: [Baymard Institute, Order Review step](https://baymard.com/research-articles/office-depot-order-review-experience) (2019-07-15). Read 2026-12-22.
- Rests on: "During testing, 11.6% of users misinterpreted an 'Order Review' step for a 'Confirmation' step", and left "believing the order was placed". The fix they saw work: the committing button in view at the top, or sticky. Also: "just over half of users tested skimmed, rather than thoroughly read" that step.
- Evidence: usability testing of checkouts. The number of people is not on the page.
- For this UI: the state "built, not merged" is the one most likely to be read as done. It must say what is still missing ("Built, not merged"), and the press must stay in view on a phone. Strength: strong.

#### F33. "It says it is done" is a different state from "it is done"
- Source: [Long and others (Microsoft Research), ParallelPilot, arXiv 2609.33113](https://arxiv.org/pdf/2609.33113) (2026-09-27). Read 2026-12-22.
- Rests on: "the dashboard displays the agent's reported completion and prompts the developer to verify the result before moving the task to Done. This separates an agent's reported finish from the" person's own acceptance. Its cards carry four states only: running, needs_attention, completed, done, plus "a one-line explanation", the question itself where there is one. With it, "Ratings of noticing when agents finished, stalled, or required input increased from 3.63 to 6.19" out of 7.
- And from its 14 interviews: requests for clarification and errors "were also the signals participants most reliably missed".
- Evidence: 14 interviews and an experiment with 16 developers, short tasks, made by the authors of the tool; a preprint. No gain in perceived control.
- For this UI: keep "Claude says it is done" and "you accepted it" as two different words in two different looks. Strength: strong fit, medium evidence.

### The press that commits and the press that opens

#### F34. By law in the EU, the words on the button alone must say the commitment
- Source: [Court of Justice of the EU, case C-249/21, Fuhrmann-2](https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:62021CJ0249) (2022-04-07), on [Directive 2011/83/EU, article 8(2)](https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32011L0083) (2011-10-25). Read 2026-12-22.
- Rests on: "only the words that appear on that button or similar function must be taken into account" (paragraph 28); it would defeat the purpose if the person "were required to infer from the circumstances of that process that he or she was giving a binding undertaking" (paragraph 30). The disputed label was "complete booking"; the court left the final word on it to the German court.
- Evidence: standard (law), not a study. Limits: consumers and payments.
- For this UI: a button that commits names its effect on itself, so it still reads right with everything around it covered: "Merge into main", "Send to [name]", "Post 3 replies". "Accept", "Confirm", "Go" and "Agree" fail that test. Strength: strong as a rule of design, no measure of size.

#### F35. Platform rule: a label that ends in "..." means "you will be asked more first", no dots means "it happens now"
- Sources: [Microsoft, Command Buttons](https://learn.microsoft.com/en-us/windows/win32/uxguide/ctrl-command-buttons) (undated in the page read); [GNOME Human Interface Guidelines, Writing style](https://developer.gnome.org/hig/guidelines/writing-style.html) (undated, living); [Apple Human Interface Guidelines, Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons) (living). All read 2026-12-22.
- Rests on: Microsoft: "Indicate a command that needs additional information (including confirmation) by adding an ellipsis at the end of the button label"; it "allows users to explore your software without fear"; a command that only shows another window takes none. GNOME: "Use an ellipsis at the end of a label if further input or confirmation is required from the user before the action can be carried out." Apple: "Append a trailing ellipsis to the title when a push button opens another window, view, or app."
- Evidence: standard (three platform guides that agree on the main case and differ on the edge: Apple also marks a button that only opens a view).
- For this UI: a first press that arms or opens a one-way act ends in dots ("Merge..."), the press that does it has none and names the effect ("Merge into main"). A press that only opens something to read says so with a reading verb and no dots ("Read the report"). Strength: strong as convention.

#### F36. The label is what gets read, so it must stand alone and start with a verb
- Source: [Microsoft, Command Buttons](https://learn.microsoft.com/en-us/windows/win32/uxguide/ctrl-command-buttons). Read 2026-12-22.
- Rests on: "Users are far more likely to read command button labels than static text"; "Start labels with an imperative verb"; "Ideally users shouldn't have to read anything else to understand the label"; "Use a direct object (a noun after the verb) when the object is not apparent from context."
- Same rule at [Apple, Writing](https://developer.apple.com/design/human-interface-guidelines/writing): "When labeling buttons and links, it's almost always best to use a verb."
- Evidence: standard and opinion, no numbers given.

#### F37. GitHub: the same verb twice, the second press says "Confirm"
- Source: [GitHub Docs, Merging a pull request](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/incorporating-changes-from-a-pull-request/merging-a-pull-request) (living). Read 2026-12-22.
- Rests on: "clicking Merge pull request", then "Click Confirm merge, Confirm squash and merge, or Confirm rebase and merge."
- For deployments ([Reviewing deployments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/review-deployments)): the opening press is "Review deployments", the committing one is "Approve and deploy", the refusal is "Reject".
- Evidence: documented product. For this UI: the pair "Review ... / Approve and deploy" is the clearest model: a looking verb opens, the act's own verb commits.

#### F38. "Accept" is the word people press without reading
- Source: [Boehme and Koepsell, Trained to accept? A field experiment on consent dialogs, CHI 2010](https://doi.org/10.1145/1753326.1753689) (2010). Read 2026-12-22: abstract only. Summary only.
- Rests on: 80,000 real users: people "blindly accept terms the more their presentation resembles a EULA"; "button texts pointing to a voluntary decision decrease the probability of consent".
- Evidence: field experiment, very large. Limits: a consent dialog of a privacy tool, seen once.
- For this UI: "Accept" and "Agree" carry the habit of the licence window. For the press that ends the check of the work, use the act ("Merge into main"). Strength: medium.

#### F39. Better words alone did not make a warning understood; the look of the safe choice changed what people did
- Source: [Felt and others (Google), Improving SSL Warnings: Comprehension and Adherence, CHI 2015](https://doi.org/10.1145/2702123.2702442) (2015). Read 2026-12-22: abstract only. Summary only.
- Rests on: "We ultimately failed at our goal of a well-understood warning. However, nearly 30% more total users chose to remain safe after seeing our warning. We attribute this success to opinionated design, which promotes safety with visual cues."
- Evidence: surveys and a field experiment in Chrome.
- For this UI: words and weight work together. The recommended press is the strong one, the risky one is quiet. Do not expect a sentence of warning to be understood. Strength: medium.

#### F40. A second press protects only when it names the effect, and only when it is rare
- Source: [Nielsen Norman Group, Confirmation Dialogs](https://www.nngroup.com/articles/confirmation-dialog/) (2018-02-18). Read 2026-12-22, in part.
- Rests on: "A confirmation dialog must restate the user's request and explain what the computer is about to do, with specific information that allows users to understand the effects of their action."; "Do not use confirmation dialogs for routine actions."
- Evidence: expert review with examples, opinion.
- For this UI: the second press names the object ("Merge into main"). An act that a revert undoes takes one press. Strength: medium.

### "Nothing needs you"

#### F41. An empty place with no words, or with a wrong "nothing", costs trust
- Source: [Nielsen Norman Group, Designing Empty States in Complex Applications](https://www.nngroup.com/articles/empty-state-interface-design/) (2021-09-19). Read 2026-12-22.
- Rests on: "Totally empty states cause confusion about how and whether the system is working"; when "No records" shows while data still loads, users "develop a severe distrust of and distaste for the application" in the best case, and "never see the relevant content" in the worst.
- Evidence: expert review with examples, opinion, no numbers.
- For this UI: never print "Nothing waits on you" before every source is read. visor already does this for Slack; it must hold for every source. Strength: medium.

#### F42. Being told "all is normal" does not, by itself, reassure
- Source: [Rolfe and Burton, Reassurance After Diagnostic Testing With a Low Pretest Probability of Serious Disease, JAMA Internal Medicine](https://doi.org/10.1001/jamainternmed.2013.2762) (2013). Read 2026-12-22: abstract only. Summary only.
- Rests on: 14 randomised trials, 3,828 patients: tests with normal results "do little to reassure patients, decrease their anxiety, or resolve their symptoms".
- Evidence: meta-analysis, in medicine. The link to a developer's dashboard is an analogy.
- For this UI: a green "0" or "Nothing waits on you" is not proof. The line must show what was checked and when. Strength: weak link, strong evidence.

#### F43. Telling people beforehand what "normal" means raised belief in one small trial and did nothing in a later one
- For: [Petrie and others, Effect of providing information about normal test results, BMJ](https://pmc.ncbi.nlm.nih.gov/articles/PMC1800996/) (2007). Read 2026-12-22: 92 patients; one month later 69% were still reassured after a short talk on what a normal result means, 40% with a leaflet, 35% with neither.
- Against: [Hicks and others, pilot trial, BMC Cardiovascular Disorders](https://pmc.ncbi.nlm.nih.gov/articles/PMC4197216/) (2014). Read 2026-12-22: 120 patients, "no evidence of a difference" between talk and leaflet (34.2 against 33.7).
- For this UI: do not build an explanation of the calm state. One line that says what it covers is enough. Strength: weak.

#### F44. People are bad at using an absence as a sign
- Source: [Newman, Wolff, Hearst, The feature-positive effect in adult human subjects](https://doi.org/10.1037/0278-7393.6.5.630) (1980). Read 2026-12-22: abstract only. Summary only.
- Rests on: six experiments that show "the difficulty organisms experience in using 'nonoccurrence' as a cue."
- For this UI: what is missing has to be drawn as something present: "Not checked: the phone view" is a row, not a gap in the list of proofs. The same for a source that was not read. Strength: medium.

#### F45. A missed problem costs belief in the silence, a false alarm costs obedience to the alarm
- Source: [Dixon and Wickens, Automation Reliability in Unmanned Aerial Vehicle Control, Human Factors](https://doi.org/10.1518/001872006778606822) (2006). Read 2026-12-22: abstract only. Summary only.
- Rests on: "automation false alarms cause reduced compliance, whereas misses cause reduced reliance"; the two "are relatively independent of each other".
- Evidence: two experiments in a simulator, 32 and 24 people, some of them licensed pilots.
- For this UI: "Nothing needs you" asks for reliance. One ask that was there and did not show breaks it, so it shows only when every source was read. Strength: medium.

### What real products call these states

#### F46. Tools that run many coding agents group by who must act, and use three or four words
- [Claude Code, agent view](https://code.claude.com/docs/en/agent-view.md) (living, feature of 2026-05-11). Read 2026-12-22. Groups, in this order: "Ready for review", "Needs input", "Working", "Completed". States of a row: Working, Needs input, Idle, Completed, Failed, Stopped. "Needs input" means "Claude is waiting on something only you can provide". A row is: name, then one line on what it does, what it needs or what it produced, then its age. Its examples: "power-up design / double jump or wall climb? / 1m", "jump physics / Opened PR with collision fix / 2h", "sound effects / 14 SFX exported to assets/audio / 4h".
- One detail worth copying: "the group header already names the state, so the row shows only the summary". Outside that grouping the row opens with the state as a coloured word: "Needs input . double jump or wall climb?". The state is said once.
- [VS Code, organize agent sessions](https://code.visualstudio.com/docs/agents/run/sessions/organize-sessions.md) (living). Read 2026-12-22. Categories: Inbox ("Work needing attention, such as questions, approval requests, errors, failing pull request checks, completed responses to review, or pull requests ready to merge"), Working, On hold ("Sessions you've put on hold or snoozed"), Acknowledged, Done.
- [Google Jules API](https://developers.google.com/jules/api/reference/rest/v1alpha/sessions) (living). Read 2026-12-22: queued, planning, awaiting plan approval, awaiting user feedback, in progress, paused, failed, completed.
- [Devin API](https://docs.devin.ai/api-reference/v1/sessions/retrieve-details-about-an-existing-session) (living). Read 2026-12-22: working, blocked, expired, finished, suspended, resumed.
- Protocols: [A2A](https://a2a-protocol.org/latest/specification/) (living): submitted, working, input required, authentication required, completed, failed, cancelled, rejected; the two "required" ones are called "interrupted". [MCP tasks](https://modelcontextprotocol.io/specification/2025-11-25/basic/utilities/tasks) (2025-11-25): working, input_required, completed, failed, cancelled. Both read 2026-12-22.
- Evidence: documented products and standards. For this UI: the market has settled on "Working" and "Needs input" (or "Needs you"), "Done" or "Completed", "On hold" or "Paused". visor's words for the same four are "Claude", "On you", "Done", "Held" and "Deferred".

- [Linear, agent sessions](https://linear.app/developers/agent-interaction) (living). Read 2026-12-22: pending, active, error, awaitingInput, complete, stale, "visible to users". "Stale" is the one the others lack: an agent that went silent.
- "Blocked" means two opposite things: in Devin and in Claude Code's filter (`s:blocked` "lists everything waiting on you") it is waiting on the user; in trackers it is waiting on another ticket. Do not use the word alone.

#### F47. Products built on taking turns say whose turn it is
- [Gerrit, Attention Set](https://gerrit-review.googlesource.com/Documentation/user-attention-set.html) (living, since version 3.3). Read 2026-12-22. The page's first heading is "Whose turn is it?"; the dashboard's top section is "Your turn"; "The 'Waiting' column indicates how long the owner has already been waiting for you to act"; the card tells "whether, why and when a user was added"; mails begin with "Attention is currently required from:".
- [Atlassian, default service desk workflow](https://support.atlassian.com/jira-cloud-administration/docs/default-configurations-for-jira-service-management/) (living). Read 2026-12-22: "Waiting for Support" is "each time the customer/reporter is waiting for a response"; "Waiting for Customer" is when the agent "is waiting for a response from the customer/reporter". The state always names the one who must act.
- Evidence: documented products. For this UI: "Waiting for [name]" is the most used and clearest form for the state that is not yours. It names who, not what.

#### F48. The same six states, in the words of the products read
| The state | The words |
|---|---|
| Needs your answer | "Needs input" (Claude Code), "Your turn" (Gerrit), "Waiting for customer" (Jira Service Management), input required (A2A), awaitingInput (Linear) |
| Waits for approval | "Ready for review" (Claude Code), awaiting plan approval (Jules), "Review deployments" then "Approve and deploy" (GitHub, two buttons) |
| Checking | "Monitoring" (Statuspage, incident.io), "Evidence review" and "Final review" (US Veterans Affairs) |
| Shipped | "Completed" (Claude Code), "Done" (VS Code), "Resolved" (Statuspage), finished (Devin) |
| On hold | "On hold" (VS Code, for a hold and for a snooze), paused (Jules), suspended (Devin) |
| Blocked | blocked, for "waits for the user" (Devin, a filter of Claude Code); in trackers it is another ticket |
- Sources: the pages linked in F31, F37, F46 and F47. All read 2026-12-22, in part.
- Evidence: documented products, not studies.
- For this UI: take "Needs you", "Working", "Waiting for [who]", "Paused" and "Merged". "Checking" has no settled word, so say what is checked. Strength: strong as a custom.

### Stops, errors, and a platform's rules on words

#### F49. Developers pay for a badly worded error: reading it is as hard as reading code
- Source: [Barik and others, Do Developers Read Compiler Error Messages?, ICSE 2017](https://doi.org/10.1109/icse.2017.59) (2017). Read 2026-12-22: abstract only. Summary only.
- Rests on: "the difficulty of reading these messages is comparable to the difficulty of reading source code"; "difficulty reading error messages significantly predicts participants' task performance"; they take "13%-25%" of the task.
- Evidence: eye tracking, 56 students of software engineering.

#### F50. Developers want the way out; without one, they want the claim with its reason
- Source: [Barik and others, How should compilers explain problems to developers?, ESEC/FSE 2018](https://doi.org/10.1145/3236024.3236040) (2018). Read 2026-12-22: abstract only. Summary only.
- Rests on: "developers significantly prefer the error message that employs proper argument structure ... when neither offers a resolution, but will accept a deficient argument structure if it provides a resolution to the problem."
- Evidence: comparison by 68 professional developers, and Stack Overflow answers in seven languages.
- For this UI: a stop has one of two shapes. "Landing stopped: rebase conflicts in 2 files. Claude is fixing it." (a way out exists), or "Landing stopped: the check failed twice on the same test. Read the test." (claim, reason, next act). Never the log line alone. Strength: strong for this reader.

#### F51. What makes a message readable for programmers: length, jargon, sentence shape, common words
- Source: [Denny and others, On Designing Programming Error Messages for Novices, CHI 2021](https://doi.org/10.1145/3411764.3445696) (2021). Read 2026-12-22: abstract only. Summary only.
- Rests on: "several key factors significantly affect message readability: message length, jargon use, sentence structure, and vocabulary."
- Evidence: three experiments with novices.

#### F52. Apple's rules on words: few possessives, no "we", and an error that says what to do
- Source: [Apple Human Interface Guidelines, Writing](https://developer.apple.com/design/human-interface-guidelines/writing) (living). Read 2026-12-22. Opinion of a platform owner.
- "Use possessive pronouns sparingly"; "try not to switch perspectives"; avoid "we", because "it may be unclear who the 'we' in question refers to".
- An error says what to do, close to the problem, without blame: "Choose a password with at least 8 characters" and not "That password is too short".
- An empty screen: "Remember that empty states are usually temporary, so don't show crucial information that could then disappear."

### How far this was checked

On 23 December every quote of 15 characters or more was searched, by its exact letters, in the pages saved on 22 December and in the abstracts recorded that day.
- Every quote found: F1, F4, F6, F7, F8, F9, F10, F12, F13, F14, F15, F17, F18, F21, F23, F26, F27, F28, F29, F30, F33, F34, F36, F37, F38, F40, F41, F43, F45, F49.
- Some quotes not found: F3 (2 of 4), F5 (1 of 4), F11 (1 of 2), F16 (2 of 2), F20 (1 of 2), F22 (2 of 2), F24 (1 of 4), F25 (3 of 3), F31 (1 of 7), F32 (1 of 3), F35 (1 of 4), F39 (1 of 1), F42 (1 of 1), F44 (1 of 1), F46 (4 of 11), F47 (1 of 8), F48 (1 of 6), F50 (2 of 2), F51 (1 of 1), F52 (1 of 6). That does not prove them wrong: a table, a line break or a PDF can hide a sentence. They were not read again.
- Of these, F24, F48 and one string of F3 are visor's own wording and no quote. The sentence of F32 was found by hand in the saved page: only its quote marks differ. The rows of F46 were joined here with slashes. The abstracts of F16, F20, F22, F25, F39, F42, F44, F50 and F51 are cut in the record, so their quotes stay as they were copied on 22 December, not checked again.
- The five findings that carry the most (F1, F5, F27, F32, F34): the sentence that each rule rests on is in the saved page. In F5 the figure of 238 words a minute was not found again, the 17% was.
- No quote long enough to search: F2, F19.
- The search proves the words, not the reading of them. No page was opened again on 23 December. The numbers of the studies known by their abstract only were not checked in the papers.
- The words that visor uses today come from its code. How often each one shows was not measured.

## Popular beliefs the evidence does not support

- **"Passive sentences are slower to read."** They were read faster. What gets lost is who did it (F3).
- **"Experts want the expert words."** Lawyers understood and remembered the plain version better (F10, F11).
- **"Plain English means short Germanic words."** Not for a French speaker (F18).
- **"A definition on hover repairs a hard word."** It had no effect on how hard the text felt (F13).
- **"A visible chain of steps tells people where they are."** Most did not see it, and its removal changed nothing (F29, F30).
- **"Say that all is normal, and people are reassured."** By itself it does little (F42).
- **"Clear writing gives better decisions."** It gives speed and fewer misreadings. The one test on decisions found no gain (F16).
- **"A well written warning is understood."** Google's was not. The look of the safe choice did the work (F39).
- **"Readers understand all of a sentence of 8 words and 90% of one of 14 words."** The figure is given to the American Press Institute everywhere, and one search found no original study. Do not quote it.
- **"A verb on the button cuts errors."** Every guide says so, and one search found no controlled test. It rests on convention and on EU law (F34 to F36), not on a measure.

## Ideas for this UI

1. **The covered-button check.** A check prints every committing button alone on a blank page and refuses a label that is only "Accept", "Agree", "Confirm", "Go", "OK" or "Yes". (F34, F38)
2. **A lint for status lines.** At most 6 words and 40 characters; under one heading, no two example rows open on the same two words; no state opens on a verb of command. The plugin already refuses log prose in its plain lines (`logProse`), so the place for it exists. (F1, F2, F7, F27)
3. **The calm line with a receipt.** "Nothing needs you. 12 tasks, GitHub and Slack read at 14:32", and the source that fails takes the line over. (F41, F42, F45)
4. **The question is the row.** The row and the notification show the first words of the question itself, so the person knows on the phone if they can answer it now. (F46)
5. **One sentence, used three times.** The session writes the point of its report once, in 40 characters. The row, the notification and the first line of the report show that same sentence. (F7, F8, F15, F23)
6. **The state is said once.** In a group the heading says it. Out of the group the row takes it back as its first words. (F46)

## Found and not used

- NN/g, [UI Copy](https://www.nngroup.com/articles/ui-copy/) (2019-03-03) and [Show Numbers as Numerals](https://www.nngroup.com/articles/web-writing-show-numbers-as-numerals/) (2007-04-15): opened, their text was not read again for this file, so nothing rests on them. The examples here use digits.
- [Prometheus, Watchdog runbook](https://runbooks.prometheus-operator.dev/runbooks/general/watchdog/) (undated): an alert that fires all the time, so that its silence shows a fault. A good model for rule 7, but its words were not read again.
- [GitHub, commit signature verification](https://docs.github.com/en/authentication/managing-commit-signature-verification/about-commit-signature-verification) (living): a "vigilant mode" that also marks what is not verified. Near to "Not checked", read in part only.
- USWDS [Step indicator](https://designsystem.digital.gov/components/step-indicator/), Veterans Affairs [Button labels](https://design.va.gov/content-style-guide/button-labels), Vercel [Deployments](https://vercel.com/docs/deployments) (all living): opened, nothing in them changes a rule above.
- Trudeau (2012) and later surveys on plain language for clients and judges: summary only. They measure preference in law; F10 and F11 measure understanding.
- Martinez and others, Cognition (2022): the earlier study behind F11, summary only.
- Traver, [On Compiler Error Messages](https://doi.org/10.1155/2010/602570) (2010): principles without a test; F49 and F50 have data.
- Clark and Chase (1972) on negation: a "not" takes longer to verify. Summary only, and no study on interface text was found. It would speak against "Not checked", but an absence that nobody says is missed (F44).
- Titone and others (2011), Krogh (2022) on words shared by two languages: laboratory tests on single words; F18 is nearer. Gerritsen and others (2007) on plain English for Dutch readers: the page refused the read.
- Black and Moran (1982), Barnard and others (1982) on command names, Madden and Zwaan (2003) on verb forms: only the titles were found.
- An A/B test of checkout buttons (Insound, 2013) and MECLABS on "order" against "request": sales pages, no confidence level, summary only.
- Four papers on the oversight of coding agents ([2609.24234](https://arxiv.org/pdf/2609.24234), [2606.05391](https://arxiv.org/pdf/2606.05391), [2605.11495](https://arxiv.org/pdf/2605.11495), [2611.10058](https://arxiv.org/pdf/2611.10058), all 2026): searched for findings on words only, none used. They belong to the fields on supervision and trust.
- ServiceNow's reasons for "On hold" (awaiting caller, change, problem, vendor) and Docusign's "Action Required" and "Waiting for Others": summary only, they agree with F47.
- Two last searches, on the dark cockpit and on "You're all caught up" messages, were started and their results never read.

## What stays open

- No study was found that compares the words themselves: "Needs you" against "Needs input", or a verb on a button against "OK". A cheap own test: show twelve rows for five seconds, then ask which ones need you.
- "Merge into main" for a task that lands on main with no pull request: is "merge" true enough there?
- "Paused" for both a hold and a date: it saves a word, and it may hide that one of them comes back by itself.
- "Goal" or "Intent": "intent" is rare in English (F19) but close to a French word (F18). The two findings pull apart, "Goal" is the plainer one.
- The belief in "Nothing needs you" was studied in medicine and in simulators, never with developers.
