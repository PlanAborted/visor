#!/usr/bin/env bash
# gate-read-only.sh refuses an answer task's, a review session's or an unsized change task's edit outside its thread storage
# and the temp folder, and its git writes in a repo; it passes reads, writes in storage, and every
# call of a thread that may edit. It names to the plugin each main checkout a call writes in. bb is a stub that prints
# what `bb visor edits` prints for the thread. The cases run in batches, as each one starts its own hook.
# Run: claude/guards/hooks/test/gate-read-only.test.sh
set -uo pipefail

hook="$(cd "$(dirname "$0")/.." && pwd)/gate-read-only.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/bin" "$tmp/storage"
cat >"$tmp/bin/bb" <<'EOF'
#!/usr/bin/env bash
[[ "$1 $2" == "visor edits" && -f "$TASK_FILE" ]] || exit 1
# A change task in force is refused the main checkouts the hook names, and nothing else.
if [[ "$(cat "$TASK_FILE")" == worktrees ]]; then
    shift 3
    if [[ $# -gt 0 ]]; then printf 'no\nheld %s.\n' "$*"; else echo yes; fi
    exit 0
fi
cat "$TASK_FILE"
EOF
chmod +x "$tmp/bin/bb"
export PATH="$tmp/bin:$PATH" TASK_FILE="$tmp/task.json" BB_THREAD_ID=thr_test BB_THREAD_STORAGE="$tmp/storage" TMPDIR=/var/folders/xx/T/
REPO=/Users/me/code/shop
FROM=$REPO
# How many cases run at once: each is a few short processes, and a laptop runs other sessions beside them.
BATCH=8
mkdir "$tmp/results"

decision() { # decision <tool> <field> <value>: pass, deny, or the main checkouts it is held for
    local out reason
    out=$(jq -n --arg t "$1" --arg f "$2" --arg v "$3" --arg cwd "$FROM" '{tool_name: $t, tool_input: {($f): $v}, cwd: $cwd}' | "$hook")
    [[ -n "$out" ]] || { echo pass; return; }
    reason=$(jq -r '.hookSpecificOutput.permissionDecisionReason' <<<"$out")
    if [[ "$reason" == held* ]]; then sed 's/\. This call writes.*//' <<<"$reason"; else jq -r '.hookSpecificOutput.permissionDecision' <<<"$out"; fi
}
cases=0
expect() { # expect <decision> <tool> <field> <value>
    cases=$((cases + 1))
    (
        got=$(decision "$2" "$3" "$4")
        if [[ "$got" == "$1" ]]; then echo "ok    $1  $2 $4"; else echo "FAIL  want $1, got $got  $2 $4"; fi
    ) >"$tmp/results/$(printf %04d "$cases")" &
    ((cases % BATCH)) || wait
}
answers() { # answers <text>: what bb visor edits prints from here on, once each case before it ended
    wait
    printf "$1\n" >"$TASK_FILE"
}

answers 'no\nThis is an answer task: it reads repos and edits none.'
# An answer task edits no file outside its storage and the temp folder.
expect deny Edit file_path "$REPO/src/app.ts"
expect deny Write file_path "$HOME/.config/notes/idea.md"
expect deny NotebookEdit notebook_path "$REPO/analysis.ipynb"
expect deny Write file_path "$tmp/storage/../escape.md"
expect pass Write file_path "$tmp/storage/drafts.md"
expect pass Edit file_path "$tmp/storage/notes/found.md"
expect pass Write file_path /tmp/scratch.py
expect pass Write file_path /var/folders/xx/T/clone/readme.md
# Its git writes in a repo are refused, behind -C, a cd or a wrapper too.
for c in 'git commit -m "notes"' 'git -C /Users/me/code/shop checkout -b x' 'cd /Users/me/code/api && git reset --hard' \
    'git push' 'git stash' 'git branch -D old' 'env GIT_AUTHOR_NAME=x git commit -am y' 'git add . ; git status' \
    'git worktree add ../x'; do
    expect deny Bash command "$c"
done
# Reads pass, and so do git writes in a clone under the temp folder or in storage.
for c in 'git status' 'git log --oneline -5' 'git diff main...HEAD' 'git branch' 'git branch -a' 'git stash list' \
    'git tag -l' 'git fetch origin' 'git clone https://github.com/x/y /tmp/y' 'git -C /tmp/y checkout v1.2' \
    "cd $tmp/storage && git init" 'grep -rn "git commit" .' 'echo git push' "cat <<'EOF'
git commit -m x
EOF"; do
    expect pass Bash command "$c"
done
# A file a shell command writes outside storage is refused: a copy, a redirect, an in-place edit, a clone.
for c in "rsync -a ~/src/show-tell/ $REPO/" "cp Package.swift $REPO/" 'echo hi > notes.md' 'printf x >> /Users/me/code/shop/a.ts' \
    "sed -i '' 's/a/b/' src/app.ts" 'perl -pi -e "s/a/b/" src/app.ts' 'git clone https://github.com/x/y' \
    'mkdir -p /Users/me/code/perso/new' 'rm -rf build' 'curl -sLO https://x/f.zip' 'tar -xzf a.tgz' \
    'ls | tee listing.txt' 'out=/tmp/x; echo a > "$out"' "cat <<'EOF' > notes.md
x
EOF" 'for f in src/*.ts; do sed -i "" "s/a/b/" "$f"; done' 'if [ -f build ]; then rm -rf build; fi' \
    'find . -name "*.orig" | xargs rm' 'find . -name "*.orig" -print0 | xargs -0 rm -f' 'find . -name "*.orig" -delete' \
    'find . -name "*.orig" -exec rm {} \;' 'curl -fsSLo vendor.js https://x/v.js' 'curl -o/Users/me/code/shop/f https://x/f' \
    'printf x > ~/.claude/papercuts.md' 'rm ~/.claude/papercuts.md' "cd $tmp/storage && cp a \"\$OUT_DIR/\"" \
    "(cd $tmp/storage && true); touch b" 'mv a.ts b.ts' 'ln -s a b' 'unzip a.zip' "rsync -a src/ /Users/me/code/other/ --exclude node_modules" \
    'git clone https://github.com/x/y /Users/me/code/y' 'mkdir /Users/me/code/new/..'; do
    expect deny Bash command "$c"
done
# It passes into storage and the temp folder, to /dev/null, and an append to the papercuts log.
for c in "rsync -a ~/src/ $tmp/storage/copy/" "cp a.txt /tmp/b" "echo hi > $tmp/storage/n.md" 'echo hi > "$BB_THREAD_STORAGE/n.md"' \
    'ls 2>/dev/null' 'make 2>&1 | tail' 'echo x &>/dev/null' "sed -n 1,5p src/app.ts" 'tar -tzf a.tgz' \
    "printf '%s\\n' a >> ~/.claude/papercuts.md" 'printf x >> "$HOME/.claude/papercuts.md"' "cd $tmp/storage && touch a && mkdir -p b" \
    'curl -sL https://x -o /tmp/f' 'grep -rn "cp a b" .' 'ls | tee -a ~/.claude/papercuts.md' '(( 3 > 2 )) && echo yes' \
    '[[ a > b ]] && echo y' 'perl -MFile::Find -ne "print if /x/" data.txt' 'unzip -l a.zip' 'tar -xzf a.tgz -C /tmp/a' \
    'find . -name "*.ts" | xargs grep -n x' 'find . -name "*.ts" -exec grep -n x {} +' "cat <<'EOF' > $tmp/storage/n.md
x
EOF" 'echo x > /dev/stderr'; do
    expect pass Bash command "$c"
done

expect pass Bash command 'made=$(mktemp); mv "$made" "$BB_THREAD_STORAGE/out.json"'
expect deny Bash command 'pushd "$BB_THREAD_STORAGE"; popd; git commit -m x'

# A review of a colleague's pull request edits no repo either, and fetches the pull request to read it.
answers 'no\nThis session drafts a review: it edits none.'
expect deny Edit file_path "$REPO/src/app.ts"
expect deny Bash command 'git checkout -b review-288'
expect pass Bash command 'git fetch origin pull/288/head'
expect pass Bash command 'git show FETCH_HEAD:src/app.ts'
expect pass Write file_path "$tmp/storage/notes.md"

# A change task edits no repo until its intent is found and its steps are in force; its notes go in storage.
answers 'no\nThis change task edits no repo until it is sized.'
expect deny Edit file_path "$REPO/src/app.ts"
expect deny Bash command 'git commit -m "start"'
expect pass Write file_path "$tmp/storage/notes.md"

# A sized change task, or any other thread, edits as before.
answers yes
expect pass Edit file_path "$REPO/src/app.ts"
expect pass Bash command 'git commit -m "fix"'
for c in "rsync -a ~/src/ $REPO/" "cp a.txt $REPO/" 'echo hi > notes.md' "sed -i '' 's/a/b/' src/app.ts" 'git clone https://github.com/x/y'; do
    expect pass Bash command "$c"
done

# A change task in force writes in worktrees alone: the hook names each main checkout a call writes in.
git() { command git -c user.name=t -c user.email=t@t "$@"; }
real=$(cd "$tmp" && pwd -P)
SHOP=$real/shop API=$real/api TREE=$real/tree
for repo in "$SHOP" "$API"; do
    git init -q -b main "$repo"
    mkdir "$repo/docs" "$repo/build"
    printf 'build/\n*.local.json\n' >"$repo/.gitignore"
    echo a >"$repo/docs/a.md"
    git -C "$repo" add .
    git -C "$repo" commit -qm start
done
git -C "$SHOP" worktree add -q -b task "$TREE"
ln -s "$SHOP/docs" "$real/linked"
ln -s "$SHOP/docs/a.md" "$real/linked.md"
answers worktrees
FROM=$TREE
expect "held $SHOP" Edit file_path "$SHOP/docs/a.md"
expect "held $SHOP" Write file_path "$SHOP/new/folder/b.md"
expect "held $SHOP" Write file_path "$real/linked/b.md"
expect "held $SHOP" Edit file_path "$real/linked.md"
for c in "echo x >> $SHOP/docs/a.md" "cd $SHOP && git add docs/a.md" "git -C $SHOP commit -m x" "cp a $SHOP/docs/" \
    "W=$SHOP; cp a \"\$W/docs/a.md\"" "export W=$SHOP && cd \$W && git commit -m x" "W=$SHOP; git -C \"\${W}\" commit -m x" \
    "git -C $SHOP checkout task" "git -C $SHOP reset --hard HEAD~1" "git -C $SHOP restore --source=HEAD~1 docs/a.md" \
    "cd \"\$(mktemp -d)\" && cp a $SHOP/docs/" "cd \"\$(mktemp -d)\" && cd $SHOP && git commit -m x" \
    "# the repo's state
git -C $SHOP commit -m x" "git -C $SHOP add a.md # don't add the rest" "echo \"\$(echo \"x # y\")\" && git -C $SHOP commit -m x" "cd -P $SHOP && git commit -m x" \
    "cd $SHOP/build && git add -A .. && git commit -m x" "echo '#' \"it's # no comment\"; git -C $SHOP commit -m x" \
    "mv $SHOP/docs/a.md /tmp/x" "git -C $SHOP pull --ff-only . task" "git -C $SHOP pull" "git -C $SHOP merge task" "echo x > /tmp/n && rm $SHOP/docs/a.md" "echo x > n.md; rm $SHOP/docs/a.md"; do
    expect "held $SHOP" Bash command "$c"
done
expect "held $API $SHOP" Bash command "cp a $SHOP/docs/; cp a $API/docs/; touch $API/b"
# Its worktree, what git ignores, a folder in no repo and a target that cannot be resolved pass, and so does what
# leaves a main branch and its files as they are, or puts back what its head holds.
expect pass Edit file_path "$TREE/docs/a.md"
expect pass Write file_path "$SHOP/build/out.js"
expect pass Write file_path "$SHOP/.claude/settings.local.json"
expect pass Write file_path "$real/none/a.md"
for c in 'git commit -m x' "echo x > $SHOP/build/log" "cp a $real/none/" 'cp a "$(pwd)/b"' "W=$SHOP; W=\$(mktemp -d); cp a \"\$W/b\"" \
    "git -C $SHOP branch -D old" "git -C $SHOP worktree add ../x" "git -C $SHOP push origin task" "git -C $SHOP restore docs/a.md" \
    "pushd $SHOP && git log -1; popd && git commit -m x" "cd $SHOP && git log -1; cd - && git commit -m x" "git -C $SHOP checkout HEAD -- docs/a.md" "git -C $SHOP restore --source=HEAD docs/a.md" \
    "git -C $SHOP tag v1" "git -C $SHOP gc" "git -C $SHOP checkout -- docs/a.md" "git -C $SHOP rebase --abort" "git -C $SHOP apply --check /tmp/a.patch" "git -C $SHOP pull --ff-only" "git -C $SHOP pull --ff-only origin main" "git clone $SHOP $real/copy" \
    "mkdir -p $SHOP/new" "cat $SHOP/docs/a.md"; do
    expect pass Bash command "$c"
done
wait
FROM=$REPO

# An answer the hook cannot read is no "no": the plugin names every thread that may not edit.
answers maybe
expect pass Edit file_path "$REPO/src/app.ts"

# When bb answers nothing, a write outside storage fails closed; a write in storage needs no answer.
wait
rm "$TASK_FILE"
expect deny Edit file_path "$REPO/src/app.ts"
expect pass Write file_path "$tmp/storage/drafts.md"

# A hook whose own code fails refuses the write.
mkdir "$tmp/broken"
printf '#!/bin/sh\nexit 1\n' >"$tmp/broken/python3" && chmod +x "$tmp/broken/python3"
answers yes
PATH="$tmp/broken:$PATH" expect deny Edit file_path "$REPO/src/app.ts"

# Outside bb the hook says nothing.
out=$(jq -n --arg p "$REPO/src/app.ts" '{tool_name: "Edit", tool_input: {file_path: $p}}' | env -u BB_THREAD_ID "$hook")
if [[ -z "$out" ]]; then echo "ok    pass  outside bb"; else echo "FAIL  outside bb: $out"; fi >"$tmp/results/outside"
cases=$((cases + 1))

wait
cat "$tmp"/results/*
! grep -q '^FAIL' "$tmp"/results/* && [[ "$(ls "$tmp/results" | wc -l)" -eq $cases ]]
