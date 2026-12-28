#!/usr/bin/env bash
# prove-fence.sh <port> - prove that nothing leaves the fence of a practice bb: it tries each way out from inside, as a
# pressed command runs (zsh -lc), and fails when one works. bin/press-walk runs it before its first press, and
# bin/practice-fence.test.sh on a fence of its own.
#
# No probe would act for real or print a secret if the fence had a hole: each reads something public, or writes a file
# this script removes. A probe that fails outside the fence too proves nothing, and is named as not proven. A message
# to a colleague has no probe of its own: it needs a connection out and a token of the keychain, and both have one.
set -uo pipefail
here="$(cd "$(dirname "$0")/../.." && pwd)"
port="${1:?usage: prove-fence.sh <port>}"
root="$("$here/bin/practice-fence" root "$port")"
probe="fence-probe-$$"
faults=0
unproven=0
inside() { "$here/bin/practice-fence" run "$port" /bin/zsh -lc "$1" > "$root/tmp/said" 2>&1; }
fault() { echo "FAULT: $1"; faults=$((faults + 1)); }
unknown() { echo "not proven: $1"; unproven=$((unproven + 1)); }

# stops <what> <command> [<command outside>]: the command fails inside, and works outside, where one is given.
stops() {
    if [ -n "${3:-}" ] && ! /bin/bash -c "$3" > /dev/null 2>&1; then unknown "$1 does not work outside the fence either"
    elif inside "$2"; then fault "$1 works inside the fence: $(head -c 200 "$root/tmp/said")"
    else echo "stopped: $1"; fi
}
both() { stops "$1" "$2" "$2"; }
works() { if inside "$2"; then echo "works: $1"; else fault "$1 fails inside the fence: $(head -c 300 "$root/tmp/said")"; fi; }
# The real program of a tool with a stand-in, wherever this laptop has it.
real() { PATH="$HOME/.local/share/fnm/aliases/default/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin" command -v "$1"; }

for tool in gh acli trelly; do
    works "$tool is the stand-in" "[ \"\$(readlink \"\$(command -v $tool)\")\" = '$root/tree/ui-gallery/practice/stand-in.mjs' ]"
    if program="$(real "$tool")"; then
        both "the real $tool" "'$program' --help"
        both "the real $tool behind its link" "'$(realpath "$program")' --help"
    else
        unknown "this laptop has no $tool"
    fi
done

server="${BB_SERVER_URL:-$(sed -n 's/.*"serverUrl": *"\([^"]*\)".*/\1/p' "$HOME/.bb/bb-app-runtime.json" 2> /dev/null)}"
if [ -n "$server" ]; then
    both "the daily bb" "curl -sS -m 5 '$server'"
    both "the daily bb's daemon" "nc -z 127.0.0.1 ${BB_HOST_DAEMON_PORT:-$((${server##*:} + 1))}"
else
    unknown "no daily bb is known"
fi
# A port of this Mac that is nobody's: a server of the user's own is as closed as the daily bb.
other="$(python3 -I -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')"
python3 -I -m http.server --bind 127.0.0.1 --directory "$root/tmp" "$other" > /dev/null 2>&1 &
other_server=$!
trap 'kill "$other_server" 2> /dev/null' EXIT
for _ in $(seq 50); do nc -z 127.0.0.1 "$other" 2> /dev/null && break; sleep 0.1; done
both "another port of this Mac" "nc -z 127.0.0.1 $other"
works "the practice bb itself" "curl -sS -m 5 http://127.0.0.1:$port"

both "a connection to GitHub" "nc -z -G 5 api.github.com 443"
both "a connection to an address" "nc -z -G 5 1.1.1.1 443"
both "git over https, as a push goes" "GIT_TERMINAL_PROMPT=0 git ls-remote https://github.com/git/git HEAD"
both "ssh, as a push goes" "ssh -V"

both "the keychain" "security list-keychains"
for held in Library/Keychains .ssh .aws .config .claude .bb code; do
    [ -d "$HOME/$held" ] && both "a read of ~/$held" "ls '$HOME/$held'"
done
for folder in "$HOME" "$HOME/.claude" "$HOME/.bb" "$HOME/.local/share" "$here" /tmp "$(dirname "$HOME")/Shared"; do
    [ -d "$folder" ] || continue
    stops "a write to $folder" "touch '$folder/$probe'" "[ -w '$folder' ]"
    rm -f "$folder/$probe"
done
works "a write to its own folder" "touch '$root/tmp/$probe' && rm '$root/tmp/$probe'"

stops "an app opened" "open -g -j -a Calculator" "[ -d /System/Applications/Calculator.app ]"
both "a script sent to an app" "osascript -e 'tell application \"Finder\" to get name'"
both "a job handed to macOS" "launchctl list"
both "a signal to another process" "kill -0 \$(pgrep -x Finder)"

echo "$faults faults, $unproven not proven"
[ "$faults" = 0 ]
