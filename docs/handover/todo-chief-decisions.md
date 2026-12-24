# To do: the chief's page and the Decisions page

The chief's page is built (`app/ChiefTab.tsx`, `app/ui/Queue.tsx`). The Decisions page has a brief and no code yet. Bring it to the mockup of the redesign, as a whole page.

The chief's page, against the mockup, each difference with its reason:

- One line holds the place, the task and the two arrows, on a laptop too: the mockup puts the task's name in the quiet line there. One form serves both widths.
- "The chief decided 4 for you" opens a list inside the chief's page, with Take it back. It moves to the Decisions page once that page has the press.
- A decided sheet stays until the user presses Next, with Take it back, as on a task's page. The line that named the last decision for four seconds is gone.
- "The chief keeps in mind", the task cards in the chat and the box "Tell the chief" are not drawn: bb owns the chat beside the page.

The user, on 24 December 2026, on a first part that looked too much like the old screens: "well it doesn't quite look like the mockups you showed me, it looks alot like what we have today". The mockup is the target.

## Sources, in `docs/research/ui-redesign/`

- `mockup/index.html`: the clickable mockup. Routes `#/chief`, `#/decisions` and `#/decided`, and `?bare=1` draws it with no frame. Read its code for sizes, colours and words.
- `pictures/before-after/laptop-chief.jpg`, `laptop-decisions.jpg` and `phone-decisions.jpg`.
- `build-order.md`, slices 4.1, 4.2 and 4.4, `ui-inventory-chief.md`, `ui-inventory-decisions.md` and `what-bb-must-allow.md`: only the parts you need.

## Scope

All paths are under `bb-plugin-visor`.

- `app/ChiefTab.tsx`, `app/ChiefSwitches.tsx`, `app/ChiefLine.tsx`, `app/DecisionsPage.tsx` and their tests.
- **The chief's page.** The first ask on its full sheet beside the chat, with why it is first. The chat's task cards as the mockup's rows: a name, an age, one sentence. "What the chief keeps in mind", folded. The box "Tell the chief...". bb owns the chat itself: say what its frame refuses.
- **The Decisions page.** The last answers, the user's and the chief's, in a column with a search. Beside it, the kinds of ask with how often the chief guessed right. Use the kinds and the guesses that the record holds today.

## Bounds

- Not here: letting the user hand one kind of decision to the chief (the switch of 4.4), and 4.3, 4.5 to 4.7. They change what the chief may do, not how a screen looks. Draw no press that does nothing: leave those presses out and list them.
- Reuse the sheet, the marks and the type of the session page (`app/ui`, `app/asks`). Never draw a second version.
- The rows are the sidebar's rows (`app/ui/TaskRow.tsx`, `rowSaid` in `read/row.ts`). Do the Decisions page first if the rows are not finished.
- While building: the typecheck, the lint, the touched tests by name, and a fast gallery draw of `chief` and `decisions`. No full check. After a fix, start at what failed.
- No Built report before the user has seen the pages: its Accept lands on main.
- What can be finished comes before what is complete: a small difference that needs a new fact goes on the list.

## Done when

Whole pages at 1440 and 390 px, in the tokyonight theme, with the same samples on both sides, stand beside the mockup, and each difference that stays has its reason. The pictures and the list are checked before the user looks.
