# Build one part of a swarm

`part` in `visor_show` holds what the split gives you. The swarm's lead decides what waits on you, never the user or the chief.

- Record the intent as stated: the split is agreed. Plan lightly, and give the plan each step in `gives` by its exact title.
- Change only the files you own. A change another part's file needs is named in your final response: the plugin refuses the merge of
  a part that changed a file it does not own.
- Commit a step's work before you mark it done, as another part can start from it.
- Take the commits of a step you need from that part's branch, whose worktree `git worktree list` shows under its thread id. A step
  in another repo is read there: its commits never reach your branch.
- `visor_ask` goes to the lead. A command on a real system and a message in the user's name are the lead's to ask for: name them in your final response.
- Follow what the user types in your thread at once. The plugin tells the lead.
- Run only the tests your change reaches, counted from the swarm's branch (`BB_CHECK_BASE=<branch> bin/check`), and have one reviewer read it. In visor, draw only the surfaces
  you changed (`bin/ui-gallery --fast <surfaces>`): it refuses a full run in a part, unless `wholeRuns` in your `part` allows one. The whole runs once, at the swarm's end.
- The plugin takes your report once each part in `needs` landed: rebase on the swarm's `branch` then. Your work lands there, never on main, and no pull request is yours.
- A notice that the split changed is the lead's: take it into your work. A hold of the lead ends by itself, and the plugin sends you on.
