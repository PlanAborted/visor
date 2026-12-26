#!/usr/bin/env bash
# gate-real-systems.sh refuses what waits for the user's yes (a real system, a write by hand to the visor
# plugin), refuses a press of the user's button in the visor plugin outright, and passes a local or
# read-only command. It never allows: the user's Go press runs the command in a bb terminal.
# Its cases run side by side: expect, says and classed only queue a case. So wrap every change of what the cases share (a
# file under $stub or $HOME) in change, and call settle before a read of a file the hook writes and before the end.
# Run: claude/guards/hooks/test/gate-real-systems.test.sh
set -uo pipefail

hook="$(cd "$(dirname "$0")/.." && pwd)/gate-real-systems.sh"
export BB_THREAD_ID=thr_test
# A stand-in bb, which fails once down exists: bb visor own-card names own1 and own2 as the own cards of thr_test, and
# bb visor show records its pull requests: o/r#7 open on branch feat, o/r#8 merged from branch old, o/r#9 open, and its Go
# terminals: term_go still runs, term_done ended with exit 0, term_gone closed. bb terminal show names each terminal's
# thread: term_other and term_x are plain terminals of thr_other and thr_x, which have no task (nor has the chief's,
# thr_chief), term_gone has exited, and
# term_junk's thread prints a record that is no JSON.
stub=$(mktemp -d); trap 'rm -rf "$stub"' EXIT
cat > "$stub/bb" <<EOF
#!/bin/sh
[ -e $stub/down ] && exit 1
case "\$*" in
    "visor own-card thr_test") echo own1; echo own2 ;;
    # thr_old is a task of a laptop whose bb still serves the plugin under its old id: only bb work answers for it. name-check: stored text
    "work own-card thr_old") echo old1 ;; # name-check: stored text
    "visor show thr_test") echo '{"opened": [{"url": "https://github.com/o/r/pull/7", "state": "open"},
        {"url": "https://github.com/o/r/pull/8", "state": "merged"}, {"url": "https://github.com/o/r/pull/9", "state": "open"}],
        "decisions": [{"terminal": null, "goEnd": null}, {"terminal": "term_go", "goEnd": null},
        {"terminal": "term_done", "goEnd": 0}, {"terminal": "term_gone", "goEnd": "closed"}]}' ;;
    "visor show thr_other"|"visor show thr_x"|"visor show thr_chief") echo null ;;
    "visor show thr_junk") echo 'not json' ;;
    "terminal show term_go --json"|"terminal show term_done --json") echo '{"status": "running", "threadId": "thr_test"}' ;;
    "terminal show term_gone --json") echo '{"status": "exited", "threadId": "thr_test"}' ;;
    "terminal show term_other --json") echo '{"status": "running", "threadId": "thr_other"}' ;;
    "terminal show term_x --json") echo '{"status": "running", "threadId": "thr_x"}' ;;
    "terminal show term_junk --json") echo '{"status": "running", "threadId": "thr_junk"}' ;;
    *) exit 1 ;;
esac
EOF
# A stand-in gh api: the head (repo and branch) of each pull request and run. Run 1 is on the head of o/r#7, 2 on main,
# 3 on another pull request's branch, 4 on a fork's branch named feat, 5 on the merged o/r#8, 6 cannot be read, and 7 is on
# the branch of o/r#9, which cannot be read.
cat > "$stub/gh" <<'EOF'
#!/bin/sh
[ "$1" = api ] || exit 1
case "$2" in
    repos/o/r/pulls/7|repos/o/r/actions/runs/1) printf 'o/r\tfeat\n' ;;
    repos/o/r/pulls/8|repos/o/r/actions/runs/5) printf 'o/r\told\n' ;;
    repos/o/r/actions/runs/2) printf 'o/r\tmain\n' ;;
    repos/o/r/actions/runs/3) printf 'o/r\tsomeone-else\n' ;;
    repos/o/r/actions/runs/4) printf 'fork/r\tfeat\n' ;;
    repos/o/r/actions/runs/7) printf 'o/r\tninth\n' ;;
    *) echo 'HTTP 404: Not Found' >&2; exit 1 ;;
esac
EOF
# A stand-in 1Password: the app runs unless op-closed exists, and the CLI reaches it unless op-unreachable exists.
printf '#!/bin/sh\n[ "$*" = "-x 1Password" ] && ! [ -e %s/op-closed ]\n' "$stub" > "$stub/pgrep"
printf '#!/bin/sh\n[ "$*" = "account list" ] && ! [ -e %s/op-unreachable ]\n' "$stub" > "$stub/op"
chmod +x "$stub/bb" "$stub/gh" "$stub/pgrep" "$stub/op"
export PATH="$stub:$PATH"
# A home of its own: the SSO check reads ~/.aws, and the laptop's logins must not decide a test.
export HOME="$stub/home"
mkdir -p "$HOME/.aws/sso/cache" "$HOME/.claude"
# A policy of neutral names: acme-dev and acme-dev-admin are the dev account, and acme-org/acme deploys on main.
cat > "$HOME/.claude/bb-policy.json" <<'EOF'
{"awsDevProfiles": ["acme-dev", "acme-dev-admin"],
 "accountSetupScripts": ["03-root-access.sh", "05-permission-sets.sh", "06-guardrails-scp.sh", "07-trail-and-budgets.sh",
                         "github-deploy-role.sh", "cdk-bootstrap.sh"],
 "deployWorkflows": [{"repo": "acme-org/acme", "workflows": ["deploy-dev.yml", "deploy-prod.yml"]}]}
EOF
unset AWS_PROFILE AWS_CONFIG_FILE

decision() {
    local out
    out=$(jq -n --arg c "$1" --arg d "${GATE_TEST_CWD:-}" '{tool_name: "Bash", tool_input: {command: $c}, cwd: $d}' | "$hook")
    if [[ -z "$out" ]]; then echo pass; else jq -r '.hookSpecificOutput.permissionDecision' <<<"$out"; fi
}
reason() {
    jq -n --arg c "$1" --arg d "${GATE_TEST_CWD:-}" '{tool_name: "Bash", tool_input: {command: $c}, cwd: $d}' | "$hook" | jq -r '.hookSpecificOutput.permissionDecisionReason'
}
failed=0
AT_ONCE=6 # the cases that run at once: they keep about 5 of the Mac's 12 cores busy (2026-12-25)
running=()
queue() { # queue <case...>: runs the case beside the others, its output kept in a file
    "$@" > "$stub/case.${#running[@]}" 2>&1 &
    running+=($!)
    [[ ${#running[@]} -lt $AT_ONCE ]] || settle
}
settle() { # waits for each queued case, and prints them in the order they were queued
    local i
    for ((i = 0; i < ${#running[@]}; i++)); do
        wait "${running[i]}" || failed=1
        cat "$stub/case.$i"
    done
    running=()
}
change() { # change <command...>: runs the command once no case runs
    settle
    "$@"
}
expect() { queue decides "$@"; } # expect <decision> <command>
says() { queue gives_reason "$@"; } # says <pattern> <command>: the refusal's reason matches
decides() {
    local got
    got=$(decision "$2")
    if [[ "$got" == "$1" ]]; then echo "ok    $1  $2"; else echo "FAIL  want $1, got $got  $2"; return 1; fi
}
gives_reason() {
    if reason "$2" | grep -qE "$1"; then echo "ok    says /$1/  $2"; else echo "FAIL  reason lacks /$1/  $2"; return 1; fi
}

# A real-system command is refused, behind any wrapper.
for c in 'aws s3 rm s3://bucket/key' 'aws --profile prod route53 delete-hosted-zone --id Z1' \
    'npx varlock run -- npx ts-node src/commands/scripts/Fix.ts' 'op item delete abc' 'op run -- node x.js' \
    'pnpm run deploy:prod' 'npx cdk deploy' 'APP_ENV=production pnpm migrate' 'cd app && pnpm db:seed --env staging' \
    "sh -c 'aws s3 rm s3://b/k'" "bash -lc 'aws s3 rm s3://b/k'" 'bb terminal run --thread thr_x -- aws s3 rm s3://b/k' \
    "bb terminal create --thread thr_x --command 'aws s3 rm s3://b/k'" 'x=$(aws ec2 terminate-instances --instance-ids i-1)' \
    'sudo -u deploy aws s3 rm s3://b/k' 'nice -n 10 aws s3 rm s3://b/k' 'timeout 30 aws s3 rm s3://b/k' \
    'env -u AWS_PROFILE aws s3 rm s3://b/k' "printf 'aws s3 rm s3://b/k\n' | bb terminal send term_x --stdin --enter"; do
    expect deny "$c"
done
# A local or read-only command passes.
for c in 'aws --version' 'aws s3 rm s3://bucket/key --help' 'aws logs filter-log-events --region eu-west-1' \
    'aws sts get-caller-identity --profile prod' 'aws configure list-profiles' 'op read op://vault/item/field' \
    'op item get abc --vault x' 'varlock load' 'pnpm migrate' 'pnpm db:seed' 'grep -rn deploy .' \
    'git commit -m "aws s3 rm on prod, then deploy"' "cat <<'EOF'
aws s3 rm s3://b/k
EOF" 'npm test' 'command -v aws varlock pnpm' 'bb terminal wait term_x --from-start --timeout 30m --json' \
    'bb terminal send term_x --text apply --enter'; do
    expect pass "$c"
done
# A held command is held wherever the shell can run it. W stands for the command.
held='aws s3 rm s3://b/k --profile acme-prod'
for c in 'for i in 1 2; do W; done' 'while read -r k; do W; done < keys' 'until W; do :; done' 'if true; then W; fi' \
    'if W; then :; fi' 'if false; then :; elif W; then :; fi' 'if false; then :; else W; fi' \
    $'for i in 1\ndo\nif true\nthen\n\tW\nfi\ndone' 'for ((i = 0; i < 2; i++)); do W; done' 'select x in a; do W; done' \
    'case a in a) W;; esac' 'case a in (a) if true; then W; fi;; esac' '{ W; }' '{W;}' 'f() {W}; f' 'for i in 1; do {W;}; done' '( W )' '! W' '! { ! W; }' 'f() { W; }; f' \
    'function f { W; }; f' 'f() { for x do W; done; }' 'coproc W' 'coproc NAME { W; }' 'time -p W' 'time { W; }' \
    'x=$(W)' 'x=`W`' 'echo "$(W)"' 'echo "`W`"' 'echo "x $(for i in 1; do W; done) y"' 'echo "$(case a in a) W;; esac)"' \
    'echo "${x:-$(W)}"' 'echo ${x:-$(W)}' 'cat <(W)' 'echo x > >(W)' 'echo $(date) && W' \
    "sh -c 'for i in 1; do W; done'" "bash -c \$'for i in 1; do\\nW\\ndone'" "eval 'if true; then W; fi'" "trap 'W' EXIT" \
    "sudo sh -c 'if true; then W; fi'" 'bb terminal run --thread thr_x -- sh -c "for i in 1; do W; done"' \
    "bb terminal create --thread thr_x --command 'for i in 1; do W; done'" 'echo x | xargs W' \
    $'true && \\\n  W' $'aws s3 \\\n  rm s3://b/k' '>/dev/null W' '> log 2>&1 W' '< keys W' 'X=1 2>/dev/null W' 'env 2>/dev/null W' '{fd}>log W' 'x+=1 W' 'a[1]=1 W' \
    $'cat <<EOF | W\nbody\nEOF' $'cat <<\'EOF\' && W\nbody\nEOF' $'cat <<EOF\n$(W)\nEOF' $'cat <<EOF\n`W`\nEOF' \
    $'cat <<A <<\'B\'\n$(W)\nA\nbody\nB' $'cat <<EOF\nEOF\nW\ncat <<EOF\nx\nEOF' $'# don\'t\nW # can\'t' \
    'noglob W' 'builtin eval "W"' 'repeat 3 W' 'repeat 3 { W }' 'if [[ a ]] { W }' 'if [[ a && b ]] W' \
    'if [[ a ]] { echo x } else { W }' '{ echo a } always { W }' 'for i (a b) W' \
    'aws --profile $(echo acme-dev) s3 rm s3://b/k' 'for p in a b; do aws s3 rm s3://b/k --profile $p; done' \
    'for i in 1 2; do gh pr merge $i -R a/b; done' 'while true; do trelly cards archive x; done'; do
    expect deny "${c//W/$held}"
done
# A read passes in the same places, and the words of a held command pass where they are text.
for c in 'for r in a b; do aws s3 ls --profile acme-prod; done' 'if aws s3 ls --profile acme-prod; then echo ok; fi' \
    'x=$(gh pr view 1) && echo "$x"' 'while ! gh pr checks 1; do sleep 5; done' '{ gh pr list; } > out 2>&1' \
    'until ! pgrep -f deploy-prod.sh; do sleep 5; done' $'aws s3 \\\n  ls --profile acme-prod' 'echo do W' 'echo then if else' \
    'grep -rn "do W" .' "grep -E 'then (aws|gh) pr merge' x" 'git commit -m "if x; then W; fi"' \
    "git commit -m 'stop \$(W) and \`gh pr merge 1\`'" $'cat <<\'EOF\'\nfor i in 1; do W; done\n$(W)\nEOF' \
    $'cat <<EOF\nif true; then W; fi\nEOF' $'cat <<EOF\n\\$(W)\nEOF' $'git commit -m "$(cat <<\'EOF\'\ndo W; `W`\nEOF\n)"' \
    "grep -n '{' infra/seed-prod.json" 'grep -n "]]" infra/seed-prod.json' "awk '{ print \"aws s3 rm\" }' x" $'# W\nls' \
    "find . -name '*.sh' -exec grep -n deploy {} \\;" 'if true; then echo migrate prod; fi' 'echo "$((1 + 2))" $((3 << 1))'; do
    expect pass "${c//W/$held}"
done
# A command this hook cannot read fails closed.
expect deny 'echo "$(aws s3 ls'
# A script writes only with --apply: one that names a real environment waits for the Go, its dry run and dev pass.
for c in 'infra/accounts/deploy-prod.sh --apply' 'infra/accounts/app-keys.sh prod --apply' 'bash infra/accounts/deploy-prod.sh --no-rollback --apply' \
    'cd infra && ./accounts/deploy-prod.sh --apply' 'TARGET=prod infra/accounts/03-root-access.sh --apply' \
    'bb terminal run --thread thr_x -- infra/accounts/app-keys.sh prod --apply'; do
    expect deny "$c"
done
for c in 'infra/accounts/deploy-prod.sh' 'infra/accounts/app-keys.sh prod' 'infra/accounts/app-keys.sh dev --apply' \
    'infra/accounts/deploy-dev.sh --apply' '~/.config/update.sh --apply' 'git commit -m "deploy-prod.sh --apply"'; do
    expect pass "$c"
done
# The policy's dev account is the user's standing yes: a deploy, a redeploy, a migrate or seed task passes.
for c in 'aws ecs update-service --profile acme-dev --cluster c --service s --force-new-deployment' \
    "aws ecs run-task --profile acme-dev-admin --cluster c --task-definition boot --overrides '{\"containerOverrides\": []}'" \
    'aws --profile=acme-dev ssm send-command --document-name AWS-RunShellScript' \
    'pnpm exec cdk deploy --profile acme-dev -c account=1 --require-approval never' 'npx cdk deploy --all --profile acme-dev' \
    'pnpm --filter @acme/infra cdk deploy --profile acme-dev'; do
    expect pass "$c"
done
# Anything else on AWS keeps its Go: another account, no profile, AWS_PROFILE alone, and on dev a delete,
# IAM, sign-in, Organizations or billing.
for c in 'aws ecs update-service --profile acme-prod-admin --cluster c --service s --force-new-deployment' \
    'aws ecs run-task --profile acme-org-admin --cluster c --task-definition t' 'aws ecs run-task --cluster c --task-definition t' \
    'AWS_PROFILE=acme-dev aws ecs run-task --cluster c --task-definition t' \
    'aws ecs run-task --profile acme-dev --profile acme-prod --cluster c --task-definition t' \
    'npx cdk deploy --profile acme-prod' 'AWS_PROFILE=acme-dev npx cdk deploy' \
    'aws s3 rm s3://b/k --profile acme-dev' 'aws s3 rb s3://b --profile acme-dev' \
    'aws s3 sync . s3://b --delete --profile acme-dev' 'aws rds delete-db-instance --profile acme-dev --db-instance-identifier d' \
    'aws kms schedule-key-deletion --profile acme-dev --key-id k' 'aws logs delete-log-group --profile acme-dev --log-group-name g' \
    'aws ec2 terminate-instances --profile acme-dev --instance-ids i-1' 'aws iam create-role --profile acme-dev-admin --role-name r' \
    'aws sso-admin create-permission-set --profile acme-dev-admin' 'aws organizations attach-policy --profile acme-dev-admin' \
    'aws budgets create-budget --profile acme-dev-admin' 'aws sts assume-role --profile acme-dev --role-arn r --role-session-name s' \
    'aws savingsplans create-savings-plan --profile acme-dev-admin' 'aws ec2 purchase-reserved-instances-offering --profile acme-dev-admin' \
    'aws iam-rolesanywhere create-profile --profile acme-dev-admin' 'aws ram create-resource-share --profile acme-dev-admin' \
    'AWS_CONFIG_FILE=/tmp/c aws ecs run-task --profile acme-dev' 'aws ecs run-task --profile acme-dev-prod' \
    'aws rds modify-db-instance --no-deletion-protection --profile acme-dev' 'aws logs put-retention-policy --profile acme-dev' \
    'pnpm --filter @acme/infra cdk deploy --profile acme-prod' 'npx cdk destroy --profile acme-dev --force'; do
    expect deny "$c"
done
says 'Call visor_go with command set to this exact command' 'aws s3 rm s3://bucket/key'
says "press runs it in this thread's bb terminal" 'aws s3 rm s3://bucket/key'

# A write in the name of the user (a ticket, a pull request, a card) waits for the Go: its reads pass.
for c in 'acli jira workitem comment create --key SHOP-1 --body-file "$GO_TEXT"' 'acli jira workitem transition --key SHOP-1 --status Blocked' \
    'acli jira workitem create --project SHOP --summary x' 'acli jira workitem edit --key SHOP-1 --summary y' 'acli jira workitem link create --out SHOP-1 --in SHOP-2' \
    'acli jira sprint update --id 4' 'acli confluence page create --space X' \
    'gh pr create --title x --body-file b.md' 'gh pr comment 12 --body hi' 'gh pr merge 12 --squash' 'gh pr review 12 --approve' \
    'gh issue comment 3 --body x' 'gh api repos/o/r/issues/1/comments -f body=x' 'gh api -X PATCH repos/o/r/pulls/1' \
    "gh api graphql -f query='mutation { addComment(input: {}) { clientMutationId } }'" 'GH_TOKEN=$(gh auth token --user work-login) gh pr edit 4 --title x' \
    'trelly cards create --list L --name x' 'trelly --json cards update abc --params "name=[P-1] x"' 'trelly cards comment abc hello' \
    'trelly cards add-label abc red' 'trelly api -X POST --path /cards' 'trelly api --path /cards/x' \
    'trelly cards move abc --list L' 'trelly cards archive abc' 'trelly cards delete abc' 'trelly cards delete-comment abc c1' \
    'trelly cards edit-comment abc c1 --text x' 'trelly cards add-attachment abc --url u' 'trelly cards delete-attachment abc a1' \
    'trelly cards remove-member abc m1' 'trelly boards create --name x' 'trelly boards archive b1' 'trelly lists archive l1' \
    'trelly checklists add-item c1 --name x' 'trelly labels delete l1' 'trelly custom-fields set-item f1 --card abc' \
    'trelly webhooks create --callback u' 'trelly -p work cards create --list L' \
    'trelly boards update b1 --name x' 'trelly boards delete b1' 'trelly lists create --board b1 --name x' 'trelly lists update l1 --name x' \
    'trelly cards add-member abc m1' 'trelly cards remove-label abc red' 'trelly checklists create --card abc --name x' \
    'trelly checklists update c1 --name x' 'trelly checklists delete c1' 'trelly checklists update-item c1 i1 --state complete' \
    'trelly checklists delete-item c1 i1' 'trelly labels create --board b1 --name x' 'trelly labels update l1 --name x' \
    'trelly custom-fields create --board b1 --name x' 'trelly custom-fields update f1 --name x' 'trelly custom-fields delete f1' \
    'trelly webhooks delete w1' 'trelly --fresh cards update abc --name x' 'trelly --pretty --json boards archive b1' 'aws sso delete-account-assignment --instance-arn x' \
    'trelly cards update abc --params "desc=x"' 'trelly api -X DELETE --path /cards/abc' \
    "sh -c 'gh pr comment 1 --body x'" 'bb terminal run --thread thr_x -- acli jira workitem transition --key A-1 --status Done'; do
    expect deny "$c"
done
for c in 'acli jira workitem view SHOP-1' 'acli jira workitem search --jql "project = SHOP"' 'acli jira workitem comment list --key SHOP-1' \
    'acli jira workitem list-watchers --key SHOP-1' 'acli jira sprint view --id 4' 'acli jira auth status' 'acli auth login' 'acli --help' \
    'gh pr view 12' 'gh pr list' 'gh pr checks 12' 'gh pr diff 12' 'gh run view 9 --log-failed' 'gh issue list' 'gh auth status' \
    'gh api repos/o/r/pulls/1' 'gh api -X GET search/issues -f q=x' "gh api graphql -f query='{ viewer { login } }'" 'gh pr create --help' \
    'trelly cards get abc' 'trelly boards list' 'trelly search x' 'trelly me' 'trelly api -X GET --path /boards/x' \
    'trelly --json cards comments pKUVNhqg' 'trelly --json cards attachments pKUVNhqg' 'trelly cards actions abc' \
    'trelly cards members abc' 'trelly cards labels abc' 'trelly cards custom-fields abc' 'trelly cards list --list L' \
    'trelly lists cards l1' 'trelly lists get l1' 'trelly boards lists b1' 'trelly boards cards b1' 'trelly boards labels b1' \
    'trelly boards members b1' 'trelly boards actions b1' 'trelly boards custom-fields b1' 'trelly checklists get c1' \
    'trelly labels get l1' 'trelly custom-fields get f1' 'trelly webhooks list' 'trelly members me' 'trelly orgs get o1' \
    'trelly orgs boards o1' 'trelly actions get a1' 'trelly -p work cards comments abc' 'trelly auth login' \
    'trelly auth list' 'trelly auth use work' 'trelly auth setup' 'trelly auth url' 'trelly auth logout' 'trelly boards get b1' \
    'trelly webhooks get w1' 'trelly --fresh cards comments abc' 'trelly --pretty --json boards list' \
    'aws sso login' 'aws sso login --profile acme-prod' 'aws sso logout' \
    "bb terminal create --thread thr_x --command 'aws sso login --profile p'"; do
    expect pass "$c"
done
says 'yes: gh pr comment\.' 'gh pr comment 12 --body hi'
# gh and trelly fail closed: a command not named as a read waits, a joined -X included.
for c in 'gh api -XDELETE repos/o/r/git/refs/heads/x' 'gh pr update-branch 12' 'gh project item-add 1 --owner o' 'gh repo sync o/r' \
    'gh repo deploy-key add k.pub' 'trelly cards frobnicate abc' 'trelly api -XPOST --path /cards' \
    'gh api graphql -F query=@mut.graphql' 'acli jira workitem create -s "list the bays" -p P -t Task' 'gh pr comment checkout -b hi'; do
    expect deny "$c"
done
for c in 'gh repo deploy-key list' 'gh release view v1' 'gh search prs --author me'; do
    expect pass "$c"
done
# The policy's two deploy workflows on main are the user's standing yes: by -R, by GH_REPO, or in a checkout whose every
# remote is acme-org/acme. Another workflow, repo, ref or option, a checkout with another remote, or a write
# chained after it keeps its Go.
cs=$(mktemp -d "$stub/cs.XXXX") && git -C "$cs" init -q && git -C "$cs" remote add origin https://someone@github.com/acme-org/acme.git
other=$(mktemp -d "$stub/other.XXXX") && git -C "$other" init -q && git -C "$other" remote add origin https://github.com/acme-org/acme.git \
    && git -C "$other" remote add fork https://github.com/someone/acme.git
for c in 'gh workflow run deploy-dev.yml --ref main -R acme-org/acme' 'gh workflow run deploy-prod.yml --ref main -R acme-org/acme' \
    'gh workflow run deploy-prod.yml --repo=acme-org/acme' 'GH_REPO=acme-org/acme gh workflow run deploy-dev.yml -r main' \
    'gh run watch 12 -R acme-org/acme' 'gh run view 12 --exit-status -R acme-org/acme'; do
    expect pass "$c"
done
for c in 'gh workflow run deploy-dev.yml' 'gh workflow run deploy-prod.yml --ref=main'; do
    GATE_TEST_CWD="$cs" expect pass "$c"
done
for c in 'gh workflow run deploy-dev.yml' 'gh workflow run deploy-prod.yml --ref main'; do
    GATE_TEST_CWD="$other" expect deny "$c"
    GATE_TEST_CWD="$stub" expect deny "$c"
done
GATE_TEST_CWD="$cs" expect deny 'GH_REPO=someone/acme gh workflow run deploy-dev.yml'
GATE_TEST_CWD="$cs" expect deny 'export GH_REPO=someone/x && gh workflow run deploy-dev.yml'
GATE_TEST_CWD="$cs" expect deny "pushd $stub && gh workflow run deploy-dev.yml"
for c in 'gh workflow run ci.yml --ref main -R acme-org/acme' 'gh workflow run deploy-dev.yml --ref main -R acme-org/other' \
    'gh workflow run deploy-dev.yml --ref main -R acme-org/acme-legacy' 'gh workflow run deploy-prod.yml --ref feature -R acme-org/acme' \
    'gh workflow run deploy-prod.yml --ref main --ref x -R acme-org/acme' 'gh workflow run deploy-dev.yml -f x=1 -R acme-org/acme' \
    'gh workflow run deploy-dev.yml deploy-prod.yml -R acme-org/acme' 'gh workflow run deploy-dev.yml -R acme-org/acme -R o/r' \
    'gh workflow run deploy-dev.yml -R' 'gh workflow enable deploy-dev.yml -R acme-org/acme' 'gh workflow disable deploy-prod.yml -R acme-org/acme' \
    'gh workflow run deploy-dev.yml -R acme-org/acme && gh pr comment 1 --body x' 'gh run rerun 12 -R acme-org/acme'; do
    expect deny "$c"
done
# A rerun of the checks of an open pull request the task opened is the user's standing yes. A run on main, on another
# branch, on a fork's branch of the same name or on a merged pull request of the task, a run or task it cannot read,
# no -R, another option and every other gh run write keep their Go.
for c in 'gh run rerun 1 -R o/r --failed' 'gh run rerun 1 --repo=o/r' 'gh run rerun --failed 1 -R o/r'; do
    expect pass "$c"
done
for c in 'gh run rerun 2 -R o/r --failed' 'gh run rerun 3 -R o/r' 'gh run rerun 4 -R o/r' 'gh run rerun 5 -R o/r' \
    'gh run rerun 6 -R o/r --failed' 'gh run rerun 7 -R o/r' 'gh run rerun 1' 'gh run rerun 1 -R x/r' 'gh run rerun 1 -R o/r -R o/r' \
    'gh run rerun 1 -R o/r --job 9' 'gh run rerun 1 2 -R o/r' 'gh run rerun 1 -R' 'gh run cancel 1 -R o/r' \
    'gh run delete 1 -R o/r' 'gh run rerun 1 -R o/r && gh pr comment 7 --body x'; do
    expect deny "$c"
done
change touch "$stub/down"
expect deny 'gh run rerun 1 -R o/r --failed'
change rm "$stub/down"
# A Go terminal whose command still runs is the user's to answer or end: no session, of its thread or another (the chief),
# closes, restarts or types into it, as the share-setup session closed one that waited at gh's Y/n prompt. Once the task
# records its end, or for a terminal that is no Go, a session may. A terminal word it cannot name, and a terminal or task
# it cannot read, refuse.
for c in 'bb terminal close term_go' 'bb terminal stop term_go' 'bb terminal close --if-clean term_go' 'bb terminal close --json term_go' \
    'bb terminal restart term_go' 'bb terminal send term_go --text y --enter' 'bb terminal send --text y --enter term_go' \
    "printf 'y\n' | bb terminal send term_go --stdin" "sh -c 'bb terminal close term_go'" 'npm test && bb terminal close term_go'; do
    expect deny "$c"
done
says 'only the user answers or ends it' 'bb terminal close term_go'
for c in 'bb terminal close term_done' 'bb terminal close term_gone' 'bb terminal restart term_done' 'bb terminal close term_other' \
    'bb terminal output term_go' 'bb terminal wait term_go --timeout 30m' 'bb terminal show term_go'; do
    expect pass "$c"
done
BB_THREAD_ID=thr_chief expect deny 'bb terminal close term_go'
for c in 'T=term_go; bb terminal close $T' 'bb terminal close "$(echo term_go)"' 'echo term_go | xargs bb terminal close' \
    'bb terminal close term_nope' 'bb terminal close term_junk'; do
    expect deny "$c"
done
says 'Name its id itself' 'bb terminal close $T'
change touch "$stub/down"
expect deny 'bb terminal close term_other'
says 'cannot read whether' 'bb terminal close term_other'
change rm "$stub/down"
# The Slack token and Slack's Web API are the plugin host's alone: a session reads neither, and posts nothing as the user.
for c in 'security find-generic-password -s bb-work-slack -a user-token -w' \
    'curl -H "Authorization: Bearer x" -d channel=C1 -d text=hi https://slack.com/api/chat.postMessage' \
    "node -e 'fetch(\"https://slack.com/api/auth.test\")'" 'security find-generic-password -a user-token -w' \
    'curl https://Slack.com/api/chat.postMessage' 'curl https://slack.com:443/api/x' $'node <<\'EOF\'\nfetch("https://slack.com/api/chat.postMessage")\nEOF' \
    $'bash <<EOF\nsecurity find-generic-password -s bb-work-slack -w\nEOF'; do
    expect deny "$c"
done
# A read that names Slack runs: a grep, a commit message, a read of the plugin's code.
for c in 'git grep -n slack.com/api' 'grep -rn bb-work-slack visor' 'git commit -m "name slack.com/api in the ADR"'; do
    expect pass "$c"
done
# Text that holds a link to a Slack page runs: the scheme of a link is no network tool.
page=https://slack.com/help/articles/1
for c in $'cat > notes.md <<\'EOF\'\n# Sources\n- The help page: '"$page"$'\nEOF' $'cat >> notes.md <<EOF\n- '"$page"$'\nEOF' \
    $'mkdir -p notes && tee notes/a.md <<\'EOF\'\nHTTPS://Acme.Slack.com/help\nEOF' "echo 'Source: $page' >> notes.md" \
    "printf '%s\\n' $page > notes.md" "git add notes.md && git commit -m 'cite $page'"; do
    expect pass "$c"
done
# A call to Slack is refused by each tool, in any case, and in a heredoc that a shell or an interpreter runs.
api=https://slack.com/api/chat.postMessage
for c in "curl $api" "wget $api" "xh post $api" "http post $api" "https post $api" 'http slack.com/api/x' 'https slack.com/api/x' \
    "HTTPS post $api"; do
    expect deny "$c"
    expect deny $'bash <<\'EOF\'\n'"$c"$'\nEOF'
    expect deny $'cat <<\'EOF\' | sh\n'"$c"$'\nEOF'
done
for c in "fetch('$api')" "requests.post('$api')" "urllib.request.urlopen('$api')" "axios.post('$api')" "got('$api')"; do
    expect deny "node -e \"$c\""
    expect deny $'python3 - <<\'EOF\'\n'"$c"$'\nEOF'
done
# A tool's name is enough on its own: these hold no link, or stand in text a command only writes.
for c in 'curl slack.com/api/x' 'wget slack.com/api/x' 'xh slack.com/api/x' "node -e 'fetch(\"//slack.com/api/x\")'" \
    $'cat > a.sh <<\'EOF\'\ncurl '"$api"$'\nEOF' $'cat > a.sh <<\'EOF\'\nhttps post '"$api"$'\nEOF'; do
    expect deny "$c"
done
# A link is refused where a command may call it: apart from its tool, by a tool the hook does not list, once the text is
# written, in a substitution, and in a command the hook cannot read.
for c in "U=$api; curl \"\$U\"" $'python3 - <<\'EOF\'\nimport httpx\nhttpx.post("'"$api"$'")\nEOF' "aria2c $api" \
    $'cat > a.py <<\'EOF\'\nimport httpx\nhttpx.post("'"$api"$'")\nEOF\npython3 a.py' "echo $api | xargs open" \
    "echo \"\$(aria2c $api)\"" $'cat <<EOF\n$(aria2c '"$api"$')\nEOF' "git clone $api" "echo $api 'open"; do
    expect deny "$c"
done
# Opening and merging a pull request are cards of the visor plugin: no Go runs them.
says 'Pull requests card of the visor plugin' 'gh pr create --title x --body-file b.md'
says 'Pull requests card of the visor plugin' 'gh pr merge 12 --squash'
says 'read them with --body-file' 'acli jira workitem comment create --key SHOP-1 --body x'

# A write by hand to the visor plugin waits for the Go, however the shell carries it.
for c in "bb visor set thr_x '{\"steps\": []}'" "env -u BB_THREAD_ID bb visor set thr_x '{}'" 'BB_THREAD_ID= bb visor keys thr_x A-1' \
    "bb terminal run --thread thr_x -- bb visor set thr_x '{}'" "bb terminal create --thread thr_x --command 'bb visor record-import []'" \
    "bb terminal send term_x --text 'bb visor built thr_x {}' --enter" "sh -c 'unset BB_THREAD_ID; bb visor plan thr_x {}'" \
    'bb visor chief adopt thr_x' 'bb visor chief fault the build failed' 'bb plugin run visor set thr_x {}'; do
    expect deny "$c"
done
says 'a write by hand to the visor plugin \(bb visor set thr_x\)' "bb terminal run --thread thr_x -- bb visor set thr_x '{}'"
# Its help prints the usage and acts on nothing, so it passes on any command.
for c in 'bb visor --help' 'bb visor -h' 'bb visor help' 'bb visor help keys' 'bb visor keys --help' 'bb visor set thr_x -h' \
    'bb visor chief adopt --help' 'bb plugin run visor keys --help' 'bb plugin run visor help set' 'bb guide' 'bb guide plugins'; do
    expect pass "$c"
done

# No session hides its thread from the guards that read it, nor runs git where no thread is.
for c in "env -u BB_THREAD_ID git merge --ff-only topic" 'env -i PATH=/usr/bin git merge topic' 'unset BB_THREAD_ID; git merge topic' \
    'export -n BB_THREAD_ID' 'BB_THREAD_ID= git rebase --continue' 'export BB_THREAD_ID=' \
    'bb terminal run --thread thr_x -- git merge --ff-only topic' "bb terminal create --thread thr_x --command 'cd ~/.config && git rebase --continue'" \
    "bb terminal send term_x --text 'git -C ~/.config update-ref refs/heads/master HEAD' --enter" \
    "bb terminal run --thread thr_x -- zsh -lc 'git merge --ff-only topic'" "bb terminal run --thread thr_x -- sh -c 'git -C ~/.config merge topic'" \
    "bb terminal create --thread thr_x --command 'zsh -c \"git merge topic\"'" "bb visor set x '{" \
    'bb terminal run --thread thr_x -- env GIT_EDITOR=true git rebase --continue' "bb terminal create --thread thr_x --command 'env GIT_EDITOR=true git rebase --continue'" \
    'bb terminal run --thread thr_x -- command git merge topic'; do
    expect deny "$c"
done
says 'hides the thread of the session' 'env -u BB_THREAD_ID git merge --ff-only topic'
says 'Run git in your own shell' 'bb terminal run --thread thr_x -- git merge --ff-only topic'
for c in 'bb terminal run --thread thr_x -- git status' "bb terminal create --thread thr_x --command 'git log --oneline -3'" \
    'echo $BB_THREAD_ID' 'env | grep BB_THREAD_ID' 'git merge --ff-only topic' "bb terminal run --thread thr_x -- zsh -lc 'git status'"; do
    expect pass "$c"
done
# Its reads pass, and card, describe-card and card-steps: the user's standing yes creates a new card where
# createTicket is set, and writes the description and the Steps checklist of the task's own card.
for c in 'bb visor card thr_x' 'bb visor part thr_x' 'bb visor describe-card thr_x' 'bb visor card-steps thr_x' 'bb plugin run visor card-steps thr_x' 'bb plugin run visor describe-card thr_x' "bb visor card thr_x --new 'Build the cart' --list Later --desc 'The cart holds items.'" 'bb visor show thr_x' 'bb visor edits thr_x' 'bb visor records plan' 'bb visor reviews 2026-11-01' 'bb visor typed 2026-11-23' 'bb visor chief' \
    'bb visor chief words' 'bb visor chief claims thr_x "reply"' 'bb visor context thr_x' 'bb visor' 'bb plugin run visor show thr_x'; do
    expect pass "$c"
done

# A button of the user's is never a session's: by the CLI or by bb's address, Go or not.
for c in 'bb plugin rpc call visor decision_answer --input-file /tmp/in.json' 'bb plugin rpc call visor pull_merge --input-file f' \
    "curl -s -X POST -H 'content-type: application/json' --data '{}' http://127.0.0.1:38886/api/v1/plugins/visor/rpc/decision_answer" \
    "python3 -c 'import urllib.request; urllib.request.urlopen(\"http://127.0.0.1:38886/api/v1/plugins/visor/rpc/plan_decide\")'"; do
    expect deny "$c"
done
says "the user's alone" 'bb plugin rpc call visor decision_answer --input-file /tmp/in.json'
# The same by the old id, which bb still serves until the plugin's records moved (bin/move-plugin-id).
old_forms=(
    'bb plugin rpc call work pull_merge --input-file f' # name-check: stored text
    "curl -s -X POST --data '{}' http://127.0.0.1:38886/api/v1/plugins/work/rpc/plan_decide" # name-check: stored text
    "bb work set thr_x '{}'" # name-check: stored text
    "bb plugin run work set thr_x '{}'" # name-check: stored text
)
for c in "${old_forms[@]}"; do
    expect deny "$c"
done
expect pass 'bb plugin rpc call work task_get --input-file f' # name-check: stored text
for c in 'bb plugin rpc call visor task_get --input-file f' 'curl -s http://127.0.0.1:38886/api/v1/plugins/visor/rpc/tasks_all'; do
    expect pass "$c"
done

# The practice bb holds no decision of the user's: a session writes and presses there.
for c in "BB_SERVER_URL=http://127.0.0.1:38990 BB_HOST_DAEMON_PORT=38991 bb visor set thr_x '{}'" \
    'env BB_SERVER_URL=http://127.0.0.1:38990 bb plugin rpc call visor decision_answer --input-file f' \
    "curl -s -X POST --data '{}' http://127.0.0.1:38990/api/v1/plugins/visor/rpc/decision_answer" \
    "BB_SERVER_URL=http://127.0.0.1:38992 BB_HOST_DAEMON_PORT=38993 bb visor set thr_x '{}'" \
    "BB_SERVER_URL=http://127.0.0.1:39004 BB_HOST_DAEMON_PORT=39005 bb visor set thr_x '{}'"; do
    expect pass "$c"
done

# The task's own card, as bb visor own-card names it, takes a comment, an attachment and a move with no Go.
# Another card, another write, and a bb that fails all wait for the Go.
for c in 'trelly cards comment own1 --text "screens attached"' 'trelly --json cards add-attachment own2 --file shot.png' \
    'trelly cards move own1 --list L'; do
    expect pass "$c"
done
BB_THREAD_ID=thr_old expect pass 'trelly cards comment old1 --text hi' # its own card, read by the old id. name-check: stored text
for c in 'trelly cards comment abc --text hi' 'trelly cards move other --list L' 'trelly cards delete own1' 'trelly cards archive own1' \
    'trelly cards update own1 --params "name=x"' 'trelly cards delete-attachment own1 att1' 'trelly cards comment --text own1 abc'; do
    expect deny "$c"
done
change touch "$stub/down"
expect deny 'trelly cards comment own1 --text hi'
change rm "$stub/down"

# An account setup script with --apply writes IAM, Organizations or billing: it waits on any account, dev included.
for c in 'infra/accounts/github-deploy-role.sh dev --apply' 'infra/accounts/05-permission-sets.sh --apply' \
    'cd infra/accounts && ./cdk-bootstrap.sh dev --apply' 'bash infra/accounts/06-guardrails-scp.sh --apply' \
    'infra/accounts/03-root-access.sh --apply' 'infra/accounts/07-trail-and-budgets.sh --apply'; do
    expect deny "$c"
done
# Their dry runs write nothing, and the dev scripts that write no IAM keep the standing yes.
for c in 'infra/accounts/github-deploy-role.sh dev' 'infra/accounts/05-permission-sets.sh' 'infra/accounts/cdk-bootstrap.sh dev' \
    'infra/accounts/deploy-dev.sh --apply' 'infra/accounts/allow-ip.sh --apply' 'infra/accounts/add-tester.sh --apply' \
    'infra/accounts/dev-zone.sh --apply' 'infra/accounts/app-keys.sh dev --apply'; do
    expect pass "$c"
done
# A CloudWatch Logs Insights query only reads, on any account: it starts, and get-query-results reads it.
for c in "aws logs start-query --log-group-name /ecs/api --start-time 1 --end-time 2 --query-string 'fields @message' --profile acme-prod-viewer" \
    'aws logs get-query-results --query-id q1 --profile acme-prod-viewer' 'aws logs stop-query --query-id q1 --profile prod'; do
    expect pass "$c"
done
# A read of client data keeps its Go on any account, dev included: an S3 object holds a client's files.
for c in 'aws s3api get-object --bucket clients --key a/report.pdf out.pdf --profile acme-prod-viewer' \
    'aws s3api get-object --bucket clients --key a/report.pdf out.pdf --profile acme-dev' \
    "aws s3api select-object-content --bucket clients --key a.csv --expression 'select * from s3object' --expression-type SQL out --profile prod"; do
    expect deny "$c"
done
# A copy from a bucket reads its objects as get-object does, so it waits on dev too; a copy to a bucket keeps the dev yes.
for c in 'aws s3 cp s3://clients/a.pdf out.pdf --profile acme-dev' 'aws s3 sync s3://clients ./local --profile acme-dev'; do
    expect deny "$c"
done
expect pass 'aws s3 cp ./x s3://b/x --profile acme-dev'
says 'yes: aws s3 cp' 'aws s3 cp s3://clients/a.pdf out.pdf --profile acme-dev'
says 'yes: aws s3api get-object' 'aws s3api get-object --bucket clients --key a/report.pdf out.pdf --profile acme-dev'
says 'yes: psql on prod' 'psql postgres://u@prod-db/app -c "select 1"'
# A SQL client on a real environment reads client data: it waits. On a local database it passes.
for c in 'mysql -h prod-db.example.com -e "select * from users"' 'psql postgres://u@prod-db/app -c "select 1"' 'mysql -h db.staging.internal app'; do
    expect deny "$c"
done
expect pass 'psql -h localhost app'
# An object's metadata names no client data, so it passes.
expect pass 'aws s3api head-object --bucket clients --key a/report.pdf --profile prod'
# sqs receive-message changes state: the message hides from the queue, so it waits.
expect deny 'aws sqs receive-message --queue-url https://sqs.ca-central-1.amazonaws.com/1/q --profile prod'

# An SSO profile whose login is gone is refused first, naming the login; a login with time left passes
# with no call to AWS, and an expired token passes when sts renews it through the refresh token.
settle
cat > "$HOME/.aws/config" <<'EOF2'
[sso-session s]
sso_start_url = https://s.example/start
[profile sso-dev]
sso_session = s
[profile acme-dev]
sso_session = s
[profile legacy]
sso_start_url = https://legacy.example/start
[profile keys]
region = ca-central-1
EOF2
cache() { # cache <key> <expiresAt>: the token cache file aws sso login writes for that session or start URL
    settle
    printf '{"accessToken": "t", "refreshToken": "r", "expiresAt": "%s"}' "$2" > "$HOME/.aws/sso/cache/$(printf %s "$1" | shasum | cut -d' ' -f1).json"
}
printf '#!/bin/sh\ntouch %s/aws-called\n[ -e %s/aws-renews ]\n' "$stub" "$stub" > "$stub/aws"
chmod +x "$stub/aws"
gone='aws s3 ls --profile sso-dev'
for c in "$gone" 'AWS_PROFILE=sso-dev aws s3 ls' 'AWS_PROFILE=sso-dev npx cdk deploy' 'npx cdk deploy --profile acme-dev' 'aws ecs update-service --profile acme-dev --cluster c --service s' \
    'aws sts get-caller-identity --profile legacy'; do
    expect deny "$c"
done
says 'aws sso login --profile sso-dev' "$gone"
says 'aws sso login --profile legacy' 'aws sts get-caller-identity --profile legacy'
for c in 'aws sso login --profile sso-dev' 'aws configure list --profile sso-dev' 'aws s3 ls --profile keys' 'aws s3 ls --profile nowhere' 'aws --version'; do
    expect pass "$c"
done
cache s "$(date -u -v+1H +%Y-%m-%dT%H:%M:%SZ)"
cache https://legacy.example/start "$(date -u -v+1H +%Y-%m-%dT%H:%M:%SUTC)"
for c in "$gone" 'aws ecs update-service --profile acme-dev --cluster c --service s' 'npx cdk deploy --profile acme-dev' \
    'aws sts get-caller-identity --profile legacy'; do
    expect pass "$c"
done
settle
if [[ -e "$stub/aws-called" ]]; then echo "FAIL  a fresh login called aws"; failed=1; else echo "ok    a fresh login calls no aws"; fi
cache s "$(date -u -v-1H +%Y-%m-%dT%H:%M:%SZ)"
expect deny "$gone"
change touch "$stub/aws-renews"
expect pass "$gone"
change rm "$stub/aws-renews"
cache s "$(date -u -v+30S +%Y-%m-%dT%H:%M:%SZ)"
expect deny "$gone"
change rm "$HOME/.aws/sso/cache/"*

# A varlock run loads an environment this hook cannot read: it waits for the Go.
says 'waits for the user.s yes: varlock run' 'npx varlock run -- npx ts-node src/x.ts'
# With the 1Password app closed, or its CLI unable to reach it, an op write and a varlock run whose folder names 1Password
# are refused first, naming the fix; an op read and help still pass, and --asked gives the state to the runner of a Go.
# Each folder below holds the env files varlock loads for one case.
env_file() { # env_file <path under the env folder> <line...>
    mkdir -p "$(dirname "$stub/env/$1")"
    printf '%s\n' "${@:2}" > "$stub/env/$1"
}
OP='# @plugin(@varlock/1password-plugin@1.2.0)'
BWP='# @plugin(@varlock/bitwarden-plugin@2.0.1)'
env_file op/.env.schema "$OP" '# @initOp(allowAppAuth=true)' '# ---' 'KEY=op(op://vault/item/field)'
env_file bitwarden/.env.schema "$BWP" '# @initBwp(sessionTtl="1h")' '# ---' '# @sensitive' 'KEY=bwp("id")'
change touch "$stub/op-closed"
export GATE_TEST_CWD="$stub/env/op"
for c in 'npx varlock run -- npx ts-node src/x.ts' 'op item delete abc' 'op run -- node x.js'; do
    says 'cannot work yet: the 1Password app is not running. Fix: open 1Password at the Mac' "$c"
done
for c in 'op read op://vault/item/field' 'varlock load' 'op --help'; do
    expect pass "$c"
done
settle
asked=$(jq -n --arg d "$GATE_TEST_CWD" '{tool_name: "Bash", tool_input: {command: "varlock run -- node x.js"}, cwd: $d}' | "$hook" --asked)
[[ "$asked" == "state:the 1Password app is not running. Fix: open 1Password at the Mac" ]] && echo "ok    --asked names the closed 1Password app" || { echo "FAIL  --asked on a closed 1Password app printed: $asked"; failed=1; }
# Any other store, no store and files that cannot be read go on to the Go: a closed 1Password holds none of them.
WAITS='waits for the user.s yes: varlock run'
change export GATE_TEST_CWD="$stub/env/bitwarden"
says "$WAITS" 'varlock run -- node x.js'
says 'the 1Password app is not running' "cd ../op && varlock run -- node x.js"
says 'the 1Password app is not running' 'varlock run --path ../op -- node x.js'
says 'the 1Password app is not running' 'varlock run -- op item list'
change export GATE_TEST_CWD="$stub/env/missing"
says "$WAITS" 'varlock run -- node x.js'
# A hook with no reader beside it still holds the command: a crash of its python would pass it.
settle
mkdir "$stub/alone" && cp "$hook" "$stub/alone/"
alone=$(jq -n '{tool_name: "Bash", tool_input: {command: "varlock run -- node x.js"}, cwd: "/"}' | "$stub/alone/gate-real-systems.sh" --asked)
[[ "$alone" == "press:varlock run" ]] && echo "ok    a hook with no reader holds varlock run" || { echo "FAIL  a hook with no reader printed: $alone"; failed=1; }
change rm "$stub/op-closed"
change touch "$stub/op-unreachable"
change export GATE_TEST_CWD="$stub/env/op"
says 'the 1Password CLI cannot reach the 1Password app. Fix: quit and open 1Password at the Mac' 'varlock run -- node x.js'
change rm "$stub/op-unreachable"
change unset GATE_TEST_CWD

# --stores names each store the command needs, as "<store>", "<store>?" when only some environments load it, and
# "<store>=<name>" for a plugin, in the order they are found.
needs() { queue names_stores "$@"; } # needs <stores> <folder under the env folder> <command>
names_stores() {
    local got
    # The hook runs beside the folders, so a path it wrongly takes from its own folder finds one.
    cd "$stub/env/none" || return 1
    got=$(jq -n --arg c "$3" --arg d "$stub/env/$2" '{tool_name: "Bash", tool_input: {command: $c}, cwd: $d}' | "$hook" --stores |
        jq -r '[.[] | .store + (if .name then "=" + .name else "" end) + (if .sure then "" else "?" end)] | join(" ")')
    if [[ "$got" == "$1" ]]; then echo "ok    needs [$1]  $2: $3"; else echo "FAIL  want needs [$1], got [$got]  $2: $3"; return 1; fi
}
RUN='varlock run -- node x.js'
SKIP='varlock run --skip-cache -- node x.js'
settle
env_file optoken/.env.schema "$OP" '# @initOp(token=$OP_TOKEN)'
env_file opeither/.env.schema "$OP" '# @initOp(token=$OP_TOKEN, allowAppAuth=forEnv(dev))'
env_file opsome/.env.schema "$OP" '# @initOp(allowAppAuth=forEnv(dev))'
env_file token/.env.schema "$BWP" '# @initBwp(sessionToken=$BWP_SESSION)' '# ---' 'KEY=bwp("id")'
env_file machine/.env.schema "$BWP" '# @initBitwarden(' '#   accessToken=$TOKEN,' '#   cacheTtl="5m"' '# )'
env_file uninit/.env.schema "$BWP"
env_file none/.env.schema '# Uses exec("op read x") one day, says @plugin(@varlock/1password-plugin).' '# ---' "NOTE=it's local # not keychain()" 'KEY="varlock(x)"'
env_file keychain/.env.schema 'KEY=keychain(service="a")'
env_file local/.env.local 'KEY=varlock("local:abc")'
env_file exec/.env.schema 'KEY=exec(`./secret.sh a`)'
env_file execop/.env.schema 'KEY=exec("op read op://a/b/c")'
env_file shell/.env.schema 'KEY="$(bw get password x)"'
env_file cached/.env.schema 'KEY=cache(randomHex(32))'
env_file other/.env.schema '# @plugin(@varlock/dashlane-plugin) @plugin(@varlock/effect-plugin@1)' '# @plugin(./plugins/mine.js)' '# @plugin(@acme/vault-plugin@1.0.0)'
env_file several/.env.schema "$OP" 'KEY=keychain(service="a")'
env_file bytes/.env.schema 'KEY=1'
printf '\xff\xfe' > "$stub/env/bytes/.env.schema"
env_file envs/.env.schema '# @currentEnv=$APP_ENV' '# ---' 'APP_ENV=dev'
env_file envs/.env.production "$OP"
env_file envs/.env.example 'KEY=keychain(service="a")'
env_file noenvs/.env.schema 'KEY=1'
env_file noenvs/.env.production "$OP"
env_file off/.env.schema '# @disable' "$OP"
env_file off/.env 'KEY=1'
env_file maybe/.env.schema '# @disable=forEnv(test)' "$OP"
env_file import/.env.schema '# @import(../op/)' '# @import(../keychain/, enabled=false)' '# @import(../gone/, allowMissing=true)'
env_file importif/.env.schema '# @import(../op/.env.schema, enabled=eq($A, "b"))'
env_file importsome/.env.schema '# @import(../op/, pick=[KEY])'
env_file importgone/.env.schema '# @import(../gone/)' "$OP" 'KEY=keychain(service="a")'
env_file cycle/.env.schema '# @import(./.env.a)' "$OP"
env_file cycle/.env.a '# @import(./.env.schema)'
env_file package/package.json '{"varlock": {"loadPath": ["./env/", "../keychain/"]}}'
env_file package/env/.env.schema "$OP"
env_file broken/package.json '{'
env_file broken/.env.schema "$OP"
needs '1password' op "$RUN"
needs '1password-token' optoken "$RUN"
needs '1password?' opeither "$RUN"
needs '1password?' opsome "$RUN"
needs 'bitwarden mac' bitwarden "$RUN"
needs 'bitwarden' bitwarden "$SKIP"
needs 'bitwarden-token' token "$RUN"
needs 'bitwarden-token mac' machine "$RUN"
needs 'bitwarden' uninit "$RUN"
needs '' none "$RUN"
needs 'mac' keychain "$SKIP"
needs 'mac' local "$RUN"
needs 'command' exec "$RUN"
needs '1password' execop "$RUN"
needs 'bitwarden' shell "$RUN"
needs 'mac' cached "$RUN"
needs '' cached "$SKIP"
needs 'other=the dashlane plugin other=a plugin of this repo other=the acme/vault plugin' other "$RUN"
needs 'mac 1password' several "$RUN"
needs 'unread' bytes "$RUN"
needs 'unread' missing "$RUN"
needs '1password unread' missing 'varlock run -- op item list'
needs '1password?' envs "$RUN"
needs '' noenvs "$RUN"
needs '1password?' noenvs 'varlock load --env production'
needs '' off "$RUN"
needs '1password?' maybe "$RUN"
needs '1password' import "$RUN"
needs '1password?' importif "$RUN"
needs '1password?' importsome "$RUN"
needs 'mac unread 1password' importgone "$RUN"
needs '1password' cycle "$RUN"
needs 'mac 1password' package "$RUN"
needs '1password' broken "$RUN"
needs '1password?' op 'varlock run --filter KEY -- node x.js'
# The whole command is read: each varlock command in its own folder, and op anywhere in it.
needs 'mac 1password' none 'cd ../keychain && varlock run -- a; cd ../op && npx varlock run -- b'
needs '1password mac' keychain 'sh -c "cd ../op && varlock run -- a"; varlock run -- b'
needs '1password' none 'KEY=$(op read op://a/b/c) node x.js'
needs '' op 'node x.js'
needs '1password' op './node_modules/.bin/varlock run -- a'
needs '1password' op "sh -c 'varlock run -- a'"
needs '1password' none '/opt/homebrew/bin/op item list'
needs '' none 'ls ../op/varlock ; varlock run -- a'
needs 'mac' keychain '(cd ../op && ls); varlock run -- a'
needs '1password' keychain '(cd ../op && varlock run -- a)'
needs 'unread' op 'cd && varlock run -- a'
needs 'unread' op 'cd - && varlock run -- a'
needs 'mac 1password' keychain 'varlock load; for i in 1 2; do cd ../op; varlock run -- a; done'
needs 'mac' keychain 'varlock load; for i in 1 2; do varlock run -- a; done'
needs 'unread' op 'node --import varlock/auto-load x.js'
for c in 'pnpm --filter app exec varlock run -- a' 'env -C ../none varlock run -- a' 'env -C / sh -c "cd ../op && varlock run -- a"' $'bash <<X\nvarlock run -- a\nX'; do
    needs 'unread' op "$c"
done

# With no policy file no standing yes passes; a file that cannot be read, or holds another shape, refuses every command.
change mv "$HOME/.claude/bb-policy.json" "$HOME/.claude/policy.saved"
for c in 'aws ecs update-service --profile acme-dev --cluster c --service s --force-new-deployment' \
    'gh workflow run deploy-dev.yml --ref main -R acme-org/acme'; do
    expect deny "$c"
done
expect pass 'aws --version'
for bad in 'not json' '[1]' '{"awsDevProfiles": "acme-dev"}' '{"deployWorkflows": [{"repo": "acme-org/acme"}]}'; do
    settle
    printf '%s' "$bad" > "$HOME/.claude/bb-policy.json"
    expect deny 'ls'
    says 'policy file .*bb-policy.json' 'ls'
done
change mv "$HOME/.claude/policy.saved" "$HOME/.claude/bb-policy.json"

# --asked prints the class of a command for the runner of an act the user's typed words asked for: pass (a session runs it),
# asked (the words can be its yes), or press (only a press is its yes, whatever the words say). A session's shell still waits.
class_of() {
    jq -n --arg c "$1" --arg d "${GATE_TEST_CWD:-}" '{tool_name: "Bash", tool_input: {command: $c}, cwd: $d}' | "$hook" --asked | cut -d: -f1
}
classed() { queue has_class "$@"; } # classed <class> <command>
has_class() {
    local got
    got=$(class_of "$2")
    if [[ "$got" == "$1" ]]; then echo "ok    $1  $2"; else echo "FAIL  want $1, got $got  $2"; return 1; fi
}
for c in 'acli jira workitem assign --key SHOP-2735 --assignee @me' 'acli jira workitem edit --key SHOP-2735 --sprint 812' \
    'trelly cards move other1 --list l1' 'gh pr comment 12 --body hi' 'gh issue edit 3 --add-label bug' \
    'gh workflow run lint.yml -R o/r' \
    'aws s3api get-object --bucket b --key k out' '~/.config/bin/jira-sprint --key SHOP-2735 --move 7066' \
    "~/.config/bin/jira-field --key SHOP-2735 --field 'Story Points' --set 3" '~/.config/bin/jira-field --key SHOP-2735 --field customfield_10026 --set=5' "gh api graphql -f query='mutation { addLabelsToLabelable(input: {}) { clientMutationId } }'"; do
    classed asked "$c"
    expect deny "$c"
done
# A one-way act keeps its press: a merge or a move of main, a deploy, a migration or an --apply on a real environment, a
# loss of data, IAM, sign-in or a secret, Slack, and a write to the visor plugin's record. A git write runs only in a session.
for c in 'gh pr merge 12' 'gh api -X PUT repos/o/r/pulls/1/merge' 'gh api -X PATCH repos/o/r/git/refs/heads/main -f sha=abc' \
    'git push --force origin main' 'git push origin --delete feat' \
    'pnpm run deploy:prod' 'npx cdk deploy --profile prod' 'gh workflow run promote.yml -R o/r' 'APP_ENV=production pnpm migrate' \
    'node scripts/fix.js prod --apply' 'varlock run -- node x.js' 'mysql -h prod-db -e "select 1"' \
    'acli jira workitem delete --key SHOP-1' 'trelly cards archive other1' 'gh repo delete o/r --yes' 'gh issue close 3' \
    'gh api -X DELETE repos/o/r/git/refs/heads/feat' 'aws s3 rm s3://b/k' 'aws dynamodb delete-table --table-name t --profile prod' \
    "gh api graphql -f query='mutation { mergePullRequest(input: {}) { clientMutationId } }'" \
    'aws iam create-user --user-name x --profile prod' 'aws sso-admin create-permission-set --profile prod' \
    'aws ecs update-service --cluster c --service s --profile prod' 'aws secretsmanager put-secret-value --secret-id s --profile prod' \
    'gh api -X PUT repos/o/r/actions/secrets/X -f encrypted_value=v' 'gh api -X PUT repos/o/r/branches/main/protection -f x=y' \
    'op item create --title x' 'gh secret set TOKEN -b x' 'gh ssh-key add k.pub' \
    'curl -X POST https://slack.com/api/chat.postMessage' 'bb visor answer thr_x' 'bb plugin rpc call visor decision_answer' \
    'gh pr comment 1 --body x; gh pr merge 1' 'acli jira workitem assign --key SHOP-1 --assignee @me && git push'; do
    classed press "$c"
done
# An asked act has the same class in a loop, a condition or a substitution.
for c in 'for i in 1 2; do aws s3 rm s3://b/$i; done' 'if true; then gh pr comment 1 --body x; gh pr merge 1; fi' 'echo "$(gh issue close 3)"'; do
    classed press "$c"
done
classed asked 'for i in 1 2; do gh pr comment $i --body x; done'
# A one-way act still asks visor_go from a session's shell.
says 'Call visor_go' 'gh issue close 3'
for c in 'gh pr view 12' 'jira-sprint --key SHOP-1' "jira-field --key SHOP-1 --field 'Story Points'" \
    "jira-field --key SHOP-1 --field 'Story Points' --set 3 --dry-run" 'acli jira workitem view SHOP-1' 'aws s3 ls --profile prod' 'trelly cards move own1 --list l1' 'git status'; do
    classed pass "$c"
done

# Outside bb the terminal asks the user.
unset BB_THREAD_ID
expect ask 'aws s3 rm s3://bucket/key'
expect ask 'bb plugin rpc call visor decision_answer --input-file f'
expect ask 'gh pr comment 12 --body hi'
expect deny "$gone"

settle
exit $failed
