#!/usr/bin/env bash
# Stop hook for the chief's replies: it logs, it never sends a reply back. bb draws a task's state from its record in
# a ::task line (the visor plugin's read/statusline.ts), and a reply that says it by hand is a habit to measure. The
# visor plugin reads the reply (bb visor chief claims, read/claims.ts) and logs each claim it finds as a warning in its
# log; it reads nothing for another thread's reply.
#
# Why it never blocks: a Stop hook runs after bb drew the reply, so a refusal left the first reply on the user's
# screen and made the chief write a second one beside it. Most refusals hit honest words, such as a quoted notice
# title. A check of a reply's claims belongs before the user sees it, never here.
#
# A measure, not a guard: exit 0 and nothing on stdout every time. A read that fails says why on stderr, which
# Claude Code keeps in the transcript and never sends back. Silent outside bb.
set -uo pipefail

[[ -n "${BB_THREAD_ID:-}" ]] || exit 0
text=$(jq -r '.last_assistant_message // ""')
[[ -n "$text" ]] || exit 0
# By either id: a laptop whose bb still serves the plugin as work answers there, until bin/move-plugin-id moved it.
errors=$(bb visor chief claims "$BB_THREAD_ID" "$text" 2>&1 >/dev/null || bb work chief claims "$BB_THREAD_ID" "$text" 2>&1 >/dev/null) || # name-check: stored text
    echo "gate-chief-status: the claims read failed: ${errors:0:300}" >&2
exit 0
