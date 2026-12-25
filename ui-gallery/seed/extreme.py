"""Extreme task records for the UI audit: step counts 1/12/40, four ticket keys on one task, a 400-file diff, long raw check output, a failed check,
a Built with empty sections, a landing and a blocked one, sent replies, a closed task, a revised plan, opened pull requests, and answers
with a long draft, agreed with no findings, and replied to with no done-when line, no unknown and no draft. Defines SEEDS: {name: {project, title, task, archive, files}}; files
are written to the thread's storage folder."""
from shapes import H, M, NOW, base, go, grounding, interview, step, thread

LIGHT = {"level": "light", "why": "one repo that a revert undoes"}
MEDIUM = {"level": "medium", "why": "it spans 2 repos"}
seeds = {}

# ── 1 step, waiting on someone ───────────────────────────────────────────
seeds["x-steps-1"] = dict(project="shop", title="Bay on the ticket", task=base(
    keys=["SHOP-60"], tier=LIGHT, intent="A customer sees which bay to drive to on the printed ticket.",
    interview=interview("SHOP-60 bay number on the ticket", "A customer sees which bay to drive to on the printed ticket.", ["The ticket prints Bay 3 above the time."], asStated=True),
    steps=[step("Print the bay above the time", state="waiting", note="Waits on the printer firmware update from Epson.", onUser=False, since=NOW - 12 * 24 * H,
                check="A test ticket prints Bay 3.")]))

# ── 12 steps, waiting on someone ─────────────────────────────────────────
twelve = ["Add the design tokens package", "Replace the buttons with the shared Button", "Replace the inputs with the shared Field",
          "Move the slot picker to the new grid", "Move the payment form to the new grid", "Restyle the confirmation page",
          "Restyle the booking emails", "Check contrast on every booking screen", "Ship the new booking flow behind a flag",
          "Turn the flag on for staff", "Turn the flag on for everyone", "Remove the old booking styles"]
seeds["x-steps-12"] = dict(project="shop", title="New booking flow", task=base(
    keys=["SHOP-61"], tier=LIGHT, intent="Every booking screen uses the shared design system, and the old styles are gone.",
    interview=interview("SHOP-61 booking flow on the design system", "Every booking screen uses the shared design system, and the old styles are gone.", ["No booking screen imports the old styles."], asStated=True),
    steps=[step(t, check="The screen renders with the shared components.", proof=f"The screenshot at 390 wide showed the shared components on {t}: Button, Field and Card from app/ui, no local style left (grep for the old .bk- classes in its folder finds 0). npm test -- booking passed and lint found no raw colour. 1440 wide not captured for this screen.") if i < 8
           else step(t, state="waiting", note="Waits on design to sign off the contrast report.", onUser=False, check="Design signs off.") if i == 8
           else step(t, state="todo", check="The flag reads on.") for i, t in enumerate(twelve)]))

# ── 40 steps, waiting (sidebar bar mode past 12) ─────────────────────────
screens = ["bookings", "calendar", "customers", "plans", "coupons", "prices", "staff", "bays", "reports", "settings"]
forty = [f"Move the {s} screen to the new navigation, {part}" for s in screens for part in ["route", "header", "tests", "screenshot"]]
seeds["x-steps-40w"] = dict(project="kit", title="New staff navigation", task=base(
    tier=LIGHT, intent="Staff reach every screen from the new side navigation, and the old top menu is gone.",
    interview=interview("Migrate the staff app to the new navigation", "Staff reach every screen from the new side navigation, and the old top menu is gone.", ["Each of the 10 screens opens from the side navigation."], asStated=True),
    steps=[step(t, check="The screen opens from the side navigation.", proof=f"The screen opened from the side navigation at 1440 wide for {t}: its item highlights, the URL keeps its old path, and the back button returns to the last screen. npm test -- nav passed 31 tests. The old top menu still lists it until the last step.") if i < 26
           else step(t, state="waiting", note="Waits on the staff app release train on Thursday.", onUser=False) if i == 26
           else step(t, state="todo") for i, t in enumerate(forty)]))

# ── 40 steps, a question mid-build (the Build tab opens the steps) ──────
loyalty = [f"{verb} the loyalty {noun}" for noun in ["tiers", "points", "rewards", "emails", "receipts", "staff screens", "reports", "API", "import", "help pages"]
           for verb in ["Model", "Build", "Test", "Ship"]]
LOYALTY_FILES = ["src/staff/BalanceScreen.tsx", "src/staff/BalanceScreen.test.tsx", "src/loyalty/balance.ts"]
seeds["x-steps-40q"] = dict(project="shop", title="Rebuild loyalty", task=base(
    keys=["SHOP-70", "SHOP-71", "SHOP-72"], tier=LIGHT, intent="Customers earn and spend loyalty points on every bake, and staff can see each customer's balance.",
    interview=interview("SHOP-70 rebuild loyalty", "Customers earn and spend loyalty points on every bake, and staff can see each customer's balance.",
                        ["A bake earns points.", "A customer can spend points at checkout.", "Staff see the balance."], asStated=True),
    # The 22nd step (no files) and the 23rd (its plan names files) report in the plain shape; the others keep an old record's log proof.
    steps=[step(t, check="Its test passes.", proof=f"A staff account sees each customer's balance on the {'balance screen' if i == 22 else 'staff screens'}.",
                detail="npm test -- loyalty: 12 pass, 0 fail, 1 skipped (the reports export, a later step). tsc and lint clean.") if i in (21, 22)
           else step(t, check="Its test passes.", proof=f"npm test -- loyalty passed for {t}: 12 pass, 0 fail, 1 skipped (the reports export, a later step). tsc and lint clean. The migration ran on a copy of yesterday's dump with 0 errors in 4.2 s.") if i < 23
           else step(t, state="doing", check="Its test passes.") if i == 23
           else step(t, state="todo", check="Its test passes.") for i, t in enumerate(loyalty)],
    decisions=[{"id": "q40", "question": "Do points earned before the rebuild keep their value?",
                "options": [{"label": "Keep their value", "effect": "Old points convert one to one into new points."},
                            {"label": "Convert at half", "effect": "Old points convert at 50 percent, as the new rewards cost less."}],
                "reversible": True, "status": "waiting", "precedent": None, "answeredBy": None, "choice": None, "note": None,
                "askedAt": NOW - 6 * M, "answeredAt": None, "command": None}],
    # The plan names the files of the last done step: its press on the task page opens it alone in the view.
    plan={"kind": "plan", "version": 1, "status": "approved", "note": None, "by": "user", "choices": [], "revisions": [], "body": {
        "intent": "Customers earn and spend loyalty points on every bake, and staff can see each customer's balance.",
        "context": [], "approach": [], "diagram": None, "structure": [], "outline": None, "changesData": False, "er": None, "decisions": [],
        "steps": [{"title": t, "owner": "claude", "check": "Its test passes.", "serves": [1], "repo": None,
                   "files": LOYALTY_FILES if i == 22 else []} for i, t in enumerate(loyalty)],
        "risk": {"reversible": True, "undo": "A revert removes the loyalty rebuild.", "reach": "Every customer with points.", "unverified": []},
        "notDoing": [], "renames": [], "stakes": {"approachOpen": False, "wideReach": False}, "doubts": []}}))

# ── A question a revert does not undo, in plain words over its own, resting on facts and a source, with one more after it ──
seeds["x-question-one-way"] = dict(project="shop", title="Clean up old accounts", task=base(
    tier=LIGHT, intent="The shop keeps no account of a customer who left more than two years ago.",
    interview=interview("Remove the accounts nobody uses", "The shop keeps no account of a customer who left more than two years ago.",
                        ["No account older than two years is left."], asStated=True),
    steps=[step("List the accounts nobody used for two years", check="The list names each one.", proof="The list names 214 accounts, each with its last visit."),
           step("Remove them", state="doing", check="The list comes back empty.")],
    decisions=[{"id": "d1", "plain": "What happens to the points of a customer whose account we remove?",
                "question": "On `purge_accounts`, do we drop the `loyalty_ledger` rows (FK `ON DELETE CASCADE`) or reassign them to `account_id = 0` first?",
                "options": [{"label": "The points go with the account", "effect": "A customer who comes back starts again from 0 points."},
                            {"label": "Keep the points without a name", "effect": "The yearly totals stay right, and nobody can claim the points."}],
                "whyNow": "The list is ready, and the removal is the next step. 61 of the 214 accounts still hold points.",
                "reason": "nobody asked for points after two years away",
                "reversible": False, "status": "waiting", "precedent": None, "answeredBy": None, "choice": None, "note": None,
                "askedAt": NOW - 25 * M, "answeredAt": None, "command": None, "rests": ["points-left", "accounting", "ledger-code"]},
               {"id": "d2", "question": "Do we write to these customers before we remove them?",
                "options": [{"label": "Write to them", "effect": "Each gets one email, 30 days before."}, {"label": "Do not write", "effect": "The accounts go without a word."}],
                "reversible": True, "status": "waiting", "precedent": None, "answeredBy": None, "choice": None, "note": None,
                "askedAt": NOW - 24 * M, "answeredAt": None, "command": None, "rests": []}],
    grounding=grounding(
        sources=[("ledger-code", "file", "/code/shop/db/schema.sql", None, "Removing an account removes its points too."),
                 ("points-query", "file", "/code/shop/reports/old-accounts.md", None, "214 accounts, 61 of them with points: 8,340 points in all.")],
        consumers=[("accounting", "The accountant", "the yearly total of points", ["points-query"])],
        facts=[("points-left", "61 of the 214 accounts still hold points.", ["points-query"])],
        end=("The accountant", "Counts points of customers who left.", "Counts only customers of the last two years.", ["points-query"]))))

# ── Long everything: title, keys, intent, steps, drifts, unmet lines ────
long_intent = ("A customer who booked through the partner app and then changed their phone number can still find, "
               "move and cancel that booking on the web.")
long_built = {
    "outcome": "A customer who changed their phone number still sees their partner app bookings on the web account page.",
    "changes": [{"text": "The account page reads bookings by the customer's id, not by the phone number they booked with.", "repo": None},
                {"text": "A booking made through the partner app keeps the customer id the partner sends in its webhook.", "repo": None},
                {"text": "The cancel and move buttons work on a partner booking the same way as on a web booking.", "repo": None}],
    "diagram": None, "structure": [], "outline": None,
    "doneWhen": [
        {"line": 1, "met": True, "proof": "A booking made with phone 514-555-0101, then the phone changed to 514-555-0199 in the profile, still shows on the account page under Upcoming (bk_8812), read by customer id. Seen at 1440 and 390 on localhost:3000 as test customer 41.",
         "evidence": [{"kind": "run", "command": "curl -s localhost:3000/account/bookings -H 'Cookie: session=test-customer-41'", "output": "[{\"id\":\"bk_8812\",\"source\":\"partner\",\"slot\":\"2026-11-21T09:30\"}]"},
                      {"kind": "test", "command": "npm test -- account", "output": "PASS src/account/bookings.test.ts (22 tests)"}]},
        {"line": 2, "met": False, "proof": "Not done: moving a partner booking still fails when the partner app holds the slot lock for more than ten minutes. Their API answers 423 Locked until the lock ends, and nothing on our side can lift it. The partner named no date for a shorter lock; the button tells the customer to try later.", "evidence": []},
        {"line": 3, "met": False, "proof": "Not done: the cancel email still goes to the old phone number by text message, because the partner's notification service keeps its own copy of the phone (seen in its log for bk_8812 at 14:02). Our side sends no text. Fixing it needs the partner to read our profile, which is out of this task.",
         "evidence": [{"kind": "cannot", "why": "The SMS provider sends nothing from a laptop: its sandbox keeps no message log."}]},
    ],
    "drifts": [{"text": "The account page also lists bookings made at the counter with the same customer id.", "why": "Staff asked for one list, and the id is the same."},
               {"text": "The partner webhook now refuses a booking with no customer id instead of guessing one by phone.", "why": "A guess by phone attached bookings to the wrong customer twice in the test data."},
               {"text": "The booking list sorts by slot time, not by the time the booking was made.", "why": "Two partner bookings made on the same minute swapped places on every load."}],
    "tryIt": ["Open localhost:3000/account as test customer 41.", "Change the phone number in the profile.", "Open the bookings tab and find the partner booking.", "Press Cancel on it."],
    "visible": True, "checks": [{"command": "npm run lint", "passed": True, "saw": "No lint errors in 212 files."}],
    "media": [], "notDone": ["The cancel email by text message still goes to the old phone number.", "Moving a partner booking with a long slot lock."],
    "reviewedBy": [{"agent": "verification-skeptic", "verdict": "Line 1 holds: the account page reads partner bookings by customer id, and reverting the lookup turns 4 tests red. Lines 2 and 3 are not met and the report says why: the partner's slot lock and its own copy of the phone. No blocker on our side."},
                   {"agent": "correctness-critic", "verdict": "Three blockers fixed in 3e7a0d2 and 9a1f4c6: a webhook with no customer id wrote a booking with a null owner, the list sorted by creation time, and the 423 from the partner showed as a crash. The partner retry on 422 stays a note, with no evidence it happens."},
                   {"agent": "security-reviewer", "verdict": "No blocker: the x-customer header is set by the session middleware, never read from the client, and the webhook checks the partner's signature before it reads the payload. The partner sandbox key in the test fixture is a test key."}],
}
seeds["x-long"] = dict(project="kit", title="SHOP-1042 SHOP-1043 PARTNER-88 OPS-2211 Partner app bookings", task=base(
    keys=["SHOP-1042", "SHOP-1043", "PARTNER-88", "OPS-2211"], tier=LIGHT, intent=long_intent,
    tickets=[{"key": "SHOP-1042", "summary": "Partner bookings vanish after a phone change", "status": "In Progress", "url": "https://example.invalid/browse/SHOP-1042", "problem": None, "notTaken": None, "readAt": NOW - 5 * M},
             {"key": "SHOP-1043", "summary": "Cancel a partner booking from the web", "status": "To Do", "url": "https://example.invalid/browse/SHOP-1043", "problem": None, "notTaken": "The ticket is assigned to Marie, not to you.", "readAt": NOW - 5 * M},
             {"key": "PARTNER-88", "summary": "Webhook sends the customer id", "status": "Waiting for partner", "url": None, "problem": "acli: the ticket is not found or you lack access.", "notTaken": None, "readAt": NOW - 5 * M},
             {"key": "OPS-2211", "summary": "SMS sender", "status": "Done", "url": "https://example.invalid/browse/OPS-2211", "problem": None, "notTaken": None, "readAt": NOW - 5 * M}],
    interview=interview("SHOP-1042: customers who changed their phone number lose sight of the bookings they made through the partner app, and call the shop to cancel.",
                        long_intent,
                        ["A partner booking shows on the account page after a phone change.",
                         "The customer can move a partner booking to another free slot.",
                         "The customer can cancel a partner booking, and gets the cancel message on their current phone."],
                        ["No change to the partner app itself.", "No merge of duplicate customer accounts."],
                        ["The partner's webhook contract, which partners call.", "The SMS provider's monthly cost."], asStated=False),
    steps=[step("Read partner bookings by the customer id that the partner sends in its webhook, not by phone number", check="A booking made with an old phone shows for the customer id.", proof="curl -s localhost:3000/account/bookings -H 'x-customer: 41' returned bk_8812 after the phone change from 514-555-0101 to 514-555-0199, read by customer id. test/partner-bookings.test.ts passes 9 tests; reverting to the phone lookup turned 4 red (commit 3e7a0d2)."),
           step("Keep the customer id on every partner booking, and refuse a partner booking that comes with no customer id", check="A webhook with no id gets HTTP 422.", proof="The webhook test posted a partner payload with no customer id and got HTTP 422 with code missing_customer_id; no booking row was written (count stayed 214). A payload with the id still gets 201. The partner's own retry on a 422 was not tested: their sandbox was down (commit 9a1f4c6)."),
           step("Make the cancel and move buttons work on partner bookings, including the slot lock the partner app holds", check="Cancel and move work on bk_8812.", proof="Cancel worked on bk_8812: the partner API answered 200 and the booking reads cancelled on both sides. Move failed on a slot the partner app had locked for twelve minutes: their API answered 423 Locked, and our button showed Could not move, try later. A move after the lock ended worked."),
           step("Cancel a real partner booking from the live account page of a customer whose phone number changed, and check the cancel message reaches the new phone", state="todo", check="The new phone gets the cancel message.", afterLanding=True)],
    built={"kind": "built", "version": 3, "status": "waiting", "note": "Moving still fails on a locked slot.", "by": "user", "body": long_built,
           "ran": [{"repo": "kit", "command": "npm run check -- --filter=api --filter=web --filter=partner-webhooks --concurrency=4 --continue", "commit": "c0ffee1", "exit": 0, "output": "", "at": NOW - 4 * M}], "drifts": [],
           "after": ["Cancel a real partner booking from the live account page of a customer whose phone number changed, and check the cancel message reaches the new phone"]}))

# ── A 400-file diff and a long raw check output, cut as the host cuts it ─
real_output = "".join(f"  ✓ packages/pkg-{i // 20 + 1}/file-{i}.ts lint, types and unit tests ({i % 7 + 1} ms)\n" for i in range(1, 401))[-4000:]
diff_built = {
    "outcome": "A customer whose loyalty record is gone can delete their account from the app, and the account is really deleted.",
    "changes": [{"text": "Deleting an account with no loyalty user soft-deletes the account row instead of failing.", "repo": None},
                {"text": "The deletion test requires the soft-deleted row to exist before it checks deletedAt.", "repo": None}],
    "diagram": None, "structure": [], "outline": None,
    "doneWhen": [{"line": 1, "met": True, "proof": "The deletion of account 7, with no loyalty user, set deletedAt on its row (2026-11-20 10:14:02) and left its bookings in place; SELECT deleted_at FROM accounts WHERE id=7 reads it back. The loyalty service got no call, seen in its request log. Seen on the test database only.",
                  "evidence": [{"kind": "run", "command": "npm run test:integration -- account-deletion", "output": "PASS account-deletion.integration.spec.ts (3 tests)"}]}],
    "drifts": [], "tryIt": [], "visible": False, "checks": [], "media": [], "notDone": [], "reviewedBy": [],
}
seeds["x-diff"] = dict(project="big", title="BIG-2273 Drop orphan users", task=base(
    keys=["BIG-2273"], tier=LIGHT, intent=diff_built["outcome"],
    interview=interview("BIG-2273 delete the account when the loyalty user is missing", diff_built["outcome"], ["The account row is soft-deleted when no loyalty user exists."], asStated=True),
    steps=[step("Soft-delete the account when the loyalty user is missing", check="The integration test deletes account 7.", proof="The account integration spec passed 3 tests on the test database: account 7 with no loyalty user soft-deletes, an account with one deletes it at the loyalty service first, and a missing account answers 404. tsc, lint and prettier pass. Run once on CI's image too (commit 8f3b2a7)."),
           step("Require the soft-deleted row in the test", check="The test fails when the row is gone.", proof="The test failed on a removed row and passed on a soft-deleted one: with deletedAt checked it reads the row back, and with the row hard-deleted it answers expected row, got null. Reverting the soft delete turned it red, as it should (commit 8f3b2a7).")],
    built={"kind": "built", "version": 1, "status": "waiting", "note": None, "by": "user", "body": diff_built,
           "ran": [{"repo": "big", "command": "npm run check", "commit": "e0795c0", "exit": 0, "output": real_output, "at": NOW - 7 * M}]}))

# ── A failed check: named sub-checks, one failing, and a long raw output ─
failed_output = ("".join(f"FAIL src/booking/rule-{i}.test.ts\n  expected {i * 2} to equal {i}\n    at Object.<anonymous> (src/booking/rule-{i}.test.ts:{i + 10}:5)\n" for i in range(1, 60))
                 + "  ✗ unit tests\n" + "".join(f"  ✓ lint packages/pkg-{i}\n" for i in range(1, 9)) + "  ✓ types\n")[-4000:]
failed_built = {
    "outcome": "Each booking rule doubles its weekend weight.",
    "changes": [{"text": "The booking rules double their weight on weekends.", "repo": None}],
    "diagram": None, "structure": [], "outline": None,
    "doneWhen": [{"line": 1, "met": False, "proof": "Not met: the rule tests fail on 59 rules. npm test -- rules exits 1 with 59 failing, all in vendor/other-*.ts, which main changed after this branch was cut; each expects the old weight. The fix waits on main's owners to say whether vendor rules double too.", "evidence": []}],
    "drifts": [], "tryIt": [], "visible": False, "checks": [], "media": [], "notDone": [], "reviewedBy": [],
}
seeds["x-check-failed"] = dict(project="big", title="Double weekends", task=base(
    tier=LIGHT, intent=failed_built["outcome"],
    interview=interview("Double the weekend weight of each booking rule", failed_built["outcome"], ["Each rule's weekend weight is twice its weekday weight."], asStated=True),
    steps=[step("Double each rule's weekend weight", check="The rule tests pass.", proof="npm test -- rules ran the 13 rules on 2026-11-21, a Saturday: each returns twice its weekday weight (rule 4: 8 to 16). The 59 rules in vendor/ were not touched. tsc and lint clean. The rules on a public holiday were not checked (commit 2c7e9b1).")],
    built={"kind": "built", "version": 2, "status": "waiting", "note": None, "by": "user", "body": failed_built,
           "ran": [{"repo": "big", "command": "npm run check", "commit": "b16f00d", "exit": 1, "output": failed_output, "at": NOW - 3 * M}]}))

# ── Built with every optional section empty, sent back by the chief ─────
empty_built = {
    "outcome": "The receipt footer names the shop's opening hours.",
    "changes": [{"text": "The receipt footer prints the opening hours.", "repo": None}],
    "diagram": None, "structure": [], "outline": None, "doneWhen": [], "drifts": [], "tryIt": [], "visible": False,
    "checks": [], "media": [], "notDone": [], "reviewedBy": [],
}
seeds["x-built-empty"] = dict(project="kit", title="Hours on receipts", task=base(
    tier=LIGHT, intent=empty_built["outcome"],
    steps=[step("Print the opening hours in the receipt footer", check="The footer shows the hours.", proof="test/receipt-footer.test.ts passes 3 tests. The receipt printed Mon-Sat 7:00-22:00 in its footer, Sun 9:00-17:00 on the line under it, read from the hours table. A shop with no hours set prints no line. The printed receipt was not checked, only the email (commit 1d4f8a3).")],
    built={"kind": "built", "version": 1, "status": "sent-back", "note": "Use the hours from the shop settings, not a constant.", "by": "chief",
           "body": empty_built, "ran": [{"repo": "kit", "command": "none", "commit": "", "exit": None, "output": "The project names no check, on purpose.", "at": NOW - 9 * M}]},
    # Its phase last changed 5 hours ago: Done lists it after the seeds done since.
    phases=[{"phase": "user", "at": NOW - 6 * H}, {"phase": "building", "at": NOW - 5 * H}]))

# ── Accepted, and the landing waits on Claude's fix ──────────────────────
seeds["x-land-blocked"] = dict(project="kit", title="Bay on receipts", task=base(
    tier=LIGHT, intent="The receipt names the bay the car was baked in.", landing="main",
    steps=[step("Print the bay number on the receipt", check="The receipt shows Bay 2.", proof="npm test -- receipt passed 9 tests. The receipt printed Bay 2 for booking bk_4410, read from the booking's bay, and a booking with no bay (walk-in) prints no bay line. Seen in the email preview at 600 wide; tsc and lint clean (commit 5a0c7e2).")],
    built={"kind": "built", "version": 1, "status": "approved", "note": None, "by": "user",
           "body": {**empty_built, "outcome": "The receipt names the bay the car was baked in.", "changes": [{"text": "The receipt prints the bay number.", "repo": None}]},
           "ran": [{"repo": "kit", "command": "npm run check", "commit": "a11b0e2", "exit": 0, "output": "  ✓ lint\n  ✓ types\n  ✓ unit tests\n", "at": NOW - 5 * M}]},
    land={"state": "blocked", "tries": 2, "detail": "kit: the recheck after the rebase fails in src/receipt.test.ts.", "commits": [], "at": NOW - 2 * M}))

# ── Accepted by the chief with the drift it kept, and the plugin lands it on main, in its check stage ──
seeds["x-landing"] = dict(project="kit", title="Bake time on receipts", task=base(
    tier=LIGHT, intent="The receipt names how long the bake took.", landing="main",
    steps=[step("Print the bake duration on the receipt", check="The receipt shows 12 min.", proof="npm test -- receipt passed 10 tests. The receipt printed 12 min for booking bk_4411, from its start 10:02:11 and end 10:14:40 rounded down. A bake still running prints no duration. Seen in the email preview; the printer was not checked (commit 7e3b1f9).")],
    built={"kind": "built", "version": 1, "status": "approved", "note": None, "by": "chief",
           "body": {**empty_built, "outcome": "The receipt names how long the bake took.", "changes": [{"text": "The receipt prints the bake duration.", "repo": None}],
                    "drifts": [{"text": "The duration rounds up to the next whole minute.", "why": "A bake of 11 min 40 s read as 11 min, shorter than the timer showed."}]},
           "ran": [{"repo": "kit", "command": "npm run check", "commit": "d0e1a55", "exit": 0, "output": "  ✓ lint\n  ✓ types\n", "at": NOW - 1 * M}]},
    land={"state": "landing", "tries": 1, "detail": None, "commits": [], "at": NOW - 5 * M,
          "stages": ["turn", "rebase", "check", "fast-forward"], "line": "unit tests: 412 passed, 3 running (src/receipt/duration.test.ts)",
          "lines": ["> kit@1.4.0 check", "> npm run lint && npm run types && npm run test", "lint: 0 problems (12 s)", "types: 0 errors (31 s)",
                    "unit tests: src/booking ✓ 88", "unit tests: src/bays ✓ 41", "unit tests: src/receipt/total.test.ts ✓ 19",
                    "unit tests: src/receipt/tip.test.ts ✓ 7", "unit tests: src/receipt/bay.test.ts ✓ 9", "unit tests: 412 passed, 3 running (src/receipt/duration.test.ts)"]},
    landTrail=[{"stage": "rest", "at": NOW - 6 * M}, {"stage": "turn", "at": NOW - 5 * M},
               {"stage": "rebase", "at": NOW - 4 * M, "result": "Rebased 3 commits onto main at 4f2a9c1, with no conflict"},
               {"stage": "check", "at": NOW - 4 * M + 2000, "command": "npm run check"}]))

# ── The landing on main in each state the Land view leads with: one task, the same receipt change, at each point ──
LAND_STAGES = ["turn", "rebase", "check", "fast-forward"]
REBASED = {"stage": "rebase", "result": "Rebased 2 commits onto main at 4f2a9c1, with no conflict"}
CHECK_LINES = ["> kit@1.4.0 check", "lint: 0 problems (11 s)", "types: 0 errors (29 s)", "unit tests: 415 passed (48 s)"]
CHECKED = {"stage": "check", "command": "npm run check", "result": "Passed on 9e1d0b2", "lines": CHECK_LINES}


def land_state(title, land, trail):
    """A task accepted on main whose landing is in one state: trail lists (entry, minutes ago), oldest first."""
    return dict(project="kit", title=title, task=base(
        tier=LIGHT, intent="The receipt names the bake program.", landing="main",
        steps=[step("Print the bake program on the receipt", check="The receipt shows Program: Deluxe.", proof="npm test -- receipt passed 11 tests. The receipt printed Program: Deluxe for booking bk_4420, read from the booking's program (commit 9e1d0b2).")],
        built={"kind": "built", "version": 1, "status": "approved", "note": None, "by": "user",
               "body": {**empty_built, "outcome": "The receipt names the bake program.", "changes": [{"text": "The receipt prints the bake program.", "repo": None}]},
               "ran": [{"repo": "kit", "command": "npm run check", "commit": "9e1d0b2", "exit": 0, "output": "  ✓ lint\n  ✓ types\n", "at": NOW - 20 * M}]},
        land=land and {"tries": 1, "detail": None, "commits": [], "stages": LAND_STAGES, **land},
        landTrail=[{**entry, "at": NOW - ago * M} for entry, ago in trail]))


# The fast gallery's working thread with no stored events reads a turn that started in 1970: this one reads at rest.
seeds["x-land-rest"] = land_state("Program, at rest", None, [({"stage": "rest"}, 1)])
seeds["x-land-rebasing"] = land_state("Program, rebasing", {"state": "landing", "at": NOW - 2 * M},
                                      [({"stage": "rest"}, 3), ({"stage": "turn"}, 2), ({"stage": "rebase"}, 1)])
seeds["x-land-conflict"] = land_state("Program, conflict",
                                      {"state": "blocked", "detail": "kit: the rebase on main conflicts\nsrc/receipt/print.ts\nsrc/receipt/print.test.ts", "at": NOW - 1 * M},
                                      [({"stage": "rest"}, 4), ({"stage": "turn"}, 3), ({"stage": "rebase"}, 2)])
seeds["x-land-check-failed"] = land_state("Program, check fails",
                                          {"state": "blocked", "tries": 2, "at": NOW - 1 * M,
                                           "detail": "kit: its check failed on 9e1d0b2 after the rebase on main\nexit 1\n✗ unit tests (52 s)\n  print.test.ts > a booking with no program prints no line\n    expected \"\" to be undefined\n1 failed, 414 passed"},
                                          [({"stage": "rest"}, 6), ({"stage": "turn"}, 5), (REBASED, 5), ({"stage": "check", "command": "npm run check"}, 4)])
seeds["x-land-ff"] = land_state("Program, fast-forward", {"state": "landing", "at": NOW - 6 * M},
                                [({"stage": "rest"}, 7), ({"stage": "turn"}, 6), (REBASED, 6), (CHECKED, 5), ({"stage": "fast-forward"}, 0)])
seeds["x-land-landed"] = land_state("Program, landed",
                                    {"state": "landed", "commits": [{"repo": "kit", "commit": "9e1d0b2", "base": "4f2a9c1"}], "at": NOW - 1 * M},
                                    [({"stage": "rest"}, 8), ({"stage": "turn"}, 7), (REBASED, 7), (CHECKED, 6),
                                     ({"stage": "fast-forward", "result": "Moved main from 4f2a9c1 to 9e1d0b2"}, 2)])
seeds["x-land-held"] = land_state("Program, held",
                                  {"state": "blocked", "detail": "held: you paused it until the receipt printer firmware ships", "at": NOW - 2 * M},
                                  [({"stage": "rest"}, 4), ({"stage": "turn"}, 3)])

# ── Accepted, and its landing waits its turn behind another task's landing on the repo ──
seeds["x-land-queued"] = dict(project="kit", title="Tip on receipts", task=base(
    tier=LIGHT, intent="The receipt shows the tip the customer left.", landing="main",
    steps=[step("Print the tip on the receipt", check="The receipt shows a tip of 2.00.", proof="npm test -- receipt passed 10 tests. The receipt printed a tip of 2.00 for booking bk_4413, under the total and before the tax line, as the Stripe charge (pi_test_6Lm) split it. A booking with no tip prints no line (commit 0f9a2d6).")],
    built={"kind": "built", "version": 1, "status": "approved", "note": None, "by": "user",
           "body": {**empty_built, "outcome": "The receipt shows the tip the customer left.", "changes": [{"text": "The receipt prints the tip.", "repo": None}]},
           "ran": [{"repo": "kit", "command": "npm run check", "commit": "e2f3a01", "exit": 0, "output": "  ✓ lint\n  ✓ types\n", "at": NOW - 3 * M}]},
    land={"state": "landing", "tries": 1, "detail": None, "commits": [], "at": NOW - 2 * M,
          "stages": ["turn", "rebase", "check", "fast-forward"], "ahead": {"threadId": "thr_ahead", "title": "Bake time on receipts"}},
    landTrail=[{"stage": "rest", "at": NOW - 3 * M}, {"stage": "turn", "at": NOW - 2 * M}]))

# ── Accepted by the chief with its drifts and internal choices, no landing yet: both read, with no press ──
seeds["x-chief-kept"] = dict(project="kit", title="Bay in booking email", task=base(
    tier=LIGHT, intent="The booking email names the bay.", landing="main",
    steps=[step("Print the bay in the booking email", check="The email shows Bay 3.", proof="test/booking-email.test.ts passes 5 tests. The email for booking bk_4412 printed Bay 3 under the slot time, read from the booking; a booking moved to bay 1 after it was made printed Bay 1. Postmark sandbox preview checked at 600 wide (commit 4b6e8c1).")],
    built={"kind": "built", "version": 1, "status": "approved", "note": None, "by": "chief",
           "body": {**empty_built, "outcome": "The booking email names the bay.", "changes": [{"text": "The booking email prints the bay.", "repo": None}],
                    "drifts": [{"text": "The email also names the bay in its subject line.", "why": "Customers read the subject first, and the body sits below the fold."},
                               {"text": "The email names the bay by its number and by the colour of its door, as the signs at both shop entrances use the colour.",
                                "why": "Three customers last week drove to bay 3 at the wrong entrance, as both entrances number from 1."}],
                    "internals": [{"text": "The bay's door colour comes from the bays table, not from a constant.", "why": "The plan named no source, and the table already holds it."}]},
           "ran": [{"repo": "kit", "command": "npm run check", "commit": "d0e1a55", "exit": 0, "output": "  ✓ lint\n  ✓ types\n", "at": NOW - 1 * M}]}))

# ── Replies already posted: what the pane keeps showing ─────────────────
seeds["x-replies-sent"] = dict(project="shop", title="Price on slot picker", task=base(
    keys=["SHOP-64"], tier=LIGHT, intent="A customer sees each slot's price before picking it.",
    interview=interview("SHOP-64 price on the slot picker", "A customer sees each slot's price before picking it.", ["Each slot shows its price."], asStated=True),
    steps=[step("Show the price under each slot", check="Each slot shows its price.", proof="npm test -- picker passed 7 tests. The picker showed 18.00 under each slot on a weekday, 22.00 on Saturday slots, and the member price 15.00 for a signed-in plan holder, read from /api/prices. At 390 wide the price sits under the time with no wrap (commit 2a5d7f0).")],
    opened=[{"repo": "shop", "url": "https://github.com/demo/shop/pull/140", "number": 140, "state": "open", "checks": "passing",
             "review": "waiting", "comments": [], "blocked": False, "readAt": NOW - 2 * M}],
    replies={"kind": "replies", "version": 1, "status": "approved", "note": None, "kept": [True, True, False], "body": {"repo": "shop", "replies": [
        {"thread": "PRRT_10", "where": "src/pages/slots.tsx:31", "comment": "The price shows the old rate on weekends.",
         "reply": "Fixed: the picker reads the weekend rate from the price table.", "change": "slots.tsx reads the weekend rate.", "asks": False},
        {"thread": "PRRT_11", "where": "src/pages/slots.tsx:52", "comment": "Format with the shared money formatter.",
         "reply": "Done: the price uses formatMoney.", "change": "slots.tsx uses formatMoney.", "asks": False},
        {"thread": "PRRT_12", "where": "src/prices.ts:9", "comment": "Nit: rename rate to price.",
         "reply": "Kept as rate, since the table calls it rate.", "change": None, "asks": False}]}}))

# ── Corrections of the pull request's description: with a reply, alone after a change request with no comment, and already posted ──
def reviewed(key, number, title, intent, replies, **more):
    """A task whose pull request a colleague reviewed, with what its session drafted for the review."""
    return dict(project="shop", title=title, task=base(
        keys=[key], tier=LIGHT, intent=intent,
        interview=interview(f"{key} {title}", intent, ["The page shows it."], asStated=True),
        steps=[step(title, check="The page shows it.", proof="The booking page showed it at both widths.")],
        opened=[{"repo": "shop", "url": f"https://github.com/demo/shop/pull/{number}", "number": number, "state": "open", "checks": "passing",
                 "review": "changes", "blocked": False, "readAt": NOW - 2 * M, "comments": more.pop("comments", [])}],
        replies={"kind": "replies", "version": 1, "status": "waiting", "note": None, "kept": [], **more, "body": {"repo": "shop", **replies}}))

RETRY = {"was": "The payment call retries 3 times.", "now": "The payment call runs once: a retry could charge twice."}
LONG_CORRECTIONS = [RETRY,
    {"was": "- `apps/storefront-web/src/features/booking/components/opening-hours/OpeningHoursBannerWithHolidayOverrides.tsx` reads the holidays from a constant\n- The constant holds 2026 only",
     "now": "- `apps/storefront-web/src/features/booking/components/opening-hours/OpeningHoursBannerWithHolidayOverrides.tsx` reads the holidays from the holidays table\n- The table holds each year the shop entered"},
    {"was": "\nQA: set the clock to 2026-12-25.", "now": ""}]
CHARGE_REPLY = {"thread": "PRRT_20", "where": "src/payments/charge.ts:41", "comment": "Can a retry charge the card twice?", "reply": "Yes, so I removed the retry: the call now runs once.", "change": "charge.ts calls the gateway once.", "asks": False}
seeds["x-replies-corrected"] = reviewed("SHOP-67", 146, "Charge at booking", "A customer pays when they book.", {"replies": [CHARGE_REPLY], "description": LONG_CORRECTIONS},
    comments=[thread("shop", 146, "PRRT_20", "src/payments/charge.ts:41", "marie-dev")])
seeds["x-correction-alone"] = reviewed("SHOP-68", 147, "Refund at the till", "Staff refund a booking at the till.", {"replies": [], "description": [RETRY]})
seeds["x-correction-sent"] = reviewed("SHOP-69", 148, "Tip at checkout", "A customer adds a tip at checkout.", {"replies": [CHARGE_REPLY], "description": [RETRY]}, status="approved", kept=[True], described=True)

# ── Opened pull requests: one can merge, one fails its checks and conflicts, one waits on a push ──
seeds["x-pulls-opened"] = dict(project="shop", title="Block bay to clean", task=base(
    keys=["SHOP-66"], tier=MEDIUM, intent="Staff can block a bay for cleaning, and customers cannot book it while it is blocked.", landing="pull-request",
    # Its pull requests opened 40 minutes ago, and GitHub's checks still run on one: the stage list's checks stage.
    landTrail=[{"stage": "drafted", "at": NOW - 55 * M}, {"stage": "pr-checks", "at": NOW - 40 * M}],
    interview=interview("SHOP-66 block a bay", "Staff can block a bay for cleaning, and customers cannot book it while it is blocked.", ["A blocked bay takes no booking."], asStated=True),
    steps=[step("Block a bay in the API", repo="shop", check="A booking on a blocked bay gets 409.", proof="curl -X POST localhost:3000/bookings -d bay=2 got 409 bay_blocked while bay 2 was blocked, and 201 after the block ended at 14:00. test/block.test.ts passes 6 tests; removing the check turned 2 red. tsc and lint clean (commit 6d1e9a4)."),
           step("Add the Block button in the staff app", repo="staff-app", check="The button blocks bay 2.", proof="In the staff app on the simulator (iPad, iOS 18.1), the Block button blocked bay 2 until 14:00: the API listed the block, and the booking page showed bay 2 greyed out with Blocked until 14:00. Unblock lifted it at once (staff-app commit 3c8f0b5).")],
    opened=[{"repo": "shop", "url": "https://github.com/demo/shop/pull/142", "number": 142, "state": "open", "checks": "passing",
             "review": "approved", "approvedBy": ["omar-dev"], "base": "main", "head": "6d1e9a4c07", "comments": [], "blocked": False, "readAt": NOW - 3 * M},
            {"repo": "staff-app", "url": "https://github.com/demo/staff-app/pull/57", "number": 57, "state": "open", "checks": "failing",
             "review": "waiting", "comments": [], "blocked": True, "conflict": True, "readAt": NOW - 3 * M},
            {"repo": "kit", "url": "https://github.com/demo/kit/pull/31", "number": 31, "state": "open", "checks": "running",
             "review": "changes", "blocked": False, "readAt": NOW - 3 * M,
             "comments": [thread("kit", 31, "PRRT_20", "packages/kit/src/components/calendar/availability/AvailabilityGridWithStaffOverrides.tsx:118", "coderabbitai[bot]"),
                          thread("kit", 31, "PRRT_21", "the pull request", "julia-torres", waitsOn="reviewer")],
             "push": {"from": "4be01c9a7d", "to": "91f3e2d0aa", "forced": True}}]))

# ── Opened pull requests in every state, one with no number yet, six across three repos: the row's line clips ──
def pull(repo, number, state, checks="passing", review="waiting"):
    url = f"https://github.com/demo/{repo}/pull/{number if number is not None else 'new'}"
    return {"repo": repo, "url": url, "number": number, "state": state, "checks": checks, "review": review,
            "approvedBy": ["marie-dev"] if review == "approved" else [], "base": "main", "comments": [], "blocked": False, "head": "5ad21c0b9e", "readAt": NOW - 4 * M}

seeds["x-pulls-every-state"] = dict(project="shop", title="Split app packages", task=base(
    keys=["SHOP-70"], tier=MEDIUM, intent="Each part of the booking app builds and ships on its own.",
    interview=interview("SHOP-70 split the app", "Each part of the booking app builds and ships on its own.", ["Each package builds alone."], asStated=True),
    steps=[step("Split the packages", repo="shop", check="Each package builds alone.", proof="npm run build passed in each of the 4 packages alone (api 41 s, web 63 s, staff 52 s, shared 9 s), each from a clean node_modules. npm test passed in each (412 tests in all). The Docker image was not rebuilt; CI builds it on the pull request (commit 9e2b4d7).")],
    opened=[pull("shop", 150, "merged"), pull("shop", 151, "open", checks="failing"), pull("staff-app", 60, "draft"),
            pull("staff-app", 61, "closed"), pull("kit", 33, "open", review="changes"), pull("kit", None, "open")]))

# ── Open pull requests each held by someone else: a branch rule, running checks, no review asked, failed checks that wait on a budget ──
seeds["x-pulls-waits"] = dict(project="shop", title="Price on bay screen", task=base(
    keys=["SHOP-73"], tier=LIGHT, intent="The bay screen shows the price of the bake in progress.",
    interview=interview("SHOP-73 price on the bay screen", "The bay screen shows the price of the bake in progress.", ["The bay screen shows the price."], asStated=True),
    steps=[step("Show the price on the bay screen", repo="shop", check="The bay screen shows $12.", proof="The bay screen preview at localhost:3000/bay/2 showed $12 above the countdown in 96 px type, read from /api/prices for bay 2. A price change in the admin reached the screen in 10 s. The real bay screen (1080 x 1920, portrait) was not checked (commit 1b7c3e8).")],
    opened=[{**pull("shop", 170, "open", review="approved"), "blocked": True}, pull("kit", 40, "open", checks="running"),
            pull("staff-app", 62, "open", review="none"),
            {**pull("pay-api", 12, "open", checks="failing"), "failedRun": "a1b2c3d\nhttps://github.com/demo/pay-api/actions/runs/12043567890/job/33580012345",
             "outside": {"who": "the GitHub Actions budget", "run": "a1b2c3d\nhttps://github.com/demo/pay-api/actions/runs/12043567890/job/33580012345", "at": NOW - 20 * M,
                         "evidence": "The job was not started because recent account payments have failed or the spending limit was reached: https://github.com/demo/pay-api/actions/runs/12043567890/job/33580012345"}}]))

# ── Open, draft and closed pull requests in one repo, one waiting on a push so the row is the user's: each state's mark fits ──
seeds["x-pulls-marks"] = dict(project="shop", title="Retire booking page", task=base(
    keys=["SHOP-71"], tier=LIGHT, intent="Customers book on the new page only.",
    interview=interview("SHOP-71 retire the old page", "Customers book on the new page only.", ["The old page redirects."], asStated=True),
    steps=[step("Redirect the old page", repo="shop", check="The old page redirects.", proof="curl -I localhost:3000/book-old got 301 to /book, with the query kept (?bay=2 stays ?bay=2). test/redirect.test.ts passes 3 tests. Google's old links still use /book-old; the 301 keeps their rank, as the SEO note asked (commit 8a4f6d2).")],
    opened=[{**pull("shop", 160, "open"), "push": {"from": "5ad21c0b9e", "to": "c07e41f2d3", "forced": False}},
            pull("shop", 161, "draft"), pull("shop", 162, "closed")]))

# ── A pull request the Open press found already on the branch: GitHub's title and body differ, a reviewer was refused ──
seeds["x-pulls-differs"] = dict(project="shop", title="Bay timer on screen", task=base(
    keys=["SHOP-74"], tier=LIGHT, intent="The bay screen counts down the minutes left in the bake.",
    interview=interview("SHOP-74 bay timer", "The bay screen counts down the minutes left in the bake.", ["The bay screen counts down."], asStated=True),
    steps=[step("Count down on the bay screen", repo="shop", check="The screen shows 4 min left.", proof="The bay screen preview showed 4 min left for a bake that started 8 min ago with a 12 min program, counting down each second from /api/bays/2. At 0 it shows Done. test/countdown.test.ts passes 4 tests; the real screen was not checked (commit 5c9e1a3).")],
    pulls={"kind": "pulls", "version": 1, "status": "approved", "note": None, "body": {"pulls": [
        {"repo": "shop", "title": "[SHOP-74] feat(bay): count down the minutes left in the bake", "why": "Customers ask staff how long the bake still takes.",
         "changes": ["The bay screen counts down the minutes left."], "risk": {"reversible": True, "undo": "A revert removes the countdown.", "reach": "Customers at the bay."},
         "qa": [], "reviewers": ["marie-dev", "omar-dev"], "base": "main", "sections": [], "template": None,
         "body": "## Why\nCustomers ask staff how long the bake still takes.\n\n## Changes\n- The bay screen counts down the minutes left."}]}},
    opened=[{**pull("shop", 473, "open", checks="running"),
             "differs": {"title": "[SHOP-74] feat(bay): show a timer", "body": "## Why\nCustomers want a timer.",
                         "reviewers": ["omar-dev"], "refused": "GraphQL: Could not add requested reviewers to pull request. (requestReviewsByLogin)"}}]))

# ── Differences with no draft left: GitHub's body is empty on one, and only the ask of the reviewers failed on the other (Keep alone) ──
seeds["x-pulls-differs-bare"] = dict(project="shop", title="Bay timer sound", task=base(
    keys=["SHOP-75"], tier=LIGHT, intent="The bay screen beeps when the bake ends.",
    interview=interview("SHOP-75 bay timer sound", "The bay screen beeps when the bake ends.", ["The screen beeps at the end."], asStated=True),
    steps=[step("Beep at the end of the bake", repo="shop", check="The screen beeps at 0 min.", proof="The preview beeped at 0 min: the browser played done.mp3 (0.8 s) once when the countdown reached 0, and not again on a reload. Chrome needs a press on the page first to allow sound, which the bay screen's kiosk mode gives. Not checked on the real screen (commit 2f8d4b6).")],
    opened=[{**pull("shop", 480, "open"), "differs": {"title": None, "body": "", "reviewers": [], "refused": None}},
            {**pull("kit", 41, "open"), "differs": {"title": None, "body": None, "reviewers": ["omar-dev"],
                                                    "refused": "HTTP 502: Bad Gateway (https://api.github.com/graphql)"}}]))

# ── An opened pull request that is ready: approved, its checks pass, nothing to push ──
seeds["x-merge-ready"] = dict(project="shop", title="Bay on receipts", task=base(
    keys=["SHOP-72"], tier=LIGHT, intent="The receipt names the bay the car was baked in.",
    interview=interview("SHOP-72 bay number on the receipt", "The receipt names the bay the car was baked in.", ["A receipt shows its bay."], asStated=True),
    steps=[step("Print the bay on the receipt", repo="shop", check="A receipt shows Bay 2.", proof="npm test -- receipt passed 9 tests. The receipt preview showed Bay 2 under the slot time for booking bk_4410, and no bay line for a walk-in. tsc, lint and prettier clean; the email preview at 600 wide shows no wrap (commit 7d3a9c1).")],
    opened=[{"repo": "shop", "url": "https://github.com/demo/shop/pull/150", "number": 150, "state": "open", "checks": "passing",
             "review": "approved", "approvedBy": ["marie-dev"], "base": "main", "comments": [], "blocked": False, "conflict": False, "head": "7d3a9c1e42", "readAt": NOW - 2 * M}]))

# ── A light plan that proceeded, revised once after a send-back ─────────
plan_body = {
    "intent": "A customer can book two bays at once for a fleet of cars.",
    "context": [{"text": "A booking holds one bay today.", "source": "src/bookings.ts:12"}],
    "approach": [{"text": "A booking holds a list of bays, and the slot picker offers a count.", "repo": "kit"}],
    "diagram": None, "structure": [], "outline": None, "changesData": False, "er": None, "decisions": [],
    "steps": [{"title": "Let a booking hold several bays", "owner": "claude", "check": "A booking of 2 bays reserves both.", "serves": [1], "repo": None},
              {"title": "Offer a bay count in the slot picker", "owner": "claude", "check": "The picker offers 1 to 4.", "serves": [1], "repo": None}],
    "risk": {"reversible": True, "undo": "A revert removes the list of bays.", "reach": "Customers who book more than one bay.", "unverified": []},
    "notDoing": ["No fleet discount."], "stakes": {"approachOpen": False, "wideReach": False}, "doubts": [], "revision": "You asked for a count, not a list of bay numbers."}
seeds["x-plan-revised"] = dict(project="kit", title="Book fleet bays", task=base(
    tier=LIGHT, intent=plan_body["intent"],
    interview=interview("Fleet customers want to book two bays at once", plan_body["intent"], ["A booking of 2 bays reserves both."], asStated=True),
    steps=[step("Let a booking hold several bays", check="A booking of 2 bays reserves both.", proof="test/multi-bay.test.ts passes 6 tests: the test booked bays 1 and 2 in one booking, both slots read taken, and a cancel freed both. A booking of 3 bays when only 2 are free is refused with 409 and nothing booked. tsc and lint clean (commit 4f1b7e0)."),
           step("Offer a bay count in the slot picker", state="waiting", note="Waits on the fleet customer's sign-off on the count.", onUser=False, check="The picker offers 1 to 4.")],
    plan={"kind": "plan", "version": 2, "status": "approved", "note": None, "by": "plugin", "body": plan_body, "choices": [],
          "revisions": [{"version": 2, "why": "You asked for a count, not a list of bay numbers.", "at": NOW - 2 * H}]}))

# ── A plan a step back withdrew (thr_ztatimmkt6): the intent was asked again while plan v1 waited, and is agreed again ──
WITHDRAWN = "The intent was asked again after this was written: the session writes it again from the new state."
withdrawn_body = dict(plan_body, intent="A Built report lists only the drifts that matter, and the chief judges them.",
                      decisions=[{"plain": None, "question": "Should a Built report that has drifts still wait for your Accept?",
                                  "options": [{"label": "Yes, it still waits", "effect": "A report with drifts waits for your Accept."},
                                              {"label": "No, the chief judges it", "effect": "A report with drifts goes on once the chief judged them."}]}],
                      revision=None)
seeds["x-plan-withdrawn"] = dict(project="kit", title="Judge drifts by the chief", task=base(
    tier=LIGHT, intent=withdrawn_body["intent"],
    interview=interview("Drifts should be judged by the chief, and fewer of them shown", withdrawn_body["intent"], ["A report shows only the drifts that matter."], asStated=True),
    plan={"kind": "plan", "version": 1, "status": "withdrawn", "note": WITHDRAWN, "by": "user", "body": withdrawn_body, "choices": [0], "revisions": []},
    decisions=[{"id": "w1", "question": "Does the chief see a drift the user kept before?",
                "options": [{"label": "Yes", "effect": "The chief judges every drift."}, {"label": "No", "effect": "The chief judges new drifts only."}],
                "reversible": True, "status": "withdrawn", "why": WITHDRAWN, "phase": "plan", "precedent": None, "answeredBy": None, "choice": None, "note": None,
                "askedAt": NOW - 40 * M, "answeredAt": None, "command": None, "rests": []}]))

# ── PR drafts a step back withdrew: plan v2 waits for a decision, and the drafts of v1's build wait on nothing ──
seeds["x-pulls-withdrawn"] = dict(project="shop", title="Fleet bays on the PR", task=base(
    tier=LIGHT, intent=plan_body["intent"],
    interview=interview("Fleet customers want to book two bays at once", plan_body["intent"], ["A booking of 2 bays reserves both."], asStated=True),
    steps=[step("Let a booking hold several bays", repo="shop", check="A booking of 2 bays reserves both.", proof="test/multi-bay.test.ts passes 6 tests: the test booked bays 1 and 2 in one booking, both slots read taken, and a cancel freed both. A booking of 3 bays when only 2 are free is refused with 409 and nothing booked. tsc and lint clean (commit 4f1b7e0).")],
    plan={"kind": "plan", "version": 2, "status": "waiting", "note": None, "by": "user", "body": withdrawn_body, "choices": [0],
          "revisions": [{"version": 2, "why": "The chief now judges the drifts.", "at": NOW - 10 * M}]},
    built={"kind": "built", "version": 1, "status": "approved", "note": None, "by": "plugin",
           "body": {"outcome": "A customer books two bays at once.", "changes": [{"text": "A booking holds a list of bays.", "repo": None}],
                    "diagram": None, "structure": [], "outline": None,
                    "doneWhen": [{"line": 1, "met": True, "proof": "npm test ran 1 passing: the test booked bays 1 and 2 in one booking and read both slots back taken. Seen on the local database; the staff calendar's view of a two-bay booking was not checked.", "evidence": [{"kind": "run", "command": "npm test", "output": "1 passing"}]}],
                    "drifts": [], "tryIt": [], "visible": False, "checks": [], "media": [], "notDone": [], "reviewedBy": []},
           "ran": [], "drifts": []},
    pulls={"kind": "pulls", "version": 1, "status": "withdrawn", "note": "Plan v2 waits for a decision after this was written: the session writes it again from the new state.",
           "body": {"pulls": [{"repo": "shop", "title": "feat(bookings): book several bays at once", "why": "Fleet customers book one bay at a time.",
                               "changes": ["A booking holds a list of bays."], "risk": {"reversible": True, "undo": "A revert removes the list.", "reach": "Fleet customers."},
                               "qa": ["Book two bays."], "reviewers": [], "base": "main", "sections": [], "template": None, "body": "Why: fleet customers book one bay at a time."}]}}))

# ── A light plan that renames a pane: one sweep step names every file that holds the old name ──
SWEPT = ["README.md", "app/TaskTab.tsx", "app/sections.ts", "app/sidebar/ThreadRow.tsx", "docs/panes.md",
         "skills/run-task/SKILL.md", "skills/run-task/stages/intent.md", "test/pane.test.ts", "test/sections.test.ts"]
sweep_body = {
    "intent": "Every pane, message and doc calls the first pane Intent.",
    "context": [], "approach": [], "diagram": None, "structure": [], "outline": None, "changesData": False, "er": None, "decisions": [],
    "steps": [{"title": "Rename the Task pane to Intent everywhere", "owner": "claude", "check": "git grep -il 'task pane' finds only the kept files.", "serves": [1], "repo": None, "files": SWEPT},
              {"title": "Check the renamed pane on the phone", "owner": "claude", "check": "The pane reads Intent at 390 wide.", "serves": [1], "repo": None, "files": []}],
    "risk": {"reversible": True, "undo": "A revert brings the old name back.", "reach": "Everyone who reads the first pane.", "unverified": []},
    "notDoing": ["No change to the pane's layout."],
    "renames": [{"name": "Task pane", "left": [
        {"path": "notes/", "why": "Old notes keep the name the pane had then."},
        {"path": "CHANGELOG.md", "why": "Past releases name the pane as it was."}]}],
    "stakes": {"approachOpen": False, "wideReach": False}, "doubts": []}
seeds["x-plan-sweep"] = dict(project="kit", title="Rename Task pane", task=base(
    tier=LIGHT, intent=sweep_body["intent"],
    interview=interview("Rename the Task pane to Intent", sweep_body["intent"], ["No file calls the first pane the Task pane."], asStated=True),
    plan={"kind": "plan", "version": 1, "status": "waiting", "note": None, "by": "user", "body": sweep_body, "choices": [], "revisions": []}))

# ── A medium plan that waits: long decisions, and no context, approach, diagram or doubt ──
NO_TRACKER = "Not read: This project names no tracker in the plugin's projects setting."
medium_body = {
    "intent": "A customer who moves their booking to another shop keeps their place in that shop's queue and their bake credits.",
    "context": [], "approach": [], "diagram": None, "structure": [], "outline": None, "changesData": False, "er": None,
    "decisions": [
        # Each field at its word limit (question 25, option label 8, effect 20): the longest a decision can be.
        {"question": ("When a customer moves a booking to another shop on bake day, which shop's opening hours "
                      "and queue rules decide the slot they get offered?"),
         "options": [
             {"label": "The new shop's hours and next free slot",
              "effect": ("The customer keeps their day when the new shop has room, and otherwise gets the next day's first slot.")},
             {"label": "The old shop's time, whatever the queue holds",
              "effect": "The new shop's staff see one more car at that time, even when every bay there is already booked."},
             {"label": "The customer picks a new slot again themselves",
              "effect": "Nothing is offered to them, and the move waits until they pick a slot in the new shop's calendar."}]},
        {"question": "Do bake credits bought at one shop count at another shop of the same chain?",
         "options": [
             {"label": "Yes, at every shop of the chain", "effect": "The receipt names the shop that sold the credits."},
             {"label": "Only at the shop that sold them", "effect": "A move keeps the booking and drops the credits to zero until the customer moves back."}]},
        {"question": "Who sees that a booking moved?",
         "options": [
             {"label": "Both shops' staff, on the day view", "effect": "The day view marks a moved booking with the shop it came from."},
             {"label": "Only the new shop's staff", "effect": "The old shop sees the slot free again, with no note."}]},
    ],
    "steps": [{"title": "Move a booking and its credits to another shop", "owner": "claude", "check": "A test moves a booking with 3 credits and reads both back.", "serves": [1], "repo": "shop"},
              {"title": "Show a moved booking on the staff day view", "owner": "claude", "check": "The day view marks the moved booking at 390 wide.", "serves": [1], "repo": "staff-app"},
              {"title": "Try a move on the phone app", "owner": "you", "check": None, "serves": [1], "repo": "shop"}],
    "risk": {"reversible": True, "undo": "A revert stops moves; a booking already moved stays at its new shop.", "reach": "Customers who move a booking, and two shops' staff.", "unverified": []},
    "notDoing": [], "stakes": {"approachOpen": False, "wideReach": False}, "doubts": []}
seeds["x-plan-medium"] = dict(project="shop", title="Move booking to shop", task=base(
    keys=["SHOP-61", "SHOP-62", "SHOP-63"], tier=MEDIUM, intent=medium_body["intent"],
    tickets=[{"key": key, "summary": "", "status": "", "url": None, "problem": NO_TRACKER, "notTaken": None, "readAt": NOW - 9 * M}
             for key in ("SHOP-61", "SHOP-62", "SHOP-63")],
    interview=interview("SHOP-61 SHOP-62 SHOP-63 move a booking between shops", medium_body["intent"], ["A moved booking keeps its credits."], asStated=True),
    plan={"kind": "plan", "version": 1, "status": "waiting", "note": None, "by": "user", "body": medium_body, "choices": [0, 0, 0], "revisions": []}))

# ── A light plan the plugin approved at once: no context, approach or diagram, only steps and risk ──
light_body = {
    "intent": "The tabs follow the order the work runs.",
    "context": [], "approach": [], "diagram": None, "structure": [], "outline": None, "changesData": False, "er": None, "decisions": [],
    "steps": [{"title": "Order the panes as the work runs", "owner": "claude", "check": "The pane test reads intent, plan, task.", "serves": [1], "repo": None},
              {"title": "Check the order on the phone", "owner": "claude", "check": "The switch reads Intent, Plan, Task at 390 wide.", "serves": [1], "repo": None},
              {"title": "Clear the old tab order from the notes", "owner": "claude", "check": None, "serves": [1], "repo": None, "afterLanding": True}],
    "risk": {"reversible": True, "undo": "A revert brings the old order back.", "reach": "Everyone who reads a task's tabs.", "unverified": []},
    "notDoing": [], "stakes": {"approachOpen": False, "wideReach": False}, "doubts": []}
seeds["x-plan-light"] = dict(project="kit", title="Order tabs by work", task=base(
    tier=LIGHT, intent=light_body["intent"],
    interview=interview("Order the tabs as the work runs", light_body["intent"], ["The tabs read Intent, Plan, Task."], asStated=True),
    steps=[step("Order the panes as the work runs", state="doing", check="The pane test reads intent, plan, task."),
           step("Check the order on the phone", state="todo", check="The switch reads Intent, Plan, Task at 390 wide."),
           step("Clear the old tab order from the notes", state="todo", afterLanding=True)],
    plan={"kind": "plan", "version": 1, "status": "approved", "note": None, "by": "plugin", "body": light_body, "choices": [], "revisions": []}))

# ── A plan in force whose first step is not started: the Build tab draws the plan and takes Start step 1 ──
seeds["x-plan-ready"] = dict(project="kit", title="Tabs, before step 1", task=base(
    tier=LIGHT, intent=light_body["intent"],
    interview=interview("Order the tabs as the work runs", light_body["intent"], ["The tabs read Intent, Plan, Task."], asStated=True),
    steps=[step("Order the panes as the work runs", state="todo", check="The pane test reads intent, plan, task."),
           step("Check the order on the phone", state="todo", check="The switch reads Intent, Plan, Task at 390 wide.")],
    plan={"kind": "plan", "version": 1, "status": "approved", "note": None, "by": "plugin", "body": light_body, "choices": [], "revisions": []}))

# ── A Go before any plan: the Intent tab takes the card, as the task stands on its intent ──
seeds["x-go-early"] = dict(project="shop", title="Check staging", task=base(
    tier=LIGHT, intent="The backfill is sized on the bookings staging really holds.",
    interview=interview("Size the backfill on what staging holds", "The backfill is sized on the bookings staging really holds.",
                        ["The plan names how many bookings lack a duration."], asStated=True),
    decisions=[{"id": "g1", "question": "Count the staging bookings that lack a duration?",
                "options": [{"label": "Go", "effect": "This exact command runs once, in this thread's bb terminal."},
                            {"label": "No", "effect": "The command does not run."}],
                "reversible": False, "status": "waiting", "precedent": None, "answeredBy": None, "choice": None, "note": None,
                "askedAt": NOW - 4 * M, "answeredAt": None, "text": None,
                "command": "psql \"$STAGING_DB\" -c 'select count(*) from bookings where duration is null'"}]))

# ── A plan the user approved with a note: C4 and the code outline drawn open, a doubt that holds and one that does not ──
approved_body = {
    "intent": "A customer sees a receipt for each bake in the app.",
    "context": [{"text": "Receipts are emailed only.", "source": "src/receipts.ts:8"}],
    "approach": [{"text": "The API serves a receipt per booking, and the app lists them.", "repo": "shop"}],
    "diagram": None,
    "structure": [{"level": "container", "scope": "receipts in the app", "elements": [
        {"id": "app", "name": "Customer app", "kind": "container", "does": "Lists the receipts.", "tech": "React Native", "change": "changed", "oneWay": False},
        {"id": "api", "name": "Shop API", "kind": "container", "does": "Serves each receipt.", "tech": "Node", "change": "changed", "oneWay": False}],
        "links": [{"from": "app", "to": "api", "label": "GET /receipts", "change": "added"}]}],
    "flow": {"participants": ["app", "api"], "messages": [{"from": "app", "to": "api", "label": "GET /receipts", "change": "added"}, {"from": "api", "to": "app", "label": "the receipts"}]},
    "outline": {"units": [
        {"id": "ctl", "name": "ReceiptController", "kind": "controller", "domain": "receipt", "change": "added", "members": [{"name": "list(customer): Receipt[]", "change": "added"}]},
        {"id": "svc", "name": "ReceiptService", "kind": "service", "domain": "receipt", "change": "changed", "members": [{"name": "findBy(customer)", "change": "added"}]}],
        "calls": [{"from": "ctl", "to": "svc", "label": "findBy(customer)", "change": "added"}], "events": []},
    "changesData": False, "er": None, "decisions": [],
    "steps": [{"title": "Serve the receipts of a customer", "owner": "claude", "check": "The API test lists 3 receipts.", "serves": [1], "repo": "shop"},
              {"title": "List the receipts in the app", "owner": "claude", "check": "The list shows 3 receipts at 390 wide.", "serves": [1], "repo": "shop"}],
    "risk": {"reversible": True, "undo": "A revert hides the list again.", "reach": "Customers who open their receipts.", "unverified": ["Whether old bookings hold a total."]},
    "notDoing": ["No PDF of a receipt."], "stakes": {"approachOpen": False, "wideReach": False},
    "doubts": [{"claim": "Each booking holds its total.", "holds": True, "reason": "bookings.total is not null since 2024."},
               {"claim": "No customer has more than 500 bakes.", "holds": False, "reason": "The busiest account was not counted."}]}
seeds["x-plan-approved"] = dict(project="shop", title="Receipts in the app", task=base(
    tier=MEDIUM, intent=approved_body["intent"],
    interview=interview("Show the receipts in the app", approved_body["intent"], ["The app lists each bake's receipt."], asStated=True),
    plan={"kind": "plan", "version": 1, "status": "approved", "note": "Keep the email receipt as it is for now.", "by": "user", "body": approved_body, "choices": [], "revisions": []}))

# ── A plan the user sent back with a note: a full medium body, How it flows drawn ──
sent_back_body = dict(medium_body,
    context=[{"text": "A booking belongs to one shop for its whole life.", "source": "src/bookings.ts:20"},
             {"text": "Credits are kept per shop.", "source": "src/credits.ts:9"}],
    approach=[{"text": "A move rewrites the booking's shop and carries its credits.", "repo": "shop"},
              {"text": "The staff day view marks a moved booking.", "repo": "staff-app"}],
    outline={"units": [
        {"id": "screen", "name": "BookingScreen", "kind": "screen", "domain": "app", "change": "changed", "members": [{"name": "moveTo(shop)", "change": "added"}]},
        {"id": "bookings", "name": "BookingService", "kind": "service", "domain": "booking", "change": "changed", "members": [{"name": "move(booking, shop)", "change": "added"}]},
        {"id": "credits", "name": "CreditService", "kind": "service", "domain": "credits", "change": "changed", "members": [{"name": "carry(credits, shop)", "change": "added"}]}],
        "calls": [{"from": "screen", "to": "bookings", "label": "move(booking, shop)", "change": "added"},
                  {"from": "bookings", "to": "credits", "label": "carry(credits, shop)", "change": "added"}], "events": []},
    flow={"participants": ["screen", "bookings", "credits"],
          "messages": [{"from": "screen", "to": "bookings", "label": "move(booking, shop)", "change": "added"},
                       {"from": "bookings", "to": "credits", "label": "carry(credits, shop)", "change": "added"},
                       {"from": "bookings", "to": "screen", "label": "moved booking", "change": "untouched"}]},
    notDoing=["No move between two chains."])
# A plan stored before flow had a shape keeps its Mermaid source, and the pane still draws it.
stored_flow_body = dict(sent_back_body, outline=None, flow=None,
    diagram="sequenceDiagram\n  participant App\n  participant API\n  participant Credits\n  App->>API: move(booking, shop)\n  API->>Credits: carry(credits, shop)\n  API-->>App: moved booking")
seeds["x-plan-sent-back"] = dict(project="shop", title="Move, sent back", task=base(
    tier=MEDIUM, intent=sent_back_body["intent"],
    interview=interview("Move a booking between shops", sent_back_body["intent"], ["A moved booking keeps its credits."], asStated=True),
    plan={"kind": "plan", "version": 1, "status": "sent-back", "note": "Split the credits into their own step, and ask the shops first.", "by": "user",
          "body": sent_back_body, "choices": [0, 0, 0], "revisions": []}))

# ── A revision that waits on the user, with one earlier revision ────────
seeds["x-plan-revision-waits"] = dict(project="shop", title="Move, revised", task=base(
    tier=MEDIUM, intent=sent_back_body["intent"],
    interview=interview("Move a booking between shops", sent_back_body["intent"], ["A moved booking keeps its credits."], asStated=True),
    steps=[step("Move a booking and its credits to another shop", check="A test moves a booking with 3 credits and reads both back.", proof="test/move-shop.test.ts passes 4 tests: the test moved booking 12 with 3 credits from shop A to shop B, read both back (A has 0 credits for it, B has 3), and a move to a shop with no free bay is refused with nothing changed (commit 6a2e8d5).")],
    plan={"kind": "plan", "version": 3, "status": "waiting", "note": None, "by": "user", "body": stored_flow_body, "choices": [0, 0, 0],
          "revisions": [{"version": 2, "why": "The credits move in their own step.", "at": NOW - 5 * H},
                        {"version": 3, "why": "The staff app also marks where a booking came from.", "at": NOW - 1 * H}]}))

# ── An answer task's plan, approved by the plugin ───────────────────────
answer_plan = {
    "intent": "The user knows which soap supplier costs less per bake.",
    "context": [{"text": "The shop buys soap from two suppliers.", "source": "invoices/2026-10"}],
    "approach": [{"text": "Read both price lists and divide by the bakes in October.", "repo": None}],
    "diagram": None, "structure": [], "outline": None, "changesData": False, "er": None, "decisions": [],
    "steps": [{"title": "Read both price lists", "owner": "claude", "check": "Each price names its page.", "serves": [1], "repo": None},
              {"title": "Compute the cost per bake", "owner": "claude", "check": "The sum matches the invoices.", "serves": [1], "repo": None}],
    "risk": {"reversible": True, "undo": "Nothing changes in a repo.", "reach": "The user's decision only.", "unverified": []},
    "notDoing": ["No order is placed."], "stakes": {"approachOpen": False, "wideReach": False}, "doubts": []}
seeds["x-plan-answer"] = dict(project="kit", title="Cheapest soap", task=base(
    kind="answer", tier=LIGHT, intent=answer_plan["intent"],
    interview=interview("Which soap is cheaper per bake?", answer_plan["intent"], ["Each cost names its invoice."], asStated=True),
    steps=[step("Read both price lists", state="doing", check="Each price names its page."), step("Compute the cost per bake", state="todo", check="The sum matches the invoices.")],
    plan={"kind": "plan", "version": 1, "status": "approved", "note": None, "by": "plugin", "body": answer_plan, "choices": [], "revisions": []}))

# ── A closed task (archived thread, Done reads Closed) ──────────────────
seeds["x-closed"] = dict(project="shop", title="Dark theme for lobby TV", archive=True, task=base(
    tier=LIGHT, intent="The lobby TV page reads well in a dark room.",
    interview=interview("Try a dark theme on the TV", "The lobby TV page reads well in a dark room.", ["The TV page has a dark theme."], asStated=True),
    steps=[step("Add a dark theme to the TV page", check="The page renders dark.", proof="The TV page rendered dark at 1920 wide: background #11111b, text #cdd6f4, contrast 13.2:1 by the axe check, with no light patch left. At 1280 it matches. npm test -- tv passed 5 tests. The lobby TV was not checked (commit 3b9f2c7)."),
           step("Look at the lobby TV in the dark", owner="you", state="todo", check="The TV reads well from the door.")],
    # Closed while it still asked: the pane must draw no press for it, as bb refuses every answer to an archived thread.
    decisions=[{"id": "c1", "question": "Dim the TV after closing time?",
                "options": [{"label": "Dim it at 22:00", "effect": "The TV dims when the shop closes."},
                            {"label": "Keep it bright", "effect": "The TV stays as it is all night."}],
                "reversible": True, "status": "waiting", "precedent": None, "answeredBy": None, "choice": None, "note": None,
                "askedAt": NOW - 30 * M, "answeredAt": None, "command": None, "rests": []}]))

# ── Answers: a long draft waiting, one agreed with no findings, one replied to with no done-when line, unknown or draft ──
DRAFT = """# Card fees: Stripe or Square

## Summary

Square costs about **96 dollars a month** less than Stripe at October's volume of 1 412 payments. The gap comes from in-person taps: Stripe adds a fixed 5 cents to each, and Square adds none.

## Fees per payment

| Kind | Stripe | Square | Payments in October |
|---|---|---|---|
| In-person tap | 2.7% + 0.05 $ | 2.65% | 1 180 |
| Online card | 2.9% + 0.30 $ | 2.9% + 0.30 $ | 232 |
| Refund | fee kept | fee kept | 14 |

## Fees per month

| Month | Taps | Online | Refunds | Stripe on taps | Square on taps | Stripe online | Square online | Stripe total | Square total | Gap | Source of the counts |
|---|---|---|---|---|---|---|---|---|---|---|---|
| August 2026 | 1 102 | 241 | 9 | 1 893.40 $ | 1 803.12 $ | 512.77 $ | 512.77 $ | 2 406.17 $ | 2 315.89 $ | 90.28 $ | exports/payments-2026-08.csv, read on 2026-11-19 |
| September 2026 | 1 148 | 228 | 12 | 1 967.05 $ | 1 873.66 $ | 489.30 $ | 489.30 $ | 2 456.35 $ | 2 362.96 $ | 93.39 $ | exports/payments-2026-09.csv, read on 2026-11-19 |
| October 2026 | 1 180 | 232 | 14 | 2 021.62 $ | 1 925.18 $ | 497.44 $ | 497.44 $ | 2 519.06 $ | 2 422.62 $ | 96.44 $ | exports/payments-2026-10.csv, read on 2026-11-19 |

## How the sums were made

1. The export `exports/payments-2026-10.csv` lists each payment with its amount and its channel.
2. Each fee applies to each payment's amount, then the fees add up per provider.
3. The rates come from the two public pricing pages, read on 2026-11-19: https://stripe.com/ca/pricing#terminal-in-person-payments-and-volume-discounts-for-canadian-businesses and https://squareup.com/ca/en/pricing.

```
stripe = sum(0.027 * a + 0.05 for a in taps) + sum(0.029 * a + 0.30 for a in online)
square = sum(0.0265 * a for a in taps) + sum(0.029 * a + 0.30 for a in online)
```

## What would change the answer

- A volume discount from Stripe above 1 000 payments a month: its page says to contact sales, and no number is public.
- A move of more payments online, where both cost the same.
- Square's hardware: the reader costs 59 dollars once, against 0 for the Stripe reader the shop already owns.

## Next

Ask Stripe's sales team for a quote at 1 400 payments a month before the shop switches.

## Day by day

""" + "\n".join(f"- Day {d}: {40 + d % 7} taps, {6 + d % 3} online payments, {round(1.8 + d % 5 * 0.4, 1)} $ apart." for d in range(1, 32)) + "\n"

answer_body = lambda **kw: {"answer": "Square costs about 96 dollars a month less than Stripe at last month's volume, mostly on in-person taps.",
                            "doneWhen": [], "findings": [], "document": None, "unknowns": [], "read": [], **kw}
answer_interview = interview("Which is cheaper for us, Stripe or Square?", "The user knows which provider costs the shop less per month at today's volume.",
                             ["Both fees are computed on last month's 1 412 payments.", "Each number names its source.", "The draft says what would change the answer."], asStated=True)
seeds["x-answer-draft"] = dict(project="notes-folder", title="Card fee draft", files={"fees.md": DRAFT}, task=base(
    kind="answer", tier=LIGHT, intent="The owner reads one page that says which card provider costs the shop less, and why.",
    interview=answer_interview,
    steps=[step("Compute both fees on October's payments", check="The sums match the export.", proof="fees.md holds the sums on the 1 412 card payments of October from export-2026-10.csv (total 41 280.55): Stripe 1 620.74, Square 1 487.29 at the in-person rate. The script fees.py recomputes both and matches the export's total to the cent.")],
    answer={"kind": "answer", "version": 2, "status": "waiting", "note": None, "body": answer_body(
        doneWhen=[{"line": 1, "met": True, "proof": "fees.md computes both fees on the 1 412 payments of October: Stripe 1 620.74 and Square 1 487.29, from export-2026-10.csv. fees.py re-runs the sum, and a hand check of the first 10 payments in the sheet gives the same per-payment fee."},
                  {"line": 2, "met": False, "proof": "Not met: Stripe's volume discount has no public number, so one rate rests on its sales team. Their page says contact sales above 250 000 a month; the shop is at 41 280, so the public rate applies today, but a quote would settle it. fees.md names this as the open point."},
                  {"line": 3, "met": True, "proof": "The section What would change the answer names three causes: a monthly volume above 250 000, more online payments than in person (Square's online rate equals Stripe's), and a Stripe quote below 2.7%. Each names the number at which the answer flips."}],
        findings=[{"text": "Stripe charges 2.7% plus 5 cents on in-person taps in Canada.", "source": "https://stripe.com/ca/pricing#terminal-in-person-payments-and-volume-discounts-for-canadian-businesses"},
                  {"text": "Square charges 2.65% with no fixed fee on in-person taps, and the same as Stripe online.", "source": "https://squareup.com/ca/en/pricing"},
                  {"text": "October had 1 412 payments, 1 180 of them in person, 232 online and 14 refunds.", "source": "exports/payments-2026-10.csv"},
                  {"text": "A refund keeps its fee on both providers.", "source": "fees.md"}],
        document="fees.md",
        mockups=[{"file": "mockups/fees/index.html", "caption": "The owner's daily report with each payment's provider, today and proposed."},
                 {"file": "mockups/reader/index.html", "caption": "The checkout screen when a tap goes through Square's reader."}],
        media=[{"file": "proof/report-provider.png", "caption": "The daily report for October 14, with the provider column.", "before": "proof/report-today.png"}],
        unknowns=["Whether Stripe gives a volume discount above 1 000 payments a month: its page says to ask sales.",
                  "Whether the owner counts the 59 dollar Square reader against the first month."],
        read=["Stripe Canada pricing page", "Square Canada pricing page", "October's payment export", "The shop's Stripe Terminal invoice for October"],
        change="Send every in-person tap through Square's reader in the checkout repo, keep Stripe for online payments and refunds, and show the provider of each payment on the owner's daily report.")}))

seeds["x-answer-agreed"] = dict(project="notes-folder", title="Compare soaps", files={"soap.md": "# Soap suppliers\n\nKleen costs 0.21 $ a bake and Brite 0.24 $.\n"}, task=base(
    kind="answer", tier=LIGHT, intent="The user knows which soap supplier costs less per bake.",
    interview=interview("Which soap is cheaper per bake?", "The user knows which soap supplier costs less per bake.", ["The cost per bake names its invoice."], asStated=True),
    steps=[step("Divide each October invoice by its bakes", check="Each cost names its invoice.", proof="soap.md holds both costs: the current soap at 0.42 per bake (October invoice INV-2210, 812.40 for 1 934 bakes) and the new one at 0.37 (the supplier's quote Q-118, on the same bakes). The sheet soap.xlsx recomputes both.")],
    answer={"kind": "answer", "version": 1, "status": "approved", "note": None, "body": answer_body(
        answer="Kleen costs 0.21 dollars a bake, 3 cents less than Brite.",
        doneWhen=[{"line": 1, "met": True, "proof": "Both costs divide an October invoice by its bakes: 812.40 / 1 934 = 0.42 for the current soap, and the quote's 715.60 / 1 934 = 0.37 for the new one. The bake count comes from the POS export, which matches the bay counters within 3 bakes."}],
        document="soap.md", read=["Both October invoices"])},
    # Agreed 20 minutes ago, after every other seed in Done: Done lists it first.
    phases=[{"phase": "user", "at": NOW - H}, {"phase": "building", "at": NOW - 20 * M}]))

# An agreed answer that names a change keeps Build this, and once the press started a change task, links to it.
_SOAP_CHANGE = "Order Kleen from November in the supplies sheet, and show the soap cost per bake on the owner's monthly report."
_agreed = seeds["x-answer-agreed"]
seeds["x-answer-buildable"] = dict(_agreed, title="Compare soaps, to build", task=dict(
    _agreed["task"], answer=dict(_agreed["task"]["answer"], body=dict(_agreed["task"]["answer"]["body"], change=_SOAP_CHANGE))))
seeds["x-answer-built"] = dict(seeds["x-answer-buildable"], title="Compare soaps, built", task=dict(
    seeds["x-answer-buildable"]["task"], answer=dict(seeds["x-answer-buildable"]["task"]["answer"], buildThread="thr_soapchange")))

seeds["x-answer-replied"] = dict(project="notes-folder", title="Tuesday bake drop", task=base(
    kind="answer", tier=LIGHT, intent="The user knows why fewer cars came on Tuesdays in October.",
    steps=[step("Compare the Tuesday counts before and after October 1", check="The counts match the export.", proof="The POS export gives 160 Tuesday bakes in the 4 weeks before October 1 and 120 in the 4 weeks after (export-2026-09.csv and export-2026-10.csv, filtered by weekday). The bay counters give 158 and 121. Weather was not compared.")],
    answer={"kind": "answer", "version": 1, "status": "sent-back",
            "note": "This does not answer it: look at the weather and the road work on Main Street, and compare with September, week by week, before you say anything about prices.",
            "body": answer_body(answer="The count dropped after the price rise on October 1.",
                                findings=[{"text": "Tuesdays fell from 160 to 120 bakes after October 1.", "source": "exports/bakes-2026-10.csv"}],
                                read=["October's bake export"])}))

# ── An answer task whose session proposes to build the change it found: a switch card only the user presses ──
fees_answer = {"kind": "answer", "version": 1, "status": "waiting", "note": None, "body": answer_body(
    doneWhen=[{"line": 1, "met": True, "proof": "fees.md computes both fees on the 1 412 payments of October: Stripe 1 620.74 and Square 1 487.29, from export-2026-10.csv. fees.py re-runs the sum, and a hand check of the first 10 payments in the sheet gives the same per-payment fee."},
              {"line": 2, "met": True, "proof": "Each rate links its pricing page with the date read, 2026-11-19: stripe.com/ca/pricing for Stripe and squareup.com/ca/en/pricing for Square, with a PDF copy of each in sources/. The online and in-person rates of Square link their own sections."}],
    findings=[{"text": "The shop's checkout sends every tap through Stripe Terminal.", "source": "src/checkout/terminal.ts"},
              {"text": "Square's reader takes the same tap with no fixed fee.", "source": "https://squareup.com/ca/en/pricing"}],
    read=["Stripe Canada pricing page", "Square Canada pricing page", "The checkout's terminal code"])}
seeds["x-answer-switch"] = dict(project="notes-folder", title="Card fee switch", task=base(
    kind="answer", tier=LIGHT, intent="The user knows which provider costs the shop less per month at today's volume.",
    interview=answer_interview,
    steps=[step("Compute both fees on October's payments", check="The sums match the export.", proof="fees.md holds the sums on the 1 412 card payments of October from export-2026-10.csv (total 41 280.55): Stripe 1 620.74, Square 1 487.29 at the in-person rate. The script fees.py recomputes both and matches the export's total to the cent.")],
    answer=fees_answer,
    decisions=[{"id": "s1", "question": "Make this answer task a change task: send in-person taps through Square's reader in the checkout repo.",
                "plain": "Build this change here, with the research at hand?",
                "options": [{"label": "Make it a change task", "effect": "The session finds the change's intent, plans it and edits its worktree; the answer stays readable."},
                            {"label": "Keep it an answer task", "effect": "The task ends on its answer, and a change starts as a new task."}],
                "reversible": None, "status": "waiting", "precedent": None, "answeredBy": None, "choice": None, "note": None,
                "askedAt": NOW - 4 * M, "answeredAt": None, "command": None,
                "toChange": "Send in-person taps through Square's reader in the checkout repo."}]))

# ── The same task once the user pressed the switch: a change task, its answer kept for reading ──
seeds["x-answer-replaced"] = dict(project="notes-folder", title="Square taps", task=base(
    kind="change", replaced={"answer": fees_answer, "intent": "The user knows which provider costs the shop less per month at today's volume.",
                             "done": ["Both fees are computed on last month's 1 412 payments.", "Each number names its source."]}))

SEEDS = seeds

# ── Accepted, and a Go waits on the Build tab: the list's See the command opens it ──
seeds["x-built-go"] = dict(project="kit", title="Backfill receipt bays", task=base(
    tier=LIGHT, intent="Every past receipt names the bay the car was baked in.",
    steps=[step("Write the bay backfill", check="A dry run prints the receipts it would change.", proof="node scripts/backfill-bays.js --dry-run on shop_copy exited 0: 3 120 receipts to change, 0 errors, 41 receipts with no booking skipped and listed in dry-run.ndjson. Each listed receipt names the bay it would get. No write ran; --apply waits for your Go (commit 8c0d5e3)."),
           step("Run the bay backfill on staging", state="doing", check="Each staging receipt names its bay.")],
    built={"kind": "built", "version": 1, "status": "approved", "note": None, "by": "user",
           "body": {**empty_built, "outcome": "Every past receipt names its bay.", "changes": [{"text": "A script fills the bay on past receipts.", "repo": None}]},
           "ran": [{"repo": "kit", "command": "npm run check", "commit": "b7c2d10", "exit": 0, "output": "  ✓ lint\n  ✓ types\n", "at": NOW - 6 * M}]},
    decisions=[{"id": "g1", "question": "Run the bay backfill on the staging database?",
                "options": [{"label": "Go", "effect": "The script updates 3 120 receipts on staging once."},
                            {"label": "No", "effect": "Nothing runs, and the step waits."}],
                "reversible": False, "status": "waiting", "precedent": None, "answeredBy": None, "choice": None, "note": None,
                "askedAt": NOW - 2 * M, "answeredAt": None,
                "whyNow": "Your change is accepted, and this is its last step on staging. Production comes later, and asks you again.",
                "go": go("the staging database", "shop-staging.internal", "printenv STAGING_DB",
                         "It fills one empty field on 3 120 receipts, once. A receipt that names its bay keeps it.", "about 4 minutes",
                         "a second command empties the field again.",
                         [("A trial run changed nothing", "On last night's copy: 3 120 to fill, no error."), ("Why 41 receipts have no booking", None)]),
                "command": "DATABASE_URL=$STAGING_DB node scripts/backfill-bays.js --apply"}]))

# ── Every step is done and Claude writes the report: its row names the Evaluate stage it works in ──
seeds["x-report-writing"] = dict(project="kit", title="Bay hours on receipts", working=True, task=base(
    tier=LIGHT, intent="The receipt names the hours of the bay the car was baked in.",
    steps=[step("Print the bay's hours on the receipt", check="The receipt shows Bay 2, 7:00-22:00.", proof="npm test -- receipt passed 11 tests. The receipt printed Bay 2, 7:00-22:00 for booking bk_4412, the hours read from bay 2's own schedule, and Bay 4, 9:00-17:00 for a booking on the weekend bay. Seen in the email preview at 600 wide (commit 1e7b4a9).")]))

# ── Landed on main, and Claude runs the step after the landing: its row names the Land stage ──
seeds["x-landed-after"] = dict(project="kit", title="Bay names on receipts", working=True, task=base(
    tier=LIGHT, intent="Every receipt names its bay, the past ones included.", landing="main",
    steps=[step("Print the bay name on the receipt", check="The receipt shows Bay 2.", proof="npm test -- receipt passed 9 tests. The receipt printed Bay 2 for booking bk_4413, and the printed copy from the desk printer showed the same line under the total. A walk-in prints no bay line. tsc and lint clean (commit 6f2c8b0)."),
           step("Fill the bay name on past receipts", state="doing", check="Each past receipt names its bay.", afterLanding=True)],
    built={"kind": "built", "version": 1, "status": "approved", "note": None, "by": "user",
           "body": {**empty_built, "outcome": "Every receipt names its bay.", "changes": [{"text": "The receipt prints the bay name.", "repo": None}]},
           "ran": [{"repo": "kit", "command": "npm run check", "commit": "c3d9e14", "exit": 0, "output": "  ✓ lint\n  ✓ types\n", "at": NOW - 40 * M}], "drifts": []},
    land={"state": "landed", "tries": 1, "detail": None, "commits": [{"repo": "kit", "commit": "c3d9e14"}], "at": NOW - 30 * M}))


# ── A merged pull-request task with the shape of a real work task: long proofs, cannot lines, 17 files in a step, 8 review replies ──
FLEET_FILES = [f"services/booking/src/fleet/{part}" for part in (
    "services/fleet-drivers.service.ts", "services/fleet-drivers.service.spec.ts", "services/fleet-account.service.ts",
    "services/fleet-account.service.spec.ts", "repositories/fleet-driver-changes.repository.ts", "dto/fleet-account.dto.ts",
    "dto/fleet-change-lock.dto.ts", "errors/fleet-change-locked.error.ts", "errors/fleet-errors.ts",
    "controllers/fleet-drivers.controller.ts", "controllers/fleet-drivers.controller.integration.spec.ts",
    "partners/fleethub/fleethub-drivers.adapter.ts", "partners/fleethub/fleethub-errors.ts",
    "partners/fleethub/fleethub-drivers.adapter.spec.ts", "i18n/en/fleet.json", "i18n/fr/fleet.json", "docs/fleet-accounts.md")]
FLEET_INTENT = ("A fleet owner learns from the server that FleetHub's 14-day lock on driver changes is on, and until when, "
                "before and when they try to add or remove a driver, so the iOS and Android lock notice can show the date.")
FLEET_CASES = [
    (["Full", "Under 14 days ago", "Add or remove", "Not asked"], "429 fleet_change_locked with the retry date", 2),
    (["Full", "Over 14 days ago", "Add or remove", "Accepts"], "The change goes through", 2),
    (["Not full", "Any", "Add", "Accepts"], "The add goes through", 2),
    (["Any", "No record", "Read", "Not asked"], "The lock reads off, with no date", 1),
    (["Full", "Under 14 days ago", "Read", "Not asked"], "The lock reads on, with the accept date plus 14 days", 1),
    (["Any", "Any", "Remove", "Refuses with E_SWAP_LOCK"], "429 fleet_change_locked with no date", 3),
    (["Any", "Any", "Remove", "Answers 5xx"], "502 partner_unavailable, nothing changed", 3),
]
FLEET_RULES = {"conditions": ["Account full", "Last add", "Action", "Partner answer"],
               "cases": [{"when": w, "outcome": o, "was": None, "change": "added", "line": l} for w, o, l in FLEET_CASES]}
FLEET_OUTLINE = {
    "units": [{"id": "drivers-svc", "name": "FleetDriversService", "kind": "service", "domain": "fleet", "change": "changed",
               "members": [{"name": "create(owner, account, phone)", "change": "changed"}, {"name": "delete(owner, account, driver)", "change": "changed"}]},
              {"id": "account-svc", "name": "FleetAccountService", "kind": "service", "domain": "fleet", "change": "changed",
               "members": [{"name": "find(owner, account), now with changeLock", "change": "changed"}]},
              {"id": "changes-repo", "name": "FleetDriverChangesRepository", "kind": "repository", "domain": "fleet", "change": "changed",
               "members": [{"name": "findNewestAcceptedAt(ownerId, accountId)", "change": "added"}]},
              {"id": "lock-dto", "name": "FleetChangeLockDto", "kind": "dto", "domain": "fleet", "change": "added",
               "members": [{"name": "locked: boolean", "change": "added"}, {"name": "retryAfter: string | null", "change": "added"}]},
              {"id": "lock-error", "name": "FleetChangeLockedError", "kind": "error", "domain": "fleet", "change": "added", "members": []},
              {"id": "adapter", "name": "FleetHubDriversAdapter", "kind": "adapter", "domain": "partners", "change": "changed",
               "members": [{"name": "removeAtPartner(owner, account, driver, changeLock)", "change": "changed"}]}],
    "calls": [{"from": "drivers-svc", "to": "account-svc", "label": "reads the change lock", "change": "added"},
              {"from": "account-svc", "to": "changes-repo", "label": "finds the newest accepted add", "change": "added"},
              {"from": "drivers-svc", "to": "adapter", "label": "removes at FleetHub", "change": "changed"}],
    "events": []}
FLEET_PROOFS = [
    "Commit 3a91f07. The account integration spec passed twice with 4 workers and CI's pool (64/64): an add accepted 5 days ago gives the lock and accept+14d, 20 days ago and a free seat give none. Removing the full-account condition turned it red. Unit tests 412/412, typecheck, lint (0 errors) and prettier all pass.",
    "Commit c58d2e4. On a full account filled 5 days ago, the integration specs give 429 fleet_change_locked with details.changeLock {locked, accept+14d} for add and removal. An add writes no row and sends no SMS or push; a removal makes no FleetHub delete. Turning the check off turned both red. All 17 fleet integration suites passed twice (188/188). Unit tests, typecheck, lint and prettier pass.",
    "Commit e07b6a1. The removal integration spec: FleetHub's E_SWAP_LOCK answers 429 fleet_change_locked with locked true and retryAfter null, in en and fr, and cleans nothing. Taking out the E_SWAP_LOCK branch turned it red. No account_locked left in code, OpenAPI or doc. All 17 fleet integration suites passed twice (188/188). Unit tests 412/412, typecheck, lint (0 errors) and prettier pass. FleetHub itself was not called: its sandbox needs a VPN this laptop lacks.",
]
FLEET_CANNOT = "The lock starts from an add accepted in the app, and staging has no fleet account FleetHub filled in the last 14 days; the integration spec seeds one instead."
FLEET_DONE = [
    (1, "The account read carries the change lock: on with accept+14d for a full account filled 5 days ago, off for one filled 20 days ago or with a free seat.",
     "GET /fleet/accounts/7 on the local API (seeded account, filled 5 days ago)", "{\"changeLock\":{\"locked\":true,\"retryAfter\":\"2026-12-21T08:40:00.000Z\"}}"),
    (2, "An add or a confirmed driver's removal during the lock answers one 429 fleet_change_locked with the lock and its date, and changes nothing.",
     "POST /fleet/accounts/7/drivers on the local API", "429 {\"code\":\"fleet_change_locked\",\"details\":{\"changeLock\":{\"locked\":true,\"retryAfter\":\"2026-12-21T08:40:00.000Z\"}}}"),
    (3, "FleetHub's lock refusal at removal gives the same 429 with no date, and the old 409 account_locked error is gone.",
     "DELETE /fleet/accounts/7/drivers/31 with the FleetHub adapter answering E_SWAP_LOCK", "429 {\"code\":\"fleet_change_locked\",\"details\":{\"changeLock\":{\"locked\":true,\"retryAfter\":null}}}"),
    (4, "The feature doc and the API contract describe the field, the error and the refusal mapping.",
     "grep -n changeLock docs/fleet-accounts.md openapi/fleet.yaml", "docs/fleet-accounts.md:41, :58, :73; openapi/fleet.yaml:212, :247"),
]
FLEET_REPLIES = [
    ("services/fleet-drivers.service.ts:219", "Restore the change lock check before a confirmed driver's removal.",
     "Keeping it as is: the removal pre-check was dropped on purpose in the previous review round. FleetHub owns its lock. Our record can run late (support clears the lock, or FleetHub counts differently), and a pre-check would then lock the owner out until our date. When FleetHub refuses with E_SWAP_LOCK, the answer is still the 429 with our record's date. The spec at lines 212-230 pins that choice."),
    ("services/fleet-account.service.ts:88", "findNewestAcceptedAt runs on every account read; is it indexed?",
     "Yes: fleet_driver_changes has the index (owner_id, account_id, accepted_at) since migration 0087, and EXPLAIN on staging shows an index range scan of 3 rows for the busiest owner. Added the query to the doc's performance note."),
    ("dto/fleet-change-lock.dto.ts:12", "retryAfter as a string loses the type; use Date.",
     "Fixed in b17d9c3: the DTO holds a Date and the serializer writes ISO 8601, as the other fleet dates do. The OpenAPI type is string with format date-time, which the apps already parse."),
    ("errors/fleet-errors.ts:30", "Why 429 and not 409 for a lock?",
     "429 tells the apps to retry later and carries the date; 409 meant a state conflict the user can fix now, which a lock is not. The apps' team agreed on 429 in the grooming notes, and no released app reads the old 409 yet."),
    ("partners/fleethub/fleethub-drivers.adapter.ts:144", "The E_SWAP_LOCK mapping swallows FleetHub's message.",
     "Fixed in b17d9c3: the adapter logs FleetHub's code and message on the warn event with the account id, and the error keeps its own reason field (fleethub_lock) apart from the client code, as STANDARDS.md asks."),
    ("controllers/fleet-drivers.controller.integration.spec.ts:402", "This spec sleeps 200 ms; it will flake.",
     "Fixed in 4f2a6e8: the spec moves the clock by hand with the fake timers already used in this suite, and the forced race (two adds in the same tick) now fails without the fix and passes with it, run once each."),
    ("i18n/fr/fleet.json:17", "The French message says 'bloqué' with no date.",
     "Fixed in 4f2a6e8: the message reads 'Vous pourrez changer de conducteur le {date}', and the no-date case reads 'Réessayez plus tard', as the English pair does."),
    ("docs/fleet-accounts.md:58", "Document what happens when support clears the lock.",
     "Added in 4f2a6e8: the doc says our record can still show the lock for up to 14 days after support clears it at FleetHub, and that a removal then reaches FleetHub, which decides."),
]
# The review bot's GitHub picture, drawn inline so a capture needs no network.
REVIEW_BOT_AVATAR = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 8 8'><rect width='8' height='8' fill='%23e78a4e'/></svg>"
seeds["x-pulls-merged-real"] = dict(project="big", title="SHOP-88 Fleet change lock", realSize=True, task=base(
    keys=["SHOP-88"], tier=MEDIUM, intent=FLEET_INTENT, landing="pull-request", work=True,
    interview=interview("SHOP-88 BE - Fleet change lock", FLEET_INTENT, [line for _, line, _, _ in FLEET_DONE], asStated=False),
    steps=[step("Add the lock and its retry date to the owner's account read", repo="shop", proof=FLEET_PROOFS[0],
                check="The account integration spec gives the lock on with accept+14d for a full account filled 5 days ago, and off at 40 days or with a free seat; it turns red without the full-account condition."),
           step("Refuse an add or a removal during the lock with the 429", repo="shop", proof=FLEET_PROOFS[1],
                check="The add and removal integration specs give 429 fleet_change_locked with details.changeLock, write no row, send no SMS or push and make no FleetHub delete; both turn red with the check off."),
           step("Turn FleetHub's E_SWAP_LOCK refusal at removal into the same 429", repo="shop", proof=FLEET_PROOFS[2],
                check="The removal spec gives 429 with locked true and retryAfter null in en and fr when FleetHub answers E_SWAP_LOCK, and no account_locked is left in code, OpenAPI or doc.")],
    plan={"kind": "plan", "version": 1, "status": "approved", "note": None, "by": "user", "body": {
        "intent": FLEET_INTENT,
        "context": [{"text": "FleetHub locks driver changes on a full account for 14 days after the last accepted add.", "source": "SHOP-88"},
                    {"text": "The account read has no lock field, so the apps cannot warn the owner.", "source": "services/booking/src/fleet/services/fleet-account.service.ts:64"},
                    {"text": "A removal FleetHub refuses answers 409 account_locked today.", "source": "services/booking/src/fleet/errors/fleet-errors.ts:30"},
                    {"text": "No released app reads the 409 yet.", "source": "the apps' release notes for 3.8 and 3.9"}],
        "approach": [{"text": "The account service computes the lock from the newest accepted add, and the drivers service refuses during it.", "repo": "shop"},
                     {"text": "The FleetHub adapter maps E_SWAP_LOCK to the same 429 with no date.", "repo": "shop"},
                     {"text": "The doc and the OpenAPI contract describe the field and the error.", "repo": "shop"},
                     {"text": "The apps read the field in their own tickets, SHOP-89 and SHOP-90.", "repo": "shop"}],
        "diagram": None, "flow": None, "rules": FLEET_RULES, "states": [], "structure": [], "outline": FLEET_OUTLINE,
        "changesData": False, "er": None,
        "decisions": [{"plain": "Should a removal be refused by our own record, or only when FleetHub refuses?", "question": "Pre-check removals against our record?",
                       "options": [{"label": "Only FleetHub decides", "effect": "A removal reaches FleetHub, and its refusal gives the 429."},
                                   {"label": "Pre-check too", "effect": "Our record refuses first, and can lock an owner out after support cleared FleetHub's lock."}]}],
        "steps": [{"title": "Add the lock and its retry date to the owner's account read", "owner": "claude", "inPerson": None, "repo": "shop",
                   "check": "The account spec gives the lock on and off by the accept date.", "serves": [1], "afterLanding": False, "files": FLEET_FILES[:7]},
                  {"title": "Refuse an add or a removal during the lock with the 429", "owner": "claude", "inPerson": None, "repo": "shop",
                   "check": "The add and removal specs give the 429 and change nothing.", "serves": [2], "afterLanding": False, "files": FLEET_FILES},
                  {"title": "Turn FleetHub's E_SWAP_LOCK refusal at removal into the same 429", "owner": "claude", "inPerson": None, "repo": "shop",
                   "check": "The removal spec maps E_SWAP_LOCK to the 429 with no date.", "serves": [3, 4], "afterLanding": False, "files": FLEET_FILES[11:]}],
        "risk": {"reversible": True, "undo": "A revert removes the field and the 429; no data or schema changes.", "reach": "Only owners of full fleet accounts see it.", "unverified": []},
        "notDoing": ["The apps' lock notice, in SHOP-89 and SHOP-90."], "stakes": {"approachOpen": False, "wideReach": False}, "doubts": [], "revision": None}},
    built={"kind": "built", "version": 1, "status": "approved", "note": None, "by": "user", "body": {
        "outcome": "A fleet owner's account read says whether FleetHub's 14-day lock is on and until when, and an add or removal during it answers one 429 with that date.",
        "changes": [{"text": "The account read carries the change lock and its retry date.", "repo": "shop"},
                    {"text": "An add or a removal during the lock answers 429 fleet_change_locked and changes nothing.", "repo": "shop"},
                    {"text": "FleetHub's E_SWAP_LOCK refusal gives the same 429 with no date, and the old 409 is gone.", "repo": "shop"},
                    {"text": "The doc and the OpenAPI contract describe the field and the error.", "repo": "shop"}],
        "diagram": None, "flow": None, "rules": FLEET_RULES, "states": [], "structure": [], "outline": FLEET_OUTLINE, "er": None,
        "doneWhen": [{"line": n, "met": True, "proof": line,
                      "evidence": [{"kind": "run", "command": command, "output": output},
                                   {"kind": "test", "command": "cd services/booking && npx vitest run --project integration src/fleet", "output": "Tests: 188 passed, 188 total (17 suites, run twice)"},
                                   {"kind": "cannot", "why": FLEET_CANNOT}]}
                     for n, line, command, output in FLEET_DONE],
        "drifts": [{"text": "The retry date can come early when support clears FleetHub's lock and a new add fills the account the same day.", "why": "Our record sees only adds accepted in the app; the case is rare and FleetHub's own refusal still guards it."},
                   {"text": "A removal is never pre-checked against our record.", "why": "You chose that FleetHub alone decides, so an owner is never locked out by a late record."},
                   {"text": "The 429 replaces the 409 account_locked at once, with no deprecation window.", "why": "No released app reads the 409, per the 3.8 and 3.9 release notes."},
                   {"text": "The French messages were written by the session and not reviewed by a French reader.", "why": "The ticket gives only the English copy."}],
        "internals": [], "tryIt": [], "visible": False,
        "checks": [{"command": "cd services/booking && npx vitest run src/fleet", "passed": True, "saw": "Tests: 412 passed, 412 total"},
                   {"command": "npm run lint && npm run typecheck", "passed": True, "saw": "0 errors, 14 warnings (all in files this change does not touch)"}],
        "media": [],
        "notDone": ["The apps' lock notice: SHOP-89 (iOS) and SHOP-90 (Android) read the field once this merges.",
                    "A live FleetHub call: its sandbox needs a VPN this laptop lacks, so the adapter is proven against its recorded answers only."],
        "landTitle": None,
        "reviewedBy": [{"agent": "verification-skeptic", "verdict": "Pass: all four done-when lines delivered, no blocker. Two low findings: an early date in a rare case (listed as a drift), and no test runs the real accept write."},
                       {"agent": "correctness-critic", "verdict": "Three behaviour findings fixed in b17d9c3: the lock read ran per driver instead of once per request, the date lost its type, and FleetHub's message was swallowed. A naming note on the adapter is left under the stop rule."},
                       {"agent": "security-reviewer", "verdict": "No blocker: the owner id comes from the session, never the body, and the 429 names no other owner's data. The recorded FleetHub answers in the fixtures hold no real phone or name."},
                       {"agent": "correctness-critic", "finished": True, "verdict": "No blocker in the finished code: the lock read, the date type and the error text hold together across the four files."}]},
        "ran": [{"repo": "shop", "command": "npm run check", "commit": "e07b6a1", "exit": 0, "output": "  ✓ lint\n  ✓ types\n  ✓ unit 412\n  ✓ integration 188\n", "at": NOW - 26 * H}]},
    pulls={"kind": "pulls", "version": 1, "status": "approved", "note": None, "body": {"pulls": [
        {"repo": "shop", "title": "[SHOP-88] feat(api): show the fleet driver swap lock and its end date",
         "why": "FleetHub locks driver changes on a full fleet account for 14 days, and the apps cannot warn the owner or tell them when they can try again.",
         "changes": ["The owner's account read carries a change lock: whether the lock is on, and the retry date.",
                     "The lock starts when an accepted add in the app fills the account and ends 14 days later.",
                     "An add, or the removal of a confirmed driver, during the lock answers one 429 error with the lock and its date, and changes nothing.",
                     "FleetHub's lock refusal at removal gives the same 429 with no date, and the old 409 account locked error is gone.",
                     "The feature doc and the API contract describe the field, the error and the refusal mapping."],
         "risk": {"reversible": True, "undo": "A revert removes the field and the 429; no data or schema changes.", "reach": "Only owners of full fleet accounts see it, and no app release reads the old 409 yet."},
         "qa": ["On staging, open a full fleet account whose last add was accepted in the app under 14 days ago.",
                "Check that the account read shows the change lock on, with a retry date 14 days after that accept.",
                "Try to add a driver, and check the 429 fleet_change_locked with the same date.",
                "Try to remove a confirmed driver, and check the same 429 and that the driver stays on the account."],
         "reviewers": ["marie-dev"], "base": "main", "sections": [], "template": ".github/pull_request_template.md",
         "body": "## Why\nFleetHub locks driver changes on a full fleet account for 14 days after the last accepted add. The apps cannot warn the owner, or tell them when they can try again.\n\n## Changes\n- The owner's account read carries `changeLock: { locked, retryAfter }`.\n- An add or a confirmed driver's removal during the lock answers `429 fleet_change_locked` with the lock, and changes nothing.\n- FleetHub's `E_SWAP_LOCK` refusal at removal gives the same 429 with `retryAfter: null`; the `409 account_locked` error is gone.\n- `docs/fleet-accounts.md` and `openapi/fleet.yaml` describe the field, the error and the mapping.\n\n## QA\n- [ ] On staging, open a full fleet account filled in the app under 14 days ago\n- [ ] Check the account read shows the lock on, with accept + 14 days\n- [ ] Add a driver: 429 with the same date\n- [ ] Remove a confirmed driver: the same 429, and the driver stays"}]}},
    replies={"kind": "replies", "version": 2, "status": "approved", "note": None, "kept": [True] * len(FLEET_REPLIES), "body": {"repo": "shop", "replies": [
        {"thread": f"PRRT_fleet{n:02d}", "where": f"services/booking/src/fleet/{where}", "comment": comment, "reply": reply, "change": None, "asks": False,
         "reviewer": {"avatar": REVIEW_BOT_AVATAR, "login": "review-bot", "name": None}} for n, (where, comment, reply) in enumerate(FLEET_REPLIES, 1)]}},
    opened=[{**pull("shop", 612, "merged", review="approved"), "base": "main", "conflict": False, "changesAsked": False,
             "mergeCommit": "f3c1a9e7d2b4068517c9e3a1d5f7b2c4e6a8d0f1", "head": "a0e4c8b2f6d1937e5c0b4a8f2d6e1c9b7a3f5d02"}]))

# ── Two approved pull requests: one whose text the user settles before its merge, one that only lacks a reviewer and is ready ──
seeds["x-merge-text"] = dict(project="shop", title="Bay timer colors", task=base(
    keys=["SHOP-76"], tier=LIGHT, intent="The bay timer turns red in its last minute.",
    interview=interview("SHOP-76 bay timer colors", "The bay timer turns red in its last minute.", ["The timer turns red at 1 min."], asStated=True),
    steps=[step("Turn the timer red", repo="shop", check="The timer is red at 1 min.", proof="The preview turned red at 1 min left and stayed red to 0.")],
    pulls={"kind": "pulls", "version": 1, "status": "approved", "note": None, "body": {"pulls": [
        {"repo": "shop", "title": "[SHOP-76] feat(bay): turn the timer red in its last minute", "why": "Customers miss the end of the bake.",
         "changes": ["The timer turns red at 1 min."], "risk": {"reversible": True, "undo": "A revert brings the old color back.", "reach": "Customers at the bay."},
         "qa": [], "reviewers": [], "base": "main", "sections": [], "template": None, "body": "The timer turns red in its last minute."}]}},
    opened=[{**pull("shop", 481, "open", review="approved"), "differs": {"title": "[SHOP-76] feat(bay): red timer", "body": None, "reviewers": [], "refused": None}},
            {**pull("kit", 42, "open", review="approved"), "differs": {"title": None, "body": None, "reviewers": ["omar-dev"],
                                                                      "refused": "gh: Validation Failed (HTTP 422)"}}]))

# A command far longer than a phone is high: its sheet shows it whole, and the row to tick stands after its last line. Its
# password stores ask the user, one of them only in some environments.
_long = seeds["x-built-go"]["task"]
seeds["x-go-long"] = {**seeds["x-built-go"], "title": "Backfill bays by hand", "task": {**_long, "decisions": [{
    **_long["decisions"][0], "command": "psql $STAGING_DB <<'SQL'\nBEGIN;\n" + "\n".join(f"UPDATE receipts SET bay = {n % 4 + 1} WHERE id BETWEEN {n * 80} AND {n * 80 + 79} AND bay IS NULL;" for n in range(39)) + "\nCOMMIT;\nSQL",
    "stores": [{"store": "bitwarden", "name": None, "sure": True}, {"store": "1password", "name": None, "sure": False}]}]}}

# The command of a Go in the task's terminal, 40 seconds in: it runs, and it waits for the user to type a password.
_go = seeds["x-built-go"]["task"]
_pressed = {**_go["decisions"][0], "status": "answered", "answeredBy": "user", "choice": 0, "answeredAt": NOW - 40_000, "terminal": "term_gallery", "goEnd": None}
_runs = {**_go, "built": None, "steps": [{**each, "state": "doing", "proof": None} if n == len(_go["steps"]) - 1 else each for n, each in enumerate(_go["steps"])]}
seeds["x-go-runs"] = {**seeds["x-built-go"], "title": "Backfill bays, at work", "task": {**_runs, "decisions": [_pressed]}}
seeds["x-go-asks"] = {**seeds["x-built-go"], "title": "Backfill bays, asked", "task": {**_runs, "decisions": [{**_pressed, "goAsks": {"text": "Password for shop-staging.internal:", "at": NOW - 20_000}}]}}
# A session that stopped on an error, and one whose turn bb tries again.
_doing = {**_go, "built": None, "steps": _runs["steps"], "decisions": []}
seeds["x-turn-failed"] = {**seeds["x-built-go"], "title": "Export the bays", "task": _doing, "turn": {"status": "error", "queuedWork": "none"}}
seeds["x-turn-again"] = {**seeds["x-built-go"], "title": "Export the receipts", "task": _doing, "turn": {"status": "error", "queuedWork": "waiting", "wait": {"kind": "retry", "reason": "Rate limited", "until": NOW + 2 * H}}}

# ── A session that writes Markdown: its messages under In this step, its step's title and its question draw no raw mark ──
# Each message holds other shapes: a list after a lead-in, a table and code under a heading, a quote, a link, bb's own
# lines, a first sentence longer than a line. The page keeps the last under Now and lists the three before it.
SAID_MARKDOWN = [
    ("The receipts were compared, and four faults stay:\n- **A missing bay** on a ticket printed before 9:00.\n- **The tip line**, with its total under the tax.\n- **One wrong date** on a refund.\n- **A bake** that prints twice.\n\n"
     "Also seen:\n- **No refund prints twice now.** The second one told a customer of money that never moved.\n\nTwo checks still run.", 14),
    ("## What the printer gives\n\n| Bay | Prints |\n|---|:-:|\n| **1** | yes |\n\n```ts\nconst bay = *ticket;\n```\n\n> The printer drops the ~~first~~ *last* line of a ticket that holds `src/**` or [a long name](https://example.com/names), so __the bay number__ goes over the time, where every printer the shop has bought since 2019 prints it in full.", 9),
    ("::task{id=\"thr_gallery\"}\n\n1. **Bay 3** prints over the time.\n2. The tip prints under it.", 5),
    ("I sent the ticket to @thread:thr_gallery and *wait* for `print.test.ts`:\n\n```\nnpm test\n```", 1),
]
seeds["x-said-markdown"] = dict(project="shop", title="Faults on the ticket", working=True, eventsAt=NOW,
    events=[{"seq": 1, "type": "turn/started", "createdAt": NOW - 20 * M, "data": {}},
            *({"seq": n + 2, "type": "item/completed", "createdAt": NOW - ago * M, "data": {"item": {"type": "agentMessage", "id": f"said-{n}", "text": text}}} for n, (text, ago) in enumerate(SAID_MARKDOWN))],
    task=base(tier=LIGHT, intent="Every ticket prints its bay and its tip once.",
              interview=interview("Fix the faults on the ticket", "Every ticket prints its bay and its tip once.", ["A ticket prints Bay 3 once."], asStated=True),
              steps=[step("Read `print.ts` and **each** ticket of the day", check="Each ticket is read.", proof="Each ticket of the day was read against `print.ts`."),
                     step("Print the **bay** from `ticket.bay`, over the time", state="doing", check="A test ticket prints `Bay 3` *once*."),
                     step("Print the tip *once*", state="todo", check="The tip prints **once**.")],
              # A plan that draws no part and leaves one thing out: each of its two folds holds a line.
              plan={"kind": "plan", "version": 1, "status": "approved", "note": None, "by": "user", "choices": [], "revisions": [], "body": {
                  "intent": "Every ticket prints its bay and its tip once.",
                  "context": [], "approach": [], "diagram": None, "structure": [], "outline": None, "changesData": False, "er": None, "decisions": [],
                  "steps": [{"title": "Print the tip *once*", "owner": "claude", "check": "The tip prints **once**.", "serves": [1], "repo": None, "files": []}],
                  "risk": {"reversible": True, "undo": "A revert prints the old ticket.", "reach": "Only the tickets `print.ts` prints.", "unverified": []},
                  "notDoing": ["No change to the **receipt**."], "renames": [], "stakes": {"approachOpen": False, "wideReach": False}, "doubts": []}}))
_asks = seeds["x-question-one-way"]
seeds["x-question-markdown"] = {**_asks, "title": "Tickets of old accounts", "task": {**_asks["task"], "decisions": [{
    **_asks["task"]["decisions"][1], "question": "Does `purge_tickets` remove the **printed** tickets too?", "reason": "the shop keeps *no* paper",
    "recommended": 0, "options": [{"label": "Remove `tickets/**` too", "effect": "Nothing of the account **stays**."}, {"label": "Keep them", "effect": "The files stay in `tickets/`."}]}]}}
