#!/usr/bin/env bash
# gate-typed-asks.sh sends back a task session's final reply that asks the user to type a word, and passes
# a reply that asks nothing, a thread with no task (the chief), a reply outside bb and a second stop.
# Run: claude/guards/hooks/test/gate-typed-asks.test.sh
set -uo pipefail

hook="$(cd "$(dirname "$0")/.." && pwd)/gate-typed-asks.sh"
# A stand-in bb: thr_task carries a task, thr_chief carries none.
stub=$(mktemp -d); trap 'rm -rf "$stub"' EXIT
printf '#!/bin/sh\ncase "$*" in\n"visor show thr_task") echo "{\\"kind\\": \\"change\\"}" ;;\n"visor show thr_chief") echo null ;;\n*) exit 1 ;;\nesac\n' > "$stub/bb"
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
    "Answer 'yes' to continue." 'Let me know if you want me to start it.' 'Say the word and I deploy it.'; do
    expect block "$reply"
done
# Replies that ask the user to type nothing pass.
for reply in 'Next, type `/clear`, then tell me what you want on Acme.' \
    'Once he has saved them, tell me and I check again.' \
    'The deploy waits on its Go card: press Go in On you.' \
    'The Intent pane says "Agreed by the chief" and the plan is approved.' \
    'You wrote "Reopen" at 17:06, and the task opened again.' \
    '> Should I start it?
That was the old offer.' \
    'Step 2 is done. Next: step 3.' \
    "The role's reply says 'no access' on prod, so it lacks s3:GetObject." 'The logs say no more after 12:04.' \
    '```
read -p "Should I start it?" answer
```
The script asks in its own terminal.'; do
    expect pass "$reply"
done
# A second stop in the same turn passes, so a false hit costs one rewrite.
expect pass 'Should I start it?' true
# The chief's thread carries no task: the user talks to it there.
BB_THREAD_ID=thr_chief expect pass 'Should I start it?'
# A bb that cannot say holds the reply, as the check fails closed.
BB_THREAD_ID=thr_down expect block 'Should I start it?'
# Outside bb nothing is checked.
BB_THREAD_ID= expect pass 'Should I start it?'

exit $failed
