"""The samples of the second visor bin/gate-bb starts, each a copy of a gallery seed in the words, the ages and the
pictures of the mockup the user approved, so the two can be laid side by side.

gate() gives the five journeys the user walks: their presses are harmless, as the command only prints a line and
stub-gh.mjs answers for the pull request. kinds() adds the other kinds of ask and the calm tasks, to look at and never to
press: a message would go to Slack, and stub-gh.mjs refuses to open or post.
"""
import socket
import time

NOW = int(time.time() * 1000)
H, M = 3600_000, 60_000

JOURNEYS = {"approve": "heavy-plan", "judge": "built", "answer": "question", "run": "go", "merge": "x-merge-ready"}
COMMAND = "cd '/tmp' || exit 1\necho 'Sample run: 18 204 bookings would get a duration. Nothing was written.'"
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


# The sample people go by their first name on GitHub, so each reads by it with no people list.
MARIE = {"login": "Marie", "name": "Marie", "avatar": "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 8 8'%3E%3Crect width='8' height='8' fill='%23b5651d'/%3E%3C/svg%3E"}


def ticket(key, status):
    return {"key": key, "summary": "", "status": status, "url": f"https://shop.atlassian.net/browse/{key}", "problem": None, "notTaken": None, "readAt": NOW - 5 * M}


def waiting(task, minutes):
    """The task, on the user since `minutes` ago."""
    return {**task, "phases": [{"phase": "building", "at": NOW - 40 * H}, {"phase": "user", "at": NOW - minutes * M}]}


def agreed(task, purpose, done, **more):
    return {**task["interview"], "understanding": {**task["interview"]["understanding"], "purpose": purpose, "done": done, **more}}


def monday():
    """The last Monday before today, at 10:00."""
    then = time.localtime(NOW / 1000)
    return int(time.mktime((then.tm_year, then.tm_mon, then.tm_mday - (then.tm_wday or 7), 10, 0, 0, 0, 0, -1)) * 1000)


def accepted(at, version=1):
    """The user's yes to a report, as the decision record keeps it."""
    return {"at": at, "kind": "built", "question": "Accept what was built?", "choice": "Accept", "item": f"built:{version}"}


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
    done[2] = {**done[2], "evidence": [{"kind": "seen", "file": "proof/days.png"}]}
    media = [{**built["body"]["media"][0], "caption": "The booking form"}, {"file": "proof/days.png", "caption": "The staff calendar today: the part after midnight is missing"}]
    samples["built"]["files"] = {"proof/clash-before.png": {"copy": "gate-clash-before.png"}, "proof/clash-notice.png": {"copy": "gate-clash-after.png"}, "proof/days.png": {"copy": "gate-days.png"}}
    interview = {**task["interview"], "understanding": {**task["interview"]["understanding"], "done": REPORT_LINES}}
    planned = [{k: step[k] for k in ("title", "owner", "check", "afterLanding") if k in step} | {"serves": [1]} for step in task["steps"]]
    samples["built"]["task"] = {**task, "plan": {**approved, "body": {**approved["body"], "intent": task["intent"], "steps": planned, "risk": {**PLAN_RISK, "reversible": True, "undo": "A revert undoes it.", "reach": "Every customer who books a bay near midnight, and the staff who read the calendar.", "unverified": []}}}, "interview": interview, "built": {**built, "body": {**built["body"], "names": "the double booking fix", "doneWhen": done, "media": media, "unverified": ["The notice for a taken slot, in Safari"], "structure": boxes("a booking over midnight", CHANGED),
                                                                                            "approach": ["The check now reads both days of a booking. Two reviewers read it, and both remarks are fixed."],
                                                                                            "drifts": [{"text": "It also checks bookings that end exactly at midnight", "why": "They sat on two days and clashed unseen."}],
                                                                                            "followUps": ["A booking that runs over two midnights"]}}}
    task = {**samples["built"]["task"], "tickets": [ticket("SHOP-52", "In progress")]}
    samples["built"]["task"] = waiting(task, 12)
    samples["heavy-plan"]["task"] = waiting(samples["heavy-plan"]["task"], 34)
    samples["heavy-plan"]["priority"] = "urgent"
    bay = samples["x-merge-ready"]["task"]
    seen = {"line": 1, "met": True, "proof": "Bay 2 under the time. No line for a walk-in.", "evidence": [{"kind": "seen", "file": "proof/bay.png"}]}
    report = {"kind": "built", "version": 1, "status": "approved", "note": None, "by": "user", "ran": [], "after": [],
              "body": {"outcome": BAY, "names": "the bay on receipts", "doneWhen": [seen], "visible": True, "checks": [], "media": [{"file": "proof/bay.png", "caption": "The receipt with its bay", "new": True}], "reviewedBy": []}}
    samples["x-merge-ready"]["files"] = {"proof/bay.png": {"copy": "gate-bay.png"}}
    samples["x-merge-ready"]["records"] = [accepted(monday())]
    remarks = [("src/receipt.ts:41", "A walk-in has no bay: the line stays empty.", "Fixed: no line for a walk-in.", "The line is left out when there is no bay."),
               ("src/receipt.ts:12", "Take the bay's name from the booking, not from the slot.", "Done: it reads the booking.", "receipt.ts reads booking.bay.")]
    replies = [{"thread": f"PRRT_{n}", "where": where, "comment": comment, "reply": reply, "change": change, "asks": False, "reviewer": MARIE} for n, (where, comment, reply, change) in enumerate(remarks)]
    samples["x-merge-ready"]["task"] = waiting({**bay, "opened": [{**bay["opened"][0], "approvedBy": ["Marie"]}], "intent": BAY, "interview": agreed(bay, BAY, ["A receipt shows its bay"]), "built": report, "tickets": [ticket("SHOP-72", "In review")],
                                                "replies": {"kind": "replies", "version": 1, "status": "approved", "note": None, "kept": [True, True], "described": False, "body": {"repo": "shop", "replies": replies, "description": []}}}, 17)
    return samples


def taken(seeds, name):
    return {k: v for k, v in seeds[name].items() if k not in ("waits", "priority")}


def gate(seeds):
    """The five samples, from the gallery's seeds, with no wait on a seed the second visor lacks."""
    samples = {of: taken(seeds, of) for of in JOURNEYS.values()}
    go = samples[JOURNEYS["run"]]
    asked = next(d for d in go["task"]["decisions"] if d.get("command"))
    approved = seeds["x-plan-light"]["task"]["plan"]
    steps = [{k: s[k] for k in ("title", "owner", "check")} | {"serves": [1]} for s in go["task"]["steps"]]
    plan = {**approved, "body": {**approved["body"], "intent": go["task"]["intent"], "steps": steps}}
    go["task"] = {**go["task"], "plan": plan, "decisions": [{**asked, "terminal": None, "goEnd": None, "command": COMMAND, "reversible": True, "whyNow": "It is the sample of this gate: press it to see how a command runs.",
                                               "go": {**FACTS, "target": {**asked["go"]["target"], "name": "this laptop", "id": socket.gethostname(), "read": "hostname"}}, "question": "Run the sample backfill? It only prints a line.",
                                               "options": [{"label": "Go", "effect": "The command prints one line in a terminal, and writes nothing."},
                                                           {"label": "No", "effect": "Nothing runs, and the step waits."}]}]}
    return worded(samples, approved)


HOURS = [("hours.ts:18", MARIE, "Holidays are not handled: the page says open on Christmas.", "Fixed: the hours now read the holidays table, and Christmas shows Closed.", "The page says Closed on 25 December."),
         ("OpeningHours.tsx:44", {**MARIE, "login": "Julia", "name": "Julia"}, "Use the shared Banner component instead of a new div.", "Done: the hours use Banner with the info tone.", "The old div is gone."),
         ("hours.ts:5", {**MARIE, "login": "copilot-pull-request-reviewer", "name": "Copilot"}, "Should the hours come from the CMS instead of a constant?", "The CMS has no hours field yet. Do you want a ticket to add one, or is the constant fine for now?", None)]
PRICES = [("shop", "[SHOP-36] feat(prices): render the price list as a pdf", "Staff copy the price list by hand to print it for the lobby, and the copy drifts from the till. GET /prices.pdf returns the till's own prices on one A4 page."),
          ("staff-app", "[SHOP-36] feat(prices): add a print button to the price list", "Staff need one press to print the price list. The screen gets a Print button that downloads the PDF.")]
FOUND = [("Stripe takes 1,620.74 for October", "Its price page, on the 1,412 payments of your export."), ("Square takes 1,487.29", "Its price page, on the same payments."),
         ("Online payments cost about the same on both", "232 payments, 4 dollars apart.")]


def steps(task, *said):
    """The task's own steps in the mockup's words: (title, state, proof) each."""
    model = task["steps"][0]
    return [{**{k: v for k, v in model.items() if k not in ("proof", "detail", "repo")}, "title": title, "state": state, **({"proof": proof} if state == "done" else {"check": proof} if proof else {})} for title, state, proof in said]


def kinds(seeds):
    """The five samples, then the kinds of ask and the calm tasks they leave out."""
    samples = gate(seeds)
    more = {name: taken(seeds, name) for name in ("interview", "pulls", "replies", "message", "understanding", "answer", "working", "waiting-review", "merged")}
    first = {name: sample["task"] for name, sample in more.items()}
    task = first["interview"]
    asked = {**task["interview"]["branches"][2], "question": "What should a customer read once their credits are used up?", "why": "It decides whether the receipt also sells more credits. About 40 customers reach zero each month.",
             "take": "An offer: most customers who run out buy again within a week", "rests": ["count", "receipt-today"], "changes": [{"answer": "An offer", "effect": "They read 0 bakes left, and a link to buy more credits.", "rests": [], "isTake": True},
                                             {"answer": "Only the count", "effect": "They read 0 bakes left and nothing else.", "rests": []},
                                             {"answer": "Let each shop choose", "effect": "One more switch in the shop's settings, off to begin with.", "rests": []}]}
    receipt, source, _, expiry = task["interview"]["branches"]
    branches = [{**receipt, "answer": "only the email, as the printer goes away in March."}, {**source, "title": "The shop already counts the bakes left", "answer": "in credits.ts."}, asked, {**expiry, "title": "Show the end date"}]
    more["interview"]["task"] = {**waiting(task, 3), "grounding": seeds["interview-grounded"]["task"]["grounding"], "brief": {**seeds["interview-briefed"]["task"]["brief"], "build": "A customer reads on the receipt how many bakes they have left."}, "tickets": [ticket("SHOP-41", "In progress")], "interview": {**task["interview"], "changedAt": NOW - 3 * M, "branches": [{**b, "at": NOW - 3 * M} if b["state"] == "open" else b for b in branches]}}
    task = first["pulls"]
    drafts = [{**draft, "title": title, "body": body, "reviewers": ["Marie"]} for draft, (_, title, body) in zip(task["pulls"]["body"]["pulls"], PRICES)]
    more["pulls"]["task"] = waiting({**task, "tickets": [ticket("SHOP-36", "In progress")], "interview": agreed(task, task["intent"], ["The PDF fits one A4 page"]), "pulls": {**task["pulls"], "body": {"pulls": drafts}},
                                     "built": {**task["built"], "by": "user", "ran": [*task["built"]["ran"], {**task["built"]["ran"][0], "repo": "staff-app"}], "body": {**task["built"]["body"], "names": "the printed price list"}},
                                     "steps": steps(task, ("Render the price list as a PDF", "done", "One page, 24 prices, printed once at the office."), ("Add the Print button in the staff app", "done", "It downloads the PDF. The real iPad was not checked."))}, 21)
    more["pulls"]["records"] = [accepted(NOW - 21 * M)]
    task = first["replies"]
    replies = [{"thread": f"PRRT_{n + 1}", "reviewer": who, "where": where, "comment": ask, "reply": reply, "change": change, "asks": change is None} for n, (where, who, ask, reply, change) in enumerate(HOURS)]
    more["replies"]["task"] = waiting({**task, "tickets": [ticket("SHOP-31", "In review")], "interview": agreed(task, task["intent"], ["The booking page shows today's hours"]),
                                       "replies": {**task["replies"], "body": {"repo": "shop", "replies": replies, "description": []}},
                                       "steps": steps(task, ("Show the hours above the slot picker", "done", "Open today 7:00 to 22:00, and Closed on 25 December."))}, 48)
    task = first["message"]
    note = {**task["slack"][0], "people": ["Marie (product owner)"], "last": {**task["slack"][0]["last"], "author": "Marie (product owner)", "text": "can staff sell a gift card at the till before Friday?"}}
    more["message"]["task"] = waiting({**task, "tickets": [ticket("SHOP-44", "In progress")], "slack": [note], "interview": agreed(task, task["intent"], ["A sold card shows its balance"]),
                                       "outgoing": {**task["outgoing"], "body": {**task["outgoing"]["body"], "to": "Under Marie's question in the shop channel"}, "shown": "On staging, a sold card showed 50.00.", "unshown": "\"Next week\" is your plan for SHOP-45. No date is set."},
                                       "steps": steps(task, ("Sell a gift card at the till", "doing", "A sold card shows its balance."))}, 9)
    task = first["understanding"]
    end = {**task["grounding"]["end"], "today": "a customer who forgets the bake loses it, and the bay stands empty", "after": "one text two hours before, and a freed slot can be sold again"}
    said = agreed(task, task["interview"]["understanding"]["purpose"], ["A booking made for 15:00 sends one text at 13:00", "The cancel link frees the slot for another customer", "A booking made less than two hours ahead sends no text"],
                  notWanted=["An email reminder", "A reminder for a walk-in"], touches=["The text message account, and its monthly cost"])
    more["understanding"]["task"] = {**waiting(task, 131), "brief": {**seeds["interview-briefed"]["task"]["brief"], "problem": "A customer who forgets the bake loses it, and the bay stands empty.", "build": "A customer gets one text message two hours before a booked bake, with a link to cancel.", "where": {"epic": None, "screen": None, "before": [], "after": []}, "words": [], "links": []}, "keys": [], "tickets": [], "grounding": {**task["grounding"], "end": end}, "interview": {**said, "criteria": [], "changedAt": NOW - 140 * M, "statedAt": NOW - 131 * M}}
    task = first["answer"]
    body = {**task["answer"]["body"], "answer": "Square costs about 133 dollars a month less than Stripe, mostly at the counter", "findings": [{"text": text, "source": source} for text, source in FOUND],
            "unknowns": ["If Stripe gives a discount above 1,000 payments"], "change": "Switch to Square",
            "mockups": [{"file": "mockups/owner.html", "caption": "The owner's daily report"}, {"file": "mockups/reader.html", "caption": "A tap at the counter"}]}
    more["answer"]["files"] = {**more["answer"].get("files", {}), **{f"mockups/{name}.html": {"copy": f"gate-{name}.html"} for name in ("owner", "reader")}}
    more["answer"]["task"] = waiting({**task, "intent": "You know which provider costs the shop less per month, at today's volume.", "answer": {**task["answer"], "body": body},
                                      "interview": agreed(task, "You know which provider costs the shop less per month, at today's volume.", ["Both fees are computed on the payments of October", "Each number names where it comes from"])}, 55)
    task = first["working"]
    more["working"]["title"] = "Add tips at checkout"
    more["working"]["task"] = {**task, "interview": agreed(task, task["intent"], ["The checkout offers three tips and none", "The receipt shows the tip apart"]),
                               "steps": steps(task, ("Add the tip to the payment", "done", "A payment of 20.00 with a 15 percent tip charged 23.00, in test mode."), ("Show the tip choices at checkout", "doing", "The checkout shows four choices at phone width."), ("Show the tip on the receipt", "todo", "The receipt names the tip on a line of its own."))}
    rows = steps(task, ("Show the bake time on the receipt", "waiting", "The receipt names how long the bake took."))
    more["blocked"] = {**more["working"], "title": "Bake time on receipts", "waits": {"step": 1, "on": JOURNEYS["run"]},
                       "task": {**task, "keys": [], "tickets": [], "intent": "The receipt names how long the bake took.", "interview": agreed(task, "The receipt names how long the bake took.", ["A receipt names the bake time"]), "steps": rows}}
    task = first["waiting-review"]
    [shown] = task["opened"]
    lines = ["The lobby TV shows the queue", "Each customer sees their place"]
    report = {**samples["x-merge-ready"]["task"]["built"], "body": {**samples["x-merge-ready"]["task"]["built"]["body"], "outcome": task["intent"], "names": "the bake queue", "media": [],
              "doneWhen": [{"line": n, "met": True, "proof": proof, "evidence": [{"kind": "run", "command": "npm test", "output": "pass"}]} for n, proof in ((1, "The page showed 4 bakes in the right order."), (2, "It said: you are third."))]}}
    drafted = [{**first["pulls"]["pulls"]["body"]["pulls"][0], "repo": repo, "title": title, "reviewers": ["Julia"]} for repo, title in (("shop", "[SHOP-33] feat(tv): the queue on the TV page"), ("kit", "[SHOP-33] feat(tv): the place in the queue"))]
    more["waiting-review"]["task"] = {**task, "pulls": {**first["pulls"]["pulls"], "status": "approved", "body": {"pulls": drafted}}, "tickets": [ticket("SHOP-33", "In review")], "interview": agreed(task, task["intent"], lines), "built": report,
                                      "steps": steps(task, ("Show the queue on the TV page", "done", "The page showed 4 bakes in the right order."), ("Add the place to the text", "done", "It said: you are third.")),
                                      "opened": [{**shown, "repo": "kit", "number": 40, "url": "https://github.com/demo/kit/pull/40", "state": "merged", "review": "approved"}, shown],
                                      "landTrail": [{"stage": "review", "at": NOW - 3 * H}],
                                      "phases": [{"phase": "building", "at": NOW - 40 * H}, {"phase": "building", "at": NOW - 3 * H, "on": "others"}]}
    more["waiting-review"]["records"] = [accepted(NOW - 6 * H)]
    task = first["merged"]
    lines = ["A receipt reaches the phone within a minute", "A customer can turn it off"]
    more["merged"]["task"] = {**task, "intent": "A customer can get the receipt as a text message.", "tickets": [ticket("SHOP-22", "Done")], "interview": agreed(task, "A customer can get the receipt as a text message.", lines),
                              "built": {**report, "body": {**report["body"], "outcome": "A customer can get the receipt as a text message.", "names": "the text receipt",
                                                           "doneWhen": [{**line, "proof": proof} for line, proof in zip(report["body"]["doneWhen"], ("It reached a test phone in 9 seconds.", "With the switch off, nothing was sent."))]}},
                              "steps": steps(task, ("Send the receipt as a text", "done", "It reached a test phone in 9 seconds."), ("Add the switch to the account", "done", "With the switch off, nothing was sent.")),
                              "phases": [{"phase": "building", "at": NOW - 40 * H}, {"phase": "landed", "at": NOW - 44 * M}]}
    more["merged"]["records"] = [accepted(monday())]
    more.update({name: taken(seeds, name) for name in ("your-step", "land-stopped", "x-pulls-differs", "x-pulls-opened", "x-answer-replaced")})
    # A report that asks for no approval until the question Claude asked since is answered.
    more["held-report"] = {**samples["built"], "title": "Late bay question", "task": {**samples["built"]["task"], "decisions": samples["question"]["task"]["decisions"]}}
    return {**samples, **more}
