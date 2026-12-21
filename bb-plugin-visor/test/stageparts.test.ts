// What the pane of a task's stage draws besides its own artifact (read/stage.ts): the early question or Go, the
// move's act, whose move it is with a link to the pane it is taken in, and Close.
import { test } from "node:test";
import assert from "node:assert/strict";
import { taskSchema } from "../model/index.js";
import type { Move } from "../read/move.js";
import { SEND_MOVE } from "../read/asks.js";
import { stageShownOf } from "../read/stage.js";

const plan = { kind: "plan", version: 1, status: "approved", body: { intent: "x", changesData: false, renames: [], realSystems: [], steps: [{ title: "Build it", owner: "claude" }], risk: { reversible: true, undo: "x", reach: "x" } } };
const step = (state: string) => ({ title: "Build it", owner: "claude", state });
const go = { id: "g1", question: "Run it?", options: [{ label: "Go", effect: "x" }, { label: "No", effect: "y" }], status: "waiting", askedAt: 1, command: "aws s3 ls" };
const move = (tab: Move["tab"], ask: Move["ask"], text = "x"): Move => ({ group: ask ? "needs-you" : "working", text, ask, action: null, tab, since: null, timed: null });

const planStage = taskSchema.parse({ plan, steps: [step("todo")] });
const buildStage = taskSchema.parse({ plan, steps: [step("doing")] });

test("only the stage's pane draws the stage's parts", () => {
  assert.equal(stageShownOf(planStage, move("plan", "do"), "intent", false, false).act, false);
  assert.equal(stageShownOf(planStage, move("plan", "do"), "plan", false, false).act, true);
  assert.equal(stageShownOf(buildStage, move("task", "do"), "plan", false, false).act, false);
  assert.equal(stageShownOf(buildStage, move("task", "do"), "task", false, false).act, true);
});

test("a Go before the first step is drawn on the stage's pane, beside the pane's own ask, and asks for attention", () => {
  const asked = taskSchema.parse({ decisions: [go] });
  const own = stageShownOf(asked, move("intent", "answer"), "intent", true, false);
  assert.deepEqual([own.decision?.id, own.act, own.attention], ["g1", false, true]);
  const plain = stageShownOf(asked, move("intent", "decide"), "intent", false, false);
  assert.deepEqual([plain.decision?.id, plain.act], ["g1", false]);
});

test("a move taken on another pane draws no act here, and the Build tab takes every move but the interview's", () => {
  const onIntent = stageShownOf(planStage, move("intent", "answer"), "plan", false, false);
  assert.deepEqual([onIntent.act, onIntent.attention], [false, false]);
  // One on Built is the Build tab's act, a button that opens Built.
  assert.equal(stageShownOf(buildStage, move("built", "decide"), "task", false, false).act, true);
  assert.equal(stageShownOf(buildStage, move("intent", "answer"), "task", false, false).act, false);
});


test("a closed task's pane draws no question, Go or act: bb refuses every answer to its session", () => {
  const asked = taskSchema.parse({ plan, steps: [step("doing")], decisions: [go] });
  assert.deepEqual(stageShownOf(asked, move("task", "decide"), "task", false, true), { decision: null, more: 0, act: false, attention: false });
  assert.deepEqual(stageShownOf(buildStage, move("task", "do"), "task", false, true), { decision: null, more: 0, act: false, attention: false });
});

test("a drafted message draws nothing on the stage's pane: the task's list sends it", () => {
  const drafted = taskSchema.parse({ plan, steps: [step("doing")], outgoing: { kind: "outgoing", version: 1, status: "waiting", note: null, body: { channel: "C1", thread: "1.0", to: "the thread", text: "Hi" } } });
  const shown = stageShownOf(drafted, move("task", "decide", SEND_MOVE), "task", false, false);
  assert.deepEqual([shown.act, shown.attention], [false, false]);
});
