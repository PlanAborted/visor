# Asks and cards: the anatomy of everything that can wait on the person

Read on 23 December 2026, at commit 68b3eca: the closed list in `read/asks.ts` (`ASK_LIST`), the cards that draw it (`app/StageParts.tsx`, `app/Intent.tsx`,
`app/PlanTab.tsx`, `app/BuiltTab.tsx`, `app/AnswerTab.tsx`, `app/PullsTab.tsx`, `app/RepliesTab.tsx`, `app/Messages.tsx`, `app/ReviewsPage.tsx`, `app/ChiefTab.tsx`), and
the 359 pieces of the UI inventory that decide or act on these panes.

## What it means for visor

1. **Ten kinds, eleven designs.** Each kind has its own card, and the chief's pane draws a second one for most of them. The fields are nearly the same.
2. **The same act has three different words.** To say no is "Send back", "Reply", "Or correct it", "No", "Drop" or nothing at all. To say yes is "Answer", "Go",
   "Yes, that is right", "Approve", "Accept", "Agree", "Open", "Post", "Send" or "Merge". Five of these do not say what happens.
3. **The press does not always match the stakes.** "Agree" ends the task and hides it with one press. A pick between two options that a revert undoes can take two.
4. **One sheet holds all ten.** Nine slots, always in the same order. A kind fills the slots it has and skips the others. Nothing is lost.
5. **Two things that ask are not on the list**: a pull request that no longer matches its draft, and a merge a branch rule blocks. Both stop the work in silence.

## The ten kinds today

| Kind | The question it draws | What stands before the press | How no is said | Presses | Undone by a revert | The chief may take it |
|---|---|---|---|---|---|---|
| Question | The session's question, in plain words, then its exact wording | Options with an effect each, the first one marked already, facts and sources in a fold | A note with an option | 1, or 2 when one way | Said when it is not | Yes |
| Command (Go) | The command's question | The words it posts or the command, two options (Go, No), nothing marked | The option No | Pick, then 2 | Said | Never |
| Interview question | The question | Answers with an effect each, Claude's own marked in green, room for own words | Own words | Pick, then 1 | Not said | Yes |
| The intent written back | "Is this what you mean?" | Done when, not wanted, also touches. In the chief's pane the purpose is missing | "Or correct it, in your own words" | 1 | Not said | Yes |
| Plan | "Approve the plan?" and why it is heavy | Its choices (first option marked), approach, steps, what it leaves out, risk, diagrams | A note and Send back | 1, or 2 when heavy | In the plan's risk | Yes |
| Report | "Accept what was built?" | The outcome, the lines agreed, departures, not verified, the check, the diff | A note and Send back | 1, or 2 on main or with a line not met | Only once the first press is taken | Yes |
| Answer | None: "Agree with the answer" | The answer, its mockups and pictures, what it read | Reply | 1 | Not said. It closes the task | Never |
| Pull requests to open | "Open 2 pull requests?" | Title, reviewers, body, danger, the check, the diff | A note and Send back | 2 | In the danger line | Never |
| Replies to post | "Post 3 replies?" | Each comment with its reply and a box to keep it, corrections of the description | Untick one, or a note and Send back | 2 | Not said | Never |
| Message to send | None: the message itself | Whom it goes to, the text, open to edit | A note and Send back | 2 | Not said | Never |
| Merge | None: the pull request's row | Its state, its open conversations | Nothing | 2 | Not said | Never |

(Eleven rows for ten kinds: the interview's question and the intent written back are one kind in the code and two cards on the screen.)

## What waits on the person outside the list

| What | Its card today | What is missing |
|---|---|---|
| A card of bb's own in the chat | "Answer the card in the thread" | A press that goes there |
| No workspace | "Workspace setup failed" | The reason (it stands only in the task's list) and any press |
| A pause | "Held: resume it, or tell the chief" | Nothing: it should not ask at all |
| A small task that stopped short | "Stopped short of its ask: start a task for what is left, or close it" | Both presses it names |
| A landing that stopped | Land again, with the reason under it | A choice: let Claude fix it, or try again as it is |
| A step that is the person's | "Do your step 2", with "I did it" | What to do, on the card itself |
| A word the chief waits for | "Tell the chief the word step 2 waits on" | The question, and a place to answer it |
| How a project lands | "Name how this project lands in the visor plugin's projects setting" | A press for each answer |
| A pull request that differs from its draft | A block on the Land view: Update, or Keep it as it is | It is no ask: the merge is held and the task reads Waiting |
| A colleague's pull request to review | A card on the Reviews page | It is on another page, with a count of its own |
| A colleague's Slack message | A row on the Messages page, and on the Overview | The same |
| "Send Claude on", 16 forms | A card with one press | A decision: there is none |

## Where two cards ask the same sort of thing and differ

1. **A marked option.** A question, a plan's choice and the switch to a build come with the first option already marked. An interview question and a command do not.
2. **The recommendation.** "Recommended" on a question, a green tag "Claude's own" on an interview question, nothing on a command.
3. **The warning of a one-way act.** Above the options on a question. In the fold of the plan's risk. Only after the first press on a report. Never on an answer, a merge or a message.
4. **The note.** A fold on a question. An open field on a plan. In the bar on a report. A typed note turns the main press off, and a red line says why.
5. **What happens after.** A question brings the next one. A message goes away with no word that it was sent. "Agree" closes the thread, and the page says nothing of it.
6. **Taking back.** Possible for a decision the chief took. Not for the person's own, on any card.
7. **Purpose.** On the task page the intent is a tab away. On the chief's card for the intent, the purpose, which is what is being agreed, is left out.
8. **A colleague's review.** The only act in the person's name with no way to send the draft back to Claude.

## The one sheet

Nine slots, in this order, for every kind. The bar at the foot is the last two.

| Slot | What it holds | Rule |
|---|---|---|
| 1. Quiet line | The kind, how long it has waited, whether it can be undone | One line, quiet ink |
| 2. The question | A sentence that ends with a question mark, in the person's words | 20 px, two lines at most |
| 3. Why | What it is for, or what goes wrong without it | One or two sentences |
| 4. Not checked | What nobody verified, and why | Same ink and size as what was checked. Skipped when all was |
| 5. The choice | Rows, one effect each, nothing marked, "Recommended" as a word with its reason | Skipped when the only answer is yes or no |
| 6. The proof | What was seen: lines agreed with the value read, pictures, the diff, the exact words or the command | Open. A fold only for what repeats |
| 7. Decided for you | What the chief settled that this rests on, with Take back | Skipped when nothing was |
| 8. What follows | One sentence: what will have happened after the press, and to whom | In the bar, before the press |
| 9. The presses | One quiet (Ask for changes, or its own word), one filled: verb, object, place | Always in view, at one place. After the press: the result, Take back, the next ask |

## What each kind puts in the slots

| Kind | The question | The choice | The proof | The press | The quiet press |
|---|---|---|---|---|---|
| Question | Its own words | 2 or 3 options, and "In your own words" | The facts it rests on, their pictures | Answer: [the option] | none |
| Command | "[Do this] on [target]?" | None. The row that names the target is pressed first | What it changes, how long it takes, the way back, the command | Run it on [target] | Do not run it |
| Interview question | Its own words | Its answers | What was already decided | Answer: [the option] | In your own words |
| Intent | "Is this what you want?" | None | The purpose, how it is judged done, what is not wanted | Yes, plan it | Change something |
| Plan | "Approve the plan to [purpose]?" | Its choices, by name | The steps, the one that cannot be undone marked, what is not in it | Approve the plan | Ask for changes |
| Report | "Accept [the thing]?", with the lines not met in the question | None | The lines agreed, each beside what was seen, then what differs from the plan | Accept and merge into main | Ask for changes |
| Answer | The person's own question | Build it, or close it | The answer, then what it rests on | Build it | Close the task |
| Pull requests | "Open 2 pull requests?" | None | Title, reviewers, the text that goes out, the check | Open 2 pull requests | Ask for changes |
| Replies | "Post 3 replies to [name]?" | Each reply on or off | The comment beside its reply | Post 3 replies | Ask for changes |
| Message | "Send this to [name]?" | None | The text, open to edit | Send to [name] | Ask for changes |
| Merge | "Merge #12 into main?" | None | Who approved it, the check, open conversations | Merge #12 into main | Not now |
| Stopped | "[What did not happen]: [why]" | Claude fixes it, or try again as it is | What failed, the last lines | Let Claude fix it | Tell Claude something |

Presses: one where a revert undoes it. Two, in two places, where it does not: the row that names the target, then the verb.

## Where each lost thing goes

- The exact wording of a question: under the plain one, one press away.
- The version of a draft: under "How it got here", with what was asked of the last one.
- "Show" (record the screen and the voice): beside "Ask for changes", where words are written.
- "Send Claude on": gone as an ask. The box "Tell Claude..." on the page still sends any word at any time.
- The two answers of a pull request that differs from its draft: an ask of its own, with both titles side by side.

## What was not checked

- Whether a marked option changes what people choose here. The research on it is in `decision-card.md`.
- The two presses in two places are ours: no study measured them.
