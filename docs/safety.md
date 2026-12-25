# The safety model

What the guards hold for your yes, what runs on a standing yes, and what they let through. The [README](../README.md) has the short version.

- **The commands the guards know wait for your yes.** A hook holds them when a session types them at the shell:
  - `aws` writes, and reads of client files in S3; `cdk deploy` and `cdk destroy`
  - a deploy subcommand, or a package script named deploy
  - a SQL client, migrate, seed, backfill or `--apply` that names prod or staging
  - writes through `gh`, `acli` and `trelly`
  - `varlock run`, and `op` (1Password's command) but its reads: `op read` passes, so a session can read a secret
    your 1Password unlocks

  On a dev account you name in your policy file, `cdk deploy` and most `aws` writes pass. A delete, a purchase, a
  change of access rights and billing still wait there.
- **Your yes is a press, or your own typed words.** For a press, the session puts the exact command on a card, and your Go
  runs it in a terminal you can watch. When your typed words name the act and fix its values, such as "move the ticket to
  Done", the plugin runs it with no card, reads the result back and logs it (`bb visor acts`). An act a revert does not
  undo keeps its card whatever you typed: a merge, a deploy, a delete, a secret. Outside bb there is no card: Claude Code
  asks you in the terminal. The header of [gate-real-systems.sh](../claude/guards/hooks/gate-real-systems.sh) is the
  full list.
- **Some acts run on a standing yes.** The plugin pushes a session's later commits to a pull request you opened, and a
  session can rerun that pull request's failed checks. Two settings of a project add more. `takeTicket` makes a task's
  ticket yours and moves it to in progress. `createTicket` lets visor create Trello cards on the project's board, and
  comment on, attach files to, describe and move the task's own card. With Automatic on, the chief can accept a Built report
  in a project not marked as work, and the landing then runs that project's land command, which can push `main`.
  Your own policy file can add more: a dev account, or a GitHub deploy workflow that a session can start on `main`.
- **Not everything is held.** Other cloud, infra and database tools pass (`terraform`, `kubectl`, `gcloud`,
  `prisma migrate deploy`, for example). So do `npm publish`, a SQL client whose command does not name prod or staging, and `git push` to any branch, `main` included.
  A script that makes the call itself, such as `./deploy.sh`, passes too. In bb, a write through a Jira, Confluence, Slack
  or Notion connector is refused, and every other MCP server's write passes. A session can also change visor's own
  settings (`bb plugin config visor set`). Every session sends the code it reads to Anthropic, as
  Claude Code does.
- **This repo's local main moves only through you or the plugin.** A git hook refuses a session that moves it.
  Nothing stops a push to GitHub's `main`: protect it there. In your own projects, the run-task skill tells a
  session to leave the landing to the plugin, and no hook enforces it.
- **The guards are guardrails, not walls.** They are pattern rules on shell commands, in
  [claude/guards/hooks/](../claude/guards/hooks/). A determined agent, or a prompt injection, can get past a pattern.
  Run visor on a Mac where that risk is acceptable to you.
- **Who can reach bb can use it.** Anyone who reaches bb's address can start Full Access sessions and press Go. Keep
  it on this Mac, or on a private network only you can reach.

Found a hole? See [SECURITY.md](../SECURITY.md).
