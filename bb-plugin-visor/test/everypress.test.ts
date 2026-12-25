// Every move the user has to take has a press, or a named reason why none fits: no move asks them to type a word so that
// work goes on. It reads each state a task can stand in (support/states.ts), so a new one with no press fails here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ASK_LIST, asksOf } from "../read/asks.js";
import { CARD_IN_THREAD, HELD, LANDING_UNSET, landingStopped, moveOf, MoveFact, SETUP_FAILED, STOPPED_SHORT, type Move } from "../read/move.js";
import { FACT_STATES, TASK_STATES, type TaskState } from "./support/states.js";

/** The press of each move outside the closed list of asks, and where it is drawn. */
const PRESSES: Record<string, string> = {
  [CARD_IN_THREAD]: "the options of bb's own card (CardSheet)",
  [HELD]: "Resume (MoveAction)",
  [SETUP_FAILED]: "Open the chat, where bb's own card stands (MoveSheet)",
  [STOPPED_SHORT]: "End the task (FinishedSheet)",
};
/** The moves with no press, and why none fits. */
const NO_PRESS: Record<string, string> = {
  [LANDING_UNSET]: "the answer is an edit of the settings file, which a task's plan has its own approval for",
};
const PROMPT = "a password typed in the terminal, which no press may hold";

/** What the user presses for a move, or why nothing is pressed; null when the move names neither. */
function pressOf({ task }: TaskState, move: Move): string | null {
  if (move.fact === MoveFact.prompts) return PROMPT;
  if (move.action) return move.action.label;
  if (move.nobody) return `the press of ${move.nobody} (NobodySheet, UnlandedSheet)`;
  if (task && asksOf(task).some((ask) => ask.text === move.text)) return "the ask's own sheet (app/asks)";
  if (task && landingStopped(task)) return "Try again (the stopped landing's sheet)";
  if (task && /^Do your step \d+$/.test(move.text)) return "I did it (MoveAction)";
  return PRESSES[move.text] ?? NO_PRESS[move.text] ?? null;
}

test("every move of the user's names its press, or why none fits", () => {
  const theirs = [...TASK_STATES, ...FACT_STATES].map((state) => ({ state, move: moveOf(state.task, state.thread) })).filter(({ move }) => move.group === "needs-you");
  assert.ok(theirs.length > 0);
  for (const { state, move } of theirs) assert.ok(pressOf(state, move), `${state.name}: "${move.text}" gives the user nothing to press`);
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
