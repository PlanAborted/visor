// What the pane of a task's stage draws besides its own artifact: the question or Go that waits and the move's one
// act, on the pane that holds the task's stage now (homeOf): the intent, then the plan, then the steps. A drafted
// message is sent from its own view (ListTab.tsx), never here. What ends a task or sets it
// aside stands under its stages (TaskEnds.tsx).
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { Task } from "../model";
import { HeldBy, heldLine } from "../read/held";
import { homeOf, type TaskTabId } from "../read/move";
import { stageShownOf } from "../read/stage";
import { useTaskClosed } from "./data";
import { space, Text, TextLink } from "./ui";
import { askSheet } from "./asks";
import type { Ask } from "./Pane";
import { useShownMove } from "./chief";
import { useOpenPane } from "./panel";
import { MoveAction } from "./TaskMove";

export interface StageParts {
  /** The first question or Go that waits, one at a time. */
  asks: Ask[];
  /** The move's one act, when it is taken on this pane. */
  final: { question: string; action: ReactNode } | null;
  /** Whether this pane asks something of the user. */
  attention: boolean;
}

const NONE: StageParts = { asks: [], final: null, attention: false };

/** The stage's parts on a pane, as stageShownOf decides them; empty on a pane that is not the stage's. */
export function useStageParts(threadId: string, task: Task | null | undefined, pane: TaskTabId, drawsOwnAsk = false): StageParts {
  const move = useShownMove(threadId, task);
  const closed = useTaskClosed(threadId);
  if (!task) return NONE;
  const shown = stageShownOf(task, move, pane, drawsOwnAsk, closed);
  const { decision } = shown;
  const asks: Ask[] = decision
    ? [{ key: decision.id, sheet: askSheet(decision.command === null ? "question" : "go", threadId, task) }]
    : [];
  const final = shown.act ? { question: move.text, action: <MoveAction threadId={threadId} task={task} move={move} pane={pane} /> } : null;
  return { asks, final, attention: shown.attention };
}

/** On a report, an answer or drafts a question holds (read/held.ts), in place of their decision: what they wait on, and the way to the question. */
export function HeldNote({ task, by }: { task: Task; by: HeldBy }) {
  const open = useOpenPane();
  return (
    <div data-held={by} className={cn("flex flex-col items-start", space.gap[2])}>
      <Text as="p">{heldLine(task, by)}</Text>
      {by === HeldBy.question ? <TextLink onClick={() => open(homeOf(task))}>See the question</TextLink> : null}
    </div>
  );
}
