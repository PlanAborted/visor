# Install visor

What visor needs, how to install it, what it changes on your Mac and how to undo it. The [README](../README.md) has the short version.

## Requirements

- macOS, with Apple's Command Line Tools (the first `git` offers to install them)
- [bb](https://getbb.app): the installer installs the desktop app when no bb answers
- [Claude Code](https://claude.com/claude-code), signed in to your Claude account
- [Homebrew](https://brew.sh): installed when missing
- Optional: `acli` for Jira, `trelly` for Trello

## Install

Run the four commands in the [README's install section](../README.md#install).

`bin/install` installs what is missing, then stops where only you can act (the first launch of bb, the Claude Code sign-in,
the GitHub sign-in) and says what to do. Run it again to go on, and at any time to update: it pulls this repo when
it is clean on `main`, and skips what is already there.

An agent can do the whole setup with you: open the repo in Claude Code and ask it to follow [SETUP.md](../SETUP.md).
It also covers the ticket trackers, your projects in bb and the settings of each.

## What it changes on your Mac

| What | Where | Why |
|---|---|---|
| Homebrew, bb, Claude Code, the tools in the [Brewfile](../Brewfile), Node with npm | Homebrew and fnm, versions in [bin/install](../bin/install) | the tools visor calls. Homebrew's own installer runs through `curl ... \| bash` only when brew is missing |
| A pinned bb, only on a Mac where a bb already answers and the desktop app is not installed | `~/.local/share/bb-app`, run at login by a launchd service in `~/Library/LaunchAgents`, its page patched by [bb-app/patch-page.mjs](../bb-app/patch-page.mjs) | bb at the version this repo's [bb-app](../bb-app/) lockfile names, restarted when it stops. On a Mac with the desktop app, a folder already there is brought to that version for visor's own checks, with no service |
| The `bb` command | on your PATH, linked by bb | the plugin's and the guards' calls to bb |
| The visor plugin | installed in bb from [bb-plugin-visor/](../bb-plugin-visor/), built with `npm ci` from its lockfile, with the install scripts npm allows | tasks, the chief, the panes |
| The plugin's settings | in bb, from [settings/default.json](../settings/default.json), your layer and `settings/local.json` | set at the first install, and again when one of those files changes |
| show-tell, only on a Mac with the bb desktop app | cloned from [PlanAborted/show-tell](https://github.com/PlanAborted/show-tell) into `~/.local/share/show-tell` at the commit [show-tell.pin](../show-tell.pin) names, built with `swift build` | the plugin's Show press: it records the Mac's screen |
| The guards | a Claude Code plugin, user scope, from the marketplace in [claude/](../claude/) | hooks in **every** Claude Code session on the Mac, in bb or not. They hold real-system and outward commands for your yes (a card in bb, a prompt in a terminal). They refuse a few outright, such as `gh pr create`, `gh pr merge`, `pkill` and a fixed `sleep` over 2 seconds. They let most edits inside `~/.claude` through with no prompt, but not of your settings files, hooks and plugins |
| Working rules, reviewer agents, `ENGINEERING.md`, `STANDARDS.md`, `CONTEXT-FORMAT.md` | links in `~/.claude/` | **every** Claude Code session on the Mac reads them, in bb or not. A file of yours there is left alone, and a link of yours with the same name is replaced |
| The shared skills | links in `~/.bb/skills` | bb's sessions can use them. A skill of yours with the same name is left alone, and the install fails until you rename one |
| One key in `~/.claude/settings.json` | `env.CLAUDE_CODE_AUTO_BACKGROUND_TIMEOUT_MS` | a command past 15 seconds moves to the background. Set only when you have no value there. Claude Code records the guards plugin in this file too |
| bb's settings | Claude Code as provider, telemetry off, **bb's sandbox off**, the task list as sidebar, notifications for cards and errors only, history kept after a context clear, the fast service tier off | sessions run in Full Access, so the guards are the brake. The sandbox and the notifications are set again on each run, the others only at the first install |
| Two themes | links in bb's theme folder; catppuccin-vivid is set while bb shows its default | the look visor's panes are drawn for |
| A hook that installs packages | `worktree-install.sh`, in the guards | runs `npm ci` (with the install scripts npm allows) in each new bb worktree that holds a `package-lock.json` |
| Git hooks for this repo | `core.hooksPath = .githooks` | a merge that moves `main` applies it; a bb session cannot move `main` |
| Records and logs | `~/.local/state/visor`, `~/.local/state/bb-app` and `~/.local/state/bb-work`; `heavy-suite.*` files, `bb-rank.tsv` and `work-attachments` in `~/.cache`; `reply-checks.jsonl` and `papercuts.md` in `~/.claude` | what was applied last, the worktrees of peer reviews, the queue of test runs, the files of your tickets, the style faults of replies |

The shared routines in [settings/routines.json](../settings/routines.json) are scheduled sessions. A Mac gets one only
when its own `settings/local.json` names it.

To undo it, in this order:

1. Land or close your open tasks. Step 4 deletes the task records, and the worktrees of repos linked to a task.
2. In this repo, run `git config --unset core.hooksPath`. Without this, the next merge on `main` installs visor again.
   With a layer that has a `bin/pre-push`, run `git config --remove-section hook.layer-pre-push` too.
3. `claude plugin uninstall guards@visor`, then `claude plugin marketplace remove visor`.
4. Delete each bb automation named `routine: ...` (for each project of `bb project list --include-personal`, `bb automation list --project <id>`, then
   `bb automation delete <automation id> --project <id> --yes`), then
   `bb plugin uninstall visor`.
5. Remove the links visor made in `~/.claude/rules`, `~/.claude/agents`, `~/.bb/skills` and bb's theme folder, the three
   `.md` links in `~/.claude`, and `~/.claude/bb-policy.json` if you linked one. Remove the key above from
   `~/.claude/settings.json`.
6. `bb settings ui reset sidebar.threadListProvider` brings bb's own sidebar back. Set the sandbox, the theme, the
   notifications and the rest of the row above in bb's settings. `bb settings cli-command remove` takes the `bb` command
   off your PATH.
7. Delete `~/.local/share/show-tell`, and the records and logs above. On a Mac with a pinned bb, unload its
   launchd service, then delete its file in `~/Library/LaunchAgents` and `~/.local/share/bb-app`.
8. Homebrew, Node and the tools of the Brewfile stay: other things on your Mac can use them.

## Your own layer

Your projects, accounts and rules stay out of this repo, in a folder of yours that `bin/install --layer <folder>`
links as `layer/` (never committed). For example:

- `profile.json`: settings over the shared profile ([settings/README.md](../settings/README.md)), such as your GitHub
  logins, your context files and your projects
- `routines.json`: scheduled sessions of your own, such as a weekly review of your pull requests
- `skills/`: skills of your own; one with a shared skill's name replaces it
- `bin/pre-push`: a script the main checkout's `bin/install` sets to run before every push of this repo, such as a
  check that no private word reaches GitHub
- `policy.json`, which you link yourself (`ln -s <folder>/policy.json ~/.claude/bb-policy.json`): what the guards
  may let through for you, such as deploys to a dev account you name

A Mac's own settings go in `settings/local.json`, beside the shared profile and never committed. Your own
`~/.claude/CLAUDE.md` adds to the working rules, by their section numbers.
