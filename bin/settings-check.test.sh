#!/usr/bin/env bash
# settings-check fails closed on a private layer link that points to nothing: the layer's profile is lost, never
# read as no layer.
# Run: bin/settings-check.test.sh
set -uo pipefail

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/bin" "$tmp/settings"
cp "$(dirname "$0")/settings-check" "$tmp/bin/"
echo '{}' > "$tmp/settings/default.json"
ln -s "$tmp/gone" "$tmp/layer"
out=$("$tmp/bin/settings-check" 2>&1)
got=$?
if [ "$got" = 1 ] && [[ "$out" == *"points to nothing"* ]]; then
    echo "ok    a layer link to nothing fails"
else
    echo "FAIL  want exit 1 naming the link, got $got: $out"
    exit 1
fi
