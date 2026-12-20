// A rule with cases that end differently is a table tied to the done-when lines: the schema refuses a rule that is
// one sentence, rulesRefusal a case on a line the intent lacks, asBuiltRefusal a report that drops a planned case,
// and a rule of many conditions draws as a tree.
import { test } from "node:test";
import assert from "node:assert/strict";

import { rulesSchema } from "../model/index.js";
import { rulesMermaid } from "../read/mermaid.js";
import { asBuiltRefusal, rulesRefusal } from "../read/plan.js";

const RULES = {
  conditions: ["Who cancels", "Days before"],
  cases: [
    { when: ["the shop", "any"], outcome: "Full refund", change: "added", line: 1 },
    { when: ["the customer", "2 or more"], outcome: "Full refund", line: 1 },
    { when: ["the customer", "under 2"], outcome: "Half refund", was: "No refund", change: "changed", line: 2 },
  ],
};
const issues = (input: unknown) => {
  const parsed = rulesSchema.safeParse(input);
  return parsed.success ? "" : parsed.error.issues.map((issue) => issue.message).join(" | ");
};

test("a rule whose cases all end the same, repeat a case, or miss a value is refused", () => {
  assert.equal(issues(RULES), "");
  assert.match(issues({ ...RULES, cases: RULES.cases.map((each) => ({ ...each, outcome: "Full refund", was: null, change: "untouched" })) }), /same outcome: that is one sentence/);
  assert.match(issues({ ...RULES, cases: [...RULES.cases, { ...RULES.cases[0], when: ["The Shop", "ANY"], outcome: "None" }] }), /two cases with the same values are one case/);
  assert.match(issues({ ...RULES, cases: [{ ...RULES.cases[0], when: ["the shop"] }, ...RULES.cases.slice(1)] }), /Case 1 gives 1 values for 2 conditions/);
  assert.match(issues({ ...RULES, conditions: ["Who cancels", "Who cancels"] }), /Each condition comes once/);
});

test("a case serves a done-when line the intent holds, and with no lines none is checked", () => {
  const rules = rulesSchema.parse(RULES);
  assert.match(rulesRefusal(rules, ["A shop cancel refunds in full."]) ?? "", /Rule case 3 serves done-when line 2, and the intent has 1: 1\. A shop cancel refunds in full\./);
  assert.equal(rulesRefusal(rules, ["A shop cancel refunds in full.", "A late cancel refunds half."]), null);
  assert.equal(rulesRefusal(rules, []), null);
  assert.equal(rulesRefusal(null, ["x"]), null);
});

test("a report keeps every case its plan had, its outcome as built, and gives rules when the plan did", () => {
  const plan = { structure: [], outline: null, er: null, changesData: false, diagram: null, flow: null, rules: rulesSchema.parse(RULES), states: [] };
  const none = { structure: [], outline: null, er: null, diagram: null, flow: null, rules: null, states: [] };
  assert.match(asBuiltRefusal(plan, none) ?? "", /rules \(Rules\)/);
  const dropped = rulesSchema.parse({ ...RULES, cases: RULES.cases.slice(1) });
  assert.match(asBuiltRefusal(plan, { ...none, rules: dropped }) ?? "", /rules drops the planned case "the shop, any"/);
  const asBuilt = rulesSchema.parse({ ...RULES, cases: RULES.cases.map((each, index) => (index === 2 ? { ...each, outcome: "A third back" } : each)) });
  assert.equal(asBuiltRefusal(plan, { ...none, rules: asBuilt }), null);
});

test("a rule of many conditions draws as a tree: one branch per value, shared by the cases under it, one leaf per case", () => {
  const rules = rulesSchema.parse({
    conditions: ["Who", "Days", "Paid by", "Member"],
    cases: [
      { when: ["shop", "any", "card", "yes"], outcome: "Full", line: 1 },
      { when: ["shop", "any", "card", "no"], outcome: "Half", change: "added", line: 1 },
    ],
  });
  const source = rulesMermaid(rules);
  assert.match(source, /^flowchart LR\n/);
  assert.equal(source.match(/shop"\]/g)?.length, 1);
  assert.match(source, /o_0\["<span style='--keep:55%;color:color-mix\(in srgb, currentColor 55%[^']*'><b>Full<\/b>/);
  assert.match(source, /o_1\["<b><span style='color:color-mix\(in srgb, var\(--diff-added[^']*'>Half<\/span><\/b>/);
  assert.match(source, /class o_1 added/);
  assert.equal(source.match(/--> o_/g)?.length, 2);
});
