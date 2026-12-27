#!/usr/bin/env bash
# PreToolUse hook for the visor plugin's task threads: a question the user typed in the chat gets its answer there
# before the session's next tool call. A question typed during a turn reaches the session beside a tool result, and the
# session takes it for a remark and works on. The call is refused until the session wrote text after the question, so
# the refusal costs one reply.
#
# unanswered.py reads the transcript: which typed question has no answer after it, and what counts as one. Only then
# does the hook ask bb whether the user typed it (`bb visor wrote`), as a text the plugin sent on a press looks the same
# there. A bb that cannot say counts as a yes: a false hold costs a line of text, a false pass leaves the question open.
#
# A steer that asks nothing, a message from another thread, a task's own ask, a thread with no task (the chief's
# included), a subagent's call and a session outside bb pass. So does a question left open where its turn ended: the
# hook reads one turn, and there the session's last reply stands under the question for the user to judge.
set -uo pipefail

[[ -n "${BB_THREAD_ID:-}" ]] || exit 0
input=$(cat)
# A subagent's call carries its id, and the question is not the subagent's to answer.
[[ -z "$(jq -r '.agent_id // ""' <<<"$input")" ]] || exit 0

# A transcript it cannot read is an error Claude Code shows, never a refusal: that would hold every call of the session.
waiting=$(python3 -I "$(dirname "$0")/unanswered.py" <<<"$input") || exit 1
[[ "$(jq 'length' <<<"$waiting")" -gt 0 ]] || exit 0

asked=()
while IFS= read -r each; do
    [[ "$(bb visor wrote "$BB_THREAD_ID" "$(jq -r '.quote' <<<"$each")" 2>/dev/null)" == no ]] && continue
    asked+=("\"$(jq -r '.asked' <<<"$each")\"")
done < <(jq -c '.[]' <<<"$waiting")
((${#asked[@]} > 0)) || exit 0

# Its first sentence is unanswered.py's MARKER.
reason="The user asked a question in this chat, and you have not answered it. They asked: ${asked[*]}. Write the answer now, as text in this chat, in plain words, before any tool call. When it needs a check or a trial, say what you know now and what you would check, then go on. When it asks for work (\"can you also ...?\"), say in one line that you do it, then do it. Any other question is no go-ahead to build. If what you wrote already answers it, make the call again and repeat nothing."
jq -n --arg r "$reason" '{hookSpecificOutput: {hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: $r}}'
