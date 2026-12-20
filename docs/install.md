# Install visor

What visor needs, how to install it, what it changes on your Mac and how to undo it. The [README](../README.md) has the short version.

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

An agent can do the whole setup with you: open the repo in Claude Code and ask it to follow [SETUP.md](../SETUP.md).
It also covers the ticket trackers, your projects in bb and the settings of each.

## What it changes on your Mac

| What | Where | Why |
|---|---|---|
| Homebrew, bb, Claude Code, the tools in the [Brewfile](../Brewfile), Node with npm | Homebrew and fnm, versions in [bin/install](../bin/install) | the tools visor calls. Homebrew's own installer runs through `curl ... \| bash` only when brew is missing |
| A pinned bb, only on a Mac with no bb desktop app | `~/.local/share/bb-app`, run at login by a launchd service in `~/Library/LaunchAgents`, its page patched by [bb-app/patch-page.mjs](../bb-app/patch-page.mjs) | bb at the version this repo's [bb-app](../bb-app/) lockfile names, restarted when it stops |
| The `bb` command | on your PATH, linked by bb | the plugin's and the guards' calls to bb |
| The visor plugin | installed in bb from [bb-plugin-visor/](../bb-plugin-visor/), built with `npm ci` from its lockfile | tasks, the chief, the panes |
| show-tell | cloned from [PlanAborted/show-tell](https://github.com/PlanAborted/show-tell) into `~/.local/share/show-tell` at the commit [show-tell.pin](../show-tell.pin) names, built with `swift build` | the plugin's Show press: it records the Mac's screen |
| The guards | a Claude Code plugin, user scope, from the marketplace in [claude/](../claude/) | hooks that hold real-system and outward commands for your press |
| Working rules, reviewer agents, `ENGINEERING.md`, `STANDARDS.md`, `CONTEXT-FORMAT.md` | links in `~/.claude/` | **every** Claude Code session on the Mac reads them, in bb or not. A file of yours there is left alone |
| The shared skills | links in `~/.bb/skills` | bb's sessions can use them. A skill of yours there is left alone |
| One key in `~/.claude/settings.json` | `env.CLAUDE_CODE_AUTO_BACKGROUND_TIMEOUT_MS` | a long command moves to the background |
| bb's settings | Claude Code as provider, telemetry off, **bb's sandbox off**, the task list as sidebar, notifications for cards and errors only, history kept after a context clear, the fast service tier off | sessions run in Full Access, so the guards are the brake |
| Two themes | links in bb's theme folder; catppuccin-vivid is set while bb shows its default | the look visor's panes are drawn for |
| A hook that installs packages | `worktree-install.sh`, in the guards | runs `npm ci` (with install scripts) in each new bb worktree that holds a `package-lock.json` |
| Tailscale Serve, only when your Mac's own profile names a tailnet node | your tailnet | bb, with its Full Access sessions and Go presses, reachable from your phone. Your tailnet's access policy is the only lock: the installer does not check it |
| Git hooks for this repo | `core.hooksPath = .githooks` | a merge that moves `main` applies it; a bb session cannot move `main` |

The shared routines in [settings/routines.json](../settings/routines.json) are scheduled sessions. A Mac gets one only
when its own `settings/local.json` names it.

To undo it:

1. `claude plugin uninstall guards@bb-setup`, then `claude plugin marketplace remove bb-setup`.
2. `bb plugin uninstall visor`: it deletes the plugin's task records too.
3. Remove the links visor made in `~/.claude/rules`, `~/.claude/agents`, `~/.bb/skills` and bb's theme folder, and
   the three `.md` files in `~/.claude`. Remove the key above from `~/.claude/settings.json`.
4. Delete `~/.local/share/show-tell`. On a Mac with a pinned bb, unload its launchd service and delete
   `~/.local/share/bb-app`.
5. Set bb's sandbox back on, and your theme and notifications, in bb's settings.

## Your own layer

Your projects, accounts and rules stay out of this repo, in a folder of yours that `bin/install --layer <folder>`
links as `layer/` (never committed). For example:

- `profile.json`: settings over the shared profile ([settings/README.md](../settings/README.md)), such as your GitHub
  logins, your context files and your projects
- `routines.json`: scheduled sessions of your own, such as a weekly review of your pull requests
- `skills/`: skills of your own; one with a shared skill's name replaces it
- `policy.json`, which you link yourself (`ln -s <folder>/policy.json ~/.claude/bb-policy.json`): what the guards
  may let through for you, such as deploys to a dev account you name

A Mac's own settings go in `settings/local.json`, beside the shared profile and never committed. Your own
`~/.claude/CLAUDE.md` adds to the working rules, by their section numbers.
