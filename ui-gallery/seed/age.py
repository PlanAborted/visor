"""Moves every time the visor plugin holds in a copy of the seeded template by the template's age, so a gallery run
reads each task, wait and record as old as it was when seed.py set it.

    python3 -I age.py <bb.db of the copy> <epoch ms the template was seeded>

Only the visor plugin's rows of plugin_kv hold task data. Each value is JSON, and a value that is not stops the run.
"""
import json, os, sqlite3, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
# python3 -I leaves this folder off the import path.
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
from seeds import shifted  # noqa: E402

DB, SEEDED_AT = sys.argv[1], int(sys.argv[2])
ms = int(time.time() * 1000) - SEEDED_AT
db = sqlite3.connect(DB)
with db:
    for key, value in db.execute("select key, value from plugin_kv where plugin_id = 'visor'").fetchall():
        db.execute("update plugin_kv set value = ? where plugin_id = 'visor' and key = ?",
                   (json.dumps(shifted(json.loads(value), ms), separators=(",", ":"), ensure_ascii=False), key))
print(f"aged the seeds by {ms // 60_000} min")
