#!/usr/bin/env bash
# PreToolUse allow for Edit and Write inside Claude's own config (~/.claude, and a file a link there points to, as a
# CLAUDE.md a dotfiles repo links), for a session in auto mode (a work folder's sessions): Claude Code prompts for every write under a `.claude` directory, and allow
# rules in settings can't change that (the protected-path check runs first); a hook's "allow" can.
# A session in Full Access never sees the prompt.
#
# Still prompted in auto mode, since a write there grants permissions or turns a guard off: the settings files, the
# hooks, the policy file the guards read (bb-policy.json) and Claude Code's plugin records (plugins/), whether the path
# is in ~/.claude or is the file a link there points to.
# Asked first, in every mode, since no .claude folder protects them: an edit of the guards' own files (this plugin's
# folder) and of the policy file, wherever they live.
# Silent (exit 0) whenever nothing matches, so the normal permission flow decides.
set -uo pipefail

path=$(jq -r '.tool_input.file_path // .tool_input.notebook_path // ""')
[ -n "$path" ] || exit 0

# The real path of a file, or of its nearest folder that exists with the rest after it: an edit through a link
# counts where it lands, a new folder's file included.
real_of() {
    local dir=$1 rest=""
    until [ -e "$dir" ] || [ "$dir" = / ] || [ "$dir" = . ]; do
        rest="/$(basename "$dir")$rest"
        dir=$(dirname "$dir")
    done
    printf '%s%s' "$(realpath "$dir" 2> /dev/null)" "$rest"
}
real=$(real_of "$path")
guards=$(realpath "${CLAUDE_PLUGIN_ROOT:-}" 2> /dev/null) || guards=""
# The policy file's real path, also when its link points to nothing yet.
policy_link="$HOME/.claude/bb-policy.json"
policy=$(real_of "$policy_link")
if [ -L "$policy_link" ]; then
    target=$(readlink "$policy_link")
    case "$target" in /*) ;; *) target="$HOME/.claude/$target" ;; esac
    policy=$(real_of "$target")
fi
if { [ -n "$guards" ] && case "$real/" in "$guards"/*) true ;; *) false ;; esac; } || [ "$real" = "$policy" ]; then
    jq -n '{hookSpecificOutput: {hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: "an edit of a guard or of the policy file it reads: the user decides"}}'
    exit 0
fi

# The file a link in ~/.claude (or one folder down) points to is Claude's config too: linked prints that link.
linked() {
    local link real
    real=$(realpath "$1" 2> /dev/null) || return 1
    for link in "$HOME/.claude"/* "$HOME/.claude"/*/*; do
        [ -L "$link" ] && [ "$(realpath "$link" 2> /dev/null)" = "$real" ] && { printf '%s' "$link"; return 0; }
    done
    return 1
}
case "$path" in
    "$HOME/.claude/"*) name=$path ;;
    *) name=$(linked "$path") || exit 0 ;;
esac
for kept in "$path" "$name"; do
    case "$kept" in
        */../* | */settings.json | */settings.local.json | */.claude/hooks/* | */bb-policy.json | "$HOME/.claude/plugins/"*) exit 0 ;;
    esac
done

jq -n '{hookSpecificOutput: {hookEventName: "PreToolUse", permissionDecision: "allow", permissionDecisionReason: "edit inside Claude config"}}'
