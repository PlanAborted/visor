"""The seeds of a swarm: one task several sessions build at once. A split that waits, a swarm at work with two parts in, one
whose part's question waits on the user, and one whose report waits.

A lead names its parts' seeds in `parts`, {part: seed}: the threads on its record and each part's own lead are put in from
there, and each part's thread is a child of its lead's (seeds.py's task_of, template.py, fast/host.mjs).
"""
from shapes import H, M, NOW, base, brief, interview, step

BRANCH = "swarm/price-list"
# A session in a turn that began just now, with nothing said yet.
WORKS = {"working": True, "eventsAt": NOW, "events": [{"seq": 1, "type": "turn/started", "createdAt": NOW, "data": {}}]}
PURPOSE = "Every place that names a price reads it from one list."
DONE = ["The booking page, the receipt and the till show the same price for a bake.", "Staff change a price in one place.", "A booking keeps the price it was made at."]
LEAD = {"level": "medium", "why": "it spans 4 parts"}
PART = {"level": "light", "why": "one part of a swarm, whose approved split says what it builds"}


def part(name, builds, owns, needs=()):
    return {"name": name, "builds": builds, "repo": None, "owns": owns, "needs": [{"part": other, "step": title} for other, title in needs]}


SPLIT = [
    part("Price table", "A table of prices that staff edit, and the endpoint that serves it.", ["src/prices", "src/migrations"]),
    part("Receipt", "The email receipt reads each price from the table.", ["src/receipts"], [("Price table", "Serve the prices")]),
    part("Booking page", "The booking page shows the price of a bake before the customer pays.", ["src/web/booking"], [("Price table", "Serve the prices")]),
    part("Till", "The till reads the same price at the counter.", ["src/till"], [("Booking page", "Show the price on the page")]) | {"wholeRuns": True},
]
BODY = {
    "purpose": "read every price from one list",
    "intent": PURPOSE,
    "context": [{"text": "Three files hold a price of their own today.", "source": "src/receipts/lines.ts:12"}],
    "approach": [{"text": "One table holds the prices, and each place reads it.", "repo": None}],
    "diagram": None,
    "structure": [{"level": "component", "scope": "prices", "elements": [
        {"id": "prices", "name": "Price table", "kind": "component", "does": "Holds each price once.", "tech": None, "change": "added", "oneWay": False},
        {"id": "receipt", "name": "Receipt", "kind": "component", "does": "Prints the price paid.", "tech": None, "change": "changed", "oneWay": False},
        {"id": "page", "name": "Booking page", "kind": "component", "does": "Shows the price.", "tech": None, "change": "changed", "oneWay": False}],
        "links": [{"from": "receipt", "to": "prices", "label": "reads the price", "change": "added"}, {"from": "page", "to": "prices", "label": "reads the price", "change": "added"}]}],
    "changesData": False, "decisions": [],
    "steps": [{"title": "Bring the parts together", "owner": "claude", "check": "The three places show one price on a local shop.", "serves": [1, 2, 3]},
              {"title": "Fix what the whole test run finds", "owner": "claude", "check": "Every test passes on the finished branch.", "serves": [1]}],
    "risk": {"reversible": True, "undo": "A revert brings back the three price files.", "reach": "Every customer who reads a price.", "unverified": []},
    "notDoing": ["No price per shop."],
    "design": {"shapes": [{"shape": "One table holds each price, and the receipt, the page and the till read it.", "cost": "Nine files, and one place to change a price later."},
                          {"shape": "A nightly job copies the prices into the three files.", "cost": "Four files, and a price is a day late."}],
               "why": "A price is right everywhere at once, with nothing to keep in step.",
               "tools": [{"tool": "Stripe Prices", "doc": "https://docs.stripe.com/products-prices/overview", "verdict": "Not taken: the till has no internet in the yard."}],
               "proof": "The price rules are tested once on the table, and one press on each place proves it reads there. A run takes a minute."},
    "stakes": {"approachOpen": False, "wideReach": False}, "split": SPLIT,
}


def plan(status, split=None):
    return {"kind": "plan", "version": 1, "status": status, "note": None, "by": "user", "body": {**BODY, "split": split or SPLIT}, "choices": [], "revisions": []}


def lead(status="approved", split=None, landed=(), failed=(), **more):
    return base(tier=LEAD, intent=PURPOSE, landing="main",
                interview=interview("One price list for the whole shop, as a swarm.", PURPOSE, DONE, ["No price per shop."]),
                brief=brief("A price changes in three places, so the receipt and the till often disagree.", "One list of prices that every place reads.",
                            words=[("price list", "The one place that holds what each bake costs.")]),
                plan=plan(status, split),
                swarm={"branch": BRANCH, "split": (split or SPLIT) if status == "approved" else [], "threads": {}, "startedAt": NOW - 64 * M if status == "approved" else None, "landed": list(landed), "failedRuns": list(failed)},
                **{"steps": [step(each["title"], state="todo", check=each["check"]) for each in BODY["steps"]] if status == "approved" else [], **more})


def built(name, steps, split=None, **more):
    """A part's own task: its lead's thread is put in from the lead's `parts`."""
    own = next(each for each in (split or SPLIT) if each["name"] == name)
    return base(tier=PART, intent=own["builds"], landing="main",
                interview=interview(own["builds"], own["builds"], [own["builds"]], asStated=True),
                part={"lead": "thr_lead", "branch": BRANCH, "name": name, "builds": own["builds"], "repo": None, "owns": own["owns"], "gives": [], "needs": []},
                steps=steps, **more)


def merged(name, title, proof, ago):
    return built(name, [step(title, check="Its test passes.", proof=proof)],
                 land={"state": "landed", "tries": 1, "detail": None, "commits": [{"repo": "store", "commit": "5e1c0a9"}], "at": NOW - ago}, phases=[{"phase": "building", "at": NOW - ago - 30 * M}, {"phase": "landed", "at": NOW - ago}])


PAGE = [step("Read the price from the endpoint", check="The page asks the endpoint once.", proof="The page asked the endpoint once for three bakes."),
        step("Show the price on the page", state="doing", check="The price stands beside each bake."),
        step("Keep the price a booking was made at", state="todo", check="A changed price leaves an old booking as it was.")]
HOURS = [part("Opening hours", "Staff set the hours of each shop.", ["src/hours"]), part("Holiday notice", "The booking page says when a shop is closed.", ["src/notice"])]
REPORT = {
    "outcome": "Every place that names a price reads it from one list.", "names": "the price list",
    "result": [{"what": "The page, the receipt and the till", "now": "One price for one bake, 14.50", "was": "Three lists, which often disagreed"}, {"what": "A price change", "now": "One change in the staff app", "was": "Three changes, in three places"}],
    "approach": ["One table holds the prices, and the receipt, the page and the till read it."], "changes": [], "diagram": None, "structure": BODY["structure"],
    "doneWhen": [{"line": 1, "met": True, "proof": "The page, the receipt and the till each showed 14.50 for one bake.", "evidence": [{"kind": "run", "command": "npm run prices -- --bake winter", "output": "page 14.50, receipt 14.50, till 14.50"}]},
                 {"line": 2, "met": True, "proof": "A price changed once in the staff app changed in all three places.", "evidence": [{"kind": "run", "command": "npm run prices -- --set winter 15", "output": "page 15.00, receipt 15.00, till 15.00"}]},
                 {"line": 3, "met": True, "proof": "A test books at one price, then changes it.", "evidence": [{"kind": "test", "command": "npm test -- keeps", "output": "PASS test/keeps.test.ts (2 tests)"}]}],
    "drifts": [{"text": "The till part also reads the member price.", "why": "The counter shows both on one line."}],
    "internals": [], "tryIt": ["Open localhost:3000/book.", "Change a price in the staff app, and reload."], "visible": False, "checks": [], "media": [], "notDone": [], "unverified": [], "followUps": [],
    "reviewedBy": [{"agent": "verification-skeptic", "verdict": "The three requirements hold on the finished branch."}],
}
QUESTION = {"id": "h1", "plain": "What does the notice say when a holiday is only half a day?", "question": "Does the notice name the hours on a half day?", "short": "What does a half day say?", "part": "Holiday notice",
            "options": [{"label": "The hours it is open", "effect": "Customers read until when they can still come."}, {"label": "Closed for the day", "effect": "The shop loses the bookings of the morning."}],
            "whyNow": "The notice part builds its text next.", "reason": "customers still come in the morning", "reversible": False, "status": "waiting", "askedAt": NOW - 9 * M, "command": None}


def swarm():
    seed = lambda title, task, **more: {"project": "store", "title": title, "task": task, **more}
    return {
        "swarm-split": seed("One price list", lead("waiting")),
        "swarm": seed("Price list at work", lead(landed=["Price table", "Receipt"]), parts={"Price table": "swarm-table", "Receipt": "swarm-receipt", "Booking page": "swarm-page"},
                      eventsAt=NOW, events=[{"seq": 1, "type": "item/started", "createdAt": NOW - 6 * M, "data": {"item": {"type": "backgroundTask", "id": "job-1", "taskType": "local_agent", "description": "Review of the two parts that are in"}}}]),
        "swarm-table": seed("Price table", merged("Price table", "Serve the prices", "The endpoint answered 12 prices.", 40 * M), archive=True),
        "swarm-receipt": seed("Receipt", merged("Receipt", "Read the price in the receipt", "A receipt showed 14.50, as the table holds.", 12 * M), archive=True),
        "swarm-page": seed("Booking page", built("Booking page", PAGE, decisions=[
            {"id": "p1", "question": "Does the page show the price with tax?", "options": [{"label": "With tax", "effect": "Customers read what they pay."}, {"label": "Without tax", "effect": "The receipt then shows another sum."}],
             "reversible": True, "status": "answered", "answeredBy": "lead", "choice": 0, "askedAt": NOW - 22 * M, "answeredAt": NOW - 20 * M, "command": None}]), **WORKS),
        "swarm-asks": seed("Shop hours and holidays", lead(split=HOURS, decisions=[QUESTION]), parts={"Opening hours": "swarm-hours", "Holiday notice": "swarm-notice"}),
        # Its session named its thread otherwise, and its report's check runs, the longest words a part's row holds.
        "swarm-hours": seed("The hours of each shop", built("Opening hours", [step("Store the hours", check="The hours of a shop are read back.", proof="The hours of three shops read back as they were set.")], HOURS,
                            checking={"body": REPORT, "at": NOW - 2 * M, "hostId": "host_1", "commits": [{"repo": "store", "path": "/worktrees/store-hours", "command": "npm run check -- --quick", "commit": "4d0b7ae91c", "timeoutMs": 1200000}],
                                      "state": "running", "endedAt": None, "outcome": None})),
        "swarm-notice": seed("Holiday notice", built("Holiday notice", [step("Say when a shop is closed", state="doing", check="The page names the holiday.")], HOURS, decisions=[{**QUESTION, "id": "n1", "part": None}])),
        "swarm-built": seed("Price list, finished", lead(landed=[each["name"] for each in SPLIT], failed=[{"repo": "store", "line": "FAIL test/till.test.ts: the till shows no member price", "at": NOW - 21 * M}], steps=[step(each["title"], check=each["check"], proof="Seen on a local shop.") for each in BODY["steps"]],
                            built={"kind": "built", "version": 1, "status": "waiting", "note": None, "by": "user", "body": REPORT, "after": [],
                                   "ran": [{"repo": "store", "command": "npm run check", "commit": "b81d2f4", "exit": 0, "output": "# tests 412\n# pass 412\n# fail 0", "at": NOW - 7 * M}]}),
                            parts={"Price table": "swarm-built-table", "Receipt": "swarm-built-receipt", "Booking page": "swarm-built-page", "Till": "swarm-built-till"}),
        **{f"swarm-built-{key}": seed(f"{name}, merged", merged(name, title, proof, ago * M), archive=True) for key, name, title, proof, ago in (
            ("table", "Price table", "Serve the prices", "The endpoint answered 12 prices.", 95), ("receipt", "Receipt", "Read the price in the receipt", "A receipt showed 14.50.", 70),
            ("page", "Booking page", "Show the price on the page", "The page showed 14.50.", 45), ("till", "Till", "Read the price at the till", "The till showed 14.50.", 30))},
    }


def lead_records(now):
    """What the lead decided for its parts, as the plugin keeps it."""
    kept = {"task": "Booking page", "keys": [], "by": "lead"}
    return [{**kept, "id": "lead001", "at": now - 20 * M, "threadId": "thr_swarmpage", "kind": "question", "question": "Does the page show the price with tax?", "options": ["With tax", "Without tax"], "choice": "With tax",
             "recommended": True, "reversible": True, "item": "question:p1", "reason": "The receipt shows the price with tax, and you asked for one price everywhere."}]
