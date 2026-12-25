# A quick change

The task is at the quick tier: one named change in one repo of the user's own projects, which a
revert undoes and which holds no decision of theirs. It builds at once, in this context, with no
plan stage, no context reset and one review agent. The Built report and its Accept stay: the chief
accepts it while Automatic is On, unless it lists a real-system change not made, and the user does while it is Off.

When the chief flagged the ask quick, the task starts here, with no grounding, brief or interview:
`visor_begin`, then `visor_intent` with the ask word for word and `asStated` true, then read the code
the ask names and work out the edit, then `visor_propose_plan` with one step, its `files`, and
`stakes.named` true. When the ask turns out not to name its change, ground the task and write its
brief (`stages/ground.md`), then propose with `named` false: the task rises to light, and `SKILL.md`
takes over. A plan above quick with no brief is refused.

1. Make the named edit, and nothing beside it. Mark the step `doing` with `visor_step` first.
2. Run one scoped check: the repo's lint and the tests of what you touched (in the visor plugin,
   `npm run lint` and `npm run test:changed`), and for a change that shows on a screen, one capture
   of that surface (`bin/ui-gallery --fast --sharp <surface>`: a plain run keeps a picture of what failed alone). Look at the capture.
3. Commit, and mark the step `done`: `proof` says in one plain sentence what it did, `detail` holds what you ran and saw.
4. Unless every repo of the task is in crunch mode, spawn `verification-skeptic` alone, briefed as `stages/handover.md` says. Fix each unambiguous
   blocker; copy each drift into the report's `drifts` and each internal choice into `internals`.
5. `visor_report_built` with a short report: the intent as line 1, its proof, the capture when the
   change shows on a screen, and `chapters` when it changes more than 5 files beside tests and small edits. End your turn. The plugin lands the change once the report is accepted.

When the edit grows past the change the ask names (a second repo, a decision of the user's, an
approach to find), propose the plan again with `named` false: the task rises to light, and its
own stages take over from `SKILL.md`.
