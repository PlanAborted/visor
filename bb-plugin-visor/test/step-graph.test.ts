// The step graph shows when it says more than the list, a wait on another task or two repos, and draws each repo as
// a box of its steps in order, with a dashed arrow from the task a step waits on.
import { test } from "node:test";
import assert from "node:assert/strict";

import { taskSchema } from "../model/index.js";
import { drawsSteps, stepsMermaid } from "../read/mermaid.js";
import { sectionsOf, TASK_SECTIONS } from "../app/sections.js";

const steps = (list: unknown[]) => taskSchema.parse({ steps: list }).steps;
const ids = (task: unknown) => sectionsOf(TASK_SECTIONS, taskSchema.parse(task)).open.map((section) => section.id);

test("the graph shows on a wait on another task or on two repos, and not on one repo with no wait", () => {
  assert.equal(drawsSteps(steps([{ title: "A", owner: "claude", repo: "shop" }, { title: "B", owner: "claude", repo: "shop" }])), false);
  assert.equal(drawsSteps(steps([{ title: "A", owner: "claude", repo: "shop" }, { title: "B", owner: "claude", repo: "staff-app" }])), true);
  assert.equal(drawsSteps(steps([{ title: "A", owner: "claude", repo: "shop", state: "waiting", waitsOn: "thr_other" }])), true);
  assert.deepEqual(ids({ steps: [{ title: "A", owner: "claude", repo: "shop", state: "waiting", waitsOn: "thr_other" }] }), ["steps", "graph"]);
  assert.deepEqual(ids({ steps: [{ title: "A", owner: "claude", repo: "shop" }] }), ["steps"]);
});

test("each repo is a box of its steps in order, and a wait is a dashed arrow from the task it waits on", () => {
  const source = stepsMermaid(
    steps([
      { title: "Add the table", owner: "claude", repo: "shop", state: "done", proof: "ran" },
      { title: "Show the state", owner: "claude", repo: "staff-app", state: "waiting", waitsOn: "thr_types", waitsOnName: "Change the type scale" },
      { title: "Run it live", owner: "claude", repo: "shop", afterLanding: true },
    ]),
  );
  assert.match(source, /subgraph r_0\["shop"\]\n {4}s_1\["1\. Add the table"\]\n {4}s_3\["<span style='[^']*'>3\. Run it live<br\/>[^"]*after it lands[^"]*"\]\n {2}end/);
  assert.match(source, /subgraph r_1\["staff-app"\]\n {4}s_2\["2\. Show the state"\]\n {2}end/);
  // A step's title wraps at bb's own width, so a long one does not widen the drawing.
  assert.match(source, /^flowchart TD\n/);
  assert.match(source, /s_1 --> s_2\n {2}s_2 --> s_3/);
  assert.match(source, /w_2\(\["[^"]*waits on[^"]*<br\/>Change the type scale"\]\)\n {2}w_2 -\.-> s_2/);
  assert.match(source, /class s_1 done\n {2}class s_2 waiting\n {2}class s_3 todo/);
  // A wait whose task has no name yet is named another task, never by its thread id.
  assert.match(stepsMermaid(steps([{ title: "A", owner: "claude", state: "waiting", waitsOn: "thr_gone" }])), /<br\/>another task"\]\)/);
});
