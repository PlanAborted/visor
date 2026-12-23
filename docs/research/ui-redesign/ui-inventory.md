# The UI of today, piece by piece

Every piece of information, mark and press visor shows, read on 22 and 23 December 2026 at commit 68b3eca. One file per surface holds its pieces, with the words
they use, when they show, what they serve, the verdict and the place in the code. This page is the index and what the whole says.

**How it was read.** Eleven agents read one surface each, the code and the gallery's pictures side by side. The last two surfaces (Decisions, Outside visor) were read by the
main session. All data in the examples is invented (the gallery's own). A verdict is one reader's judgment against one question: does this take a decision off the
person, make one of theirs faster or better, or prove that one of these holds?

## What it means for visor

1. **1,789 pieces.** A person who looks for a minute meets 142 kinds of thing in the sidebar alone, and 260 in the list of one task.
2. **Three pieces in four are said twice.** 1,319 of the 1,789 also show on at least one other surface or place, often in other words.
3. **One in five does not earn its place where it is.** 214 can go and 169 can wait one press away. The most common reason to go is that it tells how the plugin works.
4. **What is right is mostly said wrong.** 537 pieces are worth keeping in better words, 177 in a better place. Only 692 stay as they are.
5. **585 pieces serve a decision or an act.** They are spread over eleven panes and shapes (`asks-and-cards.md`).

| Surface | Pieces | Keep | Say it better | Move | Fold | Drop | Faults |
|---|---|---|---|---|---|---|---|
| [The sidebar](ui-inventory-sidebar.md) | 142 | 54 | 58 | 6 | 12 | 12 | 24 |
| [The Overview](ui-inventory-overview.md) | 196 | 62 | 58 | 18 | 17 | 41 | 20 |
| [The task's list](ui-inventory-task-list.md) | 260 | 133 | 61 | 24 | 14 | 28 | 26 |
| [Intent](ui-inventory-intent.md) | 122 | 39 | 32 | 17 | 25 | 9 | 31 |
| [Build](ui-inventory-build.md) | 162 | 42 | 50 | 20 | 28 | 22 | 26 |
| [Evaluate](ui-inventory-evaluate.md) | 145 | 55 | 40 | 19 | 11 | 20 | 19 |
| [Land](ui-inventory-land.md) | 145 | 50 | 40 | 22 | 16 | 17 | 20 |
| [Answer](ui-inventory-answer.md) | 160 | 69 | 38 | 14 | 15 | 24 | 24 |
| [The chief's pane and lines](ui-inventory-chief.md) | 193 | 88 | 53 | 10 | 24 | 18 | 27 |
| [Messages](ui-inventory-messages.md) | 147 | 51 | 63 | 18 | 3 | 12 | 28 |
| [Reviews](ui-inventory-reviews.md) | 67 | 16 | 36 | 5 | 1 | 9 | 20 |
| [Decisions](ui-inventory-decisions.md) | 25 | 14 | 4 | 2 | 3 | 2 | 5 |
| [Outside visor](ui-inventory-outside.md) | 25 | 19 | 4 | 2 | 0 | 0 | 3 |
| **All** | **1789** | **692** | **537** | **177** | **169** | **214** | **273** |

| What a piece serves | Pieces | Keep | Say it better | Move | Fold | Drop |
|---|---|---|---|---|---|---|
| To decide | 362 | 152 | 129 | 44 | 12 | 25 |
| To act | 223 | 115 | 68 | 23 | 7 | 10 |
| To trust | 223 | 75 | 83 | 29 | 27 | 9 |
| To see a problem | 219 | 100 | 84 | 25 | 1 | 9 |
| To find one's way | 227 | 83 | 76 | 14 | 12 | 42 |
| To follow the work | 153 | 69 | 46 | 7 | 14 | 17 |
| To look something up | 145 | 42 | 17 | 8 | 48 | 30 |
| How the plugin works | 135 | 31 | 17 | 16 | 24 | 47 |
| What happened before | 102 | 25 | 17 | 11 | 24 | 25 |

## The faults that cross surfaces

Each was found on a picture or by running the code. The surface's own file holds the full list.

1. **The page never opens on what waits.** A task that needs the person opens on its last view, else on its Intent, whose first words are "What was built: Not built yet." On 49 of the
   gallery's 113 task pages the list holds a yellow mark and the open view shows nothing of it.
2. **One queue, four counts.** At one moment: 65 on the chief's row, 58 on On you, 65 in the Overview's first line, 68 in its tile. One counts items, one counts tasks, one adds Slack.
3. **The row hides the question.** Nine rows in one picture say "Decide 1 question". The question's own words exist, and the notification prints them.
4. **Yellow is on what is not the person's, and missing on what is.** Failing checks carry the person's mark while Claude fixes them. An approved pull request that waits for a merge has less.
5. **What went wrong reads as done.** A pull request closed without a merge says "Merged" in green on its card. A command that failed gets a green check. A task closed on a plan
   nobody approved shows four green stages.
6. **A gap hides under what is right.** A line that is not met stands below every line that is met and all their pictures. In an answer it sits in a closed fold.
7. **The press comes before the reason.** Land again, then why it stopped. Accept, then the proof. On a phone the presses take 134 to 190 of the first 796 px.
8. **What the press does is said too late, over what it is about.** The line of the second press covers "Not verified", or the message it will send.
9. **Presses that end a thing do not say so.** "Agree" closes the task. Opening a Slack conversation marks it as answered.
10. **Work the person did is lost without a word.** A pick, a typed note, dropped comments: gone when they look elsewhere and come back.
11. **A session that stopped on an error has no mark.** The list never reads bb's error state.
12. **An all-clear with nothing read.** Reviews says "No pull request asks for your review" under "Not read". The Overview's green line does not count reviews or faults.

## What was not checked

- The verdicts are ours. Blind readers judge the words that stay (`blind-readers.md`).
- The gallery draws invented tasks. A real day holds fewer states at once, and `what-waiting-is-made-of.md` says which.
