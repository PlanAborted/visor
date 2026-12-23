# UI inventory: Decisions

Every piece of information, mark and press this surface shows, read on 22 and 23 December 2026 at commit 68b3eca from the code and the pictures of the gallery (invented data).
25 pieces, 5 faults. The index of all surfaces is `ui-inventory.md`.

**How the person gets here.** The rail, or an address

**How it is laid out.** One column of at most 768 px, scrolling: title, totals, the box of the chief's guesses, search, eight kind presses, then days, newest first, each record in two to seven lines. The same on a phone, with the kind presses on three rows.

## What is wrong with it

- **A page to find one decision opens on a title, a tally, a box of match counts, a field and eight presses: the first record starts under all of it.** On a phone the first screen holds at most one record.
- **A record reads as up to seven separate lines of equal weight: question, choice, options, note, why, guess, source.** The eye finds no line to scan for: the question and the answer have to stand out.
- **The match counts are shown with no consequence: nothing lets the person act on "12 of 14".** It is the evidence for trust by kind, and there is no press beside it.
- **A past decision of the person's cannot be changed from here: only the chief's can be taken back, and that on another page.** Who finds an old decision often wants to change it.
- **The kind words mix kinds and stages (Evaluate, Land, Departure).** A stranger cannot tell what "Land" was a decision about.

## Every piece

Verdict: keep, say it better, move, fold (one press away), drop. "Serves" is what the piece is for.

| Piece | What it tells | Words it uses | When it shows | Serves | Verdict and why | In the code |
|---|---|---|---|---|---|---|
| `rail-entry` | The way to the page | Decisions | always | history | Keep. The record of past answers needs one fixed door. | app.tsx (navPanel) |
| `title` | What the page is | Decisions | always | orient | Drop. bb's title bar already says it. | app/DecisionsPage.tsx#DecisionsPage |
| `totals` | How many answers are the person's and how many the chief's | 42 taken by you, 9 by the chief in your place. | once read | trust | Say it better. A tally decides nothing. The two numbers help beside how many were taken back. | app/DecisionsPage.tsx#DecisionsPage |
| `purpose-line` | Who searches these records | Sessions and the chief search this before they ask you again. | always | trust | Keep. It tells that an answer teaches the system (idea 8). | app/DecisionsPage.tsx#DecisionsPage |
| `match-title` | The box on the chief's guesses | How often the chief guessed your answer | once a guess was stored | trust | Say it better. It is the evidence for letting the chief decide a kind, and it does not say so. | app/DecisionsPage.tsx#DecisionsPage |
| `match-rate` | Per kind, how often the guess was the answer | Question 12 of 14 | per kind with a guess | trust | Move. Belongs beside the choice it supports: which kinds run without the person. | app/DecisionsPage.tsx#matchRates |
| `search` | Search in question, choice, note, task and options | Search what you decided | always | history | Keep. The page exists to find one decision. | app/DecisionsPage.tsx#DecisionsPage |
| `kind-filter` | Eight presses that keep one kind | All; Questions; Plans; Evaluate; Answers; Pull requests; Replies; Messages | always | history | Fold. Search finds more than a kind does. Eight presses stand before the first record. | app/DecisionsPage.tsx#GROUPS |
| `day` | The day, and how many records it holds | Mon, 21 Dec 2026 7 | per day | history | Keep. Time is how a person remembers a decision. | app/DecisionsPage.tsx#dayOf |
| `question` | What was asked | Do cancelled bookings get a duration too? | always | history | Keep. The thing looked for. | app/DecisionsPage.tsx#RecordRow |
| `kind-word` | The kind of record | Question; Intent; Plan choice; Plan; Evaluate; Answer; Departure; Land; Replies; Reply; Message | always | orient | Drop. The question says it. Two of the words (Evaluate, Land) are stage names, not kinds. | app/DecisionsPage.tsx#KIND_WORD |
| `choice` | What was chosen | Leave them empty | always | history | Keep. The answer itself. | app/DecisionsPage.tsx#RecordRow |
| `recommended` | Whether it was the recommended option | the recommended option; not the recommended option | when options were offered | trust | Say it better. Only the second case tells something. | app/DecisionsPage.tsx#RecordRow |
| `by` | Who decided | You; Chief, in your place; Chief, taken back by you | always | trust | Keep. Idea 7: a decision taken in their place stays visible. | app/DecisionsPage.tsx#RecordRow |
| `overruled` | A chief's decision the person took back | struck through, at 60 % opacity | when taken back | trust | Keep. It shows the way back was used. | app/DecisionsPage.tsx#RecordRow |
| `task-link` | The task it belongs to, with its key as a link | SHOP-38 Refund a bake | when the task is known | history | Keep. The way to the context. | app/DecisionsPage.tsx#RecordRow (KeyedTitle) |
| `options` | The options that were offered | Offered: Leave them empty · Fill them with zero | when options were offered | history | Fold. Needed when a decision is read again, not to find it. | app/DecisionsPage.tsx#RecordRow |
| `note` | The words the person added | Your note: only for this year | when there is one | history | Keep. Their own words carry the reason. | app/DecisionsPage.tsx#RecordRow |
| `reason` | Why it was decided so | Why: you chose the same for the date picker | mostly on the chief's | trust | Keep. A decision with no reason cannot be judged later. | app/DecisionsPage.tsx#RecordRow |
| `guess` | What the chief would have chosen, shown after the answer | The chief would have chosen: Leave them empty (same) | on the person's own, when a guess was stored | trust | Move. Idea 8: worth showing at the moment of the answer, and here only when it differs. | app/DecisionsPage.tsx#RecordRow |
| `source` | Where the record comes from | From a plan | when set | machinery | Fold. Machinery. | app/DecisionsPage.tsx#RecordRow |
| `loading` | The records are being read | Reading the decisions… | before the first read | orient | Keep. An honest state. | app/DecisionsPage.tsx#DecisionsPage |
| `failed` | The records could not be read, and why | The latest decisions could not be read | on a failed read | see-problem | Keep. Idea 6. | app/DecisionsPage.tsx#DecisionsPage (ReadFailed) |
| `empty` | No record at all | No decision yet. Each answer you give in a pane lands here. | with none | orient | Say it better. "in a pane" and "lands" are visor's words. | app/DecisionsPage.tsx#DecisionsPage |
| `no-match` | The search found nothing | Nothing matches. | search or filter with no result | orient | Keep. An honest state. | app/DecisionsPage.tsx#DecisionsPage |
