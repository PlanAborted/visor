## 5. Review and drift, in this session

The plugin refuses a report without the review agents it needs, and names them: none when every repo is in crunch. A report waits for the user on a project that lands on main, when it departs from the plan, or when it lists something you did not see work (`unverified`). Work for later goes in `followUps`, which waits on no one; Not done is the plugin's, the real-system changes no step made.

- **Review**: spawn, in parallel, `verification-skeptic` at every tier, `correctness-critic` at medium and
  heavy or when a change above quick shows on a screen or is in a work project, and `security-reviewer` at heavy. Brief each with: the ticket keys, the repo path, the diff command the agent runs (after you fetch `origin <base>`:
  `git -C <repo> diff $(git -C <repo> merge-base HEAD <base> origin/<base>)`, only what the branch changed
  since it left its base), the steps and their checks, the plan's `design` word for word or that it holds none, one sentence on what the change guards against and
  who writes its inputs, whether the repo is public (`gh repo view --json visibility`) and then the command that shows each commit with its message (`git -C <repo> log -p origin/<base>..HEAD`), the repo's rule files, its records line (`docs/adr/`, when visor_begin listed
  records), what you ran, and the answer you want: one line per finding (blocker or note, file:line, what
  is wrong, its fix), a one-sentence verdict for `reviewedBy`, and the skeptic's drifts and internal choices. Never your reasoning, never the
  diff pasted. Fix each unambiguous blocker; ask each ambiguous one with `visor_ask`. A second pass checks only
  what you patched. Light reviews once at the end; medium too, or every two or three steps on a long plan; heavy, every step.
- **Last pass**, heavy only: with every fix committed, spawn one new `correctness-critic` on the whole diff, briefed as the first, with no word
  of the earlier findings. Fix only what changes behaviour or security, once, with no re-check, and list it in `reviewedBy` with `finished` true, beside the first.
- **Drift**: `verification-skeptic` also returns the drifts and the internal choices, apart from its findings. Copy each into the report's `drifts` or `internals` and do not fix it: the user reads both, and the chief judges the drifts under Automatic.

## 6. Hand it over

When the last step is done, `visor_report_built`, and end your turn. Files not committed refuse it
at once; otherwise the plugin runs the project's check on your last commit in the background, once
per commit, and its outcome comes as a notice (`visor_show`'s `check` meanwhile: never look for its
process or report again). A project with no check cannot hand over: pick it from the repo (its
WORKFLOW.md, README or scripts), or "none", set it as the refusal says, and say which in one line.

- **Result**: the page opens on it. `outcome` is its title: what was found or built, with its main figure, in about 100 characters. `result` holds 1 to 6 rows, the most important first: `what`, `now`, and `was` when something stood there. An answer gives what to do and its figures, a screen what it shows, code what it does: the values, never that they were found. `document` is the Markdown file that is the result (an answer, a draft), copied under `$BB_THREAD_STORAGE`. Say "you", never "the user", and name anyone else (a manager).
- **Plain lines**: `outcome`, each done-when `proof` and each `approach` line (how the work did it, 1 to 3: the mechanism and the main moves) is one plain sentence the user reads on the task page, with no commit id, path, test total or runner flag: those go in the evidence. `chapters` tells a change of more than 5 files, tests and small edits apart, the core first. Where the work lands on main, main gets one commit per repo: `landTitle` is its title, and `landTitles` has one for each linked repo with commits, in that repo's own `git log` style. A title says what the change does, never lists your small commits, and never names a private thing the change removes.
- **Proof**: each done-when line (with none agreed, the intent is line 1) rests on evidence. A met
  line needs a `run` (the real thing ran on the laptop: its command and output; a doc or a config
  is read back), a `seen` (a picture in `media`), or a `cannot` (why no press of the user can run it: a partner down, production). A `test` stands beside them, never alone: the plugin refuses a line met on specs alone. A check that needs the user at the Mac (1Password, Touch ID, sudo) is a `visor_go` card saying what they do there, never a `cannot`: its `run` once pressed, or the line not met if they decline.
- **Checks**: the plugin runs and shows the project's check. List only what you ran beyond it, exactly as you ran it.
- **Pictures**: for a change on a screen, take them yourself under `$BB_THREAD_STORAGE` (`proof/…png`, `.gif` for a recording), one at least with its `before` on the base branch (`new` for a view that did not exist), look at each one, and list them. The user is never asked to take them.
- **As built**: at every tier, a C4 view (`structure`) marks the changed parts, at the component level inside one
  app or module; a changed component needs `outline`, two linked changed parts `flow`, and the views the report tool
  names for the kind of change (a one-line change: one rule case with its `was`, so the before shows beside the
  after). Give each diagram the plan drew that differs as the code stands now; one left out is taken from the plan. The tool refuses a dropped rule case and checks
  `flow` and `states` against the report's own diagrams. A part that differs is also a drift or an internal choice.
- **Drifts**: a departure that changes what someone sees or does, the agreed scope, or a written rule. Every other
  choice the plan did not fix goes in `internals`. The user reads both; the chief judges drifts under Automatic.
