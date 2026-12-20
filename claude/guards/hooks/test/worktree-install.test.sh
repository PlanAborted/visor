#!/usr/bin/env bash
# worktree-install.sh installs the packages of a worktree bb made, from any folder inside it, when its root has a
# lockfile and no finished install, a half-built node_modules included, and two calls at once install once. It does
# nothing in a main checkout, in a linked worktree bb did not make (a peer review's), in a worktree whose install is
# finished, or outside git, and denies the command with npm's reason when the install fails. A stub npm on PATH
# records each call. Run: claude/guards/hooks/test/worktree-install.test.sh
set -uo pipefail

hook="$(cd "$(dirname "$0")/.." && pwd)/worktree-install.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export HOME="$tmp/home" TMPDIR="$tmp/"
trees="$HOME/.bb/plugins/environment-git-worktree/host-data/worktrees"
mkdir -p "$tmp/stub" "$tmp/main" "$tmp/plain" "$trees"
calls="$tmp/calls"
cat > "$tmp/stub/npm" <<STUB
#!/usr/bin/env bash
echo "\$*" >> "$calls"
[ -n "\${NPM_FAIL:-}" ] && { echo "npm error ERESOLVE could not resolve"; exit 1; }
mkdir -p node_modules && sleep "\${NPM_SLEEP:-0}" && touch node_modules/.package-lock.json
STUB
chmod +x "$tmp/stub/npm"
export PATH="$tmp/stub:$PATH"
git() { command git -c user.name=test -c user.email=test@example.com -c commit.gpgsign=false "$@"; }
git -C "$tmp/main" init -q && echo '{}' > "$tmp/main/package-lock.json" && mkdir "$tmp/main/apps" && touch "$tmp/main/apps/.keep"
git -C "$tmp/main" add -A && git -C "$tmp/main" commit -q -m init
git -C "$tmp/main" worktree add -q --detach "$trees/tree"
git -C "$tmp/main" worktree add -q --detach "$tmp/review"

failed=0
decide() { # decide <cwd>: pass, deny, or "deny without npm's reason"
    local out
    out=$(jq -n --arg cwd "$1" '{tool_name: "Bash", tool_input: {command: "npx jest"}, cwd: $cwd}' | "$hook")
    if [ -z "$out" ]; then echo pass; return; fi
    grep -q ERESOLVE <<< "$out" && jq -r '.hookSpecificOutput.permissionDecision' <<< "$out" || echo "deny without npm's reason"
}
expect() { # expect <decision> <npm calls> <cwd> <label>
    local got n
    got=$(decide "$3")
    n=$([ -f "$calls" ] && wc -l < "$calls" | tr -d ' ' || echo 0)
    rm -f "$calls"
    if [ "$got" = "$1" ] && [ "$n" = "$2" ]; then echo "ok    $4"; else
        echo "FAIL  want $1 and $2 npm calls, got $got and $n  $4"
        failed=1
    fi
}

expect pass 0 "$tmp/main" "does nothing in a main checkout with no node_modules"
expect pass 0 "$tmp/review/apps" "does nothing in a linked worktree bb did not make"
expect pass 0 "$tmp/plain" "does nothing outside git"
NPM_FAIL=1 expect deny 1 "$trees/tree/apps" "denies the command with npm's reason when the install fails"
mkdir -p "$trees/tree/node_modules/half-built"
expect pass 1 "$trees/tree/apps" "installs over a half-built node_modules, from a folder inside bb's worktree"
[ -f "$trees/tree/node_modules/.package-lock.json" ] || { echo "FAIL  the install wrote the worktree's node_modules"; failed=1; }
expect pass 0 "$trees/tree" "does nothing once the install is finished"
rm -rf "$trees/tree/node_modules"
NPM_SLEEP=2 decide "$trees/tree" > "$tmp/first" & first=$!
sleep 0.5
NPM_SLEEP=2 expect pass 1 "$trees/tree/apps" "a second call during the install waits for it and installs nothing more"
wait "$first"
[ "$(cat "$tmp/first")" = pass ] || { echo "FAIL  the first of two calls at once passes"; failed=1; }
exit "$failed"
