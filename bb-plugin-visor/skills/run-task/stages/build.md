## 3. Set up

- A fresh worktree has no untracked files (`.env.local`) and no installed dependencies. Copy them
  from the main checkout and install. Before anything runs against a database or a cloud account,
  confirm which one it reaches from the running config.
- Name the branch by the team's convention before the first commit: `<feat|fix|chore|doc>/<KEY>-<short-title>`.
- When the task changes another repo, even by one line, `visor_link_repo` with its bb project name. Work and commit
  in the worktree it gives, and install its dependencies yourself. A hook refuses a write in a main checkout.

## 4. Build, one step at a time

- `visor_step` doing when you start a step; done once you saw it work, with `proof` in one plain sentence (what it did and what showed it: the user reads it on the task page) and the raw commands, totals, commit ids and paths in `detail`; waiting,
  with who or what it waits on. A step never waits on the user: whatever you need of them (a choice, a
  yes, a look at a screen) is a `visor_ask` with options they press, `inPerson` true when only they can
  see or do it, and the step stays doing. An open question about what the user means is put to them (`stages/intent.md`). When
  it waits on another task, or on a fact another bb thread makes true (its commits on main), give
  that thread's id in `waitsOn`: the plugin wakes you once its task lands or closes, or,
  for a thread with no task, once it rests. When it waits on one of the task's own tickets reaching a status (Ready for QA), give `waitsOnTicket` with its key and the statuses that end it: the plugin reads the task's tickets every 30 minutes, also after its pull requests merged, and wakes you once the ticket reads one of them. When only a time ends the wait (a nightly run, a date), tie it with `visor_wait` until `time`, with `at` and the step in `holds`, never a bb automation: the plugin wakes you at that time, and until then the step stays out of the user's On you. A note that names another task without `waitsOn`, or a `visor_wait` on that task that holds the step, is refused: nothing would wake it. A fact you can check yourself is never the user's to say. An act that is not a step (the Built report, a landing) waits on another task through `visor_wait`, then you end your turn. A `visor_wait` that holds one of your steps gives its number in `holds`: without it, that step, once waiting, is reported as one nothing wakes.
- Go from one step to the next without stopping, unless a step is the user's or a question is, or you rest with a reason (`visor_rest`): an open reaction to what you showed, the chief's word, or someone no thread, ticket or time stands for.
  A step of the user's is done on their press on its page (*I did it*): never ask them to tell you. When they
  write so instead, in the chat or through the chief: `visor_step` done, with their own words as `quote`.
  Never mark one done on your own judgment.
- Run the typecheck, the lint and the tests of what you touched, by path, never the full suite:
  the plugin runs the project's quick check at hand-over and its whole check at the landing, and neither in crunch mode. In a session, the dotfiles' `bin/check` and the plugin's `npm test` run only what the change reaches. Then run the real thing the step changed, the
  way its user meets it: start the app or the server and call the path, run the script or the job
  on local data, open the screen. Keep the command and its output, or the picture, for the report. A fix is proven by a test that forces its
  cause once, never by rerunning. After a fix, start at the test that failed and go on from there: what passed runs again once, at the end, and only where the fix reaches it. visor's own check, tests and gallery do so by themselves; in another repo, run the failed file first, then the files after it. When two fixes resting on one premise fail the same check, stop,
  write the premise in one sentence, and test it before a third.
- A foreground command past 15 s moves to the background by itself. Start a long one (a test suite,
  `bin/ui-gallery`, a build) with Bash's `run_in_background`: end your turn with one line, and its end starts your next turn. Its `description` stands on the task's page while it runs: say what the command does for the user and name what you wait for ("The nightly test run on main"), never a note to yourself ("Wake me once...") and never shell. The plugin
  sends you nothing while it runs, but it cannot see `&`, `nohup` or a bb terminal: wait on a bb
  terminal with `bb terminal wait <id> --from-start --regex '<its end line>'` run that way.
- Commit as you go, with only your own changes, then `git show --stat HEAD` to see every file
  you meant is in it.
- **Keep the plan true to the work.** When a steer or what you find changes it, propose it again
  with `revision`, why in one line: it applies at once, and the steps keep their state. A heavy
  task, or a new decision of the user's, waits for them. A steer for what the agreed intent
  does not cover is a change of intent first (`stages/intent.md`).
- **A part of a swarm** (`part` in `visor_show`) follows `stages/part.md` too.
- A finding outside the task: fix it here if it is small and safe, or drop it and say so.
