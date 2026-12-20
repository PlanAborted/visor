---
name: grill-me
description: Interview the user relentlessly about a plan or design until reaching shared understanding, resolving each branch of the decision tree. Use when user wants to stress-test a plan, get grilled on their design, or mentions "grill me".
---

Interview me relentlessly about every aspect of this plan until we reach a shared understanding. Walk down each branch of the design tree, resolving dependencies between decisions one-by-one. For each question, provide your recommended answer.

Ask the questions one at a time.

If a question can be answered by exploring the codebase, explore the codebase instead.

## Close by recording the outcome

The interview produces understanding, and understanding evaporates. Never end without writing the agreed shape down somewhere durable, whatever path led here:

- Inside a bb task: the agreed interface goes into the task's plan, as a decision in `visor_propose_plan`. The plan is what the build follows.
- Invoked standalone: state the decisions back as a short numbered list and ask where they should live (a bb task's plan, the ticket, or an ADR).

An ADR is the rare exception, not the default close: only a genuinely architectural decision earns one, per ENGINEERING.md's *Where ADRs apply*. Recording a routine shape in the plan is the normal ending.
