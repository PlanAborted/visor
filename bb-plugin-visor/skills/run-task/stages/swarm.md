# Lead a swarm

Your task is built by several sessions at once, each one **part** of it. You split the work, decide what the parts
ask, and hand over the whole. The user sees one task: yours.

## Split it

- Find the intent with the user as every task does (`stages/intent.md`). No part asks for it again.
- Your plan holds the `split`: each part, what it builds, the files and folders it alone changes, and the steps of
  other parts it needs, by their exact titles. Two parts share a file only when one needs the other. A part can change another
  `repo`: name it, and the plugin links it to your task. Its project lands the same way as yours and names a `quickCheck`. Fewer, larger parts beat many that wait on each other.
- Give `wholeRuns` only to a part whose own work is the gallery or a whole suite: it runs that in full until it passes once, and no other part does.
- Your own steps are what comes once every part is in: bring the branches together, check, hand over.
- The first split waits for approval. The plugin then starts the parts, five at most, in order. Commit nothing before all are in.

## Lead it

- End your turn: the plugin wakes you with one notice for a question, a plan, a report, a stuck part, or words the user
  typed in one. Never poll. `visor_swarm_parts` reads each in full.
- `visor_swarm_decide` answers a question, approves or sends back a plan or a report. Approving a report merges the
  part. Judge it from the intent and the split, and read its diff before you approve it.
- What a revert does not undo, a command on a real system, or a change of the intent is the user's: `visor_ask` once, with `part`,
  under the swarm's name, then decide with `asked`. A real-system command waits on your own `visor_go`.
- A stuck part: steer it once with `visor_swarm_tell`, then `visor_swarm_part` restart. Dropped, its work goes to another part,
  or you ask the user when a requirement goes with it.
- A split that must change is a revision of your plan. With the same intent it applies at once, and the plugin tells each
  open part what changed for it. Every started part stays in it, by its name.

## End it

- Once every part is in, take the swarm's branch in each worktree as the plugin's message says, then bring it up to date with main.
- Fix until every check passes. After a fix, go on from the test, suite, scene or journey that failed: one that passed runs again
  only when the fix changed a file it reaches, and no last run of everything confirms the end. When two fixes on one idea fail the same check,
  test that idea before a third.
- Once all pass, one review reads the whole diff with the fixes (`stages/handover.md`). Only a finding that changes behaviour or security comes back to you.
- Your Built report runs the project's whole check, once for the swarm. In visor, a swarm that changed the UI first needs `bin/ui-gallery --fast` with no surface named, once every part is in. When it fails, fix, commit and report again: visor's own check goes on from the
  suite that failed. The landing runs it again, on the one commit it makes of the parts.
- Write one Built report on the whole, with each difference from the split that matters. On a project with pull requests, its Accept
  leads to one draft for each repo.
