---
name: draft-copy
description: Draft a short message in the user's voice (Slack note, PR reply, team update, FR translation, cross-session note) and deliver it to whatever output is needed (clipboard, a PR/GitHub reply, a file) on approval. Use when the user says "pbcopy", "draft a reply", "post this reply", "write something for Slack", "message for another session", "propose to the team", or wants text drafted in their voice for any sink.
allowed-tools: Bash, Read, Write
effort: low
---

# Draft & Deliver

## The skill is voice + an approval-gated delivery

Two things make or break this: the message must sound like the user (plain, direct, zero AI tells), and nothing leaves the draft until they have seen it and approved. Show the draft, get the nod, then deliver it to the chosen sink.

The sink is wherever the output has to go, not just the clipboard. Clipboard is the default; a PR/GitHub reply, a file, or handing the text back to a calling skill are equally valid sinks. The voice and the approval gate are identical across sinks: only the final delivery step differs.

Exception: if the user points at text that already exists ("pbcopy that", "post the reply you drafted"), skip the draft step and deliver it straight.

## Voice

Write how the user writes, not how an assistant writes.

- Normal sentence capitalization. All-lowercase is not "casual human voice", it is just bad English.
- No em dashes (working rules §6). Use `:`, `(...)`, `.`, `,`.
- No "I'd be happy to", "Just wanted to", "Hope this helps", no filler openers ("heads up", "small thing", "quick repro"), no hedging, no closing pleasantries unless the register needs them.
- Short sentences. Lead with the point. State the consequence once. Cut filler.
- No validating opener ("Exact", "bonne idée", "good call"): open with the answer or the disagreement, and confirm a fact plainly without praising whoever raised it.
- A text for someone outside the session (a Jira comment, a partner reply, a PR body) states facts about the system, never about the conversation: no "now that we know", "as established", "moot given".
- Write in the language the user asks for, else the one their own CLAUDE.md names for that destination (a team's language and its register), else the language of the message it answers.
- Write a French text in normal French: a word with a natural French equivalent is in French ("tâche planifiée", not "scheduled job"). English stays only for a developer term nobody on the team translates ("merger", not "fusionner").
- Never sign as Claude or add "Sent from...".

## Register (format for the destination)

| Destination | Format |
|---|---|
| Slack | `*bold*` not `**bold**`, `_italic_`, no headers, short paragraphs, emoji only if the user uses them |
| PR / GitHub reply | GitHub-flavored markdown, backticks for code/identifiers, link files |
| Cross-session note | dense markdown, links to artifacts not their contents |
| Email / formal | greeting + sign-off, fuller sentences |

## Deliver to the right sink

Pick the sink from what the task needs (ask only if ambiguous). Draft once, show once, approve once, then deliver.

| Sink | Deliver with |
|---|---|
| Clipboard (default) | `LC_CTYPE=UTF-8 pbcopy` (heredoc below) |
| PR / GitHub inline reply | reply to a review thread: `gh api repos/<owner>/<repo>/pulls/<pr>/comments/<comment_id>/replies -F body=@-`. New inline comment: `gh api repos/<owner>/<repo>/pulls/<pr>/comments -F body=@- -f commit_id=<sha> -f path=<file> -F line=<n> -f side=RIGHT`. Top-level: `gh pr comment` |
| File | `Write` the message verbatim to the path |
| Back to a calling skill | return the drafted text verbatim; that skill owns delivery |

## Pipe text safely (avoid shell-escaping bugs)

Pass the raw message through a quoted heredoc so quotes, backticks, and `$` stay literal. The delimiter is quoted (`<<'MSG'`) so nothing expands.

Clipboard (the `LC_CTYPE=UTF-8` prefix is required: the Bash tool's shell sets no locale, and `pbcopy` then reads UTF-8 as Mac Roman, so "é" lands as "√©"):

```bash
LC_CTYPE=UTF-8 pbcopy <<'MSG'
<the exact message, verbatim>
MSG
```

GitHub (gh api reads the body field from stdin with `@-`). Use `-F` / `--field`, never `-f` / `--raw-field`: only the capital `-F` interprets the `@-` stdin syntax, `-f` posts the literal string `@-`:

```bash
gh api repos/<owner>/<repo>/pulls/<pr>/comments/<comment_id>/replies -F body=@- <<'MSG'
<the exact message, verbatim>
MSG
```

In a bb session (`BB_THREAD_ID` is set), a hook refuses a GitHub post from your shell: only the user's Go press posts in their name. Call the visor plugin's `visor_go` with `text` set to the exact message and the command reading it from the file the press writes, then end your turn:

```bash
gh api repos/<owner>/<repo>/pulls/<pr>/comments/<comment_id>/replies -F body=@"$GO_TEXT"
```

The visor plugin's drafting tools (`visor_propose_message`, `visor_propose_replies`, `visor_go` with `text`, `review_propose`) refuse a draft until this skill ran after the last draft through any of them: run it again for each draft and each new version. Their pane or card is the preview: show the message once, there.

The Go card shows the message and the command. A Slack message from a task, into one of its Slack conversations or as a new DM to a colleague, is drafted with the visor plugin's `visor_propose_message`, and the user sends it from the task's list, under the stage in hand, from its Messages tab, or from On you. After the user dropped a message or answered the post themselves, draft no other: the tool says when one can still go. A post to a channel the task never heard from, and a Notion post, has no command in bb, and the connector write is refused: deliver to the clipboard instead.

Then confirm where it went ("Copied." / "Posted to #<pr>." / "Written to <path>."). Do not echo the whole thing back after delivering.

## Don't

- Don't deliver before showing (unless they explicitly said "just pbcopy it" / "just post it").
- Don't wrap the message in commentary that would get pasted or posted by accident. Deliver only the message.
- Don't leave markdown that won't render where it's going (e.g. `**bold**` into Slack).
- Don't let the heredoc expand `$`/backticks: the delimiter is quoted (`<<'MSG'`) for that reason.
