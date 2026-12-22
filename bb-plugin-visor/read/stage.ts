// What the pane of a task's stage draws besides its own artifact, as a function of the task and its move: the
// question or Go that waits and the move's one act. The stage's pane is
// the intent, then the plan, then the steps (homeOf). app/StageParts.tsx draws what this decides.
import type { Decision, Task } from "../model/index.js";
import { SEND_MOVE } from "./asks.js";
import { waitingDecisions } from "./held.js";
import { homeOf, isDeferredHold, type Move, type TaskTabId } from "./move.js";

export interface StageShown {
  /** The first question or Go that waits, drawn one at a time; null when none waits. */
  decision: Decision | null;
  /** How many more wait after it. */
  more: number;
  /** Whether the move's one act is drawn here. */
  act: boolean;
  /** Whether this pane asks something of the user. */
  attention: boolean;
}

const NOTHING: StageShown = { decision: null, more: 0, act: false, attention: false };

/**
 * What the stage's parts draw on a pane; nothing on a pane that is not the stage's. `drawsOwnAsk` is set when the
 * pane draws the move's ask itself, as Intent draws the interview's question and Plan its Approve. The Build tab
 * takes every move but the interview's. `closed` is set when the task's thread is archived: bb refuses every message to
 * it, so nothing that answers the session is drawn.
 */
export function stageShownOf(task: Task | null | undefined, move: Move, pane: TaskTabId, drawsOwnAsk: boolean, closed: boolean): StageShown {
  if (!task || closed || homeOf(task) !== pane) return NOTHING;
  // A deferred task asks nothing until the user brings it back: the task's list says so, and its pane asks no question.
  if (isDeferredHold(task.hold)) return NOTHING;
  const open = waitingDecisions(task);
  const decision = open[0] ?? null;
  const more = Math.max(open.length - 1, 0);
  if (drawsOwnAsk) return { ...NOTHING, decision, more, attention: decision !== null };
  // A drafted message is sent from the task's list, under its row: the pane holds no part of it.
  const takenHere = move.ask !== null && move.text !== SEND_MOVE && (pane === "task" ? move.tab !== "intent" : move.tab === pane);
  const act = decision === null && takenHere;
  return { decision, more, act, attention: decision !== null || takenHere };
}

