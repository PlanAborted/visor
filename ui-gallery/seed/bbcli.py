"""The bb commands template.py and seed.py share. A script points them at its practice bb first:

    os.environ["PRACTICE_PORT"] = <practice port>

Each runs through bin/practice-bb bb, so the CLI is the practice bb's own version, never the desktop app's.
"""
import json, os, subprocess, sys
from concurrent.futures import FIRST_EXCEPTION, ThreadPoolExecutor, wait

HERE = os.path.dirname(os.path.abspath(__file__))
PRACTICE_BB = os.path.join(HERE, "..", "..", "bin", "practice-bb")
# The stub agent is bb's default provider, so the chief runs on it too.
STUB = "acp-stub"


def bb(*args, json_out=False):
    # The failure is one line, as bin/ui-gallery's report names a failed setup step by its last error line.
    out = subprocess.run([PRACTICE_BB, "bb", *args, *(["--json"] if json_out else [])], capture_output=True, text=True)
    if out.returncode != 0:
        sys.exit(f"seed: bb {' '.join(args[:3])} failed: {' '.join((out.stderr or out.stdout).split())[:400]}")
    return json.loads(out.stdout) if json_out else out.stdout


def each(do, items):
    """Runs do on every item, 8 at a time, and gives back the results in order; a failed bb command stops the seed,
    and the items not started yet never start."""
    with ThreadPoolExecutor(8) as pool:
        futures = [pool.submit(do, item) for item in items]
        wait(futures, return_when=FIRST_EXCEPTION)
        failed = next((f.exception() for f in futures if f.done() and not f.cancelled() and f.exception()), None)
        if failed:
            pool.shutdown(cancel_futures=True)
            raise failed
        return [future.result() for future in futures]


def listed(data, key):
    return data if isinstance(data, list) else data.get(key, [])


def register_stub():
    """Registers stub-agent.mjs as provider acp-stub. The stub's path is this checkout's, while the template is shared
    by every checkout whose template holds the same, so each run registers it again."""
    bb("plugin", "config", "provider-acp", "set", "customAgents",
       json.dumps([{"id": STUB.removeprefix("acp-"), "displayName": "Stub", "command": "node",
                    "args": [os.path.join(HERE, "stub-agent.mjs")]}]))


def refuse_other_providers():
    """Stops the seed when a thread of this bb runs on another provider than the stub: a check runs no model."""
    threads = listed(bb("thread", "list", "--include-archived", "--include-hidden", json_out=True), "threads")
    others = [f"{t['title']} ({t['providerId']})" for t in threads if t["providerId"] != STUB]
    if others:
        sys.exit(f"seed: threads on another provider than the stub: {', '.join(others)}")
