# Tokens per task

Asked: what a task used in tokens. The answer has to stay quiet.

Read and measured on 25 December 2026, with Claude Code 2.1.358. The numbers of this page are of that day.

## What it means for visor

1. **Claude Code's transcripts are the source.** `bb-plugin-visor/host/tokens.ts#tokenHandlers` reads those of a thread's sessions and counts each reply once, by the id the API gave it.
2. **A task is counted when it is over, never on a timer.** `bb-plugin-visor/domains/tokens/index.ts#createTokens` counts a thread as it closes, and again when it changed since its count. `bb-plugin-visor/domains/tokens/store.ts#createTokenStore` keeps one total per thread. A count of one thread took under a second.
3. **A done task says it in one quiet line, and the list says nothing.** A number shown all the time asks for a look and calls for no act.

An estimate of a task's share of the 5 hour and weekly limits was tried and dropped on the user's word.

## Where a turn's tokens can be read

| Source | What it holds | Why, or why not |
|---|---|---|
| Transcripts, `~/.claude/projects` | Every reply, with its model and five counts | Holds subagents. A reset of the context starts a new session file, tied to the same thread by bb's `thread/identity` event. Each reply names its own model |
| bb's `thread/tokenUsage/updated` event | One total per session | Leaves subagents out, and stood under 90% of the transcript in about one session of four |
| Claude Code's OpenTelemetry export | Tokens per request | Needs a collector that runs all the time, and knows nothing of the past |

One reply stands on 1.9 lines of a transcript on average, so counting lines would nearly double the use. Under 1% of the lines repeat a reply of another file, as a copied session does, so the reply's id is the key over all files of one thread.

A transcript stays as long as `cleanupPeriodDays` says: 30 days unless set. A thread's total is kept after that, until the thread works again: it is then not known, as its old part can no longer be counted. One case stays unseen: a subagent's transcript is gone and the new work used more than it held, so the total is short by it. Each thread's total equalled a separate count, but for those still at work.

## What belongs to a task

Its thread's sessions, their subagents and, for a swarm's lead, every part. The chief's turns belong to no task.
