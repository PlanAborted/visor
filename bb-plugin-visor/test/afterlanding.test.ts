// The two tasks that stalled on a step waiting on their own landing (thr_tnc3rkauyc, thr_bwihm8bcg7), replayed
// from their records (test/replay/, cut to the fields the replay reads): visor_step refuses the wait, the plan
// revised with the step after the landing keeps what the other steps did, and the landed task sends its session on.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { plannedStepSchema, stepSchema, taskSchema, type StepEnd, type Task } from "../model/index.js";
import { stepRefusal } from "../domains/tasks/index.js";
import { endlessRefusal, mergeSteps, planShapeRefusal } from "../read/plan.js";
import { doneLines } from "../read/interview.js";
import { moveOf, progressOf, stageOf } from "../read/move.js";
import { DRAWN, refusal, call } from "./support/host.js";
import { TASK, taskOnMain } from "./support/task-on-main.js";

const STAGES_LAND = 3;
const REST = { working: false, pending: false };

/** A stalled task's record, and the number of the step that waited on its own landing. */
function replay(threadId: string, stalled: number) {
  const { planned, ...record } = JSON.parse(readFileSync(new URL(`./replay/${threadId}.json`, import.meta.url), "utf8")) as Record<string, unknown> & { planned: unknown[] };
  const task = taskSchema.parse(record);
  const step = task.steps[stalled - 1]!;
  return { threadId, task, step, planned: planned.map((each) => plannedStepSchema.parse(each)) };
}

const RECORDS = [replay("thr_tnc3rkauyc", 6), replay("thr_bwihm8bcg7", 2)];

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
    // One count everywhere: the step after the landing is not counted until the landing.
    assert.deepEqual([progressOf(built.steps, false).total, progressOf(built.steps, true).total], [built.steps.length - 1, built.steps.length]);
    const start = { threadId, number: steps.length, state: "doing" as const, note: null, proof: null, waitsOn: null, quote: null, onUser: null, heard: true, openKeys: {} };
    assert.match(stepRefusal(built, after, start) ?? "", new RegExp(`^Step ${steps.length} runs after this task lands`));

    // Landed by the plugin, by its pull requests merged, or with nothing to land: the task stays in its Land stage and sends the session on.
    const landed: Task[] = [
      { ...built, land: { state: "landed", tries: 1, detail: null, commits: [], ranBy: null, whose: null, stages: [], ahead: null, line: null, lines: [], at: 1 } },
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

const NOW = new Date(2026, 11, 23, 12).getTime();
const OWN = { threadId: "thr_own", keys: ["SHOP-1"], held: [] };
const after = (title: string, check: string, ends: StepEnd | null = { by: "now", on: "The running bb." }) => plannedStepSchema.parse({ title, owner: "claude", check, afterLanding: true, ends });
/** The step that kept a landed task open: it waited on the user's next ask for a swarm. */
const SWARM = { title: "Start a real group of two small parts on the running bb", check: "The chief starts it at the user's next ask for a swarm, and the branch bb cuts from holds the group's commits." };

test("an after-landing step that waits on an event nobody scheduled is refused, and one the session does at once passes", () => {
  // The words of steps past plans held.
  for (const [title, check] of [
    [SWARM.title, SWARM.check],
    ["Read back the next real pull request's reviewers on GitHub", "The pull request lists the four."],
    ["Prove #335's next review shows #335", "The review lists #335."],
    ["Apply the settings and prove a landing pushes main", "After the next visor landing, main reads level with origin/main."],
    ["See the first production purchase through the new route", "A production log shows it."],
    ["Refresh the skip list and dry-run on production", "Starts once the partner sends its list or says it has none."],
  ] as const) assert.match(endlessRefusal([after(title, check)], OWN, NOW) ?? "", /^Step 1, ".+", waits on an event nobody scheduled \(".+"\)\. Prove it before the report/, title);
  for (const [title, check] of [
    ["Give the coupons back on production", "On your Go: one member first, then the rest. A read of the database matches the report."],
    ["Set figmaEpics on the shop folder", "A replay of SHOP-7's first grounding through the live plugin is refused."],
    ["Capture the running bb with the replaced icons", "The capture shows the star next to the title."],
    ["Read the live log for the link open after the plugin restarts", "The log shows the link open after the reload."],
  ] as const) assert.equal(endlessRefusal([after(title, check)], OWN, NOW), null, title);
});

test("an after-landing step says what ends it: another thread, the task's own ticket, or a day within the week", () => {
  const ends = (by: StepEnd["by"], on: string) => endlessRefusal([after("Read it back", "It reads right.", { by, on })], OWN, NOW);
  assert.match(endlessRefusal([after("Read it back", "It reads right.", null)], OWN, NOW) ?? "", /does not say what ends it/);
  for (const [by, on] of [["thread", "thr_other"], ["ticket", "SHOP-1"], ["date", "2026-12-23"], ["date", "2026-12-30"]] as const) assert.equal(ends(by, on), null, on);
  assert.match(ends("thread", "thr_own") ?? "", /not the id of another bb thread/);
  assert.match(ends("thread", "the swarm task") ?? "", /not the id of another bb thread/);
  assert.match(ends("ticket", "SHOP-2") ?? "", /not a ticket of this task/);
  for (const on of ["2026-12-22", "2026-12-31", "2026-02-30", "Friday"]) assert.match(ends("date", on) ?? "", /give a day as YYYY-MM-DD/, on);
});

test("a step before the landing, the user's own, and one that already started are not asked for an end", () => {
  const step = after(SWARM.title, SWARM.check, null);
  assert.equal(endlessRefusal([{ ...step, afterLanding: false }, { ...step, owner: "you", inPerson: "hands" }], OWN, NOW), null);
  const held = (state: string) => [stepSchema.parse({ title: step.title, owner: "claude", state, afterLanding: true })];
  assert.equal(endlessRefusal([step], { ...OWN, held: held("done") }, NOW), null);
  assert.equal(endlessRefusal([step], { ...OWN, held: held("waiting") }, NOW), null);
  assert.match(endlessRefusal([step], { ...OWN, held: held("todo") }, NOW) ?? "", /does not say what ends it/);
});

test("the plan tool refuses the swarm step with its way out, and takes a step the session does at once", async (t) => {
  const { harness, taskNow } = await taskOnMain(t, [{ title: "Show the price list", owner: "claude", check: "The list loads." }]);
  const plan = (last: object) => ({
    intent: "The shop shows its price list.",
    steps: [{ title: "Show the price list", owner: "claude", check: "The list loads." }, { owner: "claude", afterLanding: true, ...last }],
    changesData: false, renames: [], realSystems: [],
    ...DRAWN, risk: { reversible: true, undo: "A revert undoes it.", reach: "One page." },
    stakes: { approachOpen: false, wideReach: false },
    revision: "A check runs after the landing.",
  });
  const swarm = await refusal(harness, "visor_propose_plan", plan({ ...SWARM, ends: { by: "now", on: "The chief on the running bb." } }), { threadId: TASK });
  assert.match(swarm, /Step 2, "Start a real group.+waits on an event nobody scheduled \("next ask"\).+name it in the report's unverified, and leave the step out/);
  // No other end lets the same words through.
  for (const ends of [{ by: "thread", on: "thr_other" }, { by: "date", on: new Date().toLocaleDateString("en-CA") }]) {
    assert.match(await refusal(harness, "visor_propose_plan", plan({ ...SWARM, ends }), { threadId: TASK }), /waits on an event nobody scheduled/, ends.by);
  }
  assert.match(await refusal(harness, "visor_propose_plan", plan(SWARM), { threadId: TASK }), /does not say what ends it/);
  assert.equal((await taskNow()).steps.length, 1);
  await call(harness, "visor_propose_plan", plan({ title: "Check the list on the running shop", check: "Each price shows.", ends: { by: "now", on: "The live price page." } }), { threadId: TASK });
  assert.equal((await taskNow()).steps.length, 2);
});
