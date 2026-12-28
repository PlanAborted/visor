"""Clears the sample day (day.py) of the user's presses, or plays it: bin/gate-bb runs both around seed.py.

    python3 -I play.py clear|play <practice port> <seeded.json> <repos folder>

clear stops each session, empties its queue, brings a closed task back and forgets the merge the stand-in for gh keeps.
play starts each `live` scene, fails or queues what follows it, and sets what a seed's task does not hold: a date a task
is set aside until, an ask looked at, and who holds the test slot. Every thread keeps its id, so an open page stays.
"""
import json, os, stat, sys, time, urllib.request

ACT, PORT, SEEDED, REPOS = sys.argv[1:5]
os.environ["PRACTICE_PORT"] = PORT
# The lines are the user's own: a session that runs this has a thread of its own, which this bb does not know.
os.environ.pop("BB_THREAD_ID", None)
HERE = os.path.dirname(os.path.abspath(__file__))
# python3 -I leaves this folder off the import path.
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
from bbcli import bb, each, listed  # noqa: E402
from seeds import load  # noqa: E402

SEEDS = load()
with open(SEEDED) as f:
    IDS = json.load(f)["threads"]
with open(os.path.join(HERE, "scenes.json")) as f:
    LINES = {name: scene["line"] for name, scene in json.load(f).items()}


def rpc(name, given):
    """One call of the plugin's own rpc, as its pages make it."""
    asked = urllib.request.Request(f"http://127.0.0.1:{PORT}/api/v1/plugins/visor/rpc/{name}", json.dumps(given).encode(), {"content-type": "application/json"})
    with urllib.request.urlopen(asked, timeout=20) as answer:
        return json.load(answer)


def thread(name):
    return bb("thread", "show", IDS[name], json_out=True)["thread"]


def until(name, *statuses):
    """Waits until the thread reads one of these statuses."""
    for _ in range(60):
        if thread(name)["status"] in statuses:
            return
        time.sleep(0.5)
    sys.exit(f"play: {name} never read {' or '.join(statuses)}")


def clear(name):
    now = thread(name)
    if now["archivedAt"]:
        bb("thread", "unarchive", IDS[name])
    for queued in listed(bb("thread", "queue", "list", IDS[name], json_out=True), "queuedMessages"):
        bb("thread", "queue", "delete", IDS[name], queued["id"])
    if now["status"] not in ("idle", "error"):
        bb("thread", "stop", IDS[name])
        until(name, "idle", "error")
    rpc("seen_set", {"threadId": IDS[name], "keys": [], "waits": []})


def play(name):
    seed = SEEDS[name]
    if seed.get("until"):
        rpc("defer_set", {"threadId": IDS[name], "until": seed["until"]})
    if seed.get("seen"):
        asked = [f"question:{each['id']}" for each in seed["task"]["decisions"] if each["status"] == "waiting"]
        rpc("seen_set", {"threadId": IDS[name], "keys": asked, "waits": asked})
    if not seed.get("live"):
        return
    # In full permission bb answers an agent's card by itself: the scene that asks runs in the mode that shows it.
    bb("thread", "tell", IDS[name], LINES[seed["live"]], *(["--permission-mode", "accept-edits"] if seed["live"] == "asks" else []))
    # A message to a held task ends its hold: the record is set again once the scene plays.
    if (seed["task"] or {}).get("hold"):
        until(name, "active")
        bb("visor", "set", IDS[name], json.dumps(seed["task"]))
    if seed["live"] != "fails":
        return
    until(name, "error")
    if seed.get("after"):
        bb("thread", "retry", IDS[name], "--send-at", seed["after"]["retry"], "--reason", seed["after"]["reason"])


def slots():
    """The stand-in for heavy-suite: it names who holds the test slot and who waits for it, and runs any command at once."""
    now = int(time.time())
    shop = os.path.join(REPOS, "shop")
    ran = {"holds": (now - 11 * 60, "npm run test:booking"), "waits": (now - 7 * 60, "npm run test:e2e")}
    named = sorted((seed["slot"], name) for name, seed in SEEDS.items() if seed.get("slot"))
    rows = [("heavy", how, 1, ran[how][0], place, shop, ran[how][1], IDS[name]) for place, (how, name) in enumerate(named, 1)]
    path = os.path.join(REPOS, "heavy-suite")
    with open(path, "w") as out:
        out.write("#!/bin/sh\n[ \"$1\" = --queue ] || exec \"$@\"\ncat <<'ROWS'\n" + "".join("\t".join(map(str, row)) + "\n" for row in rows) + "ROWS\n")
    os.chmod(path, os.stat(path).st_mode | stat.S_IXUSR)


if ACT == "clear":
    each(clear, SEEDS)
    merged = os.path.join(REPOS, "shop", ".git", "stub-gh-merged")
    if os.path.exists(merged):
        os.remove(merged)
else:
    slots()
    each(play, SEEDS)
print(f"{ACT}: {len(SEEDS)} tasks")
