# The safety model

What the guards hold for your press, what runs on a standing yes, and what they let through. The [README](../README.md) has the short version.

- **The commands the guards know wait for your Go.** A hook holds them when a session types them at the shell:
  `aws` and `cdk` writes (a dev account you name passes), `op`, `varlock run`, a deploy subcommand or a package
  script named deploy, a SQL client, migrate, seed, backfill or `--apply` that names prod or staging, and writes
  through `gh`, `acli` and `trelly`. The session puts the exact command on a card, and only your press runs it, in
  a terminal you can watch. The header of [gate-real-systems.sh](../claude/guards/hooks/gate-real-systems.sh) is the
  full list.
- **Some posts run on a standing yes.** The plugin pushes a session's later commits to a pull request you opened.
  A project can let it create and move its own task's ticket. With Automatic on, the chief can accept a Built report
  in a project not marked as work, and the landing then runs that project's land command, which can push `main`.
  Your own policy can add more, such as deploys to a dev account you name.
- **Not everything is held.** Other cloud, infra and database tools pass (`terraform`, `kubectl`, `gcloud`,
  `prisma migrate deploy`, for example), and so do other MCP servers' writes and `git push` to any branch, `main`
  included. A script that makes the call itself passes too. Every session sends the code it reads to Anthropic, as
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
