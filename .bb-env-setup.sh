#!/usr/bin/env bash
# .bb-env-setup.sh - bb runs it in each new worktree it makes of this repo: it installs the visor plugin's packages and
# proves its SQLite binding loads. A failure fails the worktree, with npm's reason, before any session works there.
# bb runs it with the daemon's environment, whose PATH holds no stable node: fnm's default comes first, as in .zshenv.

set -uo pipefail
export PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH"
plugin=bb-plugin-visor
log="$(mktemp "${TMPDIR:-/tmp}/bb-env-setup.XXXXXX")"
trap 'rm -f "$log"' EXIT

bin/npm-ready "$plugin" > "$log" 2>&1
installed=$?
cat "$log"
[ "$installed" -eq 0 ] || exit 1
if ! loaded="$(cd "$plugin" && node -e "new (require('better-sqlite3'))(':memory:')" 2>&1)"; then
    echo ".bb-env-setup.sh: better-sqlite3 does not load in $plugin:" >&2
    echo "$loaded" >&2
    echo "npm's lines on install scripts:" >&2
    grep -i "install.scripts\|allowScripts" "$log" >&2 || echo "(none)" >&2
    exit 1
fi
echo ".bb-env-setup.sh: the visor plugin's packages are installed and better-sqlite3 loads"
