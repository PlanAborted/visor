// What the Task and Evaluate tabs fold (app/fold.ts), the sub-checks a check names in its output among them, and whether a
// step's owner is worth naming.
import { test } from "node:test";
import assert from "node:assert/strict";
import { lastDecisionOf, ownersMix, postedLine, subChecks } from "../app/fold.js";
import { CHECK_OUTPUT_KEPT, recordSchema, stepSchema, type Step } from "../model/index.js";

const step = (state: Step["state"], owner: Step["owner"] = "claude"): Step => stepSchema.parse({ title: "A step", owner, state });

test("an owner is named only when the steps' owners mix", () => {
  assert.equal(ownersMix([step("todo"), step("done")]), false);
  assert.equal(ownersMix([step("todo", "you"), step("todo", "you")]), false);
  assert.equal(ownersMix([step("todo"), step("todo", "you")]), true);
});

test("each ✓ or ✗ line names a sub-check, and other lines name none", () => {
  const output = "  ✓ shell syntax of bin/check\n  ✗ visor plugin\nError: 2 tests failed\n  ✓ bin tests\n";
  assert.deepEqual(subChecks(output), {
    checks: [
      { name: "shell syntax of bin/check", passed: true },
      { name: "visor plugin", passed: false },
      { name: "bin tests", passed: true },
    ],
    cut: false,
  });
  assert.deepEqual(subChecks("true\n"), { checks: [], cut: false });
});

test("an output the host cut says so, and its first line, a part of a longer one, names nothing", () => {
  // The kept end starts mid-line, on what reads as a sub-check: "✓ cut name" was the end of "… ✓ cut name".
  const head = "✓ cut name";
  const tail = "\n  ✓ a check\n";
  const output = head + " ".repeat(CHECK_OUTPUT_KEPT - head.length - tail.length) + tail;
  const found = subChecks(output);
  assert.equal(found.cut, true);
  assert.deepEqual(found.checks, [{ name: "a check", passed: true }]);
});

test("posted replies fold into one line that names what went out, and a drop only when one was dropped", () => {
  assert.equal(postedLine(1, 0, 1, false), "1 reply posted, 1 conversation resolved");
  assert.equal(postedLine(2, 1, 2, false), "2 replies posted, 2 conversations resolved, 1 dropped");
  assert.equal(postedLine(3, 0, 1, false), "3 replies posted, 1 conversation resolved");
  assert.equal(postedLine(1, 0, 1, true), "1 reply posted, 1 conversation resolved, description corrected");
  assert.equal(postedLine(0, 0, 0, true), "Description corrected");
});

test("the decision the chief pane names is the user's newest whole one, never the chief's, a part of one, or one with no choice", () => {
  const record = (id: string, extra: Record<string, unknown>) => recordSchema.parse({ id, at: 1, kind: "built", question: "Accept the work?", choice: "Accepted", ...extra });
  const newestFirst = [
    record("chief", { by: "chief" }),
    record("choice", { kind: "plan-choice", choice: "Keep it" }),
    record("drift", { kind: "drift", choice: "Keep it" }),
    record("reply", { kind: "reply", choice: "Post" }),
    record("blank", { choice: " " }),
    record("mine", { kind: "plan", choice: "Approved" }),
    record("older", {}),
  ];
  assert.equal(lastDecisionOf(newestFirst)?.id, "mine");
  assert.equal(lastDecisionOf(newestFirst.slice(0, 5)), null);
});
