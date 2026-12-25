# Tokens per task, and their share of the limits

Asked: what a task cost in tokens and as a share of the 5 hour and the weekly limit, and which sign shows a session that went wrong. The answer has to stay quiet.

Read and measured on 25 December 2026, with Claude Code 2.1.358 and bb's account pool. The numbers of this page are of that day.

## What it means for visor

1. **Claude Code's transcripts are the source.** `bb-plugin-visor/host/tokens.ts#tokenHandlers` reads what each gained, and `bb-plugin-visor/domains/tokens/store.ts#createTokenStore` keeps each reply once, by the id the API gave it.
2. **A share is an estimate from list prices.** `bb-plugin-visor/read/tokens.ts#worthOf` weighs a reply, and `bb-plugin-visor/read/tokens.ts#pointWorth` learns what one point of a limit is worth from how the limits moved over the last 7 days. No share is given before a limit moved 20 points, and a time in which a model with no known price ran teaches nothing.
3. **A session stands out once it used 15% of a 5 hour limit in half an hour** (`bb-plugin-visor/read/tokens.ts#farOutSaid`).
4. **A done task says it in one quiet line, and the list says nothing** but for a session that stands out. A number shown all the time asks for a look and calls for no act.

## Where a turn's tokens can be read

| Source | What it holds | Why, or why not |
|---|---|---|
| Transcripts, `~/.claude/projects` | Every reply, with its model and five counts | Holds subagents. A reset of the context starts a new session file, tied to the same thread by bb's `thread/identity` event. Each reply names its own model |
| bb's `thread/tokenUsage/updated` event | One total per session | Leaves subagents out, and stood under 90% of the transcript in about one session of four |
| Claude Code's OpenTelemetry export | Tokens per request | Needs a collector that runs all the time, and knows nothing of the past |

One reply stands on 1.9 lines of a transcript on average, so counting lines would nearly double the use. Under 1% of the lines repeat a reply of another file, as a copied session does, so the reply's id is the key over all files.

A transcript stays as long as `cleanupPeriodDays` says: 30 days unless set. The past is filled in as far back as the transcripts go. Each thread's total equalled a separate count, but for the one still at work.

## What belongs to a task

Its thread's sessions, their subagents and, for a swarm's lead, every part. The chief's turns belong to no task: `visor_chief_tasks` gives them apart, with Claude Code run outside bb.

## How tokens count against the limits

Anthropic publishes no weights in the pages read. It says that [content that is cached counts less](https://support.claude.com/en/articles/9797557-usage-limit-best-practices), that the model and the effort matter, and that [every Claude product shares one limit](https://support.claude.com/en/articles/11647753-how-do-usage-and-length-limits-work).

The limits were read each minute for two hours, beside what all sessions used. A rate learned from the rest of the time was held against each move of 5 points:

| A token weighs | Off on average | At worst |
|---|---|---|
| Its [list price](https://platform.claude.com/docs/en/about-claude/pricing) | 8% | 19% |
| Its price, cached reads free | 17% | 47% |
| Only output counts | 17% | 33% |
| The same, whatever it is | 27% | 69% |

A [gist of December 2025](https://gist.github.com/andrew-kramer-inno/34f9303a5cc29a14af7c2e729b676fc9) found cached reads free, on one account. That did not hold here.

How many points it takes to learn the rate, from every minute of the readings on, over a reset (`bb-plugin-visor/test/tokens.test.ts` replays it, with the times moved):

| Points | Off on average | At worst |
|---|---|---|
| 5 | 9% | 37% |
| 10 | 6% | 22% |
| 20 | 6% | 12% |

The first table held a few moves of one window against each other. The second is the finer one, and the page gives the user its numbers for a use of 5 points: 9% off on average, and up to 37% for a small use.

One point of the 5 hour limit was worth 2.40 dollars at list price, and one of the weekly limit about 25, over 6 points only.

What the estimate does not see:

- **Use on another computer or on claude.ai** moves the limits and not the count, so every share then reads too high.
- **Which account a session ran on**: the pool keeps only its last one. A share is of one account's limit, whichever it was.
- **A past task's own week**: its share is given at the rate of the last 7 days.
- **A window that resets, or an account not read**, between two readings: that move is left out, with what was used in it.

Sharing out a window's move among the sessions that ran was not measured on its own: no source says what each session's true share is, so its error cannot be known. The rate learns from the same moves.

## The sign of a session that went wrong

| Sign | What this week's sessions showed |
|---|---|
| Use in half an hour | Median about 1% of a 5 hour limit. Heavy work that went well reached 12%, and one session 21%. Chosen, at 15% |
| The same call again | At most 5 times in half an hour, in normal work: no use |
| Test runs started | The part that went wrong started only 1.2 times as many as tasks that went well: no use |
| Use against past tasks of its tier | A heavy task's median is 13 times a quick one's, and one in ten uses 3 times its tier's median: too wide |

That part queued many test runs at once and used few tokens, so this sign would not have marked it. The test slots show such a queue.

## What other tools show

- [Claude Code's `/usage`](https://code.claude.com/docs/en/costs) shows the plan's bars, and which skills, subagents and loops the use went to. It calls its figures approximate and local. Taken: both words.
- [ccusage](https://github.com/ryoppippi/ccusage) shows tokens per minute over 5 hour blocks. Taken: use over a short time as the sign.
