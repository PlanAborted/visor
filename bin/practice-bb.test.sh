#!/usr/bin/env bash
# practice-bb start on a copy of a data folder starts bb on a copy that is inert: no host id or key, no lock or
# runtime record of the daily bb, every provider, routine and outward plugin off with the user's choice that keeps
# it off, the visor plugin's Slack link off, and the source untouched. It runs on the schema of bb 0.52, which keeps the
# user's choice in user_plugin_choices, and of bb 0.51, which keeps it in plugins.enabled_follows_default, and a copy
# with neither fails to start. HOME is a temp dir holding a fake bb, which writes down the data folder as it finds it
# at launch, each user's choice as "choice <plugin> <enabled>", and answers on its port. As a real bb does, it also starts on
# a folder with no records, and on one that holds no user's choice.
# Run: bin/practice-bb.test.sh
set -uo pipefail

practice="$(cd "$(dirname "$0")" && pwd)/practice-bb"
tmp=$(mktemp -d)
export HOME="$tmp/home"
export PRACTICE_PORT=$((39400 + RANDOM % 500 * 2))
# No desktop app, until the case that gives one: the copies below run on the pinned fake bb.
export BB_DESKTOP_APP="$tmp/desktop.app"
trap 'PRACTICE_PORT=$PRACTICE_PORT "$practice" remove > /dev/null 2>&1; rm -rf "$tmp"' EXIT

app="$HOME/.local/share/bb-app/node_modules/bb-app/dist"
mkdir -p "$app" "$tmp/worktree/bb-plugin-visor/node_modules" "$tmp/source"
echo '{}' > "$tmp/worktree/bb-plugin-visor/package.json"
# Its install is fresh, so npm-ready installs nothing: the lock, then the install's own record, no older than it.
echo '{}' > "$tmp/worktree/bb-plugin-visor/package-lock.json"
echo '{}' > "$tmp/worktree/bb-plugin-visor/node_modules/.package-lock.json"
echo 'process.exit(0);' > "$app/bb.js"
cat > "$app/bb-app.js" <<'JS'
const { execFileSync } = require("node:child_process");
const { existsSync, writeFileSync } = require("node:fs");
const { createServer } = require("node:http");
const arg = (name) => process.argv[process.argv.indexOf(name) + 1];
const data = arg("--data-dir");
const db = (sql) => existsSync(`${data}/bb.db`) ? execFileSync("sqlite3", [`${data}/bb.db`, sql]).toString().trim() : "";
const choices = [
  ["sqlite_master where name = 'user_plugin_choices'", "select 'choice ' || plugin_id || ' ' || enabled from user_plugin_choices order by plugin_id"],
  ["pragma_table_info('plugins') where name = 'enabled_follows_default'", "select 'choice ' || id || ' ' || enabled from plugins where enabled_follows_default = 0 order by id"],
].filter(([kept]) => db(`select count(*) from ${kept}`) === "1").map(([, read]) => db(read))[0] ?? "";
writeFileSync(`${data}/at-launch`, [
  ...["host-id", "auth.json", "daemon.lock", "daemon.lock.lock", "bb-app-runtime.json", "desktop-browser-broker.json"].map((file) => `${file} ${existsSync(`${data}/${file}`)}`),
  db("select id || ' ' || enabled from plugins order by id"),
  choices,
  db("select plugin_id || ' ' || value from plugin_settings where key = 'slack' order by plugin_id"),
].join("\n") + "\n");
createServer((_, res) => res.end("bb")).listen(Number(arg("--server-port")), "127.0.0.1");
JS

files="host-id auth.json daemon.lock bb-app-runtime.json desktop-browser-broker.json"
# make_source <schema>: a daily data folder of bb 0.52 or 0.51 in $tmp/source, the user having turned workflows on and
# removed the plugin "removed".
make_source() {
    rm -rf "$tmp/source" && mkdir "$tmp/source"
    for file in $files; do echo daily > "$tmp/source/$file"; done
    mkdir "$tmp/source/daemon.lock.lock"
    sqlite3 "$tmp/source/bb.db" "create table plugin_settings (plugin_id text, key text, value text, primary key (plugin_id, key));
        insert into plugin_settings values ('work', 'slack', '\"{\\\"enabled\\\":true,\\\"mute\\\":[]}\"'), ('work', 'selfReview', 'true'),
            ('visor', 'slack', '\"{\\\"enabled\\\":true,\\\"mute\\\":[]}\"');"
    case "$1" in
        0.52) sqlite3 "$tmp/source/bb.db" "create table plugins (id text primary key, enabled integer not null);
            create table user_plugin_choices (plugin_id text primary key, removed_at integer, enabled integer, updated_at integer not null);
            insert into user_plugin_choices values ('workflows', null, 1, 1), ('removed', 7, null, 7);
            insert into plugins values ('provider-claude-code', 1), ('provider-codex', 1), ('automations', 1), ('scheduled-send', 1),
                ('workflows', 1), ('push-notifications', 1), ('work', 1), ('thread-list', 1), ('removed', 0);" ;;
        0.51) sqlite3 "$tmp/source/bb.db" "create table plugins (id text primary key, enabled integer not null, removed_at integer,
                enabled_follows_default integer not null default 0);
            insert into plugins values ('provider-claude-code', 1, null, 1), ('provider-codex', 1, null, 1), ('automations', 1, null, 1),
                ('scheduled-send', 1, null, 1), ('workflows', 1, null, 0), ('push-notifications', 1, null, 1), ('work', 1, null, 1),
                ('thread-list', 1, null, 1), ('removed', 0, 7, 1);" ;;
        none) sqlite3 "$tmp/source/bb.db" "create table plugins (id text primary key, enabled integer not null);
            insert into plugins values ('provider-claude-code', 1), ('work', 1);" ;;
    esac
}
removed_at() { # the time the user removed the plugin "removed", in the copy's schema
    sqlite3 "$1/bb.db" "select removed_at from user_plugin_choices where plugin_id = 'removed'" 2> /dev/null ||
        sqlite3 "$1/bb.db" "select removed_at from plugins where id = 'removed'"
}

failed=0
check() { # check <label> <condition...>
    local label="$1"
    shift
    if "$@"; then echo "ok    $label"; else echo "FAIL  $label"; failed=1; fi
}

for schema in 0.52 0.51; do
    make_source "$schema"
    before=$(sqlite3 "$tmp/source/bb.db" .dump; (cd "$tmp/source" && cat $files))
    PRACTICE_PORT=$PRACTICE_PORT "$practice" remove > /dev/null 2>&1
    "$practice" start "$tmp/worktree" "$tmp/source" > "$tmp/out" 2>&1
    check "$schema: start on a copy succeeds" [ $? -eq 0 ]
    data=$("$practice" data)
    expected='host-id false
auth.json false
daemon.lock false
daemon.lock.lock false
bb-app-runtime.json false
desktop-browser-broker.json false
automations 0
provider-claude-code 0
provider-codex 0
push-notifications 0
removed 0
scheduled-send 0
thread-list 1
work 1
workflows 0
choice automations 0
choice provider-claude-code 0
choice provider-codex 0
choice push-notifications 0
choice removed 0
choice scheduled-send 0
choice workflows 0
visor "{\"enabled\":false,\"mute\":[]}"
work "{\"enabled\":false,\"mute\":[]}"'
    check "$schema: bb starts on a copy with no host id or key or daily locks, no provider, routine or outward plugin, and Slack off" \
        [ "$(cat "$data/at-launch" 2> /dev/null)" = "$expected" ]
    [ "$failed" -eq 0 ] || { echo "at launch:"; cat "$data/at-launch" "$tmp/out"; }
    check "$schema: the visor plugin's other settings stay" [ "$(sqlite3 "$data/bb.db" "select value from plugin_settings where key = 'selfReview'")" = true ]
    check "$schema: a plugin the user removed stays removed" [ "$(removed_at "$data")" = 7 ]
    check "$schema: the source data folder is untouched" [ "$(sqlite3 "$tmp/source/bb.db" .dump; (cd "$tmp/source" && cat $files))" = "$before" ]

    # A folder copied whole before the inert step existed is made inert by the next start given <data>, whatever its schema.
    "$practice" stop > /dev/null
    [ "$schema" = 0.52 ] || continue
    (cd "$tmp/source" && cp -R $files daemon.lock.lock "$data/")
    sqlite3 "$data/bb.db" "update plugins set enabled = 1 where id != 'removed';
        update user_plugin_choices set enabled = 1;
        update plugin_settings set value = '\"{\\\"enabled\\\":true,\\\"mute\\\":[]}\"' where key = 'slack';"
    "$practice" start "$tmp/worktree" "$tmp/source" > "$tmp/out" 2>&1
    check "$schema: a start given <data> on a full folder copied raw makes it inert" [ "$(cat "$data/at-launch" 2> /dev/null)" = "$expected" ]
    "$practice" stop > /dev/null
done

# A copy runs on the desktop app's bb, the daily one where the laptop has it, and keeps it for its later commands; a
# fresh instance runs on the pinned one.
desktop="$BB_DESKTOP_APP/Contents/Resources/app.asar.unpacked/node_modules/bb-app/dist"
mkdir -p "$desktop" && cp "$app/bb.js" "$desktop/bb.js"
{ echo 'require("node:fs").writeFileSync(`${process.argv[process.argv.indexOf("--data-dir") + 1]}/bb-ran`, "desktop");'; cat "$app/bb-app.js"; } > "$desktop/bb-app.js"
make_source 0.52
"$practice" remove > /dev/null 2>&1
"$practice" start "$tmp/worktree" "$tmp/source" > "$tmp/out" 2>&1
check "a start on a copy runs the desktop app's bb" [ "$(cat "$("$practice" data)/bb-ran" 2> /dev/null)" = desktop ]
"$practice" stop > /dev/null
rm -f "$("$practice" data)/bb-ran"
"$practice" start "$tmp/worktree" > "$tmp/out" 2>&1
check "its next start, given no <data>, runs the desktop app's bb again" [ "$(cat "$("$practice" data)/bb-ran" 2> /dev/null)" = desktop ]
"$practice" remove > /dev/null 2>&1
"$practice" start "$tmp/worktree" > "$tmp/out" 2>&1
data=$("$practice" data)
check "a fresh instance runs the pinned bb" [ ! -e "$data/bb-ran" -a -e "$data/at-launch" ]
"$practice" stop > /dev/null
rm -rf "$BB_DESKTOP_APP"

# A copy whose schema keeps no user's choice cannot be made inert: the start fails, says why, and starts no bb.
make_source none
"$practice" remove > /dev/null 2>&1
"$practice" start "$tmp/worktree" "$tmp/source" > "$tmp/out" 2>&1
check "a start on a copy with no user's choice fails" [ $? -ne 0 ]
check "it says that nothing keeps the copy's plugins off" grep -q "nothing keeps its plugins off" "$tmp/out"
check "it starts no bb" [ ! -e "$("$practice" data)/at-launch" ]

exit "$failed"
