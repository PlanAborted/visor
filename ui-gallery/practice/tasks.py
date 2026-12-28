"""Writes each sample of a filled practice bb as ui-gallery/walk.mjs reads it, by the sample's name: its thread, title and record.

    python3 -I tasks.py <seeded.json> <tasks.json>

The record is the one seed.py set, so a walk sets it again before a press that would change it.
"""
import json, os, sys

SEEDED, OUT = sys.argv[1:3]
# python3 -I leaves the seed folder off the import path.
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "seed"))
sys.dont_write_bytecode = True
from seeds import load, task_of  # noqa: E402

SEEDS = load()
with open(SEEDED) as f:
    ids = json.load(f)["threads"]
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "seed", "scenes.json")) as f:
    lines = {name: scene["line"] for name, scene in json.load(f).items()}
KEPT = ("title", "project", "archive", "live", "until", "seen", "state")
tasks = {name: {**{key: seed[key] for key in KEPT if key in seed}, "thread": ids[name], "task": task_of(seed, ids, SEEDS), "line": lines.get(seed.get("live"))}
         for name, seed in SEEDS.items()}
with open(OUT, "w") as out:
    json.dump(tasks, out)
