## 2. Plan (medium and heavy)

- **Shape large or repeated work first.** A swarm's split, a new container, or one verb in four steps or more needs `design`: before you explore a method, spawn
  one `design-pass` agent whose whole prompt is this task's thread id. Weigh its shapes, then plan.
- **Explore** each repo the ticket touches with one Explore agent each, in parallel: exact
  files, lines, current values. Compare what they return: the drift between repos is the value.
- **Slice vertically.** Each step is a change you test end to end, in one commit per repo, with a
  check you run. A one-layer step is re-sliced.
- **A step that can run only once the task landed is an after-landing step.** Mark it `afterLanding`, put it last, and say in `ends` what ends it. Once landed,
  a `thread` or `ticket` is tied with `visor_step`'s waits, and a `date` with `visor_wait` until `time`, with the step in `holds`.
  Never set a step waiting on its own task's landing: propose the plan again as a `revision` with that step after the landing, then hand the Built report over.
- **Cover every acceptance criterion.** Each one (or each stated requirement, when the ticket
  lists none) maps to a step, named in that step's check (`AC2: …`), or to `notDoing` with its
  reason. A step no criterion asks for leaves the plan.
- **Settle every design before the plan.** A step that adds a shared abstraction, changes a public
  contract, moves a layer boundary or sets a pattern carries a real choice: put it in the plan's
  decisions, or ask it with `visor_ask` first. A fork with no named options yet is grilled
  (`stages/intent.md`).
- **Drawings**: write the words first, then the views the plan tool names for the change: a light plan its C4 view, a medium or heavy one
  every view its report will. The sheets draw them in Build as planned and in Evaluate as built.
- **Heavy adds two gates**, and a swarm's split the second. First, ask each fork of the whole approach as its own `visor_ask`, one at a time,
  recommended option first, answered from the code where the code can. Then spawn one `doubt-pass` agent with
  the approach lines and recommended options as claims, the repo paths and its records line (`docs/adr/`, when
  visor_begin listed records), and nothing of your reasoning. Put each claim it returns in `doubts`. A doubtful
  claim becomes a decision in the plan; a guard it found no evidence for becomes a question, not a step.
- **The plan and your notes are the build's only memory.** Once a change task's plan is in force,
  its build starts in a fresh context: write the plan so the build needs nothing else.
