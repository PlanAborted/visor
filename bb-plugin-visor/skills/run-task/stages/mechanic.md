# A mechanic task

The ask names every act, and none writes a file outside the task's storage: move a ticket, post a comment, reply to someone,
set a field on the task's own tickets (story points, a label) to a value you work out.
Run it now. It has no intent, plan, steps, report or pull request: the plugin refuses those tools
on a mechanic task.

1. `visor_begin` with the ticket keys and a title of a few words that fits on one line of the sidebar (`visor_begin` refuses a longer one). Its kind is `mechanic` already.
2. Read what each act needs: the ticket, the thread, the pull request. Reads need no Go.
3. Each act that posts in the user's name or acts on a real system, and that the user's typed words name
   and fix, runs at once with `visor_act`: their words as `quote`, a read for a value they name by meaning (the
   account for "me", the sprint id for "the current sprint"), and a read-back. Any other such act, and one
   `visor_act` refuses (a one-way act, a value you worked out), is a `visor_go` card: the exact command, and the
   exact words in `text` when it posts any, read with `--body-file "$GO_TEXT"`. Its `target` names where the act
   lands, with a read the plugin runs itself that prints it (the ticket's own view prints its key).
   A value the act writes that the ask leaves to you (an estimate) is worked out from what you read
   and shown in the card's command, with why in `whyNow`: the press is the user's word on it.
   A choice only the user can make (which target, a value no reading settles) is a `visor_ask` card.
   Ask every card the ask needs, then end your turn with one line. Each press or answer comes back
   as the visor plugin's notice, Answered in the Build tab; once a Go's command ends, the plugin tells you its exit code.
4. Read each write back from the system you wrote to.
5. `visor_finish` with what you did and what you read back, in one or two sentences, and `left` empty,
   then end your turn with that line. The task closes once your turn ends.

When the ask turns out to need more (a repo to make or change, files to copy, something to find first), do not stretch it:
write no file outside the task's storage. `visor_finish` with what you did, and each part left undone as a line of `left`.
The task then stays open in the user's On you, and the chief is told what is left, to bring it to the user, who starts the task it needs.
