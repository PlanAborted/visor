"""The seeds, {name: {project, title, task, archive?, files?, working?, priority?, waits?, parts?}}, from base.py, extreme.py, swarm.py
and the real-size records in real.json, invented text at the size of long tasks. seed.py sets them on the practice bb;
run as a script, it prints them, the decision records, the chief's own and those a question names, as JSON, {seeds, records, chiefRecords},
for the fast path, which sets them on a fake host. VISOR_SEEDS=day loads the sample day of day.py alone, docs that day as the pictures of the docs show it, and gate, or kinds, the samples of gate.py, for bin/gate-bb; walk the day and every state of the model, for bin/press-walk. A seed marked working has a session that runs a turn now: the fast path lists its
thread as active, and the practice bb, which cannot hold a thread busy, shows it at rest.

    python3 -I seeds.py
"""
import json, os, re, runpy, struct, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))


def load():
    return {name: sized(seed) for name, seed in chosen().items()}


def size_of(made):
    """The size of a sample's picture: as it is made, or as the PNG it is copied from says."""
    if "png" in made:
        return made["png"][:2]
    with open(os.path.join(HERE, made["copy"]), "rb") as f:
        return struct.unpack(">II", f.read(24)[16:])


def sized(seed):
    """The seed with the size of each picture its task shows, as the plugin keeps it (bb-plugin-visor/domains/tasks/pictures.ts)."""
    if seed["task"] is None:
        return seed
    held = {file: made for file, made in seed.get("files", {}).items() if file.endswith(".png")}
    cited = {file: {"copy": file} for file in re.findall(r'"(/[^"]+\.png)"', json.dumps(seed["task"])) if os.path.isfile(file)}
    sizes = {file: size_of(made) for file, made in {**held, **cited}.items()}
    return {**seed, "task": {**seed["task"], "pictures": {file: {"width": width, "height": height} for file, (width, height) in sizes.items()}}} if sizes else seed


def chosen():
    # The seeds import their helpers from shapes.py; no bytecode folder is written beside them in the repo.
    if HERE not in sys.path:
        sys.path.insert(0, HERE)
    sys.dont_write_bytecode = True
    seeds = {**runpy.run_path(os.path.join(HERE, "base.py"))["SEEDS"], **runpy.run_path(os.path.join(HERE, "extreme.py"))["SEEDS"], **runpy.run_path(os.path.join(HERE, "swarm.py"))["swarm"](), **real()}
    samples = os.environ.get("VISOR_SEEDS")
    if samples in ("day", "docs"):
        return runpy.run_path(os.path.join(HERE, "day.py"))[samples](seeds)
    if samples == "walk":
        # The day beside one sample per state of the model, which ui-gallery/practice/seeds.mjs wrote to VISOR_STATES.
        with open(os.environ["VISOR_STATES"]) as f:
            return {**runpy.run_path(os.path.join(HERE, "day.py"))["day"](seeds), **json.load(f)["seeds"]}
    if samples in ("gate", "kinds"):
        return runpy.run_path(os.path.join(HERE, "gate.py"))[samples](seeds)
    return {**seeds, **held(seeds), **redrafted(seeds), **returned(seeds), **closed(seeds)}


# The seeds drawn again beside a question the session asked since, by the held copy's name: the report, the answer and
# the pull request drafts ask for no approval until it is answered (read/held.ts), and a task whose stages are all over
# still says that a question waits. The settling copy is answered, and its session works on the answer.
HELD = {"x-held-report": ("built", "Late bay question"), "x-held-answer": ("answer", "Card fees, asked"),
        "x-held-draft": ("pulls", "One draft, asked"), "x-held-drafts": ("pulls", "Two drafts, asked"),
        "x-held-over": ("merged", "Merged, then asked"), "x-held-settling": ("pulls", "Drafts, answered")}


def held(seeds):
    """The copies of HELD, at rest but for the settling one, outside the word budget, with no wait on another seed."""
    now = int(time.time() * 1000)
    asked = {"id": "h1", "plain": "The print shop asks for a second page with the member prices. Does it ship in this change?",
             "question": "Do the member prices ship in this change?",
             "options": [{"label": "Yes, in this change", "effect": "Claude adds the page, then hands the work over again."},
                         {"label": "No, later", "effect": "This change ships as it is."}],
             "reversible": True, "status": "waiting", "askedAt": now - 6 * 60_000, "command": None}
    answered = {**asked, "status": "answered", "answeredBy": "user", "choice": 1, "answeredAt": now - 60_000}
    copies = {}
    for name, (of, title) in HELD.items():
        seed = {k: v for k, v in seeds[of].items() if k not in ("realSize", "slotWait", "priority", "waits")}
        task = {**seed["task"], "decisions": [answered if name == "x-held-settling" else asked]}
        if name == "x-held-settling":
            seed["working"] = True
            task["settling"] = now - 60_000
        if name == "x-held-draft":
            task["pulls"] = {**task["pulls"], "body": {"pulls": task["pulls"]["body"]["pulls"][:1]}}
        copies[name] = {**seed, "title": title, "task": task}
    return copies


def redrafted(seeds):
    """A second version of the drafts, which waits over the pull request the first one opened: alone, and beside a repo with none open yet."""
    one = seeds["x-pulls-differs"]
    pull = {**one["task"]["opened"][0], "differs": None, "draftVersion": 1}
    draft = one["task"]["pulls"]["body"]["pulls"][0]
    again = {**one["task"], "opened": [pull], "pulls": {**one["task"]["pulls"], "version": 2, "status": "waiting", "body": {"pulls": [{**draft, "title": "[SHOP-74] feat(bay): count down the bake and say when it ends"}]}}}
    two = seeds["pulls"]
    first = two["task"]["pulls"]["body"]["pulls"][0]["repo"]
    both = {**two["task"], "opened": [{**pull, "repo": first}], "pulls": {**two["task"]["pulls"], "version": 2}}
    plain = {k: v for k, v in two.items() if k not in ("realSize", "slotWait", "priority", "waits")}
    return {"x-redraft": {**one, "title": "Bay timer, redrafted", "task": again}, "x-redraft-more": {**plain, "title": "Drafts, one open", "task": both}}


def returned(seeds):
    """A report and a plan back after the user asked for changes: each holds the version they sent back, and is read against it."""
    plain = lambda name: {k: v for k, v in seeds[name].items() if k not in ("realSize", "slotWait", "priority", "waits")}
    built = seeds["built"]["task"]["built"]
    lines = [line if line["met"] else {**line, "met": True, "proof": "Bay 2 stands on Tuesday from 23:30 and on Wednesday until 00:30.",
                                       "evidence": [{"kind": "run", "command": "npm run calendar -- --bay 2", "output": "Tue 23:30-24:00, Wed 00:00-00:30"}]} for line in built["body"]["doneWhen"]]
    report = {**built, "version": 2, "before": {"version": 1, "note": "Draw both days, and check Safari", "body": built["body"], "ran": built.get("ran", [])},
              "body": {**built["body"], "doneWhen": lines, "unverified": [], "result": [*built["body"]["result"], {"what": "A midnight booking in the staff calendar", "now": "Drawn on both days", "was": "Drawn on its first day only"}]}}
    plan = seeds["heavy-plan"]["task"]["plan"]
    steps = [{**step, "check": "The staff app says Refunded, and by whom."} if at == 2 else step for at, step in enumerate(plan["body"]["steps"])]
    again = {**plan, "version": 2, "before": {"version": 1, "note": "Say who refunded it", "body": plan["body"]}, "body": {**plan["body"], "steps": steps}}
    return {"x-built-back": {**plain("built"), "title": "Double bookings, again", "task": {**seeds["built"]["task"], "built": report}},
            "x-plan-back": {**plain("heavy-plan"), "title": "Refund plan, again", "task": {**seeds["heavy-plan"]["task"], "plan": again}}}


# The seeds drawn again as closed tasks, by the closed copy's name: each waits on the user in its own way (a plan, a
# report, an answer, pull request drafts, replies, a Slack draft, a question), and a closed task's view draws no press
# for any of them, as bb refuses every message to an archived thread.
CLOSED = {"x-closed-plan": "heavy-plan", "x-closed-built": "built", "x-closed-answer": "answer", "x-closed-pulls": "pulls",
          "x-closed-replies": "replies", "x-closed-message": "message", "x-closed-interview": "interview",
          # A swarm that is over: its lead's page adds up what every session used.
          "x-closed-swarm": "swarm-built"}


def closed(seeds):
    """The closed copies of CLOSED: archived, at rest, with no priority (bb holds none for a closed task), and outside the word budget."""
    return {name: {**{k: v for k, v in seeds[of].items() if k not in ("working", "realSize", "slotWait", "priority")}, "archive": True, "title": f"{seeds[of]['title']}, closed"}
            for name, of in CLOSED.items()}


# Epoch milliseconds from 2020 to 2040: a record's number in this range is a time.
TIME_RANGE = (1_577_836_800_000, 2_208_988_800_000)


def real():
    """The records in real.json, each time moved by the age of refreshedAt, their own now, so a task reads
    as old as it is there."""
    with open(os.path.join(HERE, "real.json")) as f:
        data = json.load(f)
    ms = int(time.time() * 1000) - data["refreshedAt"]
    return {name: dict(seed, task=shifted(seed["task"], ms)) for name, seed in data["seeds"].items()}


def shifted(o, ms):
    """o with every time in it, a number in TIME_RANGE at any depth, moved by ms."""
    if isinstance(o, dict):
        return {k: shifted(v, ms) for k, v in o.items()}
    if isinstance(o, list):
        return [shifted(v, ms) for v in o]
    is_time = isinstance(o, int) and not isinstance(o, bool) and TIME_RANGE[0] <= o <= TIME_RANGE[1]
    return o + ms if is_time else o


def parents(seeds):
    """Each swarm part's seed by its lead's, {part: lead}."""
    return {part: name for name, seed in seeds.items() for part in seed.get("parts", {}).values()}


def task_of(seed, thread_ids, seeds):
    """The seed's task: a swarm's lead with its parts' threads, a part with its lead's, and the step its waits names waiting on the other seed's thread, named as visor_step names it: its keys, else its title. A state of the model has the thread its record names put in place."""
    if seed.get("others"):
        text = json.dumps(seed["task"])
        for named, of in seed["others"].items():
            text = text.replace(f'"{named}"', f'"{thread_ids[of]}"')
        return json.loads(text)
    if "parts" in seed:
        return dict(seed["task"], swarm=dict(seed["task"]["swarm"], threads={part: thread_ids[of] for part, of in seed["parts"].items()}))
    if seed["task"].get("part"):
        lead = next(name for name, of in seeds.items() if any(seeds[part] is seed for part in of.get("parts", {}).values()))
        return dict(seed["task"], part=dict(seed["task"]["part"], lead=thread_ids[lead]))
    waits = seed.get("waits")
    if not waits:
        return seed["task"]
    other = seeds[waits["on"]]
    name = ", ".join(other["task"].get("keys") or []) or other["title"]
    steps = [dict(step, waitsOn=thread_ids[waits["on"]], waitsOnName=name) if number == waits["step"] else step
             for number, step in enumerate(seed["task"]["steps"], 1)]
    return dict(seed["task"], steps=steps)


def records(now):
    """The decision records the Decisions page lists, as `bb visor record-import` takes them, aged from now (ms)."""
    return [
        {"at": now - 26 * 3600_000, "task": "SHOP-31 Refund a gift card", "keys": ["SHOP-31"], "kind": "plan", "question": "Approve the plan to refund an unused gift card?",
         "choice": "Approve", "reversible": False},
        {"at": now - 30 * 3600_000, "task": "Name the gift cards", "keys": ["SHOP-33"], "kind": "question", "question": "Which names do the gift cards take?",
         "options": ["Bronze, Silver, Gold", "Bake, Shine, Detail"], "choice": "Bake, Shine, Detail", "recommended": False,
         "note": "The metal names read like a bank."},
        {"at": now - 50 * 3600_000, "task": "Export the price list as a PDF", "keys": ["SHOP-57"], "kind": "pulls", "question": "Open 1 pull request in your name?",
         "choice": "Open"},
        {"at": now - 2 * 3600_000, "task": "Show the bake queue on the TV", "keys": [], "kind": "intent",
         "question": "The intent: The lobby TV shows each customer's place in the bake queue.", "choice": "Agreed", "item": "intent"},
    ]


def chief_records(now):
    """The chief's decisions, whole as the plugin keeps them: record-import takes only the user's, with no reason."""
    return [
        {"id": "chief001", "at": now - 20 * 60_000, "threadId": "thr_xchiefkept", "task": "Bay in booking email", "keys": [], "kind": "built",
         "question": "Built v1: The booking email names the bay.", "choice": "Accepted", "by": "chief", "item": "built:1",
         "reason": "Every done-when line has its proof, and the drift keeps to what you asked for the email."},
        {"id": "chief002", "at": now - 3 * 3600_000, "threadId": "thr_built", "task": "Fix double bookings", "keys": ["SHOP-52"], "kind": "intent",
         "question": "Does the staff calendar draw a midnight booking on both days?", "choice": "Yes, on both days", "by": "chief", "item": "intent",
         "reason": "You asked for no double booking on either day, and staff read the calendar to see it."},
    ]



def earlier_records(now):
    """The decisions that questions of the seeds name as their precedent, by a fixed id: one of the user's with their words beside the option, one of the chief's in words of its own."""
    day = 24 * 3600_000
    return [
        {"id": "tiers001", "at": now - 19 * day, "threadId": "thr_built", "task": "SHOP-31 Name the gift cards", "keys": ["SHOP-31"], "kind": "question",
         "question": "What happens to a benefit when its tier goes away?", "options": ["The customer keeps it", "It ends with the tier"], "choice": "The customer keeps it",
         "note": "Nobody loses what they paid for, even when we change the names. If it costs too much, ask me again with the number of customers."},
        {"id": "plans001", "at": now - 3 * day, "threadId": "thr_built", "task": "Fix double bookings", "keys": [], "kind": "question",
         "question": "Does an email of the shop sell something?", "options": ["No, never", "Only on a receipt"], "choice": "Never in a booking email. A receipt may link to the plans page, once, and only when the plan is used up.",
         "note": "Never in a booking email. A receipt may link to the plans page, once, and only when the plan is used up.", "by": "chief",
         "reason": "You said the same for the booking email."},
    ]


def typed_records(now):
    """The decisions the user typed to the chief, as it kept them: one not pressed yet that took an older one's place, one a task makes hold, and one taken back."""
    def typed(id, ago, question, choice, **more):
        return {"id": id, "at": now - ago * 60_000, "threadId": None, "task": "The chief", "keys": [], "kind": "typed", "question": question, "choice": choice,
                "source": "your message to the chief", **more}
    return [
        {"id": "hours001", "at": now - 43 * 24 * 3600_000, "threadId": "thr_built", "task": "Fix double bookings", "keys": [], "kind": "question",
         "question": "Which days does the shop take bookings?", "options": ["Monday to Friday", "Every day"], "choice": "Monday to Friday"},
        typed("typed001", 4, "Which days does the shop take bookings?", "open the bookings on saturday too", unpressed=True, replaces="hours001",
              note="Actually open the bookings on saturday too, the bakers asked for it. Sunday stays closed."),
        typed("typed002", 30, "How many commits does a task put on the shop's main?", "main gets one commit per task", unpressed=True, reason='The task "One commit per task" makes it hold.'),
        typed("typed003", 50, "Does a receipt name the baker?", "no names on the receipts", overruled=True),
        typed("typed005", 95, "How long does the shop hold a booking?", "hold it ten minutes", unpressed=True),
        typed("typed006", 93, "How long does the shop hold a booking?", "hold it for an hour", replaces="typed005"),
        typed("typed004", 90, "Does the shop text its customers?", "never text a customer"),
    ]


if __name__ == "__main__":
    now = int(time.time() * 1000)
    json.dump({"seeds": load(), "records": records(now), "chiefRecords": chief_records(now) + earlier_records(now) + typed_records(now) + runpy.run_path(os.path.join(HERE, "swarm.py"))["lead_records"](now)}, sys.stdout)
