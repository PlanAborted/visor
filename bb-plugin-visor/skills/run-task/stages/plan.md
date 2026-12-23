## 2. Plan (medium and heavy)

- **Explore** each repo the ticket touches with one Explore agent each, in parallel: exact
  files, lines, current values. Compare what they return: the drift between repos is the value.
- **Slice vertically.** Each step is a change you test end to end, in one commit per repo, with a
  check you run. A one-layer step is re-sliced. Every command is yours: a user step needs them in person.
- **A step that can run only once the task landed is an after-landing step.** Give it `afterLanding` true, put it last, and say in `ends` what ends it:
  `now` (what you run, open or watch at once), `thread` or `ticket` (tie it with `visor_step`'s waits), or `date`, at most a week ahead: nothing wakes you on it,
  so once landed run `bb automation create --project <id> --name <name> --at <ISO datetime> --prompt <text> --target-thread "$BB_THREAD_ID"`.
  A step that waits on the user's next ask, or on an event nobody scheduled, is not a step, and its plan is refused: prove it before the report on a real or practice case, or name it in the report's `unverified`. Never set a step waiting on its own task's landing, which needs the Built report:
  `visor_step` refuses it. Propose the plan again as a `revision` with that step after the landing, then hand the Built report over.
- **Name what a revert does not undo.** Set `oneWay` on each step whose effect stays after a revert, and give `purpose`, the words that complete "Approve the plan to ...?".
- **Cover every acceptance criterion.** Each one (or each stated requirement, when the ticket
  lists none) maps to a step, named in that step's check (`AC2: …`), or to `notDoing` with its
  reason. A step no criterion asks for leaves the plan.
- **Settle every design before the plan.** A step that adds a shared abstraction, changes a public
  contract, moves a layer boundary or sets a pattern carries a real choice: put it in the plan's
  decisions, or ask it with `visor_ask` first. A fork with no named options yet is grilled
  (`stages/intent.md`). Never leave a shape for the build to invent.
- **Outline the code it changes.** When the work adds, removes or rewires a piece of code (a
  service, a controller, a hook, a screen, a job, a tool), give `outline`: each unit by its name in
  the code, its kind, its domain, and the members the work touches with their signatures; who
  calls whom; the events one unit emits and the units that handle them. It works the same for a
  backend, a mobile app, a web app or a plugin. Never put an outline in `flow` or in the chat.
- **Drawings, each named by its question.** Rules (`rules`, when cases end differently), Where it
  changes (`structure`, C4), Code it changes (`outline`), Data it changes (`er`, with
  `changesData`), States (`states`, for a changed field of a closed set) and How it flows (`flow`):
  the panes draw them in that order, on Plan as planned and on Built as built. Write the words
  first. `flow` orders messages between C4 elements and outline units, by id: each changed C4 link, and each changed
  call between two domains, is one. A light plan draws its C4 view, a medium or heavy one every view its report will.
- **Heavy adds two gates.** First, ask each fork of the whole approach as its own `visor_ask`, one
  at a time, recommended option first, answered from the code where the code can. Then spawn one
  `doubt-pass` agent with the approach lines and recommended options as claims, the repo paths
  and its records line (`docs/adr/`, when visor_begin listed records), and nothing of your reasoning. Put each claim it returns in `doubts`. A doubtful claim
  becomes a decision in the plan; a guard it found no evidence for becomes a question, not a step.
  The plan tool refuses a heavy plan without doubts.
- The agreed intent stands for the plan's approval: a plan proceeds at once and shows in the Plan
  pane. Only a heavy plan, a decision of the user's, or a change to a settings profile or the policy waits for them.
- **The plan and your notes are the build's only memory.** Once a change task's plan is in force,
  its build starts in a fresh context: write the plan so the build needs nothing else.
