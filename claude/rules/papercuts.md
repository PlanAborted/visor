# Papercuts: global friction log

`~/.claude/papercuts.md` is the append-only log of anything that cost development time: a tool
that failed opaquely, a command that needed three tries, an env assumption that was wrong, a
config that silently did nothing. Untracked and machine-local. One line per incident, newest
last.

**Its value is frequency, not content.** Three lines with the same symptom is the finding. bb's
task record holds obligations, versioned files hold resolved facts, jrnl holds what shipped. This holds raw
incidents, uncurated, so a pattern can show up in it.

## Format

One line, four fields, ` · ` separated. Keep each field short enough that the line greps well.

```
2026-09-21 · <symptom: what you saw, not what you concluded> · <fix, or "unresolved"> · <project>
```

`<project>` is the repo or area (`web-api`, `setup`, `keyboard`), or `global` when the
friction is toolchain-wide and not caused by any one repo. Most entries are project-specific,
and the column is exactly what keeps one shared file usable: filter with
`grep ' · web-api$'` when you want a single repo. The `global` entries are the payoff, the
ones no per-project log would ever surface because each project only sees them once.

## Read it first

Before debugging any failure that is about the *environment* rather than the code under change
(a tool erroring oddly, a flag not doing what it says, an auth or MCP failure, a hook not
firing), grep the log:

```bash
grep -i "<symptom keyword>" ~/.claude/papercuts.md
```

Do this before forming a hypothesis, not after the first fix fails.

## Append when you lost time

Concretely: a step took more than one attempt for a reason that was not the code being
changed, or a path turned out to be a dead end for an environmental reason.

Append immediately, while the symptom text is still exact. Create the file if it is absent.

```bash
printf '%s · %s · %s · %s\n' "$(date +%F)" "<symptom>" "<fix>" "<project>" >> ~/.claude/papercuts.md
```

Unresolved is still worth logging. `· unresolved ·` is an honest fix field, and a symptom that
recurs unresolved three times is the strongest signal this file produces.

A session in a retry loop does not feel the time it loses, so this trigger underfires: a routine that reads the day's transcripts, when the user runs one,
appends what a session missed.

## Do not append

- A bug in the code being worked on. That is the work, not friction.
- A one-off typo or a misread. Friction means the environment misled you.
- Anything resolved into a durable fix in the same breath. Log it only if a future session
  could hit it again.
- A refusal from one of our own hooks (`gate-rules.sh`, `gate-push-lint.sh`): the hook doing its
  job.
- A usage limit, a login expiry or an API error: Claude's service, not the environment.
