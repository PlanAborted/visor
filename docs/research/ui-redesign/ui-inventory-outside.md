# UI inventory: Outside visor (notifications, bb, the ticket board)

Every piece of information, mark and press this surface shows, read on 22 and 23 December 2026 at commit 68b3eca from the code and the pictures of the gallery (invented data).
25 pieces, 3 faults. The index of all surfaces is `ui-inventory.md`.

**How the person gets here.** Each comes to the person or stands around the panes

**How it is laid out.** No layout of its own: notifications on the phone and the laptop, cards in a chat, bb's toast, the ticket board, and bb's rail, title bar, side panel and composer.

## What is wrong with it

- **A notification names the task and "Approve or send back the plan": the question is not in it, and it opens the thread, not the ask.** It can be neither answered nor safely ignored from the lock screen.
- **A failed read of the notification switch is a red line in the title bar of every page.** The reddest thing on the screen is about a setting.
- **Reviews and Messages carry counts of their own in the rail.** Three places count what waits, with three numbers.

## Every piece

Verdict: keep, say it better, move, fold (one press away), drop. "Serves" is what the piece is for.

| Piece | What it tells | Words it uses | When it shows | Serves | Verdict and why | In the code |
|---|---|---|---|---|---|---|
| `push-title` | The task that has something for the person | Double refunds on cancelled orders | 2 seconds after an item enters On you, once an item | decide | Say it better. The title is the task's name: the question itself is not there. | domains/tasks/notify.ts#createNotifier; kernel/push.ts#push |
| `push-body` | The move, in the list's words | Approve or send back the plan | with the title | decide | Say it better. It can be neither decided nor dismissed from these words. | domains/tasks/notify.ts#createNotifier (move.text) |
| `push-quiet` | An item counted as notified while every channel is off | On you kept quiet for a task: every channel is off | all channels off | machinery | Keep. Turning the bell on sends no backlog. | domains/tasks/notify.ts#createNotifier |
| `push-deferred` | A task set aside until a date sends nothing |  | while deferred | follow | Keep. A thing set aside must not ring. | domains/tasks/notify.ts#check (isDeferred) |
| `push-bb` | bb's own notices for a thread with no task: its cards and errors |  | threads with no task | see-problem | Keep. bb's own. | domains/tasks/notify.ts (header); bb push-notifications |
| `bell-switch` | Whether bb notifies at all | Notifications: on; off; Notifications not read: HTTP 404 | always | act | Move. A setting pressed once a week stands on every page, and its error is the reddest thing on the screen. | app/ChiefSwitches.tsx |
| `reset-kept` | The plugin cleared the session's context and the task goes on | Your context was cleared to keep it small, and the task goes on | after a clear | machinery | Keep. It explains a jump in the chat. It asks nothing. | domains/sessions/index.ts |
| `reset-failed` | The clear did not work, and the task goes on | Your context was not cleared, and the task goes on | after a failed clear | machinery | Keep. The same. | domains/sessions/index.ts |
| `card-description` | What the task is for, in the brief's and the agreed intent's words | **Done when** a cancel by the shop refunds the full price and staff see the state. | a task with a card, after its intent is agreed | reference | Keep. Colleagues read it there. Outside visor's UI. | read/card.ts |
| `card-steps` | The steps as a checklist, ticked as each is done | Steps, 3 of 7 | a task with a card | follow | Keep. The same. | read/card.ts |
| `show-press` | Start a recording of the screen and the voice, to say what to change | Show what to change; Show | on a laptop | act | Keep. Showing is faster than writing for a change of look. | app/ShowAction.tsx |
| `show-running` | A recording runs, and how it ends | Showing: press Escape to send | while recording | act | Keep. The person must know that it records. | app/ShowAction.tsx#LABEL |
| `show-sending` | The recording is being sent | Sending the show | after Escape | follow | Keep. A wait of seconds, said in place. | app/ShowAction.tsx#LABEL |
| `show-failed` | The recording did not work | The show failed. | on a failure | see-problem | Say it better. It says neither why nor what to do. | app/ShowAction.tsx#failedToast |
| `show-command` | The same start, typed | /show | in a chat | act | Keep. A second way in, no room taken. | app.tsx (registerCommand) |
| `directive-task` | A task by name, with its state now | Refund a bake: Approve the plan | when the chief names a task | follow | Keep. Counted in full in chief.json. | app.tsx (messageDirective task); app/StatusLine.tsx |
| `directive-on-you` | What waits on the person, by name |  | when the chief lists it | decide | Keep. Counted in full in chief.json. | app.tsx (messageDirective on-you); app/ChiefLine.tsx |
| `start-on-overview` | bb opens on the Overview |  | a fresh load of the root | orient | Keep. The arrival is where the first decision should stand. | app/StartOnOverview.tsx |
| `defer-dialog` | Until when the task is set aside | Defer until; Tomorrow; Monday; a date | from the row's menu | act | Say it better. Counted in full in sidebar.json. | app/DeferDialog.tsx |
| `bb-rail` | bb's pages and visor's four | Home; Plugins; Skills; Overview; Reviews; Messages; Decisions; More; Settings | always (laptop) | orient | Keep. bb's own. visor adds four entries and takes New thread away. | bb; app.tsx (navPanel, sidebarNavigation) |
| `bb-rail-badge` | How many reviews or messages wait | 1 | when some wait | decide | Move. A second and a third count beside On you. | app/ReviewsPage.tsx#useReviewsBadge; app/MessagesPage.tsx#useMessagesBadge |
| `bb-title-bar` | Where the person is | Task / SHOP-38 Refund a bake | always | orient | Keep. bb's own. | app/TaskPage.tsx (pageTitle) |
| `bb-side-panel` | Terminals, Info, Diff, Messages of the task | Info; Diff; Messages | when opened | reference | Keep. The user asked for terminals, images and browser to stay there. | app/PageTabs.tsx |
| `bb-composer` | Where the person writes to a session | Ask for a follow-up. @ to mention files, folders, sections, or threads | in a chat | act | Keep. bb's own. | bb |
| `bb-foot` | Phone, provider usage, report a bug, more |  | always (laptop) | reference | Keep. bb's own. | bb |
