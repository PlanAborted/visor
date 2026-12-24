"""The samples of a gate: the five journeys the user walks on the second visor bin/gate-bb starts, each a copy of a
gallery seed whose presses are harmless, in the words of the mockup the user approved, so the two can be laid side by side. The command only prints a line, and stub-gh.mjs answers for the pull request.
"""

JOURNEYS = {"approve": "heavy-plan", "judge": "built", "answer": "question", "run": "go", "merge": "x-merge-ready"}
COMMAND = "echo 'Sample run: 18 204 bookings would get a duration. Nothing was written.'"
FACTS = {"changes": "It prints one line. Nothing else changes.", "takes": "a second", "wayBack": "there is nothing to take back.",
         "checks": [{"claim": "It reaches no real system", "proof": "The command is an echo."}]}


BAY = "The receipt names the bay of the bake."
PLAN = {
    "decisions": [
        {"plain": "Who decides that a customer gets money back?", "question": "Who can trigger `POST /refunds/<id>`: a role named in src/roles/**/*.ts, or any staff member?",
         "reason": "a wrong cancel would pay out before anyone can stop it",
         "options": [{"label": "A manager confirms", "effect": "The refund waits until a manager confirms it."},
                     {"label": "Any cancel by the shop", "effect": "Every cancel by staff refunds at once, with no second check."}]},
        {"plain": "Can a customer get back only part of the price?", "question": "Does a partial refund exist?", "reason": "the ticket asks for nothing else",
         "options": [{"label": "Full refunds only", "effect": "Each refund returns the whole price."},
                     {"label": "Staff pick the amount", "effect": "The cancel form gets one more field."}]}],
    "notDoing": ["A refund when the customer cancels", "Store credit instead of money"],
    "doubts": [{"claim": "Stripe needs only the payment's number", "holds": True, "reason": "Its page says the number is enough."},
               {"claim": "The staff app reads the booking again after a cancel", "holds": True, "reason": "It fetches it after each cancel."}],
}
PLAN_RISK = {"reversible": False, "undo": "It sends money back through the live Stripe account. A revert stops new refunds. Money already sent stays sent.",
             "reach": "Every customer whose booking the shop cancels, and the shop's Stripe balance.",
             "unverified": ["If Stripe's test account says when a refund arrived"]}
PLAN_STEPS = [("Add the refunds table", "Applied and undone on a copy of the database."), ("Refund through Stripe when the shop cancels", "A second refund of the same booking is refused."),
              ("Show on the booking where the refund stands", "In the staff app."), ("Refund one real bake on the live account", None)]
PARTS = [("staff-app", "Staff app", "shows the refund", "changed"), ("api", "Shop API", "cancels and refunds", "changed"), ("db", "Database", "a refunds table", "added"), ("stripe", "Stripe", "sends the money back", "untouched")]
REPORT_LINES = ["A second booking for a taken slot is refused", "The form offers the next free slot", "The staff calendar draws a midnight booking on both days"]
REPORT_PROOFS = ["Two browsers booked bay 2 at 23:30, seconds apart, and only the first was kept.", "It offered 00:30 on the same bay, and a press booked it.", "It still draws it on the first day only."]
CHANGED = [("form", "Booking form", "shows the clash", "changed"), ("slots", "Slots service", "reads both days", "changed"), ("base", "Database", "holds the bookings", "untouched")]


def boxes(scope, parts):
    """The parts a sample reaches, as its one C4 view."""
    return [{"level": "container", "scope": scope, "links": [], "elements": [{"id": i, "name": n, "kind": "container", "does": d, "tech": None, "change": c, "oneWay": False} for i, n, d, c in parts]}]


def worded(samples, approved):
    """The plan, the report and the merge, in the mockup's words. `approved` is a plan in force, which the finished work was built on."""
    plan = samples["heavy-plan"]["task"]["plan"]
    body = plan["body"]
    steps = [{**step, "title": title, "check": check} for step, (title, check) in zip(body["steps"], PLAN_STEPS)]
    samples["heavy-plan"]["task"] = {**samples["heavy-plan"]["task"], "plan": {**plan, "body": {**body, **PLAN, "risk": PLAN_RISK, "steps": steps, "structure": boxes("refund on cancel", PARTS),
                                                                                                "realSystems": [real for real in body["realSystems"] if real["step"] == 4]}}}
    task = samples["built"]["task"]
    built = task["built"]
    done = [{**line, "proof": proof} for line, proof in zip(built["body"]["doneWhen"], REPORT_PROOFS)]
    interview = {**task["interview"], "understanding": {**task["interview"]["understanding"], "done": REPORT_LINES}}
    samples["built"]["task"] = {**task, "plan": {**approved, "body": {**approved["body"], "intent": task["intent"], "risk": {**PLAN_RISK, "reversible": True, "undo": "A revert undoes it.", "unverified": []}}}, "interview": interview, "built": {**built, "body": {**built["body"], "doneWhen": done, "unverified": ["The notice for a taken slot, in Safari"], "structure": boxes("a booking over midnight", CHANGED),
                                                                                            "approach": ["The check now reads both days of a booking. Two reviewers read it, and both remarks are fixed."],
                                                                                            "drifts": [{"text": "It also checks bookings that end exactly at midnight", "why": "They sat on two days and clashed unseen."}],
                                                                                            "followUps": ["A booking that runs over two midnights"]}}}
    bay = samples["x-merge-ready"]["task"]
    samples["x-merge-ready"]["task"] = {**bay, "intent": BAY, "interview": {**bay["interview"], "understanding": {**bay["interview"]["understanding"], "purpose": BAY}}}
    return samples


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
    return worded(samples, approved)
