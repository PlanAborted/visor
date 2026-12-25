#!/usr/bin/env bash
# npm-ready installs when node_modules is missing or older than the lock, does nothing when the install is fresh,
# refuses while a process runs in the folder, fails when npm ci fails, and never empties the folder a linked
# node_modules points to. A stub npm on PATH records each call.
# Run: bin/npm-ready.test.sh
set -uo pipefail

ready="$(cd "$(dirname "$0")" && pwd)/npm-ready"
tmp=$(mktemp -d)
holder=""
trap '[ -n "$holder" ] && kill "$holder" 2> /dev/null; rm -rf "$tmp"' EXIT
mkdir -p "$tmp/stub" "$tmp/app"
calls="$tmp/calls"
cat > "$tmp/stub/npm" <<STUB
#!/usr/bin/env bash
echo "\$*" >> "$calls"
[ -n "\${NPM_FAIL:-}" ] && exit 1
[ -d node_modules ] && find node_modules/ -mindepth 1 -delete
mkdir -p node_modules && touch node_modules/.package-lock.json
STUB
chmod +x "$tmp/stub/npm"
export PATH="$tmp/stub:$PATH"
echo '{}' > "$tmp/app/package-lock.json"

failed=0
expect() { # expect <exit> <npm calls> <label>
    local got=$? n
    n=$( [ -f "$calls" ] && wc -l < "$calls" | tr -d ' ' || echo 0)
    rm -f "$calls"
    if [ "$got" = "$1" ] && [ "$n" = "$2" ]; then echo "ok    $3"; else
        echo "FAIL  want exit $1 and $2 npm calls, got exit $got and $n  $3"
        failed=1
    fi
}

"$ready" "$tmp/app" 2> /dev/null
status=$?
grep -q -- "ci .*--include=dev" "$calls" || status=9
(exit "$status")
expect 0 1 "installs the dev packages when node_modules is missing"
"$ready" "$tmp/app" 2> /dev/null
expect 0 0 "does nothing when the install is not older than the lock"
touch -t 202001010000 "$tmp/app/node_modules/.package-lock.json"
"$ready" "$tmp/app" 2> /dev/null
expect 0 1 "installs when the install is older than the lock"
rm -rf "$tmp/app/node_modules"
NPM_FAIL=1 "$ready" "$tmp/app" 2> /dev/null
expect 1 1 "fails when npm ci fails"
# The sleep outlives the kill of its sh, so it holds none of this test's output, which a caller reads until it closes.
sh -c 'sleep 60; :' "$tmp/app/server.js" > /dev/null 2>&1 & holder=$!
"$ready" "$tmp/app" 2> "$tmp/err"
expect 1 0 "refuses while a process runs in the folder"
grep -q "server.js" "$tmp/err"
expect 0 0 "names the process that runs there"
kill "$holder"; wait "$holder" 2> /dev/null; holder=""
rm -rf "$tmp/app/node_modules"
mkdir -p "$tmp/shared/node_modules"
touch -t 202001010000 "$tmp/shared/node_modules/.package-lock.json" "$tmp/shared/node_modules/kept"
ln -s "$tmp/shared/node_modules" "$tmp/app/node_modules"
"$ready" "$tmp/app" 2> /dev/null
status=$?
[ -f "$tmp/shared/node_modules/kept" ] && [ -d "$tmp/app/node_modules" ] && ! [ -L "$tmp/app/node_modules" ] || status=9
(exit "$status")
expect 0 1 "installs into a real folder and keeps the files a linked node_modules points to"
rm "$tmp/app/package-lock.json"
"$ready" "$tmp/app" 2> /dev/null
expect 1 0 "fails when the folder has no lockfile"
exit "$failed"
