# Working on this repo

`bin/heavy-suite <command>` runs a test suite in a heavy-suite slot, waiting while
another run holds it. Each swarm has slots of its own, which its lead and its parts use, and every other task shares
one set. What takes the slot: a project's long checks and each full `bin/ui-gallery` draw take it, so
parallel sessions' suites queue instead of slowing each other past their timeouts. A server the run
starts that may outlive it opens `HEAVY_SUITE_LOCK` and keeps the slot until it has stopped. A
waiter of an urgent task goes first, then a run an urgent one stopped, then the rest, each by the rank of
its task, which the visor plugin writes with its level: the task whose thread started the run, else the one whose
worktree it runs in. At one rank a waiter with `HEAVY_SUITE_PRIORITY=landing` goes before the others, which go in the
order they came. In a swarm's own slots no rank counts. When an urgent quick
or light task's run is first in line, the visor plugin sends SIGUSR1 to a holder that is not urgent: it stops,
queues again, runs again from its start, and logs what the stop cost it in `heavy-suite.stops`.
`bin/heavy-suite --queue` prints each slot's holder and its waiters in that order. What the command started
is stopped once it ends, so no check runs on outside the slot.
`HEAVY_SUITE_SLOT=commit` takes a second slot, for a project's commit gates: a commit waits only
for other commits of its set, never for a landing's recheck or a session's suite. `HEAVY_SUITE_SLOT=gallery` takes a
third, for a fast `bin/ui-gallery` draw: it waits only for another fast draw, never for a full one or a suite.

`bin/practice-bb start <worktree>` runs a second bb beside the daily one, on port 38990 with its
data in `~/.local/share/bb-practice`, loading the visor plugin from that worktree, so a change to
the plugin is tried before it lands; `bin/practice-bb stop` stops it. `PRACTICE_PORT` picks another instance with its own data.
`bin/gate-bb start [<worktree>]` runs one on port 38970 with a sample day of 27 tasks, the five asks a gate walks among them (a plan,
a report with a gap, a question, a command, a merge), where no press reaches a real system. `GATE_SAMPLES=gate` holds those five alone.
`bin/press-walk` presses the screens in a real browser on a practice bb no press can leave; `bin/press-walk --keep <screen>` leaves that bb up,
and `bin/press-walk --on <port> <screen>` walks on it again while you write a walk ([ui-gallery/walk/example.mjs](ui-gallery/walk/example.mjs) is one to copy).
`bin/ui-gallery` claims a free port for each run (`practice-bb claim`) and removes that bb after (`practice-bb remove`), and
each draw waits for its slot (a full draw the heavy one, a fast draw the gallery one), so parallel sessions' galleries take turns on the CPU; its template, practice bb and seed pass run outside the slot, and only the draw waits; it keeps its newest 5 runs. `--keep` leaves the bb up and `--reuse` captures again on it. `practice-bb` deletes a practice folder whose bb is stopped and unchanged for a day.
`bin/ui-gallery --docs` draws the pictures of the README and the guide again, in about a minute, on a sample day of a made-up shop
([ui-gallery/docs.mjs](ui-gallery/docs.mjs) lists them). Run it when a screen they show changes.

`bin/check` is the repo's check; the visor plugin runs it before a task hands over and at the landing. A merge that
moves `main` applies itself (`.githooks/post-merge` runs `bin/install --apply`).

The visor plugin's UI rules (its design system and the gallery a UI change runs) are in [.claude/rules/plugin-ui.md](.claude/rules/plugin-ui.md), which Claude Code loads only when a session reads or edits a file of the plugin's `app/` or `components/`.

The smaller scripts in `bin/`, most of which the ones above call:

| Script | What it does |
|---|---|
| `npm-ready` | Installs a folder's packages when they are not those of its lockfile |
| `settings-check` | Reads the settings profiles against the settings the plugin declares |
| `plugins-check` | Fails when your Claude settings turn on a plugin that is not installed |
| `name-check` | Fails when a file calls visor or its plugin by an old name |
| `private-text` | Fails when a commit not yet on `main` repeats 12 words in a row of what bb keeps on your Mac |
| `move-plugin-id` | Moves the records of a laptop set up under the plugin's old id, once |
| `papercut` | Adds a line to the log of tool trouble, `~/.claude/papercuts.md` |
| `show-tell-test` | Runs show-tell's own tests at a commit, when its pin moves |
| `worktree-files`, `imports.mjs`, `passes.mjs` | Tell `check` and the gallery what a change reaches and what passed already |
| `side-by-side` | Runs the parts of a shell test at once |

## What is in this repo

| Part | Folder |
|---|---|
| The visor plugin, with its skills `run-task` and `grilling` | [bb-plugin-visor/](bb-plugin-visor/) |
| The guards | [claude/guards/](claude/guards/) |
| Working rules, reviewer agents, and the shared skills: `draft-copy` (writes a message in your voice), `explain` (says a thing again in plain words), `grill-me` (questions you about a plan) and `retro` (finds what reviews keep repeating) | [claude/](claude/) |
| Settings profile, and the shared routines `retro` and `ui-gallery-nightly`, which a Mac runs only when its own profile names them | [settings/](settings/) |
| The UI gallery, which draws every pane in every state | [ui-gallery/](ui-gallery/) |
| The installer | [bin/install](bin/install), [bin/setup-bb](bin/setup-bb) |

[WORKFLOW.md](WORKFLOW.md) is the reference for agents: each claim cites the code that holds it.
