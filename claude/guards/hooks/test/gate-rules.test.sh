#!/usr/bin/env bash
# gate-rules.sh in a bb session refuses a Jira, Confluence, Slack or Notion connector write, since only the
# user's Go press posts in their name and a Go runs a shell command. Its reads pass, and outside bb a write passes.
# It also refuses the Bash and run_query forms that cost sessions time, each case forced once.
# Run: claude/guards/hooks/test/gate-rules.test.sh
set -uo pipefail

hook="$(cd "$(dirname "$0")/.." && pwd)/gate-rules.sh"
export BB_THREAD_ID=thr_test
# A home of its own, with a policy of neutral names: the laptop's policy must not decide a test.
export HOME=$(mktemp -d)
trap 'rm -rf "$HOME"' EXIT
mkdir -p "$HOME/.claude"
cat > "$HOME/.claude/bb-policy.json" <<'EOF'
{"workAccounts": [{"org": "example-org", "login": "work-login", "folder": "~/code/work", "guide": "the work guide"}],
 "teamFolders": [{"folder": "~/code/work/"}]}
EOF

decision() {
    local out
    out=$(jq -n --arg t "$1" '{tool_name: $t, tool_input: {body: "Blocked on the key."}}' | "$hook")
    if [[ -z "$out" ]]; then echo pass; else jq -r '.hookSpecificOutput.permissionDecision' <<<"$out"; fi
}
failed=0
expect() { # expect <decision> <tool>
    local got
    got=$(decision "$2")
    if [[ "$got" == "$1" ]]; then echo "ok    $1  $2"; else echo "FAIL  want $1, got $got  $2"; failed=1; fi
}

for t in mcp__claude_ai_Atlassian__addCommentToJiraIssue mcp__claude_ai_Atlassian__transitionJiraIssue mcp__claude_ai_Atlassian__createJiraIssue \
    mcp__claude_ai_Atlassian__updateConfluencePage mcp__claude_ai_Slack__slack_send_message mcp__claude_ai_Slack__slack_add_reaction \
    mcp__claude_ai_Notion__notion-create-comment mcp__claude_ai_Notion__notion-move-pages; do
    expect deny "$t"
done
for t in mcp__claude_ai_Atlassian__getJiraIssue mcp__claude_ai_Atlassian__searchJiraIssuesUsingJql mcp__claude_ai_Atlassian__atlassianUserInfo \
    mcp__claude_ai_Atlassian__lookupJiraAccountId mcp__claude_ai_Slack__slack_read_channel mcp__claude_ai_Slack__slack_search_public \
    mcp__claude_ai_Notion__notion-search mcp__claude_ai_Notion__notion-fetch; do
    expect pass "$t"
done

# A refused Slack write names the plugin's own way to send: a draft the user sends with two presses.
reason=$(jq -n '{tool_name: "mcp__claude_ai_Slack__slack_send_message", tool_input: {text: "hi"}}' | "$hook" | jq -r '.hookSpecificOutput.permissionDecisionReason')
if [[ "$reason" == *visor_propose_message* ]]; then echo "ok    names visor_propose_message"; else echo "FAIL  the Slack deny names no visor_propose_message: $reason"; failed=1; fi

# A script under src/commands/scripts/ run with --apply and no stdin is refused with the word its source
# asks for, and with a terminal when the source refuses a pipe.
repo=$(mktemp -d) && mkdir -p "$repo/src/commands/scripts"
printf '%s\n' 'if (opts.apply && !process.stdin.isTTY) throw new Error("needs a terminal");' \
    "question(rl, 'Type \"export\" to proceed (anything else aborts): ');" > "$repo/src/commands/scripts/entry.ts"
printf '%s\n' 'if (!process.stdin.isTTY) offerMap = {};' "question(rl, 'Type \"apply\" to proceed: ');" > "$repo/src/commands/scripts/plain.ts"
mkdir -p "$repo/src/commands/scripts/lib"
printf '%s\n' "const CONFIRM_WORD = 'rollback';" "question(rl, \`Type \"\${CONFIRM_WORD}\" to proceed: \`);" > "$repo/src/commands/scripts/lib/runner.ts"
printf '%s\n' "import { run } from './lib/runner';" > "$repo/src/commands/scripts/seed.ts"
reason_of() {
    local out
    out=$(jq -n --arg c "$1" '{tool_name: "Bash", tool_input: {command: $c}, cwd: "/tmp"}' | "$hook")
    if [[ -z "$out" ]]; then echo pass; else jq -r '.hookSpecificOutput.permissionDecisionReason' <<<"$out"; fi
}
reason=$(reason_of "cd $repo && npx ts-node src/commands/scripts/entry.ts --apply")
if [[ "$reason" == *'"export"'*terminal* ]]; then echo "ok    names export and a terminal"; else echo "FAIL  entry.ts --apply: $reason"; failed=1; fi
reason=$(reason_of "cd $repo && npx ts-node src/commands/scripts/plain.ts --apply")
if [[ "$reason" == *'"apply"'* && "$reason" != *terminal* ]]; then echo "ok    names apply and a pipe"; else echo "FAIL  plain.ts --apply: $reason"; failed=1; fi
reason=$(reason_of "cd $repo && npx ts-node src/commands/scripts/seed.ts --rollback --apply")
if [[ "$reason" == *'"rollback"'* ]]; then echo "ok    names a word set in an imported lib"; else echo "FAIL  seed.ts --apply: $reason"; failed=1; fi
reason=$(reason_of "cd $repo && printf 'apply\\n' | npx ts-node src/commands/scripts/plain.ts --apply")
if [[ "$reason" == pass ]]; then echo "ok    pass  a piped word"; else echo "FAIL  piped plain.ts: $reason"; failed=1; fi
rm -rf "$repo"

# The work-login and team-folder rules: each case forced once, with the folder in the hook's cwd.
in_folder() { # in_folder <cwd> <command> prints the decision
    local out
    out=$(jq -n --arg d "$1" --arg c "$2" '{tool_name: "Bash", tool_input: {command: $c}, cwd: $d}' | "$hook")
    if [[ -z "$out" ]]; then echo pass; else jq -r '.hookSpecificOutput.permissionDecision' <<<"$out"; fi
}
expect_in() { # expect_in <decision> <cwd> <command>
    local got
    got=$(in_folder "$2" "$3")
    if [[ "$got" == "$1" ]]; then echo "ok    $1  in $2: $3"; else echo "FAIL  want $1, got $got  in $2: $3"; failed=1; fi
}
# A command after a shell keyword is held as one at the start of a line, and its words as text pass.
for c in 'pkill node' 'for p in a b; do pkill $p; done' 'if true; then sudo ls; fi' '{ killall node; }' 'while ! pkill node; do sleep 1; done' \
    $'for p in a\ndo\n  X=1 pkill $p\ndone' 'if false; then :; else sudo ls; fi'; do
    expect_in deny /tmp "$c"
done
for c in 'echo do pkill node' 'git commit -m "if x; then sudo ls; fi"' 'for p in a b; do echo $p; done' 'if true; then sudo -n ls; fi'; do
    expect_in pass /tmp "$c"
done
pro="$HOME/code/work/app"
# A gh write on a work repo needs the work login's token: by folder, or by the org in the command.
expect_in deny "$pro" "gh pr comment 12 --body-file /tmp/none.md"
expect_in deny /tmp "gh issue close 3 -R example-org/app"
expect_in deny "$pro" "gh api repos/example-org/app/pulls/1/comments -f body=x"
expect_in deny "$pro" "gh api graphql -f query='mutation { resolveReviewThread(input: {}) { clientMutationId } }'"
expect_in pass "$pro" "GH_TOKEN=\$(gh auth token --user work-login) gh pr comment 12 --body-file /tmp/none.md"
expect_in pass "$pro" "gh api -X GET repos/example-org/app/pulls -f state=open"
expect_in pass "$pro" "gh api graphql -f query='query { viewer { login } }'"
expect_in pass "$pro" "gh pr view 12"
expect_in pass /tmp "gh issue close 3 -R someone/app"
# A work clone names the work login in its URL.
expect_in deny /tmp "git clone git@github.com:example-org/app.git"
expect_in deny /tmp "git clone 'https://github.com/example-org/app.git'"
expect_in deny /tmp "gh repo clone example-org/app"
expect_in pass /tmp "git clone https://work-login@github.com/example-org/app.git"
expect_in pass /tmp "git clone git@github.com:someone/app.git"
# A team folder's branch stays linear, by the session's folder, a cd or git -C.
expect_in deny "$pro" "git merge feature"
expect_in deny /tmp "cd $pro && git merge feature"
expect_in deny /tmp "git -C $pro rebase --rebase-merges origin/main"
expect_in pass "$pro" "git merge --ff-only feature"
expect_in pass "$pro" "git merge --abort"
expect_in pass "$pro" "git rebase origin/main"
expect_in pass /tmp "git merge feature"
# A team folder's stash is shared: a pop or apply names its ref.
expect_in deny "$pro" "git stash pop"
expect_in deny /tmp "git -C $pro stash apply"
expect_in pass "$pro" "git stash pop 'stash@{2}'"
expect_in pass /tmp "git stash pop"
# In a team folder, jest, tsc and eslint run through the npm scripts.
expect_in deny "$pro" "npx jest src/a.spec.ts"
expect_in deny /tmp "cd $pro && npx tsc --noEmit"
expect_in deny "$pro" "npx --yes eslint src"
expect_in pass "$pro" "npx prettier --write src/a.ts"
expect_in pass /tmp "npx tsc --noEmit"

# The reason names the org's login and the policy's guide.
reason=$(jq -n '{tool_name: "Bash", tool_input: {command: "gh issue close 3 -R example-org/app"}, cwd: "/tmp"}' | "$hook" | jq -r '.hookSpecificOutput.permissionDecisionReason')
if [[ "$reason" == *'--user work-login'*'(the work guide)'* ]]; then echo "ok    names the login and the guide"; else echo "FAIL  gh write reason: $reason"; failed=1; fi
# With no policy file those rules check nothing; a file that cannot be read refuses every call.
mv "$HOME/.claude/bb-policy.json" "$HOME/.claude/policy.saved"
expect_in pass "$pro" "gh issue close 3 -R example-org/app"
expect_in pass "$pro" "git stash pop"
for bad in 'not json' '[1]' '{"workAccounts": {"org": "example-org"}}' '{"workAccounts": [{"org": "example-org"}]}' '{"teamFolders": ["~/code/work"]}'; do
    printf '%s' "$bad" > "$HOME/.claude/bb-policy.json"
    expect_in deny /tmp "ls"
done
# A policy link that points at nothing (its folder moved) cannot be read either: it refuses, never checks nothing.
ln -sfn "$HOME/.claude/gone.json" "$HOME/.claude/bb-policy.json"
expect_in deny /tmp "ls"
rm "$HOME/.claude/bb-policy.json"
# A core that links a private layer holding a policy, with no policy file in place, lost its rules: it refuses.
mkdir -p "$HOME/core/claude/guards" "$HOME/layer" && echo '{}' > "$HOME/layer/policy.json" && ln -s "$HOME/layer" "$HOME/core/layer"
CLAUDE_PLUGIN_ROOT="$HOME/core/claude/guards" expect_in deny /tmp "ls"
# The reason names what puts the file back: the person links it, as bin/install never does.
reason=$(jq -n '{tool_name: "Bash", tool_input: {command: "ls"}, cwd: "/tmp"}' | CLAUDE_PLUGIN_ROOT="$HOME/core/claude/guards" "$hook" | jq -r '.hookSpecificOutput.permissionDecisionReason')
if [[ "$reason" == *'ln -s <layer>/policy.json ~/.claude/bb-policy.json'* && "$reason" != *'bin/install --apply'* ]]; then echo "ok    names the link to make"; else echo "FAIL  missing policy reason: $reason"; failed=1; fi
rm "$HOME/layer/policy.json"
CLAUDE_PLUGIN_ROOT="$HOME/core/claude/guards" expect_in pass /tmp "ls"
mv "$HOME/.claude/policy.saved" "$HOME/.claude/bb-policy.json"

# Outside bb the connector write goes on, as the user asked for it in the chat.
unset BB_THREAD_ID
expect pass mcp__claude_ai_Atlassian__addCommentToJiraIssue

exit $failed
