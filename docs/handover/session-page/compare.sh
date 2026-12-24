#!/usr/bin/env bash
# compare.sh - each whole page of a task beside the mockup, and what a script measures as different.
#
#   compare.sh start         start the second visor from nothing on this checkout, with every sample, then compare
#   compare.sh [seed ...]    put this checkout's plugin on the running one, then compare (SEED=1 writes the samples again,
#                            so their ages match the mockup's)
#
# It writes to /tmp/visor-session-page (OUT=<folder>/ names another): cmp/<kind>.png and cmp/<kind>-phone.png (the
# mockup first), m1440.txt and m390.txt. It needs Google Chrome, ImageMagick and the installs of bin/ui-gallery.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; tree="$(cd "$here/../../.." && pwd)"
export OUT="${OUT:-/tmp/visor-session-page/}" PRACTICE_PORT=38970
mkdir -p "$OUT/cmp"; gate="$tree/bin/gate-bb"
if [ "${1:-}" = start ]; then shift; GATE_SAMPLES=kinds "$gate" start "$tree" || exit 1; else
    "$gate" bb plugin build "$tree/bb-plugin-visor" > "$OUT/build.txt" 2>&1 || { tail -20 "$OUT/build.txt"; exit 1; }
    "$gate" bb plugin reload visor > "$OUT/reload.txt" 2>&1 || { tail "$OUT/reload.txt"; exit 1; }
fi
data="$("$tree/bin/practice-bb" data)"
if [ -n "${SEED:-}" ]; then VISOR_SEEDS=kinds python3 -I "$tree/ui-gallery/seed/seed.py" "$PRACTICE_PORT" "$data/seeded.json" "$data/thread-storage" || exit 1; fi
[ -f "$OUT/mock/plan-1440.png" ] || { node "$here/mockup-shots.mjs" "$tree"; node "$here/mockup-shots.mjs" "$tree" calm; }
node "$here/shots.mjs" "$tree" "$data" "$@"
cd "$OUT" || exit 1
pair() {
    magick \( "mock/$1-1440.png" -crop 1360x820+40+132 +repage \) "now-$2-1440.png" -append -resize 1000x "cmp/$1.png" &
    magick \( "mock/$1-390.png" -crop 390x844+0+0 +repage \) "now-$2-390.png" +append "cmp/$1-phone.png" &
}
pair plan heavy-plan; pair built built; pair question interview; pair go go; pair merge x-merge-ready; pair open pulls; pair post replies
pair send message; pair answer understanding; pair agree answer; pair working working; pair waiting waiting-review; pair done merged
pair stopped land-stopped; pair update x-pulls-differs; pair yours your-step; wait
node "$here/measure.mjs" "$tree" "$data" 1440 > m1440.txt 2>&1 & node "$here/measure.mjs" "$tree" "$data" 390 > m390.txt 2>&1 & wait
echo "The pages are in $OUT/cmp, the measures in $OUT/m1440.txt and $OUT/m390.txt"
