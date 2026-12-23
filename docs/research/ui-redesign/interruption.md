# Interruptions, task switching and coming back

- **Asked:** when visor interrupts at once and when it waits, what the first screen holds on return, whether a count or a badge costs attention, and what a notification must say.
- **Read:** 22 and 23 December 2026.
- **How much:** 46 sources in their own text, in part (the passages that carry the claim, its method and its limits), and 9 by summary only. Each finding says which.

Checked again on 23 December 2026: a script looked for 136 quotes and key numbers in the downloaded texts and found 121. A second look
settled the sentence in F25 and one row of the table in F35. Not found again, so they stand on the reading of 22 December: the three
times in F8, the sentence on hourly batches in F27, the priority split in F30, six other numbers of the table in F35. Numbers outside
that check, such as the percentages in F40, were not looked up again.

## What it means for visor

The rules are drawn from the findings by inference. F1, F3, F14, F16, F21, F26, F31 and F32 are about people and AI agents. The rest
is about interruptions in general.

1. **The page a person comes back to is one card in a fixed order.** (1) The question, with its verb. (2) "On plan, one question" or
   "Off plan". (3) What they asked for, in one line. (4) What changed since they last looked. (5) The one result or picture that
   decides it. (6) The answers. Parts 1 to 4 hold at most 400 characters together, so they fit on a 390 px phone before any scroll. The
   log of what Claude did, the links and the versions sit one press behind. A question can take seconds. A finished report takes a
   minute or two even in the best layout tested (98 s against 136 s), so give it the whole page.
   (rests on F1, F2, F3, F4, F13, F14; strong for the order, weak for 400, which is one product's cap)
2. **A row that waits, failed or stalled looks different from a row that works, and calm carries a time.** The difference is in colour
   and in word. "Nothing needs you. Read 14:32." is written only after a check, with its clock. A reassuring line that never changes is
   worse than none. (rests on F4, F5; strong)
3. **The question is the title of the push.** Title, at most 80 characters: the question or the act, by name. Body, at most 180: the
   task, Claude's own answer or the strongest proof with what was not checked, and what happens if they do nothing. No client name, no
   command, no ticket text: a lock screen shows it. The press on it opens that question, not the top of the task. People give it 3 to
   12 seconds. (rests on F3, F38, F40, F41; strong)
   - "Which date format for the export?" / "Export page. Claude would take ISO dates. Its work stands still until you answer."
   - "Accept the login fix?" / "3 of 3 lines met. Not checked: a real phone. Nothing else waits on it."
   - "Landing stopped: retry, or send it back?" / "Photo upload. The same check failed 3 times. 2 tasks wait for main."
4. **Say what changed on the thing that changed, in at most three lines.** "Plan: step 3 dropped." Never a dot, a "new" tag or "5
   updates". When nothing changed: "Nothing changed since 14:10." No activity panel beside the task.
   (rests on F2, F7, F8; strong for naming it, medium for no panel)
5. **Hold a new ask until the person ends something.** While they read or type in a card, nothing new rings, moves or reorders. The next
   ask comes up after their press. An ask of the speed Now waits 2 minutes at most, the others as long as it takes.
   (rests on F22, F23, F24, F25, F26; strong for the moment, medium for the 2 minutes)
6. **Three speeds, set in code from four facts, never from the agent's words.** The facts: does it get worse while it waits, does it hold
   other tasks, does the session stand still, does a named person wait. (rests on F16, F17, F19, F22, F23, F30, F31, F32; strong that asks
   must be graded, weak for which ask goes where: no study assigned them)

   | What comes | Speed | What the person gets |
   |---|---|---|
   | A failure that gets worse or holds other tasks: a landing stopped on the repo's turn, a live system broken after a landing | Now | A push at once, even in quiet mode, and first place in the list |
   | A question the session cannot work without: a decision, an interview question, a heavy plan, a Go | Next | Held to their next press, then one push, if nothing else of theirs waits already (rule 10) |
   | A failure that stops one task, once Claude's own tries are spent | Next | The same, with a verb (rule 8) |
   | A question while the work goes on | List | No push. The row says "work goes on". It leaves by itself when it solves itself |
   | A finished report, an answer to agree | List | No push. It comes up after their next press, or in the next summary (rule 11) |
   | An outward act ready to press: open, post, send, merge | List | The same. Next, when a named person waits on it |
   | A failure Claude is fixing, a step done, work landed, a decision the chief took | Never | No push. The row changes, the page holds it |

   Test of the rule: when more than 1 ask in 20 is Now, the rule for Now is wrong.
7. **One count in the whole window, in words, for what needs the person.** First line of the task list and of the Overview: "2 need you",
   then the first question itself, open. At zero, the sentence of rule 2 and no "0". No badge on Reviews or Messages, none on running or
   finished work: what waits there joins the one list. The number changes only when an ask comes or goes. A badge is an order to look: on
   a Settings icon it raised first presses from 1.2% to 10.3%. The sight of a small steady count is no proven cost, so it need not be hidden.
   (rests on F13, F29, F35, F36; strong for the pull, medium for the words, which no study compared with a number)
8. **A failure is an ask with a verb, in the same list as the other asks.** Its first word is the act: "Choose", "Sign in", "Retry". It is
   never a line in a feed. While Claude is on it, the row says "Claude is fixing it" and asks nothing. (rests on F5, F17; medium)
9. **A one-way act is never decided from the push, and its press comes after its text.** For a Go, an open, a post, a message and a merge the
   push opens the card with the exact text or command on top and the press under it. That press never sits where the last press was. For a
   choice that a revert undoes the opposite holds: the press is in view at once. (rests on F15, F32, F38; medium)
10. **The list rings once.** A push goes out when the list goes from empty to one ask. While an ask already waits, further ones join in silence.
    One ask never rings twice, and an ask that was answered or solved takes its push away. Never more than one ring in 10 minutes. Only Now breaks
    this. One device rings, the one in use. (rests on F30, F33, F37, F38, F39, F41; strong for one ask, one ring; weak for the empty list, which is untested)
11. **Three fixed summaries a day, and a silence that says what it holds back.** For example 9:00, 13:00 and 17:00, sent only when something
    waits: "3 wait on you, the oldest 2 h: which date format?". The notification switch offers "Only what gets worse" before "Off", and the list
    then says "Quiet. 2 wait. Next summary 13:00." (rests on F21, F27, F28; medium: phone users and office mail, not agents)
12. **One strong mark a screen.** One filled press, on the first thing to do. A small dot or a bolder weight does not bring a person back. The
    proof of a screen change is one still of the whole screen, at least 240 px high, before any recording. (rests on F6, F10; medium)

**Where findings pull apart**

- *Fast or safe.* F13 and F16 say make it quick. F15 says a fast return makes errors. The line between them is whether a revert undoes it (rule 9).
- *Show the changes or not.* F7 and F9 are for, F8 is against. The difference is whether the person has other work on the screen. Hence three lines
  inside the card and no panel (rule 4).
- *Batch or tell.* F27 finds three a day best, F28 finds no gain in stress or phone use, F16 finds that work waits for a look. Hence batch by what the
  wait costs, not by the clock alone (rules 6 and 11).
- *Content or moment.* F40 says the content decides, F22 and F26 say the moment does. Both rules stay (3 and 5).

**Today** (code at commit 68b3eca): an item notifies once as it enters On you, every kind alike, on all devices at once
(`domains/tasks/notify.ts#onYouItem`). Its title is the task's name and its body the move (`#createNotifier`), so "Approve or send back the plan" can be
neither decided nor dismissed. Two pages carry a badge (`app/ReviewsPage.tsx#useReviewsBadge`, `app/MessagesPage.tsx#useMessagesBadge`). Keep: one item,
one notice, silence for a task that is set aside, and the notice that comes again only when the item left and came back.

## Findings

### What a screen shows on return, so a decision is picked up in seconds

#### F1. A screen built from results and the reasons behind them is understood better and faster than a summary of activity
- Claim: people who come back to long agent work understand more, in less time, when the screen shows outcomes and rationales
  (what now exists, why it took that shape, what changed since) than when it shows a good running summary of what the agent did.
- Source: [From Traces to Work Representations (PARSE), arXiv 2612.01143](https://arxiv.org/abs/2612.01143), 1 December 2026.
  Read 2026-12-22.
- Rests on: within-subject study, N=34. Hit rate on understanding questions 0.73 against 0.64 (p=.014), false alarms unchanged
  (0.16 against 0.17). "Their reading time per visit decreased from 136.1 s to 98.1 s". Correct items per minute 0.81 against
  0.59 (p<.001). The baseline was already strong: a periodic summary with links to the same evidence.
- Evidence: controlled experiment (preprint).
- Limits: paid online participants with AI experience, not developers; replayed runs of about 30 minutes; two everyday tasks;
  they could not act on the agent. Workload did not differ (52.1 against 48.3), and some found the richer view busier.
- For this UI: the task page opens on the result and its reason, never on a log of steps. "What Claude did" is the detail behind.
- Strength: strong for the shape, fair for the size of the gain.

#### F2. On return people ask three questions, and versions and links are the part they value least
- Claim: the three questions are what was done that matters to my ask, which judgments shaped it, and what changed while I was
  away; the summary and the filter by part of the task are the most useful features, links and version history the least.
- Source: [PARSE, arXiv 2612.01143](https://arxiv.org/abs/2612.01143), 1 December 2026. Read 2026-12-22.
- Rests on: figure 1 names the questions ("What has been done that is relevant to what I asked for?", "What judgments got the
  agent work into that shape?", "What changed while I was away?"). Usefulness out of 7: narrative summary 5.88, subtask filter
  5.85, rationale cards 5.47, outcome cards 5.44, links 5.00, version history 4.85.
- Evidence: ratings inside the same experiment (weaker than its measured results). Limits: as F1.
- For this UI: one sentence of state, then the results, then the decisions taken. History and relations stay one press away.
- Strength: fair.

#### F3. A better overview does not by itself give a better judgment
- Claim: a dashboard that says which agent needs you raises awareness a lot, and does not raise the person's control, their
  success at redirecting an agent, or their trust in the output.
- Source: [ParallelPilot, arXiv 2609.33113](https://arxiv.org/abs/2609.33113), 27 September 2026. Read 2026-12-22.
- Rests on: within-subject, N=16. "I noticed when agents finished or needed me" 3.63 to 6.19 out of 7 (q<.001); sense of
  switching instead of progressing 3.81 to 2.25 (q=.002); tickets done 5.69 against 4.19 of 6 (q=.028). But "My interventions
  redirected the agent" 3.94 to 4.13 (not significant) and "I felt in control" 3.94 to 4.31 (not significant). The authors ask
  for "a clear path from summarized status to the code, decisions, and evidence needed for judgment".
- Evidence: controlled experiment (preprint) by a tool vendor's research group.
- Limits: 16 people from one company's research and engineering staff, 15 of them beginners or "somewhat experienced" at parallel
  coding; 20-minute blocks; about three agents at the peak. The authors say the short blocks may understate the cost of getting
  back. Before the study, 15 of the 16 said that they had difficulty reconstructing the agents' decisions, 14 found switching
  sessions mentally taxing, and 11 missed status changes.
- For this UI: the row that says "waits on you" is half of the work. The page it opens must hold the evidence for that decision.
- Strength: strong (the closest experiment to visor).

#### F4. "Which agent is where" is the easy part; the goal, the relevant change and the next action are the hard part
- Claim: coming back splits in three: the process still runs, I find the right work, I rebuild the goal, the change and a
  sensible next step. Session lists solve the second and leave the third open.
- Source: [Omo, arXiv 2611.27107](https://arxiv.org/abs/2611.27107), 20 November 2026. Read 2026-12-22.
- Rests on: "a session list tells you which agent is where, but not what it was asked to do, what it changed, or what to tell it
  next". Also "Treat status as a prompt, not a verdict. Our own 'working' label outlived the agent's completion".
- Evidence: opinion of two builders from their own use; the study is planned, not run.
- For this UI: a test for each screen of a waiting task: within one look, can the reader state the goal, say what changed, and give
  the next instruction? It is also a warning against a status word that nothing checks.
- Strength: fair as a test, weak as proof.

#### F5. A calm status line that never changes is worse than none
- Claim: a quiet side display with text and a fixed colour did no better than plain chat, and it reassured people wrongly; a
  colour that changes with the state cut the errors that stayed.
- Source: [Sidekick, arXiv 2607.17527](https://arxiv.org/abs/2607.17527), UIST 2026 (preprint 20 July 2026). Read 2026-12-22.
- Rests on: N=30. Scores: changing display 162.6, side text 138.9 (p=.001), chat 148.3 (p=.079, not significant). Errors left:
  1.31 against 2.32 and 2.51. "the unchanging color might create a false sense of security"; one participant: it "made it seem
  everything was fine".
- Evidence: controlled experiment. Limits: one agent at a time, spreadsheet and arithmetic, minutes long; the good display had
  several parts (colour, thumbnail, voice), so no part is proven alone. One participant found it too busy.
- For this UI: a row that waits, fails or stalls must look different from a row that works. "All calm" must be a checked state
  with its time, never the default look.
- Strength: strong for "a failure must change the picture".

#### F6. A cue about the last step helps only when it is plain to see
- Claim: after an interruption, an obvious mark on the last action speeds the return; a subtle one is no better than none.
- Source: [Huh, what was I doing? Trafton, Altmann and Brock, HFES 2005](https://www.interruptions.net/literature/Trafton-HFES05.pdf),
  2005. Read 2026-12-22.
- Rests on: 44 students, three groups. "participants in the blatant condition resumed their task faster than participants in the
  other two conditions. Furthermore, a subtle environmental cue was no better than no cue at all." The plain cue was a red arrow at
  the last click; the subtle one was the cursor left in place.
- Evidence: experiment. Limits: interruptions of 30 seconds, a military planning game, a gain of seconds. The same paper reports
  that Czerwinski (2000) and Cutrell (2001) found "little to no benefit" of a marker on total time.
- For this UI: the place to act is marked by one strong thing (one filled button, one coloured row), not by a small dot or a bold
  weight. One mark a screen: a second one takes the effect away (my inference, not tested there).
- Strength: fair.

#### F7. Name what changed, sorted, tied to the thing itself. A mark that only says "something changed" makes people guess wrong
- Claim: after an absence, a short list that names each change beats a replay, and beats bare markers.
- Source: [Recovery from interruptions to a dynamic monitoring task, St. John, Smallman and Manes, HFES 2005](https://www.interruptions.net/literature/St_John-HFES05b.pdf),
  2005. Read 2026-12-22.
- Rests on: 35 people in five groups watched an airspace of 50 aircraft with blank periods. The table of named changes was "57%
  faster than Baseline", with zero misses and the fewest errors. The plain replay was "worse than every other tool, including
  Baseline". Markers without a name "produced more errors than any other tool": people "had to guess the identity of many
  changes". Users kept using the replay all the same.
- Evidence: experiment by the makers of the table. Limits: seven people a group; the only task was to report changes; 2005.
- For this UI: on return, say the change in words on the object it touches ("plan: step 3 dropped"), never a dot, a "new" tag or an
  "updated" count alone. A replay of the session is not a way to catch up.
- Strength: strong for "name it", fair for the setting.

#### F8. But an extra panel of all changes slows the return when the person has real work to do
- Claim: the same kind of change table, added beside a busy task, made recovery slower.
- Source: [Decision support and vulnerability to interruption, Hodgetts and others, Int. J. Human-Computer Studies 79](https://www.interruptions.net/literature/Hodgetts-IntJHumComputStud15.pdf),
  2015. Read 2026-12-22.
- Rests on: 62 students in three groups. First action after the interruption: 2.15 s with no
  tool, 2.57 s with the change table, 2.95 s with the timeline (p=.01). "their mere presence on the screen actively impaired
  performance". The authors' reason: the table "lists all changes occurring (critical or otherwise)"; they ask for a filter that
  puts the most important first, and for the information inside the main view, not beside it.
- Evidence: experiment with eye tracking. Limits: a time-pressured military game, novices, seconds.
- For this UI: no "what changed" panel beside the task. Two or three changes that bear on the decision go in the card itself; the
  rest stays behind one press. This is the evidence against a separate activity feed.
- Strength: fair (two studies, opposite results, and the difference is whether the person has something else to do).
- Re-check 2026-12-23: both sentences were found again in the paper's text. The three times were not.

#### F9. Across lab studies, help on return works: faster and much more accurate
- Claim: aids for interruptions, taken together, raise accuracy on the main task a lot and shorten the return by a medium amount.
- Source: [Effects of interventions to reduce the negative consequences of interruptions, Guo and others, Applied Ergonomics 97](https://doi.org/10.1016/j.apergo.2021.103506),
  2021. Summary only (the abstract, read 2026-12-22).
- Rests on: 33 lab experiments with 49 interventions: accuracy "(standardized mean difference (SMD) = 1.03, P = 0.001)", resumption
  lag "(SMD = -0.51, P < 0.001)". The effect varies with the type of aid and of task.
- Evidence: meta-analysis. Limits: lab tasks; the abstract does not say which aids won.
- A close neighbour: [Supervisory-level interruption recovery, Sasangohar, Scott and Cummings, Applied Ergonomics 45](https://doi.org/10.1016/j.apergo.2014.02.005),
  2014, summary only: supervisors of a simulated team of drone operators recovered "faster and more accurately" with an interactive
  timeline of events on a side display. This one goes against F8.
- For this UI: worth building, and worth testing on the real screen, since the form decides whether it helps (F7, F8).
- Strength: strong that help matters, silent on which.

#### F10. A still picture of the result brings back the context better than a recording
- Claim: people rebuild what they were doing from one full-screen still; a video feels better and is less accurate.
- Source: [Using Visual Histories to Reconstruct the Mental Context of Suspended Activities, Rule, Tabard and Hollan, Human-Computer Interaction](https://www.interruptions.net/literature/Rule-HumComputInteract17.pdf),
  2017. Read 2026-12-22.
- Rests on: answers to videos were "only 0.17 times as likely, 95% CI [0.04, 0.67], as those prompted by images to achieve higher
  accuracy ratings", though people tended to rate the video memories as stronger. Full screens were recognised at 240 px high,
  crops at 370 px.
- Evidence: field recording of six people over two weeks (210 hours). Limits: six people; their own past screens, not an agent's.
- For this UI: the proof of a UI change leads with one still, whole, at a readable size; the recording sits behind it.
- Strength: fair.

#### F11. People do not remember what they left open, they only tend to go back to it if they meet it again
- Claim: unfinished work has no special place in memory; what holds is the pull to finish it once it is there.
- Source: [Interruption, recall and resumption: a meta-analysis of the Zeigarnik and Ovsiankina effects, Humanities and Social Sciences Communications](https://www.nature.com/articles/s41599-025-05000-w),
  2025. Read 2026-12-22.
- Rests on: "We found no memory advantage for unfinished tasks but found a general tendency to resume". Ratio of recalled
  unfinished to finished tasks 0.99 over 38 publications; about 67% of interrupted tasks were resumed when people had the chance
  (21 publications).
- Evidence: meta-analysis. Limits: small lab tasks, many old studies.
- For this UI: the list has to hold every open decision, because the head will not. A decision that leaves the screen is lost.
- Strength: strong.

#### F12. A short plan for the return, written before leaving, frees the attention for what comes next
- Claim: people who note where they stopped and what they will do next carry less of the old task into the new one.
- Source: [Tasks Interrupted, Leroy and Glomb, Organization Science 29(3)](https://ideas.repec.org/a/inm/ororsc/v29y2018i3p380-397.html),
  2018. Summary only (the abstract, read 2026-12-22).
- Rests on: "A ready-to-resume intervention, in which one briefly reflects on and plans one's return to the interrupted task,
  mitigates this effect such that attention residue is reduced". Four studies.
- Evidence: experiments. Limits: I did not see the sizes; the plan was made by the person, and here visor would write it.
- For this UI: when a person leaves a half-read decision, the card keeps what they had opened or typed, and says so on return.
- Strength: fair for the principle, unproven when the machine writes the note.

#### F13. What the closest product does: one line on return, and an answer without opening the session
- Claim: Claude Code writes a one-line recap for a person who comes back, and lets them answer from the list.
- Sources: [Interactive mode, Session recap](https://code.claude.com/docs/en/interactive-mode.md) and
  [Agent view](https://code.claude.com/docs/en/agent-view.md), Claude Code documentation, undated (copies fetched 2026-12-22).
  Read 2026-12-22.
- Rests on: the recap "generates in the background once at least three minutes have passed since the last completed turn and the
  terminal is unfocused, so it's ready when you switch back", is capped at 400 characters and is never shown twice in a row. The
  peek panel shows "the exact question it's asking, above the reply input", "how long the session has been waiting on you", and
  "Most of the time the peek panel is enough and you don't need to open the full transcript". Sessions that need the person sit on
  top; one that waits shows its question in the row itself.
- Evidence: product documentation, no measured effect.
- For this UI: the row of a waiting task shows the question, not its state. The recap is ready before the person arrives.
- Strength: fair (convention, not proof).

#### F14. Two kinds of return: a question on the agreed path is cheap, a wrong turn is dear
- Claim: how much a developer must rebuild depends on why the agent came back.
- Source: [Theory of Developer Momentum, Starr, Mann and Storey, arXiv 2610.24935](https://arxiv.org/abs/2610.24935), 18 October 2026.
  Read 2026-12-22.
- Rests on: "the degree of re-orientation differed depending on whether the agent was surfacing a decision that needed
  clarification along the intended path, or had gone down a wrong path and the developer needed to understand what happened". One
  developer waits about 15 minutes for the agent, then has to re-orient. On notes: "the quality of notes determines how easy or
  difficult it is to resume the task", and the good ones hold what I was doing and what I was going to do next.
- Evidence: interviews with 12 professional developers and eight feedback talks (grounded theory, preprint). Limits: few people
  on agents; each remark is one person's.
- For this UI: the card says at once which of the two it is. "On plan, one question" opens on the question. "Off plan" opens on what
  was agreed, what happened instead, and the choice.
- Strength: fair.

#### F15. A return that is too fast makes errors; a pause before the costly act removes them
- Claim: slowing the first step after an interruption lowers the errors.
- Sources: [Recovering from an interruption, Brumby, Cox, Back and Gould, J. Exp. Psychology: Applied 19(2)](https://doi.org/10.1037/a0032696),
  2013, summary only (abstract read 2026-12-22), and [Momentary interruptions can derail the train of thought, Altmann, Trafton and
  Hambrick, J. Exp. Psychology: General](https://www.interruptions.net/literature/Altmann-JExpPsycholGen14.pdf), 2014, read
  2026-12-22.
- Rests on: a 10-second block after the interruption "led to a significant reduction in resumption errors because the lockout
  prohibited fast, inaccurate task resumptions". And interruptions "averaging 2.8 s long ... doubled the rate of sequence errors";
  at 4.4 s they tripled it.
- Evidence: lab experiments. Limits: data entry and a step-by-step task, students.
- For this UI: "in seconds" is right for what a revert undoes. For a one-way act (merge, post, send), landing from a notification must
  not put the button under the thumb before the evidence is on the screen. Not a timer: an order on the page.
- Strength: fair.

### When to interrupt at once, and when to batch

#### F16. Work waits for a look, not for a hard decision
- Claim: in a real team of two people and up to nineteen agents, most waiting decisions were simple once seen; the delay was that
  nobody had looked.
- Source: [Getting a Grip, arXiv 2611.00689](https://arxiv.org/abs/2611.00689), 31 October 2026. Read 2026-12-22.
- Rests on: "most waiting decisions were simple once seen, such as an approval or the order of two tasks. They waited for a person
  to attend to them." 45 release chains spent 148 hours waiting for the human-run coordinator's checks, a mean of 3.3 hours each,
  while the deployment step took a median of eight minutes.
- Evidence: four-week field study of one team that built the tool it reports on (preprint).
- Limits: one team, the authors are the operators.
- For this UI: simple asks are answerable from the list or the notification itself, without a page. The first number to lower is the
  time from "asked" to "seen".
- Strength: strong for the direction, one team only.

#### F17. A failure sent as news waits for hours; the same thing sent as a request is acted on
- Claim: how a message is typed decides whether it is acted on.
- Source: [Getting a Grip, arXiv 2611.00689](https://arxiv.org/abs/2611.00689), 31 October 2026. Read 2026-12-22.
- Rests on: "the recipient acted within four hours after at least 97% of requests but after only 84-88% of informs. A failure
  report sent as an inform instead of a request left the failure unattended for 11.5 hours."
- Evidence: field record, 7,457 messages. Limits: recipients here are mostly agents, not people; one team.
- For this UI: a failure that needs a person is an ask with a verb, in the same place as the other asks, never a line in a feed.
- Strength: fair.

#### F18. Fewer questions cost little; the quality of a question counts as much as the number
- Claim: a limit of one to three questions a task keeps most of the result, and a question the agent could have answered itself is
  what makes a person tired.
- Source: [Ask Less, Ask Better, arXiv 2610.24411](https://arxiv.org/abs/2610.24411), 17 October 2026. Read 2026-12-22.
- Rests on: "limiting agents to one to three questions reduces user-attention cost by 36-73% while keeping 86-94% of the task
  reward". Checking each question against the user's earlier answers cut a further 13%. People agreed with the cost measure on
  which conversation took more effort 75% of the time; the number of questions alone did worse.
- Evidence: benchmark with simulated users, cost checked by human annotators (preprint).
- Limits: customer service tasks, not software; no real user was interrupted. The abstract's 86-94% is of total reward: of the
  extra reward that asking brings, the limits keep only 49-80%.
- For this UI: one question per card, with what was already looked up in one line, so the reader sees that it had to come to them.
- Strength: fair.

#### F19. Ask early when other work can go on, and take the question back when it solves itself
- Claim: an agent with other work to do does better to ask early; a question it can withdraw is cheaper; and no score computed
  task by task gives the best order in which a person must answer.
- Source: [When Should AI Agents Ask?, arXiv 2610.41129](https://arxiv.org/abs/2610.41129), 30 October 2026. Read 2026-12-22.
- Rests on: "which question the human should answer first depends on all waiting questions, so no ranking computed agent by agent
  is optimal". "Interfaces should let agents keep working and searching after they ask, and should let them withdraw questions
  that they resolve themselves."
- Evidence: mathematical model and simulation; no person took part. The authors add that people "often check in for a session,
  answer several questions at once", which their model leaves out, and that "questions should be ready when a session starts".
- For this UI: an ask says whether work goes on without the answer or stands still, and a question that solved itself leaves the
  list with a trace. The order puts first what holds up the most.
- Strength: fair (a model, not people).

#### F20. Checks in the middle beat one check at the end, mostly because they catch early errors
- Claim: a few well-placed confirmations are faster and preferred over one at the end.
- Source: [When Should Users Check?, CHI 2026, arXiv 2510.05307](https://arxiv.org/abs/2510.05307), April 2026 (v4 15 September 2026).
  Read 2026-12-22.
- Rests on: N=48. "81% of participants preferred our intermediate confirmation approach", task time 13.54% shorter (228.86 s
  against 264.70 s). The gain is for early errors (about 29%), about 2% for middle ones, and late errors cost 4.5% more.
- Evidence: controlled experiment. Limits: tasks of four minutes, watched live; nobody was away or doing other work.
- For this UI: a check on the intent and the plan pays most; a check just before the end pays least. It supports few, early asks.
- Strength: fair.

#### F21. People already improvise their own timers, because nothing tells them when to look
- Claim: developers with several agents set alarms and keep notes to know when to return, and carry the open tasks in their head.
- Source: [Developers as Managers of AI Agents, arXiv 2610.33588](https://arxiv.org/abs/2610.33588), 24 October 2026.
  Read 2026-12-22.
- Rests on: 11 professional developers, about 15 hours observed. "[I] set [myself] 10-minute timers because I forget to check in
  on certain results of my tasks." "in the back of my mind, I'm like, oh, did that review process finish, then I have to switch
  back." Switches ranged from 0 to 101.6 an hour; nine of the 11 had median runs on one task under three minutes. One had 13
  tasks and said "only three of them are like in my brain".
- Evidence: workplace shadowing and interviews (preprint). Limits: 11 people, 90-minute sessions; the paper does not show that
  agents caused the switching.
- For this UI: the promise to keep is "if it needs you, it will reach you; if nothing reaches you, nothing needs you". It takes the
  timer and the open loop off the person.
- Strength: strong for the need, not for a remedy.

#### F22. The same interruption costs much less a few seconds later, at the end of a step
- Claim: moving an interruption to the boundary between two tasks removes most of its harm.
- Source: [On the need for attention-aware systems, Bailey and Konstan, Computers in Human Behavior 22](https://interruptions.net/literature/Bailey-CHB06_1.pdf),
  2006. Read 2026-12-22.
- Rests on: interrupted in the middle, people "require from 3% to 27% more time to complete the tasks, commit twice the number of
  errors across tasks, experience from 31% to 106% more annoyance, and experience twice the increase in anxiety than when those
  same peripheral tasks are presented at the boundary". "deferring presentation for a short time, i.e. just a few seconds, can lead
  to a large mitigation".
- Evidence: experiment, 50 people. Limits: tasks of 15 to 50 seconds, students; twice the errors means 2 in 10 tasks against 1.
- For this UI: the moment a person ends something (presses a decision, closes a task) is the cheapest moment to hand them the next
  ask. Offer the next one there, and nowhere in the middle of reading a plan.
- Strength: strong.

#### F23. A short, bounded wait is enough: most busy moments end within one or two minutes
- Claim: holding an alert until the person is free, with a fixed longest wait, removes most alerts that land on a busy person.
- Source: [Balancing Awareness and Interruption, Horvitz, Apacible and Subramani, UM 2005](https://www.erichorvitz.com/bdef_studies.pdf),
  2005. Read 2026-12-22.
- Rests on: 113 people, 4,803 busy moments: "The mean duration of the busy sessions was found to be 43.12 seconds", and "a great
  majority of busy situations transition to free situations within 1 to 2 minutes". Replayed on two people's email, a wait of at
  most 4 minutes cut alerts in busy moments from 20 to 4 and from 80 to 0.
- Evidence: field logs and a replay, by the authors of the method. Limits: "busy" was set by rules; the replay covers two people;
  nobody lived with it in this paper.
- For this UI: two speeds only. Now, for what gets worse while it waits. Everything else at the next free moment, with a promise of
  the longest wait. No machine learning is needed for it.
- Strength: fair.

#### F24. Relevant and at a boundary: both count
- Claim: alerts held to a natural break frustrate less, and alerts about the work in hand frustrate less than others.
- Source: [Effects of Intelligent Notification Management, Iqbal and Bailey, CHI 2008](https://www.interruptions.net/literature/Iqbal-CHI08.pdf),
  2008. Read 2026-12-22.
- Rests on: 16 people. Frustration 3.59 for relevant against 4.98 for general news, out of 7 (p<.001). Relevant alerts at a break
  were answered in 3.07 s against 4.08 s (p<.056, just short of significance). For diagram editing, a medium break beat an
  immediate alert (2.6 against 4.5). For programming the trend was the same but not significant.
- Evidence: experiment. Limits: small; the effect was not proven for programmers.
- For this UI: group what waits by the task the person is already in. While they are in a task, its own next question can come up;
  another task's question waits for the boundary.
- Strength: fair.

#### F25. Letting the person choose the moment works best, unless seconds matter
- Claim: of four ways to interrupt (at once, negotiated, through a broker, on a schedule), the one where the system announces and
  the person decides when gave the best work overall.
- Source: [The Scope and Importance of Human Interruption, McFarlane and Latorella, Human-Computer Interaction 17](https://www.interruptions.net/literature/McFarlane-HCI02.pdf),
  2002. Read 2026-12-22.
- Rests on: "negotiation was the best solution for all measures of user performance except where small differences in the
  timeliness of handling the interruptions is critical. In this case, the immediate solution is best."
- Evidence: the review reports the first author's own experiment (published apart in the same year; I read the review's account).
  Limits: a computer game task; accuracy and speed over minutes.
- For this UI: the default is an announced ask that waits, never a dialog that takes the screen.
- Strength: strong as a default.

#### F26. Developers take a proactive message after a commit, and wave it away in the middle
- Claim: timing decides whether a developer accepts help that they did not ask for.
- Source: [Developer Interaction Patterns with Proactive AI, Kuo and others, IUI 2026, arXiv 2601.10253](https://arxiv.org/abs/2601.10253),
  15 January 2026. Read 2026-12-22.
- Rests on: 15 professional developers, five days, 229 messages: "interventions at workflow boundaries (e.g., post-commit) achieved
  52% engagement rates, while mid-task interventions (e.g., on declined edit) were dismissed 62% of the time".
- Evidence: field study by a tool vendor. Limits: the two kinds of message differ in content as well as in timing (155 after a
  commit, 39 after a declined edit), so timing alone is not proven; active users fell from 18 to 8 over the five days.
- For this UI: the same rule as F22, seen on developers at work.
- Strength: fair.

#### F27. Three fixed deliveries a day felt best; every hour did nothing; none at all made people anxious
- Claim: batching helps when the batches are few, foreseeable, and come with a way through for the urgent.
- Source: [Batching smartphone notifications can improve well-being, Fitz and others, Computers in Human Behavior 101](https://static1.squarespace.com/static/57a40c19414fb54f51f8095f/t/614a55faa7b89e25f4e48ad1/1632261627146/2019+Fitz+Batching.pdf),
  2019. Read 2026-12-22.
- Rests on: 237 people for two weeks, at random. Three times a day: inattention lower (d=-0.65), more sense of control (d=0.58),
  more feeling of being productive (d=0.57), but also more fear of missing a notification (d=0.68). "The hourly batching condition
  did not differ from the control". No notifications at all: more anxiety (d=0.56) and no better attention.
- Evidence: field experiment. Limits: phone users in India, all apps, self-reports.
- For this UI: silence has to be trusted. A quiet mode states what still gets through, and says when the next look is due.
- Strength: fair (phones of the general public, not a developer's agents).
- Re-check 2026-12-23: the sample of 237 was found again, the sentence on hourly batches was not, in these words. The paper in F35 reports the
  three-a-day result the same way.

#### F28. Against batching: no drop in stress for email, and no effect of turning notifications off on phone use
- Claim: the benefit of batching is not general.
- Sources and what they rest on:
  - [Email Duration, Batching and Self-interruption, Mark and others, CHI 2016](https://www.microsoft.com/en-us/research/wp-content/uploads/2016/06/Email20Duration20Camera20Ready20submission3-1.pdf),
    2016, read 2026-12-22: 40 information workers, 12 workdays, sensors: "despite widespread claims, we found no evidence that
    batching email leads to lower stress". People who check by their own choice felt more productive on heavy email days than those
    who follow notifications.
  - [(Dis)engagement by design, chapter 2, Dekker](https://pure.uva.nl/ws/files/318963945/Chapter_2.pdf), the trial is from 2024
    and the thesis from 2026, read 2026-12-22: preregistered trial, 205 people: turning notifications off "did not affect
    smartphone behavior (i.e., checking frequency and screen time)", and raised the fear of missing out.
  - [Notifications and Awareness, Iqbal and Horvitz, CSCW 2010](https://www.microsoft.com/en-us/research/?p=157638), 2010, summary
    only: people see notifications as "passive awareness rather than a trigger to switch tasks", and turning them off made "some
    users to self interrupt more".
- Evidence for batching from the workplace: [Ohly and Bastin, Journal of Occupational Health 65](https://doi.org/10.1002/1348-9585.12408),
  2023, summary only: 247 people, one day without notifications from communication apps was "beneficial for performance and reducing
  strain", less so for people who fear missing out. And [24 hours without push notifications, Pielot and Rello](https://arxiv.org/abs/1612.02314),
  2017, read 2026-12-22: 30 volunteers felt less distracted and more productive, and less connected.
- For this UI: do not take the signal away; make it right. Removing it moves the cost to checking.
- Strength: strong that "off" is not the answer.

#### F29. Checking on your own costs more than being told
- Claim: a person who breaks off by their own choice loses more than one who is interrupted at a similar moment.
- Sources: [Interrupt me, Katidioti and others, Computers in Human Behavior 63](https://www.interruptions.net/literature/Katidioti-ComputHumBehav16.pdf),
  2016, and [Task Interruption in Software Development Projects, Abad and others, EASE 2018](https://arxiv.org/abs/1805.05508), 2018.
  Both read 2026-12-22.
- Rests on: two experiments (28 and 21 people): "self-interruptions made participants complete the main task slower than external
  interruptions"; "the decision to self-interrupt takes about 1 s"; the time to resume was the same. In 4,910 recorded tasks of 17
  professional developers, "self-interruptions (i.e. voluntary task switchings) are more disruptive than external interruptions",
  while most of the 132 developers asked believed the reverse.
- Evidence: experiments and a log study. Limits: the experiment's cost is one second each; the log study is correlation.
- For this UI: "look when you like" is not free. The case for a trustworthy signal is that it ends the checking.
- Strength: fair.

#### F30. In control rooms, few alarms are urgent, and one each ten minutes is the pace a person can handle
- Claim: the alarm standards plan for about one alarm per ten minutes a person, and about 5% of alarms at the top level.
- Source: [Lead Process Safety Metrics, Alarm Rationalisation, IChemE Safety Centre](https://www.icheme.org/media/17392/lc-0151_21-lead-process-safety-metrics-alarm-rationalisation-final.pdf),
  November 2021, citing IEC, ISA and EEMUA. Read 2026-12-22.
- Rests on: "~1" alarm per ten minutes per operator as the target, above 2 is poor; three levels at "~80% low, ~15% medium, ~5%
  high"; when the top level holds more, "alarms are assigned wrong priority". An alarm is defined by needing an action.
- Evidence: industry guidance. Limits: control rooms, a person on duty who does only that.
- For this UI: a developer who also works has to get far less than that. If more than about one ask in twenty breaks through at once,
  the rule for "at once" is wrong. (`alarms.md` goes further.)
- Strength: fair by analogy.
- Re-check 2026-12-23: the priority split sits in a table that did not come out of the file as text, so it was not found again.

#### F31. Agents ask for everything in the same voice; the tool has to grade it, not the agent
- Claim: in the company that builds the agents, sessions stand still most of the time for a person, and each one asks with equal
  urgency.
- Source: [How employment is changing at Anthropic, Wilmers and others](https://www.anthropic.com/research/employment-at-anthropic),
  16 October 2026. Read 2026-12-22.
- Rests on: "Claude sessions amount to around 80% idly waiting for human input" in interactive sessions (wall clock minus the
  agent's working time). An engineer: "They're like, I need my juice box opened and it's an emergency that my juice box is opened.
  And that is voiced with the same level of concern as the one who has sliced their finger and is bleeding." One engineer "set up
  an agent chief of staff to triage agent requests".
- Evidence: the company's own telemetry and interviews. Limits: one company, its own product; the 80% counts a session left open
  while its owner sleeps or works elsewhere, so it is not a measure of delay that matters.
- For this UI: the level of an ask comes from fixed facts (can a revert undo it, what stands still, what gets worse by waiting),
  never from the words of the agent.
- Strength: strong for the need of grading, weak for the number.

#### F32. When developers want an agent to stop: production, unclear instructions, leaving the plan, running over
- Claim: people want a check-in where they have seen agents go wrong, and those points form a short list.
- Source: [From Delegation to Action Approval, Wu and others, arXiv 2611.10058](https://arxiv.org/abs/2611.10058), 6 November 2026.
  Read 2026-12-22.
- Rests on: 203 developers asked. 65% want a check-in before changes to critical, production or security-sensitive code; 57% when
  the instructions are ambiguous. Those who had seen changes beyond the request more often want one when the agent leaves the
  original plan (59% against 34%), and those who had seen overruns when time or tokens pass what was expected (63% against 20%).
  But 61% of the ones who review code with care "still often approved at least one type of agent action without close review".
- Evidence: survey (preprint). Limits: what people say, not what they do; recruited online.
- For this UI: these four fit the closed list of asks. The last number is the warning: each needless approval teaches the press.
- Strength: strong for the list.

#### F33. A repeated reminder is worth less each time
- Claim: the more reminders come at once, and the more of them are repeats, the fewer are accepted.
- Source: [Effects of workload, work complexity, and repeated alerts on alert fatigue, Ancker and others, BMC Medical Informatics and Decision Making 17:36](https://doi.org/10.1186/s12911-017-0430-8),
  2017 (erratum 2019). Summary only (the abstract, read 2026-12-22).
- Rests on: 112 clinicians, 2010 to 2013. "Likelihood of reminder acceptance dropped by 30% for each additional reminder received
  per encounter, and by 10% for each five percentage point increase in proportion of repeated reminders." No effect of workload by
  itself, and no fading over time for a new alert.
- Evidence: records of real use (cohort, correlation). Limits: medicine; reminders, not questions that hold up work.
- For this UI: do not remind. An ask that waits gets older in its place in the list, it does not come again.
- Strength: fair.

#### F34. People set a notice aside for the same day, rarely for later
- Claim: a deferred notice is wanted back within hours, or the next morning.
- Source: [Snooze! Investigating the User-Defined Deferral of Mobile Notifications, Weber, Voit, Auda, Schneegass and Henze, MobileHCI](https://www.interruptions.net/literature/Weber-MobileHCI18.pdf),
  2018. Read 2026-12-22 in part, numbers checked again 2026-12-23.
- Rests on: "79.26% of the notifications were posted, snoozed and re-triggered on the same day", 16.54% the next day, 4.20% over several days.
  Median 274 minutes. "a deferral of more than two days was an exception". 463 notices were set aside more than once, three times in the median.
- Evidence: field study, 295 users of an Android app over a year, and 16 people interviewed. Limits: the app's preset times may have shaped the
  answers, as the authors say. Private messages and reminders, not decisions about work.
- For this UI: Defer offers "Later today" and "Tomorrow morning" first, a date last.
- Strength: fair.

### Does a visible count or badge cost attention

#### F35. A badge pulls the first press, whatever it sits on
- Claim: a badge decides where people go first, even on things they would not open otherwise.
- Source: [Driven by notifications, Bartoli and Benedetto, PLOS ONE 17(6)](https://doi.org/10.1371/journal.pone.0270888), 30 June
  2022. Read 2026-12-22.
- Rests on: 1,009 people saw one phone screen of fifteen apps with one badge and pressed where they would go first. With the badge
  against without: Settings 10.3% against 1.2%, Calendar 17.7% against 0.8%, a work chat app 18.5% against 0.6%, a messenger 79.7%
  against 38.2% (all p<.001).
- Evidence: experiment, large sample, people in Italy. Limits: a picture, a single press, no work under way; the badge always said
  1; the authors work for an agency.
- For this UI: a badge is an order to look. Give it to the asks only. A badge on news, on finished work or on a count of running
  tasks sends the person to the wrong place first.
- Strength: strong.
- Re-check 2026-12-23: the sample and the Settings row were found again. The other rows were not looked up again.

#### F36. A badge in view does not reliably lower working memory
- Claim: the mere sight of a badge beside the work did not hurt memory in the better tests.
- Source: [Are Social Media Notifications Distracting?, Wiradhany, Pócs and Baumgartner, Experimental Psychology](https://doi.org/10.1027/1618-3169/a000625),
  2024. Read 2026-12-22 (the open copy at the University of Amsterdam).
- Rests on: "The presence of social media logos with notification badges adversely affected change detection performance in
  Experiment 1, but not in Experiment 2 or 3." The two that found nothing were the better controlled ones (206 and 70 people).
- Evidence: three experiments. Limits: an unknown person's badge, which means nothing to the reader; a one-second memory test.
- For this UI: against the belief that any visible count drains the mind. A small steady count is not the harm; the pull to open it
  (F35) and a count that changes for no reason are.
- Strength: fair.

#### F37. A notice can cost attention even when nobody opens it
- Claim: in two lab studies, receiving a notice hurt the task at hand without any look at it.
- Sources: [The Attentional Cost of Receiving a Cell Phone Notification, Stothart, Mitchum and Yehnert](https://doi.org/10.1037/xhp0000100), 2015, and
  "Attention hijacked", Fournier and others, seen through [press text](https://www.psypost.org/new-psychology-research-reveals-the-cognitive-cost-of-smartphone-notifications/),
  undated. Summary only, both (search results of 2026-12-22, no paper opened).
- Rests on: 166 students: notices that nobody answered "can significantly damage performance on a demanding attention task". 180 students: one notice
  slowed a colour-word task for about seven seconds, most when it felt personal.
- Evidence: lab experiments. Limits: students, seconds, private messages. The search found no replication of the first.
- For this UI: a ring is paid for whether or not it is opened. Keep it for Now and for the first ask in an empty list.
- Strength: weak here, as neither paper was opened.

### What a notification must hold, to be decided from or safely ignored

#### F38. The platform's own rules: say it in a glance, act without opening, never repeat, never overstate
- Claim: Apple's guidance fixes most of what an ask on the phone must look like.
- Sources: [Notifications](https://developer.apple.com/design/human-interface-guidelines/notifications) (last change logged 24
  October 2023) and [Managing notifications](https://developer.apple.com/design/human-interface-guidelines/managing-notifications)
  (undated, copyright 2026), Apple Human Interface Guidelines. Read 2026-12-22.
- Rests on:
  - "Avoid sending multiple notifications for the same thing, even if someone hasn't responded."
  - "Create a short title if it provides context", with "a headline, event name, or email subject"; don't repeat the app name.
  - Up to four buttons "to perform actions without opening your app"; "Avoid providing an action that merely opens your app";
    "Prefer nondestructive actions. If you must provide a destructive action, make sure people have enough context".
  - Four levels: passive, active, time sensitive, critical. Time sensitive only for "an event that's happening now or will happen
    within an hour". "Build trust by accurately representing the urgency of each notification."
  - Do not put private information in it; give a plain text for when previews are hidden.
- Evidence: platform standard, no measured effect.
- For this UI: title = the question ("Merge the login fix?"), body = the one fact that decides it plus what happens if they wait,
  buttons = the answers. An act that cannot be undone gets no button in the notification: it opens the card (my reading of "enough
  context").
- Strength: strong (it is what the phone enforces and what people expect).

#### F39. One ask, one notification: the repeat of the same text is a known fault in the closest product
- Claim: when an agent stops, works a little and stops again on the same question, the person must not hear about it twice.
- Source: [Agent view re-sends a background session's notification, claude-code issue 104926](https://github.com/anthropics/claude-code/issues/104926),
  25 October 2026. Read 2026-12-22.
- Rests on: "The desktop notification arrives a second time with identical text ... though nothing about the session changed." The
  asked behaviour: "Each row should get one notification for each new state or new text."
- Evidence: a public bug report with steps, open on the day I read it; one reporter.
- For this UI: the key of a notification is the ask, not the session's state. The same ask never sounds twice; an ask that was
  answered or solved takes its notification away.
- Strength: strong as a rule for the build, weak as evidence about people.

#### F40. What the message says matters more than when it comes
- Claim: people accept or wave away a notification for its content; "I was busy" is rarely the reason.
- Sources:
  - [Effects of Content and Time of Delivery on Receptivity to Mobile Interruptions, Fischer and others, MobileHCI 2010](https://www.interruptions.net/literature/Fischer-MobileHCI10.pdf),
    2010, read 2026-12-22: 11 people, two weeks of text messages: "receptivity to an interruption is influenced by its content
    rather than by its time of delivery". Interest, relevance and actionability all counted.
  - [My Phone and Me, Mehrotra and others, CHI 2016](https://pure-oai.bham.ac.uk/ws/files/29196179/Mehrotra_2016_CHI.pdf), 2016,
    read 2026-12-22: 20 people, thousands of real notifications. Reasons to dismiss: not urgent 43%, not important 41%, not useful
    38%, busy 20%. From seeing it to opening or dismissing it took 3.3 seconds for a partner's message, and 12 seconds for the
    slowest kind of sender.
- Evidence: field studies. Limits: small groups, private messages; Fischer notes that their "good times" were not checked to be
  good, so timing is not disproved (F22 is the better test of timing).
- For this UI: the text has between three and twelve seconds. The first words must say what is asked and of which task; "a task needs you" fails
  the test, since it can be neither decided nor dismissed.
- Strength: strong that content decides.
- Re-check 2026-12-23: the sentence of 2010 and the samples were found again. The percentages and the seconds were not looked up again.

#### F41. What bb lets a plugin send: two short texts and one link, on every device at once
- Claim: the host fixes the size and the reach of each notice.
- Source: the documentation that ships with bb's push-notifications plugin, undated, no web page. Read whole 2026-12-23.
- Rests on: "The title is cut to 80 characters and the body to 180." A click opens the thread. A plugin's notice goes to every channel that is on. The
  setting that rings the device in use first, and the others 90 seconds later, does not hold for it. A thread that is read closes its notices on the
  other devices. It names no button, no sound and no level of urgency.
- Evidence: documentation. Limits: not tested, and bb's code was not read.
- For this UI: rules 3 and 10 can be built today. One device first, an urgency level, answers inside the notice, and taking a notice back when an ask
  solves itself need bb.
- Strength: strong as a limit.

### How long a return takes, by the better studies

#### F42. "23 minutes to refocus" is a misreading: it is how long the work was left, not how long the mind needs
- Claim: the popular number measures the time before people went back to the interrupted work, with other work done in between.
- Sources: [No Task Left Behind?, Mark, Gonzalez and Harris, CHI 2005](https://www.ics.uci.edu/~gmark/CHI2005.pdf), 2005, and the
  interview where the number appears, [Too Many Interruptions at Work?, Gallup Business Journal](https://news.gallup.com/businessjournal/23146/too-many-interruptions-work.aspx),
  8 June 2006. Both read 2026-12-22.
- Rests on: the paper: "When people did resume work on the same day, it took an average length of time of 25 min. 26 sec (sd=54
  min. 48 sec.)" and before that they "worked in an average of 2.26" other activities. The interview: work "was resumed, on
  average, in 23 minutes and 15 seconds, which I guess is not so long". 77% (paper) or 81.9% (interview) was resumed the same day.
- Evidence: field observation of 24 information workers (paper); an interview (the number itself). Limits: 2005, offices, people
  shadowed for three days. The spread is twice the mean, so an average says little.
- For this UI: never quote 23 minutes. What the study does show is a chain: after an interruption people do two other things first.
  A return screen has to compete with those, so it must say in one line where to go back to.
- Strength: strong as a correction.

#### F43. After an alert, 10 minutes on the diversion and 10 to 15 more before focused work, in the best field log
- Claim: an alert costs far more time than the answer to it, and people do not notice.
- Source: [Disruption and Recovery of Computing Tasks, Iqbal and Horvitz, CHI 2007](https://www.interruptions.net/literature/Iqbal-CHI07.pdf),
  2007. Read 2026-12-22.
- Rests on: 27 people logged for two weeks: "nearly 10 minutes on switches caused by alerts, and spent on average another 10 to 15
  minutes (depending on the type of interruption) before returning to focused activity on the disrupted task". 27% of the
  suspended tasks took more than two hours to be taken up again. People were "largely unaware" of it.
- Evidence: field log of one company's staff. Limits: the spread is large (means of 16 min 33 s with a standard deviation of 27
  min); "resumption" is worked out from window activity; email and chat of 2007.
- For this UI: the cost of one interruption is the chain it opens, not the ten seconds of the answer. An ask must be answerable
  where it arrives, and must send the person back.
- Strength: strong for "minutes, not seconds", weak for any exact number.

#### F44. Programmers rarely start again within a minute, and are quick only when they return to the exact place
- Claim: getting back into code takes several minutes most of the time.
- Source: [Resumption Strategies for Interrupted Programming Tasks, Parnin and Rugaber, ICPC 2009](https://sites.cc.gatech.edu/reverse/repository/resumptionstrategies.pdf),
  2009. Read 2026-12-22.
- Rests on: 10,000 recorded sessions of 85 programmers: "only 10% of the programming sessions have coding activity start in less
  than a minute, only 7% of the programming sessions involve no navigation to other locations prior to editing". In about 30% the
  first edit came after more than 30 minutes. When they went on in the last edited method, 35% started within a minute, but that
  was possible in 17% of the sessions.
- Evidence: field log. Limits: a session starts after a break of 15 minutes or more, so it measures long breaks; the first edit
  is not the moment of understanding; it is about writing code, not about deciding on somebody else's work.
- For this UI: bring the person back to the exact place, and expect that the place alone is not enough: they look for context first.
- Strength: fair.

#### F45. Short interruptions make people faster and more stressed, not slower
- Claim: in a controlled test, interrupted people finished sooner with no more errors, and paid in stress.
- Source: [The Cost of Interrupted Work, Mark, Gudith and Klocke, CHI 2008](https://www.ics.uci.edu/~gmark/chi08-mark.pdf), 2008.
  Read 2026-12-22.
- Rests on: 48 people; 20.31 and 20.60 minutes with interruptions against 22.77 without (p<.05), same errors, shorter messages.
  Stress 9.46 and 9.13 against 6.92 out of 20, frustration 6.63 and 6.48 against 4.73.
- Evidence: experiment. Limits: mostly students, simple email answers, an interruption every two minutes.
- For this UI: "interruptions slow you down" is not the argument. The cost that holds up is strain, and the thinner answer.
- Strength: fair.

## Popular beliefs the evidence does not support

- **"It takes 23 minutes to refocus."** That number is how long the work was left alone, with other work done in between (F42).
- **"Unfinished work stays on your mind."** Recall is the same for finished and unfinished tasks. Only the pull to resume is real (F11).
- **"Batch everything and stress drops."** Not for email, and a batch each hour changed nothing. Three a day helped in one trial (F27, F28).
- **"Turn notifications off."** People check as often as before, and fear to miss something (F27, F28).
- **"I am better off when I look by myself."** Breaking off by one's own choice cost more than being told (F29).
- **"An activity feed helps you catch up."** A replay was worse than nothing, and a panel of all changes slowed people with work to do (F7, F8).
- **"A calm status line does no harm."** It made people feel safe while errors stayed (F5).
- **"Any count in view drains the mind."** Not in the better tests. The harm is the pull to open it (F35, F36).
- **"Interruptions make you slow."** In a controlled test people were faster, and more stressed (F45).

## Ideas for this UI

1. **"If you do nothing."** Each ask ends on one line that says what silence costs: "Work goes on with ISO dates, you can take it back", "Stands still
   since 14:10", "2 tasks wait for main". It lets a person decide, or leave it with a clear mind, and it gives the order of the list. (F16, F19, F38, F40)
2. **"Next, here."** After a press the next ask takes the same place, with "1 more" and "Stop here" beside it. A one-way act breaks the rhythm on purpose: its
   text comes on top. (F15, F22, F24, F26)
3. **"Where you were."** A half-read card keeps its place, its choice and the typed words, and opens on "You stopped at choice 2 of 2. Nothing changed
   since." (F6, F7, F12)
4. **"Solved without you."** A question that a session answers by itself says so for one look, "Solved: used ISO dates", then leaves. (F11, F19)
5. **"Quiet, with a promise."** The switch reads "Only what gets worse. Next summary 13:00." in place of a bell with a line through it. (F21, F27, F28)
6. **"Asked to seen."** visor keeps, in its record and not on a screen, when each ask was raised, first seen and answered. It is the test of rules 6, 10 and 11
   on the one person who matters. (F16)

## Found and not used

Opened by an earlier agent on 22 December. For this list only the title and the opening were read again.

- [AgentLens](https://arxiv.org/abs/2604.20279), 2026: how a phone agent shows itself while it works, not when it asks.
- [Comparing Human Oversight Strategies for Computer-Use Agents](https://arxiv.org/abs/2604.04918), 2026, and [Overseeing Agents Without Constant Oversight](https://arxiv.org/abs/2602.16844), 2026: oversight, for `supervisory.md` and `trust.md`.
- [The Work Behind Delegation](https://arxiv.org/abs/2609.24234), 2026: a framework from 19 developers, descriptive. One of them keeps a file of next steps to "remind you what's going on", which agrees with F12.
- [Project Progress Desk](https://arxiv.org/abs/2611.13287), 2026: a demo its authors use themselves, with no test on others.
- [Waypoint](https://arxiv.org/abs/2611.36197), 2026: a plan reviewed in parts, for `decision-card.md`. [MemoSync](https://arxiv.org/abs/2611.24165), 2026: what agents remember, another question.
- [Switch-SWE](https://arxiv.org/abs/2611.02017), 2026: tests agents that switch tasks, not people.
- (Im)Paired Programming, Beyond Productivity, and Does Working with AI Agents Change How Developers Code, Test, and Review (all 2026 or undated): understanding, mental load and habits with AI help, not interruption.
- [Counting the Wait](https://arxiv.org/abs/2602.04138), 2026: displays of waiting time, for `time-and-flow.md`.
- [Assistance or Disruption?](https://arxiv.org/abs/2502.18658), 2025: a proactive programming assistant in the lab. F26 is closer to real work.
- [Student programming with and without notification suppression](https://arxiv.org/abs/2605.22657), 2026: students and their phones. A 2025 paper on opportune moments (Frontiers in Psychology): general phone use.
- Reducing Interruptions at Work (FlowLight), 2017: colleagues who interrupt, not tools. Breaking the Flow, 2024: short lab tasks, no rule for the timing of an ask.
- Resumption Lag and the Role of Cues, 2004, Improving Recovery from Multi-task Interruptions, 2005, Getting back up to speed, 2006, and Oasis, 2010: earlier or longer forms of F6, F7 and F24.
- Evaluating Cues for Resuming Interrupted Programming Tasks, 2010: only the abstract page opened. About writing code.
- Chain Reactions, 2016, and [Class Imbalance and Order](https://arxiv.org/abs/1609.02171), 2016: the order of small paid tasks, for `triage.md`.
- The Sky Is Not the Limit, 2016, and [Multitasking Across Industry Projects](https://arxiv.org/abs/2006.12636), 2020: how many projects a person holds, for `supervisory.md`.
- Human Attention as the Bottleneck When AI Tools Multiply in Clinical Work: an unreviewed preprint in medicine. Managing Multi-Agent Research Systems, 2026: a workshop paper on a dashboard, which visor is not.
- Measuring AI agent autonomy in practice (Anthropic), 2026: how often users step in, for `trust.md`.
- Posts by Osmani, Rios, Jarrahi, DX, EM360Tech, DEV and two newsletters: opinion or second hand. The papers behind them are F3, F16, F21 and F31.

Found by search, not opened:

- Kushlev and Dunn, 2015: checking email three times a day lowered daily stress. It goes against the first study in F28.
- Okoshi and others: faster answers at breaks in activity, with about 680,000 users. It would support F22 at scale.
- "Brain fry" (BCG and Harvard Business Review, March 2026): a survey whose pages did not load.
- Sign-in pushes and approval fatigue (Microsoft, CISA): would bear on rule 9. The search was cut off.
- People who pick easy tasks first (KC and others), and two papers on small tasks whose pages did not load: for `triage.md`.
- WCAG 2.2, criterion 2.2.4, on interruptions a user can postpone: agrees with rules 5 and 11, text not read again. Android's grouping of notices: bb decides that.

## What stays open

- No study was found that compares a number, a dot and a sentence in a work list. Rule 7's words are a design choice.
- No experiment tells people with many agents at once against at the end of a step. F26 is the nearest, and its messages differed in content too.
- Which ask gets which speed (rule 6), the 2 minutes (rule 5) and the three summaries (rule 11) need a test on real use: two weeks of asked, seen, answered.
- Whether "the list rings once" (rule 10) lets an ask grow old unseen. If asks wait longer for a look than today, drop it.
- What bb would have to add: one device first, a level of urgency, answers in the notice, a notice taken back.
- Not checked: how the first words of a title show on a locked phone, and whether bb lets a plugin set the number on the app's icon.
