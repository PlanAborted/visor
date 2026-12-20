# visor

**Run many Claude Code tasks at once, and decide only what is yours, from your desk or your phone.**

visor is a plugin and a setup for [bb](https://getbb.app), an agentic IDE, and [Claude Code](https://claude.com/claude-code).
It turns each bb thread into a task with a fixed path: find the intent, plan, build with proof, review, land.
A **chief** thread keeps every task moving and brings you only your decisions, as cards you press.
A command the guards know, on a real system or posted in your name, waits for your press, your typed words or a
standing yes you set. [The safety model](#the-safety-model) says what they hold and what they do not.

> **Status: experimental.** One person uses it every day, on macOS. It changes often, and it changes your Mac
> (see [What it changes on your Mac](#what-it-changes-on-your-mac)). Read the install script before you run it.
> visor is not made by Anthropic.

![A task's Built report: what was built, each done-when line, and the chief's answer for you](docs/img/built-report.png)

## What a day with it looks like

1. **You ask.** In bb, or to the chief from your phone: "the booking form allows double bookings around midnight".
2. **A session finds the intent.** It reads the ticket, the code and the designs. Then it asks you only what is
   yours, one question at a time, in the task's Intent tab, with its own answer marked.
3. **It plans and builds in thin steps.** Each step carries a check it must run. A small change starts at once.
   A one-way, open or wide-reaching change waits for your yes on its plan.
4. **Review agents read the diff** without the session's reasoning, and the project's check runs on the last commit.
5. **You read the Built report**: what changed, each done-when line with its proof, screenshots before and after.
   Accept it, or send it back with a note.
6. **It lands.** On main, or as a pull request you open with a press and its confirm, as each project's settings say.
7. **The chief brings you only what is yours.** Its *On you* list holds the questions, plans, reports and
   real-system commands that wait on you, one card each. Everything else goes on without you.

<p>
  <img src="docs/img/task-list.png" width="40%" alt="The task list: each task with whose move it is">
  <img src="docs/img/go-card-phone.png" width="40%" alt="A Go card on the phone: a staging backfill waits for two presses">
</p>

How it all fits together, with diagrams: **[How visor works](docs/how-it-works.md)**.

## Requirements

- macOS, with Apple's Command Line Tools (the first `git` offers to install them)
- [bb](https://getbb.app): the installer installs the desktop app when no bb answers
- [Claude Code](https://claude.com/claude-code), signed in to your Claude account
- [Homebrew](https://brew.sh): installed when missing
- Optional: `acli` for Jira, `trelly` for Trello, Tailscale to reach bb from your phone

## Install

```bash
git clone https://github.com/PlanAborted/visor.git
cd visor
bin/install --dry-run   # says what it would do, changes nothing
bin/install
```

It installs what is missing, then stops where only you can act (the first launch of bb, the Claude Code sign-in,
the GitHub sign-in) and says what to do. Run it again to go on, and at any time to update: it pulls this repo when
it is clean on `main`, and skips what is already there.

An agent can do the whole setup with you: open the repo in Claude Code and ask it to follow [SETUP.md](SETUP.md).
It also covers the ticket trackers, your projects in bb and the settings of each.

## What it changes on your Mac

| What | Where | Why |
|---|---|---|
| Homebrew, bb, Claude Code, the tools in the [Brewfile](Brewfile), Node with npm | Homebrew and fnm, versions in [bin/install](bin/install) | the tools visor calls. Homebrew's own installer runs through `curl ... \| bash` only when brew is missing |
| A pinned bb, only on a Mac with no bb desktop app | `~/.local/share/bb-app`, run at login by a launchd service in `~/Library/LaunchAgents`, its page patched by [bb-app/patch-page.mjs](bb-app/patch-page.mjs) | bb at the version this repo's [bb-app](bb-app/) lockfile names, restarted when it stops |
| The `bb` command | on your PATH, linked by bb | the plugin's and the guards' calls to bb |
| The visor plugin | installed in bb from [bb-plugin-visor/](bb-plugin-visor/), built with `npm ci` from its lockfile | tasks, the chief, the panes |
| show-tell | cloned from [PlanAborted/show-tell](https://github.com/PlanAborted/show-tell) into `~/.local/share/show-tell` at the commit [show-tell.pin](show-tell.pin) names, built with `swift build` | the plugin's Show press: it records the Mac's screen |
| The guards | a Claude Code plugin, user scope, from the marketplace in [claude/](claude/) | hooks that hold real-system and outward commands for your press |
| Working rules, reviewer agents, `ENGINEERING.md`, `STANDARDS.md`, `CONTEXT-FORMAT.md` | links in `~/.claude/` | **every** Claude Code session on the Mac reads them, in bb or not. A file of yours there is left alone |
| The shared skills | links in `~/.bb/skills` | bb's sessions can use them. A skill of yours there is left alone |
| One key in `~/.claude/settings.json` | `env.CLAUDE_CODE_AUTO_BACKGROUND_TIMEOUT_MS` | a long command moves to the background |
| bb's settings | Claude Code as provider, telemetry off, **bb's sandbox off**, the task list as sidebar, notifications for cards and errors only, history kept after a context clear, the fast service tier off | sessions run in Full Access, so the guards are the brake |
| Two themes | links in bb's theme folder; catppuccin-vivid is set while bb shows its default | the look visor's panes are drawn for |
| A hook that installs packages | `worktree-install.sh`, in the guards | runs `npm ci` (with install scripts) in each new bb worktree that holds a `package-lock.json` |
| Tailscale Serve, only when your Mac's own profile names a tailnet node | your tailnet | bb, with its Full Access sessions and Go presses, reachable from your phone. Your tailnet's access policy is the only lock: the installer does not check it |
| Git hooks for this repo | `core.hooksPath = .githooks` | a merge that moves `main` applies it; a bb session cannot move `main` |

The shared routines in [settings/routines.json](settings/routines.json) are scheduled sessions. A Mac gets one only
when its own `settings/local.json` names it.

To undo it:

1. `claude plugin uninstall guards@bb-setup`, then `claude plugin marketplace remove bb-setup`.
2. `bb plugin uninstall visor`: it deletes the plugin's task records too.
3. Remove the links visor made in `~/.claude/rules`, `~/.claude/agents`, `~/.bb/skills` and bb's theme folder, and
   the three `.md` files in `~/.claude`. Remove the key above from `~/.claude/settings.json`.
4. Delete `~/.local/share/show-tell`. On a Mac with a pinned bb, unload its launchd service and delete
   `~/.local/share/bb-app`.
5. Set bb's sandbox back on, and your theme and notifications, in bb's settings.

## The safety model

- **The commands the guards know wait for your Go.** A hook holds them when a session types them at the shell:
  `aws` and `cdk` writes (a dev account you name passes), `op`, `varlock run`, a deploy subcommand or a package
  script named deploy, a SQL client, migrate, seed, backfill or `--apply` that names prod or staging, and writes
  through `gh`, `acli` and `trelly`. The session puts the exact command on a card, and only your press runs it, in
  a terminal you can watch. The header of [gate-real-systems.sh](claude/guards/hooks/gate-real-systems.sh) is the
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
  [claude/guards/hooks/](claude/guards/hooks/). A determined agent, or a prompt injection, can get past a pattern.
  Run visor on a Mac where that risk is acceptable to you.

Found a hole? See [SECURITY.md](SECURITY.md).

## Your own layer

Your projects, accounts and rules stay out of this repo, in a folder of yours that `bin/install --layer <folder>`
links as `layer/` (never committed). For example:

- `profile.json`: settings over the shared profile ([settings/README.md](settings/README.md)), such as your GitHub
  logins, your context files and your projects
- `routines.json`: scheduled sessions of your own, such as a weekly review of your pull requests
- `skills/`: skills of your own; one with a shared skill's name replaces it
- `policy.json`, which you link yourself (`ln -s <folder>/policy.json ~/.claude/bb-policy.json`): what the guards
  may let through for you, such as deploys to a dev account you name

A Mac's own settings go in `settings/local.json`, beside the shared profile and never committed. Your own
`~/.claude/CLAUDE.md` adds to the working rules, by their section numbers.

## What is in this repo

| Part | Folder |
|---|---|
| The visor plugin, with its skills `run-task` and `grilling` | [bb-plugin-visor/](bb-plugin-visor/) |
| The guards | [claude/guards/](claude/guards/) |
| Working rules, reviewer agents, the shared skills `draft-copy`, `explain`, `grill-me` and `retro` | [claude/](claude/) |
| Settings profile and shared routines | [settings/](settings/) |
| The UI gallery, which draws every pane in every state | [ui-gallery/](ui-gallery/) |
| The installer | [bin/install](bin/install), [bin/bb-setup](bin/bb-setup) |

[WORKFLOW.md](WORKFLOW.md) is the reference for agents: each claim cites the code that holds it.
[CONTRIBUTING.md](CONTRIBUTING.md) is for work on this repo: the test slots, the practice bb and the gallery.

## Credits and licence

visor is under the [MIT licence](LICENSE). Some of its files copy or adapt work by others, under MIT:
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) names them.
