#!/usr/bin/env bash
# move-plugin-id moves a fixture bb data folder from the plugin id work to visor: every row, wait, hold, tab, preference
# and path names visor, the linked repo's worktree works from its new folder, a second run changes nothing, a dry run
# writes nothing, a run refuses while a task's session runs a turn, and a tab set bb refuses as stale reads the thread
# once more. bb's CLI is a stand-in that writes the
# fixture's bb.db as bb would, and logs each call.
# Run: bin/move-plugin-id.test.sh
set -uo pipefail

move="$(cd "$(dirname "$0")" && pwd)/move-plugin-id"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
data="$tmp/data"
db="$data/bb.db"

failed=0
check() { # check <label> <condition...>
    local label="$1"
    shift
    if "$@"; then echo "ok    $label"; else echo "FAIL  $label"; failed=1; fi
}
q() { sqlite3 "$db" "$1"; }
same() { [ "$1" = "$2" ] || { echo "      got: $1" >&2; echo "     want: $2" >&2; return 1; }; }
# A dump of every row and of the data folder's files: what a run that changes nothing leaves as it was.
state() { sqlite3 "$db" .dump; (cd "$data" && find . -path ./move-plugin-id -prune -o -name 'bb.db*' -prune -o -print | sort); }

# The stand-in bb: plugin build, install, remove and disable, thread tabs set and settings ui set, on the fixture db.
cat > "$tmp/bb" <<'PY'
#!/usr/bin/env python3
import json, os, sqlite3, sys
args = sys.argv[1:]
with open(os.environ["BB_CALLS"], "a") as log:
    log.write(" ".join(args) + "\n")
db = sqlite3.connect(os.environ["BB_DB"])
if args[:2] == ["plugin", "install"]:
    if os.environ.get("INSTALL_FAILS"):
        sys.exit("the install failed")
    db.execute("insert into plugins values ('visor', 1)")
elif args[:2] == ["plugin", "remove"]:
    # bb deletes the plugin's row, settings and schedules, never its kv.
    for table, column in (("plugins", "id"), ("plugin_settings", "plugin_id"), ("plugin_schedules", "plugin_id")):
        db.execute(f"delete from {table} where {column} = ?", (args[2],))
elif args[:2] == ["plugin", "disable"]:
    db.execute("update plugins set enabled = 0 where id = ?", (args[2],))
elif args[:2] == ["plugin", "enable"]:
    db.execute("update plugins set enabled = 1 where id = ?", (args[2],))
elif args[:3] == ["thread", "tabs", "set"]:
    revision = int(args[args.index("--expected-revision") + 1])
    # An open thread in bb that changes its tabs after the move read them, before its first set.
    if os.environ.get("TABS_CHANGE") and open(os.environ["BB_CALLS"]).read().count("thread tabs set ") == 1:
        db.executescript(os.environ["TABS_CHANGE"])
    # A thread whose tabs change again before every set.
    if os.environ.get("TABS_ALWAYS_CHANGE") == args[3]:
        db.execute("update thread_tabs set revision = revision + 1 where thread_id = ?", (args[3],))
        db.commit()
    stored = db.execute("select revision from thread_tabs where thread_id = ?", (args[3],)).fetchone()[0]
    if stored != revision:
        sys.exit("Error: HTTP 409: Thread tabs changed on another client")
    ids = [tab["id"] for tab in json.loads(args[args.index("--tabs-json") + 1])]
    if len(ids) != len(set(ids)):
        sys.exit("Error: Duplicate tab id")
    db.execute("update thread_tabs set tabs_json = ?, revision = revision + 1 where thread_id = ?",
               (args[args.index("--tabs-json") + 1], args[3]))
elif args[:3] == ["settings", "ui", "set"]:
    value = args[4] if args[4].startswith("[") else json.dumps(args[4])
    db.execute("update ui_preferences set value_json = ?, revision = revision + 1 where key = ?", (value, args[3]))
elif args[:2] != ["plugin", "build"]:
    sys.exit(f"the stand-in bb has no {' '.join(args)}")
db.commit()
PY
chmod +x "$tmp/bb"
export BB_DB="$db" BB_CALLS="$tmp/calls"

# The plugin the move installs: npm-ready finds its install fresh.
plugin="$tmp/bb-plugin-visor"
mkdir -p "$plugin/node_modules"
echo '{}' > "$plugin/package-lock.json"
echo '{}' > "$plugin/node_modules/.package-lock.json"

# A repo linked to task thr_a, its worktree in the plugin's data folder, and the task's own worktree, whose
# settings.local.json names it.
make_fixture() {
    rm -rf "$data" "$tmp/source" "$tmp/own" "$tmp/calls"
    old="$data/plugins/work"
    mkdir -p "$old/host-data/tasks/thr_a" "$tmp/own/.claude"
    echo decisions > "$old/data.db"
    git -c init.defaultBranch=main init -q "$tmp/source"
    git -C "$tmp/source" -c user.email=t@t -c user.name=t commit -q --allow-empty -m first
    git -C "$tmp/source" worktree add -q -b thr_a "$old/host-data/tasks/thr_a/source"
    printf '{"permissions":{"additionalDirectories":["%s/host-data/tasks/thr_a/source"]}}\n' "$old" > "$tmp/own/.claude/settings.local.json"
    # A worktree copied from another data folder, as a practice bb's copy holds: its repo records the other folder.
    rm -rf "$tmp/daily"
    git -C "$tmp/source" worktree add -q -b thr_c "$tmp/daily/thr_c/source"
    mkdir -p "$old/host-data/tasks/thr_c" && cp -R "$tmp/daily/thr_c/source" "$old/host-data/tasks/thr_c/source"
    sqlite3 "$db" "
        create table plugins (id text primary key, enabled integer);
        create table plugin_kv (plugin_id text, key text, value text, updated_at integer, primary key (plugin_id, key));
        create table plugin_settings (plugin_id text, key text, value text, updated_at integer, primary key (plugin_id, key));
        create table plugin_schedules (plugin_id text, name text, cron text, primary key (plugin_id, name));
        create table environments (id text primary key, path text, held_by text);
        create table threads (id text primary key, status text, origin_plugin_id text, environment_id text);
        create table queued_thread_messages (id text primary key, origin_plugin_id text, waiting_on text, wait_holder text,
            check (wait_holder is (case when json_extract(waiting_on, '\$.kind') = 'plugin'
                then 'plugin:' || json_extract(waiting_on, '\$.pluginId') else null end)));
        create table pending_interactions (id text primary key, plugin_id text);
        create table thread_plugin_metadata (thread_id text, plugin_id text, metadata_json text, primary key (thread_id, plugin_id));
        create table thread_tabs (thread_id text primary key, tabs_json text, revision integer);
        create table ui_preferences (key text primary key, value_json text, revision integer);
        insert into plugins values ('work', 1), ('bb--git', 1);
        insert into plugin_kv values
            ('work', 'chief', '{\"threadId\":\"thr_chief\"}', 1),
            ('work', 'index:open', '[\"thr_a\"]', 1),
            ('work', 'task:thr_a', '{\"repos\":[{\"name\":\"source\",\"path\":\"$old/host-data/tasks/thr_a/source\",\"base\":\"origin/main\"}],\"hold\":{\"how\":\"stopped\"},\"land\":{\"state\":\"landed\"},\"note\":\"the plugins/work/rpc route\"}', 1),
            ('work', 'records', '{\"db\":\"$old/data.db\",\"folder\":\"$old\",\"other\":\"$data/plugins/workflows/x\"}', 1),
            ('bb--git', 'k', 'kept', 1);
        insert into plugin_settings values ('work', 'projects', '{}', 1), ('bb--git', 'k', 'kept', 1);
        insert into plugin_schedules values ('work', 'pulls', '* * * * *'), ('bb--git', 'k', '* * * * *');
        insert into environments values ('env_a', '$tmp/own', 'plugin:work'), ('env_b', '/elsewhere', null);
        insert into threads values ('thr_chief', 'idle', 'work', null), ('thr_a', 'idle', 'work', 'env_a'), ('thr_b', 'idle', null, 'env_b');
        insert into queued_thread_messages values
            ('q_wait', 'work', '{\"kind\":\"plugin\",\"pluginId\":\"work\"}', 'plugin:work'),
            ('q_busy', 'work', '{\"kind\":\"thread-busy\"}', null),
            ('q_other', null, '{\"kind\":\"plugin\",\"pluginId\":\"bb--git\"}', 'plugin:bb--git');
        insert into pending_interactions values ('pi_a', 'work');
        insert into thread_plugin_metadata values ('thr_a', 'work', '{}');
        insert into thread_tabs values
            ('thr_a', '[{\"id\":\"plugin-fixed:bb--git:diff\",\"kind\":\"plugin-fixed\",\"pluginId\":\"bb--git\",\"tabId\":\"diff\"},{\"id\":\"plugin-fixed:work:chief\",\"kind\":\"plugin-fixed\",\"pluginId\":\"work\",\"tabId\":\"chief\"}]', 3),
            ('thr_b', '[{\"id\":\"plugin-fixed:bb--git:diff\",\"kind\":\"plugin-fixed\",\"pluginId\":\"bb--git\",\"tabId\":\"diff\"}]', 1);
        insert into ui_preferences values
            ('sidebar.threadListProvider', '\"work/tasks\"', 1),
            ('sidebar.pluginPanelOrder', '[\"__bb__/new-thread\",\"work/overview\",\"work/reviews\"]', 1),
            ('sidebar.visiblePluginPanels', '[\"work/overview\"]', 1),
            ('sidebar.other', '\"workflows/x\"', 1);"
}
run() { "$move" --data "$data" --bb "$tmp/bb" --plugin "$plugin" "$@" > "$tmp/out" 2>&1; }
# refused <label> <sql that makes the fixture busy>: an apply on the fixture refuses, says why, and moves nothing.
refused() {
    make_fixture
    q "$2"
    local before
    before=$(state)
    run --apply
    check "an apply while $1 exits 75, the move waits" [ $? -eq 75 ]
    check "it says $1" grep -q "$3" "$tmp/out"
    check "its refusal says a thread runs, which a caller tries again" grep -q "^Refused while a thread runs" "$tmp/out"
    check "it moves nothing while $1" same "$(state)" "$before"
}
refused "the chief runs a turn" "update threads set status = 'active' where id = 'thr_chief'" "thr_chief is active"
refused "a task waits to start its first turn" "update threads set status = 'pending' where id = 'thr_a'" "thr_a is pending"
refused "a task lands" "update plugin_kv set value = json_set(value, '\$.land.state', 'landing') where key = 'task:thr_a'" "thr_a is landing"
refused "a Built check runs" "update plugin_kv set value = json_set(value, '\$.checking', json('{\"state\":\"running\"}')) where key = 'task:thr_a'" "thr_a runs its Built check"
refused "the chief's record is gone" "delete from plugin_kv where key = 'chief'; update threads set status = 'active' where id = 'thr_a'" "thr_a is active"

make_fixture
q "insert into plugin_kv values ('visor', 'tool-names', '\"visor_\"', 1), ('work', 'tool-names', '\"visor_\"', 1)"
run --apply
check "an apply where visor already holds a record work holds fails" [ $? -ne 0 ]
check "it names the record" grep -q "plugin_kv:tool-names" "$tmp/out"
check "it rolls nothing half: work keeps its records" same "$(q "select count(*) from plugin_kv where plugin_id = 'work'")" 5

make_fixture
mkdir -p "$data/plugins/visor" && echo stray > "$data/plugins/visor/x"
run --apply
check "an apply where both folders hold files fails" [ $? -ne 0 ]
check "it says so" grep -q "both .* hold files" "$tmp/out"
rm -rf "$data/plugins/visor"

# A run stopped mid-way (its install failed) goes on where it stopped at the next run.
make_fixture
mkdir -p "$data/plugins/visor"
INSTALL_FAILS=1 run --apply
check "a run whose install fails exits non-zero" [ $? -ne 0 ]
check "its rows and folder moved before" same "$(q "select count(*) from plugin_kv where plugin_id = 'visor'"):$([ -d "$data/plugins/work" ] && echo old || echo moved)" "4:moved"
run --apply
check "the next run finishes the move" [ $? -eq 0 ] || cat "$tmp/out"
check "it installed visor and removed work" same "$(q "select group_concat(id) from (select id from plugins order by id)")" "bb--git,visor"
check "the tabs moved at the next run" same "$(q "select json_extract(tabs_json, '\$[1].pluginId') from thread_tabs where thread_id = 'thr_a'")" visor

# An open thread changes its tabs between the move's read and its set: the set reads the thread once more.
make_fixture
TABS_CHANGE="update thread_tabs set revision = 5, tabs_json = json_insert(tabs_json, '\$[#]',
    json('{\"id\":\"plugin-fixed:work:plan\",\"kind\":\"plugin-fixed\",\"pluginId\":\"work\",\"tabId\":\"plan\"}'))
    where thread_id = 'thr_a'" run --apply
check "a run whose tabs changed after its read exits 0" [ $? -eq 0 ] || cat "$tmp/out"
check "it says it set the thread again on the new revision" grep -q "thr_a: its tabs changed since revision 3, set again on revision 5" "$tmp/out"
check "the thread's tabs, the new one too, name visor" same "$(q "select revision || ' ' || json_extract(tabs_json, '\$[1].id') || ' ' || json_extract(tabs_json, '\$[2].id') from thread_tabs where thread_id = 'thr_a'")" "6 plugin-fixed:visor:chief plugin-fixed:visor:plan"

make_fixture
TABS_CHANGE="update thread_tabs set revision = 5, tabs_json = '[]' where thread_id = 'thr_a'" run --apply
check "a run whose thread dropped the plugin's tabs exits 0" [ $? -eq 0 ] || cat "$tmp/out"
check "it says there is nothing to move" grep -q "thr_a: its tabs changed and no longer name work" "$tmp/out"
check "it leaves the thread's tabs as bb holds them" same "$(q "select revision || ' ' || tabs_json from thread_tabs where thread_id = 'thr_a'")" "5 []"

# A thread that opened the plugin's tab under the new id beside the old one keeps one of them.
make_fixture
q "update thread_tabs set tabs_json = json_insert(tabs_json, '\$[#]', json('{\"id\":\"plugin-fixed:visor:chief\",\"kind\":\"plugin-fixed\",\"pluginId\":\"visor\",\"tabId\":\"chief\"}')) where thread_id = 'thr_a'"
run --apply
check "a thread holding a tab under both ids moves" [ $? -eq 0 ] || cat "$tmp/out"
check "it keeps the tab once, in the old one's place" same "$(q "select group_concat(json_extract(value, '\$.id'), ' ') from thread_tabs, json_each(tabs_json) where thread_id = 'thr_a'")" "plugin-fixed:bb--git:diff plugin-fixed:visor:chief"

make_fixture
TABS_ALWAYS_CHANGE=thr_a run --apply
check "a thread refused as stale twice fails the run" [ $? -ne 0 ]
check "it names bb's refusal" grep -q "thr_a .*HTTP 409" "$tmp/out"
check "it set the thread twice, never more" same "$(grep -c '^thread tabs set thr_a' "$tmp/calls")" 2

make_fixture
before=$(state)
run
check "a dry run exits 0" [ $? -eq 0 ]
check "a dry run writes no row, file or log, and calls no bb" same "$(state)" "$before"
check "a dry run writes no log" [ ! -e "$data/move-plugin-id" ]
check "a dry run calls no bb" [ ! -e "$tmp/calls" ]
check "a dry run names each phase" grep -q "Move the tabs of 1 threads" "$tmp/out"

q "update threads set status = 'active' where id = 'thr_a'"
before=$(state)
run --apply
check "a run while a task's session runs a turn fails" [ $? -ne 0 ]
check "it names the thread" grep -q "thr_a is active" "$tmp/out"
check "it moves nothing" same "$(state)" "$before"
q "update threads set status = 'idle' where id = 'thr_a'"

run --apply
check "the move exits 0" [ $? -eq 0 ] || cat "$tmp/out"
check "no row names work" same "$(q "select (select count(*) from plugin_kv where plugin_id = 'work') + (select count(*) from plugin_settings where plugin_id = 'work')
    + (select count(*) from plugin_schedules where plugin_id = 'work') + (select count(*) from threads where origin_plugin_id = 'work')
    + (select count(*) from queued_thread_messages where origin_plugin_id = 'work' or wait_holder = 'plugin:work')
    + (select count(*) from pending_interactions where plugin_id = 'work') + (select count(*) from thread_plugin_metadata where plugin_id = 'work')
    + (select count(*) from environments where held_by = 'plugin:work') + (select count(*) from plugins where id = 'work')")" 0
check "every record moved to visor, with its value" same "$(q "select key from plugin_kv where plugin_id = 'visor' order by key")" "$(printf 'chief\nindex:open\nrecords\ntask:thr_a')"
check "the settings and schedules moved, so removing work deleted none" same "$(q "select key from plugin_settings where plugin_id = 'visor'"):$(q "select name from plugin_schedules where plugin_id = 'visor'")" "projects:pulls"
check "the chief's and the task's threads name visor" same "$(q "select id || ' ' || origin_plugin_id from threads where origin_plugin_id is not null order by id")" "$(printf 'thr_a visor\nthr_chief visor')"
check "a wait on the plugin moved with its holder" same "$(q "select json_extract(waiting_on, '\$.pluginId') || ' ' || wait_holder from queued_thread_messages where id = 'q_wait'")" "visor plugin:visor"
check "the hold on the environment names visor" same "$(q "select held_by from environments where id = 'env_a'")" "plugin:visor"
check "the other plugins' rows stay" same "$(q "select count(*) from plugin_kv where plugin_id = 'bb--git'")$(q "select wait_holder from queued_thread_messages where id = 'q_other'")" "1plugin:bb--git"
check "the task's record keeps its hold and landing" same "$(q "select json_extract(value, '\$.hold.how') || ' ' || json_extract(value, '\$.land.state') from plugin_kv where key = 'task:thr_a'")" "stopped landed"
check "the paths in the records name the new folder" same "$(q "select json_extract(value, '\$.repos[0].path') from plugin_kv where key = 'task:thr_a'"):$(q "select json_extract(value, '\$.db') from plugin_kv where key = 'records'")" "$data/plugins/visor/host-data/tasks/thr_a/source:$data/plugins/visor/data.db"
check "a path that ends at its quote moves, and a folder that only starts the same stays" same "$(q "select json_extract(value, '\$.folder') || ' ' || json_extract(value, '\$.other') from plugin_kv where key = 'records'")" "$data/plugins/visor $data/plugins/workflows/x"
check "a text that only holds plugins/work stays" same "$(q "select json_extract(value, '\$.note') from plugin_kv where key = 'task:thr_a'")" "the plugins/work/rpc route"
check "the data folder moved whole" [ ! -e "$data/plugins/work" ] && [ "$(cat "$data/plugins/visor/data.db")" = decisions ]
check "the linked repo's worktree works from its new folder" git -C "$data/plugins/visor/host-data/tasks/thr_a/source" status --short
check "its repo lists the new path" grep -q "$data/plugins/visor/host-data/tasks/thr_a/source" <<< "$(git -C "$tmp/source" worktree list)"
check "a worktree its repo records in another folder is skipped" grep -q "Skip $data/plugins/visor/host-data/tasks/thr_c/source: its repo records it at" "$tmp/out"
check "its repo still records the other folder" grep -q "$tmp/daily/thr_c/source" <<< "$(git -C "$tmp/source" worktree list)"
check "the task's settings.local.json names the new folder" grep -q "plugins/visor/host-data" "$tmp/own/.claude/settings.local.json"
check "the tab names visor through bb's CLI, at its revision" same "$(q "select revision || ' ' || json_extract(tabs_json, '\$[1].id') || ' ' || json_extract(tabs_json, '\$[1].pluginId') from thread_tabs where thread_id = 'thr_a'")" "4 plugin-fixed:visor:chief visor"
check "a thread with no tab of the plugin is not set" same "$(q "select revision from thread_tabs where thread_id = 'thr_b'")" 1
check "the sidebar's preferences name visor" same "$(q "select value_json from ui_preferences where key like 'sidebar.%' order by key")" "$(printf '%s\n' '"workflows/x"' '["__bb__/new-thread","visor/overview","visor/reviews"]' '"visor/tasks"' '["visor/overview"]')"
check "bb disabled work, installed visor, then removed work" same "$(grep -E '^plugin (disable|install|remove)' "$tmp/calls" | cut -d' ' -f1-2)" "$(printf 'plugin disable\nplugin install\nplugin remove')"
check "the run kept a backup of bb.db" [ -n "$(ls "$data" | grep 'bb.db.before-visor-')" ]
check "the log names each changed item" grep -q '"phase": "thread_tabs", "at": [0-9]*, "thread": "thr_a"' "$data"/move-plugin-id/*-apply.ndjson
check "the report says it moved" grep -q '^Moved' "$data"/move-plugin-id/*-apply.md

before=$(state)
rm "$tmp/calls"
run --apply
check "a second run exits 0" [ $? -eq 0 ] || cat "$tmp/out"
check "a second run changes nothing" same "$(state)" "$before"
check "a second run calls only no bb write" [ ! -e "$tmp/calls" ] || cat "$tmp/calls"
check "a second run keeps no second backup" same "$(ls "$data" | grep -c 'bb.db.before-visor-')" 1

exit $failed
