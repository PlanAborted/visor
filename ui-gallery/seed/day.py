"""The second visor's sample day: a task in each group of the list, as many as a real day holds, from the sample bakery.

day() adds to the five journeys of gate.py the tasks at work, waiting, set aside, over and stopped. A seed's `live` names
the scene its session plays (scenes.json, stub-agent.mjs): a scripted stand-in, with no model and no usage. `after` is what follows
the scene: a retry in two hours, as bb queues after a limit. `slot` says who holds the test slot and who waits for it. `until` sets a task aside until a date, `seen` marks its ask
as looked at. No press reaches a real system: gh and heavy-suite are stand-ins too, and a command of day() only prints a line.
"""
from gate import H, M, NOW, agreed, gate, kinds, steps, taken

D = 24 * H


def step_now(task, *said):
    return {**task, "steps": steps(task, *said), "buildStarted": NOW - 5 * H}


def day(seeds):
    tasks = gate(seeds)

    def add(name, of, title, change=None, **more):
        seed = {k: v for k, v in taken(seeds, of).items() if k not in ("working", "slotWait")}
        task = {**seed["task"], **(change or {})}
        # The page's head says the agreed purpose: a task with an intent of its own agreed that one.
        if "intent" in (change or {}) and (task.get("interview") or {}).get("understanding"):
            task["interview"] = {**task["interview"], "ask": title, "understanding": {**task["interview"]["understanding"], "purpose": task["intent"], "done": [task["intent"]]}}
        tasks[name] = {**seed, "title": title, "task": task, **more}
        return tasks[name]

    tasks["question"]["seen"] = True

    # ── Stopped: a landing, a session on an error, and a card of bb's own ──
    add("day-land-stopped", "land-stopped", "Staff calendar view")
    tips = seeds["working"]["task"]
    add("day-failed", "working", "Count the free bakes", {**step_now(tips, ("Count the free bakes per shop", "done", "The count of October matched the till: 214."), ("Show the count to the owner", "doing", "The owner's page shows 214 for October.")),
                                                          "keys": [], "tickets": [], "intent": "The owner sees how many free bakes each shop gave away."}, live="fails")
    add("day-card", "working", "Clean the test bookings", {**step_now(tips, ("List the test bookings", "done", "31 bookings made by staff on staging."), ("Remove them from the report", "doing", "The report counts no test booking.")),
                                                           "keys": [], "tickets": [], "intent": "The report counts only bookings of real customers."}, live="asks")

    # ── Working: several at once, each on another step ──
    add("day-tips", "working", "Add tips at checkout", step_now(tips, ("Add the tip to the payment", "done", "A payment of 20.00 with a 15 percent tip charged 23.00, in test mode."), ("Show the tip choices at checkout", "doing", "The checkout shows four choices at phone width."), ("Show the tip on the receipt", "todo", "The receipt names the tip on a line of its own.")), live="builds")
    flow = seeds["x-steps-12"]["task"]
    add("day-flow", "x-steps-12", "New booking flow", {"steps": [{**{k: v for k, v in step.items() if k not in ("note", "since")}, "state": "doing"} if step["state"] == "waiting" else step for step in flow["steps"]]}, live="tests", slot="holds")
    add("day-credits", "interview-preparing", "Credits on receipts", live="reads")
    add("day-partner", "working", "Partner bookings still found after a customer changes their phone number", {**step_now(tips, ("Read partner bookings by the customer's own number", "doing", "A booking is found after the phone changed."), ("Refuse a partner booking with no customer number", "todo", "It answers with an error.")),
                                                                                                              "keys": ["SHOP-1042"], "tickets": [], "intent": "A customer who changed their phone still finds the booking."}, live="thinks")

    # ── Waiting: a reviewer, the checks, another task, a ticket, a test slot, a limit, and one that is late ──
    queue = seeds["waiting-review"]["task"]
    [shown] = queue["opened"]
    drafted = {**seeds["pulls"]["task"]["pulls"], "status": "approved"}
    # A repo of their own, which no folder holds: the plugin reads GitHub every half hour, and the stand-in for gh answers
    # for the one sample pull request of shop, whose approval would else reach these.
    asked = {**drafted["body"]["pulls"][0], "repo": "store", "title": "[SHOP-33] feat(tv): the queue on the TV page", "reviewers": ["Julia"]}

    def reviewed(number, stage, since, **pull):
        return {"pulls": {**drafted, "body": {"pulls": [asked]}}, "opened": [{**shown, "repo": "store", "number": number, "url": f"https://github.com/demo/store/pull/{number}", "readAt": NOW - 4 * M, **pull}],
                "landTrail": [{"stage": stage, "at": NOW - since}], "phases": [{"phase": "building", "at": NOW - since - D}, {"phase": "building", "at": NOW - since, "on": "others"}]}

    add("day-review", "waiting-review", "Bake queue on the TV", reviewed(371, "review", 3 * H))
    add("day-late", "waiting-review", "Loyalty card in the wallet", {**reviewed(352, "review", 6 * D), "keys": ["SHOP-27"], "tickets": [], "intent": "A customer keeps the loyalty card in the phone's wallet."})
    add("day-checks", "waiting-review", "Block a bay to clean it", {**reviewed(377, "pr-checks", 6 * M, checks="running", review="waiting"), "keys": ["SHOP-55"], "tickets": [], "intent": "Staff block a bay for ten minutes to clean it."})
    add("day-blocked", "working", "Bake time on receipts", {**step_now(tips, ("Show the bake time on the receipt", "waiting", "The receipt names how long the bake took.")), "keys": [], "tickets": [], "intent": "The receipt names how long the bake took."}, waits={"step": 1, "on": "go"})
    ticket_step = step_now(tips, ("Add the footer in French", "done", "The email of a test booking ended with it."), ("Check it on the test shop", "waiting", "A real email ends with the footer."))
    ticket_step["steps"][1].update(note="Jira: Ready for QA", onUser=False, since=NOW - 26 * H, waitsOnTicket={"key": "SHOP-30", "statuses": ["Ready for QA"]})
    add("day-ticket", "waiting-long", "French email footer", {**{k: ticket_step[k] for k in ("steps", "buildStarted")}, "opened": [], "tickets": [{"key": "SHOP-30", "summary": "", "status": "In progress", "url": "https://shop.atlassian.net/browse/SHOP-30", "problem": None, "notTaken": None, "readAt": NOW - 9 * M}]})
    add("day-slot", "slot-wait", "Tip on the receipt", live="waits", slot="waits")
    add("day-limit", "working", "Send the monthly report", {**step_now(tips, ("Gather the month's numbers", "done", "October gave 1,412 bakes."), ("Send the report on the first of the month", "doing", "The owner's test inbox holds it.")),
                                                            "keys": [], "tickets": [], "intent": "The owner gets the month's numbers by email."}, live="fails", after={"retry": "2h", "reason": "Rate limited"})

    # ── For later: put off, put off until a date, paused ──
    add("day-deferred", "deferred", "Points on receipts")
    add("day-saved", "saved", "Stamp card in the app")
    add("day-until", "deferred-press", "Gift card as a PDF", {"hold": None}, until=NOW + 5 * D)
    add("day-paused", "paused", "Drop old coupons", {"hold": {"how": "paused", "by": "user", "why": "After the accounting export.", "at": NOW - 7 * H}})

    # ── Done: today and days ago, on main, merged, answered, and ended with no landing ──
    merged = seeds["merged"]["task"]
    add("day-merged", "merged", "Text the receipt", {"phases": [{"phase": "building", "at": NOW - 40 * H}, {"phase": "landed", "at": NOW - 44 * M}]})
    landed = seeds["landed"]["task"]
    add("day-landed", "landed", "Fix the rounding on receipts", {"land": {**landed["land"], "at": NOW - 3 * D}, "phases": [{"phase": "building", "at": NOW - 4 * D}, {"phase": "landed", "at": NOW - 3 * D}]})
    add("day-answered", "x-answer-agreed", "Compare flours", {"phases": [{"phase": "user", "at": NOW - 2 * D}, {"phase": "building", "at": NOW - 26 * H}]})
    add("day-small", "done-mechanic", "Move the sync ticket to Done")
    add("day-ended", "x-closed", "Dark theme for the lobby TV")
    return tasks


def docs(seeds):
    """The day for the pictures of the docs (../docs.mjs), with the asks a reader meets there: an interview question, an
    intent written back, an answer and a landing. Its command names a made-up database, never this laptop, and is never pressed."""
    tasks = day(seeds)
    # The interview below has the same title, by which seed.py finds a thread.
    del tasks["day-credits"]
    asks = kinds(seeds)
    go = seeds["go"]
    tasks["go"] = {**taken(seeds, "go"), "task": {**go["task"], "decisions": go["task"]["decisions"][:1]}}
    # A page drawn small inside the answer would show in the picture as a strip of it.
    answer = asks["answer"]["task"]
    asks["answer"] = {**asks["answer"], "task": {**answer, "answer": {**answer["answer"], "body": {**answer["answer"]["body"], "mockups": []}}}}
    # The switch reads that the user decides everything, so the accept is theirs.
    landing = {**seeds["x-landing"]["task"]}
    landing["built"] = {**landing["built"], "by": "user"}
    return {**tasks, **{name: asks[name] for name in ("interview", "understanding", "answer")}, "x-landing": {**seeds["x-landing"], "task": landing}}
