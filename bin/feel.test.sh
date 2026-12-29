#!/usr/bin/env bash
# feel: the page is watched right and a row says what was seen (the node tests of ui-gallery/feel), a wrong name opens no
# practice bb, and a bb that feel opened is deleted whatever the run ends in, while one it was given stays. With no
# room for a bb it says so.
# The practice bb and Playwright are stand-ins here.
# Run: bin/feel.test.sh
set -uo pipefail

here="$(cd "$(dirname "$0")/.." && pwd)"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
fails=0
is() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1: $2, not $3"; fails=$((fails + 1)); fi; }

mkdir -p "$tmp/ui-gallery/practice" "$tmp/bin" "$tmp/ui-gallery/feel" "$tmp/ui-gallery/node_modules/.bin" "$tmp/root"
cp "$here/bin/feel" "$tmp/bin/"
cp "$here/ui-gallery/feel/journeys.mjs" "$tmp/ui-gallery/feel/"
fake() { printf '#!/usr/bin/env bash\n%s\n' "$2" > "$tmp/$1"; chmod +x "$tmp/$1"; }
fake bin/npm-ready 'exit 0'
fake bin/practice-fence "echo '$tmp/root'"
fake bin/press-walk "echo \"\$*\" >> '$tmp/walks'; [ \"\$1\" = --drop ] || echo 'The practice bb stays at http://127.0.0.1:39998 (press-walk --on 39998)'"
fake ui-gallery/node_modules/.bin/playwright "echo \"\$PRESS_WALK_PORT \$FEEL_ONLY\" >> '$tmp/runs'; exit \$(cat '$tmp/ends')"
export XDG_CACHE_HOME="$tmp/cache"
feel() { rm -f "$tmp/walks" "$tmp/runs"; "$tmp/bin/feel" "$@" > "$tmp/said" 2>&1; }

echo 0 > "$tmp/ends"
feel fold no-such; is "a wrong name is refused" $? 2
is "and opens no bb" "$(cat "$tmp/walks" 2> /dev/null)" ""
feel fold; is "a run that ends well" $? 0
is "opens a bb and deletes it" "$(paste -sd, "$tmp/walks")" "--keep states-stand,--drop 39998"
is "takes the journey named" "$(cat "$tmp/runs")" "39998 fold"
echo 1 > "$tmp/ends"
feel; is "a run with a late press fails" $? 1
is "and deletes its bb" "$(tail -1 "$tmp/walks")" "--drop 39998"
feel --on 39997 fold; is "a port with no practice bb is refused" $? 2
touch "$tmp/root/tasks.json"
fake ui-gallery/practice/prove-fence.sh 'echo "FAULT a way out"; exit 1'
feel --on 39997 fold; is "nothing is pressed in a bb whose fence is open" "$?, $(cat "$tmp/runs" 2> /dev/null)" "1, "
fake ui-gallery/practice/prove-fence.sh 'exit 0'
feel --on 39997 fold; is "a bb it was given is pressed" "$(cat "$tmp/runs")" "39997 fold"
is "a bb it was given stays" "$(cat "$tmp/walks" 2> /dev/null)" ""
fake bin/press-walk 'echo "4 fenced bbs run already"; exit 1'
feel fold; is "with no room for a bb it fails" $? 1
is "says why, and keeps no run of it" "$(head -1 "$tmp/said"), $(ls "$tmp/cache/feel" | wc -l | tr -d ' ') runs" "4 fenced bbs run already, 4 runs"

for old in 01 02 03 04 05 06 07 08 09 10 11 12; do mkdir -p "$tmp/cache/feel/200001$old-000000-999999"; done
feel fold; is "a run that measured nothing takes no place" "$(ls "$tmp/cache/feel" | wc -l | tr -d ' ')" 16
fake bin/press-walk "[ \"\$1\" = --drop ] || echo 'The practice bb stays at http://127.0.0.1:39998 (press-walk --on 39998)'"
fake ui-gallery/node_modules/.bin/playwright 'touch "$PRESS_WALK_OUT/results.json"'
feel fold; is "one that measured leaves the newest 10" "$(ls "$tmp/cache/feel" | wc -l | tr -d ' ')" 10

node --test "$here"/ui-gallery/feel/*.test.mjs || fails=$((fails + 1))
[ "$fails" = 0 ] || exit 1
