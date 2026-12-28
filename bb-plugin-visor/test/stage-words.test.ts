// The sidebar row's second line on every task the UI gallery seeds (ui-gallery/seed/seeds.py), at rest and working:
// whenever the move is Claude's, its words name what Claude does in the stage the Track marks (read/move.ts claudeDoes).
import { test } from "node:test";
import assert from "node:assert/strict";
import { HoldHow, type Task } from "../model/index.js";
import { reopened } from "../domains/tasks/reopen.js";
import { claudeDoes, moveOf, stageInHand, whoseStage } from "../read/move.js";
import { stagesOf } from "../read/workflow.js";
import { SEEDS, seedTask } from "./support/seeds.js";

const OVER = "over";

/** What Claude's words say in each stage the Track can mark. */
const STAGE_WORDS: Record<string, RegExp> = {
  Intent: /intent|ticket|brief|question|the answers|round|possibilities|what you said/,
  Build: /step \d|parts are done|plan|sent back|change/,
  Research: /step \d|plan|research/,
  Evaluate: /report|check/,
  Answer: /answer/,
  Land: /^Land|landing/,
  [OVER]: /^(Landed|Agreed)/,
};

/** A landing through pull requests keeps its own words, and a mechanic task or a deferred one has no stage to name. */
const ownWords = (task: Task, stage: string) =>
  task.kind === "mechanic" || task.hold?.how === HoldHow.deferred || ((stage === "Land" || stage === OVER) && (task.landing !== "main" || task.opened.length > 0));

/** Shapes no gallery seed holds: a task opened again, before and after its new step, and a report or an answer a step back withdrew. */
function shapes(): [string, Task][] {
  const landed = seedTask("landed");
  const opened = reopened(landed, { quote: "change it", reason: null }, 1);
  const withNewStep = { ...opened, steps: [...opened.steps, { ...opened.steps[0]!, title: "Round the tip too", state: "todo" as const, proof: null }] };
  const writing = seedTask("x-report-writing");
  const withdrawnReport = { ...writing, built: { ...landed.built!, status: "withdrawn" as const } };
  const withdrawnHalfway = { ...withdrawnReport, steps: [...writing.steps, { ...writing.steps[0]!, title: "Print the hours again", state: "todo" as const, proof: null }] };
  const replied = seedTask("x-answer-replied");
  const withdrawnAnswer = { ...replied, answer: { ...replied.answer!, status: "withdrawn" as const } };
  return [["reopened", opened], ["reopened with a new step", withNewStep], ["withdrawn report", withdrawnReport], ["withdrawn report, a step left", withdrawnHalfway], ["withdrawn answer", withdrawnAnswer]];
}

/** The stage each shape holds in hand. */
const SHAPE_STAGES: Record<string, string> = {
  reopened: "Build",
  "reopened with a new step": "Build",
  "withdrawn report": "Evaluate",
  "withdrawn report, a step left": "Build",
  "withdrawn answer": "Answer",
};

test("while the move is Claude's, the row's line names the stage the Track marks", () => {
  const read: string[] = [];
  const cases: [string, Task, boolean][] = [...Object.keys(SEEDS).map((name): [string, Task, boolean] => [name, seedTask(name), SEEDS[name]!.archive === true]), ...shapes().map(([name, task]): [string, Task, boolean] => [name, task, false])];
  for (const [name, task, archived] of cases) {
    for (const working of [false, true]) {
      const move = moveOf(task, { working, pending: false, archived });
      const stage = stagesOf(task)[stageInHand(task, archived)] ?? OVER;
      // A command in the terminal and a turn on its way name themselves, whatever stage they stand on.
      if (move.fact || whoseStage(move) !== "claude" || ownWords(task, stage)) continue;
      read.push(name);
      if (SHAPE_STAGES[name]) assert.equal(stage, SHAPE_STAGES[name], `${name} holds ${SHAPE_STAGES[name]} in hand`);
      assert.match(move.text, STAGE_WORDS[stage]!, `${name}${working ? " working" : ""} at ${stage}: "${move.text}"`);
    }
  }
  // The seeds cover every stage the Track marks while Claude moves, the report's writing and a landed step included.
  for (const name of ["checking-refused", "x-plan-sent-back", "x-answer-replied", "x-report-writing", "x-landed-after", "landed", "paused", ...shapes().map(([each]) => each)]) assert.ok(read.includes(name), name);
});

test("each stage's words name what Claude does there, one input for each", () => {
  const grounded = seedTask("interview-grounded");
  const landed = seedTask("landed");
  const planned = seedTask("x-plan-approved");
  const checking = seedTask("checking");
  const cases: [Task, number, string][] = [
    [{ ...grounded, grounding: null, brief: null }, 0, "Claude reads the ticket and the code"],
    [{ ...grounded, brief: null }, 0, "Claude writes the brief"],
    [grounded, 0, "Claude finds the intent"],
    [seedTask("x-plan-sent-back"), 1, "Claude revises the plan"],
    [{ ...planned, plan: { ...planned.plan!, status: "withdrawn" } }, 1, "Claude proposes the plan again"],
    [seedTask("x-built-empty"), 1, "Claude fixes what you sent back"],
    [seedTask("x-answer-replied"), 1, "Claude researches your reply"],
    [seedTask("working"), 1, "Claude works on step 2"],
    [seedTask("setup-failed"), 1, "Claude drafts the plan"],
    [planned, 1, "Claude works on the plan"],
    [{ ...reopened(landed, { quote: "change it", reason: null }, 1), plan: planned.plan }, 1, "Claude works on the change"],
    [seedTask("x-answer-replied"), 2, "Claude writes the answer"],
    [seedTask("answer"), 2, "Claude works on the answer"],
    [checking, 2, "The plugin runs the check"],
    [seedTask("checking-refused"), 2, "Claude fixes what the check refused"],
    [seedTask("x-report-writing"), 2, "Claude writes the report"],
    [seedTask("x-landed-after"), 3, "Landed: Claude works on step 2"],
    [landed, 4, "Landed: Claude is working"],
    [seedTask("x-answer-agreed"), 4, "Agreed: Claude is working"],
  ];
  for (const [task, stage, words] of cases) assert.equal(claudeDoes(task, stage), words);
});
