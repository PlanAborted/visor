#!/usr/bin/env bash
# gate-chief-status.sh never sends a chief reply back: the chief's replies of 2026-12-19 that it once refused, and every
# other reply, pass with no output, while the visor plugin's read (bb visor chief claims) still runs on each, so the
# plugin logs its claims. A read that fails passes too, and outside bb nothing runs. The stand-in bb records each read
# and prints the plugin's own check (read/claims.ts) on the chief's thread, with the open tasks those replies spoke of.
# Run: claude/guards/hooks/test/gate-chief-status.test.sh
set -uo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
hook="$here/../gate-chief-status.sh"
plugin="$(cd "$here/../../../../bb-plugin-visor" && pwd)"
stub=$(mktemp -d); trap 'rm -rf "$stub"' EXIT
reads="$stub/reads"
cat > "$stub/claims.ts" <<EOF
import { claimsIn } from "$plugin/read/claims.ts";
const tasks = [
  { id: "thr_a5wuziqwwd", keys: [], title: "Share visor" },
  { id: "thr_yjh2bvm89w", keys: ["SHOP-12"], title: "Fix the gallery's seed pass" },
];
console.log(JSON.stringify(claimsIn(process.argv[2] ?? "", tasks)));
EOF
# A stand-in bb: thr_chief is the chief, whose replies the plugin reads; thr_garbled prints what is no claims;
# thr_down cannot answer. Each call appends its thread to the reads file.
cat > "$stub/bb" <<EOF
#!/bin/sh
[ "\$1 \$2 \$3" = "visor chief claims" ] || exit 1
echo "\$4" >> "$reads"
case "\$4" in
thr_chief) node --import "$plugin/test/support/ts-resolve.mjs" "$stub/claims.ts" "\$5" ;;
thr_garbled) echo "Usage: bb visor chief" ;;
*) echo "bb is not running" >&2; exit 1 ;;
esac
EOF
chmod +x "$stub/bb"
export PATH="$stub:$PATH"
export BB_THREAD_ID=thr_chief

failed=0
expect_pass() { # expect_pass <reply> [stop_hook_active] [read|unread]: no output, exit 0, and the read ran or not
    local reply=$1 again=${2:-false} want=${3:-read} input out code got
    : > "$reads"
    input=$(jq -n --arg m "$reply" --argjson a "$again" '{last_assistant_message: $m, stop_hook_active: $a}')
    # Never a pipe: outside bb the hook exits without reading, and a jq still writing then fails with SIGPIPE (141).
    out=$("$hook" 2>"$stub/stderr" <<<"$input")
    code=$?
    if [[ -s "$reads" ]]; then got=read; else got=unread; fi
    if [[ $code -ne 0 || -n "$out" || "$got" != "$want" ]]; then
        echo "FAIL  exit $code, $got (want $want), output \"${out:0:120}\"  ${reply:0:70}"; failed=1; return
    fi
    echo "ok    pass ($got)  ${reply:0:70}"
}

# The replies it once sent back, cut to the part about the task.
r63844="I approved version 5 of the share-setup plan (@thread:thr_a5wuziqwwd). Deleting the old bb-core repo still waits for your Go."
r63717="Share-setup (@thread:thr_a5wuziqwwd): you had already answered this one before I reached it. The session is now on step 16."
r63245="Nothing new here: the gallery fix task waits for you to copy \`~/.config/.client-words\` (@thread:thr_yjh2bvm89w)."
expect_pass "$r63844"
expect_pass "$r63717"
expect_pass "$r63245"
expect_pass "$r63844" true
expect_pass 'Deleting the old bb-core repo still waits for your Go.

::task{id="thr_a5wuziqwwd"}'
expect_pass "SHOP-12 is next."
# A reply that only quotes a notice's title.
expect_pass 'The notice "SHOP-12 waits on you" is handled.'
# A reply written with ::task lines.
expect_pass 'Nothing new here.

::task{id="thr_yjh2bvm89w"}

::on-you'

# A read that prints no claims, or fails, passes all the same.
BB_THREAD_ID=thr_garbled expect_pass "$r63844"
BB_THREAD_ID=thr_down expect_pass "$r63844"
# A read that fails says why on stderr, never on stdout.
if ! grep -q "claims read failed: bb is not running" "$stub/stderr"; then echo "FAIL  a failed read leaves no reason on stderr"; failed=1; else echo "ok    a failed read says why on stderr"; fi
# Outside bb, and for an empty reply, nothing is read.
BB_THREAD_ID= expect_pass "$r63844" false unread
expect_pass "" false unread

exit $failed
