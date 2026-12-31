// The plain lines the user reads on a task's page: a step's proof, a report's outcome, each done-when proof and each
// approach line hold no log. visor_step and visor_report_built refuse a commit id, a path, a test total, a runner flag,
// a second sentence or an overlong line there, and keep the raw detail in its own field.
import { test } from "node:test";
import assert from "node:assert/strict";

import { taskSchema } from "../model/index.js";
import { stepRefusal } from "../domains/tasks/rules.js";
import { isPlain, logProse } from "../read/plain.js";
import { TASK, taskOnMain } from "./support/task-on-main.js";
import { call, refusal } from "./support/host.js";

const STEPS = [
  { title: "Show the price list", owner: "claude", check: "The list loads." },
  { title: "Sort the prices", owner: "claude", check: "The list reads in order." },
];

test("a line with log in it is no plain line, and a plain one naming a file by its bare name is", () => {
  assert.match(logProse("The list loads (commit 4be09d17).") ?? "", /a commit id \(4be09d17\)/);
  assert.match(logProse("app/BuiltPage.tsx draws the list.") ?? "", /a path \(app\/BuiltPage\.tsx\)/);
  assert.match(logProse("The tests passed 412 of 412.") ?? "", /a test total/);
  assert.match(logProse("test/acts.test.ts 8 pass.") ?? "", /a test total \(8 pass\)/);
  assert.match(logProse("bin/ui-gallery --fast built drew the list.") ?? "", /a runner flag/);
  assert.match(logProse("grep -n -w over the recipes finds the rye.") ?? "", /a runner flag \(-n\)/);
  assert.match(logProse("The list loads. It sorts too.") ?? "", /more than one sentence/);
  assert.match(logProse(`The list loads ${"and sorts ".repeat(30)}.`) ?? "", /characters, where it holds at most 220 characters/);
  // Plain lines pass.
  for (const plain of [
    "The till kept its 4 open orders through a power cut.",
    "bin/oven-clock moved the bell to six, and the yard heard it.",
    "Rye fills 2 of 5 shelves on a Monday.",
    "SHELVES.md names each tray, and its label prints 62 wide.",
  ]) assert.ok(isPlain(plain), plain);
});

test("visor_step refuses log prose in a step's proof, and keeps a plain proof with its raw detail", async (t) => {
  const { harness, taskNow } = await taskOnMain(t, STEPS);
  const context = { threadId: TASK };
  await call(harness, "visor_step", { number: 2, state: "doing" }, context);
  const logged = await refusal(harness, "visor_step", { number: 2, state: "done", proof: "npm test 12 pass, tsc clean (d03f5a62)." }, context);
  assert.match(logged, /proof holds a commit id \(d03f5a62\), a test total \(12 pass\).*put the commands, totals, commit ids and paths in detail/);
  assert.equal((await taskNow()).steps[1]?.state, "doing");
  await call(harness, "visor_step", { number: 2, state: "done", proof: "The list reads cheapest first.", detail: "npm test: 12 pass, tsc clean (d03f5a62)." }, context);
  const step = (await taskNow()).steps[1];
  assert.deepEqual([step?.state, step?.proof, step?.detail], ["done", "The list reads cheapest first.", "npm test: 12 pass, tsc clean (d03f5a62)."]);
  // The raw detail belongs to a done step: it goes with the proof when the step starts again, and is refused before.
  assert.match(await refusal(harness, "visor_step", { number: 2, state: "doing", detail: "npm test" }, context), /detail goes only with state done/);
  await call(harness, "visor_step", { number: 2, state: "doing" }, context);
  const again = (await taskNow()).steps[1];
  assert.deepEqual([again?.proof, again?.detail], [null, null]);
});

test("visor_report_built refuses log prose in its plain lines and a report with no approach, and keeps a clean one", async (t) => {
  const { harness, reported, report } = await taskOnMain(t);
  const context = { threadId: TASK };
  const logged = reported({
    outcome: "The shop shows its price list. It sorts too.",
    approach: ["app/Prices.tsx reads the list."],
    doneWhen: [{ line: 1, met: true, proof: "curl --silent printed the list (4be09d17).", evidence: [{ kind: "run", command: "curl -s localhost:3000/prices", output: "coffee 2.00" }] }],
  });
  const said = await refusal(harness, "visor_report_built", logged, context);
  assert.match(said, /outcome holds more than one sentence/);
  assert.match(said, /doneWhen line 1's proof holds a commit id \(4be09d17\), a runner flag/);
  assert.match(said, /approach line 1 holds a path \(app\/Prices\.tsx\)/);
  assert.match(await refusal(harness, "visor_report_built", reported({ approach: [] }), context), /Give approach/);
  assert.equal(await report(), 1);
});

test("visor_report_built refuses a report with no result, and one that says the user, and keeps the result and its document", async (t) => {
  const { harness, reported, report, taskNow } = await taskOnMain(t, undefined, (method, input, real) => (method === "readFiles" ? { files: [{ path: "prices.md", text: "# Prices" }] } : method === "missingFiles" ? { missing: (input as { files: string[] }).files.filter((file) => file === "gone.md") } : real(input)));
  const context = { threadId: TASK };
  assert.match(await refusal(harness, "visor_report_built", reported({ result: [] }), context), /Give result: what came out of the work/);
  const unnamed = await refusal(harness, "visor_report_built", reported({ outcome: "The user sees each price.", result: [{ what: "The list", now: "Each price", was: "What the user typed" }] }), context);
  assert.match(unnamed, /outcome says "the user": say you/);
  assert.match(unnamed, /result row 1 says "the user"/);
  assert.match(await refusal(harness, "visor_report_built", reported({ result: [{ what: "The list", now: "In app/Prices.tsx" }] }), context), /result row 1 holds a path/);
  assert.match(await refusal(harness, "visor_report_built", reported({ document: "gone.md" }), context), /Not found, or empty.*gone\.md/);
  await report({ document: "prices.md", result: [{ what: "Coffee", now: "2.00", was: "2.40" }, { what: "Tea", now: "1.50" }] });
  const { body } = (await taskNow()).built!;
  assert.deepEqual([body.document, body.result], ["prices.md", [{ what: "Coffee", now: "2.00", was: "2.40" }, { what: "Tea", now: "1.50", was: null }]]);
  const read = () => harness.callRpc("answer_document", { threadId: TASK, of: "built" }) as Promise<{ file: string; text: string }>;
  const { file, text } = await read();
  assert.deepEqual([file, text], ["prices.md", "# Prices"]);
  await report();
  await assert.rejects(read(), /The report names no document/);
});

test("an answer task's step keeps the source it read as its proof: a path or a link", () => {
  const step = { title: "Read the module rules", owner: "claude", state: "doing" };
  const move = { threadId: TASK, number: 1, state: "done" as const, note: null, proof: "Read docs/adr/0001-domain-modules.md and https://github.com/acme/shop/pull/12.", waitsOn: null, quote: null, onUser: null, heard: true, openKeys: {} };
  const answer = taskSchema.parse({ kind: "answer", steps: [step] });
  assert.equal(stepRefusal(answer, answer.steps[0]!, move), null);
  const change = taskSchema.parse({ kind: "change", steps: [step] });
  assert.match(stepRefusal(change, change.steps[0]!, move) ?? "", /proof holds a path/);
});
