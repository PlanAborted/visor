"""Sets the seeds on the template bb template.py built, once per template: one task per state a surface can show.

    python3 -I seed.py <practice port> <seeded.json> <thread storage folder>

It writes seeded.json: the projects, each seed's project, thread and panes, and the chief's thread. A seed's files (an answer's
draft) go to <thread storage folder>/<its thread>, the folder bb reads them from.

Each gallery run copies the template and moves its times to the run's now (age.py). It runs no turn: each seed's thread and the
chief are the template's, found by project and title, and a seed the template lacks stops the run.
The chief reads every thread, so no task is put under it, and no seed wakes it.
The bb commands of one kind (a task to set, a task to read) run 8 at a time.
"""
import json, os, re, struct, sys, time, zlib

PORT, OUT, STORAGE = sys.argv[1:4]
os.environ["PRACTICE_PORT"] = PORT
# The storage folder sits in the bb's data folder: a folder that is not there is a wrong path, and a draft written
# to it would never reach the pane.
if not os.path.isdir(os.path.dirname(STORAGE)):
    sys.exit(f"seed: no bb data folder at {os.path.dirname(STORAGE)}")
HERE = os.path.dirname(os.path.abspath(__file__))
# python3 -I leaves this folder off the import path.
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
from bbcli import bb, each, listed, refuse_other_providers, register_stub  # noqa: E402
from seeds import load, records, task_of  # noqa: E402


def png(width, height, rgb):
    """A picture of one colour as PNG bytes: a seeded screenshot the Evaluate tab draws."""
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    row = b"\x00" + bytes(rgb) * width
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(row * height)) + chunk(b"IEND", b""))


# The run's bb starts on an inert copy of the template, with every provider off. Once no thread runs on another
# provider than the stub, the stub's provider goes back on: the chief and the seeded threads run on it.
refuse_other_providers()
bb("plugin", "enable", "provider-acp")
register_stub()

SEEDS = load()
projects = {p["name"]: p["id"] for p in listed(bb("project", "list", json_out=True), "projects")}
threads = listed(bb("thread", "list", "--include-archived", json_out=True), "threads")
by_title = {(t["projectId"], t["title"]): t["id"] for t in threads}
archived = {t["id"] for t in threads if t["archivedAt"]}
missing = [n for n, s in SEEDS.items() if (projects.get(s["project"]), s["title"]) not in by_title]
if missing:
    sys.exit(f"seed: the template holds no thread for: {', '.join(missing)}")
ids = {n: by_title[(projects[s["project"]], s["title"])] for n, s in SEEDS.items()}


def set_task(name):
    seed = SEEDS[name]
    bb("visor", "set", ids[name], json.dumps(task_of(seed, ids, SEEDS)))
    if seed.get("priority"):
        bb("visor", "priority", ids[name], seed["priority"])
    # A file is text (a draft), a picture of one colour, or a copy of a picture of this folder, at its path inside the thread's folder.
    for file, content in seed.get("files", {}).items():
        path = os.path.join(STORAGE, ids[name], file)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        picture = isinstance(content, dict)
        with open(path, "wb" if picture else "w") as out:
            out.write(content if not picture else png(*content["png"]) if "png" in content else open(os.path.join(HERE, content["copy"]), "rb").read())
    if seed.get("archive") and ids[name] not in archived:
        bb("thread", "archive", ids[name])


each(set_task, SEEDS)
chief = re.search(r"thr_[a-z0-9]+", bb("visor", "chief"))
if not chief:
    sys.exit("seed: the template holds no chief")
chief = chief.group(0)


def panes(name):
    """The tabs a seed's task reaches as bb stores it, its defaults filled in, by the plugin's rules (the rows of the
    task's list that open a tab, read/workflow.ts), its step count and its Built report's picture count: the gallery
    visits only the seeds that reach a tab it asks for, fails a visit whose tabs differ, fails a Build tab that shows
    fewer steps, and fails an Evaluate tab that, with its folds open, shows another number of pictures. Every task has its list (task); Intent
    opens on every task that is not mechanic; Build once a plan exists or the steps started (taskPaneShows in
    read/move.ts), and on a mechanic task from a Go of the user's; Answer on an answer task once it holds its answer, and
    on a task switched from research, from the link under its list;
    Land once a pull request is drafted or a landing on main started; Message while a drafted one waits."""
    task = json.loads(bb("visor", "show", ids[name]))
    shown = ["task"]
    handed = any(task[part] for part in ("built", "answer", "pulls", "opened", "land"))
    started = task.get("buildStarted") or any(s["state"] != "todo" for s in task["steps"]) or handed
    if task["kind"] == "mechanic":
        if task["decisions"]:
            shown.append("build")
    else:
        shown.append("intent")
        if task["plan"] is not None or started:
            shown.append("build")
    # A stage at work opens its view before it holds anything (TaskPage.tsx): Evaluate while the report's check runs.
    if task["built"] is not None or (task.get("checking") or {}).get("state") == "running":
        shown.append("built")
    if (task["kind"] == "answer" and task["answer"] is not None) or (task["kind"] != "answer" and task.get("replaced")):
        shown.append("answer")
    if task["pulls"] is not None or task["opened"] or task["land"] is not None:
        shown.append("land")
    if (task.get("outgoing") or {}).get("status") == "waiting" and (task.get("hold") or {}).get("how") != "deferred":
        shown.append("message")
    return shown, len(task["steps"]), len(task["built"]["body"]["media"]) if task["built"] else 0


# A sample's own records name its task, so its page can say when the user answered.
own = [{**record, "threadId": ids[n], "task": s["title"], "keys": s["task"].get("keys", [])} for n, s in SEEDS.items() for record in s.get("records", [])]
bb("visor", "record-import", json.dumps(own or records(int(time.time() * 1000))))
refuse_other_providers()
shown = dict(zip(SEEDS, each(panes, SEEDS)))
json.dump({"projects": projects, "seeds": {n: s["project"] for n, s in SEEDS.items()}, "threads": ids, "chief": chief,
           "panes": {n: p for n, (p, _, _) in shown.items()}, "steps": {n: steps for n, (_, steps, _) in shown.items()},
           "pictures": {n: pictures for n, (_, _, pictures) in shown.items()},
           "intentPictures": {n: s["intentPictures"] for n, s in SEEDS.items() if "intentPictures" in s}}, open(OUT, "w"))
print("seeded", len(ids))
