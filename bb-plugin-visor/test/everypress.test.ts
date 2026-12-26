// Every move the user has to take has a press, or a named reason why none fits: no move asks them to type a word so that
// work goes on. It reads each state a task can stand in (support/states.ts), so a new one with no press fails here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ASK_LIST, asksOf } from "../read/asks.js";
import { CARD_IN_THREAD, HELD, LANDING_UNSET, landingStopped, moveOf, MoveFact, Nobody, SETUP_FAILED, STOPPED_SHORT, type Move } from "../read/move.js";
import { FACT_STATES, TASK_STATES, type TaskState } from "./support/states.js";

/** The press of each move outside the closed list of asks: its label, and the file whose text draws it. */
const PRESSES: Record<string, readonly [label: string, file: string]> = {
  [CARD_IN_THREAD]: ["Answer", "CardSheet.tsx"],
  [HELD]: ["Resume", "TaskMove.tsx"],
  [SETUP_FAILED]: ["Open the chat", "StageSheet.tsx"],
  [STOPPED_SHORT]: ["onClick={close.press}", "StageSheet.tsx"],
};
/** The moves with no press, and why none fits. */
const NO_PRESS: Record<string, string> = {
  [LANDING_UNSET]: "the answer is an edit of the settings file, which a task's plan has its own approval for",
};
/** A step of the user's, a landing that stopped, and each wait or end nobody is on. */
const OWN_STEP = ["I did it", "TaskMove.tsx"] as const;
const LAND_AGAIN = ["Try again as it is", "../read/landing.ts"] as const;
const NOBODY: Record<Nobody, readonly [label: string, file: string]> = {
  [Nobody.noLink]: ["It came, go on", "StuckSheet.tsx"],
  [Nobody.closedPull]: ["Propose it again", "StuckSheet.tsx"],
  [Nobody.closedThread]: ["Open it again", "StuckSheet.tsx"],
  [Nobody.blocked]: ["on GitHub</SheetFoot>", "StuckSheet.tsx"],
  [Nobody.unasked]: ["on GitHub</SheetFoot>", "StuckSheet.tsx"],
  [Nobody.checks]: ["on GitHub</SheetFoot>", "StuckSheet.tsx"],
};
/** Whether a file of the app still draws the label. */
const draws = ([label, file]: readonly [label: string, file: string]): boolean => readFileSync(new URL(`../app/${file}`, import.meta.url), "utf8").includes(label);

/** Whether a move gives the user a press that is still drawn, or a named reason why none fits. */
function pressable({ task }: TaskState, move: Move): boolean {
  // A running command's own prompt, a password or a [y/N], has no press: the plugin types nothing into a terminal.
  if (move.fact === MoveFact.prompts) return true;
  if (move.action) return move.action.label !== "";
  if (move.nobody) return draws(NOBODY[move.nobody]);
  // A rest on the user's word takes their answer, or goes on without one.
  if (move.fact === MoveFact.rests) return draws(["Send it to Claude", "StuckSheet.tsx"]);
  // Each ask's own sheet is held by sections.test.ts, which reads every file of app/asks.
  if (task && asksOf(task).some((ask) => ask.text === move.text)) return true;
  if (task && landingStopped(task)) return draws(LAND_AGAIN);
  if (task && /^Do your step \d+$/.test(move.text)) return draws(OWN_STEP);
  const press = PRESSES[move.text];
  return press ? draws(press) : move.text in NO_PRESS;
}

test("every move of the user's names its press, or why none fits", () => {
  const theirs = [...TASK_STATES, ...FACT_STATES].map((state) => ({ state, move: moveOf(state.task, state.thread) })).filter(({ move }) => move.group === "needs-you");
  assert.ok(theirs.length > 0);
  for (const { state, move } of theirs) assert.ok(pressable(state, move), `${state.name}: "${move.text}" gives the user nothing to press`);
  // Each entry stands for a state that is still read, so neither list keeps a press nobody reaches.
  const read = new Set(theirs.map(({ move }) => move.text));
  for (const text of [...Object.keys(PRESSES), ...Object.keys(NO_PRESS)]) assert.ok(read.has(text), `no state reads "${text}"`);
});

test("no move of the user's tells them to say something", () => {
  for (const state of [...TASK_STATES, ...FACT_STATES]) {
    const { group, text } = moveOf(state.task, state.thread);
    if (group === "needs-you") assert.doesNotMatch(text, /^(tell|say|reply)\b|\byour word\b/i, state.name);
  }
  assert.equal(ASK_LIST.every((entry) => entry.presses >= 1), true);
});
