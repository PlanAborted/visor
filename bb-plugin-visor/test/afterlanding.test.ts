// Two tasks that stall on a step waiting on their own landing (test/replay/own-landing-*.json, records cut to the
// fields the test reads): visor_step refuses the wait, the plan
// revised with the step after the landing keeps what the other steps did, and the landed task sends its session on.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { plannedStepSchema, taskSchema, type Task } from "../model/index.js";
import { stepRefusal } from "../domains/tasks/index.js";
import { mergeSteps, planShapeRefusal } from "../read/plan.js";
import { doneLines } from "../read/interview.js";
import { moveOf, progressOf, stageOf } from "../read/move.js";

const STAGES_LAND = 3;
const REST = { working: false, pending: false };

/** A stalled task's record, and the number of the step that waited on its own landing. */
function replay(threadId: string, file: string, stalled: number) {
  const { planned, ...record } = JSON.parse(readFileSync(new URL(`./replay/${file}.json`, import.meta.url), "utf8")) as Record<string, unknown> & { planned: unknown[] };
  const task = taskSchema.parse(record);
  const step = task.steps[stalled - 1]!;
  return { threadId, task, step, planned: planned.map((each) => plannedStepSchema.parse(each)) };
}

const RECORDS = [replay("thr_prices0001", "own-landing-prices", 6), replay("thr_report0001", "own-landing-report", 2)];

for (const { threadId, task, step, planned } of RECORDS) {
  test(`${threadId}: the wait it held on its own landing is refused`, () => {
    assert.equal(step.state, "waiting");
    const move = { threadId, number: task.steps.indexOf(step) + 1, state: "waiting" as const, note: step.note, proof: null, waitsOn: null, quote: null, onUser: false, heard: true, openKeys: {} };
    assert.match(stepRefusal(task, step, move) ?? "", /would wait on this task's own landing/);
  });

  test(`${threadId}: the plan revised with the step after the landing keeps the other steps, and sends the session on once landed`, () => {
    const at = planned.findIndex((each) => each.title === step.title);
    // The stalled step, marked afterLanding, refused anywhere but last.
    const marked = { ...planned[at]!, afterLanding: true };
    const kept = planned.filter((_, index) => index !== at);
    if (kept.length > at) assert.match(planShapeRefusal({ changesData: false, er: null, steps: [...planned.slice(0, at), marked, ...planned.slice(at + 1)] }, doneLines(task)) ?? "", /put every afterLanding step last/);
    const revised = [...kept, marked];
    assert.equal(planShapeRefusal({ changesData: false, er: null, steps: revised }, doneLines(task)), null);

    const { steps } = mergeSteps(task.steps, revised);
    const after = steps.at(-1)!;
    assert.deepEqual([after.title, after.state, after.note, after.afterLanding], [step.title, "todo", null, true]);
    for (const held of task.steps.filter((each) => each !== step)) {
      const same = steps.find((each) => each.title === held.title)!;
      assert.deepEqual([same.state, same.proof], [held.state, held.proof], held.title);
    }

    // Once the steps before it are done, the session hands the Built report over: the after-landing step is never next.
    const built: Task = { ...task, steps: steps.map((each) => (each.afterLanding ? each : { ...each, state: "done", proof: each.proof ?? "Seen." })) };
    assert.equal(progressOf(built.steps, false).next, null);
    const start = { threadId, number: steps.length, state: "doing" as const, note: null, proof: null, waitsOn: null, quote: null, onUser: null, heard: true, openKeys: {} };
    assert.match(stepRefusal(built, after, start) ?? "", new RegExp(`^Step ${steps.length} runs after this task lands`));

    // Landed by the plugin, by its pull requests merged, or with nothing to land: the task stays in its Land stage and sends the session on.
    const landed: Task[] = [
      { ...built, land: { state: "landed", tries: 1, detail: null, commits: [], ranBy: null, stages: [], ahead: null, line: null, lines: [], at: 1 } },
      { ...built, opened: taskSchema.parse({ opened: [{ repo: "dotfiles", url: "https://github.com/o/dotfiles/pull/1", state: "merged" }] }).opened },
      // An accepted report that changed no repo leaves nothing to land: the task is past its landing at once.
      { ...built, landing: "pull-request", built: { status: "approved", ahead: [] } as unknown as Task["built"] },
    ];
    for (const each of landed) {
      assert.equal(stageOf(each), STAGES_LAND);
      assert.equal(moveOf(each, REST).action?.message.startsWith(`This task landed. Carry out step ${steps.length}: ${step.title}.`), true, moveOf(each, REST).text);
    }
  });
}
