#!/usr/bin/env bash
# gate-unanswered.sh refuses a tool call while a question the user typed has no answer in the chat, and passes a steer,
# another thread's message, an answered question, a text the plugin sent, a subagent's call and a session outside bb.
# Run: claude/guards/hooks/test/gate-unanswered.test.sh
set -uo pipefail

hook="$(cd "$(dirname "$0")/.." && pwd)/gate-unanswered.sh"
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
# A stand-in bb: the user typed every text in thr_task but the one the plugin sent, and thr_down cannot say.
cat > "$tmp/bb" <<'SH'
#!/bin/sh
case "$*" in
"visor wrote thr_task Is the pressed text a question?") echo no ;;
"visor wrote thr_task "*) echo yes ;;
"visor wrote thr_plain "*) echo no ;;
*) exit 1 ;;
esac
SH
chmod +x "$tmp/bb"
export PATH="$tmp:$PATH"
export BB_THREAD_ID=thr_task

# The rows of a transcript, as Claude Code writes them.
opened() { jq -nc --arg t "$1" '{type: "user", message: {role: "user", content: $t}}'; }
typed() { jq -nc --arg t "$1" '{type: "attachment", attachment: {type: "queued_command", commandMode: "prompt", prompt: $t}}'; }
notice() { jq -nc --arg t "$1" '{type: "attachment", attachment: {type: "queued_command", commandMode: "task-notification", origin: {kind: "task-notification"}, prompt: $t}}'; }
meta() { jq -nc --arg t "$1" '{type: "user", isMeta: true, message: {role: "user", content: [{type: "text", text: $t}]}}'; }
wrote() { jq -nc --arg t "$1" '{type: "assistant", message: {role: "assistant", content: [{type: "text", text: $t}]}}'; }
# A call of its own message, or of the message the second argument names.
ran() { jq -nc --arg id "$1" --arg m "${2:-msg_$1}" '{type: "assistant", message: {id: $m, role: "assistant", content: [{type: "tool_use", id: $id, name: "Bash", input: {command: "true"}}]}}'; }
result() { jq -nc --arg t "$1" --arg id "${2:-toolu_1}" '{type: "user", message: {role: "user", content: [{type: "tool_result", tool_use_id: $id, content: $t}]}}'; }

answer() { # answer [agent id]: what the hook says of the call toolu_now, on the transcript on stdin
    { cat; ran toolu_now msg_now; [[ -z "${AFTER:-}" ]] || result "$AFTER" toolu_2; } > "$tmp/transcript.jsonl"
    jq -n --arg p "$tmp/transcript.jsonl" --arg a "${1:-}" '{transcript_path: $p, tool_use_id: "toolu_now", tool_name: "Bash"} + (if $a == "" then {} else {agent_id: $a} end)' | "$hook"
}
failed=0
expect() { # expect <deny|pass> <what> [agent id], the transcript's rows on stdin
    local out got=pass
    out=$(answer "${3:-}")
    [[ -z "$out" ]] || got=$(jq -r '.hookSpecificOutput.permissionDecision' <<<"$out")
    if [[ "$got" == "$1" ]]; then echo "ok    $1  $2"; else echo "FAIL  want $1, got $got  $2"; failed=1; fi
}

work() { opened "Fix the export"; ran toolu_1; result "ok"; }
long="The list is empty because the export reads the old folder, and that folder was moved last week. The new path is in the settings, so the next run fills the list again. I would check the nightly job too, as it reads the same path as the export did before."

{ work; typed "Why is the list empty?"; } | expect deny "a question typed during a turn"
{ opened "Why is the list empty?"; } | expect deny "a question that opens a turn"
{ work; typed "Why is the list empty?"; ran toolu_2; result "ok"; ran toolu_3; result "ok"; } | expect deny "calls that ran since are no answer"
{ work; typed "Why is the list empty?"; meta "Is this skill text a question?"; notice "The job ended."; } | expect deny "a notice after the question changes nothing"
{ work; typed "Why is the list empty?"; wrote "Next: the settings of the tool."; } | expect deny "a status line beside the next call"
{ work; typed "Why is the list empty?"; wrote "$long"; } | expect pass "an answer"
{ work; typed "Which rate holds?"; wrote "$long"; typed "Why is the list empty?"; } | expect deny "a second question after the first got its answer"

# After the refusal a short answer passes, and so does the call made again when the text before it was the answer.
{ work; typed "Is it done?"; } > "$tmp/asked"
refusal=$(answer < "$tmp/asked" | jq -r '.hookSpecificOutput.permissionDecisionReason')
[[ "$refusal" == *'"Is it done?"'* ]] || { echo "FAIL  the refusal quotes the question: $refusal"; failed=1; }
{ cat "$tmp/asked"; ran toolu_2; result "$refusal" toolu_2; wrote "Not yet."; } | expect pass "a short answer after the refusal"
{ cat "$tmp/asked"; wrote "Not yet."; ran toolu_2; result "$refusal" toolu_2; } | expect pass "a short answer the refusal followed"
{ cat "$tmp/asked"; ran toolu_2; result "$refusal" toolu_2; } | expect deny "a call made again with no answer"
# Two calls of one message: the refusal of the first is no word the session read before the second.
{ cat "$tmp/asked"; wrote "Next: the settings."; ran toolu_2 msg_now; } | AFTER="$refusal" expect deny "a second call beside a refused one"
{ cat "$tmp/asked"; wrote "Next: the settings."; ran toolu_2 msg_now; result "$refusal" toolu_2; } | expect deny "a second call whose row came after the refusal"

# What asks nothing passes.
for steer in "Use the blue one." "Do it on the phone too" "Can you hold the export" "When it is done, run the check" \
    "The label must read \"Is it done?\" on the page" "> Why is it empty?
Leave that one out" "See https://example.com/list?page=2 for the list" "Rename \`is_ready?\` to ready" \
    "What the list shows comes from the export." "What I want is a blue list" "How it looks now is fine, keep it" "Have the list open" "Fix the list
which is on the left" "## What to deliver" \
    "<pasted_content id=\"1\">Why is it empty?</pasted_content> Fix this" "/run-task why is the list empty?"; do
    { work; typed "$steer"; } | expect pass "a steer: ${steer:0:50}"
done
for question in "why is it empty" "so how does it read the folder" "is it live yet" "do you see the list" "are the tests green" "should we keep it" "what home folder is this" "Where is my list ?!" "Use the blue one. What does it cost?" "Is it done? Then go on."; do
    { work; typed "$question"; } | expect deny "a question: $question"
done
{ work; typed "[bb message from thread:thr_chief]
Is the list done?"; } | expect pass "another thread's question"
{ opened "Why is the list empty?"; opened "[bb message from thread:thr_chief] Go on."; } | expect pass "a question of an earlier turn"
{ work; typed "Is the pressed text a question?"; } | expect pass "a text the plugin sent on a press"
{ work; typed "Why is the list empty?"; } | expect pass "a subagent's call" agent_1
{ work; typed "Why is the list empty?"; } | BB_THREAD_ID=thr_plain expect pass "a thread with no task"
{ work; typed "Why is the list empty?"; } | BB_THREAD_ID=thr_down expect deny "a bb that cannot say"
{ work; typed "Why is the list empty?"; } | BB_THREAD_ID="" expect pass "a session outside bb"

# The rows of a message reach the transcript after its call began: the hook waits for them.
{ work; typed "Why is the list empty?"; } > "$tmp/late.jsonl"
jq -n --arg p "$tmp/late.jsonl" '{transcript_path: $p, tool_use_id: "toolu_now"}' > "$tmp/late-input"
"$hook" < "$tmp/late-input" > "$tmp/late-out" &
sleep 1
[[ ! -s "$tmp/late-out" ]] && kill -0 $! 2>/dev/null || { echo "FAIL  it answered before the call's row was there"; failed=1; }
{ wrote "$long"; ran toolu_now; } >> "$tmp/late.jsonl"
wait $!
if [[ -s "$tmp/late-out" ]]; then echo "FAIL  want pass  an answer whose row came late"; failed=1; else echo "ok    pass  an answer whose row came late"; fi

exit $failed
