"""Checks that a stopped template bb holds no saved tabs for any seed's thread, so the gallery's first visit saves each
strip and its strip order check reads the order the plugin's opens gave, never one saved before.

    python3 -I strips.py <template bb.db>
"""
import json, os, sqlite3, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
from seeds import load  # noqa: E402

db = sqlite3.connect(f"file:{sys.argv[1]}?mode=ro", uri=True)
saved = []
for name, seed in load().items():
    row = db.execute("select tt.tabs_json from threads t join projects p on p.id = t.project_id join thread_tabs tt on tt.thread_id = t.id"
                     " where p.name = ? and t.title = ? and t.deleted_at is null", (seed["project"], seed["title"])).fetchone()
    tabs = [tab.get("tabId") or tab.get("kind") for tab in json.loads(row[0])] if row else []
    if tabs:
        saved.append(f"{name} holds {', '.join(tabs)}")
if saved:
    sys.exit(f"strips: the template saved tabs before the gallery's first visit: {'; '.join(saved)}")
