# How current agent tools show many running agents (late 2025 and 2026)

Asked: the states each tool shows and their words, how it brings forward what needs the person, how it shows proof, a diff or a plan, what it does on a phone, what is new and good, what users complain about, and what none of them does that visor could.
Read on 22 and 23 December 2026. About 60 pages were opened on the 22nd. On the 23rd the key quotes and numbers were looked up again in the copies saved the day before. The mark † means: read on the 22nd, not checked again.
Read whole or nearly whole: most documentation and changelog pages, two user threads, three studies. In part: one study, one user thread, the long reference pages. Summary only: Factory, Sculptor, Nimbalyst (once Crystal) and the papers named near the end. No tool was opened or used.

A maker's page proves that a product does a thing, not that the thing works. A rule that rests only on such pages is "medium" at best.

## What it means for visor

1. **Lay the report on the ask.** One row for each thing the person asked, in their order: the thing, met or not met, its strongest proof on the same row. "Not checked" follows at once, with the same row size and the same ink, never behind a press. When it is empty it still shows: "Not checked: nothing". (rests on F14, F25, F26; strong)
2. **Order the list by who must act:** "Needs you", "Working", "Waiting on others", "Done". Failed and stopped work goes in "Needs you", never in "Done". The project is a word on the row, not the grouping. (F1, F3, F25; medium: the attention lists agree, nobody tested the order)
3. **A row that needs the person starts with the kind of answer, then the ask itself.** One word from a closed list: Approve, Choose, Answer, Check, Fix. Then the question, on one line. At the right, "waited 3 min", counted from the ask and not from the start of the task. (F2, F6, F7; medium)
4. **Never write "Blocked", "Idle", "Ready" or "Waiting" alone.** Each has two opposite meanings in the tools this person also uses. Name the actor: "Needs you", "Working", "Waiting on CI", "Waiting on a review". (F4; strong that the words clash, medium that it confuses)
5. **A row is in "Needs you" only while an ask is open, and it opens that ask.** Compute the state from the ask, never save it beside the ask. Nothing leaves by age: an old ask gets louder (a proposal: after 24 hours its wait takes the warning colour). (F9, F10; medium)
6. **What was decided in the person's place is a quiet list with a way back.** Each row: what was decided, why in one line, "Take back". It sits at the end of the report and on the Decisions page. No badge, no sound, never in "Needs you". A one-way act never enters it, because it waits for the person. (F11, F12, F13, F26; medium, and no tool read does it)
7. **A one-way press arms only when all of it is on the screen.** The whole command or message stands above the press, never cut. The press waits 400 ms after the card opens, moves or changes, and ignores a held key. Answered elsewhere, it reads "Already answered on your phone". (F8; medium: one product, no test)
8. **After a small answer, open the next ask. After an accepted report, stay.** Show what the press set off, with "Next: (its title)" as the one press. No jump after a "no". With nothing left, go to the head of the list. (F5, F25; medium)
9. **One voice.** Tasks the chief steers make no sound and no badge. An alert names the task and the act, "Refund: approve the plan", never only "Done". At most two on the screen. (F11, F21, F22; medium)
10. **The phone opens on what needs the person, not on a chat.** Every decision can be taken there with its proof. Comments on single lines of a diff stay on the laptop. A locked screen shows the task and the kind of answer, never the command. (F19, F20; medium)
11. **The list never moves under the eyes.** A row that was read or answered keeps its place until the person leaves the list. A new order waits for a press. (F15; medium)
12. **One line for what runs now, replaced in place,** at most once every 15 seconds. No stream of steps, no pane that opens by itself. A long error is a short label with its full text one press away. (F16; medium)

Where findings pull apart:
- Deciding from the row is fast (F5, F6), but people approve without reading and a tool pushes them forward (F25, F26). So a small answer that can be undone is given where the row opens. A plan, a report and a one-way act show their evidence first, whole.
- New products talk through one chat with a coordinator (F11), but a list is what makes people notice (F25). So keep the list beside the chief.

### What none of them does that this UI could

"None" means that no page read describes it.

1. **"Not checked" beside "checked" in the report.** Nearest: Cursor's Rollouts can answer "inconclusive" and lists "any gaps in instrumentation". VS Code and OpenAI tell the person to look or ask for it (F14).
2. **The report as the ask, line by line.** They show files, pull requests, checks and recordings. The first three reasons why people step in are about the ask: misunderstood, wrong approach, changed more than asked (F26).
3. **A list of what was decided for you, with the reason and "Take back"** (F13).
4. **What your answer sets free.** Asks are sorted by kind, by time or by hand, never by what stands still behind them. Nearest: a research prototype puts a star on the task whose end frees the next (F25). In visor: "2 tasks wait behind this", and that row first.
5. **A heavy press that says what it sets off and that it cannot be undone.** One product guards the press (F8). None read writes the effect on it.
6. **A calm screen that says when it was read.** A saved state goes stale (F9). In visor: "Nothing needs you. Read 10 s ago."

### The tools, their states, and what leads

| Tool | States, in its order and its words | What it puts first | Where a failure goes |
| --- | --- | --- | --- |
| Claude Code, agent view (terminal) | Groups: Pinned, Ready for review, Needs input, Working, Completed. Icons: Working, Needs input, Idle, Completed, Failed, Stopped | Results to review, then asks. Outside: "← 2 agents", "2 awaiting input" | In Completed, with a red icon |
| Claude Code, Projects (web, desktop, phone) | Ready for review, Waiting on you, Working, Landing, Idle, Resolved | Results, then asks. A dot on the closed pane's button | In Waiting on you |
| OpenAI Codex (in the ChatGPT app) | Running, Needs input, Ready, Blocked. Key lights: white Idle, blue Thinking, green Complete, amber Requires input, red Error. Long work: "Resting" † | Chats that "need input, followed by blocked, ready, and running chats" | "Blocked", second |
| OpenAI dots | Activity: a summary and a dated Progress timeline. Needs "approval, sign-in, or other input" | The dot writes to the person | Not stated |
| Cursor (its docs now say Grok Build) | Sidebar: Needs Attention, Done. Alerts: "Done • agent name", "Approve terminal command", "Input needed • …" | Phone Inbox: in progress, needs your attention, in review | Not stated |
| VS Code, Inbox mode (off by default) | Pinned, Inbox, Working, On hold, Acknowledged, Done (or Archived) | Questions, approvals, errors, failing checks, answers to review, pull requests ready to merge | In Inbox |
| Copilot CLI | Marks: pulsing circle busy, steady circle idle, other colour finished and not opened, `!` permission, `?` question, hollow circle not running | Marks only. Order: Recent, Created, Name or None | No mark named on the page |
| Copilot app, Zed | Grouped by repository or project. No status words on the pages read | Not stated | Not stated |
| Devin | Working, Ready, Blocked, Inactive. Then "Finished" (December 2026 †) | A blocked session says "Answer 2 decisions" | Not stated |
| Conductor | A flag on the sidebar row when the Conductor needs a decision, a red mark for an error † | The Conductor asks in its own chat | Red mark on tab and row † |
| Antigravity, terminal | Pinned, Needs you, Working, Unread, Recent, Older. Labels: Approve, Choose, Input, Error | Needs you. Outside: "⚑ 2 need you" | Label "Error" on a waiting row |
| Antigravity, phone | Pinned, Unread, Running, Idle, with a "Needs you" filter | Two alert channels: Needs you, Finished runs | Not stated |
| Vibe Kanban | Needs Attention (raised hand: "Pending approval required"), Idle ("Waiting for input"), Running | Needs Attention | Not stated |
| Warp | Alerts: Complete, Request, Error † | Mailbox with All, Unread, Errors † | Its own kind of alert |
| Amp | By project, running first, then Waiting ("on a schedule or an event"), Snoozed, Inactive, Archived | Threads of the last 72 hours | Not stated |

### Plan, proof and phone

| Tool | Plan to approve | Proof and diff | Phone |
| --- | --- | --- | --- |
| Claude Code | Plan mode, then approve and switch mode | Changes card "+12 -1" with CI. Findings one at a time: "Fix this one" or dismiss. Takes screenshots of its own change | Start, answer, steer. A push when it "needs a decision from you" |
| Codex | Not read | Review pane with "Last turn". "Record a demo". Files marked as viewed | See tasks, approve commands, read diffs and test results |
| Cursor | Questions, then a plan edited in chat or as a file, then a click to build | Demos, screenshots, logs, diffs. Rollouts: "verified healthy, regression detected, or inconclusive" | Live Activities, Inbox, whole pull request, replies to agents on the computer |
| VS Code, Copilot | "You review and approve the plan before the agent executes it" | Diff by Branch, Uncommitted, Session, Last Turn | Follow and steer a session |
| Devin | Not read | Short recording of the most important flow. Findings by what needs doing | Review opens on Changes, then Bugs † |
| Conductor | Not read | Checks tab: git, pull request, CI, deployments, threads, todos †. One press "Ship it" † | Answer or ignore a decision in the chat |
| Antigravity | Always waits. Proceed can carry comments † | Walkthrough: "what changed, what was checked, and what the validation produced" † | Dashboard first, approve, "Deny with instructions…" |
| Amp | Not read | Important files first, generated code muted | Same thread on every device |

## Findings

### States and their words

**F1. Every list sorted by attention puts asks above running work.** Claude Code: "Agent view groups sessions so the ones that need input are at the top" ([agent view](https://code.claude.com/docs/en/agent-view), undated). Antigravity: sections "ordered by what needs your attention first" ([CLI Agent View](https://antigravity.google/docs/cli/agent-view), undated). Codex: "the pet prioritizes chats that need input, followed by blocked, ready, and running chats" ([Pets](https://learn.chatgpt.com/docs/pets), undated). Zed, Amp and the Copilot app group by project. Read 2026-12-22, checked 2026-12-23. Product documentation. For this UI: one list by who must act.

**F2. Waiting on the person is split in two: a result to check, a question to answer.** Devin, 25 September 2026: "so sessions with a PR awaiting review and sessions that need your input are listed separately" ([release notes](https://docs.devin.ai/release-notes/overview)). Claude has Ready for review and Needs input, Codex has Ready and Needs input. Read 2026-12-22, checked 2026-12-23. Release notes and documentation, no measure given. For this UI: the first word of the row says which: Check, or Approve, Choose, Answer.

**F3. The makers do not agree where a failure goes.** Agent view: "`Completed` collects finished, failed, and stopped sessions together". Claude's [Projects](https://code.claude.com/docs/en/claude-projects) (undated) puts it under Waiting on you: "Threads that need your reply or approval, or that failed". Codex shows it second. In agent view a yellow pull request number means "Waiting on checks or review, or checks failed": one colour for calm and for broken. Read 2026-12-22, checked 2026-12-23. Documentation. For this UI: failed work is in "Needs you", with a mark of its own.

**F4. The same word means opposite things.** "Blocked" is "A chat failed or encountered a system error" in Codex, "The session is waiting on you" in Claude's script states, and needs your input in Devin. "Idle" has "nothing to do" in Claude, and is "Waiting for input" in [Vibe Kanban](https://www.vibekanban.com/docs/workspaces/interface) (undated). "Waiting" is on you in Claude's Projects, and on a schedule in [Amp](https://ampcode.com/docs/threads) (undated). "Ready" is finished and unread in Codex, a pull request to review in Devin. Read 2026-12-22, checked 2026-12-23. Documentation. That people mix them up is an inference. For this UI: ban the four words alone.

**F5. VS Code separates reading from handling, and moves on after an answer.** "Opening or reading a conversation doesn't acknowledge its activity." After a reply or an approval the default is "Open another visible Inbox conversation". With none left, "focus moves to the **Inbox** heading". A denial does not advance ([Organize and triage agent sessions](https://code.visualstudio.com/docs/agents/run/sessions/organize-sessions), undated). Read 2026-12-22, whole again 2026-12-23. Documentation, and the mode is off by default. For this UI: an ask leaves only by an answer, then the next one opens.

### What brings the ask forward, and who decides

**F6. The row carries the ask itself, and one word for the kind of answer.** Claude: "a blocked row shows the question it's asking". Antigravity: `Approve`, `Choose`, `Input` or `Error`. Devin: "Answer 2 decisions" ([StatusEvent](https://docs.devin.ai/sdk/reference/interfaces/StatusEvent), undated). Read 2026-12-22, checked 2026-12-23. Documentation. Claude's line is written by a small model and cut at the edge of the terminal. For this UI: kind first, then the question, and the full question where they answer.

**F7. The time an ask waited is its own number, and counts outside the list count only asks.** Claude: "`waiting 3m`: how long the session has been waiting on you", apart from the age of the session. Its tab reads "2 awaiting input". Antigravity: "⚑ 2 need you". Read 2026-12-22, checked 2026-12-23. Documentation. Claude shows the wait only in the peek panel. For this UI: the wait stands on the row, and a badge counts only "Needs you".

**F8. One product guards the quick approval against blind and stale presses.** Antigravity's terminal enables the keys "only when the entire command or permission target fits on screen". They "wait 400 ms before arming" when the card opens, the cursor moves or the request changes, with "no key repeat". A request answered elsewhere shows "Already answered in another terminal" ([CLI Agent View](https://antigravity.google/docs/cli/agent-view), undated). Read 2026-12-22, checked 2026-12-23. Documentation, no measure given. For this UI: the same guard on each one-way act, laptop and phone.

**F9. Complaint: a row stuck in "Needs Attention" with nothing to answer.** One user, 4 November 2026: "There is no running subagent, or prompt for me to action on" ([thread](https://forum.cursor.com/t/177279)). The maker: the sidebar "is holding on to a saved" state "that didn't clear when its work finished". Read 2026-12-22, whole again 2026-12-23. One report. The maker calls it a known "kind of stuck status". For this UI: compute the state from the open ask.

**F10. An open ask can also vanish by age.** Antigravity's terminal: "Unanswered requests leave **Needs you** after 7 days." Claude's Projects marks a thread Resolved "automatically after a week with no activity". Read 2026-12-22, checked 2026-12-23. Documentation. No complaint about it was found. For this UI: nothing that waits on the person leaves by age.

**F11. Late 2026 brings an agent above the agents, and it alone speaks.** Conductor, 18 December 2026 †: it "comes back to you only when it needs you". Days later † its workspaces "no longer play a completion sound, so you only hear from the Conductor" ([changelog](https://www.conductor.build/changelog)). Cursor Projects (10 September 2026), Claude's Projects and OpenAI's [dots](https://learn.chatgpt.com/docs/dots) have the same shape. Read 2026-12-22, checked 2026-12-23. Release notes, days or months old, no data. In Claude's Projects a permission asked inside a thread is answered in that thread. For this UI: only the chief speaks, and each ask still opens in its place.

**F12. An AI reviewer in the person's place cuts the stops and misses some.** OpenAI, 30 April 2026 †: sessions stop for a person "roughly 200x less often". 99.1% of escalated acts were approved. In a test set it caught 90.3% of overeager acts, so about one in ten passed ([Auto-review](https://alignment.openai.com/auto-review/)). Read 2026-12-22, checked 2026-12-23. The maker's own data: its own staff, and a synthetic test. For this UI: the chief takes what a revert undoes, one-way acts stay with the person, and all it took is listed.

**F13. What was done in the person's place is hard to find and has no way back.** OpenAI's dots: "Stopping work doesn't undo completed actions" ([Control your dot](https://learn.chatgpt.com/docs/dots/controls), undated). Codex lists the last 10 denials, not the approvals ([Auto-review](https://learn.chatgpt.com/docs/sandboxing/auto-review), undated). Conductor shows "its five most recent actions, worker reports and signals". In the survey of F26, "only 20% (41/203) reported logging or auditing agent actions". Read 2026-12-22, checked 2026-12-23. Documentation and self-report. Not on a page is no proof that it is not in the product. For this UI: rule 6.

### Proof, diff and plan

**F14. The makers say that finished is not proven, and leave "not checked" to the person.** VS Code: "A completed response isn't proof that the task is correct", and "Check the output for failures or skipped checks rather than relying only on the agent's summary" ([Agents window](https://code.visualstudio.com/docs/agents/run/agents-window), undated). OpenAI offers a prompt: "Explain what is covered and what still needs verification" ([Code review](https://learn.chatgpt.com/docs/code-review), undated). Devin corrected its own screen (25 September 2026 †): checks with no result show "as pending instead of saying all checks passed". Read 2026-12-22, checked 2026-12-23. Documentation. For this UI: the report says it by itself.

**F15. Two makers keep the list still while a person reads it.** Antigravity: "Rows you read stay in place (so the list doesn't jump while you browse)". Amp: when files would change order, "a blue dot appears on the file order button", to press "when you are ready". Read 2026-12-22, checked 2026-12-23. Documentation. For this UI: no row moves until the person leaves the list or asks for it.

**F16. Devin spent autumn 2026 removing noise around one line for each session.** Panes "no longer open on their own" (13 November †). Updates fold "into one consolidated group instead of a stream of separate entries" (2 December †). Cards share "one compact layout", and "Long errors collapse to short labels with the full message available" (14 December †). Claude's agent view changes a row "at most once every 15 seconds". Read 2026-12-22, quotes checked 2026-12-23. A direction, not a measure. For this UI: rule 12.

**F17. A plan waits whatever the autonomy, and one press can approve it with remarks.** Cursor's terminal: "Auto and always-approve do not skip that review" ([Plan mode](https://docs.grok.com/build/agents-window/agent/plan-mode), undated, whole again 2026-12-23). Antigravity: "You can still click **Proceed** to continue with the agent's plan and your comments" † ([Implementation plan](https://antigravity.google/docs/implementation-plan), undated, read through a fetch agent 2026-12-22). Documentation. For this UI: with notes written, the plan's press reads "Go, with my notes".

**F18. The newest proof is a short recording of the one flow that matters.** Devin "Identifies the **single most important end-to-end flow** that proves the feature works", and wants a recording after which a reviewer "immediately thinks" that it works ([Testing](https://docs.devin.ai/work-with-devin/testing-and-recordings), undated). Read 2026-12-22, checked 2026-12-23. Documentation. A recording made by the agent shows what works, not what was left out. For this UI: one proof first for a visible change, "Not checked" right under it.

### Phone, alerts and marks

**F19. Phones are for answering, approving and judging.** Codex: "Follow progress, approve actions, and send instructions from your phone", with "changed files, diffs, and test results" ([mobile](https://learn.chatgpt.com/docs/mobile), undated). Cursor: alerts "when an agent finishes, needs input, or is ready for review", then on 29 July 2026 an Inbox and the full pull request: "comments, checks, and approvals" ([changelog](https://cursor.com/changelog)). Claude: a push when it "needs a decision from you" ([mobile](https://code.claude.com/docs/en/mobile), undated). Read 2026-12-22, checked 2026-12-23. Documentation, no data on use. For this UI: every decision fits the phone, with its proof.

**F20. Antigravity's phone app has the best phone details.** It opens "directly to your live dashboard" and not on "a blank thread" ([overview](https://antigravity.google/docs/mobile/overview), undated). Two alert channels, "Needs you" and "Finished runs", "redact sensitive details on locked screens". A question can be answered from the notification on Android. A refusal can be "Deny with instructions…" ([workflows](https://antigravity.google/docs/mobile/workflows), undated). Read 2026-12-22, checked 2026-12-23. Documentation. The two pages do not agree whether "Needs you" is on the home screen or in a filter menu. For this UI: rule 10, and a "no" takes a note.

**F21. Complaint: the alert does not say which task, nor how it ended.** One user with several tasks at once, 3 September 2026: "Completion chimes do not clearly identify which task completed or whether it succeeded, failed, or needs input", and "a real risk of sending deployment instructions to the wrong task or worktree" ([thread](https://forum.cursor.com/t/170506)). They ask for the states Draft, Sending, Sent, Running, Completed, Failed and Needs Input. Read 2026-12-22, whole again 2026-12-23. One user. The maker answers that alerts carry the agent's name. For this UI: the alert holds title and act, and a heavy press names its task.

**F22. Warp caps the alerts on the screen.** "Up to two toasts are visible at a time. If additional notifications arrive, the oldest toast is replaced." All stay in a mailbox † ([Agent Notifications](https://docs.warp.dev/agents/capabilities/agent-notifications), undated). Read 2026-12-22, the cap checked 2026-12-23. Documentation. For this UI: never more than two, and each is in the list too.

**F23. Shape is a safer mark than colour.** Copilot CLI: "the shape of the circle and the `!`, `?`, and `○` markers are the most reliable cues", because colours follow the theme ([Working with multiple sessions](https://docs.github.com/en/copilot/how-tos/copilot-cli/use-copilot-cli/work-with-multiple-sessions), undated). Read 2026-12-22, checked 2026-12-23. Documentation. For this UI: one shape for each kind of answer, colour on top.

**F24. Complaint: the agents screen forced as the default.** One user, 8 May 2026: "If the last thing I used was the editor window, why would I want to come back to the agents window?" ([thread](https://forum.cursor.com/t/160057)). The maker: "You're not the only one asking for this." Read 2026-12-22, in part again 2026-12-23. For this UI: reopen where the person was, with the count of asks in view.

### Studies of this exact situation

**F25. Seeing states better does not make people judge better.** ParallelPilot, Long and others, Microsoft Research and Columbia, September 2026 ([arXiv 2609.33113](https://arxiv.org/abs/2609.33113)). 16 developers, each with and without it. Noticing that an agent finished or needed them rose from 3.63 to 6.19 of 7, tickets a minute by 63%. Control (3.94 to 4.31) and success in redirecting (3.94 to 4.13) did not change reliably. On verifying, "9 participants reported no difference, 4 preferred ParallelPilot, and 3 preferred the baseline". A star marks the task whose end frees the next. Read whole 2026-12-22, numbers checked 2026-12-23. Experiment. One company, short tasks, no review or merge. For this UI: the list buys noticing, the report must carry the proof.

**F26. Careful code reviewers still approve acts without reading.** Wu and others, November 2026 ([arXiv 2611.10058](https://arxiv.org/abs/2611.10058)), survey of 203: "61% of developers who carefully reviewed most or all generated code still often approved at least one type of agent action without close review." They step in because the agent misunderstood (65%), chose a wrong or overcomplicated approach (54%) or changed more than requested (51%). 41% often met "agents claiming completion while parts were missing or broken". For more autonomy they want observable (35%) and bounded (34%). Read whole 2026-12-22, checked 2026-12-23. Self-report, association only. For this UI: few asks, and a report that answers "what I asked, and only that".

**F27. People lose track of when to look back.** Chou and others, October 2026 ([arXiv 2610.33588](https://arxiv.org/abs/2610.33588)). 11 professionals, about 15 hours: 33.4% of the time on prompts and checking answers, 0 to 101.6 switches an hour. For those who delegate most, the hard part was deciding when their attention had to return †. Read whole 2026-12-22, numbers checked 2026-12-23. Field observation, small. For this UI: the screen says when to come back, so nobody sets a timer.

**F28. Experienced people put their effort in the plan.** Park and others, KAIST and Carnegie Mellon, September 2026 ([arXiv 2609.24234](https://arxiv.org/abs/2609.24234)). 19 developers, seven stages: Plan, Monitor, Wait, Review, Teach, Manual Fix, Update Assets. They cope by "concentrating effort in planning, delegating supervisory work to other agents, and turning recurring guidance into reusable assets". One writes "the situation, the success criteria, and the cautions". Read in part 2026-12-22, abstract checked 2026-12-23. Qualitative. For this UI: a plan shows what will prove it and what to watch, before how.

## Popular beliefs the evidence does not support

- **"A better overview makes people judge better."** It makes them notice (F25). Control, trust and ease of verifying did not change reliably.
- **"Who reviews code with care also approves commands with care."** 61% of them often do not (F26).
- **"Knowing of an incident makes people careful."** 70% of those who knew of one often approved without close review, 43% of those who did not (F26). One survey, so no cause.
- **"More agents at once is the aim."** Three at once was the most common number (8 of 14 people interviewed for F25). The tested tool added about one at the peak.

## Ideas for this UI

1. **"Check it" on a "Not checked" row.** One press sends the session to check that one thing, and the row changes in place. (F14, F18)
2. **"2 tasks wait behind this"** on an ask, and that ask first. (F7, F25)
3. **"Go, with my notes".** The plan's one press changes its words when notes are written. (F17, F28)
4. **A receipt in place.** After a press the card becomes one line: what was decided, what it set off, "Take back" as long as a revert can undo it. (F5, F13)
5. **"Nothing needs you. Read 10 s ago."** The calm state carries the age of its own reading. (F9)
6. **One shape for each kind of answer,** the same in the list, the alert and the card. (F6, F23)

## Found and not used

- **Jules:** "Jules will wind down on December 31, 2026" †. Not a model to follow.
- **Factory, Sculptor, Nimbalyst (once Crystal):** a search summary only, nothing on their states.
- **Pets and the six-key pad (Codex):** play. Kept: the order of priority and the words.
- **Snooze, high-priority flags and a file of own priorities (VS Code):** more to set and to keep. visor sets the order itself.
- **Voice calls with agents (Cursor, Claude, dots):** no shape for a decision with its proof.
- **Vibe Kanban's closing (10 April 2026):** the maker names the business model, so it says nothing for or against boards.
- **Hover cards, keys to approve and advance (Devin):** no use on a phone. The advance itself is F5.
- **Papers seen in a search only:** How Coding Agents Fail Their Users (arXiv 2605.29442, saved, not read), How developers split roles (2611.26668), (Im)Paired Programming (2607.26375), When Are Parallel Subagents Effective (2611.33893), UNAGI (2612.16094), and an ICIS 2026 study of 20 interviews on cognitive load. Two blogs, Toxic Flow and a "cognitive debt" guide: opinion, not opened.

## What stays open

- How the screens look. No tool was opened, and the words on a page can differ from those on the screen.
- How Codex, Devin and Conductor show a plan to approve: not read.
- Whether a 400 ms wait prevents wrong presses: no test found.
- Whether "Needs you" leads the home screen of Antigravity's phone app: its two pages differ.
- No study found covers a person who accepts reports or plans from many agents. F25 had no review and no merge.
- Corrected on the 23rd: the notes gave a launch season for OpenAI's dots that the page does not state.
- Each † above, and every line of the notes below that no finding repeats: not checked again.

## Notes by tool, kept as they were read on 22 December

These are the raw notes the findings come from, with more quotes, dates and links. "Read 2026-12-22" holds for all.

### Claude Code: agent view (terminal)
Source: [Manage multiple agents with agent view](https://code.claude.com/docs/en/agent-view), living documentation, undated page
(launched 2026-05-11, still "research preview"). Read 2026-12-22. Evidence kind: product documentation.
- Purpose line: "Agent view shows what every session is doing and which ones need your input."
- Groups, in this order: Pinned, Ready for review, Needs input, Working, Completed. "Agent view groups sessions so the ones that
  need input are at the top, with `Ready for review` and `Needs input` above `Working` and `Completed`."
- States of the icon: Working (animated), Needs input (yellow, "Claude is waiting on something only you can provide"), Idle
  (dimmed), Completed (green), Failed (red), Stopped (grey). "`Completed` collects finished, failed, and stopped sessions
  together", so a failure is filed with the finished work (a weakness for idea 6).
- One line per row, written by a small model: "so the row can tell you what the session is doing, what it needs, or what it
  produced without opening the transcript". A blocked row shows the question itself ("double jump or wall climb?").
- Peek (Space): "the exact question it's asking, above the reply input", its result, or its full status sentence; then the pull
  requests; then "waiting 3m: how long the session has been waiting on you", a different number from the row's age. "Most of the
  time the peek panel is enough and you don't need to open the full transcript." Choices are numbered and pressed by number.
- A limit: "A permission prompt or another dialog ...: replying doesn't answer it. To answer the dialog, attach".
- On return: "When you attach, Claude posts a short recap of what happened while you were away."
- Pull request number coloured: yellow (waiting on checks or review, or checks failed), green (checks passed, no review
  blocking), purple (merged), grey (draft or closed). "review and merge the pull request when its number turns green."
- Counts outside the view: footer "`← 2 agents`" counts only the sessions that wait on you; tab title "2 awaiting input".
- Finished rows fold into "… N more"; live groups keep the room.

### OpenAI Codex (now inside the ChatGPT desktop and mobile apps)
Sources, all living documentation, undated, Read 2026-12-22:
- [Notifications](https://learn.chatgpt.com/docs/notifications): "select the bell in the sidebar to see chats that are unread,
  running, or waiting for your response." (Activity view).
- [Pets](https://learn.chatgpt.com/docs/pets): Running "A chat is actively working", Needs input "A chat needs your approval,
  answer, or another decision", Ready "A chat has completed and has unread activity", Blocked "A chat failed or encountered a
  system error". "the pet prioritizes chats that need input, followed by blocked, ready, and running chats."
- [Codex Micro](https://learn.chatgpt.com/docs/features/codex-micro): a six-key hardware pad, a light per chat: white idle, blue
  thinking, green complete (unread), amber requires input, red error. Mode "Priority chats: Put chats waiting for input, unread
  chats, and active chats first." Keys to Approve and Decline.
- [Codex on mobile](https://learn.chatgpt.com/docs/mobile): see tasks across hosts, approve requests, review changed files and
  diffs, start tasks.
- [Scheduled tasks](https://learn.chatgpt.com/docs/automations): "The Scheduled view acts as your inbox. Scheduled task runs with
  findings appear there, and an unread indicator shows when a run needs your attention."
- [Auto-review](https://learn.chatgpt.com/docs/sandboxing/auto-review): "Approve for me" is the DEFAULT in the desktop app: "A
  separate AI reviewer checks what a proposed action would do, whether it matches your request". Shown in the chat as
  "Auto-review approved" or "Auto-review denied". In the CLI, `/approve` opens "Auto-review Denials", the last 10.
- [Long-running work](https://learn.chatgpt.com/docs/long-running-work): a waiting task shows "Resting": "Codex is waiting
  between checks and uses no model tokens."
- [Code review](https://learn.chatgpt.com/docs/code-review): the review pane, "Last turn" scope, "Record a demo" of a visual change.

### GitHub Copilot (agents panel, mission control)
Source: [Managing agent sessions](https://docs.github.com/en/copilot/how-tos/use-copilot-agents/manage-agents), undated, Read
2026-12-22. One session moves desk, phone, web and terminal. Steering waits for the current tool call. (states: to read)

### OpenAI: numbers behind "Approve for me", and the dot (an agent above the agents)
- [Auto-review of agent actions without synchronous human oversight](https://alignment.openai.com/auto-review/), OpenAI
  alignment blog, 2026-04-30, Read 2026-12-22. Evidence: the maker's own internal deployment data and evals.
  "sessions stop for human approval roughly 200x less often than in manual approval mode". "In manual approval mode, 720
  out-of-sandbox actions would have interrupted the user. With Auto-review ... 7 were rejected, with 4 continuing via a safer path
  and 3 stopping for user input." Approval rate 99.1%. Overeager acts caught 90.3%, so about 1 in 10 of the bad ones passed in a
  synthetic test. "Users approve commands without fully understanding the consequences, due to lack of expertise, reviewer
  fatigue, or both." A rejection "gives Codex a rationale".
- [Meet dots](https://learn.chatgpt.com/docs/dots) and [Control your dot](https://learn.chatgpt.com/docs/dots/controls), undated
  (its launch date is not on the page), Read 2026-12-22. The nearest product to visor's chief: "an always-on agent that keeps work moving
  ... and it reaches out with results or decisions that need you." Its **Activity**: "Select an activity to see a summary and a
  dated Progress timeline. You can see what your dot has done and whether it needs approval, sign-in, or other input." Four
  rules per kind of act: "Take action without asking", "Take action when you say so", "Ask before taking action", "Hand off to
  you". It says plainly "Stopping work doesn't undo completed actions": no take-back.

### Claude Code: Projects (a coordinator and its threads), desktop app, phone
Living documentation, undated, Read 2026-12-22. Evidence kind: product documentation.
- [Let Claude coordinate ongoing work with Projects](https://code.claude.com/docs/en/claude-projects) (public beta). "one ongoing
  conversation where Claude coordinates a stream of related work for you"; it "sees what threads report back, not every step".
  The Overview pane beside the conversation groups threads by state, in this order: Ready for review ("pull request is open and
  awaiting review"), Waiting on you ("need your reply or approval, or that failed"), Working, Landing ("queued to merge, or
  approved with auto-merge on"), Idle, Resolved ("automatically after a week with no activity"). So a FAILED thread is filed
  under Waiting on you: the opposite of agent view, which files it under Completed.
  "While the pane is closed, the button shows a dot when a thread is waiting on you."
  Weakness it documents itself: "the prompt is inside that thread and the thread waits until you answer it. If you tell Claude in
  the project conversation to proceed, the thread keeps waiting." And "Threads guessed or stalled instead of asking": the cure is
  to ask "what you asked it to do, what it assumed or couldn't reach, and what it's waiting on."
- [Desktop application](https://code.claude.com/docs/en/desktop): panes (chat, diff, browser, terminal, file, plan, tasks); a
  "session details panel", "a set of cards beside the chat" (Changes card with `+12 -1` and CI). Review findings as one card with
  "Walk through in changes", which steps "through the findings one at a time" with "Fix this one" or dismiss. "Merge when ready"
  and "Auto-fix" switches per pull request. Transcript view: Normal, Thinking, Verbose (the old Summary mode was removed).
  "Suggested task" card with "Start session" or "Do it here".
- [Claude Code on mobile](https://code.claude.com/docs/en/mobile): start, answer, steer; a push "when a long-running task finishes
  or when it needs a decision from you".

### Cursor (renamed "Grok Build" in its docs by December 2026)
- [Cursor changelog](https://cursor.com/changelog), dated entries, Read 2026-12-22. Evidence kind: the maker's release notes.
  - 2026-09-10 "Cursor Projects": "The coordinator agent in a project doesn't write code itself; it plans the work, delegates it to
    agents that implement it, and brings the finished work back to you to check."
  - 2026-07-29 (iPad, iPhone): "An Inbox helps you and your agents stay organized. See what's in progress, what needs your
    attention, and which PRs are in review." "the review screen now covers the full PR: comments, checks, and approvals."
  - 2026-06-29 (iOS beta): "Track the status of your agents with Live Activities on your lock screen. Get push notifications when an
    agent finishes, needs input, or is ready for review." "Review demos, screenshots, logs, and diffs from your phone."
  - 2026-05-29: "Auto-review is a new run mode that allows Cursor to work for longer with fewer approval prompts".
  - 2026-12-07: "When an agent needs clarification or permission, it asks the right person in the thread ... while notifying the
    channel what it's waiting on."
- User complaint, [Cursor Agents UI: unreliable task switching, ambiguous message submission, and unclear completion
  alerts](https://forum.cursor.com/t/170506), 2026-09-03, Read 2026-12-22, opinion of one heavy user (several tasks in worktrees):
  "difficult to distinguish a prompt that is still drafted from one that was actually submitted", "Completion chimes do not clearly
  identify which task completed or whether it succeeded, failed, or needs input", "a real risk of sending deployment instructions
  to the wrong task". Asks for "Explicit Draft, Sending, Sent, Running, Completed, Failed, and Needs Input states" and "A
  consolidated release timeline showing clearance, deployment, validation, and rollback status". Maker's answer: alerts are titled
  "Done • agent name", "Approve terminal command", "Input needed • …".
- User complaint, [Chat stuck in "Needs Attention"](https://forum.cursor.com/t/177279), 2026-11-04, Read 2026-12-22, one user:
  "There is no running subagent, or prompt for me to action on ... can not get it to move to 'Done'."
- User complaint, [Agents Window Feedback](https://forum.cursor.com/t/160057), 2026-05-08, Read 2026-12-22, one user: the agents window
  forced as the default; "If the last thing I used was the editor window, why would I want to come back to the agents window?"
- Maker's explanation of the stuck row (same thread, Read 2026-12-22): "the chat isn't actually waiting on you. The Agents sidebar is
  holding on to a saved 'needs your input' state for that conversation that didn't clear when its work finished." So the status was
  stored beside the ask, not computed from it.

### GitHub Copilot and VS Code
- [Organize and triage agent sessions](https://code.visualstudio.com/docs/agents/run/sessions/organize-sessions), VS Code docs, undated,
  Read 2026-12-22, product documentation. **Inbox mode** (off by default): five categories. Inbox: "Work needing attention, such as
  questions, approval requests, errors, failing pull request checks, completed responses to review, or pull requests ready to
  merge." Then Working, On hold, Acknowledged ("Work whose current activity you've handled without archiving it"), Done.
  Actions: Acknowledge, Put on Hold, Snooze (until a time, or "Until New Activity"), Return to Inbox. "Opening or reading a
  conversation doesn't acknowledge its activity." **Auto-advance** (default on): after a reply or an approval, "Open another visible
  Inbox conversation"; "If none remain visible, focus moves to the Inbox heading"; a denied approval does not advance.
  **needsYou** (experimental, off): "Agents sometimes finish a turn with a question or review request in their message instead of an
  interactive prompt", so a small model flags the row; "Hover over a flagged session to see why it needs your response."
  **inbox.md**: the person writes up to 10 priorities in words, matching rows rise.
- [Use the Agents window](https://code.visualstudio.com/docs/agents/run/agents-window), undated, Read 2026-12-22: "A completed response
  isn't proof that the task is correct." "Confirm the active session before sending feedback". Merge setting for a pull request:
  Off, "Only if Agent merge Made No Changes", or On.
- [Working with multiple Copilot CLI sessions](https://docs.github.com/en/copilot/how-tos/copilot-cli/use-copilot-cli/work-with-multiple-sessions),
  undated, Read 2026-12-22: marks by SHAPE, not only colour: pulsing circle busy, steady circle idle, another colour "Finished a turn
  while you were in another session, and not opened since", `!` permission prompt, `?` question, hollow circle not running. "the
  shape of the circle and the !, ?, and ○ markers are the most reliable cues."
- [How to orchestrate agents using mission control](https://github.blog/ai-and-ml/github-copilot/how-to-orchestrate-agents-using-mission-control/),
  GitHub blog, 2025-12-01, Read 2026-12-22, opinion of the maker: signals to step in: failing tests, "Unexpected files", "Scope creep",
  "Misunderstanding your intent", "Circular behavior". "Batch similar reviews ... Your brain context-switches less".
- [A mission control to assign, steer, and track](https://github.blog/changelog/2025-11-27-a-mission-control-to-assign-steer-and-track-copilot-coding-agent-tasks/),
  page dated 2025-10-28, Read 2026-12-22: "See task status at a glance and jump in when Copilot needs your input."

### Devin (cloud, desktop with the "Agent Command Center", review)
All product documentation, Read 2026-12-22.
- [Release notes](https://docs.devin.ai/release-notes/overview), each entry dated:
  - 2026-09-25: "Group by status" now uses **Working / Ready / Blocked / Inactive**, "so sessions with a PR awaiting review and sessions
    that need your input are listed separately". Two kinds of waiting: a result to check, a question to answer.
  - 2026-09-25: "now shows required GitHub checks that have not reported a status as pending instead of saying all checks passed."
  - 2026-10-05: "The 'Devin is working' status is a compact single line showing the current step; click it to see the full worklog."
  - 2026-10-19: "status lines no longer narrate internal housekeeping."
  - 2026-11-04: review findings "are grouped by what needs doing (fixed by Devin, dismissed, needs your attention)".
  - 2026-11-13: "Workspace tabs no longer open on their own as Devin works. What a session produces ... is listed in a compact rail to the
    right of the chat ... a session starts with it closed."
  - 2026-12-02: "Devin's working updates in a session now fold into one consolidated group instead of a stream of separate entries".
  - 2026-12-14: all cards (approval, pull request, scan) "now use one compact layout with consistent placement for icons, titles,
    statuses, actions, and collapsible details. Long errors collapse to short labels".
  - 2026-12-16: a subtle "Finished" status, "making it easier to distinguish finished work from sessions paused between turns".
  - 2026-09-30: hovering a session opens a card with its title, status, last lines and pull requests.
  Taken together: nine changes in three months, all of them removing noise around one line per session.
- [StatusEvent](https://docs.devin.ai/sdk/reference/interfaces/StatusEvent), undated: a blocked session carries `userActionRequired`,
  "What the agent needs from the user when `blocked` ... (e.g. 'Answer 2 decisions')".
- [Testing & Video Recordings](https://docs.devin.ai/work-with-devin/testing-and-recordings), undated: "Identifies the single most
  important end-to-end flow that proves the feature works"; "The goal is a short recording that a code reviewer watches and
  immediately thinks 'yep, it works' - then merges the PR." Key moments carry labels, idle time is cut.
- [Devin Review](https://docs.devin.ai/work-with-devin/devin-review), undated: the list says CI failing, Changes requested, Review
  required or Ready to merge. "`a` approves and advances to the next PR, and `m` merges ... and advances." Guide view groups the
  diff by related change and explains each. On a phone it opens on Changes, then Bugs.
- [Agent Command Center](https://docs.devin.ai/desktop/agent-command-center), undated: one notification per session, off by default.

### Conductor (Mac and iPhone app, local and cloud workspaces)
[Conductor changelog](https://www.conductor.build/changelog), dated entries, Read 2026-12-22, the maker's release notes.
- 2026-12-18, 0.107.0 "Introducing Conductors": "A Conductor is a long-running chat that runs your other agents for you ... keeps track of
  them and comes back to you only when it needs you." "When it needs a decision from you, it asks in its chat and flags itself in the
  sidebar." The nearest thing to visor's chief in a developer tool, four days old when read.
- 2026-12-21, 0.107.1 and 0.107.2: "A Conductor's chat there shows only your messages, its updates, its decisions and errors". "you can
  answer or ignore a Conductor's decision right in its chat" (iPhone). "Reply to a Conductor's decision card to comment on it without
  answering it." "Click a Conductor's status to see its five most recent actions, worker reports and signals." "Conductors now say why
  a worker failed ... and ask you instead of retrying work only you can fix." "Workspaces a Conductor manages no longer play a
  completion sound, so you only hear from the Conductor." "the chat now ends with an error. The error stays in the chat, and the
  chat's tab and sidebar row get a red mark."
- 2026-12-17, 0.106.0: "Ship it": one button, "the agent opens the pull request, addresses CI failures and agent reviews, and merges it."
  Fixes that show what broke trust: "Fixed opening a chat marking another one as read", "Notifications no longer play two sounds",
  "Fixed the Review row counting replies and bot summaries as unresolved".
- 2026-12-11, 0.105.0: "When agents stop before finishing a turn ... the turn is marked interrupted. You can resume that chat, or all of
  them at once". "You can now collapse an agent question to read the chat behind it."
- [Checks reference](https://www.conductor.build/docs/reference/checks), undated, Read 2026-12-22: one tab "collects the state you need
  before merging": git, pull request, CI, deployments, review threads, todos.

### Google Antigravity (and the end of Jules)
- [Jules changelog](https://jules.google/docs/changelog), 2026-10-29, Read 2026-12-22: "Jules will wind down on December 31, 2026." So Jules is
  history: not a model to follow.
- Antigravity docs, undated, read by a fetch agent on 2026-12-22 (quotes returned verbatim by it):
  [Artifacts](https://antigravity.google/docs/artifacts), [Artifact review](https://antigravity.google/docs/artifact-review),
  [Implementation plan](https://antigravity.google/docs/implementation-plan), [Walkthrough](https://antigravity.google/docs/walkthrough),
  [codelab](https://codelabs.developers.google.com/getting-started-google-antigravity), and the
  [launch post](https://developers.googleblog.com/build-with-google-antigravity-our-new-agentic-development-platform/), 2025-11-20.
  "Delegating work to an agent requires trust, but scrolling through raw tool calls is tedious." "These Artifacts allow you to verify the
  agent's logic at a glance." The walkthrough "summarizes what changed, what was checked, and what the validation produced", and is "an
  informational summary rather than a blocking review gate". A plan always waits ("whatever your artifact review policy is"). "You can
  still click Proceed to continue with the agent's plan and your comments": one press approves WITH remarks.
- [Antigravity CLI Agent View](https://antigravity.google/docs/cli/agent-view), undated, Read 2026-12-22 (raw text). Six sections "ordered by
  what needs your attention first": Pinned, **Needs you**, Working, **Unread** ("finished since you last viewed them"), Recent, Older.
  "Unanswered requests leave Needs you after 7 days." A waiting row carries a one-word prompt label: **Approve, Choose, Input, Error**,
  "prefixed with the subagent name when a subagent is waiting". "Rows you read stay in place (so the list doesn't jump while you
  browse)". Status line outside the view: "`⚑ 2 need you`". A digest dock shows "your prompt, the latest result or active step, any
  pending approval" and "never calls a model".
  **Guards on a quick approval** (the best detail found in the whole field): "Full request required: The CLI enables 1 and 2 only when
  the entire command or permission target fits on screen"; "400 ms arming delay and no key repeat: Whenever the dock opens, the cursor
  moves, or the pending request changes, 1 and 2 wait 400 ms before arming"; "Single-use and exact-match: Each press answers only the
  exact step and request shown ... the footer shows `Already answered in another terminal`"; file edits and questions open in full.
- [Antigravity Mobile overview](https://antigravity.google/docs/mobile/overview) and [workflows](https://antigravity.google/docs/mobile/workflows),
  undated, Read 2026-12-22: opens on "your live dashboard", not on a chat. "Separate **Needs you** and **Finished runs** channels redact
  sensitive details on locked screens." "answer clarifying questions directly from the notification shade". "Deny with
  instructions…". Diff line comments stay on the desktop. "single-hand triage with quick bottom sheets".

### Vibe Kanban
- [Interface](https://www.vibekanban.com/docs/workspaces/interface), undated, Read 2026-12-22: the workspace list groups by **Needs
  Attention** ("Pending approval required (raised hand icon)"), **Idle** ("Waiting for input"), **Running**.
- [Goodbye bloop](https://www.vibekanban.com/blog/shutdown), 2026-04-10, Read 2026-12-22: the company closed, the project stays open
  source. "software engineers are spending more time planning and reviewing code". "diff commenting, live preview ... are now taken
  for granted".

### Warp
- [Agent Notifications](https://docs.warp.dev/agents/capabilities/agent-notifications), undated, Read 2026-12-22: three kinds: **Complete**,
  **Request** ("the agent is blocked and needs your input"), **Error**. "Up to two toasts are visible at a time." Mailbox filters All,
  Unread, Errors: "If there are no unreads or errors, those filters don't appear."

### Amp and Zed
- [Agents, Everywhere](https://ampcode.com/news/agents-everywhere), Amp, 2026-06-04, Read 2026-12-22: "a new UI and sidebar, built for watching
  and driving all of your Amp agents, on web, mobile, and CLI." "You shouldn't need to juggle terminal tabs."
- [Agents Panel](https://ampcode.com/news/agents-panel), Amp, 2026-01-09, Read 2026-12-22: "We recommend archiving old threads so the displayed
  threads represent your working set." Space opens the last message in place.
- [Threads](https://ampcode.com/docs/threads), Amp documentation, undated, Read 2026-12-22: the sidebar holds "the threads you worked on in the
  last 72 hours"; a **Waiting** group for threads "waiting on a schedule or an event" (not on the person); Snoozed. The Changes pane
  puts "the groups with the most important files first ... and mutes less important files such as generated code". "If the new order
  would rearrange files, a blue dot appears on the file order button. Click it ... when you are ready": the list never moves under
  the eyes.
- [Introducing Parallel Agents in Zed](https://zed.dev/blog/parallel-agents), 2026-04-22, Read 2026-12-22: threads on the left, files on the right,
  "keeping agent threads front and center". Grouped by project, not by attention.

### Studies of the exact situation (the strongest evidence in this field)
- **ParallelPilot**: [Supporting Coordination and Monitoring in Parallel AI Coding](https://arxiv.org/abs/2609.33113) (Long, Shi, Mozannar and
  others, Microsoft Research and Columbia, arXiv, September 2026). Read 2026-12-22, the HTML full text. Evidence: interviews (14
  developers) then a counterbalanced within-subjects experiment (16 developers, 20-minute blocks, six small tickets).
  What helped: a dashboard with states and the agent's question on the card. "noticing when agents finished, stalled, or required
  input increased from 3.63 to 6.19" of 7; tickets a minute +63% (0.445 against 0.272); one more agent at peak (3.25 against 2.31).
  **What did NOT improve**: perceived control (3.94 to 4.31), success in redirecting (3.94 to 4.13), trust, confidence. On which
  condition made output easier to verify, "9 participants reported no difference, 4 preferred ParallelPilot, and 3 preferred the
  baseline". One: "a tendency to just keep going forward ... less likely to ... deeply inspect"; another: "giving up my internal
  representation". Their advice: "a short path from status back to the code, and the evidence needed to judge"; "triage cues that
  separate an agent's reported finish from the developer's acceptance"; "the abstraction level should be specified per task rather
  than fixed per tool". Before the study: 11 of 16 missed agent status changes, 14 found switching taxing, 15 had difficulty
  reconstructing agents' decisions, 10 were unsure when to intervene. Interviews: three sessions at once is the usual number, two
  to four for most, three to eight at the most, one at 20. Four signals trigger a look: completion, a question, an error, an
  unexpected delay; questions and errors "were also the signals participants most reliably missed".
  Limits: researchers and interns at one company, short blocks, no code review or merge in the tasks, the tool tested as a package.
- **[From Delegation to Action Approval](https://arxiv.org/abs/2611.10058)** (Wu, Wermke, Li, Stolee, Xu, arXiv, November 2026). Read
  2026-12-22, HTML full text. Evidence: a survey of 203 developers who use coding agents (self-report, 79% use Claude Code).
  "61% of developers who carefully reviewed most or all generated code still often approved at least one type of agent action without
  close review." Knowing of an incident did not help: 70% of those aware approved without close review, 43% of those not aware.
  Why they step in: "the agent misunderstood the task or headed in the wrong direction (65%), chose a wrong or overcomplicated
  approach (54%), or changed more than requested (51%)"; fewer for forbidden files (35%) or a risky command (34%). Where they want a
  stop: before critical, production or security-sensitive code (65%), when instructions are ambiguous (57%). Most tiring:
  understanding code they did not write (59%), "tracking changes across files, sessions, or agents (58%)", uncertainty about
  correctness and completeness (57%). "agents claiming completion while parts were missing or broken (41%)". 50% agreed they
  sometimes approved code they did not fully understand. 69% agreed line-by-line review cannot keep up. What would make them give more
  autonomy: "observable, showing what they do and why" (35%), "bounded" (34%), "reversible" (19%); 59% raised at least one.
- **[Developers as Managers of AI Agents](https://arxiv.org/abs/2610.33588)** (Chou, Kim, Kartik, Jackson, Schimmer, Zimmermann, Jones,
  arXiv, October 2026). Read 2026-12-22, HTML full text. Evidence: field observation, 11 professionals, about 15 hours, own work.
  33.4% of observed time went to writing prompts or checking answers; 1 to 17 tasks in 90 minutes; 0 to 101.6 switches an hour.
  One set "10-minute timers because I forget to check in on certain results". One: "you just can't work on that many things - even
  [thirteen] is more than the human brain". Three patterns: Supervisor (inspects the artifact), **Delegator** (works by dialogue, many
  tasks, delegates the checking too), Learner. For the Delegator "the central challenge was less inspecting each artifact than
  tracking multiple ongoing agent tasks and deciding when human attention was needed"; it asks for interfaces that "indicate which
  agent tasks are progressing independently, blocked, awaiting approval, or otherwise require human intervention". The three
  patterns shift within one session, so one fixed view does not fit.
