// A large or repeated plan says how its work was shaped: the plan tool refuses one that names no other shape, and asks
// nothing of a small one. The plans here are invented. bb is the SDK's fake host.
import { test } from "node:test";
import assert from "node:assert/strict";
import { planSchema, taskSchema, type Plan } from "../model/index.js";
import { designNeed, designRefusal, undesignedRefusal } from "../read/design.js";
import { SHAPED } from "./support/host.js";

const at = (more: object = {}) => ({ threadId: "thr_task", level: "light" as const, task: null, ...more });
const steps = (...titles: string[]) => titles.map((title) => ({ title, owner: "claude", check: "It works." }));
const parts = ["store", "page"].map((name) => ({ name, builds: `The ${name}.`, repo: null, owns: [`src/${name}`], needs: [] }));
const container = (name: string, change: string, kind = "container") => ({ level: "container", scope: "the shop", elements: [{ id: "one", name, kind, does: "Bakes.", change }, { id: "web", name: "Shop web", kind: "container", does: "Shows the prices.", change: "changed" }] });
const plan = (more: object = {}): Plan =>
  planSchema.parse({ intent: "Every oven button does what it says.", steps: steps("Press the ovens"), risk: { reversible: true, undo: "A revert.", reach: "One shop." }, ...more });

test("a plan that splits the work, adds a container or repeats a verb in four steps is asked for its design", () => {
  assert.match(designNeed(plan({ split: parts })) ?? "", /splits the work/);
  assert.match(designNeed(plan({ structure: [container("Oven walker", "added")] })) ?? "", /adds Oven walker/);
  assert.match(designNeed(plan({ steps: steps("Press the ovens", "Press the tills", "press the scales", "Press the doors") })) ?? "", /repeats "press"/);
});

test("a small plan feels nothing", () => {
  assert.equal(designNeed(plan()), null);
  assert.equal(designNeed(plan({ steps: steps("Press the ovens", "Press the tills", "Press the scales", "Write the notes") })), null);
  assert.equal(designNeed(plan({ structure: [container("Oven walker", "changed")] })), null);
  assert.equal(designNeed(plan({ structure: [container("Oven walker", "added", "component")] })), null);
});

test("the refusal sends a fresh reader to the goal and the facts, and a plan with a design passes", () => {
  const large = plan({ split: parts });
  assert.match(designRefusal(large, at()) ?? "", /design-pass agent whose whole prompt is this task's thread id, thr_task.*bb visor design thr_task/);
  assert.equal(designRefusal(plan({ split: parts, design: SHAPED.design }), at()), null);
});

test("a quick change, an answer and a swarm's part name no shape, in the plan nor in the report", () => {
  const large = plan({ structure: [container("Oven walker", "added")] });
  const part = { lead: "thr_lead", branch: "swarm/thr_lead", name: "page", repo: null, owns: [], gives: [], needs: [] };
  for (const more of [{ level: "quick" }, { task: taskSchema.parse({ kind: "answer" }) }, { task: taskSchema.parse({ part }) }]) {
    assert.equal(designRefusal(large, at(more)), null, JSON.stringify(more));
    assert.equal(undesignedRefusal(plan(), large, at(more)), null, JSON.stringify(more));
  }
});

test("a design holds two shapes at least, and a tool's docs page by its web address", () => {
  const parses = (design: object) => planSchema.shape.design.safeParse({ ...SHAPED.design, ...design }).success;
  assert.equal(parses({}), true);
  assert.equal(parses({ shapes: SHAPED.design.shapes.slice(0, 1) }), false);
  assert.equal(parses({ tools: [{ tool: "PriceDesk", doc: "its manual", verdict: "Taken." }] }), false);
});

test("a report that adds a container the plan never drew asks for the design in a revision", () => {
  const built = { structure: plan({ structure: [container("Oven walker", "added")] }).structure };
  assert.match(undesignedRefusal(plan(), built, at()) ?? "", /adds Oven walker, which the plan did not draw.*in a revision/);
  assert.equal(undesignedRefusal(plan(built), built, at()), null, "a plan that drew it was judged at its own proposal");
  assert.equal(undesignedRefusal(plan({ design: SHAPED.design }), built, at()), null);
  assert.equal(undesignedRefusal(plan(), { structure: plan({ structure: [container("Oven walker", "changed")] }).structure }, at()), null);
});
