#!/usr/bin/env bash
# worktree-install.sh - PreToolUse hook on Bash: before a command runs in a worktree bb made for a thread, whose root
# holds a package-lock.json and no finished install, it installs the packages with bin/npm-ready, so the command finds
# them. A finished install is the node_modules/.package-lock.json npm writes at its end: a node_modules that an install
# still builds, or that a failed one left, has none. Every other folder is never touched: npm ci in a main checkout
# would delete the node_modules a running server uses, and a peer review's worktree installs only to run a test.
# bin/npm-ready's lock makes parallel calls wait for the one install. A failed install denies the command with npm's
# reason.

set -uo pipefail
ready="$(cd "$(dirname "$(realpath "$0")")/../../.." && pwd)/bin/npm-ready"
bb_worktrees="$HOME/.bb/plugins/environment-git-worktree/host-data/worktrees/"
cwd="$(jq -r '.cwd // empty')"
[[ "$cwd" == "$bb_worktrees"* ]] || exit 0
top="$(git -C "$cwd" rev-parse --show-toplevel 2> /dev/null)" || exit 0
[ -f "$top/package-lock.json" ] && ! [ -f "$top/node_modules/.package-lock.json" ] || exit 0

if ! out="$("$ready" "$top" 2>&1)"; then
    jq -n --arg r "This worktree has no finished install of its packages, and installing them failed:
$(tail -20 <<< "$out")" '{hookSpecificOutput: {hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: $r}}'
fi
exit 0
