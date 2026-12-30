## An answer task

An answer task changes no repo: QA, research, a question, a draft, a discussion. It is grilled and
sized like any task, and its tier follows the same rule, but the repos it reads do not raise it.
Then it builds nothing: this file replaces `build.md`, `handover.md` and `land.md`.

- **Where it runs.** In a git project, on a worktree of its own, cut from origin's default branch;
  in a folder with no git, in that folder. It reads another repo by its path, as that folder stands.
  It links none: `visor_link_repo` refuses it.
- **What it writes.** Notes, drafts and reports go under `$BB_THREAD_STORAGE`, or the temp folder
  for scratch. A hook refuses an edit anywhere else and any git write in a repo. A file a shell
  command writes elsewhere passes the hook: do not write one. The
  `description` of a command you leave running stands on the task's page: say what it does for the user, never a note to yourself and never shell.
- **Steps.** Each step's check and proof is evidence, not a command: the source read (a path with
  its line, a link, a ticket key) or the file written in storage.
- **No ceremony of a change.** No project check, no review agent at any tier, no Built report, no
  pull request, no landing, no Try it. A heavy answer task still has its plan doubted and approved.
- **The answer.** When the last step is done, `visor_report_answer`, and end your turn: the answer in
  one sentence, the mockups and pictures of what it found or proposes, each done-when line met or
  not with its evidence, the findings with their sources, the draft or report as a Markdown file in storage (the Answer sheet draws it whole),
  what stays unknown, what you read, and the change it leads to.
- **A draft to a colleague.** A reply or a message the answer drafts for someone (a Slack DM or a thread reply, in
  any language) goes through draft-copy, then `visor_propose_message`, never only into the answer or the chat; `drafts` names it.
- **Mockups and pictures.** A mockup goes in the answer's `mockups`, never only in the chat: the
  `index.html` that the visor plugin's `visual/page.mjs` (its folder is the one `bb plugin source visor` names) writes in storage, one folder per mockup, with a caption. The Answer sheet draws a page whole:
  let it adapt to its width, from a phone's 340 px up, as one of a fixed width is drawn smaller until it fits. Screenshots and recordings
  go in its `media`. The Answer sheet draws both first, under the answer line.
- **The user's move.** End the task ends it. Build it makes it a change task and starts the
  change's plan. A reply reaches you as their message. A question in it gets its
  answer in the chat first (SKILL.md, *Rules that hold at every stage*). When the reply or your answer to it changes the reported answer, revise, report the answer again, and end your turn.
- **A change it finds.** When the answer needs a repo changed, name the change in one line as the
  answer's `change` (what it does, and in which repo): the Answer sheet then shows Build it beside
  End the task, which the user alone presses, never the chief. On that press the plugin makes the task a
  change task in this thread, and its line is the ask: record it with `visor_intent`, with `asStated`
  unless the line leaves a decision of the user's open,
  and plan it at once at its own tier: a light plan proceeds, and a heavier one waits on its
  approval as any plan does. When the user asks for the change in words
  instead, call `visor_switch` with their words as quote. After the user agreed with the answer,
  the task is closed, and a change starts as a new task: the Build this press on the Answer sheet starts it.
