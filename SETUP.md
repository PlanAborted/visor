# Setting up bb with this repo

This guide is for an agent (Claude Code, or another) that a person asked to set this repo up on their Mac. Follow it
in order. Run each command yourself. Ask the person only for what this guide marks **Ask**: a sign-in, a choice that
is theirs, or a secret. Check each step with its **Check** before you go on.

## 1. Install

```bash
bin/install
```

- Exit 0: everything is in place. Go to step 2.
- Exit 3: it stopped for the person. It printed what they must do (open the bb app once and press Open, sign
  Claude Code in with `/login`, sign GitHub in with `gh auth login`). **Ask** them to do it, in the words it printed.
  Then run `bin/install` again. Repeat until it exits 0.
- Exit 1: a step failed, and the line with ✗ names it. Fix that cause, then run it again.

`bin/install --dry-run` says what it would do and changes nothing.

**Check:** `bin/install` exits 0 and its last line is `The bb setup is in place.`, and `bb status` answers.

## 2. Ticket trackers

The visor plugin reads a project's tickets through a command-line tool. Set up only the ones the person uses.
**Ask:** "Where do your tickets live: Jira, Trello, both, or neither?"

### Jira (`acli`)

```bash
brew install atlassian/acli/acli
acli jira auth login --site <site>.atlassian.net --email <email> --token < <file holding the token>
```

**Ask** for the site, the email of their Atlassian account, and an API token they create at
https://id.atlassian.com/manage-profile/security/api-tokens. Sign in with the token, not with `--web`: the visor
plugin reads the API token acli keeps in the login keychain for its own Jira calls. Delete the token file after.

**Check:** `acli jira auth status` names their account.

### Trello (`trelly`)

```bash
npm install --global trelly
trelly auth setup --api-key <key> --no-open
trelly auth login --default --full-access
```

**Ask** the person to create a Power-Up at https://trello.com/power-ups/admin, to add `http://127.0.0.1:14189` to
its allowed origins, and to give you its API key. `trelly auth login` opens the browser: **Ask** them to press Allow.
`--full-access` asks for a token that does not expire; without it the token ends after 30 days, and ticket reads fail.

**Check:** `trelly auth list` lists the profile, and `trelly boards list` lists their boards.

## 3. Projects in bb

A bb project is one git repo on this Mac. Each repo the person works on gets one project.
**Ask:** "Which repos do you want to work on with bb?" Clone the ones that are missing, then for each one:

```bash
bb project create --name <name> --root <absolute path of the repo>
```

**Check:** `bb project list` lists each one with its path.

## 4. Per-project settings

The visor plugin reads each project's settings from its `projects` setting: one entry per folder, covering every repo
under it. [settings/README.md](settings/README.md) is the home of how the settings files layer and how to edit them,
and the `projects` setting's description names every key:

```bash
bb plugin config visor --json | jq -r '.schema.projects.description'
```

Write the entries in `settings/local.json` (this Mac only, never committed). When the file exists, edit it and keep
what it holds. When it names no `projects` yet, start from the live ones, as settings/README.md says. For each
project, **Ask** the person how its work lands (`landing`), where its tickets live (`tracker`), who reviews its pull
requests (`reviewers`) and whether it is a work folder (`work`). Pick its `check` yourself from the repo's own
scripts. A Trello tracker's `prefix` and `done` sit inside `tracker`, not beside it. For example:

```json
{
  "projects": {
    "{{HOME}}/code/shop": {
      "landing": "pull-request",
      "check": "npm test",
      "tracker": { "kind": "jira", "site": "<site>.atlassian.net" }
    }
  }
}
```

The other settings (the GitHub login per folder, the files every session gets, the model per kind of session) are
listed with their descriptions by `bb plugin config visor --json`: set one only when the person asks for it.

Then apply them:

```bash
bin/bb-setup --settings
```

**Check:** `bin/settings-check` prints nothing, and `bb plugin config visor | grep ^projects` shows each folder.

### The phone, through Tailscale (optional)

**Ask:** "Do you want bb on your phone?" Then:

1. Install Tailscale on this Mac (`brew install --cask tailscale-app`) and on the phone, and **Ask** the person to
   sign both in to the same tailnet.
2. **Ask** them to allow a port of their choice to the phone in the tailnet's access policy (Tailscale's admin console).
3. Add `"tailnet": {"node": "<this Mac's Tailscale machine name>", "port": <that port>}` to `settings/local.json`.
   Only that file is read for it: a `tailnet` in a layer's profile does nothing.
4. Run `bin/bb-setup --settings`.

**Check:** `bin/bb-setup --check` prints `Tailscale Serve puts bb at https://<node>...:<port>`, and the phone opens
that address. bb-setup also sets the address bb accepts, but only for the pinned bb of a Mac with no desktop app: with
the desktop app, the phone's access is unverified.

## 5. A first task

**Ask** the person to open the bb app, open one of their projects, and start a thread with `/run-task` and what they
want done. Tell them that the visor plugin then walks them through it: it asks what they mean, plans, builds, and
asks them to accept it before anything lands.

**Check:** the thread shows the task's Intent tab.

## Updating

Run `bin/install` again at any time: it pulls this repo when it is clean on `main`, and skips what is already there.
