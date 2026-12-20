# CONTEXT.md format

How a workspace's `CONTEXT.md` is written, adapted from Matt Pocock's CONTEXT-FORMAT. Read it before
adding or changing an entry. The rules for proposing terms are in working rules §8.

## Structure

```markdown
# {Domain Name}
{One or two sentence description.}

## Language

**{Canonical term}**:
{One or two sentences defining what it IS, not what it does.}
_Avoid_: {alias 1}, {alias 2}

## Relationships
- A **X** holds many **Y**
- A **Y** carries one **Z**

## Flagged ambiguities
- "term A" vs "term B": resolved as ... (why).

## Example dialogue
> Conversation between dev and domain expert demonstrating the terms in natural use.
```

## The notes beside it

A definition says what the thing is. The system facts behind it go in `CONTEXT-NOTES.md` next to
`CONTEXT.md`, under a heading named after the term, and the entry ends with a plain markdown link to
that section: table, column, endpoint and header names, counts and other numbers, dates, what an
investigation found, why it matters. Never `@`-import the notes file: it loads only when a term's
topic comes up.

## What belongs

- **Domain entities**: things the business reasons about (Member, Promotion, Coupon, Order).
- **Business concepts**: market segmentations, content types, regulatory categories.
- **Partner / integration names** when they carry domain meaning (e.g. a payment processor that defines the payment vocabulary).
- **Domain ambiguities**: when the same concept has multiple names in different parts of the system.

## What does not belong

- General programming concepts (REST, MVC, async).
- Tooling and infrastructure (Bitrise, Datadog, Renovate, CI runners, Jira projects).
- Architectural patterns (V4, RootStore, Coordinator). Those belong in project CLAUDE.md.
- Operational conventions (PR assignment rules, branch naming). Those belong in the workspace's `CLAUDE.md`.
- Well-known libraries (React, Sequelize, Tailwind).
- Acronyms self-explanatory from context (HTTP, JSON, SQL).

## When to split into CONTEXT-MAP.md + per-context CONTEXT.md

**Create lazily.** Don't pre-create CONTEXT-MAP just because the codebase has multiple folders or
services. The trigger is **multiple bounded contexts whose language genuinely diverges**: the same
term means different things in different parts of the system, and that's an intentional design
choice (not just drift).

Signals it's time to split:
- The same noun (e.g. "Member", "Order") starts meaning two different things in two namespaces, and merging them would lose meaning.
- A new project enters the workspace with a fundamentally different domain.
- The `Flagged ambiguities` section keeps growing and can't be resolved by picking one term, because both meanings are valid in their contexts.

When you hit one of those, promote:

```
workspace/
  CONTEXT.md                 ← becomes →     CONTEXT-MAP.md   (lists contexts + relationships)
                                             <path>/CONTEXT.md
                                             <other>/CONTEXT.md
```

Then update the project CLAUDE.md's `@CONTEXT.md` import to `@CONTEXT-MAP.md`. Per-context files are
loaded on demand (or via path-scoped Claude rules if you want them always-on in their subtree).
