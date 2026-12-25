#!/usr/bin/env bash
# gate-typed-asks.sh sends back a final reply of a task's session or of the chief that asks the user to type a word,
# and passes a reply that asks nothing, one of the chief's whose question is on a card, a thread with no task that is
# not the chief's, a reply outside bb and a second stop.
# Run: claude/guards/hooks/test/gate-typed-asks.test.sh
set -uo pipefail

hook="$(cd "$(dirname "$0")/.." && pwd)/gate-typed-asks.sh"
# A stand-in bb: thr_task carries a task, thr_chief is the chief's and carries none, as thr_plain.
stub=$(mktemp -d); trap 'rm -rf "$stub"' EXIT
printf '#!/bin/sh\ncase "$*" in\n"visor show thr_task") echo "{\\"kind\\": \\"change\\"}" ;;\n"visor show thr_chief" | "visor show thr_plain") echo null ;;\n"visor chief") echo "{\\"threadId\\": \\"thr_chief\\"}" ;;\n*) exit 1 ;;\nesac\n' > "$stub/bb"
chmod +x "$stub/bb"
export PATH="$stub:$PATH"
export BB_THREAD_ID=thr_task

decision() { # decision <reply> [stop_hook_active]
    local out
    out=$(jq -n --arg m "$1" --argjson a "${2:-false}" '{last_assistant_message: $m, stop_hook_active: $a}' | "$hook")
    if [[ -z "$out" ]]; then echo pass; else jq -r '.decision' <<<"$out"; fi
}
failed=0
expect() { # expect <decision> <reply> [stop_hook_active]
    local got
    got=$(decision "$2" "${3:-false}")
    if [[ "$got" == "$1" ]]; then echo "ok    $1  ${2:0:70}"; else echo "FAIL  want $1, got $got  ${2:0:70}"; failed=1; fi
}

# The replies that brought this rule to the user (2026-12-25), word for word: a task's two, then the chief's.
for reply in "In Yab, go to the bb tab on \"The last 7 days\" and close the extension's window. Tell me when it's closed, and I'll check the page." \
    'Or look yourself: on the Overview, press the chart button in the title bar. Usage should list Aleks and Stefan, each with a five-hour, a weekly and a fable limit. Tell me what you see.'; do
    expect block "$reply"
    BB_THREAD_ID=thr_chief expect block "$reply"
done
for reply in 'Under Usage, you should see Aleks and Stefan, each with their limits. Tell me what you see there.' \
    "One item, and it is a question from me, not from a task: do you want GitHub's private vulnerability reporting turned on for \`PlanAborted/visor\`? I recommend yes." \
    'I recommend closing it, because it covers deletes on prod and merges too. Do you want a task for it?' \
    "In line 5, \"a question in the Task pane\" becomes \"a question on the task's page\". I recommend it. Do you want that change?"; do
    expect block "$reply"
    BB_THREAD_ID=thr_chief expect block "$reply"
done
# The asks sessions wrote, from the user's typed answers (2026-11-24 to 2026-12-09), SHOP-194's first.
for reply in 'The fix can reach main only if you reopen the task. I recommend this: reply "reopen to land the BUILDX_BUILDER fix".' \
    'Next: reply "yes" and I start SHOP-121 and SHOP-122 as two new bb threads.' \
    'It waits for your word. Say "go ahead with the PDF read" and I put the card.' \
    'Say "deploy" and I will send it to SHOP-13.' \
    'Next: say “start it” and I start it as a change task.' \
    'Say so and I archive it.' \
    'My notes for the restart are saved in the task record, and your word resumes the task.' \
    'One small fix remains. Should I start it?' \
    'The cost is one short session. Do I do it?' \
    'Do you want me to start a task for it?' \
    'Next: tell me whether to draft the SES reply.' \
    'Once you reply, I record your answers.' \
    'Reply yes and I start SHOP-121.' 'Reply `yes` and I start SHOP-121.' "Type 'go' and I run it." \
    "Answer 'yes' to continue." 'Let me know if you want me to start it.' 'Say the word and I deploy it.' \
    'Once he has saved them, tell me and I check again.' 'Let me know once the key is there.' 'Close it, then tell the chief.' 'Let me know what you think.' \
    'Message me when it is done.' "Ping me when it's closed." 'Please confirm that the page reads right.' 'Open it and report back what you see.' 'Send me what you see.' 'Let me know.' 'What do you see on the page?'; do
    expect block "$reply"
done
# Replies that ask the user to type nothing pass.
for reply in 'Next, type `/clear`, then tell me what you want on Acme.' \
    'The deploy waits on its Go card: press Go in On you.' \
    'The Intent pane says "Agreed by the chief" and the plan is approved.' \
    'You wrote "Reopen" at 17:06, and the task opened again.' \
    'The label says "Do you want to delete it?" on the page.' \
    '> Should I start it?
That was the old offer.' \
    'Step 2 is done. Next: step 3.' \
    "The role's reply says 'no access' on prod, so it lacks s3:GetObject." 'The logs say no more after 12:04.' \
    'The logs say when it ran.' 'The old page asked the user to tell the chief.' 'The page tells you when it is done.' 'The tests confirm that the page reads right.' \
    '```
read -p "Should I start it?" answer
```
The script asks in its own terminal.'; do
    expect pass "$reply"
done
# A second stop in the same turn passes, so a false hit costs one rewrite.
expect pass 'Should I start it?' true
# The chief asks with a card: its ::ask line in the reply. Any other question of its own in prose is sent back.
BB_THREAD_ID=thr_chief expect block 'Should I start it?'
BB_THREAD_ID=thr_chief expect block 'Which of the two do you mean?'
BB_THREAD_ID=thr_chief expect pass 'The phase looks done. Is it over?
::ask{id="ab12cd34"}'
BB_THREAD_ID=thr_chief expect block 'Look at it and tell me what you see.
::ask{id="ab12cd34"}'
BB_THREAD_ID=thr_chief expect pass 'The task asks "Which rate holds?" on its page.
::task{id="thr_task" decision="q1"}'
BB_THREAD_ID=thr_chief expect pass 'The task asks: which rate holds? Its card is below.
::task{id="thr_task" decision="q1"}'
BB_THREAD_ID=thr_chief expect block 'Which of these two moves first?
::task{id="thr_task"}'
BB_THREAD_ID=thr_chief expect pass 'I steered it: the test was missing.'
# A task's session that explains a question asks none.
expect pass 'Which rate holds on a refund? The code says Gold.'
# A thread with no task that is not the chief's is the user's own talk.
BB_THREAD_ID=thr_plain expect pass 'Should I start it?'
# A bb that cannot say holds the reply, as the check fails closed.
BB_THREAD_ID=thr_down expect block 'Should I start it?'
# Outside bb nothing is checked.
BB_THREAD_ID= expect pass 'Should I start it?'

exit $failed
