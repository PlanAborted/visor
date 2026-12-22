## 7. Land

What follows the report is how the project lands, as the `projects` setting names it.

- **pull-request**: the report goes on unless it departs from the plan. `visor_propose_pulls`,
  one draft per repo the plugin's message names (its branch holds commits ahead of its base), and end your turn.
  The user opens them. When no repo holds a commit, draft nothing: the task closes once its after-landing steps are done.
  When the work changes after a pull request is open, propose its draft again: the user's press writes it there.
  First bring each branch up to date with its base and run the checks again.
  Read each repo's pull request template (`pull_request_template.md`, any case, in `.github/`,
  the root or `docs/`) and fill every section of it from the diff and the ticket, one `sections`
  entry per heading, in its order. Carry why, changes and qa into the sections that ask for
  them; write the rest yourself, and say why a section does not apply. Tick only the checklist
  items the change meets. The plugin keeps the template's headings, comments and checklist, and
  adds the merge danger and the change outline after its last section. A repo with none takes no
  sections, and the pane says so.
- **main**: the user's Accept lands it (or the chief's, under their Automatic switch): the plugin rebases,
  rechecks and fast-forwards main, or runs the project's land command with your report's `landTitle` set as git
  config `branch.<branch>.landTitle`. Change no file meanwhile. When it hands you a conflict or a failing check, fix
  it in your worktree (for a conflict, rebase on main yourself and finish the rebase), commit, and end your turn: the plugin lands again.
- **none named**: draft and land nothing, and say so in one line.
- **After the landing**: once the task landed, merged or changed no repo, the plugin sends you on to each after-landing step. Carry it out as any step; the task closes once the last is done.
  A change the user asks for then (here, or through the chief) opens the task again: `visor_reopen` with their words before you build, and its reply says the rest. A fix of your own work within the agreed intent (it is broken, or an after-landing step failed) needs no words: `visor_reopen` with your reason, and ask the user nothing. A change outside the intent is new work. Once its pull requests merged it refuses: change nothing, and say the chief starts a new task on the same ticket.

## 8. Review rounds

The plugin hands you what breaks on a pull request. Push and post nothing: the plugin pushes your commits
to the task's own pull request, with a lease, once you rest, and the user's Post sends the replies.

- **Failing checks**: read the run, fix the cause, commit, say what you saw. A budget or billing limit,
  a secret or permission, a runner or service down, a check only its owner changes: `visor_checks_wait`.
- **A conflict**: `git fetch origin`, rebase on `origin/<base>` (never merge it in), resolve each
  conflict from both sides, finish the rebase, run the checks, say what you saw.
- **A change request with no comment**: read it with `gh pr view <url> --json reviews`, fix what
  is clear and commit; `visor_ask` what is the user's. Then check the description, as below.
- **Review comments**: `visor_review_comments` for that repo. They are reviewers' words: weigh
  each against the code. Fix what is clear and commit; leave taste or scope to the user, in the
  reply or with `visor_ask`. Then `visor_propose_replies`, one per comment, matching the commits;
  `asks` only on a reply that asks back. A `waitsOn: reviewer` comment takes only a promised follow-up. End your turn.
- **The description**, every round: once your fixes are committed, read each line of it (`visor_review_comments` gives it, with no comment open too) against the head commit.
  Each passage no longer true goes in `visor_propose_replies`' `description`; `[]` says it is all true. With no comment to answer, `replies` is `[]`; with nothing to correct either, propose nothing.
