#!/usr/bin/env bash
# gate-read-only.sh refuses an answer task's, a review session's or an unsized change task's edit outside its thread storage
# and the temp folder, and its git writes in a repo; it passes reads, writes in storage, and every
# call of a thread that may edit. bb is a stub that prints what `bb visor edits` prints for it.
# Run: claude/guards/hooks/test/gate-read-only.test.sh
set -uo pipefail

hook="$(cd "$(dirname "$0")/.." && pwd)/gate-read-only.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/bin" "$tmp/storage"
cat >"$tmp/bin/bb" <<'EOF'
#!/usr/bin/env bash
[[ "$1 $2" == "visor edits" && -f "$TASK_FILE" ]] && cat "$TASK_FILE" && exit 0
exit 1
EOF
chmod +x "$tmp/bin/bb"
export PATH="$tmp/bin:$PATH" TASK_FILE="$tmp/task.json" BB_THREAD_ID=thr_test BB_THREAD_STORAGE="$tmp/storage" TMPDIR=/var/folders/xx/T/
REPO=/Users/me/code/shop

decision() { # decision <tool> <field> <value>
    local out
    out=$(jq -n --arg t "$1" --arg f "$2" --arg v "$3" --arg cwd "$REPO" '{tool_name: $t, tool_input: {($f): $v}, cwd: $cwd}' | "$hook")
    if [[ -z "$out" ]]; then echo pass; else jq -r '.hookSpecificOutput.permissionDecision' <<<"$out"; fi
}
failed=0
expect() { # expect <decision> <tool> <field> <value>
    local got
    got=$(decision "$2" "$3" "$4")
    if [[ "$got" == "$1" ]]; then echo "ok    $1  $2 $4"; else echo "FAIL  want $1, got $got  $2 $4"; failed=1; fi
}

printf 'no\nThis is an answer task: it reads repos and edits none.\n' >"$TASK_FILE"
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

# A review of a colleague's pull request edits no repo either, and fetches the pull request to read it.
printf 'no\nThis session drafts a review: it edits none.\n' >"$TASK_FILE"
expect deny Edit file_path "$REPO/src/app.ts"
expect deny Bash command 'git checkout -b review-288'
expect pass Bash command 'git fetch origin pull/288/head'
expect pass Bash command 'git show FETCH_HEAD:src/app.ts'
expect pass Write file_path "$tmp/storage/notes.md"

# A change task edits no repo until its intent is found and its steps are in force; its notes go in storage.
printf 'no\nThis change task edits no repo until it is sized.\n' >"$TASK_FILE"
expect deny Edit file_path "$REPO/src/app.ts"
expect deny Bash command 'git commit -m "start"'
expect pass Write file_path "$tmp/storage/notes.md"

# A sized change task, or any other thread, edits as before.
echo yes >"$TASK_FILE"
expect pass Edit file_path "$REPO/src/app.ts"
expect pass Bash command 'git commit -m "fix"'
for c in "rsync -a ~/src/ $REPO/" "cp a.txt $REPO/" 'echo hi > notes.md' "sed -i '' 's/a/b/' src/app.ts" 'git clone https://github.com/x/y'; do
    expect pass Bash command "$c"
done
# An answer the hook cannot read is no "no": the plugin names every thread that may not edit.
echo maybe >"$TASK_FILE"
expect pass Edit file_path "$REPO/src/app.ts"

# When bb answers nothing, a write outside storage fails closed; a write in storage needs no answer.
rm "$TASK_FILE"
expect deny Edit file_path "$REPO/src/app.ts"
expect pass Write file_path "$tmp/storage/drafts.md"

# Outside bb the hook says nothing.
out=$(jq -n --arg p "$REPO/src/app.ts" '{tool_name: "Edit", tool_input: {file_path: $p}}' | env -u BB_THREAD_ID "$hook")
if [[ -z "$out" ]]; then echo "ok    pass  outside bb"; else echo "FAIL  outside bb: $out"; failed=1; fi

exit $failed
