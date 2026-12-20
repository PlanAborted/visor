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

# Asks at the end of a longer reply.
for reply in "The new timer rings after forty minutes. Set it beside the \"Proof\" dial, with the bell side up. Tell me when it rings, and I'll note the time." \
    'Three loaves stand on the left shelf of the photo. One label is upside down, and I cannot read which loaf it names. Tell me what you see.'; do
    expect block "$reply"
    BB_THREAD_ID=thr_chief expect block "$reply"
done
for reply in 'The morning order has no name on it. There is a paper slip by the phone. Tell me what you see there.' \
    "Flour sacks block \`the delivery hatch\` each Monday. Do you want a second shelf beside it?" \
    'Two customers phoned about nut-free rolls, and no page lists them. Do you want one that does?' \
    "The window still says \"Open until eight\", which ended in September. Do you want the winter hours on it?"; do
    expect block "$reply"
    BB_THREAD_ID=thr_chief expect block "$reply"
done
# The phrasings an ask takes.
for reply in 'The tray count came out wrong twice. To go on: reply "count the trays again".' \
    'SHOP-12 and BAKE-31 both need the early oven. Reply "rye first" or toss a coin.' \
    'Nobody ordered the yeast. Say "order it" before the mill closes.' \
    'Say "blue" for the ribbon on BAKE-31.' \
    'The bell stays off at night. To hear it on Sundays, say “ring it”.' \
    'Say so and the old menu comes down.' \
    'The first oven is cold, and your reply unblocks the second.' \
    'The brown bread has no photo. Should I take one from the old menu?' \
    'That empties eleven shelves. Do I go on?' \
    'Do you want me to print the labels tonight?' \
    'The card reader works. Also tell me whether the drawer opens.' \
    'Once you reply, the shelf plan is final.' \
    'Reply yes for seeds on top.' 'Reply `rye` to keep the first list.' "Type 'bake' here." \
    "Answer 'both' if the trays match." 'Let me know if the crust is too dark.' 'Say the word and the sign changes.' \
    'When Omar has weighed the flour, tell me and we compare.' 'Let me know once the delivery is in.' 'Wipe the board, then tell the chief.' 'Let me know which one you prefer.' \
    'Message me once the trays are dry.' 'Ping me if the phone rings.' 'Please confirm that the scale shows zero.' 'Taste one and report back what you get.' 'Send me what you read.' 'Let me know.' 'What did you see in the oven?'; do
    expect block "$reply"
done
# Replies that ask the user to type nothing pass.
for reply in 'Type `/clear` first, and tell me what you want in the window.' \
    'A Go card holds the price upload: its button is in On you.' \
    'The stock page says "Checked by Julia" in green.' \
    'Last night you wrote "No nuts", so the almond bun left the list.' \
    'A box with "Do you want to keep this order?" opens at closing time.' \
    '> Do I order more flour?
Sam wrote that on Monday, and the sacks came.' \
    'The dough rests. Next: the glaze.' \
    "At seven the oven's answer says 'too hot', and its door stays shut." 'The shop books say no more about that week.' \
    'The slips say when each cake left.' 'An early draft told the baker to tell the chief.' 'The bell tells you when the crust is ready.' 'Two weighings confirm that the loaf is 800 grams.' \
    '```
read -p "Do I empty the bin?" reply
```
It runs at closing, by the back door.'; do
    expect pass "$reply"
done
# Words that hold an ask's phrasing and ask the user nothing now, in a task's thread and in the chief's.
asks_nothing=(
    # Somebody else acts, or somebody else says it.
    'Marie and Sam taste the new bun at noon. They may reply "too sweet", and less sugar goes in.'
    'A note on the fridge reads "Let me know once the milk is out", in red ink.'
    'The clock on the wall may say "7:40" while the till shows 7:45.'
    'Rye costs more since May. Both price boards now say so.'
    'One scale reads 20 grams low, and its sticker will say so.'
    'The old till asked you to type "0000" each morning, while the new one opens with a key.'
    'Julia watches the proofing drawer and will tell me when the dough has doubled.'
    # What brings held work back, not a thing to do now.
    'The Easter window is painted. It opens only when you say so.'
    'The oven swap is on hold until spring, and your ok starts it earlier.'
    'The second delivery round is parked. Your answer resumes it any day.'
    'Sunday opening stays off the calendar. Only your go-ahead starts it.'
    'The raffle has its box and its tickets. It runs only when you say "draw".'
    'I leave the gift boxes in the cellar until you tell me, then Omar brings them up.'
    # The answer is a press.
    'Both cake designs are on your screen. I am waiting for your reply in the Task pane.'
    'The ribbon comes in two widths. I wait for your answer on its card.'
)
for reply in "${asks_nothing[@]}"; do
    expect pass "$reply"
    BB_THREAD_ID=thr_chief expect pass "$reply"
done
# The same phrasings where the user is the one who types, now.
for reply in 'A seeded crust is possible. If the price suits you, say so.' \
    'You can answer "plain" or "seeded" for the Friday loaf.' \
    'The wobbly table needs you to lift the cloth and tell me whether the leg holds.' \
    'The shopping list is complete. Your ok starts the order.' \
    'Old flyers fill a drawer, and I bin them only if you say so.' \
    'The wedding cake has three tiers. I box it when you say so.' \
    'If you say so, the shop closes at four.' \
    'Next: your yes or no on the walnut tart.' \
    '**A choice:** the cream keeps for two days. Say whether you want it fresh.' \
    'I am stuck until you tell me which flour you pick.' \
    "I'm asking you to tell me if the loaf tastes of salt." \
    'Cut the loaf, it should have small holes, and tell me whether it does.' \
    'The buns are ready, and the sale opens once you say "now".' \
    'I cannot slice the loaf until you tell me what size you prefer.' \
    'Before the doors open, I need you to answer "cash" or "card only".' \
    'I want you to tell me once the icing is hard.' \
    'Lift the lid, it sticks a little, and tell me whether the jam boils.' \
    'The cake stands in the window and please tell me what you think.' \
    'Otherwise let me know whether Tuesday suits.' \
    'To book the stand, all you need to do is type "Saturday".' \
    'Only the ribbon is missing. Your reply lets Sam tie it.' \
    'The birthday card is printed. Tell me what you saw on the card.' \
    'The nut test is parked. I need your ok on the lab.' \
    'The new bell is wired.

Confirm that it rings.'; do
    expect block "$reply"
    BB_THREAD_ID=thr_chief expect block "$reply"
done
# Both messages say how to end a reply that asks nothing, so a false hit leads to no card.
for thread in thr_task thr_chief; do
    reason=$(jq -n '{last_assistant_message: "Should I light the oven?"}' | BB_THREAD_ID=$thread "$hook" | jq -r '.reason')
    if [[ "$reason" == *"ask the user nothing"*"make no card"* ]]; then echo "ok    the way out, $thread"; else echo "FAIL  no way out, $thread"; failed=1; fi
done
# A second stop in the same turn passes, so a false hit costs one line.
expect pass 'Should I light the oven?' true
# The chief asks with a card: its ::ask line in the reply. Any other question of its own in prose is sent back.
BB_THREAD_ID=thr_chief expect block 'Should I light the oven?'
BB_THREAD_ID=thr_chief expect block 'Which tray comes out first?'
BB_THREAD_ID=thr_chief expect pass 'The ovens are cool. Is the day over?
::ask{id="ab12cd34"}'
BB_THREAD_ID=thr_chief expect block 'Open the tin and tell me what you see.
::ask{id="ab12cd34"}'
BB_THREAD_ID=thr_chief expect pass 'Its page holds "Which icing sets faster?" since noon.
::task{id="thr_task" decision="q1"}'
BB_THREAD_ID=thr_chief expect pass 'One thing is open there: which icing sets faster? The card has both.
::task{id="thr_task" decision="q1"}'
BB_THREAD_ID=thr_chief expect block 'Which order leaves first?
::task{id="thr_task"}'
BB_THREAD_ID=thr_chief expect pass 'The session has my note: a tray count was missing.'
# A task's session that explains a question asks none.
expect pass 'How long does rye rest? The recipe says nine hours.'
# A thread with no task that is not the chief's is the user's own talk.
BB_THREAD_ID=thr_plain expect pass 'Should I light the oven?'
# A bb that cannot say holds the reply, as the check fails closed.
BB_THREAD_ID=thr_down expect block 'Should I light the oven?'
# Outside bb nothing is checked.
BB_THREAD_ID= expect pass 'Should I light the oven?'

exit $failed
