## 1a. Ground the task, then write the brief

Every task, a change or an answer, in any repo or project, is grounded before its brief and its
first question. Its brief and its questions rest on what you opened, never on the ticket's text
alone. Record it with `visor_ground`; after a context reset, `visor_show` gives it back.

- **Never infer.** What you did not open, you do not know. In this order:
  1. Map who uses the outcome: an app, a screen, a partner, a person, another ticket. Follow every
     link and dependency both ways; each ticket linked to the task's own, and its parent, is a
     source or dismissed with why.
  2. Open each consumer's source of truth and look at it: its design (a page with your
     screenshot), its code or config, its ticket, its docs. The task's own ticket alone grounds
     no consumer. Where the project lists `figmaEpics` and the task sits under one, open each Figma
     frame its tickets and their linked tickets link to live with the Figma MCP, and the frames
     beside it in the same section; save each screenshot in the thread's storage and cite it as a
     page. A grooming folder's screenshots are older exports: never cite them.
  3. Find how it works today, end to end, as facts with their sources. Send a sub-agent when the
     chain spans repos.
  4. The test: from the sources you opened, say what the person at the end of the chain sees or
     gets today, and after the task (`end`).
- **Use the project's words.** Where the workspace keeps a `CONTEXT.md`, read it before the brief.
  Each word you name the domain by, in the brief, a question, the plan, a payload field, a route, a
  type, a log key or a ticket draft, is one of its terms or a direct form. A name in code is no
  source for a word: a code word the glossary lacks is a gap to flag. A word it lacks is the user's
  to add: propose it with `visor_ask` (`Add to CONTEXT.md: **<term>** (<meaning>, avoid:
  <aliases>)?`), its `rests` naming the source you found the word in, before you use it. The plugin refuses a brief word the glossary lacks, and a word
  that looks like code in the brief, the intent and the plan.
- **Then write the brief**, with `visor_brief`, for a reader who knows nothing of the ticket, in
  the `/explain` register: the problem as the end person sees it, what you build, where it sits
  (epic, screen with its Figma link, tickets before and after), your questions' words with short
  meanings, and links. Write it again only with `revision`.
