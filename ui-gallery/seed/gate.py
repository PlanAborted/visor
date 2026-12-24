"""The samples of a gate: the five journeys the user walks on the second visor bin/gate-bb starts, each a copy of a
gallery seed whose presses are harmless. The command only prints a line, and stub-gh.mjs answers for the pull request.
"""

JOURNEYS = {"approve": "heavy-plan", "judge": "built", "answer": "question", "run": "go", "merge": "x-merge-ready"}
COMMAND = "echo 'Sample run: 18 204 bookings would get a duration. Nothing was written.'"
FACTS = {"changes": "It prints one line. Nothing else changes.", "takes": "a second", "wayBack": "there is nothing to take back.",
         "checks": [{"claim": "It reaches no real system", "proof": "The command is an echo."}]}


def gate(seeds):
    """The five samples, from the gallery's seeds, with no wait on a seed the second visor lacks."""
    samples = {of: {k: v for k, v in seeds[of].items() if k not in ("waits", "priority")} for of in JOURNEYS.values()}
    go = samples[JOURNEYS["run"]]
    asked = next(d for d in go["task"]["decisions"] if d.get("command"))
    approved = seeds["x-plan-light"]["task"]["plan"]
    steps = [{k: s[k] for k in ("title", "owner", "check")} | {"serves": [1]} for s in go["task"]["steps"]]
    plan = {**approved, "body": {**approved["body"], "intent": go["task"]["intent"], "steps": steps}}
    go["task"] = {**go["task"], "plan": plan, "decisions": [{**asked, "terminal": None, "goEnd": None, "command": COMMAND, "reversible": True, "whyNow": "It is the sample of this gate: press it to see how a command runs.",
                                               "go": {**FACTS, "target": {**asked["go"]["target"], "name": "this laptop", "id": "a terminal of the second visor", "read": "hostname"}}, "question": "Run the sample backfill? It only prints a line.",
                                               "options": [{"label": "Go", "effect": "The command prints one line in a terminal, and writes nothing."},
                                                           {"label": "No", "effect": "Nothing runs, and the step waits."}]}]}
    return samples
