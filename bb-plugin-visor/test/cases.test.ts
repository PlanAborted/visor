// The cases of a plan or a report: the outcome first, cases that end the same way together, and when each holds in words.
import { test } from "node:test";
import assert from "node:assert/strict";
import { rulesSchema } from "../model/index.js";
import { caseGroups, servesSeveral, whenSaid } from "../read/cases.js";
import { drawnOf } from "../read/mermaid.js";

const rules = rulesSchema.parse({
  conditions: ["How the swarm stands", "What main holds"],
  cases: [
    { when: ["Pull requests open", "Any"], outcome: "The branch stays", line: 1 },
    { when: ["Landed on main", "All of it"], outcome: "The branch is deleted", was: "The branch stays", change: "changed", line: 2 },
    { when: ["Every pull request merged", "All of it"], outcome: "The branch is deleted", was: "The branch stays", change: "changed", line: 1 },
    { when: ["Closed before it landed", "Any"], outcome: "The branch stays", line: 1 },
  ],
});

const oneLine = { ...rules, cases: rules.cases.map((each) => ({ ...each, line: 1 })) };

test("cases that end the same way stand in one group, those the work touches first", () => {
  assert.deepEqual(
    caseGroups(oneLine).map(({ outcome, was, cases }) => [outcome, was, cases.length]),
    [["The branch is deleted", "The branch stays", 2], ["The branch stays", null, 2]],
  );
});

test("a new case and a changed one that end the same way stand together, each with what it was", () => {
  const [group] = caseGroups({ ...oneLine, cases: oneLine.cases.slice(1, 3).map((each, index) => (index === 0 ? each : { ...each, was: null, change: "added" as const })) });
  assert.equal(group?.was, null);
  assert.deepEqual(group?.cases.map((each) => each.was), ["The branch stays", null]);
});

test("the cases of one requirement stand in a row", () => {
  const lines = [2, 1, 2, 1];
  const mixed = { ...rules, cases: rules.cases.map((each, index) => ({ ...each, outcome: `Outcome ${index}`, line: lines[index]! })) };
  assert.deepEqual(caseGroups(mixed).map((group) => group.lines), [[1], [1], [2], [2]]);
});

test("a case says the values that decide it, and names the condition of a bare yes, no or number", () => {
  assert.equal(whenSaid(rules.conditions, ["Pull requests open", "Any"]), "Pull requests open");
  assert.equal(whenSaid(["Who cancels", "Paid"], ["the shop", "yes"]), "the shop, Paid: yes");
  assert.equal(whenSaid(["Who cancels", "Paid", "Through"], ["The shop", "By card", "Stripe"]), "The shop, by card, Stripe");
  assert.equal(whenSaid(["Who cancels", "Paid"], ["any", "n/a"]), "Always");
});

test("a group names its requirements only where the cases serve more than one", () => {
  assert.equal(servesSeveral(rules), true);
  assert.equal(servesSeveral(oneLine), false);
});

test("what a body draws is counted, the cases apart from the drawings", () => {
  const none = { structure: [], outline: null, diagram: null, flow: null, rules: null, states: [] };
  assert.equal(drawnOf({ ...none, rules, diagram: "flowchart LR" }), "4 cases, 1 drawing");
  assert.equal(drawnOf({ ...none, diagram: "flowchart LR" }), "1 drawing");
});
