# The phone today: what visor's UI shows at 390 wide

Our own reading, 23 December 2026, at commit 68b3eca: pictures of a practice bb at 390 x 844 with invented data, the counts of `journeys.md`, and the pieces and faults of the 13
`ui-inventory-<surface>.md` files. Heights are measured on the pictures, in CSS pixels.

## What it means for visor

1. **On the phone nothing opens on what waits.** A task opens on its list, the chief on its chat, a notification on the list. So the phone costs 145 presses for the 32 journeys
   where the laptop costs 129, and 54 of the 145 only bring the person to the place.
2. **The first 350 px are not the question.** In the chief's pane five lines of controls come first. On a task the facts, the purpose and the finished stages do.
3. **The bar at the foot covers what it asks about.** A note box, Send back and the press stand open at all times: 134 to 262 px of 796.
4. **The press and its proof are never on one screen** for a plan, a report, an answer or a set of replies. The person approves from memory.
5. **What the phone leaves out, it does not say.** Usage and Waiting on others are not drawn on the Overview, and no line tells it.
6. So the design is drawn for the phone first: the ask opens by itself, the question stands in the first 200 px, the bar is one line and one press, and the note opens only when asked for.

## Where the height goes

| Screen | Before the first word of the ask | At the foot | What is left for the content |
|---|---|---|---|
| Task page, its list | 48 bb bar, 60 view presses, then facts, purpose and finished stages: the ask starts at y 270 to 375 | 128: the box Tell the session | About 600, of which the ask takes 110 |
| Report, first screen | 108, then a title and a state line | 190: note, Send back, Accept | The first proof is on the second screen |
| Answer, first screen | 108 | 262: five lines on what Build this does, the box, three presses | A third of the pane is the bar |
| Plan, first screen | 108, then two choices with their answers picked | An open field, What to change | No press at all on the first screen |
| Chief's pane | 48, then 301 of controls: two toggles, place and arrows, counts, name, a row of icons | 134 to 186 | The card starts at y 349 |
| Overview | 48, then a sentence of two lines | none | The first press is at y 265 |
| Reviews | 48, name twice, a sentence, a press | none | The first card starts near y 370. The decision is 2.7 screens down |

The task's title is only in bb's bar. When visor cannot read something, the error takes that place, cut to "Notifications not read: HT...", and the title is nowhere.

## Each surface

- **Sidebar.** It slides over the page. Rows are 60 or 80 px, nine tasks fill a screen, two of three lines are the machine's words. A long name keeps its room, an ask of many words does not.
- **Overview.** One tall column. A long question leaves no letter of the task's name on its row. A row in flight is cut in both halves. "84 more wait in the chief's pane" opens the
  chief's chat, not the pane. Fourteen faults stand open at 80 px each, 1,230 px in all.
- **A task.** One view at a time: the list, the Intent, the chat, and the part that was pressed. The amber dot sits on Task when the question is in the view already on screen. A pressed
  step fills a screen with three short lines.
- **Intent and Build.** The answers keep two columns, so an effect wraps at two or three words a line and an empty half stands beside short answers.
- **Evaluate.** The decision comes before the evidence and scrolls away. A line not met shows only inside the words of the press.
- **Land.** Text boxes for a title and a body, edited with the phone's keyboard, stand open before the drafts are read.
- **The chief's pane.** One more press on an icon with no word. After a press the next item lands under the same finger. The switch's state is a dot of 6 px.
- **Messages.** Each label and each count of replies takes a line of 44 px. A new post shows only on the list, which is not on the screen.
- **Reviews.** Four boxes inside each other leave 260 of 390 px for a comment. Armed, two presses of the same grey read "Confirm" and "Approve".
- **Notifications.** The title is the plugin's word for the ask, and it opens the list.
- **Not on the phone at all**: the Show press, the drag of the list, every hint that needs a pointer to rest on it.

## The ten changes that would help a hand holding a phone the most

1. A notification and a row open the ask itself.
2. The question in the first 200 px, whole.
3. One press at the foot, 56 px tall, with the verb, the object and the place.
4. The note box opens from a quiet press beside it, never before.
5. One column of options, each a row of 56 px or more.
6. The proof directly under the question, the gap first.
7. After a press: the result in the same place, then the next ask by name. Nothing else moves for 400 ms.
8. The list of what needs the person is the first screen, with the first one ready at the thumb.
9. What is left out on the phone says so, with the way to it.
10. The task's title never gives its place to an error.

## What was not checked

- No hand held a real phone: the pictures come from a browser at 390 wide with touch sizes. A keyboard covers about 300 px more, and none was drawn.
- Reach zones are from `phone.md`, not from this user.
