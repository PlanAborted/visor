#!/usr/bin/env bash
# Stop hook that logs where the turn's last reply breaks the Register rules of working rules §6,
# the ones a pattern can see: semicolons in prose, sentences over 30 words, assistant preamble and
# closers, "let me check" narration, em dashes, and more than 5 items in one list group.
#
# Log only: one JSON line per reply in ~/.claude/reply-checks.jsonl (machine-local, untracked),
# with a count and the first hit of each rule, so the false hits can be read before a rule blocks.
# It never blocks a turn and always exits 0.
#
# Code blocks, inline code, quotes (> lines), link targets and URLs are not prose and are skipped.
# Table rows count for semicolons and em dashes, not for sentence length or list groups.
set -uo pipefail

LOG="$HOME/.claude/reply-checks.jsonl"
EM_DASH=$(printf '\342\200\224')

input=$(cat)
text=$(jq -r '.last_assistant_message // ""' <<<"$input" 2>/dev/null) || exit 0
[ -n "$text" ] || exit 0

counts=$(printf '%s\n' "$text" | awk -v em="$EM_DASH" '
function hit(rule, sample) {
    n[rule]++
    if (!(rule in first)) first[rule] = substr(sample, 1, 160)
}
function bounded(s, re) { return match(" " s " ", "[^a-z0-9]" re "[^a-z0-9]") }
BEGIN { fence = 0; groupIndent = -1; groupSize = 0 }
/^[ \t]*(```|~~~)/ { fence = !fence; next }
fence { next }
/^[ \t]*>/ { next }
{
    line = $0
    gsub(/`[^`]*`/, "X", line)
    gsub(/\]\([^)]*\)/, "]", line)
    gsub(/https?:\/\/[^ )]+/, "URL", line)
    words += split(line, w, /[ \t]+/)
    lower = tolower(line)

    if (index(line, ";")) hit("semicolon", line)
    if (index(line, em)) hit("emDash", line)
    if (bounded(lower, "(great|excellent|good) (question|point|catch)") || bounded(lower, "you.re absolutely right") || bounded(lower, "i hope this helps") || bounded(lower, "hope this helps") || bounded(lower, "let me know if") || bounded(lower, "feel free to") || bounded(lower, "happy to help") || bounded(lower, "i.d be happy to") || match(lower, /^(sure|certainly|of course)!/) || bounded(lower, "in summary,")) hit("assistantVoice", line)
    if (bounded(lower, "(let me|i.ll|i.m going to) (check|look|analy[sz]e|review|verify|examine|dig|dive|walk|go over|go through|investigate|take a look)")) hit("narration", line)

    if (line ~ /^[ \t]*\|/) next

    if (match(line, /^[ \t]*([-*+]|[0-9]+\.)[ \t]/)) {
        indent = match(line, /[^ \t]/) - 1
        if (indent == groupIndent) groupSize++
        else if (groupIndent < 0 || indent < groupIndent) { groupIndent = indent; groupSize = 1 }
        if (indent == groupIndent && groupSize == 6) hit("over5Items", line)
    } else if (line !~ /^[ \t]*$/) {
        if (match(line, /[^ \t]/) - 1 <= groupIndent) { groupIndent = -1; groupSize = 0 }
    }

    prose = line
    sub(/^[ \t]*([-*+]|[0-9]+\.|#+)[ \t]+/, "", prose)
    gsub(/[.!?]+[ \t]+/, "&\n", prose)
    k = split(prose, sentence, "\n")
    for (i = 1; i <= k; i++) if (split(sentence[i], sw, /[ \t]+/) > 30) hit("over30Words", sentence[i])
}
END {
    printf "%d\n", words
    for (rule in n) printf "%s\t%d\t%s\n", rule, n[rule], first[rule]
}')

words=$(head -n 1 <<<"$counts")
jq -cn \
    --arg ts "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
    --arg session "$(jq -r '.session_id // ""' <<<"$input")" \
    --arg cwd "$(jq -r '.cwd // ""' <<<"$input")" \
    --argjson words "${words:-0}" \
    --arg hits "$(tail -n +2 <<<"$counts")" \
    '{ts: $ts, session: $session, cwd: $cwd, words: $words,
      hits: ($hits | split("\n") | map(select(length > 0) | split("\t") | {(.[0]): {count: (.[1] | tonumber), first: .[2]}}) | add // {})}' \
    >>"$LOG" 2>/dev/null

exit 0
