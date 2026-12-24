// The sub-checks a check names in its output, and the one line posted replies fold into (app/fold.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { postedLine, subChecks } from "../app/fold.js";
import { CHECK_OUTPUT_KEPT } from "../model/index.js";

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
