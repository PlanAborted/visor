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
