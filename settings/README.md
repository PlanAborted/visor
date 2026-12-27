# Settings profiles

The visor plugin's settings for a laptop, applied by `bin/setup-bb` (which `bin/install` runs) when it first
installs the plugin there, again with `bin/setup-bb --settings`, and on every apply that changes a
profile, `bin/setup-bb` or the plugin's `domains/settings/index.ts`, where the plugin declares its settings: the
repo wins over a setting changed by hand on the laptop. A key the plugin no longer declares (a
commit removed or renamed it) is not applied: `setup-bb` removes it from `local.json`, names it
with its value in a bb push notification, and applies the rest. `default.json` and the layer's `profile.json` keep such a key until a commit removes it, and the notification says so. A renamed setting's new key takes its
value by hand, from that notification.

- `default.json`: the shared profile, which every laptop starts from. It names no account and no
  project: no project names a tracker, and a change task and a review get the code standards from `{{CORE}}/claude/STANDARDS.md`. The engineering principles reach every
  session through the global `CLAUDE.md`, so no profile hands them again. Its `sessions` names the model and
  effort of each kind of session (the chief, a swarm's lead, a light, medium or heavy task, an answer task); a routine
  names its own `reasoning` in `routines.json`.
- `layer/profile.json`: the private layer's profile, laid over the shared one on every laptop
  that links a layer (`bin/install --layer <folder>`): the user's accounts (writes run as the personal GitHub login, and
  reviews are read as it). `layer/routines.json` defines the user's own routines beside the
  shared ones in `routines.json`, a layer's definition replacing a shared one of the same name.
- `local.json`: this laptop's own profile, laid over the shared one and the layer's. A laptop without one runs the
  shared profile, with the layer's over it when it links one. It names only the settings that differ
  on that laptop, and each one it names replaces the one under it whole, but for `projects`, which merge by
  folder: a folder's entry replaces the entry of that same folder under it whole, and the other folders stay. It is never shared: it
  names the laptop's accounts and, in `projects`, the tracker of each project that has tickets
  there (Jira and its site for the work folder, a Trello board for a personal project, with its `done` list where
  the plugin moves a closed task's own card). It can name `"routines": ["retro", "ui-gallery-nightly"]`, with any routine the layer defines:
  the routines that run on that laptop, each a bb automation named `routine: <name>`. `routines.json` defines each one
  (or `layer/routines.json`) for every laptop: the project folder it runs in, its schedule in the laptop's time zone, and its
  prompt or script. `setup-bb` makes or sets back each automation with the settings: a routine
  with a prompt as an agent automation, whose run's row in bb's Runs list opens its thread, and a
  routine with a script as a script automation. The visor plugin keeps each agent run out of its list and
  mutes it, until it asks the user something: it then stands in Needs you, when its task asks or while a card of bb's own
  waits in a run with no task. A thread that a script starts
  carries no automations mark, so the script hides and mutes it itself, with
  `bb thread spawn --visibility hidden`: a visible one lands in Other threads (in Working while it runs, when its prompt starts with `/run-task`). `routines` is `setup-bb`'s own key,
  never a plugin setting, and so is `pinnedLabel`, the launchd label of the pinned bb's service.

`bb plugin config visor` prints every setting, and with `--json` each one's description, which is its reference. The
rest of this page explains the keys that need more than that. A few that are easy to miss:

- `projects`, per folder: `permissionMode` (`full`, or `auto`, where Claude Code's own checker rules on each act),
  `connectors` (`false` loads no claude.ai connector), `timeoutMinutes` (how long a check or a land command may run),
  `figmaEpics` (the epics whose tasks must cite each linked Figma frame) and `command` inside `tracker` (a stand-in
  for the tracker's CLI, for practice tickets).
- `ghCommands`: another command than `gh` for a folder, for practice too.
- `ticketStatuses`: the status a ticket moves to when its pull requests open, and when the last one merges.
- `tools`: where this setup's own tools are on the Mac.
- `slack`: turns the link to your Slack app on, on one laptop only.

A project's `quickCheck` names the part of its check that a Built report runs, such as
`bin/check --quick` for this repo; the landing runs the whole `check`, and a project with
no `quickCheck` runs its whole `check` at both.

A project's `crunch: true` turns crunch mode on, and only the user's word sets it or clears it: the
session quotes them. A Built report and a landing then run no check, the land command and the
project's new sessions get `BB_CRUNCH=1`, and the project's own scripts read it to skip their
commit gate and recheck. The `mainCheck` still runs on each new main
commit. A session started before the switch keeps the env it started with.

Every project that lands on main gets one commit per task, made by the plugin under the title the Built
report gives, with no setting. A project's `landTitle`, such as `{"types":["feat","fix"],"maxLength":72}`,
is for a land command that makes that commit by itself: the plugin then leaves the branch as it is. It needs a `land` command
and a Trello tracker with a `prefix`. Each Built report then gives `landTitle`, the squash title
`[<prefix>-<number>] <type>(<scope>): <description>`: the task's card key, or `<prefix>-0` with no
card, one of the types, a lowercase scope, a description that starts in lowercase, at most
`maxLength` characters. The plugin refuses a broken title at report time, and sets the accepted one
as git config `branch.<branch>.landTitle` in the worktree before the land command runs.

A project's `reviewers`, such as `["ana","bo"]`, names the GitHub logins that every pull request
drafted under the folder asks for review, beside the ones the session names. The draft shows them
before Open. The folder's own `ghLogins` login, the author, is never asked. The plugin asks them
through GitHub's review request endpoint, which only adds: the code owners GitHub asked at open stay.

A session sets a project's `check` itself when the plugin refuses a report for want of one, and
never asks the user. It edits the laptop's own profile in this repo's main checkout,
`settings/local.json` (never committed), and applies it with
`bin/setup-bb --settings` there. The layered `projects` replaces the live one whole: when the
laptop's profile names none yet, it starts from the live folders no other profile names (`bb plugin config visor --json`), never from
an empty object. The longest folder wins whole, so a new entry for a project's folder copies every
key of the entry that covered it before. A check can start a script that only the task's branch holds:
`bin/setup-bb` says so and passes, and fails on a script that main deleted or no branch holds, and on a `mainCheck` script that main lacks. `bb plugin config visor | grep ^projects` reads the setting
back.

A repo whose work moved elsewhere gets an entry with `"frozen": "<live folder>"` in the laptop's own
profile: no task begins in it, and the refusal names the live folder.

A value that is a list or an object is stored as real JSON here and written to bb as the JSON
text the plugin expects. `{{HOME}}` stands for the home folder and `{{CORE}}` for this repo's folder.
`setup-bb` never writes a setting no profile names: it keeps the value the laptop has, which is its default until someone sets it.

`bin/settings-check` lays `default.json`, the layer's `profile.json` and this laptop's `local.json` over each other, as
`setup-bb` applies them (`domains/settings/profile.ts`, which both use), and reads the result against the
settings the plugin's tree declares, and prints each fault as
`<setting>: at <path>: <reason>`. `bin/check` runs it when a change reaches the plugin or the
profiles, so a change of a setting's shape cannot land while this laptop's profile fails it.

# The pinned bb

`../bb-app/` pins the bb version for a laptop that has no desktop app: `package.json` names the
version, and `package-lock.json` records every package it needs with its checksum. `setup-bb`
installs it with `npm ci` and runs it as a login service with bb's own updates off, so the
version moves only when these two files do. To move it: change the version in `package.json`,
run `npm install --package-lock-only --ignore-scripts --allow-remote=all` there (the last flag
because bb-app's `npm` dependency bundles its own packages, which npm 12 otherwise refuses to
unpack while resolving), read the lockfile's diff, commit.

`setup-bb` also patches the page the pinned bb serves, with `../bb-app/patch-page.mjs`, so its
header stays sharp in the iPhone's home-screen app (iOS 26 and 27 blur it otherwise) and its
fields keep 16 px text under a finger (the iPhone zooms in on a smaller one). Each install
of a pin brings an unpatched page. A sync job, on a machine that runs one, can patch it on every tick and notify each
time the page stops taking the patch (a new bb changed or moved it): change the patch to fit.
The script keeps bb's own page beside the patched one, and `node bb-app/patch-page.mjs <dist>
--restore` puts it back and keeps it: patching stays off until `index.html.restored` is removed or a new install of bb clears the folder. Its tests run with `node --test bb-app/patch-page.test.mjs`.

A laptop with the desktop app runs the version the app updated itself to. A sync job, on a machine that runs one, can notify
once when the bb a laptop runs is not the pinned one: move the pin to match.

# How a change reaches the other laptop

Each machine runs this repo's `main`. A merge that moves `main` there (the visor plugin's landing) applies it at once
through `.githooks/post-merge`, which runs `bin/install --apply` in the background (log:
`~/.local/state/visor/apply.log`). Another machine gets the change once `main` reaches it: `bin/install` pulls
`main` when the checkout sits clean on it, and applies it; a sync job of the person's own can run the same pull and
apply on a schedule. A changed plugin is rebuilt and reloaded, since a reload leaves a working session's turn running
(bb loads it from this folder). `bin/setup-bb` installs a changed pin, applies a changed profile, and builds `show-tell` (the Swift utility
behind the Show press) at a changed `show-tell.pin` on a laptop with the desktop app. A laptop joins once
`bin/install` has run there.
