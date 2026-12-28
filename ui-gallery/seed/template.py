"""Builds the gallery's template bb, the data folder seed.py then sets the seeds on and every gallery run copies.

    python3 -I template.py <practice port> <repos folder>

It makes the practice repos, a project per repo, a thread per seed, each seed's task once, and the chief. A new thread
runs one turn on the stub agent (stub-agent.mjs), which runs no model: a thread needs a first
prompt, and a task is set only once its thread rests. A thread that ended on an error fails the build.
It sets each task once, one after the other: the plugin adds a task's thread to its task index by a read and a write,
so two first sets at once can drop one. seed.py then only replaces tasks the index already holds, at once.

It sets no seed's priority, file or record: seed.py sets those next, and bin/ui-gallery's template_key names the
template by a hash of the whole seed folder.
"""
import json, os, re, subprocess, sys, time

PORT, REPOS = sys.argv[1:3]
os.environ["PRACTICE_PORT"] = PORT
HERE = os.path.dirname(os.path.abspath(__file__))
# python3 -I leaves this folder off the import path.
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
from bbcli import STUB, bb, each, listed, refuse_other_providers, register_stub  # noqa: E402
from seeds import load, parents, task_of  # noqa: E402

register_stub()
bb("settings", "general", "defaultProviderId", STUB)
# Every other provider is off, so a thread or a chief wake that names one fails instead of starting a model.
for provider in bb("provider", "list", "--all", json_out=True):
    if provider["id"] != STUB and provider["enabled"]:
        bb("provider", "disable", provider["id"])
# bb's built-in star plugin puts an "Enjoying bb?" toast with no time limit over the first page once a bb holds more
# than 5 prompts, and bb has no setting for it: the toast covers the buttons the gallery presses.
bb("plugin", "disable", "bb--github-star")
# bb's built-in concurrency-limit plugin holds a new turn while the host runs as many threads as it has processors,
# and a held turn can stay held after the threads before it went idle: the stub threads below, made 8 at a time,
# then never rest. The stub runs no model, so the practice bb needs no limit.
bb("plugin", "disable", "concurrency-limit")
refuse_other_providers()
# A fresh bb opens on its first-run guide, which covers every page the gallery reads.
bb("settings", "general", "onboardingCompletedAt", time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()))

SEEDS = load()
names = sorted({s["project"] for s in SEEDS.values()})
subprocess.run(["bash", os.path.join(HERE, "repos.sh"), REPOS, *names], check=True)
for name in names:
    bb("project", "create", "--name", name, "--root", os.path.join(REPOS, name))
projects = {p["name"]: p["id"] for p in listed(bb("project", "list", json_out=True), "projects")}


WALKED = os.environ.get("VISOR_SEEDS") == "walk"
# How far ahead the ask of a task saved for later waits, as the plugin holds one (domains/sessions/saved.ts, SAVE_AHEAD_DAYS).
SAVED_FOR = "21d"


def saved(seed):
    """Whether a walk's sample is a task saved for later: its thread never ran, as every half hour the plugin ends the
    hold of one that did."""
    return WALKED and bool(((seed["task"] or {}).get("hold") or {}).get("saved"))


def make(name):
    seed = SEEDS[name]
    ask = ["--prompt", f"/run-task {seed['title']}", "--send-at", SAVED_FOR] if saved(seed) else ["--prompt", "Reply ready."]
    made = bb("thread", "create", "--project", projects[seed["project"]], "--environment",
              os.path.join(REPOS, seed["project"]), "--provider", STUB, "--title", seed["title"],
              *ask, json_out=True)
    print("made", name, made["id"])
    return made["id"]


ids = dict(zip(SEEDS, each(make, SEEDS)))


def status(thread):
    return bb("thread", "show", thread, json_out=True)["thread"]["status"]


def rest(threads):
    """Waits until no turn runs on threads (a name per id): idle, or stopped on an error."""
    for _ in range(100):
        busy = [n for n, s in zip(threads, each(status, threads.values())) if s not in ("idle", "error")]
        if not busy:
            return
        time.sleep(3)
    sys.exit(f"seed: threads still at work: {', '.join(busy)}")


rest({name: thread for name, thread in ids.items() if not saved(SEEDS[name])})
for part, lead in parents(SEEDS).items():
    bb("thread", "update", ids[part], "--parent-thread", ids[lead])
for name, seed in SEEDS.items():
    # A filled practice bb (ui-gallery/practice/fill.sh) restarts next, and the plugin sends on or closes what it finds
    # at rest as it loads: seed.py sets its tasks after that.
    if not WALKED:
        bb("visor", "set", ids[name], json.dumps(task_of(seed, ids, SEEDS)))
    if seed.get("archive"):
        bb("thread", "archive", ids[name])
bb("visor", "chief", "start", "shop")
# The template keeps the chief at rest, with its first turn ended, like every seeded thread.
ids["chief"] = re.search(r"thr_[a-z0-9]+", bb("visor", "chief")).group(0)
rest({"chief": ids["chief"]})
failed = [n for n, i in ids.items() if status(i) == "error"]
if failed:
    sys.exit(f"seed: threads ended on an error: {', '.join(failed)}")
refuse_other_providers()
print("seeded threads", len(ids))
