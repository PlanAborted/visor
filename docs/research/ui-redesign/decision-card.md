# The shape of a decision on a screen (decision-card)

Asked: the best order of question, context, options, effects and evidence on one decision; options as rows, cards or columns, and how much text each may hold; whether an option may be pre-picked; what friction protects a one-way act; approval fatigue with coding agents from 2024 to 2026, and the display that lowers it; how much context a one-minute decision needs.
Read on 22 and 23 December 2026, by three agents in turn.
Sources behind the findings: 53. Opened: 46 (web pages whole; papers in part: abstract, method, results, limits). By abstract only: 7. "What stays open" says which numbers were checked a second time and which were not.

## What it means for visor

Strongest first. A number marked (own) is this file's arithmetic or choice, not a source's.

1. **Ask a person to judge a whole, never a step.** The same users turn down 39% of plans and 3% of single commands. Testers caught 13.6% of planted dangerous commands: about 17% early in a session, about 5% after 50 prompts. So the asks stay these: the intent, the plan, a choice that is theirs, the report, the one-way act. One ask is drawn and counted once, wherever it shows. The Overview holds one number, "asks today", with yesterday's beside it: a rise is a fault of visor, not more work for the person. (rests on F31, F32, F35, F18; strong)
2. **A one-way act's card has five parts, in this order, none of them folded.** (a) "You asked:" and the person's own words, quoted, or "You did not ask for this. The session proposes it." (b) The act as three to five lines of label and exact value: What, Where, To whom, Changes, Cost. Never "and 2 others". The command stays visible as code. (c) "Not checked:" and what. (d) Right above the button, one sentence that says what will have happened: "After this press, everyone who follows the ticket reads this comment, in your name." (e) The button, with the act and its target: "Post the comment", "Merge into main". Never Go, Answer, Confirm or OK. Today the card ends on "Press Confirm to answer: Go.", which names neither the act nor its effect (`read/presses.ts#answerConfirm`). (rests on F1, F4, F25, F30, F38; strong, on one young study)
3. **The effect is a fact with a number, never a risk word.** Write "deletes 3 tables on staging, no backup", not "medium risk": a cue of the risk was on the screen in 100 of 109 misses. The ask comes before the first step that cannot be undone, not at the last one: in a plan, that step's row carries the words "cannot be undone". A plan also has one line "Not in this plan:", as a protective step left out is what people miss. (rests on F33, F32; strong)
4. **A card of a kind they know opens with what is new in this one.** First line under the title: "New in this one: the migration was not tried on a copy." What was not verified, then what the session decided alone, then what differs from the last report: three lines at most (own). A card that looks the same each time is passed the same way each time: the same reviewers approved 27.9% of agents' pull requests at first and 42.4% later, with 22% fewer comments. (rests on F34, F35, F24, F37; medium: the wear is measured, the cure is not)
5. **Nothing is picked when a card opens. The word "Recommended" stays.** Of visor's two habits the interview's is right. The pre-pick on a decision card, a plan choice and a switch card goes, and first of all on a choice that a revert does not undo: today such a card opens with the recommendation picked, and two presses on one button pass it (`app/TaskMove.tsx#DecisionBody`). To win the press back, a press on an option row IS the answer when the choice can be taken back, with "Answered: B. Undo" in the same place for 10 seconds (own, inside Gmail's 5 to 30). Then the card is one line, and the options that lost are gone. On a plan the rows only mark, and Approve says "2 choices left" until each is picked. (rests on F20, F3, F13, F15, F28, F43; medium: the size of the pull is disputed, and nothing read here says a pre-pick improves a choice)
6. **On a one-way act the first press lands on the target, the second on the verb.** Two presses. Today a Go takes three (pick Go, Answer, Confirm), none touches the target, and the last two fall on the same spot, so a double tap passes both. The "Where" line is a row of its own, at least 44 px high: "staging, account ending 4821: press to confirm the target". Pressing it shows sentence 2(d) and lights the button 2.5 seconds later. "Not now" is live all the time. A changed command or draft clears the first press. Typing the target's name is for one class only: data destroyed with no copy. (rests on F22, F23, F24, F25, F30; medium: handling the target beats a plain yes, 41% against 16% fewer errors, but a press on the target row itself was never tested)
7. **A question card reads: question, why now, options, proof, press.** The question is the first and largest line, one sentence in the person's words and not the code's, ending in a question mark. Under it, one line says what hangs on it. Then the options, one line of proof, the press. What the question rests on, the brief, pictures and code come after, one press away, and open beside the card on a laptop. Today the grounds stand between the question and its options. One question at a time, with "2 of 3" as the only progress. (rests on F2, F3, F5, F6; medium)
8. **One hundred words (own) before the press, and one line of them says what is missing.** A slower reader, for example in a second language, takes about 34 seconds for 100 words, which leaves 26 of a minute to judge. The split (own): question 16, why now 14, three options of 18 each, proof and gap 16. The rest is one press away. People with half of the facts feel as well informed as people with all of them, so the gap is written: "Not checked: ...", in the size of the proof, always there. (rests on F41, F40, F1, F37; medium, as the number is arithmetic)
9. **Options are two or three rows, one under the other: a name and one effect.** Name: 4 words at most (own). Effect: one sentence of 14 words at most (own), with no link in it. The same parts stand at the same place in each row. Under the rows, after the word "or": "You choose", and a line for the person's own words. A table, with options as columns, only when a heavy choice's options differ on the same three or four facts: 3 columns on a laptop, 2 on a phone, 5 words a cell (own). Never cards side by side. A picture sits in its own option's row, one size for all. One real option and a "no" is not a choice: the session owes a second real way. (rests on F7, F8, F9, F10, F11, F42, F45; medium)
10. **The recommendation is one word on the option, and its reason is a contrast.** "Recommended. Rather than B: it keeps the old links working." Never "because it is the best". With no reason, the card says "No recommendation: this one is your taste." On a heavy choice, one line says what speaks against it. A one-way act shows none. visor's guess of the person's own answer stays hidden until they answered, as today, and no line ever says they chose wrong. (rests on F16, F17, F15, F12, F14, F19; medium)
11. **"No" has two presses: "Not now" and "Another way".** The second opens the note line, and the words go to the session. Both are as easy to reach as the yes, and neither waits or asks twice. Today's Go card has one "No". (rests on F38, F27; medium: developers ask for it, nobody measured it)
12. **Three weights, and nothing else may look like the heaviest.** Can be taken back: one press. Words sent in the person's name: one press on the verb, then "Sends in 10 s. Undo" in the same place, in the stead of a second press. A real system, money, data or main: the two presses of rule 6. A routine decision never gets a second press, as the heavy one keeps its power only by being rare. (rests on F26, F24, F28, F39; medium: no experiment compares an undo window with a confirm)

Where the findings pull apart:
- **Show the recommendation at once, or after the answer?** At once, wrong advice is followed more (59% against 44% under time pressure, F13). After, people follow good advice less too, decide no better, and like it least (F12, F14, F21). So: show it at once, do not pick it, and put a fact they can check beside it (F5).
- **How strong is a pre-pick?** 27 points in one meta-analysis; an effect of 0.12, anywhere from 0 to 0.43, in another that corrects for unpublished studies (F20). Dropping it costs one press, which rule 5 wins back.
- **Lock or touch?** After 20 repeats people noticed a changed text in 87% of cases when they retyped it, 60% with a five-second lock, 55% with a swipe over it, 21% with a plain dialog (F24). The lock was falling, the two touches were not. Rule 6 joins a touch and a short lock: nobody tested the pair.
- **Fewer asks, or more checks on the way?** Each ask makes the next yes worse (F31, F35), yet one check at the end is slower and less liked than a few on the way (F44). So: few asks, each just before the step that costs most to redo.
- **Does the joined sentence always help?** Not when the harm ran through several steps: 7 of 30 bad requests passed with it and without it (F1). So the facts above it stay.

## Findings

Entries read on 22 December stand as they were written that day, some longer than the others. Entries read on 23 December are new.

### 1. The order of question, context, options, effects and evidence

Short answer, for a one-way act: the user's own words, the exact act (what, where, to whom), one sentence that joins them into
what will have happened, the way to the proof, then the buttons right under that sentence. For a question: the question, what
hangs on it, the options with the effect of each, then the proof one press away.

#### F1. An approval that opens with the person's own words and ends on the joined effect halves the bad yeses, in half a minute
- Source: [Hossain et al., When a Permitted Action Completes a Forbidden Workflow: Designing Consequence-Oriented Approval for LLM Agents](https://arxiv.org/abs/2611.28454), arXiv, 21 November 2026.
- Rests on table 2 (bad requests approved / good requests approved / understood / median time):
  - a usual prompt with a short description: 55.0% / 91.7% / 57.1% / 16.3 s
  - plus the exact arguments: 43.3% / 90.0% / 67.9% / 23.4 s
  - plus the person's original words and a log in time order: 32.5% / 87.5% / 76.7% / 38.6 s
  - the same facts, joined: 24.2% / 85.8% / 81.7% / 33.2 s
- Its four principles: "Restate the user's intent" (the original words, first, verbatim); "Bind to the exact action" (tool, object, recipient "as recorded by the monitor rather than paraphrased by the agent", checked again if they change); "Compose the consequence" (one statement "directly above the decision buttons"); "Keep every claim checkable" (evidence opens from the claim, "show evidence gaps as gaps").
- Read 2026-12-22. Evidence: between-subjects experiment, 80 people, 960 decisions, a preprint.
- Limits: 20 volunteers for each screen, not preregistered, half of the requests were bad (in life few are). The gain from 32.5% to 24.2% is not certain (-7.9 points, 95% CrI -19.7 to 3.8); the gain from adding the facts is most of the drop. When the harm ran through several steps, the joined sentence did not help (7 of 30 on both screens).
- For this UI: this is the anatomy of the Go, open, post and merge cards, top to bottom. The sentence above the button says what will have happened ("after this press, everyone in the channel reads this message"), not "are you sure". What was not checked is one of its lines.
- Link: strong (approving an agent's acts), though one young study.

#### F2. The question goes first: told what matters before they read, people learn it better in no more time
- Source: [McCrudden, Schraw, Kambe, The Effect of Relevance Instructions on Reading Time and Learning](https://doi.org/10.1037/0022-0663.97.1.88), Journal of Educational Psychology 97(1), 2005.
- Rests on (abstract): "relevance instructions increased learning for relevant segments without increasing reading time"; the same passages "were learned less well and took longer to read when nonrelevant".
- Summary only (abstract through an open index, 2026-12-22). Evidence: two experiments, students, science and story texts.
- Limits: learning from a text, not a work decision.
- For this UI: the question, in plain words, is the first line and the largest one. The brief, the pictures and the code come under it, so each is read as an answer to that question. Today's habit of context first makes the person read it twice.
- Link: fair.

#### F3. One question on a page, "I do not know" as an answer, nothing preselected
- Source: [GOV.UK Design System, Question pages](https://design-system.service.gov.uk/patterns/question-pages/) and [Radios](https://design-system.service.gov.uk/components/radios/), living standard, undated pages.
- Rests on: "Asking just one question per question page helps users understand what you're asking them to do, and focus on the specific question and its answer"; "make sure it's clear to users why you're asking each question"; "allow users to answer 'I do not know' or 'I'm not sure'"; "Do not pre-select radio options as this makes it more likely that users will: not realise they've missed a question, submit the wrong answer"; an option's hint is "a single short sentence". For a question that needs explaining: a statement as the heading, the explanation, then the specific question right above the input.
- Read 2026-12-22. Evidence: a government standard built on its own user research; the pages give the rule, not the numbers.
- Limits: public forms filled once, not a daily tool.
- For this UI: one question at a time, with "2 of 3" as the only progress; each option has one short line; and an answer that hands it back ("You choose", "I need more") sits under the options, apart from them.
- Link: fair to strong.

#### F4. Show the act as facts with their exact value, never as a kind of act or a summary of values
- Source: [Agent Consent Patterns, Action Preview](https://agentconsent.dev/patterns/action-preview/), undated (2026).
- Rests on: "A generic confirmation ... asks the user to approve a category of action while the agent performs a specific one. That gap is where every consequential mistake lives"; "'To: Dana and 2 others' hides exactly the parameter most worth checking. Truncate long values behind a disclosure, never behind a paraphrase"; buttons "state the action ... not the assent".
- Read 2026-12-22. Evidence: opinion, reasoned; F1 gives it a number (55.0% to 43.3% when the exact arguments show).
- For this UI: the act card is a short list of label and value (To, Repo, Branch, Changes, Cost), and the button says the act ("Merge into main", "Send to the channel"), not "Go" or "Confirm".
- Link: fair.

#### F5. Proof lowers blind agreement only when checking it costs less than doing the work
- Source: [Vasconcelos et al., Explanations Can Reduce Overreliance on AI Systems During Decision-Making](https://arxiv.org/abs/2212.06823), CSCW, April 2023.
- Rests on: five studies, N = 731. Explanations did not cut wrong agreement on easy and medium tasks; they did on the hard one, where they made the check cheap. "Some of the null effects found in literature could be due in part to the explanation not sufficiently reducing the costs of verifying the AI's prediction."
- Read 2026-12-22. Evidence: experiments, four preregistered, one exploratory. Limits: finding the way out of a maze.
- For this UI: what sits next to a decision is a thing the eye settles in seconds (a picture before and after, a number, the three lines that changed, the test that failed), never a paragraph that argues.
- Link: fair.

#### F6. Fewer questions, each one the person can answer from what they know
- Source: [Vijayvargiya, Viswanathan, Neubig, Asking What Matters](https://arxiv.org/abs/2604.14624), arXiv, April 2026.
- Rests on: a model trained to ask only what changes the result and what a user can answer reached the same success with 41% fewer questions (3.0 against 5.1). Beyond a few questions success stays flat and the share that can be answered falls. Answerable questions name a concrete thing and a precise value; the ones that fail ask for a judgement of internals.
- Read 2026-12-22. Evidence: experiment with simulated users (a model plays the person), real software issues.
- Limits: no human answered. For this UI: a question in code words is one the person cannot answer in a minute. Ask what they see and want, and let the session settle the internals.
- Link: fair.

### 2. Options as rows, cards or columns, and how much text each may hold

Short answer: rows, one under the other, with the same parts in the same place. Columns only for two or three options that a person
weighs on the same few facts, on a wide screen. Never cards side by side.

#### F7. Lists scan and compare better than cards, as the eye finds the same part in the same place
- Source: [NN/g, Cards: UI-Component Definition](https://www.nngroup.com/articles/cards-component/), November 2016.
- Rests on: "Cards are also a poor choice when users need to compare between multiple options, since cards often aren't structured in a predictable way from item to item; our eyetracking research revealed that users look back and forth multiple times between items when they compare them"; a list "is more scannable than cards because the positioning of the individual elements is fixed".
- Read 2026-12-22. Evidence: practitioners' eye tracking, described and not published as a study.
- For this UI: an option is a row: name, then its effect in one line, then its mark (Recommended). The parts line up down the list. Link: fair.

#### F8. Columns win for a few options weighed on several facts, five at most, two on a phone
- Source: [NN/g, Comparison Tables for Products, Services, and Features](https://www.nngroup.com/articles/comparison-tables/), February 2024.
- Rests on: with a small set, people weigh trade-offs, and "compensatory decision making is best served by comparison tables"; "Use Comparison Tables for Up to 5 Items"; "options as columns, attributes as rows"; "You may need to reduce the number of items to two for presentation on mobile"; when an attribute is missing for one option "it might as well not be in a comparison table at all". No table is needed for simple things or matters of taste.
- Read 2026-12-22. Evidence: practitioners' guidance.
- For this UI: a table is an exception, for a heavy decision whose options differ on the same three or four facts (what changes, what it costs, can it be undone, what is not known). The default stays the row.
- Link: fair.

#### F9. Two to four options, each with a name and a line; pictures only where the choice is visual; and a way to say something else
- Source: [Claude Docs, Handle approvals and user input](https://code.claude.com/docs/en/agent-sdk/user-input), undated (read with the 2026 SDK).
- Rests on: "1-4 questions with 2-4 options each"; every option has a `label` and a `description`; a preview comes "on options where a visual comparison helps (layout choices, color schemes)" and not for "yes/no confirmations, text-only choices"; "Claude's predefined options won't always cover what users want ... display an additional 'Other' choice".
- Read 2026-12-22. Evidence: product documentation, the tool the sessions of this setup already use.
- For this UI: two or three option rows, then a text line of its own. A picture sits inside the option it shows, at the same size on each. Link: strong on fit, no measure of effect.

#### F10. Too many options hurts only when the choice is hard, the options complex and the wish unclear
- Source: [Chernev, Boeckenholt, Goodman, Choice overload: A conceptual review and meta-analysis](https://doi.org/10.1016/j.jcps.2014.08.002), Journal of Consumer Psychology, 2015.
- Rests on (abstract): 99 observations, N = 7,202; "choice set complexity, decision task difficulty, preference uncertainty, and decision goal" set the effect. An earlier one ([Scheibehenne et al., 2010](https://abcwest.cogs.indiana.edu/pmwiki/pdf/scheibehenne.options.2010.pdf), 50 experiments) found an average effect near zero.
- Summary only (abstracts, 2026-12-22). Evidence: two meta-analyses that disagree on the average.
- For this UI: all four conditions hold for a developer who arrives cold at a design question. So few options, and the wish made clear first (the intent on the card). Link: weak to fair.

#### F11. An option's second line is one short sentence with no link, and the odd option stands apart under "or"
- Source: [GOV.UK Design System, Radios](https://design-system.service.gov.uk/components/radios/), living standard, undated.
- Rests on: "Keep each hint to a single short sentence, without any full stops"; "Do not use links in hint text"; an option of another kind is set apart by "a text divider. The text is usually the word 'or'". Side by side only in some cases, and on a phone the options are stacked again.
- Read 2026-12-23. Evidence: a government standard, which gives the rule and not the numbers. Limits: public forms, filled once.
- For this UI: name, one short effect, nothing to press inside. "You choose" and the person's own words sit under an "or". Link: fair.

### 3. A recommendation, and a pre-picked option

Short answer: show the session's recommendation on its option, with its reason written as a contrast with the runner-up. Do not
hide it and do not make the person answer first. Keep it off one-way acts, where the card shows the act and not advice to accept it.
Keep the prediction of the person's own choice hidden until they answered. Pick nothing in advance.

#### F12. Choosing first makes people use the advice less, good and bad alike
- Source: [Fogliato et al., Who Goes First? Influences of Human-AI Workflow on Decision Making in Clinical Imaging](https://arxiv.org/abs/2205.09696), FAccT, June 2022.
- Rests on: "participants who are asked to register provisional responses in advance of reviewing AI inferences are less likely to agree with the AI regardless of whether the advice is accurate". Agreement 91% with advice at once, 89% after a first answer (p = 0.04); the time did not differ; the advice was called useful on 36% of images against 17% (p = 0.11, not significant).
- Read 2026-12-22. Evidence: experiment, veterinary radiologists.
- Limits: only 19 radiologists (11 and 8 in the two arms), X-rays of animals, small effects.
- For this UI: a reveal after the answer is not a free gain in quality. Link: fair.

#### F13. With time to think the order does not matter. Under time pressure, advice first is faster and lets more wrong advice through
- Source: [Swaroop et al., Accuracy-Time Tradeoffs in AI-Assisted Decision Making under Time Pressure](https://arxiv.org/abs/2306.07458), IUI, March 2024.
- Rests on experiment 2 (table 2, 316 people, wrong advice followed / time / accuracy). No time pressure: before 0.41 / 76 s / 0.77, after 0.36 / 79 s / 0.79, no significant difference. Time pressure: before 0.59 / 41 s / 0.74, after 0.44 / 55 s / 0.76; the gap in wrong advice followed is significant (p = 0.04), the accuracy is not.
- Read 2026-12-22. Evidence: online experiment (no preregistration named in the text). Experiment 1 (159 people), where each person did both, is blurred by order: use experiment 2.
- Checked again 2026-12-23: table 1 (experiment 1) points the same way with and without time pressure (0.56 against 0.42, and 0.51 against 0.37). So "with time the order does not matter" rests on experiment 2 alone. Table 2 was not checked again.
- Limits: puzzles about aliens, paid workers, twenty minutes.
- For this UI: a one-minute decision on a phone IS the time-pressure case. Where the recommendation is most often followed blindly, the design must carry the check in the option itself (F16, F1), not count on the person to doubt.
- Link: fair to strong (the time scale is the same: about a minute a decision).

#### F14. Forcing thought cuts wrong agreement by a quarter, does not raise overall quality, and people like it least
- Source: [Bucinca, Malaya, Gajos, To Trust or to Think: Cognitive Forcing Functions Can Reduce Overreliance on AI](https://arxiv.org/abs/2102.09692), CSCW, April 2021.
- Rests on: when the AI was wrong, people followed it in 64% of cases with plain advice and explanation, 48% with forcing (answer first, ask for the advice, or wait) on the main sub-task (p = .003). On the full decision the drop was 30% to 26%, not significant. People with no AI did better than both on those cases. "There was no significant difference in performance" overall. "People assigned the least favorable subjective ratings to the designs that reduced the overreliance the most."
- Read 2026-12-22. Evidence: experiment, N = 199.
- Limits: choosing ingredients for a meal, online workers.
- For this UI: friction on every decision is a tax with no gain. Spend it on the few that earn it: heavy tier, one-way. Link: fair.

#### F15. A recommendation lowers how much proof a person asks for, experts included, even when their score stays the same
- Source: [Benk and Miller, Same Performance, Hidden Bias](https://arxiv.org/abs/2603.15824), arXiv, March 2026.
- Rests on: N = 290; same accuracy; people shown a recommendation set a lower bar for "enough evidence" (beta = -0.19, p = .002; with an explanation added -0.34, p < .001), and lowered it further with practice; people shown only evidence did not differ from no AI. Time: 28.9 s with a recommendation, 48.5 s with evidence only. "Expert users are just as susceptible to the 'hidden bias' as novices."
- Read 2026-12-22. Evidence: online experiment, short paper.
- Limits: word puzzles, lay people, 20 trials.
- For this UI: an explanation beside the recommendation makes the bar lower, not higher. So the reason is one line, and the line next to it is a fact the person can check or the thing that is not verified. Link: fair.

#### F16. A reason written as a contrast teaches the person and costs no accuracy; a justification does not
- Source: [Bucinca et al., Contrastive Explanations That Anticipate Human Misconceptions Can Improve Human Decision-Making Skills](https://arxiv.org/abs/2410.04253), CHI, April 2025.
- Rests on: N = 628. Explaining the AI's choice against the choice the person would likely make gave more learning than explaining the AI's choice alone (0.47 against 0.39, p = 0.02, d = 0.35), at the same accuracy (0.56 against 0.58) and with more sense of autonomy. The same contrast given AFTER the person chose lowered their sense of competence and autonomy, and did not lower wrong agreement.
- Read 2026-12-22. Evidence: online experiment.
- Limits: a fitness-exercise task, online workers. With any AI advice, people did far worse than alone when the advice was bad (0.14 against 0.29).
- For this UI: the recommended option's line reads "rather than B: ..." and never "because it is best". After an answer, never a line that says the person was wrong. Link: fair.

#### F17. People who see themselves as experts take advice more when it is not always there
- Source: [Wolczynski et al., The Differential Effects of AI Abstention on Advice Acceptance](https://arxiv.org/abs/2610.27258), arXiv, October 2026.
- Rests on: preregistered, 455 people kept. When the AI said "No advice available" on some questions, self-rated experts took its advice more on the others (38.2% to 53.3%), and the others a little less (73.4% to 68.1%). With advice on every question, the experts' acceptance fell with each round, and they felt more burden.
- Read 2026-12-22. Evidence: preregistered online experiment.
- Limits: financial choices, self-rated expertise, eight questions. Showing "no advice" was random, not reasoned.
- For this UI: the session marks a recommendation only when it has a reason. Else the card says "No recommendation: this one is your taste". The developer is the expert in this study. Link: fair.

#### F18. On choices among given options, a person plus an AI does worse on average than the better of the two alone
- Source: [Vaccaro, Almaatouq, Malone, When combinations of humans and AI are useful: a systematic review and meta-analysis](https://pmc.ncbi.nlm.nih.gov/articles/PMC11659167/), Nature Human Behaviour, October 2024.
- Rests on: 106 experiments, 370 effects. Decision tasks: g = -0.27 (95% CI -0.44 to -0.10). Where the person alone was better than the AI, the pair gained (g = 0.46); where the AI alone was better, the pair lost (g = -0.54).
- Read 2026-12-22. Evidence: preregistered meta-analysis. Limits: studies of 2020 to mid 2023, mostly classification tasks.
- For this UI: bring the person only the decisions where they know what the session cannot: what it is for, taste, scope, priority, what goes out. A card on anything else makes the result worse, not safer. This is idea 1 with a number.
- Link: strong for which decisions to ask, silent on layout.

#### F19. Evidence for and against, with no recommendation: promising once, not repeated
- Sources: [Le et al., From Evidence to Decision](https://arxiv.org/abs/2402.01292), 2024 (version 4): agreement with the AI when it was wrong fell from 73.9% to 53.3%, better calibrated answers, no more time; wrong distrust rose a little (17.8% to 24.4%). Against it, [Kornowicz, An Empirical Examination of the Evaluative AI Framework](https://arxiv.org/abs/2411.08583), November 2024: "no significant improvement in decision-making performance and limited user engagement with the evidence provided".
- Read 2026-12-22 (both, results). Evidence: two sets of experiments that disagree.
- For this UI: not enough to drop the recommendation. Enough to show, on a heavy decision, one line for what speaks against the recommended option. Link: weak to fair.

#### F20. A preselected option pulls about 27 points, and the pull is stronger when people read it as advice
- Source: [Jachimowicz et al., When and why defaults influence decisions: a meta-analysis of default effects](https://www.cambridge.org/core/journals/behavioural-public-policy/article/when-and-why-defaults-influence-decisions-a-metaanalysis-of-default-effects/67AF6972CFB52698A60B6BD94B70C2C0), Behavioural Public Policy, 2019.
- Rests on: 58 studies, 73,675 people, d = 0.68 (95% CI 0.53 to 0.83), "a change of 27.24% in studies that report binary outcomes"; defaults seen as an endorsement pull more (b = 0.32, p = 0.038).
- Against it: [Maier et al., No evidence for nudging after adjusting for publication bias](https://pmc.ncbi.nlm.nih.gov/articles/PMC9351501/), PNAS, August 2022: for the group that holds defaults ("structure") the corrected effect is 0.12 (0.00 to 0.43) and "the evidence is undecided".
- Read 2026-12-22 (both). Evidence: meta-analysis, disputed.
- For this UI: say "Recommended" in words on the option. Do not preselect it and do not let Enter take it. Link: fair.

#### F21. One reanalysis: choosing first moved agreement nearer the right level and made the choices worse
- Source: [Schoeffer, Jakubik, Voessing, Kuehl, Satzger, AI Reliance and Decision Quality](https://arxiv.org/abs/2304.08804), Journal of Artificial Intelligence Research 82, 2025.
- Rests on: "sequential decision-making improved the level of adherence but reduced the quality of reliance" (their reading of Tejeda et al., 2022, image classification).
- Read 2026-12-22. Evidence: reanalysis. In line with F12. Link: weak to fair.

### 4. What friction protects a one-way act

Short answer: make the hand touch the target, keep the heavy step rare, and give a way back wherever one can exist. A plain second press is the weakest guard.

#### F22. Making the person re-enter the target cuts wrong-target errors about two and a half times more than a yes press
- Source: [Adelman et al., Understanding and preventing wrong-patient electronic orders: a randomized controlled trial](https://pmc.ncbi.nlm.nih.gov/articles/PMC3638184/), JAMIA 20(2), 2013 (online June 2012).
- Rests on: "an ID-verify alert (single-click confirmation of patient identity) reduced wrong-patient electronic orders by 16%, while an active ID-reentry function (requiring active reentry of identifiers) achieved a 41% reduction." Odds ratios 0.84 (95% CI 0.72 to 0.98) and 0.60 (0.50 to 0.71). Added time: 0.5 s and 6.6 s a session.
- And the cause: of 170 confirmed wrong-patient orders, 137 (80.6%) were "interruption errors", made while toggling between patients.
- Read 2026-12-22. Evidence: randomized controlled trial, about 900,000 order sessions, four hospitals, December 2010 to June 2011.
- Limits: clinicians placing orders all day, not a developer who approves an agent's proposal. The measure counts errors the same person caught within minutes. The re-entry cost about 3,300 hours a year there.
- For this UI: a second press alone is the weak form (16%). For a one-way act on a real system, the confirming step makes the person handle the TARGET: which account, which repo and branch, which channel or person. And the act names its target in full on its own card, as the person who decides arrives from another task (the 81% case).
- Link: fair to strong. The error is the same kind (the right act on the wrong thing, after a switch).

#### F23. A two and a half second lock on the button cuts errors by 30%, and 25% two years later
- Source: [Green et al., Intercepting wrong-patient orders in a computerized provider order entry system](https://pmc.ncbi.nlm.nih.gov/articles/PMC4447590/), Annals of Emergency Medicine, 2015 (online December 2014).
- Rests on: "Wrong-patient orders were reduced by 30% immediately after implementation"; "After two years, the rate of wrong-patient orders remained 24.8% less than before intervention"; "the Continue button was disabled for 2.5 seconds"; "There was no time delay for the Cancel button". Mean time on the dialog 4.2 s. Cost: 1.5 hours of physician time for each error prevented, as it showed at every order.
- Read 2026-12-22. Evidence: field study before and after, with historical and parallel controls, five emergency departments.
- Limits: not randomized. The authors think the lock explains why they did better than the plain yes press of F22 (30% against 16%), which they did not test.
- For this UI: a short lock is a real option for one-way acts, and only there. The way out (Not now) never waits.
- Link: fair.

#### F24. Under repetition, a delay loses its power and a step that touches the changed text keeps it
- Source: [Bravo-Lillo et al., Harder to Ignore? Revisiting Pop-Up Fatigue and Approaches to Prevent It](https://www.usenix.org/conference/soups2014/proceedings/presentation/bravo-lillo), SOUPS 2014.
- Rests on table 1, the share of people who noticed that the text of the dialog had changed, after 1 and after 20 repeats: plain dialog 47% then 21%; five-second lock 83% then 60%; swipe over the field 58% then 55%; retype the field 71% then 87%. "In the absence of attractors, increasing habituation caused a three-fold decrease"; "two attractors, Swipe and Type, remained effective even after many exposures"; Type "performed best, but also imposed the greatest usability burden". Median time at the 20th: plain 1.2 s, swipe 3.9 s, lock 6.8 s, type 12.9 s. (The percentages are computed here from the table's counts.)
- Read 2026-12-22. Evidence: online experiment, 2,567 people finished.
- Limits: an artificial task, minutes long, on paid workers; the authors say real warnings come with longer gaps.
- For this UI: make the first press land on the target or the exact command itself, not on a button beside it. If the arming control IS the target line, the hand touches the text that can be wrong. A swipe across the target is the cheap form on a phone.
- Link: fair.

#### F25. Tie the yes to the exact act: one changed detail voids it
- Source: [Regulation (EU) 2018/389, article 5, Dynamic linking](https://www.legislation.gov.uk/eur/2018/389/article/5), 2018 (strong customer authentication for payments).
- Rests on: "the payer is made aware of the amount of the payment transaction and of the payee"; "any change to the amount or the payee results in the invalidation of the authentication code generated."
- Read 2026-12-22. Evidence: regulation in force, the law's answer for one-way transfers of money.
- Limits: it is a rule, not a measured effect. Payments, not commands.
- For this UI: the Go names the two or three facts that make it that act (what, where, to whom), and a new version of the command or the draft asks again. The same rule in agent work: [Agent Consent Patterns](https://agentconsent.dev/patterns/irreversibility-gate/) binds the gate to an "immutable identity; change it whenever parameters change" (undated, opinion).
- Link: strong as a design rule.

#### F26. The heavy step must stay rare, and a way back beats any confirm
- Sources: [NN/g, Confirmation Dialogs Can Prevent User Errors, If Not Overused](https://www.nngroup.com/articles/confirmation-dialog/), February 2018, reviewed August 2026: "Do not use confirmation dialogs for routine actions"; "For particularly dangerous operations, require a nonstandard action from the user to confirm ... if they're used too frequently, they become a new standard"; "do go to great lengths to provide undo, because some user errors will remain". [Agent Consent Patterns, Irreversibility Gate](https://agentconsent.dev/patterns/irreversibility-gate/), undated: "friction that doesn't vary carries no information"; "An undo window strictly dominates a heavier confirm".
- Read 2026-12-22 (both). Evidence: practitioners' opinion, in line with F24.
- For this UI: three weights and no more. A decision that can be taken back is one press, and says so. A one-way act has the arming step on its target. Nothing else looks like it.
- Link: fair.

#### F27. The standard asks for one of three: reversible, checked, or confirmed
- Source: [W3C, Understanding SC 3.3.4 Error Prevention (Legal, Financial, Data)](https://www.w3.org/WAI/WCAG22/Understanding/error-prevention-legal-financial-data.html), WCAG 2.2, 2023 (page undated), level AA.
- Rests on: "Submissions are reversible", or data is "checked for input errors", or "A mechanism is available for reviewing, confirming, and correcting information before finalizing the submission."
- Read 2026-12-22. Evidence: standard. Limits: written for legal, financial and data submissions on web pages.
- For this UI: "correcting" is part of the confirm. A one-way act has a way to change it (Edit, or a line to the session) beside the Go, so the only answers are not yes and no.
- Link: fair.

#### F28. A delayed send is the undo for an act that has none
- Source: [Gmail Help, Send or unsend Gmail messages](https://support.google.com/mail/answer/2819488), undated: "Right after you send a message, you can retract it"; "select a Send cancellation period of 5, 10, 20, or 30 seconds."
- Read 2026-12-22. Evidence: documented product behaviour. A search on 2026-12-22 found no experiment that compares an undo window with a confirm.
- For this UI: for a message, a comment or a reply, hold the send a few seconds after the press with Undo on the same spot. For a command on a real system, no window: it runs in the open terminal.
- Link: fair (well known, not measured).

#### F29. Hold to confirm: no controlled evidence, and an accessibility cost
- Sources: [TomJ.pro, Why Holding Buttons Is Superior to Confirmation Dialogs](http://tomj.pro/why-holding-buttons-is-superior-to-confirmation-dialogs-in-ux-design/), November 2024 ("we've had none since implementation": one maker, no comparison); against it, [Agent Consent Patterns](https://agentconsent.dev/patterns/irreversibility-gate/): "A press-and-hold button is invisible to screen readers, unusable with a switch or one-handed, and arbitrary about duration."
- Read 2026-12-22 (both). Evidence: two opinions that disagree. No experiment found.
- For this UI: hold is a matter of taste, not a proven guard. It proves the press was not a slip. It does not prove the person read the target.
- Link: weak.

#### F30. Products that guard a delete make the person write the name of the thing, and name the act on the button
- Sources: [GitHub Docs, Deleting a repository](https://docs.github.com/en/repositories/creating-and-managing-repositories/deleting-a-repository), undated: "To verify that you're deleting the correct repository, in the text box, type the name of the repository you want to delete." [Vercel Geist, Destructive Action Modal](https://vercel.com/geist/destructive-action-modal), undated: the typed name is "the canonical signal that the user knows which thing they're acting on"; the button's label is "Never generic (Confirm, OK, Continue)"; "The typed gate reads as melodrama when the stakes are low". [GitHub Primer, Delete](https://primer.style/product/scenario-patterns/delete), undated: "How much friction to put in someone's way depends on how much damage a mistake would do."
- Read 2026-12-23. Evidence: documented product behaviour. Limits: deletes only, no measured effect (F22 and F24 give the measure).
- For this UI: the button repeats the card's title word for word. Typing is for data destroyed with no copy. Link: fair.

### 5. Approval fatigue with coding agents, 2024 to 2026

Short answer: people do not review single commands (3% turned down), they do review plans (39% turned down). A yes given often is
worth little; a yes given rarely, on a thing that states its effect, is worth a lot. A label such as "medium risk" does nothing.

#### F31. The same people who pass 97% of commands turn down 39% of plans
- Source: [Anthropic, Auto mode is now the default in Claude Code](https://claude.com/blog/auto-mode-default-in-claude-code), 7 August 2026, updated 22 October 2026.
- Rests on: "users approve 97% of permission prompts in Claude Code"; "when Claude presents a plan for approval, users reject 39% of them. But for individual permissions requests, the rejection rate is only 3%." In a blind test with 1,053 paid testers, one prompt was swapped for a clearly dangerous command: "testers caught the dangerous command just 13.6% of the time (143 of 1,053), while auto mode blocked 89%"; "they blocked about 17% of dangerous commands early in a session, dropping to about 5% after 50 or more prior prompts".
- Read 2026-12-22. Evidence: a vendor's usage data and its own blind experiment.
- Limits: the vendor sells the replacement. The testers were not in their own repo and knew they were evaluated. No interval, no paper. An older figure from the same vendor is 93% ([engineering post, 2026](https://www.anthropic.com/engineering/claude-code-auto-mode)).
- For this UI: the person's yes belongs on the intent, the plan and the one-way act. Every extra yes asked in a day makes the next one worse, so the card count is itself a safety number.
- Link: strong. Developers, coding agents, the same tool.

#### F32. Being careful, or knowing the danger, does not protect a person from passing things unread
- Source: [Wu et al., From Delegation to Action Approval](https://arxiv.org/abs/2611.10058), arXiv, November 2026.
- Rests on: 203 developers who use agents: 64% often approve at least one kind of act without close review; among those who review most code with care it is 61% (not different, p = .383); among those who know of an incident it is 70%, against 43% of the others. What would make them give more freedom: more than half of the answers ask for agents that are "bounded, observable, or reversible". 65% want a check-in before changes to critical, production or security-sensitive code, 57% when the instructions are ambiguous.
- Read 2026-12-22. Evidence: survey (what people say of themselves). Limits: recruited online, 64% in the United States.
- For this UI: do not rely on a warning or on the user's care. Make the act bounded (the card shows its edge), visible (what ran), reversible (how to take it back). Those three words are the act card's content.
- Link: strong.

#### F33. People step in when the effect is concrete, not when a risk label shows
- Source: [Chen et al., Comparing Human Oversight Strategies for Computer-Use Agents](https://arxiv.org/abs/2604.04918), arXiv, April 2026.
- Rests on: 48 people, 192 sessions. Strategies built on a plan cut the odds of a problematic act by 76% (OR 0.24, 95% CI 0.14 to 0.42), but once a bad act was running people stopped it only 7.4% to 26.2% of the time. Of 109 failures, 67.9% showed "little observable deliberation"; in 100 of them (91.7%) a cue of the risk WAS on the screen, and in 49 of those 100 it named the issue outright; one person read "Risk medium. Okay, so it's just a risk assessment. Let's try Approve". The 29 catches came when the information "made the potential consequence concrete and evaluable". "Approve similar" had let the act through in 28 of the 53 failures where that shortcut existed. In 61 of the 109 the person was asked too late, after the harm was in place.
- Read 2026-12-22. Evidence: experiment in a live browser, with video coding.
- Limits: consumer web tasks (bookings, forms), not code.
- For this UI: no risk badge as the argument. Write the effect as a fact ("deletes 3 tables in staging, no backup"). Ask before the first step that cannot be undone, not at the last one. And show in a plan what it does NOT do: protective steps left out are what people miss.
- Link: strong.

#### F34. Reviewers approve agents' pull requests more, and look less, as they see more of them
- Source: [Yu et al., Habituation at the Gate](https://arxiv.org/abs/2606.22721), arXiv, June 2026.
- Rests on: 400 repeat reviewers, 11,429 reviews over seven months. Approval 27.9% in a reviewer's first tenth of reviews, 42.4% in the last (early half 30.1%, late half 36.8%, p < 10^-6); inline comments down 22%; the approval of people's pull requests in the same repositories fell over the same months.
- Read 2026-12-22. Evidence: longitudinal field data, five-page paper.
- Limits: "We cannot establish causality": the agents may have become better. Public repositories.
- For this UI: a Built report that looks the same each time will be passed the same way each time. What differs in THIS one goes first (what was not verified, what the session decided alone).
- Link: strong.

#### F35. The more a reminder repeats, the less it is taken; the tiredness is from repeats, not from hours
- Source: [Ancker et al., Effects of workload, work complexity, and repeated alerts on alert fatigue in a clinical decision support system](https://pmc.ncbi.nlm.nih.gov/articles/PMC5387195/), BMC Medical Informatics and Decision Making, 2017.
- Rests on: 112 clinicians, January 2010 to June 2013: "Likelihood of reminder acceptance dropped by 30% for each additional reminder received per encounter, and by 10% for each five percentage point increase in proportion of repeated reminders"; no effect of the amount of work, and no wearing off over time for a new reminder.
- Read 2026-12-22 (abstract and method in the text). Evidence: retrospective cohort.
- Limits: clinicians, an old system, no control group.
- For this UI: never show one ask twice as if it were two (sidebar, chief, notification, page): it is one ask, counted once. A repeat costs more than a long day. Link: fair.

#### F36. Rules set in advance fail when each rule says "ask me"
- Source: [Yan, Do User-Authored Permission Policies Improve Protection Against AI Agent Overreach?](https://arxiv.org/abs/2608.27443), arXiv, August 2026 (version 2, October).
- Rests on: 113 people. Own rules blocked 20.1 points less overreach than approving each act (95% CI -32.1 to -8.1) and 14.5 less than a model's review. People chose "ask" for 114 of 140 rules. Of 148 overreach acts that ran under own rules, 133 had a person's yes. Prompts fell from 18.0 to 10.9, the time spent did not reliably fall.
- Read 2026-12-22. Evidence: experiment, preregistered exclusions. Limits: people with no software background, one simulated day.
- For this UI: a standing yes is offered only as a settled rule ("always, for this act on this target"), never as "ask me each time". Link: fair.

#### F37. A person's confidence does not show the miss; time spent does, and hidden faults pass
- Source: [Dissanayake et al., Looks Fine to Me: Understanding Oversight in Agentic Interactions](https://arxiv.org/abs/2610.27801), arXiv, October 2026.
- Rests on: 36 programmers with a coding agent. Of 43 silent faults that went through (with a rating), 34 (79%) had confidence 4 or 5 of 5. Time: 10.8 minutes when the fault was found, 5.8 when it was missed (p < .001). A silent fault passed the visible checks.
- Read 2026-12-22. Evidence: controlled lab experiment.
- For this UI: green checks alone invite the miss. The line "not verified" is as large as the green one. Link: strong.

#### F38. What developers ask of an approval
- Source: [Salerno et al., Let the Agent Do It?](https://arxiv.org/abs/2610.06047), arXiv, October 2026.
- Rests on: 18 interviews, then 115 answers: permission systems "should make consequential actions easier to review, distinguish what an agent is allowed to do from what the user intended, make reversibility clearer, avoid treating repeated approvals as stable preferences, and distinguish rejecting a single action from rejecting an entire approach."
- Read 2026-12-22. Evidence: interviews and a survey.
- For this UI: a refusal has two meanings, "not this" and "not this way". The card lets the person say which, in one press or one line. Link: strong on who, fair on effect.

#### F39. Experienced users stop approving and start stepping in
- Source: [Anthropic, Measuring AI agent autonomy in practice](https://www.anthropic.com/research/measuring-agent-autonomy), February 2026.
- Rests on: full auto-approve in about 20% of sessions for new users, over 40% with experience; interruptions in 5% of turns, then around 9%; "effective oversight doesn't require approving every action but being in a position to intervene when it matters". On the public API "only 0.8% of actions appear to be irreversible".
- Read 2026-12-22. Evidence: usage data of a vendor, classified by a model.
- For this UI: a way to step in (tell the session, stop, take it back) is worth more space than a second approve. And one act in about a hundred is one-way: the heavy card is rare by nature. Link: strong.

### 6. How much context a one-minute decision needs, and what stands around the press

Short answer: about 100 words before the press, one line of them for what is not known, and never one option alone.

#### F40. People with half of the facts feel as well informed as people with all of them
- Source: [Gehlbach, Robinson, Fletcher, The illusion of information adequacy](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0310216), PLoS ONE 19(10), October 2024.
- Rests on: preregistered, N = 1,261. People given about half of the facts "assumed that they possessed comparably adequate information and presumed that they were just as competent to make thoughtful decisions"; their choices "were heavily influenced by which cross-section of information they received".
- Read 2026-12-23 in part (abstract and introduction). Evidence: experiment. Limits: one invented case (whether to merge two schools), online, no experts.
- For this UI: a person cannot feel a gap, so the card writes it: "Not checked:", "Not known:". What the session leaves out steers the answer, so on a heavy choice one line holds the case against its own option. Link: fair to strong.

#### F41. A hundred words take a second-language reader about 34 seconds
- Source: [Brysbaert, How many words do we read per minute?](https://gwern.net/doc/psychology/linguistics/2019-brysbaert.pdf), Journal of Memory and Language 109, 2019.
- Rests on: "the average silent reading rate for adults in English is 238 words per minute (wpm) for non-fiction" (190 studies, 18,573 people); it cites 174 words a minute for reading in a second language. Own arithmetic: 100 words take 25 s at 238 and 34 s at 174.
- Read 2026-12-22 by the agent of the words field, not opened again here. Evidence: meta-analysis. Limits: plain prose (code and commands go slower), an average and not this user.
- For this UI: the budget of 100 words before the press (rule 8). Link: fair.

#### F42. Decisions with more than one developed option succeeded more often: 70% against 56%
- Source: [Nutt, Surprising but true: half the decisions in organizations fail](https://cebma.org/assets/Uploads/Nutt-1999-gecomprimeerd.pdf), Academy of Management Executive 13(4), November 1999.
- Rests on: managers "used multiple options in less than 20 percent of their decisions. When multiple options were developed, success rates jumped from 56 percent to 70 percent."
- Read 2026-12-23 in part. Evidence: field study of managers' decisions, judged afterwards. Limits: old, whole organizations, no control: the easier decisions may be the ones that had more options.
- For this UI: a card with one way and a "no" is an approval, not a choice. The session writes a second real way, or decides alone. Link: weak to fair.

#### F43. People ask for a way back, and like their choice less while they have it
- Sources: [Gilbert and Ebert, Decisions and Revisions](https://www.gwern.net/doc/psychology/2002-gilbert.pdf), Journal of Personality and Social Psychology 82(4), 2002: "those who had the opportunity to change their minds liked their prints less than those who did not", and "most participants wanted to have that opportunity". [Bullens, van Harreveld, Förster, van der Pligt, Reversible decisions](https://doi.org/10.1016/j.jesp.2013.07.011), Journal of Experimental Social Psychology 49(6), 2013: after a reversible choice "the negative aspects of the chosen and the positive aspects of the rejected alternatives tend to become relatively more accessible".
- Summary only (abstracts, 2026-12-23). Evidence: experiments. Limits: photographs and small choices; they measure liking, not quality.
- For this UI: keep the way back, say it once, and take the options that lost off the screen. Link: weak.

#### F44. A few checks on the way beat one check at the end, in time and in liking
- Source: [Zhou et al., When Should Users Check? Modeling Confirmation Frequency in Multi-Step Agentic AI Tasks](https://arxiv.org/abs/2510.05307), CHI, April 2026.
- Rests on: 48 people, each with both forms: "81% of participants preferred our intermediate confirmation approach over the confirm-at-end approach used by existing systems, and task completion time was reduced by 13.54%."
- Summary only (abstract, 2026-12-23). Evidence: experiment. Limits: people who watched one agent live, not many tasks left alone.
- For this UI: an ask stands just before the step that would cost most to redo: the plan before the build, the one-way step before what follows it. Link: fair.

#### F45. Options laid out with their effects give choices closer to what the person values
- Source: [Stacey et al., Decision aids for people facing health treatment or screening decisions](https://doi.org/10.1002/14651858.CD001431.pub6), Cochrane Database of Systematic Reviews, 2024.
- Rests on: 209 studies, 107,698 people. Against usual care, decision aids raised the match between what people value and what they choose (RR 1.75, 95% CI 1.44 to 2.13), their knowledge (11.90 points of 100) and their sense of the risks (RR 1.94).
- Summary only (abstract, 2026-12-23). Evidence: systematic review, high certainty for knowledge, moderate for the match. Limits: patients and one large decision; it says nothing on layout.
- For this UI: each option carries its effect in the same terms as the others, with a number when there is one. Link: fair.

## Popular beliefs the evidence does not support

- "A human yes makes it safe." Testers let through 86% of planted dangerous commands (F31), and once a bad act ran people stopped it 7% to 26% of the time (F33).
- "Ask twice and they will look." A plain yes press cut wrong-target errors by 16%, against 41% for handling the target (F22). After 20 repeats 21% noticed that a plain dialog's text had changed (F24).
- "Make people decide first, then show the advice." Less agreement with good and bad advice alike, no better decisions, and the form people like least (F12, F14, F21).
- "Explain the recommendation and they will judge it better." The bar for enough proof went lower still with an explanation (F15). Proof helps when checking it is cheaper than doing the work (F5).
- "A risk label makes people careful." It was read and passed (F33).
- "Careful developers do not rubber-stamp." 61% of the careful ones do, against 64% of all (F32).
- "Hold to confirm is the proven modern guard." No controlled study was found, and it shuts out some people (F29).
- "A person beside an AI always decides better." On choices among given options the pair does worse than the better of the two (F18).
- "Too many options paralyse." Only when the choice is hard, the options complex and the wish unclear (F10).

## Ideas for this UI

1. **One sentence, three tenses.** The line above the button is the promise: "After this press, main holds the new names." While it runs: "Merging into main." After: "main holds the new names since 14:02. Revert." The same place, the same words, and visor's read-back checks it: when the result differs from the promise, the sentence turns amber and says how. (F1, F25)
2. **The day's asks as a row of small squares**, one for each ask, filled when the person turned it down or changed it. A week with no filled square says the asks were not worth a person. It is the one health number of the setup that is about attention. (F31, F34)
3. **The yes that wears out.** visor counts the yeses in a row for each kind of ask. At 20 (own) the chief offers once to stop: "You said yes to the last 20. Always, for this act on this target?" Two answers: "Always, here", "Keep asking". Never a list of rules to fill in, as people answer "ask me" to nearly all of them. (F31, F35, F36)
4. **What you give up.** Under the marked option, always in the same place, one line says what this pick costs against the next best: "You give up: links from old emails." It changes with the mark. A contrast teaches, a justification does not. (F16, F5)
5. **The plugin counts the words.** The tool that raises a card refuses one over 100 words, or an effect over 14, and names the part that is too long. The budget lives in code, not in a style guide. (F41, F40)

## Found and not used

- [Mitchell, Ghosh, Passi, AI Agents Push Humans Out of the Loop](https://arxiv.org/abs/2608.23642), November 2026 (version 4): a position paper, no new data. The supervisory field holds it.
- [Dhanorkar, Passi, Vorvoreanu, Human oversight of agentic systems in practice](https://arxiv.org/abs/2606.05391), June 2026: 17 interviews on kinds of oversight work, not on one decision.
- [Faas et al., What UI Design Can Do For "Good" Oversight Work](https://arxiv.org/abs/2610.16410), October 2026: 8 tutors over three months, on what makes the work bearable, "with mixed success".
- [Bodkin, Sokhansanj, Hadfield, Comprehension Audits](https://arxiv.org/abs/2610.10064), October 2026: a proposal for AI labs, not a screen.
- [Shukla et al., Hedwig](https://arxiv.org/abs/2605.11495), May 2026: an agent that learns when to ask; a survey of 21 engineers and a design. For the chief, not for the card.
- [Wu et al., Towards Automating Data Access Permissions in AI Agents](https://arxiv.org/abs/2511.17959), November 2025: predicts a person's permission choice in 85.1% of cases, 94.4% when sure. It supports keeping visor's hidden guess, and says nothing on the card.
- [Wang et al., How AI-Assisted Decision-Making Paradigms and Explainability Shape Human-AI Collaboration](https://doi.org/10.3390/su18073516), April 2026: 120 student teachers; its results were not read closely enough to use.
- [Mertens et al., the effectiveness of nudging](https://pmc.ncbi.nlm.nih.gov/articles/PMC8740589/), PNAS, 2022: the correction in F20 replaces its numbers.
- [Böhme and Köpsell, Trained to accept?](https://doi.org/10.1145/1753326.1753689), CHI, 2010: a field experiment on consent dialogs; the text could not be opened. F24 makes the point.
- Vance et al., on tuning out security warnings over weeks (MIS Quarterly, 2018): the download failed, not read.
- [Tsai, Klayman, Hastie, Effects of amount of information on judgment accuracy and confidence](https://doi.org/10.1016/j.obhdp.2008.01.005), 2008, and Oskamp, 1965: often cited for "more facts raise confidence, not accuracy". Neither text nor abstract could be opened, so no number is claimed.
- [Keep the Friction Where It Matters](https://builder.aws.com/content/3Ld3UC6x9JtcEaL1Q31Lt49e0lf/keep-the-friction-where-it-matters-designing-confirmations-by-reversibility-not-convenience), AWS Builder Center, November 2026: one author's opinion, its numbers second hand.
- [Ask-Everything Permission Policies](https://agentpatterns.ai/patterns/anti-patterns/ask-everything-permission-policies/), AgentPatterns, August 2026: a second-hand account of the study in F36.
- [Agent Consent Patterns, Batch approval](https://agentconsent.dev/patterns/batch-approval/), undated: an opinion on approving many acts at once, which visor's closed list of asks does not hold.
- [Terraform, saved plans](https://developer.hashicorp.com/terraform/cli/commands/plan), undated: apply exactly the plan that was read. The same rule as F25, which is law.
- [Auto mode in production](https://claude.com/blog/auto-mode-in-production), and five write-ups by others of the same figures: the vendor's own post in F31 is the source.
- [arXiv 2509.08010](https://arxiv.org/abs/2509.08010), on over-reliance: downloaded, not read.
- Bezos's one-way and two-way doors: the origin of the words, an opinion with no measure. Chen, Moskowitz and Shue on runs of like decisions: found in a search, belongs to the triage field. Baymard on accidental taps: belongs to the phone field.

## What stays open

- **Undo against confirm:** no experiment was found. **The press on the target row** (rule 6) is untested. Both can be tried in visor: count the acts taken back, or stopped on a wrong target.
- **How strong the pre-pick pulls this user:** visor's own record can say. It keeps whether each choice was the recommended one (`model/records.ts#recommended`): compare the share two weeks before and two weeks after the pre-pick is gone.
- **The 100 words:** arithmetic. Measure the length of the last 30 cards and the time each took.
- **How many asks a day are too many** for one developer: no source has the number.
- **Checked again on 23 December**, against the saved source texts, and right: the four screens' rates and times and the 7 of 30 (F1), the lower bar for proof (F15), the 27.24%, the pull of an endorsement and the corrected 0.12 (F20), 16% and 41% and the 80.6% (F22), 24.8% after two years (F23), the two sentences of F24, 39%, 3%, 13.6%, 17% and 5% (F31), the odds, the 7.4% to 26.2% and the 91.7% (F33), 27.9% to 42.4% (F34). Corrected: F33 (only 49 of the 100 cues named the issue) and F13 (experiment 1 shows the gap without time pressure too).
- **Not checked again:** every other number, the shares computed from F24's table (47, 21, 83, 60, 58, 55, 71, 87) and F13's table 2 among them. They stand as the earlier agents read them on 22 December.
