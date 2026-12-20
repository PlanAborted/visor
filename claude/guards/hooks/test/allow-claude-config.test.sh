#!/usr/bin/env bash
# allow-claude-config allows an edit inside ~/.claude, or of the file a link there points to, and stays silent (the
# normal prompt decides) for the files that grant permissions or turn a guard off: the settings, the hooks, the policy
# file the guards read and Claude Code's plugin records, also when they are reached through a link. It asks first for an
# edit of the guards' own files and of the policy file wherever it lives, which no .claude folder protects.
# Run: claude/guards/hooks/test/allow-claude-config.test.sh
set -uo pipefail

hook="$(cd "$(dirname "$0")/.." && pwd)/allow-claude-config.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export HOME="$tmp/home"
mkdir -p "$HOME/.claude/plugins" "$HOME/.claude/rules" "$tmp/layer"
echo x > "$tmp/layer/CLAUDE.md" && ln -s "$tmp/layer/CLAUDE.md" "$HOME/.claude/CLAUDE.md"
echo '{}' > "$tmp/layer/policy.json" && ln -s "$tmp/layer/policy.json" "$HOME/.claude/bb-policy.json"
echo x > "$tmp/layer/rule.md" && ln -s "$tmp/layer/rule.md" "$HOME/.claude/rules/rule.md"
echo x > "$tmp/elsewhere.md"
mkdir -p "$tmp/core/claude/guards/hooks" && echo x > "$tmp/core/claude/guards/hooks/gate.sh" && ln -s "$tmp/core" "$tmp/core-link"
export CLAUDE_PLUGIN_ROOT="$tmp/core-link/claude/guards"
failed=0
expect() { # expect allow|ask|silent <path> [file_path|notebook_path]
    local out got
    out=$(jq -n --arg p "$2" --arg k "${3:-file_path}" '{tool_input: {($k): $p}}' | "$hook")
    if [ -n "$out" ]; then got=$(jq -r '.hookSpecificOutput.permissionDecision' <<< "$out"); else got=silent; fi
    if [ "$got" = "$1" ]; then echo "ok    $1  $2"; else echo "FAIL  want $1, got $got: $2"; failed=1; fi
}

expect allow "$HOME/.claude/CLAUDE.md"
expect allow "$tmp/layer/CLAUDE.md"
expect allow "$tmp/layer/rule.md"
expect silent "$tmp/elsewhere.md"
expect silent "$HOME/.claude/settings.json"
expect silent "$HOME/.claude/hooks/gate.sh"
expect ask "$HOME/.claude/bb-policy.json"
expect ask "$tmp/layer/policy.json"
expect ask "$tmp/core/claude/guards/hooks/gate.sh"
expect ask "$tmp/core-link/claude/guards/hooks/new.sh"
expect ask "$tmp/core/claude/guards/hooks.json" notebook_path
expect silent "$tmp/core/claude/other.md"
expect ask "$tmp/core-link/claude/guards/newdir/deeper/x.sh"
# A policy link to nothing: a write of its target is the policy file's too.
rm "$HOME/.claude/bb-policy.json" && ln -s "$tmp/moved/policy.json" "$HOME/.claude/bb-policy.json"
expect ask "$tmp/moved/policy.json"
expect silent "$HOME/.claude/plugins/installed_plugins.json"
expect silent "$HOME/.claude/plugins/known_marketplaces.json"
exit $failed
