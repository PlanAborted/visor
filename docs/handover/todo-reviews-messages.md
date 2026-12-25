# To do: the Reviews page and the Messages page

A full brief with no code yet. Bring both pages to the mockup of the redesign, as whole pages. The user's word on the target is the one quoted in `todo-chief-decisions.md`.

## Sources, in `docs/research/ui-redesign/`

- `mockup/index.html`: the clickable mockup. Routes `#/reviews` and `#/messages`, and `?bare=1` draws it with no frame. Read its code for sizes, colours and words.
- `ui-inventory-reviews.md` and `ui-inventory-messages.md`: what each page does today. Lose no function.
- `what-bb-must-allow.md`: only the parts you need.

## Scope

- `app/ReviewsPage.tsx`, `app/MessagesPage.tsx`, `app/MessagesTab.tsx`, `app/Conversations.tsx`, under `bb-plugin-visor`, and their tests.
- Each page is a list, one sheet and a bar, as the mockup draws them.
- Every press of today's pages stays reachable.
- A press that posts to GitHub or Slack keeps its rule: the target is ticked first, then the verb, on the shared ticked press.

## Bounds

- Reuse the sheet, the marks, the type and the ticked press of the session page (`app/ui`, `app/asks`). The message sheet (`app/asks/send.tsx`) and the replies sheet belong to that page. Never draw a second version.
- The pages only, not the queue: `todo-rules.md` brings reviews and Slack messages into the one list (slice 2.6).
- Test no press against the real GitHub or Slack: fixtures and the practice bb only.
- While building: the typecheck, the lint, the touched tests by name, and a fast gallery draw of `reviews`, `messages` and `messages-tab`. No full check. After a fix, start at what failed.
- No Built report before the user has seen the pages: its Accept lands on main.
- What can be finished comes before what is complete: a small difference that needs a new fact goes on the list.

## Done when

Whole pages at 1440 and 390 px, in the tokyonight theme, with the same samples on both sides, stand beside the mockup, and each difference that stays has its reason. The pictures and the list are checked before the user looks.

## Built on 24 December: what differs from the mockup, and why

- **A comment on a review is a letter with its own press.** The mockup lists the comments with no press. Each one can be left out or put back, as on today's page.
- **The question follows what the user keeps.** With every "Must change" left out, it no longer asks for a fix. The mockup has one fixed question.
- **A drafted review names what nobody undoes** ("A revert does not undo a mistake", "Others see it at once") on its quiet line, as the other sheets do.
- **"Read it again" and the time of the last read stand under the list of reviews.** A repo GitHub did not answer for is named there in full, and no line then says that nobody asks.
- **"Your people" is a row under the conversations.** The mockup has no place for the list of colleagues, which today's page holds.
- **A conversation's quiet line says its kind** (a direct message, a channel) and not "read 10 s ago": the time of the read is not kept.
- **"Move it" stands beside each post, the user's own too.** The mockup draws it beside a colleague's post only. A post of the user's own can go to a task as well.
- **On a laptop no conversation opens by itself.** To open one marks it seen, and it would then wait on the user no more.
- **The field at a conversation's foot starts left of the words**, as on every other sheet with a field.
- **"Show on screen" is not in the box to the chief** on these two pages, which hold no task.
- **What is typed and changed is kept on this device** until it is sent. Today's pages lose it when the user leaves.
