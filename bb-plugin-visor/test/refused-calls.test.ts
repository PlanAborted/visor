// Plans and Built reports of the shapes the plugin refuses (trimmed to the fields the checks read, their text placeholders)
// run through the tools' own parameters and shape checks: each passes, or one answer names every problem it holds.
// A case's problems are what the checks say now; an older refusal the plugin now works out itself (a flow message, a
// closed-set field's states, a rule case's change) is no longer among them. The tools' task state (a step not done, the
// tier) is not replayed: the checks take the done-when lines the case names. A report replays with no plan, as the cases
// hold none: a report's diagrams taken from its plan are proven in derive.test.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { reportedBuiltSchema } from "../domains/build/index.js";
import { proposedPlanSchema } from "../domains/plan/index.js";
import { derived } from "../read/derive.js";
import { builtProblems, plainRefusal, planProblems, refusalOf, resultRefusal } from "../read/plan.js";

interface Replayed {
  tool: "visor_propose_plan" | "visor_report_built";
  /** The start of the refusal an older form of the checks gives the call. */
  refused: string;
  /** How many done-when lines the task held. */
  lines: number;
  /** The start of each problem the checks name now, in their order; none when the call passes. */
  problems: string[];
  input: unknown;
}

const CASES = JSON.parse(readFileSync(new URL("./replay/refused-calls.json", import.meta.url), "utf8")) as Replayed[];

interface CasePlan {
  risk: { reversible: boolean };
  steps: object[];
}

/** The cases hold no one-way step: a plan that a revert does not undo names its last one. The rule is proven in plan.test.ts. */
const withOneWay = (plan: CasePlan) => (plan.risk.reversible ? plan : { ...plan, steps: plan.steps.map((step, index) => ({ ...step, oneWay: index === plan.steps.length - 1 })) });

/** What the tool answers for a case: the parameters' issues, all at once, or its shape checks' one refusal. */
function answerFor({ tool, lines, input }: Replayed): string | null {
  const done = Array.from({ length: lines }, (_, index) => `line ${index + 1}`);
  if (tool === "visor_propose_plan") {
    const parsed = proposedPlanSchema.safeParse(withOneWay(input as CasePlan));
    if (!parsed.success) return parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("\n");
    return refusalOf(planProblems(derived({ ...parsed.data, diagram: null }), done, done));
  }
  // The cases hold no drafts: a report names none.
  const parsed = reportedBuiltSchema.safeParse({ drafts: [], ...(input as object) });
  if (!parsed.success) return parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("\n");
  // The cases hold no plain lines, no approach and no result: their checks are proven in plain.test.ts, and left out here.
  const built = derived({ ...parsed.data, diagram: null });
  const apart = [plainRefusal(built), resultRefusal(built)];
  return refusalOf(builtProblems(built, done, null).filter((problem) => !apart.includes(problem)));
}

test("each refused plan or report passes now, or one answer names every problem it holds", () => {
  for (const [index, each] of CASES.entries()) {
    const answer = answerFor(each);
    const at = `case ${index} (${each.tool}, refused before: ${each.refused.slice(0, 80)})`;
    if (each.problems.length === 0) {
      assert.equal(answer, null, at);
      continue;
    }
    const named = (answer ?? "").split("\n").filter((line) => !/^\d+ problems; fix every one/.test(line));
    assert.equal(named.length, each.problems.length, `${at}: ${answer}`);
    for (const [line, problem] of each.problems.entries()) assert.ok(named[line]?.replace(/^- /, "").startsWith(problem), `${at}: "${problem}" in ${answer}`);
  }
});

test("the replay covers what the plugin now works out, and what it still refuses", () => {
  // The cases' reports draw no C4 view: one that lacks only that passes the other checks.
  const passing = CASES.filter((each) => each.problems.every((problem) => problem.startsWith("The work draws no C4 view")));
  // The older refusals the plugin now fills in itself: flow messages, closed-set states, a rule case's change.
  for (const filled of [/^The work changes the (call|link)/, /^flow has no message/, /closed set/, /names what it was/]) {
    assert.ok(passing.some((each) => filled.test(each.refused)), `no passing case was refused for ${filled}`);
  }
  // A participant no part has, a done-when line the intent lacks, and a state the field does not hold stay refused.
  for (const kept of [/^flow names "[^"]+", "[^"]+", which no C4 element/, /^doneWhen answers line 2/, /names "[^"]+", which [\w.]+ does not hold/]) {
    assert.ok(CASES.some((each) => kept.test(each.refused) && each.problems.length > 0), `no refused case for ${kept}`);
  }
});
