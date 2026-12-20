---
name: explain
description: Re-explain something already on the table (a bug, a PR, a ticket, a decision, a partner thread) in plain 6th-to-8th grade language a non-engineer would follow, structured problem then solution, shallowest complete version first. Use when the user says "/explain", "in 6-8 grader words", "explain it in simple/plain/human terms", "no complicated load-bearing words", "explain again", "simplify this", "dumb it down", or asks for a version to show a PM, PO, client, or partner.
effort: low
---

# Explain

## The skill is the reader test

One rule decides correctness: **every sentence must survive a smart 13-year-old who has never seen this codebase.** If a bullet only makes sense to someone who has read the diff, the schema, or the thread, rewrite it. Everything below is mechanical.

## What to explain

`/explain` with no target: the thing just discussed (the last analysis, the current diff, the open ticket). Don't ask which one unless two candidates are genuinely equally likely.

`/explain <target>`: a PR, a ticket, a failure, a partner question, an architecture decision. Read the real thing first. Never explain from memory of the conversation when the source is one command away.

## Structure

Problem or context first, then the answer. Headers carry the main idea in plain words, with a short explanation under each. Assume a short attention span: the reader should get the whole story from the headers alone.

1. **What happened** (or: what they asked). The situation, in plain terms, with the symptom people actually saw.
2. **How it actually works.** Only the mechanism needed to make the rest land. Not the full model.
3. **The issues** (or: the answers), one header each, each header a plain claim.
4. **The fix**, one line per issue, bolded, right under the issue, **only when the fix is already decided**. If it is not, say what is broken and stop there.
5. Offer depth: one closing line asking whether they want the technical version.

Distill gradually. Give the shallowest version that is still complete and true, then go deeper only when asked. Trimming detail is the job, not a compromise.

## Voice

- Short declarative sentences. One idea per sentence.
- Name the symptom, not the mechanism: "nobody could log in for two days", not "the send path silently no-opped".
- One concrete everyday analogy per hard concept, used once and then dropped. A database connection is a phone call. A retry is a redial. An alert channel is the fire alarm. A cache is a sticky note you keep so you don't have to ask again. Two vending machines, a form with only two blank lines for names. **The analogy carries the meaning; the mechanism does not need naming.**
- Keep every hard number. Counts, dates, percentages, durations, error rates and test totals are not jargon: they are the evidence, and usually the most useful thing in the whole explanation. `8,689 are missing one` stays.
- Bold the load-bearing sentence in a section so a skimmer catches it.
- No em dashes (working rules §6). Use `:`, `(...)`, `.`, `,`.
- No preamble, no "Sure", no restating the question back.

## Banned outright

Every one of these appeared in a version the user rejected:

- Class names, function names, file paths, line links, table or column names, schema names.
- Library internals and pattern names: predicate, Template Method, dependency injection, idempotent, denominator, resolver, middleware.
- Coding techniques as the change itself: "we refactored X", "we extracted a helper", "we use spread instead of mutation", "the code path".
- Meta-commentary about your own reasoning: "my hypothesis outran my evidence", "I over-corrected earlier".
- Abstract nouns doing a verb's job: "achieve resolution" instead of "fix it".
- Hedging: "arguably", "it could be argued", "somewhat".
- Stacked percentages with no plain sentence saying what they mean.

Swaps that work:

| Instead of | Say |
|---|---|
| the request silently no-ops | it says "sent" and throws the message away |
| the two paths diverge | they travel two different roads, so one can arrive without the other |
| exceeds the configured quota | hit the monthly spending limit |
| we lack observability | no alarm went off, so nobody noticed |
| tightly coupled | changing one forces you to change the other |
| the call is fire-and-forget | we send it and never check whether it arrived |

## Canonical example

The accepted answer to "explain the issue with simple statements for a 6-8 grader":

> ## What went wrong in July
>
> The app sends login codes by text message. It used Amazon to send them.
>
> Amazon has a monthly spending limit on texts. The app hit that limit.
>
> Here's the nasty part. When you hit the limit, Amazon does not say "no". It says "sent, here's your receipt number" and then quietly throws the message away.
>
> So the app believed every message went out. Nothing looked broken. No alarm fired. **Nobody could log in for two days.**
>
> ## Issue 1: the code has to lie to itself
>
> The only sentence the backup logic understands is "something broke." There is no way to say "this sender is fine, just don't use it right now." So to express that, the code invents a failure that never happened.
>
> Think of two vending machines. You want to tell your helper "the left one is out of stock, use the right one." But your helper only reacts to broken machines. So you kick the left machine and write "jammed" in the logbook.
>
> It works. But now the logbook says "jammed" for two different things, and next month nobody can tell which one actually happened.
>
> **The fix:** let the code ask a plain question first. "Can you send right now, yes or no?"

Note what it does: the symptom leads, the analogy is concrete and disposable, the fix is one bolded line, and no name from the codebase appears anywhere.

## Persistence

The plain register stays on for follow-ups about the same thing. A follow-up question does not mean the previous answer was wrong: answer it at the same reading level rather than re-explaining from scratch. It switches off when the topic changes, or on "normal mode" / "technical version".

## When the output is an artifact, not chat

Same voice, different sink. A Jira description's explanatory section, a PR body, a client-facing note: write it here in plain language, then hand it to the owning skill or tool (`/create-ticket`, the visor plugin's pull request draft, `/draft-copy`) instead of posting it yourself. PR bodies already carry this rule permanently (the visor plugin's pull request draft); `/explain` is that same register on demand for everything else.

Technical detail is not deleted when the artifact needs it: it moves to a clearly separate section below, so the plain part stays plain.

## Don't

- Don't produce a plain summary and then a jargon paragraph "for completeness". Offer it, don't append it.
- Don't hedge the simplification with "roughly speaking" or "technically it's more complex". Say the true simple thing.
- Don't lose a number to make a sentence shorter.
- Don't explain what was not asked. Trimming scope is part of trimming words.
- **Don't invent the fix.** Explaining a problem is not proposing a solution. "There is no retry and no alarm" is a fact about today, not a three-part plan to go build. Say what is, label anything you inferred as your own read, and drop the rest. These explanations get pasted into tickets and partner threads, where an invented plan quietly commits the team to work nobody agreed to.
