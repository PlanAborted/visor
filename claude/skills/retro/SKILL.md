---
name: retro
description: Find what reviews keep repeating, on the user's own PRs and on the ones they review, and what the papercuts log keeps recording, and propose a check in the user's own workflow that catches each before it happens again, so the log drains; then check that Claude Code's auto-memory stays off and empty, moving any entry found into the versioned config. Use when a bb automation starts it weekly (`/retro`), or when the user says "retro", "what do reviews keep saying", "drain the papercuts", or "look back at the reviews".
---

# Retro over reviews and the friction logs

**Turn what reviews and the friction logs keep repeating into something that catches it before it happens again.** A finding that comes back is a check nobody wrote yet. Propose the check first; a written standard is the fallback, only for a judgment call no tool can make, and it never drains a log entry (ENGINEERING.md, enforce, don't instruct). The user adopts or drops each proposal: this skill never changes a repo, a config, a standard or a log on its own.

A bb automation starts this every Friday in a thread of its own. The user reads the findings and answers in that thread.

## 1. Read what bb's visor plugin stored

The window starts at the prompt's `since <YYYY-MM-DD HH:MM>`, or 7 days ago without one.

```bash
bb visor reviews "<the window's start>"
```

It prints JSON: `myCommentsOnOthers` (each review the user posted, with the comments they kept, path and line) and `repliesOnMine` (each reviewer's point on the user's PRs and the reply drafted for it, as `exchange`, `<the point> -> <the reply>`, and `posted`). Read only this; never fetch the PRs again unless a finding needs one line of context to name it.

Then the friction log, whole, whatever the window:

- `~/.claude/papercuts.md`: this laptop's log, one line per incident (`date · symptom · fix · project`). Each laptop's retro drains its own.
- The drain citations in the user's sources file (§6's form), when their own `CLAUDE.md` names one, from every laptop: each names a drained symptom, its dates and its check.

## 2. Find what recurs

- Group comments that make the same point, across PRs and authors: the same rule broken, the same kind of bug, the same missing test, the same wording problem.
- **Recurring means two or more PRs.** One loud comment is not a pattern.
- From `repliesOnMine`, keep only a posted reply that fixed or took the point: a reviewer's point the reply declined is not a lesson.
- A comment a review would already make from a written standard (`~/.claude/STANDARDS.md`, the repo's `AGENTS.md` or `.claude/rules/`) still counts: being written down did not stop it, which is the case for a check.

In the logs:

- **A papercut recurs at two or more lines** with the same symptom (ENGINEERING.md, evidence before hardening).
- Sort each cluster into one of four:
  - **Drainable**: a check, a script or a default can stop it. It goes to §3.
  - **Fixed**: its cause is already fixed, and two full ISO weeks (Monday to Sunday) have passed after the week of the fix's commit with no new line of it (the working rules, a change is judged on complete data): a fix committed on Friday 10-16 qualifies from Monday 11-02. A stale lesson (its mechanism is gone) and a covered one (versioned text says it) count here with no wait: nothing new can be logged against them. A papercut cluster another laptop drained (a Sources citation) is fixed here once its own two weeks after that commit passed.
  - **Mis-logged**: one of the papercuts rule's "Do not append" cases.
  - **Judgment**: no tool can decide it. It stays, and is not proposed.
- **A recurrence**: a line dated after the commit a drain citation (§6's form) names, with the same symptom. The check did not hold. A line after a prose rule is no recurrence, since prose never drained it: name that in the item's `Seen in` as the case for a check.

## 3. Propose a change to our workflow, a check first

The retro changes how the user and Claude work: the skills, the hooks, bb's visor plugin and the written standards, in bb-setup and in the user's private layer. **Never a team repository**: a lint rule, a test, a CI job, an `AGENTS.md`, a repo's `CLAUDE.md` or the team's skill marketplace is work outside any ticket on code the team shares. A finding whose only fix lives there is dropped.

For each recurring finding, the cheapest thing in our workflow that catches it before a review has to, in this order:

1. **A check in bb's visor plugin** (bb-setup's `bb-plugin-visor/`): a refusal like `visor_propose_pulls`'s, on the record that carries the mistake (name the record and the rule).
2. **A hook** in bb-setup's `claude/guards/hooks/`, or in the user's own hooks in their private layer, when it is about how sessions work.
3. **A script or a default in the user's own config**: a script on their PATH that does the step, or a default that removes the choice (a shell option, PATH, a `Brewfile`). It must work as is on each of their laptops: paths from home (`~`, `$HOME`), never a `/Users/` path, nothing arch-specific, and nothing in `settings.json`'s static `PATH`.
4. **A step in a skill**: what the `run-task` skill or a routine's skill checks, naming the skill, the section and the exact line.
5. **A written standard** only when it is a judgment call: give the exact sentence and where it goes (`STANDARDS.md` for code shape, `ENGINEERING.md` for how work is decided). The visor plugin hands `STANDARDS.md` to every change task and every review, so a rule there reaches both the user's reviews and their own code.

A log entry drains only through rungs 1 to 4. A papercut whose only fix is in a team repository gets a guard in the user's own hooks (a push gate that runs the repo's lint first, say); without one it is proposed for the prune, as accepted. A cluster in a project this laptop does not hold (no bb project here, `bb project list`) is left to the laptop that does.

## 4. Check the auto-memory stays off

When the user keeps Claude Code's auto-memory off (`autoMemoryEnabled: false` in `~/.claude/settings.json`), no session writes or reads `~/.claude/projects/*/memory/`. With it on, skip this section. A lasting correction is a sentence in a versioned file, written on the user's yes. Each week, list every file in `~/.claude/projects/*/memory/` other than a `MEMORY.md` that names no entry. Any such file is a finding: the setting failed, or something wrote there by hand. Nothing reads it, so each entry moves or goes:

- **Stale** (it names a file, branch, flag or tool that no longer exists) or **already covered** (the global `CLAUDE.md`, `ENGINEERING.md`, `STANDARDS.md`, a rule in `~/.claude/rules/`, a skill, or the project's own `CLAUDE.md` already says it): propose deleting it.
- **Anything else**: propose the exact sentence and its versioned home, by the same order as §3 (a check, a hook, a skill's step, then a written line), plus a line in the user's sources file citing the incident and its date. A team repository is never a home. A work rule or fact goes to the work folder's own notes that the user's `CLAUDE.md` names, never the setup, with its date and ticket inline instead of a Sources line.

Each entry is one more numbered item in §5, `Seen in: memory, <project>/<file>, written <YYYY-MM-DD>` (the file's date, `stat -f %Sm -t %F <file>`). The first such item also names the check that let it through: `autoMemoryEnabled` in `~/.claude/settings.json`, and the Claude Code version.

## 5. Ask

One message. Its first line is the measure, from the logs' own history (nothing new is stored):

```
papercuts here: <lines now>, <lines dated in the last full ISO week> (week before <n>); recurrences after a drain: <n>
```

Then the items, numbered, one finding per item. Recurrences lead; review and memory items follow; drain items come last:

```
1. <the finding, in one plain sentence>
   Seen in: <repo>#<n>, <repo>#<n>
   Proposed: <the check, or the standard's sentence and where it goes>
```

A drain item adds what leaves and what starts:

```
4. <the cluster, in one plain sentence>
   Seen in: papercuts, <n> lines <first date> to <last date>
   Proposed: <the check, its file and what it refuses or does>
   Verify: <the run that shows it holds, forced once>
   Leaves the log: <the lines>, once committed and cited in Sources
   Starts: a task in <the bb project where it lives>: "<the cited lines, the check, its Verify>"
```

Eight drain items at most, the largest clusters first; the rest is one line under "Waiting a week". Cite papercut lines by date and symptom, not line number: numbers shift as the log is pruned. Fixed entries are one batched prune item, mis-logged ones another, each listing what leaves.

Then ask the user to reply with the numbers to adopt (or "none"), and end the turn. Never proceed on silence.

## 6. What an adoption does

- **A standard**: append the sentence where proposed, in `STANDARDS.md` or `ENGINEERING.md` at their resolved targets (working rules §9). The user's adoption is the confirmation those files ask for.
- **A step in a skill**: add the line to bb-setup's `claude/skills/<name>/SKILL.md` (or the private layer's `skills/<name>/SKILL.md` for one of the user's own) and commit it in the repo that holds it, in that repo's commit style.
- **A memory entry**: write its sentence where proposed (a project's own `CLAUDE.md` is committed in that project), add its Sources line (a work entry cites inline instead), then delete the memory file and its `MEMORY.md` line; a deletion alone just deletes both.
- **A visor plugin check or a hook** is code: never make it here. Name it in one line and offer to start a task for it, on the user's yes: `bb thread spawn --project <id> --prompt "/run-task <prompt>"`.

A drain item's adoption is the user's yes to start its task and the confirmation the papercuts rule asks for before a prune; nothing applies on silence. An entry leaves its log only with the commit that enforces its case, never at the yes:

- **The drain**: start its task with `bb thread spawn --project <id> --prompt "/run-task <the item's prompt>"` (a skill step or a default in the user's own config is done here instead, in the same way). Its prompt carries the cited papercut lines verbatim, the check and its Verify, and asks for one commit that adds the check and adds the drain citation to the user's sources file, under "Our own incidents":
  ```
  - <YYYY-MM-DD>: <the symptom> (papercuts <first date> to <last date>, <n> lines; <the check's file, what it refuses>)
  ```
  `(papercuts <first> to <last>, <n> lines; ...)` is the form §1 reads as a drain, on every laptop. After that commit, the same task prunes the cited lines by exact text (`gate-rules.sh` refuses most `sed` under `.claude`):
  ```bash
  cited=$(mktemp) && kept=$(mktemp) && cat > "$cited" <<'CITED'
  <the cited lines, exactly as they stand in the log, one per line>
  CITED
  grep -vxF -f "$cited" ~/.claude/papercuts.md > "$kept" && mv "$kept" ~/.claude/papercuts.md
  ```
  Both files come from `mktemp`, so drains running at once never share one, and a session the session host holds, which has no `$CLAUDE_JOB_DIR`, runs it the same way.
- **A prune** (fixed or mis-logged entries, or this laptop's lines of a symptom the other laptop drained): run the same prune here.
- Then say in one line what was adopted and dropped.

## Rules

- Nothing found twice, no memory file in any project and nothing to drain or prune: say the measure line and that in one line each, and stop.
- No em dashes.
